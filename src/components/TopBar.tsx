interface TopBarProps {
  hasResult: boolean;
  onReset: () => void;
  onTriggerUpload: () => void;
}

export function TopBar({ hasResult, onReset, onTriggerUpload }: TopBarProps) {
  return (
    <header className="h-14 px-6 border-b border-zinc-800/90 bg-[#0E1014] flex items-center justify-between gap-8 shrink-0">
      <button
        type="button"
        onClick={onReset}
        className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
      >
        ClearCut Studio
      </button>

      <nav
        aria-label="Primary navigation"
        className="hidden sm:flex items-center gap-6 text-sm font-medium text-zinc-400"
      >
        <button
          type="button"
          onClick={onReset}
          className="whitespace-nowrap shrink-0 py-1 hover:text-zinc-100 transition-colors cursor-pointer"
        >
          New Photo
        </button>
        {hasResult && (
          <button
            type="button"
            onClick={onTriggerUpload}
            className="whitespace-nowrap shrink-0 py-1 hover:text-zinc-100 transition-colors cursor-pointer"
          >
            Replace Image
          </button>
        )}
      </nav>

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
