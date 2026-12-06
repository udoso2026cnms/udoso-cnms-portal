import JSZip from 'jszip';

export interface ParsedPptxSlide {
  title: string;
  subtitle: string;
  points: string[];
  imageDataUrl?: string;
  layout: 'bullets' | 'title_cover' | 'image_focus' | 'split';
}

function normalizePptxPath(baseDir: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const stack = baseDir ? baseDir.split('/').filter(Boolean) : [];
  for (const part of target.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

async function compressBlobToJpegDataUrl(
  blob: Blob,
  maxDim = 1120,
  maxBytes = 220_000,
): Promise<string | undefined> {
  try {
    const objectUrl = URL.createObjectURL(blob);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(1, Math.round((img.width || 800) * scale));
    const h = Math.max(1, Math.round((img.height || 600) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    for (const q of [0.82, 0.7, 0.56, 0.42]) {
      const out = canvas.toDataURL('image/jpeg', q);
      if (out.length <= maxBytes) return out;
    }
    return canvas.toDataURL('image/jpeg', 0.35).slice(0, maxBytes);
  } catch {
    return undefined;
  }
}

export async function compressPresentationImageFile(file: File): Promise<string> {
  const dataUrl = await compressBlobToJpegDataUrl(file, 1280, 240_000);
  if (!dataUrl) {
    throw new Error('Imeshindwa kuchakata picha ya slide.');
  }
  return dataUrl;
}

export async function parsePptxFileToSlides(file: File): Promise<ParsedPptxSlide[]> {
  const arrayBuf = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuf);

  // 1. Discover slide order from ppt/presentation.xml + ppt/_rels/presentation.xml.rels
  const orderedSlidePaths: string[] = [];
  const presXmlFile = zip.file('ppt/presentation.xml');
  const presRelsFile = zip.file('ppt/_rels/presentation.xml.rels');

  if (presXmlFile && presRelsFile) {
    const parser = new DOMParser();
    const presDoc = parser.parseFromString(await presXmlFile.async('text'), 'application/xml');
    const relsDoc = parser.parseFromString(await presRelsFile.async('text'), 'application/xml');

    const relMap = new Map<string, string>();
    relsDoc.querySelectorAll('Relationship').forEach((rel) => {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) {
        relMap.set(id, normalizePptxPath('ppt', target));
      }
    });

    const sldIds = Array.from(presDoc.getElementsByTagNameNS('*', 'sldId'));
    for (const node of sldIds) {
      const rId =
        node.getAttribute('r:id') ||
        node.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      if (rId && relMap.has(rId)) {
        orderedSlidePaths.push(relMap.get(rId)!);
      }
    }
  }

  // Fallback: sort ppt/slides/slideN.xml numerically
  if (orderedSlidePaths.length === 0) {
    const fallbackPaths = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
        const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
        return na - nb;
      });
    orderedSlidePaths.push(...fallbackPaths);
  }

  if (orderedSlidePaths.length === 0) {
    throw new Error('Faili hili la .pptx halina slides zinazosomeka.');
  }

  const parser = new DOMParser();
  const slides: ParsedPptxSlide[] = [];

  for (let i = 0; i < Math.min(orderedSlidePaths.length, 60); i += 1) {
    const slidePath = orderedSlidePaths[i];
    const slideFile = zip.file(slidePath);
    if (!slideFile) continue;

    const xmlText = await slideFile.async('text');
    const xmlDoc = parser.parseFromString(xmlText, 'application/xml');

    let extractedTitle = '';
    const bodyParagraphs: string[] = [];

    const shapes = Array.from(xmlDoc.getElementsByTagNameNS('*', 'sp'));
    for (const sp of shapes) {
      const ph = sp.getElementsByTagNameNS('*', 'ph')[0];
      const phType = ph?.getAttribute('type') || '';
      const isTitleShape = phType === 'title' || phType === 'ctrTitle';

      const paragraphs = Array.from(sp.getElementsByTagNameNS('*', 'p'));
      const shapeLines: string[] = [];
      for (const p of paragraphs) {
        const textNodes = Array.from(p.getElementsByTagNameNS('*', 't'));
        const line = textNodes
          .map((t) => t.textContent || '')
          .join('')
          .replace(/\s+/g, ' ')
          .trim();
        if (line) shapeLines.push(line);
      }
      if (shapeLines.length === 0) continue;

      if (isTitleShape && !extractedTitle) {
        extractedTitle = shapeLines.join(' ').slice(0, 220);
      } else {
        bodyParagraphs.push(...shapeLines);
      }
    }

    if (!extractedTitle && bodyParagraphs.length > 0) {
      extractedTitle = bodyParagraphs.shift()!.slice(0, 220);
    }
    if (!extractedTitle) {
      extractedTitle = `Slide ${i + 1}`;
    }

    // Check first embedded raster image in slide relationships
    let imageDataUrl: string | undefined;
    const slideName = slidePath.split('/').pop() || '';
    const relPath = `ppt/slides/_rels/${slideName}.rels`;
    const relFile = zip.file(relPath);
    if (relFile) {
      const relDoc = parser.parseFromString(await relFile.async('text'), 'application/xml');
      const rels = Array.from(relDoc.querySelectorAll('Relationship'));
      for (const rel of rels) {
        const type = rel.getAttribute('Type') || '';
        const target = rel.getAttribute('Target') || '';
        if (type.includes('/image') && /\.(png|jpe?g|webp)$/i.test(target)) {
          const resolvedMedia = normalizePptxPath('ppt/slides', target);
          const mediaFile = zip.file(resolvedMedia);
          if (mediaFile) {
            const blob = await mediaFile.async('blob');
            imageDataUrl = await compressBlobToJpegDataUrl(blob, 1120, 220_000);
            if (imageDataUrl) break;
          }
        }
      }
    }

    const points = bodyParagraphs
      .map((p) => p.slice(0, 320))
      .filter(Boolean)
      .slice(0, 20);

    const layout: ParsedPptxSlide['layout'] = imageDataUrl
      ? points.length > 0
        ? 'split'
        : 'image_focus'
      : i === 0 && points.length <= 2
        ? 'title_cover'
        : 'bullets';

    slides.push({
      title: extractedTitle,
      subtitle: i === 0 && points.length === 1 ? points[0] : '',
      points: i === 0 && points.length === 1 ? [] : points,
      imageDataUrl,
      layout,
    });
  }

  return slides;
}
