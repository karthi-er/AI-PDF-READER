import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { ChatMessage, DocumentRecord, TextChunk } from '../src/rag/types.ts';
import { chunkPages } from '../src/rag/chunker.ts';
import { createMultiPagePdfBuffer, extractPagesFromPdfBuffer } from '../src/rag/pdfExtractor.ts';
import { EMBEDDING_MODEL, embedTexts, hasGeminiApiKey } from './geminiService.ts';
import { SAMPLE_DOCUMENTS } from './sampleCorpus.ts';

interface PersistedStore {
  documents: DocumentRecord[];
  chunks: TextChunk[];
  messages: ChatMessage[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SAMPLES_DIR = path.join(DATA_DIR, 'samples');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const STORE_PATH = path.join(DATA_DIR, 'rag-store.json');

class VectorStore {
  private state: PersistedStore = {
    documents: [],
    chunks: [],
    messages: [],
  };

  private writeQueue: Promise<void> = Promise.resolve();

  public async init(): Promise<void> {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(SAMPLES_DIR, { recursive: true });
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });

    if (fs.existsSync(STORE_PATH)) {
      try {
        const raw = fs.readFileSync(STORE_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedStore>;
        this.state = {
          documents: Array.isArray(parsed.documents) ? parsed.documents : [],
          chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
          messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        };
      } catch {
        this.state = { documents: [], chunks: [], messages: [] };
      }
    }

    if (this.state.documents.length === 0) {
      await this.seedSamples();
    }
  }

  private async persist(): Promise<void> {
    const snapshot = JSON.stringify(this.state);
    this.writeQueue = this.writeQueue.then(async () => {
      const tempPath = `${STORE_PATH}.tmp`;
      await fs.promises.writeFile(tempPath, snapshot, 'utf-8');
      await fs.promises.rename(tempPath, STORE_PATH);
    });
    return this.writeQueue;
  }

  private async seedSamples(): Promise<void> {
    const canEmbed = hasGeminiApiKey();

    for (const sample of SAMPLE_DOCUMENTS) {
      const pdfBuffer = await createMultiPagePdfBuffer(sample.title, sample.pages);
      const filePath = path.join(SAMPLES_DIR, sample.filename);
      await fs.promises.writeFile(filePath, pdfBuffer);

      const extracted = await extractPagesFromPdfBuffer(pdfBuffer);
      const rawChunks = chunkPages(extracted.pages, {
        chunkSize: 650,
        chunkOverlap: 120,
      });

      let embeddings: number[][] = rawChunks.map(() => []);
      if (canEmbed) {
        try {
          embeddings = await embedTexts(rawChunks.map((c) => c.text));
        } catch (err) {
          console.warn(`[VectorStore] Deferred embedding for ${sample.filename}:`, err instanceof Error ? err.message : err);
        }
      }

      const docRecord: DocumentRecord = {
        id: sample.id,
        filename: sample.filename,
        title: sample.title,
        sizeBytes: pdfBuffer.length,
        pageCount: extracted.pageCount,
        chunkCount: rawChunks.length,
        uploadedAt: new Date().toISOString(),
        isSample: true,
        embeddingModel: canEmbed && embeddings[0]?.length ? EMBEDDING_MODEL : 'pending',
        previewText: extracted.pages[0]?.text.slice(0, 220) ?? '',
      };

      const textChunks: TextChunk[] = rawChunks.map((c, idx) => ({
        id: `${sample.id}-chunk-${idx}`,
        documentId: sample.id,
        documentName: sample.filename,
        pageNumber: c.pageNumber,
        chunkIndex: c.chunkIndex,
        text: c.text,
        charCount: c.charCount,
        tokenEstimate: c.tokenEstimate,
        embedding: embeddings[idx] ?? [],
      }));

      this.state.documents.push(docRecord);
      this.state.chunks.push(...textChunks);
    }

    await this.persist();
  }

  public async ensureEmbeddingsPopulated(): Promise<void> {
    if (!hasGeminiApiKey()) return;

    const missing = this.state.chunks.filter((c) => !c.embedding || c.embedding.length === 0);
    if (missing.length === 0) return;

    const vectors = await embedTexts(missing.map((c) => c.text));
    missing.forEach((chunk, idx) => {
      chunk.embedding = vectors[idx] ?? [];
    });

    for (const doc of this.state.documents) {
      if (doc.embeddingModel === 'pending') {
        doc.embeddingModel = EMBEDDING_MODEL;
      }
    }

    await this.persist();
  }

  public getDocuments(): DocumentRecord[] {
    return [...this.state.documents];
  }

  public getDocumentById(id: string): DocumentRecord | undefined {
    return this.state.documents.find((d) => d.id === id);
  }

  public getChunks(scopedDocumentIds?: string[]): TextChunk[] {
    if (!scopedDocumentIds || scopedDocumentIds.length === 0) {
      return this.state.chunks;
    }
    const allowed = new Set(scopedDocumentIds);
    return this.state.chunks.filter((c) => allowed.has(c.documentId));
  }

  public getDocumentChunks(documentId: string): TextChunk[] {
    return this.state.chunks.filter((c) => c.documentId === documentId);
  }

  public async ingestPdfBuffer(params: {
    filename: string;
    buffer: Buffer;
  }): Promise<DocumentRecord> {
    const extracted = await extractPagesFromPdfBuffer(params.buffer);
    const rawChunks = chunkPages(extracted.pages, {
      chunkSize: 650,
      chunkOverlap: 120,
    });

    let embeddings: number[][] = rawChunks.map(() => []);
    let embeddingModel = 'pending';

    if (hasGeminiApiKey()) {
      embeddings = await embedTexts(rawChunks.map((c) => c.text));
      embeddingModel = EMBEDDING_MODEL;
    }

    const docId = `doc-${crypto.randomUUID().slice(0, 8)}`;
    const safeFilename = path.basename(params.filename).replace(/[^a-zA-Z0-9._-]/g, '_');
    const diskName = `${docId}-${safeFilename}`;
    await fs.promises.writeFile(path.join(UPLOADS_DIR, diskName), params.buffer);

    const title = safeFilename.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ');

    const docRecord: DocumentRecord = {
      id: docId,
      filename: safeFilename,
      title,
      sizeBytes: params.buffer.length,
      pageCount: extracted.pageCount,
      chunkCount: rawChunks.length,
      uploadedAt: new Date().toISOString(),
      isSample: false,
      embeddingModel,
      previewText: extracted.pages[0]?.text.slice(0, 220) ?? '',
    };

    const textChunks: TextChunk[] = rawChunks.map((c, idx) => ({
      id: `${docId}-chunk-${idx}`,
      documentId: docId,
      documentName: safeFilename,
      pageNumber: c.pageNumber,
      chunkIndex: c.chunkIndex,
      text: c.text,
      charCount: c.charCount,
      tokenEstimate: c.tokenEstimate,
      embedding: embeddings[idx] ?? [],
    }));

    this.state.documents.unshift(docRecord);
    this.state.chunks.push(...textChunks);
    await this.persist();
    return docRecord;
  }

  public async deleteDocument(documentId: string): Promise<boolean> {
    const existing = this.getDocumentById(documentId);
    if (!existing) return false;

    this.state.documents = this.state.documents.filter((d) => d.id !== documentId);
    this.state.chunks = this.state.chunks.filter((c) => c.documentId !== documentId);

    if (!existing.isSample) {
      const files = await fs.promises.readdir(UPLOADS_DIR);
      for (const file of files) {
        if (file.startsWith(`${documentId}-`)) {
          await fs.promises.unlink(path.join(UPLOADS_DIR, file)).catch(() => {});
        }
      }
    }

    await this.persist();
    return true;
  }

  public getPdfFilePath(documentId: string): string | null {
    const doc = this.getDocumentById(documentId);
    if (!doc) return null;

    if (doc.isSample) {
      const p = path.join(SAMPLES_DIR, doc.filename);
      return fs.existsSync(p) ? p : null;
    }

    const files = fs.readdirSync(UPLOADS_DIR);
    const match = files.find((f) => f.startsWith(`${documentId}-`));
    return match ? path.join(UPLOADS_DIR, match) : null;
  }

  public getMessages(): ChatMessage[] {
    return [...this.state.messages];
  }

  public async appendMessages(newMessages: ChatMessage[]): Promise<void> {
    this.state.messages.push(...newMessages);
    if (this.state.messages.length > 100) {
      this.state.messages = this.state.messages.slice(-100);
    }
    await this.persist();
  }

  public async clearMessages(): Promise<void> {
    this.state.messages = [];
    await this.persist();
  }
}

export const vectorStore = new VectorStore();
