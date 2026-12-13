import { useCallback, useEffect, useRef, useState } from 'react';
import { BatchFilmstrip } from './components/BatchFilmstrip';
import { CanvasStage } from './components/CanvasStage';
import { GuideModal } from './components/GuideModal';
import { LeftToolbar } from './components/LeftToolbar';
import { RightInspector } from './components/RightInspector';
import { ShortcutsModal } from './components/ShortcutsModal';
import { TopBar } from './components/TopBar';
import { SAMPLE_PHOTOS } from './data/samples';
import type {
  BackgroundConfig,
  EngineMode,
  ExportConfig,
  NeuralQuality,
  PhotoItem,
  PhotoMaskState,
  RefinementConfig,
  ToolMode,
  ViewMode,
} from './types/studio';
import {
  exportCutoutBlob,
  loadImageElement,
  refineAlphaMask,
} from './utils/imageProcessing';
import { runBackgroundRemoval } from './utils/removalEngine';

const MAX_HISTORY = 30;

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<PhotoItem[]>(SAMPLE_PHOTOS);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<'studio' | 'samples'>('samples');

  const [masksById, setMasksById] = useState<Record<string, PhotoMaskState>>({});
  const [toolMode, setToolMode] = useState<ToolMode>('auto');
  const [viewMode, setViewMode] = useState<ViewMode>('cutout');

  const [brushSize, setBrushSize] = useState(34);
  const [brushSoftness, setBrushSoftness] = useState(0.75);
  const [wandTolerance, setWandTolerance] = useState(26);
  const [wandContiguous, setWandContiguous] = useState(true);
  const [wandEraseMode, setWandEraseMode] = useState(true);

  const [engineMode, setEngineMode] = useState<EngineMode>('neural');
  const [neuralQuality, setNeuralQuality] = useState<NeuralQuality>('isnet_quint8');

  const [refinement, setRefinement] = useState<RefinementConfig>({
    feather: 1,
    edgeShift: 0,
    decontaminate: true,
    shadowEnabled: false,
    shadowBlur: 24,
    shadowOpacity: 0.35,
    shadowOffsetY: 14,
  });

  const [bgConfig, setBgConfig] = useState<BackgroundConfig>({
    type: 'transparent',
    color: '#FFFFFF',
    gradientId: 'cobalt-studio',
    blurAmount: 16,
    imageUrl: null,
  });
  const [bgImageEl, setBgImageEl] = useState<HTMLImageElement | null>(null);

  const [exportConfig, setExportConfig] = useState<ExportConfig>({
    format: 'image/png',
    quality: 0.94,
    preset: 'original',
  });

  const [isBatchBusy, setIsBatchBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const activeItem = items.find((item) => item.id === activeId) ?? null;
  const activeMaskState = activeId ? masksById[activeId] ?? null : null;

  // Load custom backdrop image element whenever imageUrl changes
  useEffect(() => {
    if (!bgConfig.imageUrl) {
      setBgImageEl(null);
      return;
    }
    let cancelled = false;
    loadImageElement(bgConfig.imageUrl)
      .then((img) => {
        if (!cancelled) setBgImageEl(img);
      })
      .catch(() => {
        if (!cancelled) setBgImageEl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [bgConfig.imageUrl]);

  const processPhotoById = useCallback(
    async (
      id: string,
      sourceUrl: string,
      preferredEngine: EngineMode = engineMode,
      quality: NeuralQuality = neuralQuality
    ) => {
      setItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, status: 'processing', progressText: 'Starting...', progressPct: 5 }
            : item
        )
      );

      try {
        const result = await runBackgroundRemoval(
          sourceUrl,
          preferredEngine,
          quality,
          (stage, pct) => {
            setItems((prev) =>
              prev.map((item) =>
                item.id === id
                  ? { ...item, progressText: stage, progressPct: pct }
                  : item
              )
            );
          }
        );

        const initialSnapshot = new Uint8ClampedArray(result.baseMask);
        setMasksById((prev) => ({
          ...prev,
          [id]: {
            originalData: result.originalData,
            baseMask: result.baseMask,
            width: result.width,
            height: result.height,
            history: [initialSnapshot],
            historyIndex: 0,
          },
        }));

        setItems((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  width: result.width,
                  height: result.height,
                  status: 'done',
                  progressPct: 100,
                  engineUsed: result.engineUsed,
                }
              : item
          )
        );

        if (result.fallbackNotice) {
          setNoticeMessage(result.fallbackNotice);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to process image';
        setItems((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, status: 'error', errorMessage: msg } : item
          )
        );
        setNoticeMessage(msg);
      }
    },
    [engineMode, neuralQuality]
  );

  const handleSelectPhoto = useCallback(
    (id: string) => {
      setActiveId(id);
      setActiveSection('studio');
      const target = items.find((i) => i.id === id);
      if (target && target.status === 'idle' && !masksById[id]) {
        void processPhotoById(id, target.sourceUrl);
      }
    },
    [items, masksById, processPhotoById]
  );

  const ingestFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const validFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (validFiles.length === 0) return;

      const addedItems: PhotoItem[] = [];
      for (const file of validFiles) {
        const url = URL.createObjectURL(file);
        let width = 1200;
        let height = 900;
        try {
          const img = await loadImageElement(url);
          width = img.naturalWidth || 1200;
          height = img.naturalHeight || 900;
        } catch {
          // Keep fallback dimensions until processed
        }
        addedItems.push({
          id: `upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name || 'Pasted Photo.png',
          width,
          height,
          sourceUrl: url,
          status: 'idle',
          isSample: false,
        });
      }

      setItems((prev) => [...addedItems, ...prev]);
      const first = addedItems[0];
      setActiveId(first.id);
      setActiveSection('studio');
      setViewMode('cutout');

      for (const item of addedItems) {
        await processPhotoById(item.id, item.sourceUrl);
      }
    },
    [processPhotoById]
  );

  // Global Paste (Ctrl+V) support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files: File[] = [];
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      for (const item of Array.from(clipItems)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void ingestFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [ingestFiles]);

  const handleCommitMask = useCallback(
    (nextMask: Uint8ClampedArray) => {
      if (!activeId) return;
      setMasksById((prev) => {
        const current = prev[activeId];
        if (!current) return prev;
        const slicedHistory = current.history.slice(0, current.historyIndex + 1);
        const snapshot = new Uint8ClampedArray(nextMask);
        const nextHistory = [...slicedHistory, snapshot].slice(-MAX_HISTORY);
        return {
          ...prev,
          [activeId]: {
            ...current,
            baseMask: nextMask,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
          },
        };
      });
    },
    [activeId]
  );

  const handleUndo = useCallback(() => {
    if (!activeId) return;
    setMasksById((prev) => {
      const current = prev[activeId];
      if (!current || current.historyIndex <= 0) return prev;
      const nextIndex = current.historyIndex - 1;
      return {
        ...prev,
        [activeId]: {
          ...current,
          baseMask: new Uint8ClampedArray(current.history[nextIndex]),
          historyIndex: nextIndex,
        },
      };
    });
  }, [activeId]);

  const handleRedo = useCallback(() => {
    if (!activeId) return;
    setMasksById((prev) => {
      const current = prev[activeId];
      if (!current || current.historyIndex >= current.history.length - 1) return prev;
      const nextIndex = current.historyIndex + 1;
      return {
        ...prev,
        [activeId]: {
          ...current,
          baseMask: new Uint8ClampedArray(current.history[nextIndex]),
          historyIndex: nextIndex,
        },
      };
    });
  }, [activeId]);

  const handleResetMask = useCallback(() => {
    if (!activeMaskState) return;
    const full = new Uint8ClampedArray(activeMaskState.width * activeMaskState.height);
    full.fill(255);
    handleCommitMask(full);
  }, [activeMaskState, handleCommitMask]);

  // Keyboard shortcuts for Undo, Redo, Brush sizing, and View Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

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
        setBrushSize((s) => Math.min(140, s + 6));
      } else if (e.key === '1') {
        setViewMode('cutout');
      } else if (e.key === '2') {
        setViewMode('split');
      } else if (e.key === '3') {
        setViewMode('original');
      } else if (e.key === '4') {
        setViewMode('mask');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const handleDownloadActive = async () => {
    if (!activeItem || !activeMaskState) return;
    const refined = refineAlphaMask(
      activeMaskState.baseMask,
      activeMaskState.width,
      activeMaskState.height,
      refinement.feather,
      refinement.edgeShift
    );
    const blob = await exportCutoutBlob(
      activeMaskState.originalData,
      refined,
      bgConfig,
      refinement,
      bgImageEl,
      exportConfig
    );
    const ext = exportConfig.format.split('/')[1];
    const baseName = activeItem.name.replace(/\.[^.]+$/, '');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseName}-clearcut.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyToClipboard = async (): Promise<boolean> => {
    if (!activeMaskState) return false;
    try {
      const refined = refineAlphaMask(
        activeMaskState.baseMask,
        activeMaskState.width,
        activeMaskState.height,
        refinement.feather,
        refinement.edgeShift
      );
      const blob = await exportCutoutBlob(
        activeMaskState.originalData,
        refined,
        bgConfig,
        refinement,
        bgImageEl,
        { ...exportConfig, format: 'image/png' }
      );
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      setNoticeMessage('Clipboard image copy is not permitted by this browser context; use Download instead.');
      return false;
    }
  };

  const handleProcessAll = async () => {
    setIsBatchBusy(true);
    try {
      for (const item of items) {
        if (item.status === 'idle') {
          await processPhotoById(item.id, item.sourceUrl);
        }
      }
    } finally {
      setIsBatchBusy(false);
    }
  };

  const handleDownloadAll = async () => {
    setIsBatchBusy(true);
    try {
      const readyItems = items.filter((i) => i.status === 'done' && masksById[i.id]);
      for (const item of readyItems) {
        const maskState = masksById[item.id];
        const refined = refineAlphaMask(
          maskState.baseMask,
          maskState.width,
          maskState.height,
          refinement.feather,
          refinement.edgeShift
        );
        const blob = await exportCutoutBlob(
          maskState.originalData,
          refined,
          bgConfig,
          refinement,
          bgImageEl,
          exportConfig
        );
        const ext = exportConfig.format.split('/')[1];
        const baseName = item.name.replace(/\.[^.]+$/, '');
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${baseName}-clearcut.${ext}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        await new Promise((r) => setTimeout(r, 180));
      }
    } finally {
      setIsBatchBusy(false);
    }
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (activeId === id) {
        setActiveId(next[0]?.id ?? null);
      }
      return next;
    });
    setMasksById((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const handleUpdatePreviewUrl = useCallback(
    (previewUrl: string) => {
      if (!activeId) return;
      setItems((prev) =>
        prev.map((item) =>
          item.id === activeId && item.previewCutoutUrl !== previewUrl
            ? { ...item, previewCutoutUrl: previewUrl }
            : item
        )
      );
    },
    [activeId]
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B0C0E] text-zinc-100">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void ingestFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <TopBar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          if (sec === 'studio' && !activeId && items[0]) {
            handleSelectPhoto(items[0].id);
          }
        }}
        onOpenGuide={() => setGuideOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onTriggerUpload={() => fileInputRef.current?.click()}
      />

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        <LeftToolbar
          toolMode={toolMode}
          onChangeTool={setToolMode}
          brushSize={brushSize}
          onChangeBrushSize={setBrushSize}
          brushSoftness={brushSoftness}
          onChangeBrushSoftness={setBrushSoftness}
          wandTolerance={wandTolerance}
          onChangeWandTolerance={setWandTolerance}
          wandContiguous={wandContiguous}
          onChangeWandContiguous={setWandContiguous}
          wandEraseMode={wandEraseMode}
          onChangeWandEraseMode={setWandEraseMode}
          canUndo={Boolean(activeMaskState && activeMaskState.historyIndex > 0)}
          canRedo={Boolean(
            activeMaskState &&
              activeMaskState.historyIndex < activeMaskState.history.length - 1
          )}
          hasMask={Boolean(activeMaskState)}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onResetMask={handleResetMask}
          onRunAutoRemove={() => {
            if (activeItem) {
              void processPhotoById(activeItem.id, activeItem.sourceUrl);
            }
          }}
          isProcessing={activeItem?.status === 'processing'}
        />

        <CanvasStage
          activeItem={activeItem}
          maskState={activeMaskState}
          activeSection={activeSection}
          toolMode={toolMode}
          viewMode={viewMode}
          onChangeViewMode={setViewMode}
          brushSize={brushSize}
          brushSoftness={brushSoftness}
          wandTolerance={wandTolerance}
          wandContiguous={wandContiguous}
          wandEraseMode={wandEraseMode}
          bgConfig={bgConfig}
          bgImageEl={bgImageEl}
          refinement={refinement}
          onCommitMask={handleCommitMask}
          onSelectSample={handleSelectPhoto}
          onRetryRemoval={() => {
            if (activeItem) {
              void processPhotoById(activeItem.id, activeItem.sourceUrl, engineMode, neuralQuality);
            }
          }}
          onFilesDropped={(files) => void ingestFiles(files)}
          onTriggerUpload={() => fileInputRef.current?.click()}
          noticeMessage={noticeMessage}
          onDismissNotice={() => setNoticeMessage(null)}
          onExportCurrentPreviewUrl={handleUpdatePreviewUrl}
        />

        <RightInspector
          hasActivePhoto={Boolean(activeItem)}
          isProcessing={activeItem?.status === 'processing'}
          engineMode={engineMode}
          onChangeEngineMode={setEngineMode}
          neuralQuality={neuralQuality}
          onChangeNeuralQuality={setNeuralQuality}
          onRunRemoval={() => {
            if (activeItem) {
              void processPhotoById(activeItem.id, activeItem.sourceUrl, engineMode, neuralQuality);
            }
          }}
          refinement={refinement}
          onChangeRefinement={setRefinement}
          bgConfig={bgConfig}
          onChangeBgConfig={setBgConfig}
          exportConfig={exportConfig}
          onChangeExportConfig={setExportConfig}
          onDownload={() => void handleDownloadActive()}
          onCopyToClipboard={handleCopyToClipboard}
        />
      </div>

      <BatchFilmstrip
        items={items}
        activeId={activeId}
        onSelect={handleSelectPhoto}
        onRemoveItem={handleRemoveItem}
        onTriggerUpload={() => fileInputRef.current?.click()}
        onProcessAll={() => void handleProcessAll()}
        onDownloadAll={() => void handleDownloadAll()}
        isBatchBusy={isBatchBusy}
      />

      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
