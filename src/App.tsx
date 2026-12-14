import { Download, RotateCcw, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { TopBar } from './components/TopBar';
import { SAMPLE_PHOTOS } from './data/samples';
import {
  exportCutoutBlob,
  loadImageElement,
  refineAlphaMask,
} from './utils/imageProcessing';
import { runBackgroundRemoval } from './utils/removalEngine';

interface ProcessedResult {
  name: string;
  width: number;
  height: number;
  originalUrl: string;
  cutoutUrl: string;
  downloadBlob: Blob;
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [progressText, setProgressText] = useState('Removing background...');
  const [progressPct, setProgressPct] = useState(0);
  const [previewSourceUrl, setPreviewSourceUrl] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessedResult | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Revoke previous object URLs cleanly
  const clearUrls = useCallback((res: ProcessedResult | null, previewUrl: string | null) => {
    if (res) {
      if (res.originalUrl.startsWith('blob:')) URL.revokeObjectURL(res.originalUrl);
      if (res.cutoutUrl.startsWith('blob:')) URL.revokeObjectURL(res.cutoutUrl);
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
    setErrorMessage(null);
    setIsProcessing(false);
    setProgressPct(0);
  }, [clearUrls, previewSourceUrl]);

  const processImage = useCallback(
    async (sourceUrl: string, fileName: string) => {
      setErrorMessage(null);
      setShowOriginal(false);
      setIsProcessing(true);
      setProgressText('Preparing photo...');
      setProgressPct(8);
      setPreviewSourceUrl(sourceUrl);

      setResult((prev) => {
        if (prev) {
          if (prev.originalUrl.startsWith('blob:') && prev.originalUrl !== sourceUrl) {
            URL.revokeObjectURL(prev.originalUrl);
          }
          if (prev.cutoutUrl.startsWith('blob:')) {
            URL.revokeObjectURL(prev.cutoutUrl);
          }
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

        const refinedMask = refineAlphaMask(
          removal.baseMask,
          removal.width,
          removal.height,
          1,
          0
        );

        const defaultRefinement = {
          feather: 1,
          edgeShift: 0,
          decontaminate: true,
          shadowEnabled: false,
          shadowBlur: 0,
          shadowOpacity: 0,
          shadowOffsetY: 0,
        };

        const defaultBg = {
          type: 'transparent' as const,
          color: '#FFFFFF',
          gradientId: 'cobalt-studio',
          blurAmount: 0,
          imageUrl: null,
        };

        const pngBlob = await exportCutoutBlob(
          removal.originalData,
          refinedMask,
          defaultBg,
          defaultRefinement,
          null,
          { format: 'image/png', quality: 1, preset: 'original' }
        );

        const cutoutUrl = URL.createObjectURL(pngBlob);

        setResult({
          name: fileName,
          width: removal.width,
          height: removal.height,
          originalUrl: sourceUrl,
          cutoutUrl,
          downloadBlob: pngBlob,
        });
      } catch (err) {
        setPreviewSourceUrl(null);
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to remove background from this photo.'
        );
      } finally {
        setIsProcessing(false);
      }
    },
    []
  );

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

  const handleDownload = () => {
    if (!result) return;
    const baseName = result.name.replace(/\.[^.]+$/, '');
    const url = URL.createObjectURL(result.downloadBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseName}-no-bg.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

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
          <div className="w-full max-w-3xl mx-auto flex flex-col items-center gap-6">
            <div className="w-full flex items-center justify-between gap-4">
              <div className="text-xs text-zinc-400 truncate">
                <span className="text-zinc-200 font-medium">{result.name}</span>
                <span aria-hidden="true" className="mx-2">
                  ·
                </span>
                <span className="font-mono-tabular">
                  {result.width} × {result.height} px
                </span>
              </div>

              <div className="flex items-center gap-1 p-1 bg-zinc-900 rounded-lg border border-zinc-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowOriginal(false)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    !showOriginal ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Removed
                </button>
                <button
                  type="button"
                  onClick={() => setShowOriginal(true)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    showOriginal ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Original
                </button>
              </div>
            </div>

            <div
              className={`rounded-xl overflow-hidden border border-zinc-800 shadow-2xl flex items-center justify-center ${
                showOriginal ? 'bg-zinc-950' : 'checkerboard-canvas'
              }`}
            >
              <img
                src={showOriginal ? result.originalUrl : result.cutoutUrl}
                alt={showOriginal ? 'Original photo' : 'Background removed preview'}
                referrerPolicy="no-referrer"
                className="block max-w-full max-h-[min(52vh,540px)] w-auto h-auto object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleDownload}
                className="flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Download PNG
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
    </div>
  );
}
