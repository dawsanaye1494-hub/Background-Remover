import { X } from 'lucide-react';
import { useEffect } from 'react';

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function GuideModal({ open, onClose }: GuideModalProps) {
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
      aria-labelledby="guide-title"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#14171D] border border-zinc-800 rounded-xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="guide-title" className="font-display text-lg font-semibold text-white">
            Studio Workflow Guide
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="space-y-4 text-sm text-zinc-300 leading-relaxed">
          <li>
            <strong className="text-white block mb-0.5">01. Upload or Pick a Sample</strong>
            Drop single or multiple JPG, PNG, or WebP photos anywhere onto the canvas, paste from
            clipboard, or click one of the studio samples to run automatic background isolation
            directly in your browser.
          </li>
          <li>
            <strong className="text-white block mb-0.5">02. Refine Hair, Fur & Edges</strong>
            Switch to <em>Split</em> view to compare against the original frame. Use{' '}
            <em>Edge Shift</em> to trim faint background halos, <em>Color Decontamination</em> to
            neutralize edge spill, or touch up fine strands with the <em>Erase</em>,{' '}
            <em>Restore</em>, and <em>Magic Wand</em> tools.
          </li>
          <li>
            <strong className="text-white block mb-0.5">03. Stage & Export</strong>
            Keep a transparent PNG alpha channel, drop in a solid cyclorama color, blur the
            original background for portrait bokeh, add a grounded studio shadow, or export
            centered 2000×2000 e-commerce product shots.
          </li>
        </ol>
      </div>
    </div>
  );
}
