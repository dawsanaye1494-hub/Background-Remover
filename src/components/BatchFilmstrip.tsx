import { Download, Layers, Plus, Trash2 } from 'lucide-react';
import type { PhotoItem } from '../types/studio';

interface BatchFilmstripProps {
  items: PhotoItem[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onTriggerUpload: () => void;
  onProcessAll: () => void;
  onDownloadAll: () => void;
  isBatchBusy: boolean;
}

export function BatchFilmstrip({
  items,
  activeId,
  onSelect,
  onRemoveItem,
  onTriggerUpload,
  onProcessAll,
  onDownloadAll,
  isBatchBusy,
}: BatchFilmstripProps) {
  const readyCount = items.filter((i) => i.status === 'done').length;
  const pendingCount = items.filter((i) => i.status === 'idle').length;

  return (
    <section
      aria-label="Photo queue"
      className="h-24 px-5 border-t border-zinc-800/90 bg-[#0E1014] flex items-center justify-between gap-5 shrink-0"
    >
      {/* Left Queue Meta + Filmstrip Thumbnails */}
      <div className="flex items-center gap-3 min-w-0 flex-1 overflow-x-auto py-1">
        <button
          type="button"
          onClick={onTriggerUpload}
          className="w-14 h-14 rounded-lg border border-dashed border-zinc-700 hover:border-blue-500 bg-zinc-900/60 hover:bg-zinc-900 flex flex-col items-center justify-center gap-1 text-zinc-400 hover:text-blue-400 shrink-0 transition-colors cursor-pointer"
          title="Add photos to queue"
        >
          <Plus className="w-4 h-4" />
          <span className="text-[11px] font-medium">Add</span>
        </button>

        {items.map((item) => {
          const isActive = item.id === activeId;
          return (
            <div key={item.id} className="relative group shrink-0">
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                className={`w-16 h-14 rounded-lg overflow-hidden border transition-all cursor-pointer block checkerboard-thumb ${
                  isActive
                    ? 'border-blue-500 ring-2 ring-blue-500/30'
                    : 'border-zinc-800 hover:border-zinc-600'
                }`}
                title={item.name}
              >
                <img
                  src={item.previewCutoutUrl || item.sourceUrl}
                  alt={item.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>

              {item.status === 'processing' && (
                <div className="absolute inset-0 bg-black/65 rounded-lg flex items-center justify-center pointer-events-none">
                  <div className="w-4 h-4 border-2 border-zinc-400 border-t-blue-400 rounded-full animate-spin" />
                </div>
              )}

              {!item.isSample && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveItem(item.id);
                  }}
                  aria-label={`Remove ${item.name}`}
                  className="opacity-0 group-hover:opacity-100 absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-300 hover:text-red-400 flex items-center justify-center transition-opacity cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Right Batch Actions */}
      <div className="hidden sm:flex items-center gap-3 shrink-0">
        <span className="text-xs text-zinc-400 font-mono-tabular whitespace-nowrap">
          {readyCount}/{items.length} cut
        </span>

        {pendingCount > 0 && (
          <button
            type="button"
            disabled={isBatchBusy}
            onClick={onProcessAll}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" />
            Cut All ({items.length})
          </button>
        )}

        <button
          type="button"
          disabled={readyCount === 0 || isBatchBusy}
          onClick={onDownloadAll}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Download Ready ({readyCount})
        </button>
      </div>
    </section>
  );
}
