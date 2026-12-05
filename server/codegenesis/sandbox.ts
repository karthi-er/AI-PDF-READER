import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { ProjectFile, TestCaseDetail } from '../../src/codegenesis/types.ts';
import { evaluateSandboxSafety, sanitizeProjectPath } from '../../src/codegenesis/workspaceLogic.ts';

export interface SandboxRunOptions {
  files: ProjectFile[];
  entryFile: string;
  timeoutMs?: number;
  memoryLimitMb?: number;
}

export interface SandboxRunResult {
  entryFile: string;
  language: string;
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

const MAX_OUTPUT_BYTES = 64 * 1024;

function runProcessInDir(params: {
  cmd: string;
  args: string[];
  cwd: string;
  timeoutMs: number;
  extraEnv?: Record<string, string>;
}): Promise<{ exitCode: number; stdout: string; stderr: string; timedOut: boolean; durationMs: number }> {
  const startedAt = Date.now();
  return new Promise((resolve) => {
    const child = spawn(params.cmd, params.args, {
      cwd: params.cwd,
      env: {
        PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
        HOME: params.cwd,
        TMPDIR: params.cwd,
        PYTHONDONTWRITEBYTECODE: '1',
        PYTHONUNBUFFERED: '1',
        ...(params.extraEnv ?? {}),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, params.timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf8');
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf8');
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        exitCode: 1,
        stdout,
        stderr: `${stderr}\n${err.message}`.trim(),
        timedOut,
        durationMs: Date.now() - startedAt,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        exitCode: timedOut ? 124 : (code ?? 1),
        stdout: stdout.slice(0, MAX_OUTPUT_BYTES),
        stderr: timedOut
          ? `${stderr}\nExecution terminated: exceeded ${params.timeoutMs}ms sandbox time limit.`.trim()
          : stderr.slice(0, MAX_OUTPUT_BYTES),
        timedOut,
        durationMs: Date.now() - startedAt,
      });
    });
  });
}

async function prepareTempWorkspace(files: ProjectFile[]): Promise<string> {
  const workDir = path.join(os.tmpdir(), `codegenesis-sandbox-${randomUUID()}`);
  await fs.mkdir(workDir, { recursive: true });

  for (const file of files) {
    const cleanRel = sanitizeProjectPath(file.path);
    const fullPath = path.join(workDir, cleanRel);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, file.content, 'utf8');
  }
  return workDir;
}

