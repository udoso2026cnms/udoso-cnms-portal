import { toJpeg, toPng } from 'html-to-image';

/**
 * Client-side image, ink-extraction & attachment compression helpers
 * so signatures, stamps, logos & attachments look crisp and stay well within Firestore limits.
 */

export type InkStyle = 'original' | 'royal_blue' | 'classic_black';

export interface InkProcessOptions {
  maxDim?: number;
  maxBytes?: number;
  /** 0 - 100: higher removes darker paper shadows (default 54) */
  sensitivity?: number;
  inkStyle?: InkStyle;
  isStamp?: boolean;
}

export async function compressImageToDataUrl(
  file: File,
  options: {
    maxDim?: number;
    maxBytes?: number;
    preserveAlpha?: boolean;
  } = {},
): Promise<string> {
  const maxDim = options.maxDim ?? 900;
  const maxBytes = options.maxBytes ?? 180_000;
  const preserveAlpha = options.preserveAlpha ?? false;

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Imeshindwa kuchakata picha kwenye kivinjari.');
  }

  if (!preserveAlpha) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);

  if (preserveAlpha) {
    const pngUrl = canvas.toDataURL('image/png');
    if (pngUrl.length <= maxBytes) {
      return pngUrl;
    }
    let scale = 0.8;
    while (scale >= 0.35) {
      const c2 = document.createElement('canvas');
      c2.width = Math.max(64, Math.round(width * scale));
      c2.height = Math.max(64, Math.round(height * scale));
      const ctx2 = c2.getContext('2d');
      if (ctx2) {
        ctx2.drawImage(img, 0, 0, c2.width, c2.height);
        const attempt = c2.toDataURL('image/png');
        if (attempt.length <= maxBytes) return attempt;
      }
      scale -= 0.15;
    }
    return canvas.toDataURL('image/webp', 0.82);
  }

  let quality = 0.88;
  while (quality >= 0.4) {
    const attempt = canvas.toDataURL('image/jpeg', quality);
    if (attempt.length <= maxBytes) {
      return attempt;
    }
    quality -= 0.12;
  }

  const cSmall = document.createElement('canvas');
  cSmall.width = Math.max(120, Math.round(width * 0.6));
  cSmall.height = Math.max(120, Math.round(height * 0.6));
  const ctxSmall = cSmall.getContext('2d');
  if (ctxSmall) {
    ctxSmall.fillStyle = '#FFFFFF';
    ctxSmall.fillRect(0, 0, cSmall.width, cSmall.height);
    ctxSmall.drawImage(img, 0, 0, cSmall.width, cSmall.height);
    return cSmall.toDataURL('image/jpeg', 0.72);
  }

  return canvas.toDataURL('image/jpeg', 0.65);
}

/**
 * Automatically extracts clean signature or rubber-stamp ink onto a transparent PNG:
 * 1. Removes white/cream/shadowed paper background while preserving colored & dark ink.
 * 2. Smoothly anti-aliases ink edges and enhances ink crispness.
 * 3. Auto-crops transparent outer margins so signatures sit flush on the signature line.
 * 4. Fits comfortably inside Firestore data-URL byte budgets.
 */
