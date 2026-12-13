import { STUDIO_GRADIENTS } from '../data/samples';
import type {
  BackgroundConfig,
  ExportConfig,
  RefinementConfig,
  ViewMode,
} from '../types/studio';

export function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = url;
  });
}

export async function loadImageDataFromUrl(
  url: string,
  maxDimension = 2048
): Promise<{ imageData: ImageData; width: number; height: number }> {
  const img = await loadImageElement(url);
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > maxDimension || height > maxDimension) {
    const scale = maxDimension / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.drawImage(img, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  return { imageData, width, height };
}

export async function extractAlphaMaskFromBlob(
  blob: Blob,
  targetWidth: number,
  targetHeight: number
): Promise<Uint8ClampedArray> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(objectUrl);
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    const { data } = ctx.getImageData(0, 0, targetWidth, targetHeight);
    const mask = new Uint8ClampedArray(targetWidth * targetHeight);
    for (let i = 0; i < mask.length; i++) {
      mask[i] = data[i * 4 + 3];
    }
    return mask;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Perceptual color distance squared (weighted RGB approximation of deltaE).
 */
function perceptualDistSq(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const wr = 2 + rMean / 256;
  const wg = 4;
  const wb = 2 + (255 - rMean) / 256;
  return wr * dr * dr + wg * dg * dg + wb * db * db;
}

/**
 * Local edge-aware background segmentation (Instant Color Matte & offline fallback).
 * Samples border colors, computes Sobel gradient barriers, flood-fills from edges,
 * and generates a soft feathered alpha mask.
 */
export function smartEdgeAwareMatte(imageData: ImageData): Uint8ClampedArray {
  const { width, height, data } = imageData;
  const total = width * height;

  // 1. Sample border pixels to build background palette clusters
  const borderSamples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(width / 48));
  const stepY = Math.max(1, Math.floor(height / 48));

  for (let x = 0; x < width; x += stepX) {
    const topIdx = x * 4;
    const botIdx = ((height - 1) * width + x) * 4;
    borderSamples.push([data[topIdx], data[topIdx + 1], data[topIdx + 2]]);
    borderSamples.push([data[botIdx], data[botIdx + 1], data[botIdx + 2]]);
  }
  for (let y = 0; y < height; y += stepY) {
    const leftIdx = (y * width) * 4;
    const rightIdx = (y * width + (width - 1)) * 4;
    borderSamples.push([data[leftIdx], data[leftIdx + 1], data[leftIdx + 2]]);
    borderSamples.push([data[rightIdx], data[rightIdx + 1], data[rightIdx + 2]]);
  }

  // Greedy palette clustering (max 8 background swatches)
  const clusters: Array<{ r: number; g: number; b: number; count: number }> = [];
  const clusterThresholdSq = 28 * 28 * 8;
  for (const [r, g, b] of borderSamples) {
    let matched = false;
    for (const c of clusters) {
      if (perceptualDistSq(r, g, b, c.r, c.g, c.b) < clusterThresholdSq) {
        c.r = (c.r * c.count + r) / (c.count + 1);
        c.g = (c.g * c.count + g) / (c.count + 1);
        c.b = (c.b * c.count + b) / (c.count + 1);
        c.count += 1;
        matched = true;
        break;
      }
    }
    if (!matched && clusters.length < 10) {
      clusters.push({ r, g, b, count: 1 });
    }
  }

  // 2. Compute luminance and Sobel edge magnitude
  const lum = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }

  const edgeMag = new Float32Array(total);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const gx =
        -lum[idx - width - 1] +
        lum[idx - width + 1] -
        2 * lum[idx - 1] +
        2 * lum[idx + 1] -
        lum[idx + width - 1] +
        lum[idx + width + 1];
      const gy =
        -lum[idx - width - 1] -
        2 * lum[idx - width] -
        lum[idx - width + 1] +
        lum[idx + width - 1] +
        2 * lum[idx + width] +
        lum[idx + width + 1];
      edgeMag[idx] = Math.sqrt(gx * gx + gy * gy) * 0.25;
    }
  }

  // 3. Border-seeded flood fill with color similarity + edge barrier
  const visited = new Uint8Array(total);
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const pushBorder = (idx: number) => {
    if (visited[idx]) return;
    visited[idx] = 1;
    isBg[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < width; x++) {
    pushBorder(x);
    pushBorder((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    pushBorder(y * width);
    pushBorder(y * width + (width - 1));
  }

  const maxClusterDistSq = 44 * 44 * 8;
  const maxStepDistSq = 24 * 24 * 8;

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    const p = idx * 4;
    const cr = data[p];
    const cg = data[p + 1];
    const cb = data[p + 2];

    const neighbors = [
      x > 0 ? idx - 1 : -1,
      x < width - 1 ? idx + 1 : -1,
      y > 0 ? idx - width : -1,
      y < height - 1 ? idx + width : -1,
    ];

    for (let k = 0; k < 4; k++) {
      const nIdx = neighbors[k];
      if (nIdx < 0 || visited[nIdx]) continue;

      const np = nIdx * 4;
      const nr = data[np];
      const ng = data[np + 1];
      const nb = data[np + 2];

      const stepDist = perceptualDistSq(cr, cg, cb, nr, ng, nb);
      const edgePenalty = edgeMag[nIdx];
      if (edgePenalty > 36 && stepDist > 12 * 12 * 8) {
        continue;
      }

      let minClusterDist = Infinity;
      for (let c = 0; c < clusters.length; c++) {
        const d = perceptualDistSq(nr, ng, nb, clusters[c].r, clusters[c].g, clusters[c].b);
        if (d < minClusterDist) minClusterDist = d;
      }

      if (minClusterDist < maxClusterDistSq || (stepDist < maxStepDistSq && edgePenalty < 24)) {
        visited[nIdx] = 1;
        isBg[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  }

  // 4. Build alpha mask and apply mild 1px edge smoothing
  const rawMask = new Uint8ClampedArray(total);
  for (let i = 0; i < total; i++) {
    rawMask[i] = isBg[i] ? 0 : 255;
  }

  return refineAlphaMask(rawMask, width, height, 1.2, 0);
}

/**
 * Separable morphological shift + box blur feathering on alpha mask.
 */
export function refineAlphaMask(
  baseMask: Uint8ClampedArray,
  width: number,
  height: number,
  feather: number,
  edgeShift: number
): Uint8ClampedArray {
  let current = new Uint8ClampedArray(baseMask);
  const shiftRadius = Math.round(Math.abs(edgeShift));

  // Morphological erode (negative) or dilate (positive)
  if (shiftRadius > 0) {
    const erode = edgeShift < 0;
    const horiz = new Uint8ClampedArray(current.length);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        let val = erode ? 255 : 0;
        const x0 = Math.max(0, x - shiftRadius);
        const x1 = Math.min(width - 1, x + shiftRadius);
        for (let nx = x0; nx <= x1; nx++) {
          const v = current[row + nx];
          if (erode) {
            if (v < val) val = v;
          } else {
            if (v > val) val = v;
          }
        }
        horiz[row + x] = val;
      }
    }
    const vert = new Uint8ClampedArray(current.length);
    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - shiftRadius);
      const y1 = Math.min(height - 1, y + shiftRadius);
      for (let x = 0; x < width; x++) {
        let val = erode ? 255 : 0;
        for (let ny = y0; ny <= y1; ny++) {
          const v = horiz[ny * width + x];
          if (erode) {
            if (v < val) val = v;
          } else {
            if (v > val) val = v;
          }
        }
        vert[y * width + x] = val;
      }
    }
    current = vert;
  }

  // Fast 2-pass separable box blur for feathering
  const radius = Math.round(feather);
  if (radius > 0) {
    for (let pass = 0; pass < 2; pass++) {
      const horiz = new Uint8ClampedArray(current.length);
      const windowSize = radius * 2 + 1;

      for (let y = 0; y < height; y++) {
        const row = y * width;
        let sum = 0;
        for (let dx = -radius; dx <= radius; dx++) {
          const sx = Math.min(width - 1, Math.max(0, dx));
          sum += current[row + sx];
        }
        for (let x = 0; x < width; x++) {
          horiz[row + x] = Math.round(sum / windowSize);
          const removeX = Math.max(0, x - radius);
          const addX = Math.min(width - 1, x + radius + 1);
          sum += current[row + addX] - current[row + removeX];
        }
      }

      const vert = new Uint8ClampedArray(current.length);
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          const sy = Math.min(height - 1, Math.max(0, dy));
          sum += horiz[sy * width + x];
        }
        for (let y = 0; y < height; y++) {
          vert[y * width + x] = Math.round(sum / windowSize);
          const removeY = Math.max(0, y - radius);
          const addY = Math.min(height - 1, y + radius + 1);
          sum += horiz[addY * width + x] - horiz[removeY * width + x];
        }
      }
      current = vert;
    }
  }

  return current;
}

