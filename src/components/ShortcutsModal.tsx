import { X } from 'lucide-react';
import { useEffect } from 'react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string[]; action: string }> = [
  { keys: ['Ctrl / Cmd', 'V'], action: 'Paste image directly from clipboard' },
  { keys: ['Ctrl / Cmd', 'Z'], action: 'Undo last brush or magic wand edit' },
  { keys: ['Ctrl / Cmd', 'Y'], action: 'Redo mask edit' },
  { keys: ['['], action: 'Decrease Erase / Restore brush radius' },
  { keys: [']'], action: 'Increase Erase / Restore brush radius' },
  { keys: ['Space + Drag'], action: 'Pan zoomed canvas temporarily' },
  { keys: ['1', '2', '3', '4'], action: 'Switch view (Cutout / Split / Original / Mask)' },
  { keys: ['Esc'], action: 'Close open dialog' },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#14171D] border border-zinc-800 rounded-xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="shortcuts-title" className="font-display text-lg font-semibold text-white">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="divide-y divide-zinc-800/80">
          {SHORTCUTS.map((row) => (
            <div key={row.action} className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-sm text-zinc-300">{row.action}</span>
              <div className="flex items-center gap-1 shrink-0">
                {row.keys.map((k) => (
                  <kbd
                    key={k}
                    className="px-2 py-0.5 text-xs font-mono-tabular bg-zinc-900 border border-zinc-700 rounded text-zinc-200"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
