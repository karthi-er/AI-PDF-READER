import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  AGENT_DEFINITIONS,
  type AgentExecutionLog,
  type CodeExecutionLog,
  type DebuggingHistoryEntry,
  type ProjectFile,
  type ProjectRecord,
  type ProjectVersion,
  type TestResultRecord,
  type UserSettings,
} from '../../src/codegenesis/types.ts';
import {
  detectLanguage,
  inferModuleGroup,
  sanitizeProjectPath,
} from '../../src/codegenesis/workspaceLogic.ts';
import { createSeededStudentManagementProject } from './seedProject.ts';

interface PersistedState {
  projects: ProjectRecord[];
  settings: UserSettings;
}

export type ProjectEventPayload = {
  type: string;
  projectId: string;
  timestamp: string;
  data: unknown;
};

type EventListener = (event: ProjectEventPayload) => void;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'codegenesis-store.json');

const DEFAULT_SETTINGS: UserSettings = {
  llmProvider: 'gemini',
  endpointUrl: 'http://localhost:11434',
  modelName: 'gemini-3.1-flash-lite',
  sandboxTimeoutMs: 8000,
  sandboxMemoryMb: 256,
  autoDebugOnError: true,
  updatedAt: new Date().toISOString(),
};

class CodeGenesisStore {
  private state: PersistedState = {
    projects: [],
    settings: DEFAULT_SETTINGS,
  };
  private listeners = new Map<string, Set<EventListener>>();
  private writeQueue: Promise<void> = Promise.resolve();

