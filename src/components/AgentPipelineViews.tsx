import {
  Activity,
  Bot,
  CheckCircle2,
  Code2,
  Cpu,
  Download,
  FlaskConical,
  FolderGit2,
  Loader2,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import {
  AGENT_DEFINITIONS,
  type AgentId,
  type AppSection,
  type ProjectRecord,
} from '../codegenesis/types.ts';
import { computeAgentPipelineSummary } from '../codegenesis/workspaceLogic.ts';
import type { SceneSelectionEvent } from '../three/CodeGenesisScene.ts';
import { ThreeViewport } from './ThreeViewport.tsx';

const PROMPT_TEMPLATES = [
  {
    name: 'Student Management System',
    stack: 'Python + FastAPI + PostgreSQL + React + Docker',
    prompt:
      'Build a student management system with authentication, student registration, attendance tracking, marks management and an admin dashboard.',
  },
  {
    name: 'E-Commerce Order & Inventory Engine',
    stack: 'Python + FastAPI + SQLAlchemy + React + Docker',
    prompt:
      'Create an e-commerce inventory and order fulfillment platform with SKU stock locking, order state transitions, invoice calculation, and operations dashboard.',
  },
  {
    name: 'Clinic Appointment & Triage API',
    stack: 'Python + Pydantic + PostgreSQL + TypeScript',
    prompt:
      'Design a clinic scheduling backend with patient registration, doctor slot collision prevention, triage priority scoring, and daily clinic metrics.',
  },
];

export function DashboardView({
  project,
  projects,
  selectedAgentId,
  isSynthesizing,
  onSelectAgent,
  onNavigate,
  onSelectProject,
  onRunEntry,
  onRunTests,
  onDownloadZip,
}: {
  project: ProjectRecord;
  projects: ProjectRecord[];
  selectedAgentId: AgentId | null;
  isSynthesizing: boolean;
  onSelectAgent: (id: AgentId | null) => void;
  onNavigate: (section: AppSection) => void;
  onSelectProject: (id: string) => void;
  onRunEntry: () => void;
  onRunTests: () => void;
  onDownloadZip: () => void;
}) {
  const [inspector, setInspector] = useState<SceneSelectionEvent | null>(null);
  const pipeline = computeAgentPipelineSummary(project.agentTasks);
  const latestTest = project.testResults[0];
  const latestExec = project.executionLogs[0];

  const handle3DSelect = (sel: SceneSelectionEvent) => {
    setInspector(sel);
    if (sel.kind === 'agent') {
      onSelectAgent(sel.id as AgentId);
    }
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Project</span>
            <FolderGit2 className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="mt-2 truncate text-base font-semibold text-slate-100">{project.name}</p>
          <p className="mt-0.5 text-xs text-cyan-400 tabular-nums">{project.files.length} generated files</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>8-Agent Pipeline</span>
            <Cpu className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-100 tabular-nums">{pipeline.percent}%</p>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
            {pipeline.completed}/{pipeline.total} agents verified
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Automated Tests</span>
            <FlaskConical className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-emerald-400 tabular-nums">
            {latestTest ? `${latestTest.passedCount}/${latestTest.totalCount}` : '0/0'}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            {latestTest ? `${latestTest.framework} suite` : 'Pending execution'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Architecture Health</span>
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-cyan-300 tabular-nums">{project.healthScore}/100</p>
          <p className="mt-0.5 text-xs text-slate-400">
            {latestExec ? `Last run exit ${latestExec.exitCode} (${latestExec.durationMs}ms)` : 'Ready to execute'}
          </p>
        </div>
      </div>

      {/* Main 3D Spatial Command Center + Live Inspector */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          <ThreeViewport
            tasks={project.agentTasks}
            archNodes={project.architecture?.nodes ?? []}
            selectedAgentId={selectedAgentId}
            onSelectEntity={handle3DSelect}
            className="h-[390px] md:h-[440px]"
          />
        </div>

        <div className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-800 bg-[#0B1224] p-4 lg:col-span-4">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">Spatial Node Inspector</h2>
              <span className="text-xs font-mono text-cyan-400">
                {isSynthesizing ? 'SYNTHESIZING' : project.status.toUpperCase()}
              </span>
            </div>

            {inspector ? (
              <div className="mt-3 rounded-lg border border-cyan-500/25 bg-[#060B18] p-3">
                <p className="text-xs font-medium text-cyan-300 uppercase">{inspector.kind}</p>
                <p className="mt-1 text-sm font-semibold text-slate-100">{inspector.label}</p>
                {inspector.kind === 'agent' && (
                  <p className="mt-1.5 text-xs text-slate-400">
                    {project.agentTasks.find((t) => t.agentId === inspector.id)?.summary ??
                      AGENT_DEFINITIONS.find((d) => d.id === inspector.id)?.role}
                  </p>
                )}
                {inspector.kind === 'module' && (
                  <p className="mt-1.5 font-mono text-xs text-slate-400">
                    {(project.architecture?.nodes.find((n) => n.id === inspector.id)?.files ?? []).join(', ')}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-slate-400">
                Click any of the 8 orbiting AI agent stations or inner architecture modules in the 3D scene to inspect live telemetry, generated files, and execution logs.
              </p>
            )}

            <div className="mt-4 space-y-2">
              <p className="text-xs font-medium text-slate-400">Quick Operations</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('workspace')}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-100 hover:border-cyan-500/50 hover:text-cyan-300"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  <span>Open IDE</span>
                </button>
                <button
                  type="button"
                  onClick={onRunEntry}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Run Sandbox</span>
                </button>
                <button
                  type="button"
                  onClick={onRunTests}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  <span>Run Tests</span>
                </button>
                <button
                  type="button"
                  onClick={onDownloadZip}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-100 hover:border-cyan-500/50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export ZIP</span>
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-800 pt-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Projects in Workspace ({projects.length})</span>
              <button
                type="button"
                onClick={() => onNavigate('new_project')}
                className="font-medium text-cyan-400 hover:text-cyan-300"
              >
                + New Build
              </button>
            </div>
            <div className="mt-2 max-h-28 space-y-1.5 overflow-y-auto">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProject(p.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                    p.id === project.id
                      ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/30'
                      : 'bg-[#060B18] text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate font-medium">{p.name}</span>
                  <span className="ml-2 shrink-0 font-mono text-[11px] text-slate-400">{p.files.length} files</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function NewProjectView({
  isSynthesizing,
  onCreateAndGenerate,
}: {
  isSynthesizing: boolean;
  onCreateAndGenerate: (input: { name: string; prompt: string; stack: string }) => Promise<void>;
}) {
  const [name, setName] = useState(PROMPT_TEMPLATES[0].name);
  const [stack, setStack] = useState(PROMPT_TEMPLATES[0].stack);
  const [prompt, setPrompt] = useState(PROMPT_TEMPLATES[0].prompt);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim() || isSynthesizing) return;
    await onCreateAndGenerate({ name: name.trim(), prompt: prompt.trim(), stack: stack.trim() });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-6">
        <div className="flex items-center gap-2.5">
          <Sparkles className="h-5 w-5 text-cyan-400" />
          <h1 className="text-lg font-semibold text-slate-100">Autonomous Project Synthesizer</h1>
        </div>
        <p className="mt-1.5 text-sm text-slate-400">
          Describe your target software system in natural language. CODEGENESIS will orchestrate all 8 specialized agents to design, generate, execute, debug, test, and document the project.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {PROMPT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.name}
              type="button"
              onClick={() => {
                setName(tpl.name);
                setStack(tpl.stack);
                setPrompt(tpl.prompt);
              }}
              className="rounded-lg border border-slate-700 bg-[#060B18] px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-400/50 hover:text-cyan-300"
            >
              {tpl.name}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300" htmlFor="project-name-input">
                Project Name
              </label>
              <input
                id="project-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300" htmlFor="project-stack-input">
                Target Technology Stack
              </label>
              <input
                id="project-stack-input"
                type="text"
                value={stack}
                onChange={(e) => setStack(e.target.value)}
                required
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300" htmlFor="project-prompt-input">
              Software Requirements Specification (Natural Language)
            </label>
            <textarea
              id="project-prompt-input"
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              required
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={isSynthesizing}
              className="flex items-center gap-2 rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-50"
            >
              {isSynthesizing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Synthesizing Architecture & Code...</span>
                </>
              ) : (
                <>
                  <Bot className="h-4 w-4" />
                  <span>Launch Autonomous 8-Agent Build</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AiEngineerView({
  project,
  isSynthesizing,
  onTriggerPipeline,
  onChat,
}: {
  project: ProjectRecord;
  isSynthesizing: boolean;
  onTriggerPipeline: () => Promise<void>;
  onChat: (message: string) => Promise<{ reply: string; referencedFiles: string[] }>;
}) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<
    Array<{ role: 'user' | 'assistant'; text: string; files?: string[] }>
  >([
    {
      role: 'assistant',
      text: `Ready on "${project.name}". Ask about architecture, request debugging insights, or launch a full 8-agent re-synthesis.`,
    },
  ]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || busy) return;
    const text = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text }]);
    setBusy(true);
    try {
      const res = await onChat(text);
      setMessages((prev) => [...prev, { role: 'assistant', text: res.reply, files: res.referencedFiles }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 p-4 md:grid-cols-12 md:p-6">
      <div className="space-y-4 md:col-span-7">
        <ThreeViewport
          tasks={project.agentTasks}
          archNodes={project.architecture?.nodes ?? []}
          selectedAgentId={project.activeAgent}
          className="h-[340px]"
          compact
        />
        <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Autonomous 8-Agent Execution Matrix</h2>
            <button
              type="button"
              onClick={onTriggerPipeline}
              disabled={isSynthesizing}
              className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              {isSynthesizing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isSynthesizing ? 'Pipeline Running...' : 'Re-Run Full Pipeline'}</span>
            </button>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {project.agentTasks.map((task) => (
              <div
                key={task.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-[#060B18] p-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-200">
                    {task.stepOrder}. {task.agentName}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">{task.summary}</p>
                </div>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                    task.status === 'completed'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : task.status === 'running'
                        ? 'bg-amber-500/20 text-amber-300'
                        : task.status === 'failed'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {task.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex h-[580px] flex-col rounded-xl border border-slate-800 bg-[#0B1224] md:col-span-5">
        <div className="border-b border-slate-800 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-100">AI Software Engineer Console</h2>
          <p className="text-xs text-slate-400">Codebase RAG-grounded engineering guidance</p>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-lg p-3 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'ml-8 bg-cyan-500/15 text-cyan-100 border border-cyan-500/30'
                  : 'mr-4 bg-[#060B18] text-slate-200 border border-slate-800'
              }`}
            >
              <p className="whitespace-pre-wrap">{m.text}</p>
              {m.files && m.files.length > 0 && (
                <p className="mt-2 font-mono text-[11px] text-cyan-400">Sources: {m.files.join(', ')}</p>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={sendMessage} className="flex gap-2 border-t border-slate-800 p-3">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about database schema, routes, or bugs..."
            className="flex-1 rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}

export function AgentMonitorView({
  project,
  selectedAgentId,
  onSelectAgent,
}: {
  project: ProjectRecord;
  selectedAgentId: AgentId | null;
  onSelectAgent: (id: AgentId | null) => void;
}) {
  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <ThreeViewport
            tasks={project.agentTasks}
            archNodes={project.architecture?.nodes ?? []}
            selectedAgentId={selectedAgentId}
            onSelectEntity={(sel) => {
              if (sel.kind === 'agent') onSelectAgent(sel.id as AgentId);
            }}
            className="h-[360px]"
          />
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-4 lg:col-span-6">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">8 Specialized Agents Telemetry</h2>
          </div>
          <div className="mt-3 space-y-2 max-h-[305px] overflow-y-auto">
            {project.agentTasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectAgent(t.agentId)}
                className={`flex w-full items-center justify-between rounded-lg border p-2.5 text-left transition-colors ${
                  selectedAgentId === t.agentId
                    ? 'border-cyan-500/50 bg-cyan-500/10'
                    : 'border-slate-800 bg-[#060B18] hover:border-slate-700'
                }`}
              >
                <div className="min-w-0 pr-3">
                  <p className="text-xs font-semibold text-slate-100">
                    {t.stepOrder}. {t.agentName}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-400">{t.summary}</p>
                </div>
                <div className="shrink-0 text-right font-mono text-[11px] tabular-nums">
                  <span
                    className={
                      t.status === 'completed'
                        ? 'text-emerald-400'
                        : t.status === 'running'
                          ? 'text-amber-300'
                          : t.status === 'failed'
                            ? 'text-rose-400'
                            : 'text-slate-500'
                    }
                  >
                    {t.status}
                  </span>
                  <p className="text-slate-500">{t.durationMs}ms</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Requirements + Architecture + Chronological Agent Execution Logs */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-cyan-300 uppercase">
            <CheckCircle2 className="h-3.5 w-3.5" /> Structured Requirements
          </h3>
          {project.requirements ? (
            <div className="mt-3 space-y-2 text-xs text-slate-300">
              <p className="text-slate-400">{project.requirements.summary}</p>
              <ul className="list-disc space-y-1 pl-4">
                {project.requirements.functionalRequirements.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">No requirements parsed yet.</p>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-cyan-300 uppercase">
            <Wrench className="h-3.5 w-3.5" /> Architecture Blueprint
          </h3>
          {project.architecture ? (
            <div className="mt-3 space-y-2 text-xs text-slate-300">
              <p className="text-slate-400">{project.architecture.overview}</p>
              <div className="space-y-1 pt-1">
                {project.architecture.apiEndpoints.map((ep, i) => (
                  <div key={i} className="rounded bg-[#060B18] px-2 py-1 font-mono text-[11px]">
                    <span className="text-cyan-400">{ep.method}</span> {ep.path}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">No blueprint generated yet.</p>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B1224] p-4">
          <h3 className="text-xs font-semibold tracking-wider text-cyan-300 uppercase">Agent Execution Logs</h3>
          <div className="mt-3 max-h-56 space-y-2 overflow-y-auto font-mono text-[11px]">
            {project.agentLogs.length === 0 ? (
              <p className="text-slate-500">No logs recorded yet.</p>
            ) : (
              project.agentLogs.map((log) => (
                <div key={log.id} className="rounded border border-slate-800 bg-[#060B18] p-2">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-cyan-300">{log.agentName}</span>
                    <span>{new Date(log.createdAt).toLocaleTimeString()}</span>
                  </div>
                  <p className="mt-1 text-slate-200">{log.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
