import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeProjectPath,
  detectLanguage,
  buildFileTree,
  retrieveRelevantFiles,
  evaluateSandboxSafety,
  applySearchReplacePatch,
  computeAgentPipelineSummary,
} from './workspaceLogic.ts';
import type { AgentTaskRecord, ProjectFile } from './types.ts';

test('sanitizeProjectPath normalizes safe paths and rejects traversal attacks', () => {
  assert.equal(sanitizeProjectPath('/app/main.py'), 'app/main.py');
  assert.equal(sanitizeProjectPath('frontend\\src\\App.tsx'), 'frontend/src/App.tsx');
  assert.throws(() => sanitizeProjectPath('../../etc/passwd'), /Unsafe file path/);
  assert.throws(() => sanitizeProjectPath('app/../secret.py'), /Unsafe file path/);
  assert.throws(() => sanitizeProjectPath('bad\0path.py'), /Unsafe file path/);
});

test('detectLanguage resolves Python, TypeScript, SQL, Docker, and Markdown accurately', () => {
  assert.equal(detectLanguage('backend/app/main.py'), 'python');
  assert.equal(detectLanguage('frontend/src/Dashboard.tsx'), 'typescript');
  assert.equal(detectLanguage('db/schema.sql'), 'sql');
  assert.equal(detectLanguage('Dockerfile'), 'dockerfile');
  assert.equal(detectLanguage('README.md'), 'markdown');
});

test('buildFileTree sorts folders before files alphabetically', () => {
  const files: ProjectFile[] = [
    { id: '1', path: 'README.md', language: 'markdown', content: '# Docs', updatedAt: '' },
    { id: '2', path: 'app/models.py', language: 'python', content: '', updatedAt: '' },
    { id: '3', path: 'app/main.py', language: 'python', content: '', updatedAt: '' },
  ];
  const tree = buildFileTree(files);
  assert.equal(tree[0].type, 'folder');
  assert.equal(tree[0].name, 'app');
  assert.equal(tree[0].children?.map((c) => c.name).join(','), 'main.py,models.py');
  assert.equal(tree[1].name, 'README.md');
});

test('retrieveRelevantFiles ranks files matching error query highest', () => {
  const files: ProjectFile[] = [
    { id: '1', path: 'app/auth.py', language: 'python', content: 'def verify_jwt_token(token): pass', updatedAt: '' },
    { id: '2', path: 'app/attendance.py', language: 'python', content: 'def mark_attendance(student_id, present): return student_id', updatedAt: '' },
    { id: '3', path: 'README.md', language: 'markdown', content: 'Student management overview', updatedAt: '' },
  ];
  const ranked = retrieveRelevantFiles(files, 'NameError in attendance mark_attendance student_id', 2);
  assert.equal(ranked[0].file.path, 'app/attendance.py');
});

test('evaluateSandboxSafety permits clean Python/JS code and blocks unsafe system escapes', () => {
  const safe = evaluateSandboxSafety('python', 'def add(a, b):\n  return a + b\nprint(add(2, 3))');
  assert.equal(safe.allowed, true);

  const unsafePy = evaluateSandboxSafety('python', 'import os\nos.system("rm -rf /")');
  assert.equal(unsafePy.allowed, false);
  assert.ok(unsafePy.violations.length >= 1);

  const unsafeJs = evaluateSandboxSafety('javascript', 'const cp = require("child_process");');
  assert.equal(unsafeJs.allowed, false);
});

test('applySearchReplacePatch replaces exact block deterministically', () => {
  const src = 'def calc(x):\n    return x / 0\n';
  const res = applySearchReplacePatch(src, 'return x / 0', 'return x / 1 if x else 0');
  assert.equal(res.applied, true);
  assert.match(res.updated, /return x \/ 1 if x else 0/);
});

test('computeAgentPipelineSummary calculates completion percentage accurately', () => {
  const tasks: AgentTaskRecord[] = [
    { id: '1', agentId: 'requirement_analyst', agentName: 'Analyst', stepOrder: 1, status: 'completed', summary: '', durationMs: 100, updatedAt: '' },
    { id: '2', agentId: 'software_architect', agentName: 'Architect', stepOrder: 2, status: 'completed', summary: '', durationMs: 100, updatedAt: '' },
    { id: '3', agentId: 'code_generator', agentName: 'CodeGen', stepOrder: 3, status: 'running', summary: '', durationMs: 0, updatedAt: '' },
    { id: '4', agentId: 'code_executor', agentName: 'Executor', stepOrder: 4, status: 'pending', summary: '', durationMs: 0, updatedAt: '' },
  ];
  const summary = computeAgentPipelineSummary(tasks);
  assert.equal(summary.completed, 2);
  assert.equal(summary.running, 1);
  assert.equal(summary.percent, 50);
});
