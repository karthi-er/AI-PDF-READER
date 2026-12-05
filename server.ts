import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { PdfExtractionError } from './src/rag/pdfExtractor.ts';
import {
  ALLOWED_GENERATION_MODELS,
  EMBEDDING_MODEL,
  GeminiApiError,
  hasGeminiApiKey,
} from './server/geminiService.ts';
import { executeRagQuery, runEvaluationSuite } from './server/ragPipeline.ts';
import { vectorStore } from './server/vectorStore.ts';

const PORT = 3000;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf' || file.mimetype === 'application/x-pdf';
    const isPdfExt = file.originalname.toLowerCase().endsWith('.pdf');
    if (isPdfMime || isPdfExt) {
      cb(null, true);
    } else {
      cb(new Error('Only .pdf documents are accepted.'));
    }
  },
});

const querySchema = z.object({
  question: z.string().trim().min(2, 'Question must be at least 2 characters.').max(1500),
  scopedDocumentIds: z.array(z.string()).optional(),
  topK: z.number().int().min(1).max(10).optional(),
  minSimilarity: z.number().min(0.1).max(0.8).optional(),
  model: z.enum(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']).optional(),
});

const evalSchema = z.object({
  model: z.enum(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']).optional(),
});

async function startServer(): Promise<void> {
  await vectorStore.init();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Structured server request logging
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next();
      return;
    }
    const startedAt = Date.now();
    res.on('finish', () => {
      const elapsed = Date.now() - startedAt;
      console.log(`[API] ${req.method} ${req.path} -> ${res.statusCode} (${elapsed}ms)`);
    });
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const documents = vectorStore.getDocuments();
    const chunks = vectorStore.getChunks();
    res.json({
      status: 'ok',
      documentsCount: documents.length,
      chunksCount: chunks.length,
      hasApiKeyConfigured: hasGeminiApiKey(),
      embeddingModel: EMBEDDING_MODEL,
      availableModels: ALLOWED_GENERATION_MODELS,
    });
  });

  app.get('/api/documents', (_req: Request, res: Response) => {
    res.json({ documents: vectorStore.getDocuments() });
  });

  app.get('/api/documents/:id/chunks', (req: Request, res: Response) => {
    const docId = String(req.params.id);
    const doc = vectorStore.getDocumentById(docId);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const chunks = vectorStore.getDocumentChunks(docId).map((c) => ({
      id: c.id,
      pageNumber: c.pageNumber,
      chunkIndex: c.chunkIndex,
      text: c.text,
      charCount: c.charCount,
      tokenEstimate: c.tokenEstimate,
      hasEmbedding: c.embedding.length > 0,
      embeddingDimensions: c.embedding.length,
    }));
    res.json({ document: doc, chunks });
  });

  app.get('/api/documents/:id/download', (req: Request, res: Response) => {
    const docId = String(req.params.id);
    const doc = vectorStore.getDocumentById(docId);
    const filePath = vectorStore.getPdfFilePath(docId);
    if (!doc || !filePath) {
      res.status(404).json({ error: 'PDF file not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${doc.filename}"`);
    fs.createReadStream(filePath).pipe(res);
  });

  app.post('/api/documents/upload', (req: Request, res: Response) => {
    upload.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        const msg = uploadErr instanceof Error ? uploadErr.message : 'File upload failed.';
        res.status(400).json({ error: msg });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No PDF file was provided in the "file" field.' });
        return;
      }

      try {
        const document = await vectorStore.ingestPdfBuffer({
          filename: req.file.originalname,
          buffer: req.file.buffer,
        });
        res.status(201).json({ document });
      } catch (err) {
        if (err instanceof PdfExtractionError) {
          res.status(422).json({ error: err.message, code: err.code });
          return;
        }
        if (err instanceof GeminiApiError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Unexpected indexing error.';
        res.status(500).json({ error: msg });
      }
    });
  });

  app.delete('/api/documents/:id', async (req: Request, res: Response) => {
    const deleted = await vectorStore.deleteDocument(String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.get('/api/chat', (_req: Request, res: Response) => {
    res.json({ messages: vectorStore.getMessages() });
  });

  app.delete('/api/chat', async (_req: Request, res: Response) => {
    await vectorStore.clearMessages();
    res.json({ cleared: true });
  });

  app.post('/api/chat/query', async (req: Request, res: Response) => {
    const parsed = querySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid query payload.',
      });
      return;
    }

    try {
      const result = await executeRagQuery(parsed.data);
      res.json(result);
    } catch (err) {
      if (err instanceof GeminiApiError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Query processing failed.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/evaluate', async (req: Request, res: Response) => {
    const parsed = evalSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid evaluation parameters.' });
      return;
    }

    try {
      const report = await runEvaluationSuite(parsed.data.model ?? 'gemini-4-hydrogen');
      res.json({ report });
    } catch (err) {
      if (err instanceof GeminiApiError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Evaluation suite failed.';
      res.status(500).json({ error: msg });
    }
  });

  // Frontend serving (Vite dev middleware in dev, dist/ static in prod)
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[DocuCite RAG] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[DocuCite RAG] Fatal startup error:', err);
  process.exit(1);
});