/**
 * Brush stroke along segment (x0,y0) -> (x1,y1) on alpha mask.
 */
export function paintBrushMask(
  mask: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  hardness: number,
  erase: boolean
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / Math.max(1, radius * 0.25)));
  const rSq = radius * radius;
  const innerRadius = radius * Math.min(0.98, Math.max(0.1, hardness));

  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 0 : s / steps;
    const cx = x0 + dx * t;
    const cy = y0 + dy * t;

    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(width - 1, Math.ceil(cx + radius));
    const minY = Math.max(0, Math.floor(cy - radius));
    const maxY = Math.min(height - 1, Math.ceil(cy + radius));

    for (let y = minY; y <= maxY; y++) {
      const py = y - cy;
      const row = y * width;
      for (let x = minX; x <= maxX; x++) {
        const px = x - cx;
        const dSq = px * px + py * py;
        if (dSq > rSq) continue;

        const d = Math.sqrt(dSq);
        let strength = 1;
        if (d > innerRadius && radius > innerRadius) {
          const norm = (d - innerRadius) / (radius - innerRadius);
          strength = 1 - norm * norm * (3 - 2 * norm);
        }

        const idx = row + x;
        const current = mask[idx];
        const target = erase ? 0 : 255;
        mask[idx] = Math.round(current + (target - current) * strength);
      }
    }
  }
}

