import {
  CheckCircle2,
  Maximize2,
  MoveHorizontal,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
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
import { SAMPLE_PHOTOS } from '../data/samples';
import type {
  BackgroundConfig,
  PhotoItem,
  PhotoMaskState,
  RefinementConfig,
  ToolMode,
  ViewMode,
} from '../types/studio';
import {
  composeFinalCanvas,
  magicWandAlphaEdit,
  paintBrushMask,
  refineAlphaMask,
} from '../utils/imageProcessing';

interface CanvasStageProps {
  activeItem: PhotoItem | null;
  maskState: PhotoMaskState | null;
  activeSection: 'studio' | 'samples';
  toolMode: ToolMode;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  brushSize: number;
  brushSoftness: number;
  wandTolerance: number;
  wandContiguous: boolean;
  wandEraseMode: boolean;
  bgConfig: BackgroundConfig;
  bgImageEl: HTMLImageElement | null;
  refinement: RefinementConfig;
  onCommitMask: (nextMask: Uint8ClampedArray) => void;
  onSelectSample: (sampleId: string) => void;
  onRetryRemoval: () => void;
  onFilesDropped: (files: FileList | File[]) => void;
  onTriggerUpload: () => void;
  noticeMessage: string | null;
  onDismissNotice: () => void;
  onExportCurrentPreviewUrl: (dataUrl: string) => void;
}

export function CanvasStage({
  activeItem,
  maskState,
  activeSection,
  toolMode,
  viewMode,
  onChangeViewMode,
  brushSize,
  brushSoftness,
  wandTolerance,
  wandContiguous,
  wandEraseMode,
  bgConfig,
  bgImageEl,
  refinement,
  onCommitMask,
  onSelectSample,
  onRetryRemoval,
  onFilesDropped,
  onTriggerUpload,
  noticeMessage,
  onDismissNotice,
  onExportCurrentPreviewUrl,
}: CanvasStageProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const mainCanvasRef = useRef<HTMLCanvasElement>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [splitPct, setSplitPct] = useState<number>(50);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);

  const [cursorInfo, setCursorInfo] = useState<{
    visible: boolean;
    clientX: number;
    clientY: number;
    displayScale: number;
  }>({ visible: false, clientX: 0, clientY: 0, displayScale: 1 });

  // Mutable working mask during a live brush stroke so 60fps painting doesn't lag React state
  const workingMaskRef = useRef<Uint8ClampedArray | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const isPaintingRef = useRef(false);
  const panStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(
    null
  );

  // Reset zoom & pan when switching photos
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [activeItem?.id]);

  const showSampleGallery = !activeItem || activeSection === 'samples';

  // Track Spacebar for temporary Pan (ignore interactive form/button controls)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (
        e.code === 'Space' &&
        tag !== 'INPUT' &&
        tag !== 'TEXTAREA' &&
        tag !== 'SELECT' &&
        tag !== 'BUTTON'
      ) {
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Non-passive wheel listener for smooth zoom without console passive listener errors
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: globalThis.WheelEvent) => {
      if (!activeItem || !maskState || showSampleGallery) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.9;
      setZoom((prev) => Math.min(5, Math.max(0.25, Number((prev * factor).toFixed(2)))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [activeItem, maskState, showSampleGallery]);

  const refinedMask = useMemo(() => {
    if (!maskState) return null;
    return refineAlphaMask(
      maskState.baseMask,
      maskState.width,
      maskState.height,
      refinement.feather,
      refinement.edgeShift
    );
  }, [maskState, refinement.feather, refinement.edgeShift]);

  // Render composite canvas whenever mask, backdrop, refinement, viewMode, or visibility changes
  useEffect(() => {
    if (showSampleGallery) return;
    const canvas = mainCanvasRef.current;
    if (!canvas || !maskState || !refinedMask) return;

    const effectiveView: ViewMode = viewMode === 'split' ? 'cutout' : viewMode;
    composeFinalCanvas(
      canvas,
      maskState.originalData,
      refinedMask,
      bgConfig,
      refinement,
      bgImageEl,
      effectiveView
    );

    // Update filmstrip thumbnail preview lazily when in cutout mode
    if (effectiveView === 'cutout' && bgConfig.type === 'transparent') {
      try {
        const thumbCanvas = document.createElement('canvas');
        const ratio = Math.min(120 / maskState.width, 120 / maskState.height, 1);
        thumbCanvas.width = Math.max(1, Math.round(maskState.width * ratio));
        thumbCanvas.height = Math.max(1, Math.round(maskState.height * ratio));
        const tCtx = thumbCanvas.getContext('2d');
        if (tCtx) {
          tCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
          onExportCurrentPreviewUrl(thumbCanvas.toDataURL('image/png'));
        }
      } catch {
        // Ignore thumbnail generation failures
      }
    }
  }, [
    showSampleGallery,
    maskState,
    refinedMask,
    bgConfig,
    refinement,
    bgImageEl,
    viewMode,
    onExportCurrentPreviewUrl,
  ]);

  // Render original reference canvas whenever split mode mounts or maskState updates
  useEffect(() => {
    if (showSampleGallery || viewMode !== 'split') return;
    const origCanvas = originalCanvasRef.current;
    if (!origCanvas || !maskState) return;
    if (origCanvas.width !== maskState.width || origCanvas.height !== maskState.height) {
      origCanvas.width = maskState.width;
      origCanvas.height = maskState.height;
    }
    const ctx = origCanvas.getContext('2d');
    ctx?.putImageData(maskState.originalData, 0, 0);
  }, [showSampleGallery, viewMode, maskState]);

  const getCanvasCoordinates = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = mainCanvasRef.current;
      if (!canvas || !maskState) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const x = ((clientX - rect.left) / rect.width) * maskState.width;
      const y = ((clientY - rect.top) / rect.height) * maskState.height;
      const displayScale = rect.width / maskState.width;
      return { x, y, displayScale };
    },
    [maskState]
  );

  const renderLiveBrushCanvas = useCallback(
    (liveMask: Uint8ClampedArray) => {
      const canvas = mainCanvasRef.current;
      if (!canvas || !maskState) return;
      const quickRefined = refineAlphaMask(
        liveMask,
        maskState.width,
        maskState.height,
        refinement.feather,
        refinement.edgeShift
      );
      composeFinalCanvas(
        canvas,
        maskState.originalData,
        quickRefined,
        bgConfig,
        refinement,
        bgImageEl,
        viewMode === 'mask' ? 'mask' : 'cutout'
      );
    },
    [maskState, bgConfig, refinement, bgImageEl, viewMode]
  );

  const effectiveTool: ToolMode = spacePressed ? 'pan' : toolMode;

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!maskState || activeItem?.status === 'processing') return;
    if (isDraggingSplit) return;

    if (effectiveTool === 'pan' || e.button === 1) {
      e.currentTarget.setPointerCapture(e.pointerId);
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
      return;
    }

    const coords = getCanvasCoordinates(e.clientX, e.clientY);
    if (!coords) return;

    if (
      coords.x < 0 ||
      coords.y < 0 ||
      coords.x >= maskState.width ||
      coords.y >= maskState.height
    ) {
      return;
    }

    if (effectiveTool === 'wand') {
      const nextMask = magicWandAlphaEdit(
        maskState.originalData,
        maskState.baseMask,
        coords.x,
        coords.y,
        wandTolerance,
        wandContiguous,
        wandEraseMode
      );
      onCommitMask(nextMask);
      return;
    }

    if (effectiveTool === 'erase' || effectiveTool === 'restore') {
      e.currentTarget.setPointerCapture(e.pointerId);
      isPaintingRef.current = true;
      const cloned = new Uint8ClampedArray(maskState.baseMask);
      workingMaskRef.current = cloned;
      lastPointRef.current = { x: coords.x, y: coords.y };
      paintBrushMask(
        cloned,
        maskState.width,
        maskState.height,
        coords.x,
        coords.y,
        coords.x,
        coords.y,
        brushSize / 2,
        brushSoftness,
        effectiveTool === 'erase'
      );
      renderLiveBrushCanvas(cloned);
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const coords = getCanvasCoordinates(e.clientX, e.clientY);
    if (coords) {
      setCursorInfo({
        visible: effectiveTool === 'erase' || effectiveTool === 'restore',
        clientX: e.clientX,
        clientY: e.clientY,
        displayScale: coords.displayScale,
      });
    } else {
      setCursorInfo((prev) => (prev.visible ? { ...prev, visible: false } : prev));
    }

    if (isDraggingSplit && viewportRef.current && mainCanvasRef.current) {
      const rect = mainCanvasRef.current.getBoundingClientRect();
      if (rect.width > 0) {
        const pct = Math.min(98, Math.max(2, ((e.clientX - rect.left) / rect.width) * 100));
        setSplitPct(pct);
      }
      return;
    }

    if (panStartRef.current) {
      const dx = e.clientX - panStartRef.current.clientX;
      const dy = e.clientY - panStartRef.current.clientY;
      setPan({ x: panStartRef.current.panX + dx, y: panStartRef.current.panY + dy });
      return;
    }

    if (
      isPaintingRef.current &&
      workingMaskRef.current &&
      lastPointRef.current &&
      maskState &&
      coords
    ) {
      paintBrushMask(
        workingMaskRef.current,
        maskState.width,
        maskState.height,
        lastPointRef.current.x,
        lastPointRef.current.y,
        coords.x,
        coords.y,
        brushSize / 2,
        brushSoftness,
        effectiveTool === 'erase'
      );
      lastPointRef.current = { x: coords.x, y: coords.y };
      renderLiveBrushCanvas(workingMaskRef.current);
    }
  };

  const handlePointerUp = () => {
    setIsDraggingSplit(false);
    panStartRef.current = null;
    if (isPaintingRef.current && workingMaskRef.current) {
      isPaintingRef.current = false;
      lastPointRef.current = null;
      const finalMask = workingMaskRef.current;
      workingMaskRef.current = null;
      onCommitMask(finalMask);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesDropped(e.dataTransfer.files);
    }
  };

  const cursorClass =
    effectiveTool === 'pan'
      ? panStartRef.current
        ? 'cursor-grabbing'
        : 'cursor-grab'
      : effectiveTool === 'wand'
        ? 'cursor-crosshair'
        : effectiveTool === 'erase' || effectiveTool === 'restore'
          ? 'cursor-none'
          : 'cursor-default';

  return (
    <main
      className="flex-1 min-w-0 min-h-[420px] lg:min-h-0 flex flex-col bg-[#0B0C0E] relative"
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
      {/* Top Canvas Bar: Unboxed metadata + View Mode tabs + Zoom */}
      <div className="h-12 px-5 border-b border-zinc-800/80 bg-[#0E1014] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2 text-xs text-zinc-400 min-w-0 truncate">
          {activeItem && !showSampleGallery ? (
            <>
              <span className="text-zinc-200 font-medium truncate max-w-[200px]">
                {activeItem.name}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular whitespace-nowrap">
                {activeItem.width} × {activeItem.height} px
              </span>
              {activeItem.engineUsed && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap">
                    {activeItem.engineUsed === 'neural' ? 'AI Neural Cutout' : 'Edge Matte'}
                  </span>
                </>
              )}
            </>
          ) : (
            <span className="text-zinc-400">Select a sample or drop a photo to begin</span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {activeItem && !showSampleGallery && (
            <>
              <div
                role="tablist"
                aria-label="Canvas preview mode"
                className="flex items-center gap-1 p-1 bg-zinc-900 rounded-lg border border-zinc-800"
              >
                {(
                  [
                    { id: 'cutout', label: 'Cutout' },
                    { id: 'split', label: 'Split' },
                    { id: 'original', label: 'Original' },
                    { id: 'mask', label: 'Mask' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    role="tab"
                    aria-selected={viewMode === tab.id}
                    type="button"
                    onClick={() => onChangeViewMode(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      viewMode === tab.id
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="hidden sm:flex items-center gap-1 border-l border-zinc-800 pl-3">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
                  aria-label="Zoom out"
                  className="w-7 h-7 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono-tabular text-xs text-zinc-300 w-11 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(5, Number((z + 0.25).toFixed(2))))}
                  aria-label="Zoom in"
                  className="w-7 h-7 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  aria-label="Fit canvas to screen"
                  title="Reset view"
                  className="w-7 h-7 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Main Viewport Area */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => setCursorInfo((p) => ({ ...p, visible: false }))}
        className={`flex-1 min-h-0 relative overflow-hidden flex items-center justify-center p-6 ${
          !showSampleGallery && activeItem ? cursorClass : ''
        }`}
      >
        {showSampleGallery ? (
          <div className="w-full max-w-4xl mx-auto flex flex-col gap-8 overflow-y-auto max-h-full py-2">
            {/* Hero Upload Dropzone */}
            <div className="border border-dashed border-zinc-700 hover:border-blue-500/70 bg-[#12141A] rounded-2xl p-8 md:p-10 text-center transition-colors">
              <div className="w-12 h-12 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center mx-auto mb-4 text-blue-400">
                <Upload className="w-5 h-5" />
              </div>
              <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-white mb-2 text-balance">
                Remove photo backgrounds cleanly in seconds
              </h1>
              <p className="text-sm text-zinc-400 max-w-lg mx-auto mb-6 leading-relaxed">
                Drop JPG, PNG, or WebP photos here, paste directly from your clipboard, or upload
                multiple shots for batch background removal right in your browser.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onTriggerUpload}
                  className="px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Select Photos from Device
                </button>
                <span className="text-xs text-zinc-500 font-mono-tabular">
                  Ctrl+V to paste · PNG / JPG / WebP
                </span>
              </div>
            </div>

            {/* Curated Sample Grid */}
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-medium text-zinc-200">
                  Try with studio test photography
                </h2>
                <span className="text-xs text-zinc-500">Click any photo to isolate subject</span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {SAMPLE_PHOTOS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => onSelectSample(sample.id)}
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
                    <div className="p-3">
                      <p className="text-sm font-medium text-zinc-100 truncate">
                        {sample.name.replace('.jpg', '')}
                      </p>
                      <p className="text-xs text-zinc-500 mt-0.5">{sample.category}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div
            className="relative flex items-center justify-center select-none"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
          >
            {/* Main Render Surface */}
            <div
              className={`relative shadow-2xl rounded-sm overflow-hidden border border-zinc-800 ${
                bgConfig.type === 'transparent' && viewMode !== 'original' && viewMode !== 'mask'
                  ? 'checkerboard-canvas'
                  : 'bg-zinc-950'
              }`}
            >
              {maskState ? (
                <canvas
                  ref={mainCanvasRef}
                  className="block max-w-[min(64vw,860px)] max-h-[calc(100vh-14rem)] w-auto h-auto"
                />
              ) : (
                <img
                  src={activeItem.sourceUrl}
                  alt={activeItem.name}
                  referrerPolicy="no-referrer"
                  className="block max-w-[min(64vw,860px)] max-h-[calc(100vh-14rem)] w-auto h-auto object-contain"
                />
              )}

              {/* Split Before/After Overlay */}
              {viewMode === 'split' && maskState && (
                <>
                  <canvas
                    ref={originalCanvasRef}
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    style={{
                      clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
                    }}
                  />
                  {/* Split Divider & Handle */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.65)] pointer-events-none"
                    style={{ left: `${splitPct}%` }}
                  />
                  <button
                    type="button"
                    aria-label="Drag to compare original and cutout"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setIsDraggingSplit(true);
                    }}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white text-zinc-950 shadow-lg flex items-center justify-center cursor-ew-resize hover:scale-105 transition-transform"
                    style={{ left: `${splitPct}%` }}
                  >
                    <MoveHorizontal className="w-4 h-4" />
                  </button>
                  <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-black/70 text-[11px] font-medium text-white pointer-events-none">
                    Original
                  </span>
                  <span className="absolute top-3 right-3 px-2 py-0.5 rounded bg-black/70 text-[11px] font-medium text-white pointer-events-none">
                    Removed
                  </span>
                </>
              )}

              {/* Processing Progress Overlay */}
              {activeItem.status === 'processing' && (
                <div className="absolute inset-0 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-6">
                  <div className="w-full max-w-xs bg-[#14171D] border border-zinc-800 rounded-xl p-5 space-y-3 text-center shadow-2xl">
                    <div className="w-7 h-7 border-2 border-zinc-700 border-t-blue-500 rounded-full animate-spin mx-auto" />
                    <div>
                      <p className="text-sm font-medium text-white">
                        {activeItem.progressText || 'Isolating subject...'}
                      </p>
                      <p className="text-xs font-mono-tabular text-zinc-400 mt-1">
                        {activeItem.progressPct ?? 15}%
                      </p>
                    </div>
                    <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 transition-all duration-200"
                        style={{ width: `${activeItem.progressPct ?? 15}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Error Retry Overlay */}
              {activeItem.status === 'error' && (
                <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-6">
                  <div className="w-full max-w-xs bg-[#14171D] border border-zinc-800 rounded-xl p-5 space-y-3 text-center shadow-2xl">
                    <p className="text-sm font-medium text-white">Could not process photo</p>
                    <p className="text-xs text-zinc-400">
                      {activeItem.errorMessage || 'Please try again or switch extraction mode.'}
                    </p>
                    <button
                      type="button"
                      onClick={onRetryRemoval}
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
                    >
                      Retry Cutout
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Drag-and-Drop Overlay */}
        {isDragOver && (
          <div className="absolute inset-3 z-30 rounded-2xl border-2 border-dashed border-blue-500 bg-blue-950/50 backdrop-blur-xs flex items-center justify-center pointer-events-none">
            <div className="text-center space-y-2">
              <Upload className="w-8 h-8 text-blue-400 mx-auto" />
              <p className="font-display text-lg font-semibold text-white">
                Drop photos to remove background
              </p>
            </div>
          </div>
        )}

        {/* Inline Engine / Fallback Notice */}
        {noticeMessage && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-lg w-[calc(100%-2rem)] bg-[#14171D] border border-zinc-700 rounded-lg px-4 py-2.5 flex items-center justify-between gap-3 shadow-xl">
            <div className="flex items-center gap-2.5 text-xs text-zinc-200">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
              <span>{noticeMessage}</span>
            </div>
            <button
              type="button"
              onClick={onDismissNotice}
              aria-label="Dismiss notice"
              className="text-zinc-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Live Brush Cursor Ring */}
      {cursorInfo.visible && !showSampleGallery && activeItem?.status === 'done' && (
        <div
          className="fixed pointer-events-none z-40 rounded-full border border-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)] -translate-x-1/2 -translate-y-1/2"
          style={{
            left: cursorInfo.clientX,
            top: cursorInfo.clientY,
            width: Math.max(6, brushSize * cursorInfo.displayScale),
            height: Math.max(6, brushSize * cursorInfo.displayScale),
            backgroundColor:
              effectiveTool === 'erase' ? 'rgba(239, 68, 68, 0.14)' : 'rgba(59, 130, 246, 0.16)',
          }}
        />
      )}
    </main>
  );
}
