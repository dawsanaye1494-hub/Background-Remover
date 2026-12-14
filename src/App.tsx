import {
  Download,
  Eraser,
  Eye,
  Paintbrush,
  Redo2,
  RotateCcw,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent,
} from 'react';
import { TopBar } from './components/TopBar';
import { SAMPLE_PHOTOS } from './data/samples';
import {
  composeFinalCanvas,
  exportCutoutBlob,
  loadImageElement,
  paintBrushMask,
  refineAlphaMask,
} from './utils/imageProcessing';
import { runBackgroundRemoval } from './utils/removalEngine';

type BrushMode = 'none' | 'remove' | 'recover';

interface EditedCutout {
  name: string;
  width: number;
  height: number;
  originalUrl: string;
  originalData: ImageData;
  baseMask: Uint8ClampedArray;
  history: Uint8ClampedArray[];
  historyIndex: number;
}

const MAX_HISTORY = 30;

const DEFAULT_REFINEMENT = {
  feather: 1,
  edgeShift: 0,
  decontaminate: true,
  shadowEnabled: false,
  shadowBlur: 0,
  shadowOpacity: 0,
  shadowOffsetY: 0,
};

const DEFAULT_BG = {
  type: 'transparent' as const,
  color: '#FFFFFF',
  gradientId: 'cobalt-studio',
  blurAmount: 0,
  imageUrl: null,
};

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [progressText, setProgressText] = useState('Removing background...');
  const [progressPct, setProgressPct] = useState(0);
  const [previewSourceUrl, setPreviewSourceUrl] = useState<string | null>(null);
  const [result, setResult] = useState<EditedCutout | null>(null);

  const [brushMode, setBrushMode] = useState<BrushMode>('none');
  const [brushSize, setBrushSize] = useState(32);
  const [showOriginal, setShowOriginal] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [cursorInfo, setCursorInfo] = useState<{
    visible: boolean;
    clientX: number;
    clientY: number;
    displayScale: number;
  }>({ visible: false, clientX: 0, clientY: 0, displayScale: 1 });

  const workingMaskRef = useRef<Uint8ClampedArray | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const isPaintingRef = useRef(false);

  const clearUrls = useCallback((res: EditedCutout | null, previewUrl: string | null) => {
    if (res && res.originalUrl.startsWith('blob:')) {
      URL.revokeObjectURL(res.originalUrl);
    }
    if (previewUrl && previewUrl.startsWith('blob:') && previewUrl !== res?.originalUrl) {
      URL.revokeObjectURL(previewUrl);
    }
  }, []);

  const handleReset = useCallback(() => {
    setResult((prev) => {
      clearUrls(prev, previewSourceUrl);
      return null;
    });
    setPreviewSourceUrl(null);
    setShowOriginal(false);
    setBrushMode('none');
    setErrorMessage(null);
    setIsProcessing(false);
    setProgressPct(0);
  }, [clearUrls, previewSourceUrl]);

  const processImage = useCallback(async (sourceUrl: string, fileName: string) => {
    setErrorMessage(null);
    setShowOriginal(false);
    setBrushMode('none');
    setIsProcessing(true);
    setProgressText('Preparing photo...');
    setProgressPct(8);
    setPreviewSourceUrl(sourceUrl);

    setResult((prev) => {
      if (prev && prev.originalUrl.startsWith('blob:') && prev.originalUrl !== sourceUrl) {
        URL.revokeObjectURL(prev.originalUrl);
      }
      return null;
    });

    try {
      const removal = await runBackgroundRemoval(
        sourceUrl,
        'neural',
        'isnet_quint8',
        (stage, pct) => {
          setProgressText(stage);
          setProgressPct(pct);
        }
      );

      const initialMask = new Uint8ClampedArray(removal.baseMask);
      const suggestedBrush = Math.max(
        10,
        Math.min(120, Math.round(Math.max(removal.width, removal.height) * 0.04))
      );
      setBrushSize(suggestedBrush);

      setResult({
        name: fileName,
        width: removal.width,
        height: removal.height,
        originalUrl: sourceUrl,
        originalData: removal.originalData,
        baseMask: removal.baseMask,
        history: [initialMask],
        historyIndex: 0,
      });
    } catch (err) {
      setPreviewSourceUrl(null);
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to remove background from this photo.'
      );
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const handleFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        setErrorMessage('Please select a JPG, PNG, or WebP image.');
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      try {
        await loadImageElement(objectUrl);
      } catch {
        URL.revokeObjectURL(objectUrl);
        setErrorMessage('Could not read the selected image file.');
        return;
      }
      await processImage(objectUrl, file.name || 'photo.png');
    },
    [processImage]
  );

  // Paste image from clipboard (Ctrl+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      for (const item of Array.from(clipItems)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void handleFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFile]);

  const refinedMask = useMemo(() => {
    if (!result) return null;
    return refineAlphaMask(result.baseMask, result.width, result.height, 1, 0);
  }, [result]);

  // Render preview canvas whenever cutout or view mode changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !result || !refinedMask || isProcessing) return;
    composeFinalCanvas(
      canvas,
      result.originalData,
      refinedMask,
      DEFAULT_BG,
      DEFAULT_REFINEMENT,
      null,
      showOriginal ? 'original' : 'cutout'
    );
  }, [result, refinedMask, showOriginal, isProcessing]);

  const commitMask = useCallback((nextMask: Uint8ClampedArray) => {
    setResult((prev) => {
      if (!prev) return prev;
      const sliced = prev.history.slice(0, prev.historyIndex + 1);
      const nextHistory = [...sliced, new Uint8ClampedArray(nextMask)].slice(-MAX_HISTORY);
      return {
        ...prev,
        baseMask: nextMask,
        history: nextHistory,
        historyIndex: nextHistory.length - 1,
      };
    });
  }, []);

  const handleUndo = useCallback(() => {
    setResult((prev) => {
      if (!prev || prev.historyIndex <= 0) return prev;
      const nextIndex = prev.historyIndex - 1;
      return {
        ...prev,
        baseMask: new Uint8ClampedArray(prev.history[nextIndex]),
        historyIndex: nextIndex,
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setResult((prev) => {
      if (!prev || prev.historyIndex >= prev.history.length - 1) return prev;
      const nextIndex = prev.historyIndex + 1;
      return {
        ...prev,
        baseMask: new Uint8ClampedArray(prev.history[nextIndex]),
        historyIndex: nextIndex,
      };
    });
  }, []);

  const handleResetEdits = useCallback(() => {
    setResult((prev) => {
      if (!prev || prev.history.length === 0) return prev;
      const initial = new Uint8ClampedArray(prev.history[0]);
      return {
        ...prev,
        baseMask: initial,
        history: [initial],
        historyIndex: 0,
      };
    });
  }, []);

  const maxBrushPx = result ? Math.max(120, Math.round(Math.max(result.width, result.height) * 0.16)) : 140;

  // Keyboard shortcuts for Undo, Redo, and Brush resizing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        handleRedo();
      } else if (e.key === '[') {
        setBrushSize((s) => Math.max(4, s - 6));
      } else if (e.key === ']') {
        setBrushSize((s) => Math.min(maxBrushPx, s + 6));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, maxBrushPx]);

  const getCanvasCoords = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas || !result) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      return {
        x: ((clientX - rect.left) / rect.width) * result.width,
        y: ((clientY - rect.top) / rect.height) * result.height,
        displayScale: rect.width / result.width,
      };
    },
    [result]
  );

  const renderLiveStroke = useCallback(
    (liveMask: Uint8ClampedArray) => {
      const canvas = canvasRef.current;
      if (!canvas || !result) return;
      composeFinalCanvas(
        canvas,
        result.originalData,
        liveMask,
        DEFAULT_BG,
        { ...DEFAULT_REFINEMENT, decontaminate: false },
        null,
        'cutout'
      );
    },
    [result]
  );

  const handleCanvasPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!result || brushMode === 'none' || showOriginal) return;
    const coords = getCanvasCoords(e.clientX, e.clientY);
    if (!coords) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    isPaintingRef.current = true;
    const cloned = new Uint8ClampedArray(result.baseMask);
    workingMaskRef.current = cloned;
    lastPointRef.current = { x: coords.x, y: coords.y };

    paintBrushMask(
      cloned,
      result.width,
      result.height,
      coords.x,
      coords.y,
      coords.x,
      coords.y,
      brushSize / 2,
      0.78,
      brushMode === 'remove'
    );
    renderLiveStroke(cloned);
  };

  const handleCanvasPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const coords = getCanvasCoords(e.clientX, e.clientY);
    if (coords && brushMode !== 'none' && !showOriginal) {
      setCursorInfo({
        visible: true,
        clientX: e.clientX,
        clientY: e.clientY,
        displayScale: coords.displayScale,
      });
    } else if (cursorInfo.visible) {
      setCursorInfo((p) => ({ ...p, visible: false }));
    }

    if (
      isPaintingRef.current &&
      workingMaskRef.current &&
      lastPointRef.current &&
      result &&
      coords
    ) {
      paintBrushMask(
        workingMaskRef.current,
        result.width,
        result.height,
        lastPointRef.current.x,
        lastPointRef.current.y,
        coords.x,
        coords.y,
        brushSize / 2,
        0.78,
        brushMode === 'remove'
      );
      lastPointRef.current = { x: coords.x, y: coords.y };
      renderLiveStroke(workingMaskRef.current);
    }
  };

  const handleCanvasPointerUp = () => {
    if (isPaintingRef.current && workingMaskRef.current) {
      isPaintingRef.current = false;
      lastPointRef.current = null;
      const finalMask = workingMaskRef.current;
      workingMaskRef.current = null;
      commitMask(finalMask);
    }
  };

  const handleDownload = async () => {
    if (!result || !refinedMask) return;
    setIsExporting(true);
    try {
      const pngBlob = await exportCutoutBlob(
        result.originalData,
        refinedMask,
        DEFAULT_BG,
        DEFAULT_REFINEMENT,
        null,
        { format: 'image/png', quality: 1, preset: 'original' }
      );
      const baseName = result.name.replace(/\.[^.]+$/, '');
      const url = URL.createObjectURL(pngBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${baseName}-no-bg.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const canUndo = Boolean(result && result.historyIndex > 0);
  const canRedo = Boolean(result && result.historyIndex < result.history.length - 1);

  return (
    <div
      className="min-h-screen w-full flex flex-col bg-[#0B0C0E] text-zinc-100"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragOver(false);
        }
      }}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleFile(file);
            e.target.value = '';
          }
        }}
      />

      <TopBar
        hasResult={Boolean(result)}
        onReset={handleReset}
        onTriggerUpload={() => fileInputRef.current?.click()}
      />

      <main className="flex-1 flex flex-col items-center justify-center px-6 py-6 relative">
        {!result && !isProcessing && (
          <div className="w-full max-w-3xl mx-auto space-y-8">
            <div className="border border-dashed border-zinc-700 hover:border-blue-500/70 bg-[#12141A] rounded-2xl p-8 md:p-12 text-center transition-colors">
              <div className="w-12 h-12 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center mx-auto mb-5 text-blue-400">
                <Upload className="w-5 h-5" />
              </div>

              <h1 className="font-display text-2xl md:text-4xl font-bold tracking-tight text-white mb-3 text-balance">
                Upload a photo, remove the background, download PNG
              </h1>
              <p className="text-sm md:text-base text-zinc-400 max-w-md mx-auto mb-7 leading-relaxed">
                Drop any JPG, PNG, or WebP photo here, paste from clipboard, or select a file from
                your device.
              </p>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-6 py-3 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 active:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                Upload Photo
              </button>

              {errorMessage && (
                <p className="mt-4 text-sm text-red-400" role="alert">
                  {errorMessage}
                </p>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-medium text-zinc-300">Or try a sample photo</h2>
                <span className="text-xs text-zinc-500">Click to remove background</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {SAMPLE_PHOTOS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => void processImage(sample.sourceUrl, sample.name)}
                    className="group text-left bg-[#12141A] border border-zinc-800 hover:border-zinc-600 rounded-xl overflow-hidden transition-colors cursor-pointer"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-900">
                      <img
                        src={sample.sourceUrl}
                        alt={sample.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                    </div>
                    <div className="px-3 py-2">
                      <p className="text-xs font-medium text-zinc-200 truncate">
                        {sample.name.replace('.jpg', '')}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {isProcessing && previewSourceUrl && (
          <div className="w-full max-w-xl mx-auto space-y-5 text-center">
            <div className="relative rounded-xl overflow-hidden border border-zinc-800 bg-[#12141A] inline-block max-w-full">
              <img
                src={previewSourceUrl}
                alt="Uploading preview"
                referrerPolicy="no-referrer"
                className="max-h-[55vh] w-auto object-contain opacity-50"
              />
              <div className="absolute inset-0 flex items-center justify-center p-6">
                <div className="w-full max-w-xs bg-[#14171D]/95 border border-zinc-800 rounded-xl p-5 space-y-3 shadow-2xl">
                  <div className="w-7 h-7 border-2 border-zinc-700 border-t-blue-500 rounded-full animate-spin mx-auto" />
                  <p className="text-sm font-medium text-white">{progressText}</p>
                  <p className="text-xs font-mono-tabular text-zinc-400">{progressPct}%</p>
                  <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all duration-200"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {result && !isProcessing && (
          <div className="w-full max-w-4xl mx-auto flex flex-col items-center gap-4">
            {/* Top info & Brush mode bar */}
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-zinc-400 truncate">
                <span className="text-zinc-200 font-medium">{result.name}</span>
                <span aria-hidden="true" className="mx-2">
                  ·
                </span>
                <span className="font-mono-tabular">
                  {result.width} × {result.height} px
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Mode selector: Preview / Remove Brush / Recover Brush */}
                <div className="flex items-center gap-1 p-1 bg-zinc-900 rounded-lg border border-zinc-800">
                  <button
                    type="button"
                    onClick={() => {
                      setBrushMode('none');
                      setShowOriginal(false);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      brushMode === 'none' && !showOriginal
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBrushMode('remove');
                      setShowOriginal(false);
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      brushMode === 'remove' && !showOriginal
                        ? 'bg-red-500/20 text-red-200 border border-red-500/40'
                        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBrushMode('recover');
                      setShowOriginal(false);
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      brushMode === 'recover' && !showOriginal
                        ? 'bg-blue-500/20 text-blue-200 border border-blue-500/40'
                        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    <Paintbrush className="w-3.5 h-3.5" />
                    Recover
                  </button>
                </div>

                {/* Compare original toggle */}
                <button
                  type="button"
                  onClick={() => setShowOriginal((v) => !v)}
                  className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    showOriginal
                      ? 'bg-zinc-800 border-zinc-600 text-white'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  Original
                </button>
              </div>
            </div>

            {/* Compact Brush Controls (only shown when Remove or Recover brush is active) */}
            {brushMode !== 'none' && !showOriginal && (
              <div className="w-full px-4 py-2.5 bg-[#12141A] border border-zinc-800 rounded-xl flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-1 min-w-[200px] max-w-xs">
                  <span className="text-xs font-medium text-zinc-300 whitespace-nowrap">
                    Brush Size
                  </span>
                  <input
                    type="range"
                    min={4}
                    max={maxBrushPx}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="studio-slider flex-1"
                    aria-label="Brush size"
                  />
                  <span className="font-mono-tabular text-xs text-zinc-400 w-12 text-right">
                    {brushSize} px
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!canUndo}
                    onClick={handleUndo}
                    title="Undo (Ctrl+Z)"
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Undo
                  </button>
                  <button
                    type="button"
                    disabled={!canRedo}
                    onClick={handleRedo}
                    title="Redo (Ctrl+Y)"
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                    Redo
                  </button>
                  {canUndo && (
                    <button
                      type="button"
                      onClick={handleResetEdits}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Reset Brush
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Interactive Cutout Canvas */}
            <div
              className={`rounded-xl overflow-hidden border border-zinc-800 shadow-2xl flex items-center justify-center select-none ${
                showOriginal ? 'bg-zinc-950' : 'checkerboard-canvas'
              }`}
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onPointerLeave={() => {
                  setCursorInfo((p) => ({ ...p, visible: false }));
                }}
                style={{
                  touchAction: brushMode !== 'none' && !showOriginal ? 'none' : 'auto',
                }}
                className={`block max-w-full max-h-[min(50vh,520px)] w-auto h-auto ${
                  brushMode !== 'none' && !showOriginal ? 'cursor-none' : 'cursor-default'
                }`}
              />
            </div>

            {/* Bottom Actions */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleDownload()}
                className="flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                {isExporting ? 'Preparing PNG...' : 'Download PNG'}
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                Upload Another
              </button>
            </div>
          </div>
        )}

        {isDragOver && (
          <div className="fixed inset-4 z-40 rounded-2xl border-2 border-dashed border-blue-500 bg-blue-950/60 backdrop-blur-xs flex items-center justify-center pointer-events-none">
            <div className="text-center space-y-2">
              <Upload className="w-8 h-8 text-blue-400 mx-auto" />
              <p className="font-display text-lg font-semibold text-white">
                Drop photo to remove background
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Live Brush Cursor Ring */}
      {cursorInfo.visible && result && brushMode !== 'none' && !showOriginal && (
        <div
          className="fixed pointer-events-none z-50 rounded-full border border-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)] -translate-x-1/2 -translate-y-1/2"
          style={{
            left: cursorInfo.clientX,
            top: cursorInfo.clientY,
            width: Math.max(6, brushSize * cursorInfo.displayScale),
            height: Math.max(6, brushSize * cursorInfo.displayScale),
            backgroundColor:
              brushMode === 'remove' ? 'rgba(239, 68, 68, 0.18)' : 'rgba(59, 130, 246, 0.18)',
          }}
        />
      )}
    </div>
  );
}