export async function processInkAssetToTransparentPng(
  fileOrDataUrl: File | string,
  options: InkProcessOptions = {},
): Promise<string> {
  const maxDim = options.maxDim ?? 560;
  const maxBytes = options.maxBytes ?? 165_000;
  const sensitivity = Math.max(0, Math.min(100, options.sensitivity ?? 54));
  const inkStyle: InkStyle = options.inkStyle ?? 'original';
  const isStamp = options.isStamp ?? false;

  const rawUrl =
    typeof fileOrDataUrl === 'string'
      ? fileOrDataUrl
      : await readFileAsDataUrl(fileOrDataUrl);
  const img = await loadImage(rawUrl);

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Imeshindwa kuchakata picha ya sahihi au muhuri.');
  }

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Sample border strip to detect existing transparency & estimate paper brightness
  const borderLums: number[] = [];
  let borderCount = 0;
  let borderTransparentCount = 0;
  const strip = Math.max(2, Math.min(8, Math.floor(Math.min(width, height) * 0.05)));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < strip || x >= width - strip || y < strip || y >= height - strip) {
        const idx = (y * width + x) * 4;
        const a = data[idx + 3];
        borderCount++;
        if (a < 210) {
          borderTransparentCount++;
        } else {
          const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          borderLums.push(lum);
        }
      }
    }
  }

  const alreadyTransparent =
    borderCount > 0 && borderTransparentCount / borderCount > 0.18;

  let paperLum = 245;
  if (borderLums.length > 0) {
    borderLums.sort((a, b) => a - b);
    // 70th percentile avoids skewed dark shadows along one edge while catching paper tone
    paperLum = borderLums[Math.floor(borderLums.length * 0.7)];
  }

  // Adaptive threshold: removes white/ivory/light-grey paper background cleanly
  const cutoffOffset = 15 + (sensitivity - 50) * 0.75;
  const bgCutoff = Math.min(244, Math.max(118, paperLum - cutoffOffset));
  const feather = isStamp ? 24 : 28;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const origA = data[idx + 3];

      if (origA < 10) {
        data[idx + 3] = 0;
        continue;
      }

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chroma = maxC - minC;

      let outA = origA;

      if (!alreadyTransparent && paperLum >= 95) {
        // Protect colored ink (blue/red/purple stamps & ballpoint pens) from aggressive fade
        const chromaShield = Math.max(0, chroma - 20) * (isStamp ? 1.25 : 1.05);
        const effectiveLum = lum - chromaShield;

        if (effectiveLum >= bgCutoff && !(chroma > 28 && lum < 235)) {
          outA = 0;
        } else if (effectiveLum <= bgCutoff - feather) {
          outA = origA;
        } else {
          const ratio = (bgCutoff - effectiveLum) / feather;
          const smooth = ratio * ratio * (3 - 2 * ratio);
          outA = Math.round(origA * Math.max(0, Math.min(1, smooth)));
        }

        // Extra clean suppression for very faint neutral paper grain
        if (lum > 240 && chroma < 14) {
          outA = 0;
        }
      }

      if (outA <= 10) {
        data[idx + 3] = 0;
        continue;
      }

      // Boost ink richness & optional executive ink recoloring
      if (inkStyle === 'royal_blue') {
        const darkness = Math.max(0.25, Math.min(1, 1 - lum / Math.max(150, bgCutoff)));
        data[idx] = Math.round(18 - darkness * 8);
        data[idx + 1] = Math.round(62 - darkness * 24);
        data[idx + 2] = Math.round(172 - darkness * 28);
        outA = Math.min(255, Math.round(outA * 1.15));
      } else if (inkStyle === 'classic_black') {
        const darkness = Math.max(0.3, Math.min(1, 1 - lum / Math.max(150, bgCutoff)));
        data[idx] = Math.round(28 - darkness * 18);
        data[idx + 1] = Math.round(32 - darkness * 18);
        data[idx + 2] = Math.round(42 - darkness * 20);
        outA = Math.min(255, Math.round(outA * 1.15));
      } else if (!alreadyTransparent) {
        // Gentle contrast + saturation enhancement so scanned stamps & pens don't look washed out
        const avg = (r + g + b) / 3;
        const satBoost = isStamp ? 1.22 : 1.12;
        const darken = isStamp ? 0.9 : 0.88;
        data[idx] = Math.max(0, Math.min(255, Math.round((avg + (r - avg) * satBoost) * darken)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round((avg + (g - avg) * satBoost) * darken)));
        data[idx + 2] = Math.max(0, Math.min(255, Math.round((avg + (b - avg) * satBoost) * darken)));
        outA = Math.min(255, Math.round(outA * 1.1));
      }

      data[idx + 3] = outA;

      if (outA > 18) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // Auto-crop transparent padding so signatures sit flush on signature lines
  let exportCanvas = canvas;
  if (maxX >= minX && maxY >= minY) {
    const pad = 6;
    const cx = Math.max(0, minX - pad);
    const cy = Math.max(0, minY - pad);
    const cw = Math.min(width - cx, maxX - minX + 1 + pad * 2);
    const ch = Math.min(height - cy, maxY - minY + 1 + pad * 2);

    const cropped = document.createElement('canvas');
    cropped.width = Math.max(1, cw);
    cropped.height = Math.max(1, ch);
    const cropCtx = cropped.getContext('2d');
    if (cropCtx) {
      cropCtx.drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
      exportCanvas = cropped;
    }
  }

  let pngUrl = exportCanvas.toDataURL('image/png');
  if (pngUrl.length <= maxBytes) {
    return pngUrl;
  }

  // Proportionally downscale if transparent PNG exceeds byte budget
  let scale = 0.85;
  while (scale >= 0.35) {
    const c2 = document.createElement('canvas');
    c2.width = Math.max(48, Math.round(exportCanvas.width * scale));
    c2.height = Math.max(32, Math.round(exportCanvas.height * scale));
    const ctx2 = c2.getContext('2d');
    if (ctx2) {
      ctx2.drawImage(exportCanvas, 0, 0, c2.width, c2.height);
      const attempt = c2.toDataURL('image/png');
      if (attempt.length <= maxBytes) return attempt;
      pngUrl = attempt;
    }
    scale -= 0.14;
  }

  return pngUrl;
}

