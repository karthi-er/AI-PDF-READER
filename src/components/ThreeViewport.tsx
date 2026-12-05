import { useEffect, useRef, useState } from 'react';
import type { AgentId, AgentTaskRecord, ArchitectureNode } from '../codegenesis/types.ts';
import {
  CodeGenesisSceneController,
  type CameraPreset,
  type SceneSelectionEvent,
} from '../three/CodeGenesisScene.ts';

interface ThreeViewportProps {
  tasks: AgentTaskRecord[];
  archNodes: ArchitectureNode[];
  selectedAgentId?: AgentId | null;
  onSelectEntity?: (selection: SceneSelectionEvent) => void;
  className?: string;
  compact?: boolean;
}

export function ThreeViewport({
  tasks,
  archNodes,
  selectedAgentId,
  onSelectEntity,
  className = 'h-[420px]',
  compact = false,
}: ThreeViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<CodeGenesisSceneController | null>(null);
  const onSelectRef = useRef(onSelectEntity);
  onSelectRef.current = onSelectEntity;

  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('overview');

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const controller = new CodeGenesisSceneController(el, {
      onSelect: (sel) => onSelectRef.current?.(sel),
      onHover: (label) => setHoveredLabel(label),
    });
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.updateProjectState(tasks, archNodes);
  }, [tasks, archNodes]);

  useEffect(() => {
    if (selectedAgentId) {
      controllerRef.current?.setSelectedEntity(selectedAgentId);
      controllerRef.current?.setCameraPreset('agent', selectedAgentId);
      setPreset('agent');
    }
  }, [selectedAgentId]);

  const handlePreset = (next: CameraPreset) => {
    setPreset(next);
    controllerRef.current?.setCameraPreset(next, selectedAgentId ?? undefined);
  };

  return (
    <div
      className={`relative w-full overflow-hidden rounded-xl border border-cyan-500/20 bg-[#060B18] ${className}`}
      data-testid="three-viewport-wrapper"
    >
      {/* Isolated empty canvas mount point */}
      <div ref={mountRef} className="h-full w-full" data-testid="three-canvas-mount" />

      {/* Crisp solid-surface HUD controls (zero backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-lg border border-slate-800 bg-[#0B1224] px-2.5 py-1.5 text-xs text-slate-200">
          <span className="h-2 w-2 shrink-0 rounded-full bg-cyan-400" />
          <span className="truncate font-medium">
            {hoveredLabel ? hoveredLabel : compact ? '3D Neural Core' : '3D Multi-Agent Topology'}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B1224] p-1">
          {(['overview', 'pipeline', 'core'] as const).map((cam) => (
            <button
              key={cam}
              type="button"
              onClick={() => handlePreset(cam)}
              className={`rounded px-2 py-1 text-[11px] font-medium capitalize transition-colors whitespace-nowrap ${
                preset === cam
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {cam}
            </button>
          ))}
        </div>
      </div>

      {!compact && (
        <div className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-24px)] truncate rounded-lg border border-slate-800 bg-[#0B1224] px-3 py-1.5 text-[11px] text-slate-400">
          Drag to orbit · Scroll to zoom · Click any 3D node to inspect
        </div>
      )}
    </div>
  );
}
