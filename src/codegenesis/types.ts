export type AgentId =
  | 'requirement_analyst'
  | 'software_architect'
  | 'code_generator'
  | 'code_executor'
  | 'ai_debugger'
  | 'testing_agent'
  | 'code_reviewer'
  | 'documentation_agent';

export type AgentStatus = 'pending' | 'running' | 'completed' | 'failed';

export type AppSection =
  | 'dashboard'
  | 'new_project'
  | 'ai_engineer'
  | 'workspace'
  | 'code_editor'
  | 'terminal'
  | 'debugging'
  | 'testing'
  | 'agent_monitor'
  | 'history'
  | 'settings';

export type LlmProvider = 'gemini' | 'ollama' | 'openai-compatible';

export interface AgentMetadata {
  id: AgentId;
  stepOrder: number;
  name: string;
  shortName: string;
  role: string;
  accentColor: string;
}

export const AGENT_DEFINITIONS: AgentMetadata[] = [
  {
    id: 'requirement_analyst',
    stepOrder: 1,
    name: 'Requirement Analyst',
    shortName: 'Analyst',
    role: 'Extracts functional, non-functional, and data entity specifications from natural language.',
    accentColor: '#22D3EE',
  },
  {
    id: 'software_architect',
    stepOrder: 2,
    name: 'Software Architect',
    shortName: 'Architect',
    role: 'Designs system topology, database schema, REST API contracts, and folder structure.',
    accentColor: '#38BDF8',
  },
  {
    id: 'code_generator',
    stepOrder: 3,
    name: 'Code Generation Agent',
    shortName: 'CodeGen',
    role: 'Synthesizes modular backend, frontend, database models, and Docker artifacts.',
    accentColor: '#06B6D4',
  },
  {
    id: 'code_executor',
    stepOrder: 4,
    name: 'Code Execution Agent',
    shortName: 'Executor',
    role: 'Runs generated code inside resource-bounded isolated sandboxes with telemetry.',
    accentColor: '#10B981',
  },
  {
    id: 'ai_debugger',
    stepOrder: 5,
    name: 'AI Debugging Agent',
    shortName: 'Debugger',
    role: 'Diagnoses compiler/runtime errors, patches root causes, and verifies fixes.',
    accentColor: '#F59E0B',
  },
  {
    id: 'testing_agent',
    stepOrder: 6,
    name: 'Testing Agent',
    shortName: 'Testing',
    role: 'Generates automated unit/integration test suites and executes them for pass/fail proof.',
    accentColor: '#34D399',
  },
  {
    id: 'code_reviewer',
    stepOrder: 7,
    name: 'Code Review Agent',
    shortName: 'Reviewer',
    role: 'Audits security posture, modularity, duplication, and maintainability score.',
    accentColor: '#818CF8',
  },
  {
    id: 'documentation_agent',
    stepOrder: 8,
    name: 'Documentation Agent',
    shortName: 'Docs',
    role: 'Produces README, API reference, architecture blueprint, and user manual.',
    accentColor: '#67E8F9',
  },
];

export interface ProjectFile {
  id: string;
  path: string;
  language: string;
  content: string;
  updatedAt: string;
  moduleGroup?: string;
}

export interface RequirementSpec {
  id: string;
  projectName: string;
  summary: string;
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  entities: Array<{ name: string; fields: string[] }>;
  missingInformation: string[];
  createdAt: string;
}

export interface ArchitectureNode {
  id: string;
  label: string;
  layer: 'frontend' | 'backend' | 'database' | 'sandbox' | 'tests' | 'docs';
  files: string[];
}

export interface ArchitectureEdge {
  from: string;
  to: string;
  protocol: string;
}

export interface ArchitectureBlueprint {
  overview: string;
  techStack: string[];
  databaseTables: Array<{ name: string; columns: string[] }>;
  apiEndpoints: Array<{ method: string; path: string; summary: string }>;
  folderStructure: string[];
  nodes: ArchitectureNode[];
  edges: ArchitectureEdge[];
}

export interface AgentTaskRecord {
  id: string;
  agentId: AgentId;
  agentName: string;
  stepOrder: number;
  status: AgentStatus;
  summary: string;
  durationMs: number;
  outputPreview?: string;
  updatedAt: string;
}

export interface AgentExecutionLog {
  id: string;
  agentId: AgentId;
  agentName: string;
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
  createdAt: string;
}

export interface CodeExecutionLog {
  id: string;
  entryFile: string;
  language: string;
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  memoryLimitMb: number;
  timeoutMs: number;
  createdAt: string;
}

export interface DebuggingHistoryEntry {
  id: string;
  targetFile: string;
  errorSummary: string;
  rootCause: string;
  patchSummary: string;
  resolved: boolean;
  beforeSnippet?: string;
  afterSnippet?: string;
  createdAt: string;
}

export interface TestCaseDetail {
  name: string;
  status: 'passed' | 'failed';
  durationMs: number;
  message?: string;
}

export interface TestResultRecord {
  id: string;
  suiteName: string;
  framework: 'pytest' | 'unittest' | 'node:test';
  passedCount: number;
  failedCount: number;
  totalCount: number;
  durationMs: number;
  output: string;
  cases: TestCaseDetail[];
  createdAt: string;
}

export interface CodeReviewReport {
  score: number;
  securityStatus: 'hardened' | 'attention' | 'critical';
  findings: Array<{
    severity: 'info' | 'medium' | 'high';
    file: string;
    message: string;
    recommendation: string;
  }>;
  summary: string;
  updatedAt: string;
}

export interface ProjectVersion {
  id: string;
  label: string;
  summary: string;
  fileCount: number;
  snapshotFiles: Array<{ path: string; language: string; content: string }>;
  createdAt: string;
}

export interface UserSettings {
  llmProvider: LlmProvider;
  endpointUrl: string;
  modelName: string;
  sandboxTimeoutMs: number;
  sandboxMemoryMb: number;
  autoDebugOnError: boolean;
  updatedAt: string;
}

export interface ProjectRecord {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  prompt: string;
  stack: string;
  status: 'draft' | 'synthesizing' | 'ready' | 'failed' | 'archived';
  activeAgent: AgentId | null;
  healthScore: number;
  files: ProjectFile[];
  requirements: RequirementSpec | null;
  architecture: ArchitectureBlueprint | null;
  agentTasks: AgentTaskRecord[];
  agentLogs: AgentExecutionLog[];
  executionLogs: CodeExecutionLog[];
  debuggingHistory: DebuggingHistoryEntry[];
  testResults: TestResultRecord[];
  codeReview: CodeReviewReport | null;
  versions: ProjectVersion[];
  createdAt: string;
  updatedAt: string;
}

export interface TreeNode {
  name: string;
  path: string;
  type: 'folder' | 'file';
  language?: string;
  children?: TreeNode[];
}