export async function readPdfAsDataUrl(file: File, maxBytes = 680_000): Promise<string> {
  const dataUrl = await readFileAsDataUrl(file);
  if (dataUrl.length > maxBytes) {
    throw new Error(
      'Faili la PDF ni kubwa mno (zaidi ya KB 500). Tafadhali punguza ukubwa wake au pakia picha ya tangazo.',
    );
  }
  return dataUrl;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Imeshindwa kusoma faili.'));
      }
    };
    reader.onerror = () => reject(new Error('Hitilafu wakati wa kusoma faili.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Picha haiwezi kupakiwa.'));
    img.src = src;
  });
}

/**
 * Safely captures a DOM element as a crisp PNG data URL while bypassing
 * cross-origin stylesheet `cssRules` SecurityError inside html-to-image.
 */
export async function captureElementToPng(
  node: HTMLElement,
  options: {
    pixelRatio?: number;
    backgroundColor?: string;
  } = {},
): Promise<string> {
  await waitForNodeImages(node);
  return toPng(node, {
    pixelRatio: options.pixelRatio ?? 2,
    backgroundColor: options.backgroundColor,
    cacheBust: true,
    skipFonts: true,
    fontEmbedCSS: '',
  });
}

async function waitForNodeImages(node: HTMLElement): Promise<void> {
  const imgs = Array.from(node.querySelectorAll('img'));
  await Promise.all(
    imgs.map(async (img) => {
      try {
        if (!img.complete) {
          await new Promise<void>((resolve) => {
            const done = () => resolve();
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
            window.setTimeout(done, 1500);
          });
        }
        if (typeof img.decode === 'function') {
          await img.decode().catch(() => {});
        }
      } catch {
        // ignore broken/unloaded img
      }
    }),
  );
}

/**
 * Captures a DOM element as a crisp, lightweight JPEG data URL for compact PDF generation.
 * Reduces multi-page PDF size by ~10x-20x compared to lossless PNG while preserving readability.
 */
export async function captureElementToCompressedJpeg(
  node: HTMLElement,
  options: {
    pixelRatio?: number;
    quality?: number;
    backgroundColor?: string;
  } = {},
): Promise<string> {
  await waitForNodeImages(node);
  return toJpeg(node, {
    pixelRatio: options.pixelRatio ?? 1.55,
    quality: options.quality ?? 0.78,
    backgroundColor: options.backgroundColor ?? '#FFFFFF',
    cacheBust: true,
    skipFonts: true,
    fontEmbedCSS: '',
  });
}
