import { removeBackground, type Config } from '@imgly/background-removal';
import type { EngineMode, NeuralQuality } from '../types/studio';
import {
  extractAlphaMaskFromBlob,
  loadImageDataFromUrl,
} from './imageProcessing';

export interface RemovalResult {
  originalData: ImageData;
  baseMask: Uint8ClampedArray;
  width: number;
  height: number;
  engineUsed: EngineMode;
}

export interface RemovalProgressCallback {
  (stage: string, pct: number): void;
}

const CDN_PUBLIC_PATH =
  'https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/';

function formatProgressLabel(key: string): string {
  if (key.includes('fetch') || key.includes('download')) {
    return 'Downloading AI segmentation model (cached after first use)...';
  }
  if (key.includes('compute') || key.includes('inference')) {
    return 'Isolating subject...';
  }
  return 'Processing photo...';
}

async function resolvePublicPaths(): Promise<string[]> {
  const candidates: string[] = [];
  if (typeof window !== 'undefined' && window.location?.origin) {
    const proxyBase = `${window.location.origin}/api/imgly/`;
    try {
      const probe = await fetch(`${proxyBase}resources.json`, { method: 'GET' });
      const contentType = probe.headers.get('content-type') || '';
      if (probe.ok && contentType.includes('application/json')) {
        candidates.push(proxyBase);
      }
    } catch {
      // Proxy route not active (e.g. Vite dev server); use CDN directly
    }
  }
  candidates.push(CDN_PUBLIC_PATH);
  return candidates;
}

async function runWithPublicPath(
  inputBlob: Blob,
  neuralQuality: NeuralQuality,
  publicPath: string,
  onProgress?: RemovalProgressCallback
): Promise<Blob> {
  let inactivityTimer: number | undefined;

  return new Promise<Blob>((resolve, reject) => {
    const resetTimer = () => {
      if (inactivityTimer !== undefined) {
        window.clearTimeout(inactivityTimer);
      }
      inactivityTimer = window.setTimeout(() => {
        reject(new Error('AI model download stalled. Check your internet connection and retry.'));
      }, 90000);
    };

    resetTimer();

    const config: Config = {
      publicPath,
      model: neuralQuality,
      device: 'cpu',
      proxyToWorker: false,
      output: {
        format: 'image/png',
        quality: 1,
      },
      progress: (key, current, total) => {
        resetTimer();
        if (total > 0) {
          const ratio = Math.min(1, Math.max(0, current / total));
          const mapped = Math.round(15 + ratio * 78);
          onProgress?.(formatProgressLabel(key), mapped);
        }
      },
    };

    removeBackground(inputBlob, config)
      .then((blob) => {
        if (inactivityTimer !== undefined) window.clearTimeout(inactivityTimer);
        resolve(blob);
      })
      .catch((err) => {
        if (inactivityTimer !== undefined) window.clearTimeout(inactivityTimer);
        reject(err);
      });
  });
}

export async function runBackgroundRemoval(
  sourceUrl: string,
  _preferredEngine: EngineMode,
  neuralQuality: NeuralQuality,
  onProgress?: RemovalProgressCallback
): Promise<RemovalResult> {
  onProgress?.('Reading photo...', 6);
  const { imageData, width, height } = await loadImageDataFromUrl(sourceUrl, 2048);

  onProgress?.('Preparing AI cutout engine...', 12);
  const imgResponse = await fetch(sourceUrl);
  if (!imgResponse.ok) {
    throw new Error('Could not read the selected image.');
  }
  const inputBlob = await imgResponse.blob();

  const publicPaths = await resolvePublicPaths();
  let lastError: unknown = null;
  let resultBlob: Blob | null = null;

  for (const publicPath of publicPaths) {
    try {
      resultBlob = await runWithPublicPath(inputBlob, neuralQuality, publicPath, onProgress);
      break;
    } catch (err) {
      lastError = err;
    }
  }

  if (!resultBlob) {
    const reason =
      lastError instanceof Error ? lastError.message : 'Unable to load AI segmentation model.';
    throw new Error(reason);
  }

  onProgress?.('Finalizing transparent cutout...', 95);
  const baseMask = await extractAlphaMaskFromBlob(resultBlob, width, height);
  onProgress?.('Complete', 100);

  return {
    originalData: imageData,
    baseMask,
    width,
    height,
    engineUsed: 'neural',
  };
}
