import {
  Eraser,
  Hand,
  Paintbrush,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  Wand2,
} from 'lucide-react';
import type { ToolMode } from '../types/studio';

interface LeftToolbarProps {
  toolMode: ToolMode;
  onChangeTool: (tool: ToolMode) => void;
  brushSize: number;
  onChangeBrushSize: (size: number) => void;
  brushSoftness: number;
  onChangeBrushSoftness: (softness: number) => void;
  wandTolerance: number;
  onChangeWandTolerance: (tolerance: number) => void;
  wandContiguous: boolean;
  onChangeWandContiguous: (contiguous: boolean) => void;
  wandEraseMode: boolean;
  onChangeWandEraseMode: (erase: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
  hasMask: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onResetMask: () => void;
  onRunAutoRemove: () => void;
  isProcessing: boolean;
}

const TOOLS: Array<{
  id: ToolMode;
  label: string;
  hint: string;
  icon: typeof Sparkles;
}> = [
  { id: 'auto', label: 'Auto Cutout', hint: 'One-click isolation', icon: Sparkles },
  { id: 'wand', label: 'Magic Wand', hint: 'Color flood remove', icon: Wand2 },
  { id: 'erase', label: 'Erase Brush', hint: 'Remove pixels', icon: Eraser },
  { id: 'restore', label: 'Restore Brush', hint: 'Paint subject back', icon: Paintbrush },
  { id: 'pan', label: 'Move & Pan', hint: 'Drag zoomed canvas', icon: Hand },
];

export function LeftToolbar({
  toolMode,
  onChangeTool,
  brushSize,
  onChangeBrushSize,
  brushSoftness,
  onChangeBrushSoftness,
  wandTolerance,
  onChangeWandTolerance,
  wandContiguous,
  onChangeWandContiguous,
  wandEraseMode,
  onChangeWandEraseMode,
  canUndo,
  canRedo,
  hasMask,
  onUndo,
  onRedo,
  onResetMask,
  onRunAutoRemove,
  isProcessing,
}: LeftToolbarProps) {
  return (
    <aside className="w-full lg:w-56 shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-800/90 bg-[#111318] flex flex-col justify-between p-4 gap-5">
      <div className="flex flex-col gap-5">
        <div>
          <h2 className="text-xs font-medium text-zinc-400 mb-2.5">Cutout Tools</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-1 gap-1.5">
            {TOOLS.map((tool) => {
              const Icon = tool.icon;
              const active = toolMode === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    onChangeTool(tool.id);
                    if (tool.id === 'auto' && !isProcessing && hasMask) {
                      // Selecting auto focuses auto mode; explicit re-run button triggers it
                    }
                  }}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer min-h-[40px] ${
                    active
                      ? 'bg-blue-600/15 text-white border border-blue-500/40'
                      : 'text-zinc-300 hover:bg-zinc-800/70 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-blue-400' : 'text-zinc-400'}`}
                  />
                  <span className="text-sm font-medium whitespace-nowrap truncate">
                    {tool.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Contextual tool options */}
        {toolMode === 'auto' && (
          <div className="pt-4 border-t border-zinc-800/80 space-y-3">
            <p className="text-xs text-zinc-400 leading-relaxed">
              Automatically isolates the main foreground subject and creates a clean alpha mask.
            </p>
            <button
              type="button"
              disabled={!hasMask || isProcessing}
              onClick={onRunAutoRemove}
              className="w-full py-2 px-3 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 disabled:pointer-events-none text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              Re-run Auto Cutout
            </button>
          </div>
        )}

        {(toolMode === 'erase' || toolMode === 'restore') && (
          <div className="pt-4 border-t border-zinc-800/80 space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-zinc-300 font-medium">Brush Size</span>
                <span className="font-mono-tabular text-zinc-400">{brushSize} px</span>
              </div>
              <input
                type="range"
                min={4}
                max={140}
                value={brushSize}
                onChange={(e) => onChangeBrushSize(Number(e.target.value))}
                className="studio-slider w-full"
                aria-label="Brush size"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-zinc-300 font-medium">Edge Hardness</span>
                <span className="font-mono-tabular text-zinc-400">
                  {Math.round(brushSoftness * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round(brushSoftness * 100)}
                onChange={(e) => onChangeBrushSoftness(Number(e.target.value) / 100)}
                className="studio-slider w-full"
                aria-label="Brush edge hardness"
              />
            </div>

            <p className="text-xs text-zinc-500">
              Use <span className="font-mono-tabular text-zinc-300">[</span> and{' '}
              <span className="font-mono-tabular text-zinc-300">]</span> to resize brush.
            </p>
          </div>
        )}

        {toolMode === 'wand' && (
          <div className="pt-4 border-t border-zinc-800/80 space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-zinc-300 font-medium">Color Tolerance</span>
                <span className="font-mono-tabular text-zinc-400">{wandTolerance}</span>
              </div>
              <input
                type="range"
                min={4}
                max={85}
                value={wandTolerance}
                onChange={(e) => onChangeWandTolerance(Number(e.target.value))}
                className="studio-slider w-full"
                aria-label="Magic wand color tolerance"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-zinc-900 rounded-lg border border-zinc-800">
              <button
                type="button"
                onClick={() => onChangeWandEraseMode(true)}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  wandEraseMode ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Erase Click
              </button>
              <button
                type="button"
                onClick={() => onChangeWandEraseMode(false)}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  !wandEraseMode ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Restore Click
              </button>
            </div>

            <label className="flex items-center justify-between gap-2 text-xs text-zinc-300 cursor-pointer">
              <span>Contiguous region only</span>
              <input
                type="checkbox"
                checked={wandContiguous}
                onChange={(e) => onChangeWandContiguous(e.target.checked)}
                className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
              />
            </label>
          </div>
        )}

        {toolMode === 'pan' && (
          <div className="pt-4 border-t border-zinc-800/80">
            <p className="text-xs text-zinc-400 leading-relaxed">
              Click and drag to pan across zoomed details. Scroll wheel zooms in and out.
            </p>
          </div>
        )}
      </div>

      {/* Bottom History Controls */}
      <div className="pt-4 border-t border-zinc-800/80 space-y-2">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
            Redo
          </button>
        </div>

        <button
          type="button"
          disabled={!hasMask}
          onClick={onResetMask}
          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Restore Full Image
        </button>
      </div>
    </aside>
  );
}
