import { Check, Copy, Download, ImagePlus, Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import { SOLID_SWATCHES, STUDIO_GRADIENTS } from '../data/samples';
import type {
  BackgroundConfig,
  BackgroundType,
  EngineMode,
  ExportConfig,
  ExportFormat,
  ExportPreset,
  NeuralQuality,
  RefinementConfig,
} from '../types/studio';

interface RightInspectorProps {
  hasActivePhoto: boolean;
  isProcessing: boolean;
  engineMode: EngineMode;
  onChangeEngineMode: (mode: EngineMode) => void;
  neuralQuality: NeuralQuality;
  onChangeNeuralQuality: (q: NeuralQuality) => void;
  onRunRemoval: () => void;
  refinement: RefinementConfig;
  onChangeRefinement: (next: RefinementConfig) => void;
  bgConfig: BackgroundConfig;
  onChangeBgConfig: (next: BackgroundConfig) => void;
  exportConfig: ExportConfig;
  onChangeExportConfig: (next: ExportConfig) => void;
  onDownload: () => void;
  onCopyToClipboard: () => Promise<boolean>;
}

const BG_TABS: Array<{ id: BackgroundType; label: string }> = [
  { id: 'transparent', label: 'None' },
  { id: 'solid', label: 'Solid' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'blur', label: 'Blur' },
  { id: 'image', label: 'Photo' },
];

export function RightInspector({
  hasActivePhoto,
  isProcessing,
  engineMode,
  onChangeEngineMode,
  neuralQuality,
  onChangeNeuralQuality,
  onRunRemoval,
  refinement,
  onChangeRefinement,
  bgConfig,
  onChangeBgConfig,
  exportConfig,
  onChangeExportConfig,
  onDownload,
  onCopyToClipboard,
}: RightInspectorProps) {
  const bgFileRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await onCopyToClipboard();
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <aside className="w-full lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-zinc-800/90 bg-[#111318] overflow-y-auto p-5 space-y-6">
      {/* 1. Extraction Engine */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-medium text-zinc-400">Extraction Mode</h2>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-900 rounded-lg border border-zinc-800">
          <button
            type="button"
            onClick={() => onChangeEngineMode('neural')}
            className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              engineMode === 'neural' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            AI Neural
          </button>
          <button
            type="button"
            onClick={() => onChangeEngineMode('smart-matte')}
            className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              engineMode === 'smart-matte'
                ? 'bg-zinc-800 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Color Matte
          </button>
        </div>

        {engineMode === 'neural' && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-zinc-400">Model Weight</span>
            <select
              value={neuralQuality}
              onChange={(e) => onChangeNeuralQuality(e.target.value as NeuralQuality)}
              className="bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="isnet_quint8">Balanced (Fast)</option>
              <option value="isnet_fp16">Precision (High Res)</option>
            </select>
          </div>
        )}

        <button
          type="button"
          disabled={!hasActivePhoto || isProcessing}
          onClick={onRunRemoval}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4" />
          {isProcessing ? 'Removing Background...' : 'Remove Background'}
        </button>
      </section>

      {/* 2. Edge Refinement */}
      <section className="pt-5 border-t border-zinc-800/80 space-y-4">
        <h2 className="text-xs font-medium text-zinc-400">Edge Refinement</h2>

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-zinc-300">Edge Feather</span>
            <span className="font-mono-tabular text-zinc-400">{refinement.feather} px</span>
          </div>
          <input
            type="range"
            min={0}
            max={10}
            step={1}
            disabled={!hasActivePhoto}
            value={refinement.feather}
            onChange={(e) =>
              onChangeRefinement({ ...refinement, feather: Number(e.target.value) })
            }
            className="studio-slider w-full"
            aria-label="Edge feather"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-zinc-300">Edge Contract / Expand</span>
            <span className="font-mono-tabular text-zinc-400">
              {refinement.edgeShift > 0 ? `+${refinement.edgeShift}` : refinement.edgeShift} px
            </span>
          </div>
          <input
            type="range"
            min={-5}
            max={5}
            step={1}
            disabled={!hasActivePhoto}
            value={refinement.edgeShift}
            onChange={(e) =>
              onChangeRefinement({ ...refinement, edgeShift: Number(e.target.value) })
            }
            className="studio-slider w-full"
            aria-label="Edge shift"
          />
        </div>

        <label className="flex items-center justify-between gap-2 text-xs text-zinc-300 cursor-pointer">
          <span>Color Decontamination</span>
          <input
            type="checkbox"
            disabled={!hasActivePhoto}
            checked={refinement.decontaminate}
            onChange={(e) =>
              onChangeRefinement({ ...refinement, decontaminate: e.target.checked })
            }
            className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
          />
        </label>
      </section>

      {/* 3. Studio Backdrop */}
      <section className="pt-5 border-t border-zinc-800/80 space-y-4">
        <h2 className="text-xs font-medium text-zinc-400">Studio Backdrop</h2>

        <div className="grid grid-cols-5 gap-1 p-1 bg-zinc-900 rounded-lg border border-zinc-800">
          {BG_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeBgConfig({ ...bgConfig, type: tab.id })}
              className={`py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                bgConfig.type === tab.id
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {bgConfig.type === 'transparent' && (
          <p className="text-xs text-zinc-500">
            Transparent alpha channel ready for PNG or WebP export.
          </p>
        )}

        {bgConfig.type === 'solid' && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-2">
              {SOLID_SWATCHES.map((swatch) => {
                const selected = bgConfig.color.toUpperCase() === swatch.value.toUpperCase();
                return (
                  <button
                    key={swatch.value}
                    type="button"
                    title={swatch.label}
                    onClick={() => onChangeBgConfig({ ...bgConfig, color: swatch.value })}
                    className={`h-8 rounded-md border transition-transform cursor-pointer ${
                      selected
                        ? 'border-blue-500 ring-2 ring-blue-500/35 scale-[1.03]'
                        : 'border-zinc-700 hover:border-zinc-500'
                    }`}
                    style={{ backgroundColor: swatch.value }}
                  />
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <label htmlFor="custom-bg-color" className="text-xs text-zinc-300">
                Custom Hex Color
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono-tabular text-xs text-zinc-400 uppercase">
                  {bgConfig.color}
                </span>
                <input
                  id="custom-bg-color"
                  type="color"
                  value={bgConfig.color}
                  onChange={(e) => onChangeBgConfig({ ...bgConfig, color: e.target.value })}
                  className="w-7 h-7 rounded bg-transparent border border-zinc-700 cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        {bgConfig.type === 'gradient' && (
          <div className="grid grid-cols-3 gap-2">
            {STUDIO_GRADIENTS.map((grad) => {
              const selected = bgConfig.gradientId === grad.id;
              return (
                <button
                  key={grad.id}
                  type="button"
                  title={grad.label}
                  onClick={() => onChangeBgConfig({ ...bgConfig, gradientId: grad.id })}
                  className={`h-10 rounded-md border transition-transform cursor-pointer ${
                    selected
                      ? 'border-blue-500 ring-2 ring-blue-500/35 scale-[1.03]'
                      : 'border-zinc-700 hover:border-zinc-500'
                  }`}
                  style={{
                    background: `linear-gradient(${grad.angle}deg, ${grad.stops[0]}, ${grad.stops[1]})`,
                  }}
                />
              );
            })}
          </div>
        )}

        {bgConfig.type === 'blur' && (
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-zinc-300">Bokeh Blur Strength</span>
              <span className="font-mono-tabular text-zinc-400">{bgConfig.blurAmount} px</span>
            </div>
            <input
              type="range"
              min={4}
              max={36}
              value={bgConfig.blurAmount}
              onChange={(e) =>
                onChangeBgConfig({ ...bgConfig, blurAmount: Number(e.target.value) })
              }
              className="studio-slider w-full"
              aria-label="Backdrop blur amount"
            />
          </div>
        )}

        {bgConfig.type === 'image' && (
          <div className="space-y-2.5">
            <input
              ref={bgFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const url = URL.createObjectURL(file);
                onChangeBgConfig({ ...bgConfig, imageUrl: url });
              }}
            />
            <button
              type="button"
              onClick={() => bgFileRef.current?.click()}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-dashed border-zinc-700 hover:border-blue-500 text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <ImagePlus className="w-4 h-4" />
              {bgConfig.imageUrl ? 'Replace Backdrop Image' : 'Upload Backdrop Photo'}
            </button>
          </div>
        )}
      </section>

      {/* 4. Subject Drop Shadow */}
      <section className="pt-5 border-t border-zinc-800/80 space-y-3">
        <label className="flex items-center justify-between gap-2 text-xs font-medium text-zinc-300 cursor-pointer">
          <span>Studio Drop Shadow</span>
          <input
            type="checkbox"
            disabled={!hasActivePhoto}
            checked={refinement.shadowEnabled}
            onChange={(e) =>
              onChangeRefinement({ ...refinement, shadowEnabled: e.target.checked })
            }
            className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
          />
        </label>

        {refinement.shadowEnabled && (
          <div className="space-y-3 pt-1">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-zinc-400">Blur Radius</span>
                <span className="font-mono-tabular text-zinc-400">{refinement.shadowBlur} px</span>
              </div>
              <input
                type="range"
                min={4}
                max={60}
                value={refinement.shadowBlur}
                onChange={(e) =>
                  onChangeRefinement({ ...refinement, shadowBlur: Number(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-zinc-400">Vertical Offset</span>
                <span className="font-mono-tabular text-zinc-400">
                  {refinement.shadowOffsetY} px
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={48}
                value={refinement.shadowOffsetY}
                onChange={(e) =>
                  onChangeRefinement({ ...refinement, shadowOffsetY: Number(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-zinc-400">Opacity</span>
                <span className="font-mono-tabular text-zinc-400">
                  {Math.round(refinement.shadowOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={80}
                value={Math.round(refinement.shadowOpacity * 100)}
                onChange={(e) =>
                  onChangeRefinement({
                    ...refinement,
                    shadowOpacity: Number(e.target.value) / 100,
                  })
                }
                className="studio-slider w-full"
              />
            </div>
          </div>
        )}
      </section>

      {/* 5. Export */}
      <section className="pt-5 border-t border-zinc-800/80 space-y-3">
        <h2 className="text-xs font-medium text-zinc-400">Export Cutout</h2>

        <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-900 rounded-lg border border-zinc-800">
          {(
            [
              { id: 'image/png', label: 'PNG' },
              { id: 'image/webp', label: 'WebP' },
              { id: 'image/jpeg', label: 'JPEG' },
            ] as Array<{ id: ExportFormat; label: string }>
          ).map((fmt) => (
            <button
              key={fmt.id}
              type="button"
              onClick={() => onChangeExportConfig({ ...exportConfig, format: fmt.id })}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                exportConfig.format === fmt.id
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {fmt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-zinc-400">Dimensions</span>
          <select
            value={exportConfig.preset}
            onChange={(e) =>
              onChangeExportConfig({ ...exportConfig, preset: e.target.value as ExportPreset })
            }
            className="bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="original">Original Size</option>
            <option value="2x">2x Resolution</option>
            <option value="square-1080">1080 × 1080 Centered</option>
            <option value="ecommerce-2000">2000 × 2000 Studio</option>
          </select>
        </div>

        <div className="grid grid-cols-1 gap-2 pt-1">
          <button
            type="button"
            disabled={!hasActivePhoto || isProcessing}
            onClick={onDownload}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-medium bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Download {exportConfig.format.split('/')[1].toUpperCase()}
          </button>

          <button
            type="button"
            disabled={!hasActivePhoto || isProcessing}
            onClick={handleCopy}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Copied PNG to Clipboard
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy PNG to Clipboard
              </>
            )}
          </button>
        </div>
      </section>
    </aside>
  );
}