  async init(): Promise<void> {
    await fs.mkdir(DATA_DIR, { recursive: true });
    try {
      const raw = await fs.readFile(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PersistedState;
      if (Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        this.state = {
          projects: parsed.projects,
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
        };
        return;
      }
    } catch {
      // Seed initial project below
    }

    this.state = {
      projects: [createSeededStudentManagementProject()],
      settings: DEFAULT_SETTINGS,
    };
    await this.persist();
  }

  private async persist(): Promise<void> {
    const payload = JSON.stringify(this.state, null, 2);
    this.writeQueue = this.writeQueue.then(() => fs.writeFile(STORE_PATH, payload, 'utf8'));
    await this.writeQueue;
  }

  subscribe(projectId: string, listener: EventListener): () => void {
    let set = this.listeners.get(projectId);
    if (!set) {
      set = new Set();
      this.listeners.set(projectId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.listeners.delete(projectId);
      }
    };
  }

  emit(projectId: string, type: string, data: unknown): void {
    const event: ProjectEventPayload = {
      type,
      projectId,
      timestamp: new Date().toISOString(),
      data,
    };
    const set = this.listeners.get(projectId);
    if (set) {
      for (const listener of set) {
        listener(event);
      }
    }
  }

  getSettings(): UserSettings {
    return { ...this.state.settings };
  }

  async updateSettings(patch: Partial<UserSettings>): Promise<UserSettings> {
    this.state.settings = {
      ...this.state.settings,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.persist();
    return this.getSettings();
  }

  listProjects(): ProjectRecord[] {
    return [...this.state.projects].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  getProject(id: string): ProjectRecord | undefined {
    return this.state.projects.find((p) => p.id === id);
  }

  async createProject(input: {
    name: string;
    prompt: string;
    stack: string;
    description?: string;
    ownerId?: string;
  }): Promise<ProjectRecord> {
    const now = new Date().toISOString();
    const project: ProjectRecord = {
      id: `proj_${randomUUID().slice(0, 8)}`,
      ownerId: input.ownerId || 'local-workspace',
      name: input.name.trim(),
      description: input.description?.trim() || input.prompt.slice(0, 180),
      prompt: input.prompt.trim(),
      stack: input.stack.trim(),
      status: 'draft',
      activeAgent: null,
      healthScore: 0,
      files: [],
      requirements: null,
      architecture: null,
      agentTasks: AGENT_DEFINITIONS.map((def) => ({
        id: `task_${def.id}`,
        agentId: def.id,
        agentName: def.name,
        stepOrder: def.stepOrder,
        status: 'pending',
        summary: 'Queued for autonomous synthesis.',
        durationMs: 0,
        updatedAt: now,
      })),
      agentLogs: [],
      executionLogs: [],
      debuggingHistory: [],
      testResults: [],
      codeReview: null,
      versions: [],
      createdAt: now,
      updatedAt: now,
    };

    this.state.projects.unshift(project);
    await this.persist();
    return project;
  }

  async saveProject(project: ProjectRecord): Promise<void> {
    project.updatedAt = new Date().toISOString();
    const idx = this.state.projects.findIndex((p) => p.id === project.id);
    if (idx === -1) {
      this.state.projects.unshift(project);
    } else {
      this.state.projects[idx] = project;
    }
    await this.persist();
  }

  async deleteProject(id: string): Promise<boolean> {
    const before = this.state.projects.length;
    this.state.projects = this.state.projects.filter((p) => p.id !== id);
    if (this.state.projects.length === before) return false;
    await this.persist();
    return true;
  }

  async upsertFile(projectId: string, rawPath: string, content: string): Promise<ProjectFile> {
    const project = this.getProject(projectId);
    if (!project) throw new Error('Project not found');
    const cleanPath = sanitizeProjectPath(rawPath);
    const now = new Date().toISOString();
    const existing = project.files.find((f) => f.path === cleanPath);
    if (existing) {
      existing.content = content;
      existing.language = detectLanguage(cleanPath);
      existing.moduleGroup = inferModuleGroup(cleanPath);
      existing.updatedAt = now;
      await this.saveProject(project);
      this.emit(projectId, 'file:updated', existing);
      return existing;
    }

    const created: ProjectFile = {
      id: `file_${randomUUID().slice(0, 8)}`,
      path: cleanPath,
      language: detectLanguage(cleanPath),
      content,
      updatedAt: now,
      moduleGroup: inferModuleGroup(cleanPath),
    };
    project.files.push(created);
    await this.saveProject(project);
    this.emit(projectId, 'file:updated', created);
    return created;
  }

  async appendAgentLog(
    projectId: string,
    entry: Omit<AgentExecutionLog, 'id' | 'createdAt'>
  ): Promise<AgentExecutionLog> {
    const project = this.getProject(projectId);
    if (!project) throw new Error('Project not found');
    const log: AgentExecutionLog = {
      ...entry,
      id: `log_${randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    project.agentLogs.unshift(log);
    if (project.agentLogs.length > 200) {
      project.agentLogs = project.agentLogs.slice(0, 200);
    }
    await this.saveProject(project);
    this.emit(projectId, 'agent:log', log);
    return log;
  }

  async appendExecutionLog(
    projectId: string,
    entry: Omit<CodeExecutionLog, 'id' | 'createdAt'>
  ): Promise<CodeExecutionLog> {
    const project = this.getProject(projectId);
    if (!project) throw new Error('Project not found');
    const exec: CodeExecutionLog = {
      ...entry,
      id: `exec_${randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    project.executionLogs.unshift(exec);
    if (project.executionLogs.length > 50) {
      project.executionLogs = project.executionLogs.slice(0, 50);
    }
    await this.saveProject(project);
    this.emit(projectId, 'execution:result', exec);
    return exec;
  }

  async appendDebuggingHistory(
    projectId: string,
    entry: Omit<DebuggingHistoryEntry, 'id' | 'createdAt'>
  ): Promise<DebuggingHistoryEntry> {
    const project = this.getProject(projectId);
    if (!project) throw new Error('Project not found');
    const record: DebuggingHistoryEntry = {
      ...entry,
      id: `dbg_${randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    project.debuggingHistory.unshift(record);
    await this.saveProject(project);
    this.emit(projectId, 'debug:result', record);
    return record;
  }

  async appendTestResult(
    projectId: string,
    entry: Omit<TestResultRecord, 'id' | 'createdAt'>
  ): Promise<TestResultRecord> {
    const project = this.getProject(projectId);
    if (!project) throw new Error('Project not found');
    const record: TestResultRecord = {
      ...entry,
      id: `tst_${randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    project.testResults.unshift(record);
    await this.saveProject(project);
    this.emit(projectId, 'test:result', record);
    return record;
  }

  async createVersionSnapshot(projectId: string, label: string, summary: string): Promise<ProjectVersion> {
    const project = this.getProject(projectId);
    if (!project) throw new Error('Project not found');
    const version: ProjectVersion = {
      id: `ver_${randomUUID().slice(0, 8)}`,
      label,
      summary,
      fileCount: project.files.length,
      snapshotFiles: project.files.map((f) => ({
        path: f.path,
        language: f.language,
        content: f.content,
      })),
      createdAt: new Date().toISOString(),
    };
    project.versions.unshift(version);
    if (project.versions.length > 30) {
      project.versions = project.versions.slice(0, 30);
    }
    await this.saveProject(project);
    return version;
  }

  async restoreVersion(projectId: string, versionId: string): Promise<ProjectRecord> {
    const project = this.getProject(projectId);
    if (!project) throw new Error('Project not found');
    const version = project.versions.find((v) => v.id === versionId);
    if (!version) throw new Error('Version snapshot not found');
    const now = new Date().toISOString();
    project.files = version.snapshotFiles.map((sf) => ({
      id: `file_${randomUUID().slice(0, 8)}`,
      path: sf.path,
      language: sf.language,
      content: sf.content,
      updatedAt: now,
      moduleGroup: inferModuleGroup(sf.path),
    }));
    await this.saveProject(project);
    this.emit(projectId, 'project:updated', project);
    return project;
  }
}

export const codeGenesisStore = new CodeGenesisStore();