/**
 * Magic Wand flood/global alpha edit with smooth anti-aliased edge falloff.
 */
export function magicWandAlphaEdit(
  imageData: ImageData,
  baseMask: Uint8ClampedArray,
  startX: number,
  startY: number,
  tolerance: number,
  contiguous: boolean,
  erase: boolean
): Uint8ClampedArray {
  const { width, height, data } = imageData;
  const next = new Uint8ClampedArray(baseMask);
  const sx = Math.min(width - 1, Math.max(0, Math.round(startX)));
  const sy = Math.min(height - 1, Math.max(0, Math.round(startY)));
  const seedIdx = (sy * width + sx) * 4;
  const sr = data[seedIdx];
  const sg = data[seedIdx + 1];
  const sb = data[seedIdx + 2];

  // Scale tolerance (1..100) to perceptual squared threshold
  const maxDist = tolerance * 2.8;
  const hardDist = maxDist * 0.72;
  const maxDistSq = maxDist * maxDist * 8;
  const hardDistSq = hardDist * hardDist * 8;

  if (!contiguous) {
    for (let i = 0; i < width * height; i++) {
      const p = i * 4;
      const dSq = perceptualDistSq(sr, sg, sb, data[p], data[p + 1], data[p + 2]);
      if (dSq <= maxDistSq) {
        let weight = 1;
        if (dSq > hardDistSq) {
          weight = 1 - (Math.sqrt(dSq) - Math.sqrt(hardDistSq)) / Math.max(1, Math.sqrt(maxDistSq) - Math.sqrt(hardDistSq));
        }
        const target = erase ? 0 : 255;
        next[i] = Math.round(next[i] + (target - next[i]) * Math.max(0, Math.min(1, weight)));
      }
    }
    return next;
  }

  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const startFlat = sy * width + sx;
  visited[startFlat] = 1;
  queue[tail++] = startFlat;

  while (head < tail) {
    const idx = queue[head++];
    const p = idx * 4;
    const dSq = perceptualDistSq(sr, sg, sb, data[p], data[p + 1], data[p + 2]);
    let weight = 1;
    if (dSq > hardDistSq) {
      weight =
        1 -
        (Math.sqrt(dSq) - Math.sqrt(hardDistSq)) /
          Math.max(1, Math.sqrt(maxDistSq) - Math.sqrt(hardDistSq));
    }
    const target = erase ? 0 : 255;
    next[idx] = Math.round(next[idx] + (target - next[idx]) * Math.max(0, Math.min(1, weight)));

    const x = idx % width;
    const y = (idx - x) / width;
    const neighbors = [
      x > 0 ? idx - 1 : -1,
      x < width - 1 ? idx + 1 : -1,
      y > 0 ? idx - width : -1,
      y < height - 1 ? idx + width : -1,
    ];

    for (let k = 0; k < 4; k++) {
      const nIdx = neighbors[k];
      if (nIdx < 0 || visited[nIdx]) continue;
      const np = nIdx * 4;
      const ndSq = perceptualDistSq(sr, sg, sb, data[np], data[np + 1], data[np + 2]);
      if (ndSq <= maxDistSq) {
        visited[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  }

  return next;
}

/**
 * Creates a masked foreground ImageData with optional edge color decontamination.
 */
export function buildForegroundImageData(
  originalData: ImageData,
  refinedMask: Uint8ClampedArray,
  decontaminate: boolean
): ImageData {
  const { width, height, data } = originalData;
  const out = new ImageData(new Uint8ClampedArray(data), width, height);
  const outData = out.data;

  for (let i = 0; i < width * height; i++) {
    outData[i * 4 + 3] = refinedMask[i];
  }

  if (decontaminate) {
    for (let y = 2; y < height - 2; y++) {
      const row = y * width;
      for (let x = 2; x < width - 2; x++) {
        const idx = row + x;
        const alpha = refinedMask[idx];
        if (alpha > 8 && alpha < 238) {
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let count = 0;
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const nIdx = (y + dy) * width + (x + dx);
              if (refinedMask[nIdx] >= 242) {
                const np = nIdx * 4;
                sumR += data[np];
                sumG += data[np + 1];
                sumB += data[np + 2];
                count++;
              }
            }
          }
          if (count > 0) {
            const p = idx * 4;
            const blend = 1 - alpha / 238;
            const avgR = sumR / count;
            const avgG = sumG / count;
            const avgB = sumB / count;
            outData[p] = Math.round(outData[p] * (1 - blend * 0.72) + avgR * (blend * 0.72));
            outData[p + 1] = Math.round(outData[p + 1] * (1 - blend * 0.72) + avgG * (blend * 0.72));
            outData[p + 2] = Math.round(outData[p + 2] * (1 - blend * 0.72) + avgB * (blend * 0.72));
          }
        }
      }
    }
  }

  return out;
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bgConfig: BackgroundConfig,
  originalData: ImageData,
  bgImageEl: HTMLImageElement | null
): void {
  if (bgConfig.type === 'transparent') {
    return;
  }

  if (bgConfig.type === 'solid') {
    ctx.fillStyle = bgConfig.color;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (bgConfig.type === 'gradient') {
    const preset =
      STUDIO_GRADIENTS.find((g) => g.id === bgConfig.gradientId) ?? STUDIO_GRADIENTS[0];
    const rad = (preset.angle * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const len = Math.max(width, height) * 0.75;
    const grad = ctx.createLinearGradient(
      cx - Math.cos(rad) * len,
      cy - Math.sin(rad) * len,
      cx + Math.cos(rad) * len,
      cy + Math.sin(rad) * len
    );
    grad.addColorStop(0, preset.stops[0]);
    grad.addColorStop(1, preset.stops[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (bgConfig.type === 'blur') {
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = originalData.width;
    srcCanvas.height = originalData.height;
    const sCtx = srcCanvas.getContext('2d');
    if (sCtx) {
      sCtx.putImageData(originalData, 0, 0);
      ctx.save();
      ctx.filter = `blur(${bgConfig.blurAmount}px)`;
      // Slight scale up to avoid transparent edges on blur
      const pad = bgConfig.blurAmount * 1.5;
      ctx.drawImage(srcCanvas, -pad, -pad, width + pad * 2, height + pad * 2);
      ctx.restore();
    }
    return;
  }

  if (bgConfig.type === 'image' && bgImageEl) {
    const imgRatio = bgImageEl.naturalWidth / Math.max(1, bgImageEl.naturalHeight);
    const canvasRatio = width / Math.max(1, height);
    let dw = width;
    let dh = height;
    let dx = 0;
    let dy = 0;
    if (imgRatio > canvasRatio) {
      dh = height;
      dw = height * imgRatio;
      dx = (width - dw) / 2;
    } else {
      dw = width;
      dh = width / imgRatio;
      dy = (height - dh) / 2;
    }
    ctx.drawImage(bgImageEl, dx, dy, dw, dh);
  }
}

export function composeFinalCanvas(
  canvas: HTMLCanvasElement,
  originalData: ImageData,
  refinedMask: Uint8ClampedArray,
  bgConfig: BackgroundConfig,
  refinement: RefinementConfig,
  bgImageEl: HTMLImageElement | null,
  viewMode: ViewMode
): void {
  const { width, height } = originalData;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);

  if (viewMode === 'original') {
    ctx.putImageData(originalData, 0, 0);
    return;
  }

  if (viewMode === 'mask') {
    const maskImg = new ImageData(width, height);
    for (let i = 0; i < width * height; i++) {
      const a = refinedMask[i];
      const p = i * 4;
      maskImg.data[p] = a;
      maskImg.data[p + 1] = a;
      maskImg.data[p + 2] = a;
      maskImg.data[p + 3] = 255;
    }
    ctx.putImageData(maskImg, 0, 0);
    return;
  }

  drawBackground(ctx, width, height, bgConfig, originalData, bgImageEl);

  const fgData = buildForegroundImageData(originalData, refinedMask, refinement.decontaminate);
  const fgCanvas = document.createElement('canvas');
  fgCanvas.width = width;
  fgCanvas.height = height;
  const fgCtx = fgCanvas.getContext('2d');
  if (!fgCtx) return;
  fgCtx.putImageData(fgData, 0, 0);

  if (refinement.shadowEnabled) {
    ctx.save();
    ctx.shadowColor = `rgba(0, 0, 0, ${refinement.shadowOpacity})`;
    ctx.shadowBlur = refinement.shadowBlur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = refinement.shadowOffsetY;
    ctx.drawImage(fgCanvas, 0, 0);
    ctx.restore();
  }

  ctx.drawImage(fgCanvas, 0, 0);
}

/**
 * Finds bounding box of non-transparent subject pixels for smart e-commerce centering.
 */
function getMaskBounds(mask: Uint8ClampedArray, width: number, height: number) {
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (mask[row + x] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }

  if (!found) {
    return { x: 0, y: 0, w: width, h: height };
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

export async function exportCutoutBlob(
  originalData: ImageData,
  refinedMask: Uint8ClampedArray,
  bgConfig: BackgroundConfig,
  refinement: RefinementConfig,
  bgImageEl: HTMLImageElement | null,
  exportConfig: ExportConfig
): Promise<Blob> {
  const sourceCanvas = document.createElement('canvas');
  // For JPEG export, never allow transparent pixels (composite onto white if transparent)
  const effectiveBg: BackgroundConfig =
    exportConfig.format === 'image/jpeg' && bgConfig.type === 'transparent'
      ? { ...bgConfig, type: 'solid', color: '#FFFFFF' }
      : bgConfig;

  composeFinalCanvas(
    sourceCanvas,
    originalData,
    refinedMask,
    effectiveBg,
    refinement,
    bgImageEl,
    'cutout'
  );

  let outWidth = originalData.width;
  let outHeight = originalData.height;
  let isSquarePreset = false;

  if (exportConfig.preset === '2x') {
    outWidth = originalData.width * 2;
    outHeight = originalData.height * 2;
  } else if (exportConfig.preset === 'square-1080') {
    outWidth = 1080;
    outHeight = 1080;
    isSquarePreset = true;
  } else if (exportConfig.preset === 'ecommerce-2000') {
    outWidth = 2000;
    outHeight = 2000;
    isSquarePreset = true;
  }

  let finalCanvas = sourceCanvas;

  if (exportConfig.preset !== 'original') {
    finalCanvas = document.createElement('canvas');
    finalCanvas.width = outWidth;
    finalCanvas.height = outHeight;
    const outCtx = finalCanvas.getContext('2d');
    if (outCtx) {
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';

      if (isSquarePreset) {
        drawBackground(outCtx, outWidth, outHeight, effectiveBg, originalData, bgImageEl);
        // Draw centered subject fitted to 84% of square canvas
        const fgData = buildForegroundImageData(
          originalData,
          refinedMask,
          refinement.decontaminate
        );
        const fgCanvas = document.createElement('canvas');
        fgCanvas.width = originalData.width;
        fgCanvas.height = originalData.height;
        const fgCtx = fgCanvas.getContext('2d');
        fgCtx?.putImageData(fgData, 0, 0);

        const bounds = getMaskBounds(refinedMask, originalData.width, originalData.height);
        const margin = outWidth * 0.08;
        const avail = outWidth - margin * 2;
        const scale = Math.min(avail / Math.max(1, bounds.w), avail / Math.max(1, bounds.h));
        const dw = bounds.w * scale;
        const dh = bounds.h * scale;
        const dx = (outWidth - dw) / 2;
        const dy = (outHeight - dh) / 2;

        if (refinement.shadowEnabled) {
          outCtx.save();
          outCtx.shadowColor = `rgba(0, 0, 0, ${refinement.shadowOpacity})`;
          outCtx.shadowBlur = refinement.shadowBlur * scale;
          outCtx.shadowOffsetX = 0;
          outCtx.shadowOffsetY = refinement.shadowOffsetY * scale;
          outCtx.drawImage(fgCanvas, bounds.x, bounds.y, bounds.w, bounds.h, dx, dy, dw, dh);
          outCtx.restore();
        }
        outCtx.drawImage(fgCanvas, bounds.x, bounds.y, bounds.w, bounds.h, dx, dy, dw, dh);
      } else {
        outCtx.drawImage(sourceCanvas, 0, 0, outWidth, outHeight);
      }
    }
  }

  return new Promise((resolve, reject) => {
    finalCanvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to encode exported image'));
        }
      },
      exportConfig.format,
      exportConfig.quality
    );
  });
}
