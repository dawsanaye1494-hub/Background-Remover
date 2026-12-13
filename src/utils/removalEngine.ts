import { removeBackground, type Config } from '@imgly/background-removal';
import type { EngineMode, NeuralQuality } from '../types/studio';
import {
  extractAlphaMaskFromBlob,
  loadImageDataFromUrl,
  smartEdgeAwareMatte,
} from './imageProcessing';

export interface RemovalResult {
  originalData: ImageData;
  baseMask: Uint8ClampedArray;
  width: number;
  height: number;
  engineUsed: EngineMode;
  fallbackNotice?: string;
}

export interface RemovalProgressCallback {
  (stage: string, pct: number): void;
}

function formatProgressLabel(key: string): string {
  if (key.includes('fetch') || key.includes('download')) {
    return 'Loading segmentation model...';
  }
  if (key.includes('compute') || key.includes('inference')) {
    return 'Isolating foreground subject...';
  }
  return 'Processing image...';
}

export async function runBackgroundRemoval(
  sourceUrl: string,
  preferredEngine: EngineMode,
  neuralQuality: NeuralQuality,
  onProgress?: RemovalProgressCallback
): Promise<RemovalResult> {
  onProgress?.('Decoding high-resolution image...', 8);
  const { imageData, width, height } = await loadImageDataFromUrl(sourceUrl, 2048);

  if (preferredEngine === 'smart-matte') {
    onProgress?.('Running instant color & edge matting...', 65);
    const baseMask = smartEdgeAwareMatte(imageData);
    onProgress?.('Complete', 100);
    return {
      originalData: imageData,
      baseMask,
      width,
      height,
      engineUsed: 'smart-matte',
    };
  }

  try {
    onProgress?.('Preparing AI segmentation...', 15);
    const imgResponse = await fetch(sourceUrl);
    if (!imgResponse.ok) {
      throw new Error('Could not read source image bytes');
    }
    const inputBlob = await imgResponse.blob();

    let inactivityTimer: number | undefined;
    const resultBlob = await new Promise<Blob>((resolve, reject) => {
      const resetTimer = () => {
        if (inactivityTimer !== undefined) {
          window.clearTimeout(inactivityTimer);
        }
        inactivityTimer = window.setTimeout(() => {
          reject(new Error('Segmentation model stalled while loading'));
        }, 35000);
      };

      resetTimer();

      const config: Config = {
        model: neuralQuality,
        output: {
          format: 'image/png',
          quality: 1,
        },
        progress: (key, current, total) => {
          resetTimer();
          if (total > 0) {
            const ratio = Math.min(1, Math.max(0, current / total));
            const mapped = Math.round(18 + ratio * 72);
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

    onProgress?.('Extracting precision alpha matte...', 94);
    const baseMask = await extractAlphaMaskFromBlob(resultBlob, width, height);
    onProgress?.('Complete', 100);

    return {
      originalData: imageData,
      baseMask,
      width,
      height,
      engineUsed: 'neural',
    };
  } catch (err) {
    console.warn('Neural segmentation unavailable, switching to Smart Matte:', err);
    onProgress?.('Applying instant edge-aware matte...', 75);
    const baseMask = smartEdgeAwareMatte(imageData);
    onProgress?.('Complete', 100);
    return {
      originalData: imageData,
      baseMask,
      width,
      height,
      engineUsed: 'smart-matte',
      fallbackNotice:
        'AI model download was interrupted or unavailable; applied instant edge-aware matting instead. Refine details with Magic Wand or Brushes.',
    };
  }
}
