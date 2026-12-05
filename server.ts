import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { isGeminiAvailable } from './server/codegenesis/llmClient.ts';
import {
  chatWithEngineer,
  runAutonomousPipeline,
  runCodeReviewForProject,
  runDebuggerForProject,
} from './server/codegenesis/orchestrator.ts';
import { executeProjectInSandbox, executeTestSuiteInSandbox } from './server/codegenesis/sandbox.ts';
import { codeGenesisStore } from './server/codegenesis/store.ts';

const PORT = 3000;

const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  prompt: z.string().trim().min(8).max(8000),
  stack: z.string().trim().min(2).max(120).default('Python + FastAPI + PostgreSQL + React + Docker'),
  description: z.string().trim().max(1000).optional(),
  ownerId: z.string().trim().max(128).optional(),
});

const upsertFileSchema = z.object({
  path: z.string().trim().min(1).max(240),
  content: z.string().max(200000),
});

const runSchema = z.object({
  entryFile: z.string().trim().min(1).max(240),
});

const debugSchema = z.object({
  targetFile: z.string().trim().min(1).max(240),
  errorContext: z.string().trim().min(1).max(8000),
});

const chatSchema = z.object({
  message: z.string().trim().min(1).max(4000),
});

const settingsSchema = z.object({
  llmProvider: z.enum(['gemini', 'ollama', 'openai-compatible']).optional(),
  endpointUrl: z.string().trim().max(512).optional(),
  modelName: z.string().trim().min(1).max(120).optional(),
  sandboxTimeoutMs: z.number().int().min(1000).max(30000).optional(),
  sandboxMemoryMb: z.number().int().min(64).max(2048).optional(),
  autoDebugOnError: z.boolean().optional(),
});

async function startServer(): Promise<void> {
  await codeGenesisStore.init();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next();
      return;
    }
    const startedAt = Date.now();
    res.on('finish', () => {
      console.log(`[CODEGENESIS API] ${req.method} ${req.path} -> ${res.statusCode} (${Date.now() - startedAt}ms)`);
    });
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const projects = codeGenesisStore.listProjects();
    res.json({
      status: 'ok',
      projectsCount: projects.length,
      hasGeminiKey: isGeminiAvailable(),
      settings: codeGenesisStore.getSettings(),
    });
  });

  app.get('/api/settings', (_req: Request, res: Response) => {
    res.json({ settings: codeGenesisStore.getSettings(), hasGeminiKey: isGeminiAvailable() });
  });

  app.put('/api/settings', async (req: Request, res: Response) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings payload.' });
      return;
    }
    const settings = await codeGenesisStore.updateSettings(parsed.data);
    res.json({ settings });
  });

  app.get('/api/projects', (_req: Request, res: Response) => {
    res.json({ projects: codeGenesisStore.listProjects() });
  });

  app.post('/api/projects', async (req: Request, res: Response) => {
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid project payload.' });
      return;
    }
    const project = await codeGenesisStore.createProject(parsed.data);
    res.status(201).json({ project });
  });

  app.get('/api/projects/:id', (req: Request, res: Response) => {
    const project = codeGenesisStore.getProject(String(req.params.id));
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ project });
  });

  app.delete('/api/projects/:id', async (req: Request, res: Response) => {
    const deleted = await codeGenesisStore.deleteProject(String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.get('/api/projects/:id/events', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!codeGenesisStore.getProject(projectId)) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const unsubscribe = codeGenesisStore.subscribe(projectId, (event) => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    });

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  app.post('/api/projects/:id/generate', async (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!codeGenesisStore.getProject(projectId)) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    try {
      const project = await runAutonomousPipeline(projectId);
      res.json({ project });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Pipeline execution failed.' });
    }
  });

  app.put('/api/projects/:id/files', async (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const parsed = upsertFileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid file payload.' });
      return;
    }
    try {
      const file = await codeGenesisStore.upsertFile(projectId, parsed.data.path, parsed.data.content);
      res.json({ file, project: codeGenesisStore.getProject(projectId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save file.' });
    }
  });

  app.post('/api/projects/:id/run', async (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const project = codeGenesisStore.getProject(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const parsed = runSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid entryFile.' });
      return;
    }
    const settings = codeGenesisStore.getSettings();
    const result = await executeProjectInSandbox({
      files: project.files,
      entryFile: parsed.data.entryFile,
      timeoutMs: settings.sandboxTimeoutMs,
      memoryLimitMb: settings.sandboxMemoryMb,
    });
    const log = await codeGenesisStore.appendExecutionLog(projectId, {
      entryFile: result.entryFile,
      language: result.language,
      command: result.command,
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      durationMs: result.durationMs,
      memoryLimitMb: settings.sandboxMemoryMb,
      timeoutMs: settings.sandboxTimeoutMs,
    });
    res.json({ execution: log, project: codeGenesisStore.getProject(projectId) });
  });

  app.post('/api/projects/:id/debug', async (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const parsed = debugSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid debug request.' });
      return;
    }
    try {
      const record = await runDebuggerForProject(
        projectId,
        parsed.data.targetFile,
        parsed.data.errorContext
      );
      res.json({ debug: record, project: codeGenesisStore.getProject(projectId) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Debugging failed.' });
    }
  });

  app.post('/api/projects/:id/test', async (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const project = codeGenesisStore.getProject(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const settings = codeGenesisStore.getSettings();
    const testRun = await executeTestSuiteInSandbox({
      files: project.files,
      timeoutMs: settings.sandboxTimeoutMs,
    });
    const record = await codeGenesisStore.appendTestResult(projectId, {
      suiteName: testRun.suiteName,
      framework: testRun.framework,
      passedCount: testRun.passedCount,
      failedCount: testRun.failedCount,
      totalCount: testRun.totalCount,
      durationMs: testRun.durationMs,
      output: testRun.output,
      cases: testRun.cases,
    });
    res.json({ testResult: record, project: codeGenesisStore.getProject(projectId) });
  });

  app.post('/api/projects/:id/review', async (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    try {
      const review = await runCodeReviewForProject(projectId);
      res.json({ review, project: codeGenesisStore.getProject(projectId) });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Project not found.' });
    }
  });

  app.post('/api/projects/:id/versions', async (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    try {
      const label = typeof req.body?.label === 'string' && req.body.label.trim() ? req.body.label.trim() : `Snapshot ${new Date().toLocaleTimeString()}`;
      const summary = typeof req.body?.summary === 'string' ? req.body.summary : 'Manual workspace checkpoint.';
      const version = await codeGenesisStore.createVersionSnapshot(projectId, label, summary);
      res.status(201).json({ version, project: codeGenesisStore.getProject(projectId) });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Project not found.' });
    }
  });

  app.post('/api/projects/:id/versions/:versionId/restore', async (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const versionId = String(req.params.versionId);
    try {
      const project = await codeGenesisStore.restoreVersion(projectId, versionId);
      res.json({ project });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Version not found.' });
    }
  });

  app.post('/api/projects/:id/chat', async (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid message.' });
      return;
    }
    try {
      const result = await chatWithEngineer(projectId, parsed.data.message);
      res.json(result);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Project not found.' });
    }
  });

  app.get('/api/projects/:id/download', async (req: Request, res: Response) => {
    const project = codeGenesisStore.getProject(String(req.params.id));
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const zip = new JSZip();
    for (const file of project.files) {
      zip.file(file.path, file.content);
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'codegenesis-project';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.zip"`);
    res.send(buffer);
  });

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
    console.log(`[CODEGENESIS] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[CODEGENESIS] Fatal startup error:', err);
  process.exit(1);
});
