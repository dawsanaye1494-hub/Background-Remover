export type ToolMode = 'auto' | 'wand' | 'erase' | 'restore' | 'pan';

export type ViewMode = 'cutout' | 'split' | 'original' | 'mask';

export type EngineMode = 'neural' | 'smart-matte';

export type NeuralQuality = 'isnet_quint8' | 'isnet_fp16';

export type BackgroundType = 'transparent' | 'solid' | 'gradient' | 'blur' | 'image';

export interface BackgroundConfig {
  type: BackgroundType;
  color: string;
  gradientId: string;
  blurAmount: number;
  imageUrl: string | null;
}

export interface RefinementConfig {
  feather: number;
  edgeShift: number;
  decontaminate: boolean;
  shadowEnabled: boolean;
  shadowBlur: number;
  shadowOpacity: number;
  shadowOffsetY: number;
}

export type ExportFormat = 'image/png' | 'image/webp' | 'image/jpeg';

export type ExportPreset = 'original' | '2x' | 'square-1080' | 'ecommerce-2000';

export interface ExportConfig {
  format: ExportFormat;
  quality: number;
  preset: ExportPreset;
}

export interface PhotoItem {
  id: string;
  name: string;
  width: number;
  height: number;
  sourceUrl: string;
  previewCutoutUrl?: string;
  status: 'idle' | 'processing' | 'done' | 'error';
  progressText?: string;
  progressPct?: number;
  engineUsed?: EngineMode;
  errorMessage?: string;
  isSample?: boolean;
  category?: string;
}

export interface PhotoMaskState {
  originalData: ImageData;
  baseMask: Uint8ClampedArray;
  width: number;
  height: number;
  history: Uint8ClampedArray[];
  historyIndex: number;
}

export interface StudioGradient {
  id: string;
  label: string;
  stops: [string, string];
  angle: number;
}
