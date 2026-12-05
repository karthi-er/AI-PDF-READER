import type { User } from 'firebase/auth';
import {
  Activity,
  Bot,
  Bug,
  Code2,
  Cpu,
  Download,
  FlaskConical,
  FolderKanban,
  History,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Play,
  PlusSquare,
  Save,
  Settings,
  Terminal,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AgentId, AppSection, ProjectRecord, UserSettings } from './codegenesis/types.ts';
import {
  AiEngineerView,
  AgentMonitorView,
  DashboardView,
  NewProjectView,
} from './components/AgentPipelineViews.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import {
  DebuggingCenterView,
  ProjectHistoryView,
  SettingsView,
  TerminalView,
  TestingCenterView,
  WorkspaceIdeView,
} from './components/ExecutionViews.tsx';
import { MonacoCodePanel } from './components/MonacoCodePanel.tsx';
import {
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
  syncProjectToFirestore,
  syncUserProfileToFirestore,
  testFirestoreConnection,
} from './lib/firebase.ts';

const NAV_ITEMS: Array<{ id: AppSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'new_project', label: 'New Project', icon: PlusSquare },
  { id: 'ai_engineer', label: 'AI Engineer', icon: Bot },
  { id: 'workspace', label: 'Workspace IDE', icon: FolderKanban },
  { id: 'code_editor', label: 'Code Editor', icon: Code2 },
  { id: 'terminal', label: 'Terminal', icon: Terminal },
  { id: 'debugging', label: 'Debugging Center', icon: Bug },
  { id: 'testing', label: 'Testing Center', icon: FlaskConical },
  { id: 'agent_monitor', label: 'Agent Monitor', icon: Activity },
  { id: 'history', label: 'Project History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const DEFAULT_SETTINGS: UserSettings = {
  llmProvider: 'gemini',
  endpointUrl: 'http://localhost:11434',
  modelName: 'gemini-3.1-flash-lite',
  sandboxTimeoutMs: 8000,
  sandboxMemoryMb: 256,
  autoDebugOnError: true,
  updatedAt: '',
};

