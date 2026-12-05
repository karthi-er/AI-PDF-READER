import type { AgentTaskRecord, ProjectFile, TreeNode } from './types.ts';

const SAFE_PATH_REGEX = /^[a-zA-Z0-9._\-/]+$/;

export function sanitizeProjectPath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, '/').trim().replace(/^\/+/, '');
  if (!normalized || normalized.length > 240) {
    throw new Error('Invalid file path: path must be between 1 and 240 characters.');
  }
  if (normalized.includes('\0') || normalized.includes('..') || normalized.startsWith('/')) {
    throw new Error(`Unsafe file path rejected: "${rawPath}"`);
  }
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some((s) => s === '.' || s === '..')) {
    throw new Error(`Invalid path segments in "${rawPath}"`);
  }
  const clean = segments.join('/');
  if (!SAFE_PATH_REGEX.test(clean)) {
    throw new Error(`Path contains unsupported characters: "${clean}"`);
  }
  return clean;
}

export function detectLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  const base = lower.split('/').pop() ?? lower;
  if (base === 'dockerfile' || base.startsWith('dockerfile.')) return 'dockerfile';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.sql')) return 'sql';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'yaml';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.html')) return 'html';
  if (lower.endsWith('.txt') || lower.endsWith('.ini') || lower.endsWith('.env')) return 'ini';
  return 'plaintext';
}

export function inferModuleGroup(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.includes('test')) return 'tests';
  if (lower.includes('docker') || lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'sandbox';
  if (lower.endsWith('.md') || lower.startsWith('docs/')) return 'docs';
  if (lower.includes('model') || lower.includes('schema') || lower.endsWith('.sql') || lower.includes('alembic')) return 'database';
  if (lower.startsWith('frontend/') || lower.endsWith('.tsx') || lower.endsWith('.css') || lower.endsWith('.html')) return 'frontend';
  return 'backend';
}

export function buildFileTree(files: ProjectFile[]): TreeNode[] {
  const root: TreeNode[] = [];

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    let currentLevel = root;
    let currentPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isLast = i === parts.length - 1;

      let existing = currentLevel.find((node) => node.name === part && node.type === (isLast ? 'file' : 'folder'));
      if (!existing) {
        existing = isLast
          ? {
              name: part,
              path: file.path,
              type: 'file',
              language: file.language || detectLanguage(file.path),
            }
          : {
              name: part,
              path: currentPath,
              type: 'folder',
              children: [],
            };
        currentLevel.push(existing);
      }
      if (!isLast && existing.children) {
        currentLevel = existing.children;
      }
    }
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.children) sortNodes(node.children);
    }
    return nodes;
  };

  return sortNodes(root);
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_./]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

export function retrieveRelevantFiles(
  files: ProjectFile[],
  query: string,
  topK = 4
): Array<{ file: ProjectFile; score: number }> {
  const queryTokens = new Set(tokenize(query));
  if (queryTokens.size === 0) {
    return files.slice(0, topK).map((file) => ({ file, score: 0.1 }));
  }

  const scored = files.map((file) => {
    const pathTokens = tokenize(file.path);
    const contentTokens = tokenize(file.content.slice(0, 6000));
    let score = 0;

    for (const token of queryTokens) {
      if (file.path.toLowerCase().includes(token)) score += 3.0;
      if (pathTokens.includes(token)) score += 2.0;
      let occurrences = 0;
      for (const ct of contentTokens) {
        if (ct === token) occurrences++;
      }
      if (occurrences > 0) {
        score += Math.min(4, 1 + Math.log2(occurrences));
      }
    }

    return { file, score };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export interface SandboxSafetyResult {
  allowed: boolean;
  violations: string[];
}

const BLOCKED_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\brm\s+-rf\s+\//i, reason: 'Destructive filesystem wipe command is blocked.' },
  { pattern: /\bos\.system\s*\(/i, reason: 'Direct os.system shell execution is restricted in sandbox.' },
  { pattern: /\bsubprocess\.(Popen|run|call)\s*\([^)]*shell\s*=\s*True/i, reason: 'Shell=True subprocess execution is blocked.' },
  { pattern: /\bctypes\b/i, reason: 'Low-level native memory access via ctypes is restricted.' },
  { pattern: /\bsocket\.(socket|create_connection)\s*\(/i, reason: 'Outbound raw network sockets are disabled in isolated sandbox.' },
  { pattern: /require\s*\(\s*['"]child_process['"]\s*\)/i, reason: 'Spawning child_process inside sandboxed JS is blocked.' },
  { pattern: /\bimport\s+.*from\s+['"]node:child_process['"]/i, reason: 'Spawning node:child_process inside sandboxed JS is blocked.' },
  { pattern: /process\.exit\s*\(\s*99\s*\)/i, reason: 'Reserved sandbox control exit code.' },
];

export function evaluateSandboxSafety(language: string, code: string): SandboxSafetyResult {
  const violations: string[] = [];
  if (code.length > 250_000) {
    violations.push('Source file exceeds 250 KB sandbox execution cap.');
  }
  for (const rule of BLOCKED_PATTERNS) {
    if (rule.pattern.test(code)) {
      violations.push(`[${language}] ${rule.reason}`);
    }
  }
  return {
    allowed: violations.length === 0,
    violations,
  };
}

export function applySearchReplacePatch(
  originalContent: string,
  searchBlock: string,
  replaceBlock: string
): { updated: string; applied: boolean } {
  if (!searchBlock) {
    return { updated: originalContent, applied: false };
  }
  const index = originalContent.indexOf(searchBlock);
  if (index === -1) {
    return { updated: originalContent, applied: false };
  }
  const updated =
    originalContent.slice(0, index) +
    replaceBlock +
    originalContent.slice(index + searchBlock.length);
  return { updated, applied: true };
}

export function computeAgentPipelineSummary(tasks: AgentTaskRecord[]): {
  total: number;
  completed: number;
  running: number;
  failed: number;
  percent: number;
} {
  const total = tasks.length || 8;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const running = tasks.filter((t) => t.status === 'running').length;
  const failed = tasks.filter((t) => t.status === 'failed').length;
  const percent = Math.round((completed / total) * 100);
  return { total, completed, running, failed, percent };
}
