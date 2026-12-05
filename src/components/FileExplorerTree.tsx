import { ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen, Plus } from 'lucide-react';
import { useState } from 'react';
import type { ProjectFile, TreeNode } from '../codegenesis/types.ts';
import { buildFileTree } from '../codegenesis/workspaceLogic.ts';

interface FileExplorerTreeProps {
  files: ProjectFile[];
  selectedPath: string;
  dirtyPaths: Set<string>;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string) => Promise<void>;
}

function TreeBranch({
  nodes,
  depth,
  selectedPath,
  dirtyPaths,
  expanded,
  onToggleFolder,
  onSelectFile,
}: {
  nodes: TreeNode[];
  depth: number;
  selectedPath: string;
  dirtyPaths: Set<string>;
  expanded: Set<string>;
  onToggleFolder: (path: string) => void;
  onSelectFile: (path: string) => void;
}) {
  return (
    <div className="space-y-0.5">
      {nodes.map((node) => {
        if (node.type === 'folder') {
          const isOpen = expanded.has(node.path);
          return (
            <div key={node.path}>
              <button
                type="button"
                onClick={() => onToggleFolder(node.path)}
                style={{ paddingLeft: `${depth * 12 + 8}px` }}
                className="flex w-full items-center gap-1.5 rounded py-1 pr-2 text-left text-xs text-slate-300 hover:bg-slate-800/70"
              >
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                )}
                {isOpen ? (
                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                ) : (
                  <Folder className="h-3.5 w-3.5 shrink-0 text-cyan-500/80" />
                )}
                <span className="truncate font-medium">{node.name}</span>
              </button>
              {isOpen && node.children && (
                <TreeBranch
                  nodes={node.children}
                  depth={depth + 1}
                  selectedPath={selectedPath}
                  dirtyPaths={dirtyPaths}
                  expanded={expanded}
                  onToggleFolder={onToggleFolder}
                  onSelectFile={onSelectFile}
                />
              )}
            </div>
          );
        }

        const isSelected = node.path === selectedPath;
        const isDirty = dirtyPaths.has(node.path);
        return (
          <button
            key={node.path}
            type="button"
            onClick={() => onSelectFile(node.path)}
            style={{ paddingLeft: `${depth * 12 + 22}px` }}
            className={`flex w-full items-center justify-between gap-2 rounded py-1 pr-2 text-left text-xs transition-colors ${
              isSelected
                ? 'bg-cyan-500/15 text-cyan-200 font-medium'
                : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
            }`}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <FileCode2 className="h-3.5 w-3.5 shrink-0 text-cyan-400/80" />
              <span className="truncate font-mono text-[12px]">{node.name}</span>
            </span>
            {isDirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" title="Unsaved changes" />}
          </button>
        );
      })}
    </div>
  );
}

export function FileExplorerTree({
  files,
  selectedPath,
  dirtyPaths,
  onSelectFile,
  onCreateFile,
}: FileExplorerTreeProps) {
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(['backend', 'backend/app', 'frontend', 'frontend/src', 'database', 'tests'])
  );
  const [creating, setCreating] = useState(false);
  const [newPath, setNewPath] = useState('');

  const tree = buildFileTree(files);

  const toggleFolder = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const submitNewFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPath.trim()) return;
    await onCreateFile(newPath.trim());
    setNewPath('');
    setCreating(false);
  };

  return (
    <div className="flex h-full flex-col bg-[#080E1E]">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-2">
        <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Explorer</span>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-300"
          title="New File"
          aria-label="New File"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {creating && (
        <form onSubmit={submitNewFile} className="border-b border-slate-800 p-2">
          <input
            type="text"
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            placeholder="backend/app/utils.py"
            className="w-full rounded border border-slate-700 bg-[#060B18] px-2 py-1 font-mono text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
            autoFocus
          />
          <div className="mt-1.5 flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="rounded px-2 py-0.5 text-[11px] text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded bg-cyan-500 px-2 py-0.5 text-[11px] font-medium text-slate-950 hover:bg-cyan-400"
            >
              Create
            </button>
          </div>
        </form>
      )}

      <div className="flex-1 overflow-y-auto p-1.5">
        {files.length === 0 ? (
          <p className="px-2 py-4 text-xs text-slate-500">No generated files yet.</p>
        ) : (
          <TreeBranch
            nodes={tree}
            depth={0}
            selectedPath={selectedPath}
            dirtyPaths={dirtyPaths}
            expanded={expanded}
            onToggleFolder={toggleFolder}
            onSelectFile={onSelectFile}
          />
        )}
      </div>
    </div>
  );
}