function CodeGenesisShell() {
  const [section, setSection] = useState<AppSection>('dashboard');
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [selectedFilePath, setSelectedFilePath] = useState<string>('');
  const [draftBuffers, setDraftBuffers] = useState<Record<string, string>>({});
  const [selectedAgentId, setSelectedAgentId] = useState<AgentId | null>(null);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [hasGeminiKey, setHasGeminiKey] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isDebugging, setIsDebugging] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [toastError, setToastError] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId]
  );

  const activeFile = useMemo(() => {
    if (!activeProject) return undefined;
    return (
      activeProject.files.find((f) => f.path === selectedFilePath) ??
      activeProject.files.find((f) => f.path.endsWith('main.py')) ??
      activeProject.files[0]
    );
  }, [activeProject, selectedFilePath]);

  const dirtyPaths = useMemo(() => {
    const dirty = new Set<string>();
    if (!activeProject) return dirty;
    for (const file of activeProject.files) {
      const draft = draftBuffers[file.path];
      if (draft !== undefined && draft !== file.content) {
        dirty.add(file.path);
      }
    }
    return dirty;
  }, [activeProject, draftBuffers]);

  const editorContent = activeFile ? (draftBuffers[activeFile.path] ?? activeFile.content) : '';

  const upsertProjectInState = useCallback((updated: ProjectRecord) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((p) => (p.id === updated.id ? updated : p));
    });
  }, []);

  const refreshProjects = useCallback(async () => {
    const [projRes, setRes] = await Promise.all([fetch('/api/projects'), fetch('/api/settings')]);
    if (projRes.ok) {
      const data = (await projRes.json()) as { projects: ProjectRecord[] };
      setProjects(data.projects);
      if (data.projects.length > 0) {
        setActiveProjectId((curr) => curr || data.projects[0].id);
        setSelectedFilePath((curr) => curr || data.projects[0].files[0]?.path || '');
      }
    }
    if (setRes.ok) {
      const sData = (await setRes.json()) as { settings: UserSettings; hasGeminiKey: boolean };
      setSettings(sData.settings);
      setHasGeminiKey(sData.hasGeminiKey);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await refreshProjects();
      } catch (err) {
        setToastError(err instanceof Error ? err.message : 'Failed to load workspace.');
      } finally {
        setIsLoading(false);
      }
    })();

    void testFirestoreConnection();
    const unsub = subscribeToAuth((user) => {
      setAuthUser(user);
    });
    return unsub;
  }, [refreshProjects]);

  useEffect(() => {
    if (authUser && authUser.emailVerified && activeProject) {
      void syncUserProfileToFirestore(authUser, settings).catch(() => undefined);
      void syncProjectToFirestore(authUser, activeProject).catch(() => undefined);
    }
  }, [authUser, activeProject, settings]);

  // Subscribe to SSE live events for active project during synthesis
  useEffect(() => {
    if (!activeProjectId) return;
    const es = new EventSource(`/api/projects/${activeProjectId}/events`);
    es.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data) as { type: string; data: unknown };
        if (parsed.type === 'pipeline:complete' && parsed.data) {
          upsertProjectInState(parsed.data as ProjectRecord);
        } else if (parsed.type === 'agent:update') {
          const update = parsed.data as {
            agentId: AgentId;
            status: 'pending' | 'running' | 'completed' | 'failed';
            summary: string;
            durationMs: number;
          };
          setProjects((prev) =>
            prev.map((p) => {
              if (p.id !== activeProjectId) return p;
              return {
                ...p,
                activeAgent: update.status === 'running' ? update.agentId : p.activeAgent,
                agentTasks: p.agentTasks.map((t) =>
                  t.agentId === update.agentId
                    ? { ...t, status: update.status, summary: update.summary, durationMs: update.durationMs }
                    : t
                ),
              };
            })
          );
        }
      } catch {
        // Ignore ping parse
      }
    };
    return () => es.close();
  }, [activeProjectId, upsertProjectInState]);

  const handleSaveFile = async (overridePath?: string, overrideContent?: string) => {
    if (!activeProject) return;
    const pathToSave = overridePath ?? activeFile?.path;
    if (!pathToSave) return;
    const contentToSave = overrideContent ?? draftBuffers[pathToSave] ?? activeFile?.content ?? '';
    const res = await fetch(`/api/projects/${activeProject.id}/files`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: pathToSave, content: contentToSave }),
    });
    const data = (await res.json()) as { project?: ProjectRecord; error?: string };
    if (!res.ok) {
      setToastError(data.error ?? 'Failed to save file.');
      return;
    }
    if (data.project) {
      upsertProjectInState(data.project);
      setDraftBuffers((prev) => {
        const next = { ...prev };
        delete next[pathToSave];
        return next;
      });
    }
  };

  const handleCreateFile = async (rawPath: string) => {
    if (!activeProject) return;
    await handleSaveFile(rawPath, `# Created in CODEGENESIS: ${rawPath}\n`);
    setSelectedFilePath(rawPath);
  };

  const handleRunFile = async (entryFile: string) => {
    if (!activeProject) return;
    setIsRunning(true);
    setToastError(null);
    try {
      if (dirtyPaths.has(entryFile)) {
        await handleSaveFile(entryFile);
      }
      const res = await fetch(`/api/projects/${activeProject.id}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryFile }),
      });
      const data = (await res.json()) as { project?: ProjectRecord; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Sandbox execution failed.');
      if (data.project) upsertProjectInState(data.project);
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'Run failed.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleDebugFile = async (targetFile: string, errorContext: string) => {
    if (!activeProject) return;
    setIsDebugging(true);
    setToastError(null);
    try {
      const res = await fetch(`/api/projects/${activeProject.id}/debug`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetFile, errorContext }),
      });
      const data = (await res.json()) as { project?: ProjectRecord; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Debugging failed.');
      if (data.project) {
        upsertProjectInState(data.project);
        setDraftBuffers({});
      }
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'Debugging failed.');
    } finally {
      setIsDebugging(false);
    }
  };

  const handleRunTests = async () => {
    if (!activeProject) return;
    setIsTesting(true);
    setToastError(null);
    try {
      if (dirtyPaths.size > 0 && activeFile) {
        await handleSaveFile(activeFile.path);
      }
      const res = await fetch(`/api/projects/${activeProject.id}/test`, { method: 'POST' });
      const data = (await res.json()) as { project?: ProjectRecord; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Test execution failed.');
      if (data.project) upsertProjectInState(data.project);
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'Tests failed.');
    } finally {
      setIsTesting(false);
    }
  };

  const handleRunReview = async () => {
    if (!activeProject) return;
    const res = await fetch(`/api/projects/${activeProject.id}/review`, { method: 'POST' });
    const data = (await res.json()) as { project?: ProjectRecord };
    if (data.project) upsertProjectInState(data.project);
  };

  const handleTriggerPipeline = async (targetProjectId?: string) => {
    const pid = targetProjectId ?? activeProject?.id;
    if (!pid) return;
    setIsSynthesizing(true);
    setToastError(null);
    try {
      const res = await fetch(`/api/projects/${pid}/generate`, { method: 'POST' });
      const data = (await res.json()) as { project?: ProjectRecord; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Synthesis failed.');
      if (data.project) {
        upsertProjectInState(data.project);
        setDraftBuffers({});
        setSelectedFilePath(data.project.files[0]?.path ?? '');
      }
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'Autonomous build failed.');
    } finally {
      setIsSynthesizing(false);
    }
  };

  const handleCreateAndGenerate = async (input: { name: string; prompt: string; stack: string }) => {
    setIsSynthesizing(true);
    setToastError(null);
    try {
      const createRes = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, ownerId: authUser?.uid || 'local-workspace' }),
      });
      const created = (await createRes.json()) as { project?: ProjectRecord; error?: string };
      if (!createRes.ok || !created.project) throw new Error(created.error ?? 'Failed to create project.');

      upsertProjectInState(created.project);
      setActiveProjectId(created.project.id);
      setSection('ai_engineer');
      await handleTriggerPipeline(created.project.id);
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'Project creation failed.');
      setIsSynthesizing(false);
    }
  };

  const handleDownloadZip = () => {
    if (!activeProject) return;
    const a = document.createElement('a');
    a.href = `/api/projects/${activeProject.id}/download`;
    a.download = `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleSaveSettings = async (patch: Partial<UserSettings>) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = (await res.json()) as { settings: UserSettings };
      setSettings(data.settings);
    }
  };

  if (isLoading || !activeProject) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#060B18] text-slate-200">
        <div className="flex items-center gap-3">
          <Cpu className="h-5 w-5 animate-spin text-cyan-400" />
          <span className="text-sm font-medium">Booting CODEGENESIS 3D Neural Workbench...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#060B18] text-slate-100">
      {/* Persistent Top Header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-[#080E1E] px-3 md:px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="rounded-lg border border-slate-800 p-1.5 text-slate-300 hover:bg-slate-800 md:hidden"
            aria-label="Toggle Navigation"
          >
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
            <Cpu className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-wide text-slate-100 whitespace-nowrap">CODEGENESIS</span>
              <span className="hidden text-[11px] text-cyan-400 lg:inline whitespace-nowrap">
                From Natural Language to Working Software
              </span>
            </div>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => activeFile && handleRunFile(activeFile.path)}
            disabled={isRunning || !activeFile}
            className="flex items-center gap-1 rounded-lg bg-cyan-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isRunning ? 'Running' : 'Run'}</span>
          </button>

          <button
            type="button"
            onClick={handleRunTests}
            disabled={isTesting}
            className="hidden sm:flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 whitespace-nowrap"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>{isTesting ? 'Testing' : 'Test'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadZip}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">ZIP</span>
          </button>

          {authUser ? (
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:border-rose-500/40 whitespace-nowrap"
              title={authUser.email ?? 'Signed in'}
            >
              <LogOut className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden md:inline max-w-[110px] truncate">{authUser.displayName || 'Account'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle().catch((e) => setToastError(e.message))}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 whitespace-nowrap"
            >
              <LogIn className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden md:inline">Sign In</span>
            </button>
          )}
        </div>
      </header>

      {toastError && (
        <div className="flex items-center justify-between border-b border-rose-500/30 bg-rose-950/70 px-4 py-2 text-xs text-rose-200">
          <span>{toastError}</span>
          <button type="button" onClick={() => setToastError(null)} className="text-rose-300 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Layout: Collapsible Left Rail + Active View */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <aside
          className={`${
            mobileNavOpen ? 'absolute inset-y-0 left-0 z-30 flex w-56' : 'hidden md:flex md:w-52'
          } shrink-0 flex-col border-r border-slate-800 bg-[#080E1E] p-2`}
        >
          <nav className="flex-1 space-y-0.5 overflow-y-auto" aria-label="CODEGENESIS Sections">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                    active
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="mt-2 border-t border-slate-800 pt-2 px-2 pb-1 text-[11px] text-slate-500">
            <p className="truncate font-medium text-slate-300">{activeProject.name}</p>
            <p className="font-mono text-[10px] text-cyan-400">{settings.llmProvider} · {settings.modelName}</p>
          </div>
        </aside>

        <main className="min-w-0 flex-1 overflow-y-auto bg-[#060B18]">
          {section === 'dashboard' && (
            <DashboardView
              project={activeProject}
              projects={projects}
              selectedAgentId={selectedAgentId}
              isSynthesizing={isSynthesizing}
              onSelectAgent={(id) => setSelectedAgentId(id)}
              onNavigate={setSection}
              onSelectProject={(id) => {
                setActiveProjectId(id);
                const found = projects.find((p) => p.id === id);
                setSelectedFilePath(found?.files[0]?.path ?? '');
              }}
              onRunEntry={() => {
                const entry =
                  activeProject.files.find((f) => f.path.endsWith('main.py'))?.path ??
                  activeProject.files[0]?.path;
                if (entry) void handleRunFile(entry);
              }}
              onRunTests={() => void handleRunTests()}
              onDownloadZip={handleDownloadZip}
            />
          )}

          {section === 'new_project' && (
            <NewProjectView isSynthesizing={isSynthesizing} onCreateAndGenerate={handleCreateAndGenerate} />
          )}

          {section === 'ai_engineer' && (
            <AiEngineerView
              project={activeProject}
              isSynthesizing={isSynthesizing}
              onTriggerPipeline={() => handleTriggerPipeline()}
              onChat={async (message) => {
                const res = await fetch(`/api/projects/${activeProject.id}/chat`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ message }),
                });
                return (await res.json()) as { reply: string; referencedFiles: string[] };
              }}
            />
          )}

          {section === 'workspace' && (
            <WorkspaceIdeView
              project={activeProject}
              activeFile={activeFile}
              editorContent={editorContent}
              dirtyPaths={dirtyPaths}
              isRunning={isRunning}
              isDebugging={isDebugging}
              isTesting={isTesting}
              onSelectFile={setSelectedFilePath}
              onCreateFile={handleCreateFile}
              onChangeCode={(next) => {
                if (activeFile) {
                  setDraftBuffers((prev) => ({ ...prev, [activeFile.path]: next }));
                }
              }}
              onSaveFile={() => handleSaveFile()}
              onRunFile={handleRunFile}
              onDebugFile={handleDebugFile}
              onRunTests={handleRunTests}
              onSelectAgent={(id) => {
                setSelectedAgentId(id);
                if (id) setSection('agent_monitor');
              }}
            />
          )}

          {section === 'code_editor' && (
            <div className="flex h-[calc(100vh-56px)] flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0B1224] px-4 py-2">
                <select
                  value={activeFile?.path ?? ''}
                  onChange={(e) => setSelectedFilePath(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#060B18] px-3 py-1.5 font-mono text-xs text-cyan-300"
                >
                  {activeProject.files.map((f) => (
                    <option key={f.id} value={f.path}>
                      {f.path}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSaveFile()}
                    className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500/50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => activeFile && void handleRunFile(activeFile.path)}
                    className="flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Run File</span>
                  </button>
                </div>
              </div>
              <div className="min-h-0 flex-1">
                {activeFile && (
                  <MonacoCodePanel
                    path={activeFile.path}
                    language={activeFile.language}
                    value={editorContent}
                    onChange={(next) => setDraftBuffers((prev) => ({ ...prev, [activeFile.path]: next }))}
                  />
                )}
              </div>
            </div>
          )}

          {section === 'terminal' && (
            <TerminalView project={activeProject} isRunning={isRunning} onRunFile={handleRunFile} />
          )}

          {section === 'debugging' && (
            <DebuggingCenterView
              project={activeProject}
              isDebugging={isDebugging}
              onDebugFile={handleDebugFile}
            />
          )}

          {section === 'testing' && (
            <TestingCenterView
              project={activeProject}
              isTesting={isTesting}
              onRunTests={handleRunTests}
              onRunReview={handleRunReview}
            />
          )}

          {section === 'agent_monitor' && (
            <AgentMonitorView
              project={activeProject}
              selectedAgentId={selectedAgentId}
              onSelectAgent={setSelectedAgentId}
            />
          )}

          {section === 'history' && (
            <ProjectHistoryView
              project={activeProject}
              onCreateSnapshot={async () => {
                const res = await fetch(`/api/projects/${activeProject.id}/versions`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({}),
                });
                const data = (await res.json()) as { project?: ProjectRecord };
                if (data.project) upsertProjectInState(data.project);
              }}
              onRestoreSnapshot={async (versionId) => {
                const res = await fetch(`/api/projects/${activeProject.id}/versions/${versionId}/restore`, {
                  method: 'POST',
                });
                const data = (await res.json()) as { project?: ProjectRecord };
                if (data.project) {
                  upsertProjectInState(data.project);
                  setDraftBuffers({});
                }
              }}
            />
          )}

          {section === 'settings' && (
            <SettingsView
              settings={settings}
              hasGeminiKey={hasGeminiKey}
              onSaveSettings={handleSaveSettings}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CodeGenesisShell />
    </ErrorBoundary>
  );
}