export async function executeProjectInSandbox(options: SandboxRunOptions): Promise<SandboxRunResult> {
  const cleanEntry = sanitizeProjectPath(options.entryFile);
  const targetFile = options.files.find((f) => f.path === cleanEntry);
  if (!targetFile) {
    return {
      entryFile: cleanEntry,
      language: 'plaintext',
      command: `run ${cleanEntry}`,
      exitCode: 1,
      stdout: '',
      stderr: `Entry file "${cleanEntry}" does not exist in project workspace.`,
      durationMs: 0,
      timedOut: false,
    };
  }

  for (const file of options.files) {
    if (file.language === 'python' || file.language === 'javascript' || file.language === 'typescript') {
      const check = evaluateSandboxSafety(file.language, file.content);
      if (!check.allowed) {
        return {
          entryFile: cleanEntry,
          language: targetFile.language,
          command: `sandbox-preflight ${cleanEntry}`,
          exitCode: 126,
          stdout: '',
          stderr: `Sandbox Security Policy Blocked Execution:\n${check.violations.join('\n')}`,
          durationMs: 1,
          timedOut: false,
        };
      }
    }
  }

  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? 8000, 1000), 30000);
  const workDir = await prepareTempWorkspace(options.files);

  try {
    if (cleanEntry.endsWith('.py')) {
      const result = await runProcessInDir({
        cmd: 'python3',
        args: ['-B', cleanEntry],
        cwd: workDir,
        timeoutMs,
        extraEnv: { PYTHONPATH: workDir, PYTHONNOUSERSITE: '1' },
      });
      return {
        entryFile: cleanEntry,
        language: 'python',
        command: `python3 -B ${cleanEntry}`,
        ...result,
      };
    }

    if (cleanEntry.endsWith('.js') || cleanEntry.endsWith('.mjs')) {
      const result = await runProcessInDir({
        cmd: 'node',
        args: [cleanEntry],
        cwd: workDir,
        timeoutMs,
      });
      return {
        entryFile: cleanEntry,
        language: 'javascript',
        command: `node ${cleanEntry}`,
        ...result,
      };
    }

    if (cleanEntry.endsWith('.ts')) {
      const tsxBin = path.resolve(process.cwd(), 'node_modules/.bin/tsx');
      const result = await runProcessInDir({
        cmd: tsxBin,
        args: [cleanEntry],
        cwd: workDir,
        timeoutMs,
      });
      return {
        entryFile: cleanEntry,
        language: 'typescript',
        command: `tsx ${cleanEntry}`,
        ...result,
      };
    }

    return {
      entryFile: cleanEntry,
      language: targetFile.language,
      command: `inspect ${cleanEntry}`,
      exitCode: 0,
      stdout: `File ${cleanEntry} validated (${targetFile.content.length} bytes). Select a .py, .js, or .ts file to execute runtime logic.`,
      stderr: '',
      durationMs: 2,
      timedOut: false,
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export function parsePythonUnittestOutput(rawOutput: string): {
  passedCount: number;
  failedCount: number;
  totalCount: number;
  cases: TestCaseDetail[];
} {
  const cases: TestCaseDetail[] = [];
  const lines = rawOutput.split(/\r?\n/);

  for (const line of lines) {
    const match = line.match(/^([a-zA-Z0-9_]+)\s*\([^)]+\)\s*\.\.\.\s*(ok|FAIL|ERROR)/);
    if (match) {
      cases.push({
        name: match[1],
        status: match[2] === 'ok' ? 'passed' : 'failed',
        durationMs: 12,
      });
    }
  }

  const ranMatch = rawOutput.match(/Ran\s+(\d+)\s+test/i);
  const totalCount = ranMatch ? Number(ranMatch[1]) : cases.length;
  const failedMatches = rawOutput.match(/failures=(\d+)/i);
  const errorMatches = rawOutput.match(/errors=(\d+)/i);
  const failedFromSummary =
    (failedMatches ? Number(failedMatches[1]) : 0) + (errorMatches ? Number(errorMatches[1]) : 0);

  const failedCount = cases.length > 0
    ? cases.filter((c) => c.status === 'failed').length
    : failedFromSummary;
  const passedCount = Math.max(0, totalCount - failedCount);

  return { passedCount, failedCount, totalCount, cases };
}

export async function executeTestSuiteInSandbox(params: {
  files: ProjectFile[];
  timeoutMs?: number;
}): Promise<{
  framework: 'unittest' | 'node:test';
  suiteName: string;
  passedCount: number;
  failedCount: number;
  totalCount: number;
  durationMs: number;
  output: string;
  cases: TestCaseDetail[];
  exitCode: number;
}> {
  const pyTests = params.files.filter((f) => f.path.endsWith('.py') && f.path.includes('test'));
  const jsTests = params.files.filter(
    (f) => (f.path.endsWith('.test.ts') || f.path.endsWith('.test.js')) && f.path.includes('test')
  );

  for (const file of params.files) {
    if (file.language === 'python' || file.language === 'javascript' || file.language === 'typescript') {
      const check = evaluateSandboxSafety(file.language, file.content);
      if (!check.allowed) {
        return {
          framework: pyTests.length > 0 ? 'unittest' : 'node:test',
          suiteName: 'Sandbox Policy Gate',
          passedCount: 0,
          failedCount: 1,
          totalCount: 1,
          durationMs: 1,
          output: check.violations.join('\n'),
          cases: [{ name: 'sandbox_security_policy', status: 'failed', durationMs: 1, message: check.violations[0] }],
          exitCode: 126,
        };
      }
    }
  }

  const workDir = await prepareTempWorkspace(params.files);
  const timeoutMs = Math.min(Math.max(params.timeoutMs ?? 12000, 2000), 30000);

  try {
    if (pyTests.length > 0) {
      const testDir = pyTests[0].path.includes('/') ? path.dirname(pyTests[0].path) : '.';
      const result = await runProcessInDir({
        cmd: 'python3',
        args: ['-B', '-m', 'unittest', 'discover', '-s', testDir, '-p', 'test*.py', '-v'],
        cwd: workDir,
        timeoutMs,
        extraEnv: { PYTHONPATH: workDir, PYTHONNOUSERSITE: '1' },
      });
      const combinedOutput = [result.stdout, result.stderr].filter(Boolean).join('\n');
      const parsed = parsePythonUnittestOutput(combinedOutput);
      return {
        framework: 'unittest',
        suiteName: `${testDir}/test*.py`,
        passedCount: parsed.passedCount,
        failedCount: parsed.failedCount,
        totalCount: parsed.totalCount,
        durationMs: result.durationMs,
        output: combinedOutput,
        cases: parsed.cases,
        exitCode: result.exitCode,
      };
    }

    if (jsTests.length > 0) {
      const tsxBin = path.resolve(process.cwd(), 'node_modules/.bin/tsx');
      const result = await runProcessInDir({
        cmd: tsxBin,
        args: ['--test', ...jsTests.map((t) => t.path)],
        cwd: workDir,
        timeoutMs,
      });
      const combinedOutput = [result.stdout, result.stderr].filter(Boolean).join('\n');
      const passMatch = combinedOutput.match(/# pass (\d+)/);
      const failMatch = combinedOutput.match(/# fail (\d+)/);
      const passedCount = passMatch ? Number(passMatch[1]) : (result.exitCode === 0 ? 1 : 0);
      const failedCount = failMatch ? Number(failMatch[1]) : (result.exitCode === 0 ? 0 : 1);
      return {
        framework: 'node:test',
        suiteName: jsTests.map((t) => t.path).join(', '),
        passedCount,
        failedCount,
        totalCount: passedCount + failedCount,
        durationMs: result.durationMs,
        output: combinedOutput,
        cases: [],
        exitCode: result.exitCode,
      };
    }

    return {
      framework: 'unittest',
      suiteName: 'No Test Suite Found',
      passedCount: 0,
      failedCount: 0,
      totalCount: 0,
      durationMs: 0,
      output: 'No test files matched pattern test*.py or *.test.ts.',
      cases: [],
      exitCode: 0,
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
