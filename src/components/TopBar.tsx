interface TopBarProps {
  activeSection: 'studio' | 'samples';
  onSelectSection: (section: 'studio' | 'samples') => void;
  onOpenGuide: () => void;
  onOpenShortcuts: () => void;
  onTriggerUpload: () => void;
}

export function TopBar({
  activeSection,
  onSelectSection,
  onOpenGuide,
  onOpenShortcuts,
  onTriggerUpload,
}: TopBarProps) {
  return (
    <header className="h-14 px-6 border-b border-zinc-800/90 bg-[#0E1014] flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Single-element brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectSection('studio')}
        className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
      >
        ClearCut Studio
      </button>

      {/* Zone 2: 4 clean single-line navigation links */}
      <nav
        aria-label="Primary navigation"
        className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400"
      >
        <button
          type="button"
          onClick={() => onSelectSection('studio')}
          className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer border-b-2 ${
            activeSection === 'studio'
              ? 'text-white border-blue-500'
              : 'border-transparent hover:text-zinc-100 hover:border-zinc-700'
          }`}
        >
          Workspace
        </button>
        <button
          type="button"
          onClick={() => onSelectSection('samples')}
          className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer border-b-2 ${
            activeSection === 'samples'
              ? 'text-white border-blue-500'
              : 'border-transparent hover:text-zinc-100 hover:border-zinc-700'
          }`}
        >
          Samples
        </button>
        <button
          type="button"
          onClick={onOpenGuide}
          className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-zinc-100 hover:border-zinc-700 transition-colors cursor-pointer"
        >
          Workflow Guide
        </button>
        <button
          type="button"
          onClick={onOpenShortcuts}
          className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-zinc-100 hover:border-zinc-700 transition-colors cursor-pointer"
        >
          Shortcuts
        </button>
      </nav>

      {/* Zone 3: 1 primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onTriggerUpload}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 active:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          Upload Photo
        </button>
      </div>
    </header>
  );
}
