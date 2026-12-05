import {
  Bug,
  CheckCircle2,
  Clock,
  FlaskConical,
  History,
  Play,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import type {
  AgentId,
  LlmProvider,
  ProjectFile,
  ProjectRecord,
  UserSettings,
} from '../codegenesis/types.ts';
import { FileExplorerTree } from './FileExplorerTree.tsx';
import { MonacoCodePanel } from './MonacoCodePanel.tsx';
import { ThreeViewport } from './ThreeViewport.tsx';

export function WorkspaceIdeView({
  project,
  activeFile,
  editorContent,
  dirtyPaths,
  isRunning,
  isDebugging,
  isTesting,
  onSelectFile,
  onCreateFile,
  onChangeCode,
  onSaveFile,
  onRunFile,
  onDebugFile,
  onRunTests,
  onSelectAgent,
}: {
  project: ProjectRecord;
  activeFile: ProjectFile | undefined;
  editorContent: string;
  dirtyPaths: Set<string>;
  isRunning: boolean;
  isDebugging: boolean;
  isTesting: boolean;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string) => Promise<void>;
  onChangeCode: (content: string) => void;
  onSaveFile: () => Promise<void>;
  onRunFile: (entryFile: string) => Promise<void>;
  onDebugFile: (targetFile: string, errorContext: string) => Promise<void>;
  onRunTests: () => Promise<void>;
  onSelectAgent: (id: AgentId | null) => void;
}) {
  const [bottomTab, setBottomTab] = useState<'terminal' | 'errors' | 'tests'>('terminal');
  const latestExec = project.executionLogs[0];
  const latestTest = project.testResults[0];
  const hasError = Boolean(latestExec && (latestExec.exitCode !== 0 || latestExec.stderr.trim().length > 0));

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col overflow-hidden">
      {/* Top 3 Columns: Left Explorer | Center Monaco | Right 3D & Agent Activity */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        {/* Left: Project Explorer */}
        <div className="min-h-[180px] border-b border-slate-800 lg:col-span-2 lg:border-r lg:border-b-0">
          <FileExplorerTree
            files={project.files}
            selectedPath={activeFile?.path ?? ''}
            dirtyPaths={dirtyPaths}
            onSelectFile={onSelectFile}
            onCreateFile={onCreateFile}
          />
        </div>

        {/* Center: Monaco Editor */}
        <div className="flex min-h-[280px] flex-col border-b border-slate-800 lg:col-span-7 lg:border-r lg:border-b-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0B1224] px-3 py-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="truncate font-mono text-xs text-cyan-300">
                {activeFile?.path ?? 'No file selected'}
              </span>
              {activeFile && dirtyPaths.has(activeFile.path) && (
                <span className="text-[11px] font-medium text-amber-400">(unsaved)</span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onSaveFile}
                disabled={!activeFile}
                className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:border-cyan-500/50 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => activeFile && onRunFile(activeFile.path)}
                disabled={!activeFile || isRunning}
                className="flex items-center gap-1 rounded bg-cyan-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{isRunning ? 'Running...' : 'Run'}</span>
              </button>
              {hasError && activeFile && (
                <button
                  type="button"
                  onClick={() =>
                    onDebugFile(
                      latestExec.entryFile || activeFile.path,
                      latestExec.stderr || `Exit code ${latestExec.exitCode}`
                    )
                  }
                  disabled={isDebugging}
                  className="flex items-center gap-1 rounded bg-amber-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  <Bug className="h-3.5 w-3.5" />
                  <span>{isDebugging ? 'Fixing...' : 'AI Fix'}</span>
                </button>
              )}
            </div>
          </div>
          <div className="min-h-0 flex-1">
            {activeFile ? (
              <MonacoCodePanel
                path={activeFile.path}
                language={activeFile.language}
                value={editorContent}
                onChange={onChangeCode}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Select or create a file to edit in Monaco.
              </div>
            )}
          </div>
        </div>

        {/* Right: 3D Compact Core + AI Agent Activity */}
        <div className="flex min-h-[220px] flex-col bg-[#080E1E] lg:col-span-3">
          <div className="p-2.5">
            <ThreeViewport
              tasks={project.agentTasks}
              archNodes={project.architecture?.nodes ?? []}
              selectedAgentId={project.activeAgent}
              onSelectEntity={(sel) => {
                if (sel.kind === 'agent') onSelectAgent(sel.id as AgentId);
              }}
              className="h-[195px]"
              compact
            />
          </div>
          <div className="border-t border-slate-800 px-3 py-2">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Agent Activity Feed
            </span>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-3">
            {project.agentTasks.map((task) => (
              <div key={task.id} className="rounded-lg border border-slate-800/80 bg-[#0B1224] p-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-200">{task.agentName}</span>
                  <span
                    className={`font-mono uppercase ${
                      task.status === 'completed'
                        ? 'text-emerald-400'
                        : task.status === 'running'
                          ? 'text-amber-300'
                          : task.status === 'failed'
                            ? 'text-rose-400'
                            : 'text-slate-500'
                    }`}
                  >
                    {task.status}
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">{task.summary}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Panel: Terminal / Errors / Tests */}
      <div className="flex h-52 shrink-0 flex-col border-t border-slate-800 bg-[#060B18]">
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#0B1224] px-3 py-1">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'terminal', label: 'Terminal Output' },
                { id: 'errors', label: `Errors (${hasError ? 1 : 0})` },
                { id: 'tests', label: 'Test Results' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBottomTab(tab.id)}
                className={`rounded px-2.5 py-1 text-xs font-medium ${
                  bottomTab === tab.id
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onRunTests}
            disabled={isTesting}
            className="flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
          >
            <FlaskConical className="h-3 w-3" />
            <span>{isTesting ? 'Testing...' : 'Run Tests'}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 font-mono text-xs">
          {bottomTab === 'terminal' && (
            <div>
              {latestExec ? (
                <>
                  <p className="text-slate-400">
                    $ {latestExec.command}{' '}
                    <span className={latestExec.exitCode === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      [exit {latestExec.exitCode} · {latestExec.durationMs}ms]
                    </span>
                  </p>
                  {latestExec.stdout && (
                    <pre className="mt-1.5 whitespace-pre-wrap text-slate-200">{latestExec.stdout}</pre>
                  )}
                  {latestExec.stderr && (
                    <pre className="mt-1.5 whitespace-pre-wrap text-rose-400">{latestExec.stderr}</pre>
                  )}
                </>
              ) : (
                <p className="text-slate-500">Click Run to execute a file inside the isolated sandbox.</p>
              )}
            </div>
          )}

          {bottomTab === 'errors' && (
            <div>
              {hasError && latestExec ? (
                <div className="space-y-2">
                  <p className="text-rose-400">{latestExec.stderr || `Process exited with code ${latestExec.exitCode}`}</p>
                  <button
                    type="button"
                    onClick={() =>
                      onDebugFile(
                        latestExec.entryFile,
                        latestExec.stderr || `Exit code ${latestExec.exitCode}`
                      )
                    }
                    disabled={isDebugging}
                    className="rounded bg-amber-500 px-3 py-1 font-sans text-xs font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    {isDebugging ? 'Diagnosing & Patching...' : 'Trigger AI Debugging Agent'}
                  </button>
                </div>
              ) : (
                <p className="text-emerald-400">Zero runtime or compiler errors in the latest sandbox execution.</p>
              )}
            </div>
          )}

          {bottomTab === 'tests' && (
            <div>
              {latestTest ? (
                <>
                  <p className="text-cyan-300">
                    {latestTest.framework} ({latestTest.suiteName}) — {latestTest.passedCount}/{latestTest.totalCount} passed ({latestTest.durationMs}ms)
                  </p>
                  <pre className="mt-1.5 whitespace-pre-wrap text-slate-300">{latestTest.output}</pre>
                </>
              ) : (
                <p className="text-slate-500">No automated test runs recorded yet. Click Run Tests.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function TerminalView({
  project,
  isRunning,
  onRunFile,
}: {
  project: ProjectRecord;
  isRunning: boolean;
  onRunFile: (entryFile: string) => Promise<void>;
}) {
  const runnableFiles = project.files.filter(
    (f) => f.path.endsWith('.py') || f.path.endsWith('.ts') || f.path.endsWith('.js')
  );
  const [selectedEntry, setSelectedEntry] = useState(
    runnableFiles.find((f) => f.path.endsWith('main.py'))?.path ?? runnableFiles[0]?.path ?? ''
  );

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0B1224] p-4">
        <div className="flex items-center gap-2.5">
          <Terminal className="h-5 w-5 text-cyan-400" />
          <div>
            <h1 className="text-sm font-semibold text-slate-100">Isolated Sandbox Execution Terminal</h1>
            <p className="text-xs text-slate-400">
              Executes code in ephemeral isolated temp directories with timeout & policy enforcement
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedEntry}
            onChange={(e) => setSelectedEntry(e.target.value)}
            aria-label="Select entry file"
            className="rounded-lg border border-slate-700 bg-[#060B18] px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
          >
            {runnableFiles.map((f) => (
              <option key={f.id} value={f.path}>
                {f.path}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => selectedEntry && onRunFile(selectedEntry)}
            disabled={!selectedEntry || isRunning}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isRunning ? 'Executing...' : 'Execute'}</span>
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {project.executionLogs.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-6 text-center text-xs text-slate-400">
            No sandbox runs yet. Pick a module and click Execute.
          </div>
        ) : (
          project.executionLogs.map((log) => (
            <div key={log.id} className="rounded-xl border border-slate-800 bg-[#080E1E] p-4 font-mono text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <span className="text-cyan-300">$ {log.command}</span>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className={log.exitCode === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    exit={log.exitCode}
                  </span>
                  <span className="text-slate-400">{log.durationMs}ms</span>
                  <span className="text-slate-500">{new Date(log.createdAt).toLocaleTimeString()}</span>
                </div>
              </div>
              {log.stdout && <pre className="mt-2.5 whitespace-pre-wrap text-slate-200">{log.stdout}</pre>}
              {log.stderr && <pre className="mt-2.5 whitespace-pre-wrap text-rose-400">{log.stderr}</pre>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function DebuggingCenterView({
  project,
  isDebugging,
  onDebugFile,
}: {
  project: ProjectRecord;
  isDebugging: boolean;
  onDebugFile: (targetFile: string, errorContext: string) => Promise<void>;
}) {
  const latestFault = project.executionLogs.find((l) => l.exitCode !== 0 || l.stderr.trim().length > 0);
  const [targetFile, setTargetFile] = useState(
    latestFault?.entryFile ?? project.files.find((f) => f.path.endsWith('.py'))?.path ?? project.files[0]?.path ?? ''
  );
  const [errorContext, setErrorContext] = useState(
    latestFault?.stderr || 'Analyze target file for potential runtime edge cases, ZeroDivisionError, or validation gaps.'
  );

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-5">
        <div className="flex items-center gap-2.5">
          <Bug className="h-5 w-5 text-amber-400" />
          <div>
            <h1 className="text-base font-semibold text-slate-100">AI Debugging & Autonomous Repair Center</h1>
            <p className="text-xs text-slate-400">
              Diagnoses stack traces via codebase RAG, applies targeted patches, and re-verifies inside the sandbox
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-300">Target File</label>
            <select
              value={targetFile}
              onChange={(e) => setTargetFile(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 font-mono text-xs text-slate-100"
            >
              {project.files.map((f) => (
                <option key={f.id} value={f.path}>
                  {f.path}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-300">Error Traceback / Symptom</label>
            <textarea
              rows={3}
              value={errorContext}
              onChange={(e) => setErrorContext(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={() => targetFile && onDebugFile(targetFile, errorContext)}
            disabled={!targetFile || isDebugging}
            className="flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>{isDebugging ? 'Analyzing & Patching...' : 'AI Auto-Repair & Re-Run'}</span>
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">Repair Audit Log</h2>
        {project.debuggingHistory.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-5 text-xs text-slate-400">
            No patches applied yet. If a sandbox execution fails, click AI Auto-Repair & Re-Run above.
          </div>
        ) : (
          project.debuggingHistory.map((item) => (
            <div key={item.id} className="rounded-xl border border-slate-800 bg-[#0B1224] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-cyan-300">{item.targetFile}</span>
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[11px] ${
                    item.resolved ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {item.resolved ? 'RESOLVED IN SANDBOX' : 'PATCHED'}
                </span>
              </div>
              <p className="text-xs text-slate-300">
                <strong className="text-slate-100">Root Cause:</strong> {item.rootCause}
              </p>
              <p className="text-xs text-slate-300">
                <strong className="text-slate-100">Patch:</strong> {item.patchSummary}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function TestingCenterView({
  project,
  isTesting,
  onRunTests,
  onRunReview,
}: {
  project: ProjectRecord;
  isTesting: boolean;
  onRunTests: () => Promise<void>;
  onRunReview: () => Promise<void>;
}) {
  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0B1224] p-5">
        <div className="flex items-center gap-2.5">
          <FlaskConical className="h-5 w-5 text-emerald-400" />
          <div>
            <h1 className="text-base font-semibold text-slate-100">Automated Testing & Code Quality Center</h1>
            <p className="text-xs text-slate-400">
              Runs generated unittest / node:test suites inside the isolated sandbox
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRunReview}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-100 hover:border-cyan-500/50"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-cyan-400" />
            <span>Run Code Review</span>
          </button>
          <button
            type="button"
            onClick={onRunTests}
            disabled={isTesting}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isTesting ? 'Running Suite...' : 'Execute Test Suite'}</span>
          </button>
        </div>
      </div>

      {project.codeReview && (
        <div className="rounded-xl border border-cyan-500/20 bg-[#0B1224] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-cyan-300 uppercase">Code Review Agent Report</span>
            <span className="font-mono text-sm font-semibold text-emerald-400 tabular-nums">
              {project.codeReview.score}/100 ({project.codeReview.securityStatus})
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-300">{project.codeReview.summary}</p>
        </div>
      )}

      <div className="space-y-4">
        {project.testResults.map((tr) => (
          <div key={tr.id} className="rounded-xl border border-slate-800 bg-[#0B1224] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2
                  className={`h-4 w-4 ${tr.failedCount === 0 ? 'text-emerald-400' : 'text-rose-400'}`}
                />
                <span className="text-sm font-semibold text-slate-100">{tr.suiteName}</span>
                <span className="font-mono text-xs text-slate-400">({tr.framework})</span>
              </div>
              <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                <span className="text-emerald-400">{tr.passedCount} passed</span>
                <span className={tr.failedCount > 0 ? 'text-rose-400' : 'text-slate-400'}>
                  {tr.failedCount} failed
                </span>
                <span className="text-slate-500">{tr.durationMs}ms</span>
              </div>
            </div>

            {tr.cases.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {tr.cases.map((tc, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#060B18] px-3 py-2 font-mono text-xs"
                  >
                    <span className="truncate text-slate-200">{tc.name}</span>
                    <span className={tc.status === 'passed' ? 'text-emerald-400' : 'text-rose-400'}>
                      {tc.status}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <pre className="max-h-48 overflow-y-auto rounded-lg bg-[#060B18] p-3 font-mono text-[11px] text-slate-300 whitespace-pre-wrap">
              {tr.output}
            </pre>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProjectHistoryView({
  project,
  onCreateSnapshot,
  onRestoreSnapshot,
}: {
  project: ProjectRecord;
  onCreateSnapshot: () => Promise<void>;
  onRestoreSnapshot: (versionId: string) => Promise<void>;
}) {
  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0B1224] p-5">
        <div className="flex items-center gap-2.5">
          <History className="h-5 w-5 text-cyan-400" />
          <div>
            <h1 className="text-base font-semibold text-slate-100">Project Version History</h1>
            <p className="text-xs text-slate-400">Create snapshots and roll back workspace files cleanly</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCreateSnapshot}
          className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Save Snapshot</span>
        </button>
      </div>

      <div className="space-y-3">
        {project.versions.map((ver) => (
          <div
            key={ver.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0B1224] p-4"
          >
            <div>
              <p className="text-sm font-semibold text-slate-100">{ver.label}</p>
              <p className="mt-0.5 text-xs text-slate-400">{ver.summary}</p>
              <p className="mt-1 flex items-center gap-2 font-mono text-[11px] text-slate-500">
                <Clock className="h-3 w-3" />
                <span>{new Date(ver.createdAt).toLocaleString()}</span>
                <span>· {ver.fileCount} files</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRestoreSnapshot(ver.id)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restore</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsView({
  settings,
  hasGeminiKey,
  onSaveSettings,
}: {
  settings: UserSettings;
  hasGeminiKey: boolean;
  onSaveSettings: (next: Partial<UserSettings>) => Promise<void>;
}) {
  const [provider, setProvider] = useState<LlmProvider>(settings.llmProvider);
  const [endpointUrl, setEndpointUrl] = useState(settings.endpointUrl);
  const [modelName, setModelName] = useState(settings.modelName);
  const [timeoutMs, setTimeoutMs] = useState(settings.sandboxTimeoutMs);
  const [memoryMb, setMemoryMb] = useState(settings.sandboxMemoryMb);
  const [savedBanner, setSavedBanner] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      llmProvider: provider,
      endpointUrl,
      modelName,
      sandboxTimeoutMs: Number(timeoutMs),
      sandboxMemoryMb: Number(memoryMb),
    });
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2500);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 md:p-6">
      <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-6">
        <h1 className="text-base font-semibold text-slate-100">Model Inference & Sandbox Configuration</h1>
        <p className="mt-1 text-xs text-slate-400">
          Paid APIs are not mandatory. Switch seamlessly between server-managed Gemini inference or local Ollama / OpenAI-compatible endpoints.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300">LLM Inference Provider</label>
              <select
                value={provider}
                onChange={(e) => {
                  const next = e.target.value as LlmProvider;
                  setProvider(next);
                  if (next === 'gemini') setModelName('gemini-3.1-flash-lite');
                  if (next === 'ollama') setModelName('qwen2.5-coder:7b');
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 text-sm text-slate-100"
              >
                <option value="gemini">Server Gemini Engine ({hasGeminiKey ? 'Active' : 'Fallback Ready'})</option>
                <option value="ollama">Local Ollama Endpoint (Free / Local)</option>
                <option value="openai-compatible">OpenAI-Compatible Local Server (vLLM / LM Studio)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Model Identifier</label>
              <input
                type="text"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 font-mono text-sm text-slate-100"
              />
            </div>
          </div>

          {provider !== 'gemini' && (
            <div>
              <label className="block text-xs font-medium text-slate-300">Local / Custom Endpoint Base URL</label>
              <input
                type="url"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder="http://localhost:11434"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 font-mono text-sm text-slate-100"
              />
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300">Sandbox Timeout (ms)</label>
              <input
                type="number"
                min={1000}
                max={30000}
                step={500}
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 font-mono text-sm text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Sandbox Memory Cap (MB)</label>
              <input
                type="number"
                min={64}
                max={2048}
                step={64}
                value={memoryMb}
                onChange={(e) => setMemoryMb(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 font-mono text-sm text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-emerald-400">
              {savedBanner ? 'Configuration saved to server & synced.' : ''}
            </span>
            <button
              type="submit"
              className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              Save Configuration
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
