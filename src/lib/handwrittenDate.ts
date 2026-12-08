import type { OfficeId } from '../types/udoso';

export type StampDateInkColor = 'blue' | 'black';

/**
 * Only the 7 Secretariats have a "DATE .........." line at the bottom of their stamp.
 * Ofisi ya Gavana CNMS stamp does NOT have a date line and stays completely isolated.
 */
export function officeStampHasDateLine(officeId: OfficeId): boolean {
  return officeId !== 'ofisi_ya_gavana';
}

export function isoDateToDisplayDate(iso: string): string {
  const parts = iso.trim().split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function displayDateToIsoDate(display: string): string {
  const cleaned = display.trim().replace(/[.\-]/g, '/');
  const parts = cleaned.split('/');
  if (parts.length !== 3) return '';
  const [dd, mm, yyyy] = parts;
  if (dd.length === 2 && mm.length === 2 && yyyy.length === 4) {
    return `${yyyy}-${mm}-${dd}`;
  }
  return '';
}

// Natural hand-drawn Bezier stroke glyphs inside a 14x22 coordinate box
// Designed with genuine cursive asymmetry, slight slant, and open pen loops
const HANDWRITTEN_GLYPHS: Record<string, string[]> = {
  '0': [
    'M 8.2 3.2 C 3.4 3.4, 2.1 10.2, 3.0 15.8 C 3.8 19.6, 8.8 19.8, 10.8 14.5 C 12.6 9.5, 11.4 3.0, 7.6 3.3 C 6.8 3.4, 6.2 4.1, 6.0 4.9',
  ],
  '1': [
    'M 3.6 7.4 Q 6.4 4.8 8.2 2.8 L 6.6 19.2',
    'M 3.4 19.3 Q 6.8 18.8 10.4 19.1',
  ],
  '2': [
    'M 2.8 6.4 C 4.2 2.4, 10.8 2.2, 10.6 6.8 C 10.4 11.2, 4.2 15.2, 2.2 18.8 C 5.8 18.2, 9.2 18.6, 12.2 18.3',
  ],
  '3': [
    'M 3.2 5.2 C 5.8 2.4, 11.0 3.0, 10.2 6.8 C 9.6 9.6, 6.6 10.6, 5.2 10.9 C 8.4 10.8, 11.2 13.0, 10.0 16.6 C 8.8 19.8, 4.2 19.4, 2.4 17.4',
  ],
  '4': [
    'M 8.6 3.0 L 2.2 13.4 Q 6.8 13.0 11.8 13.2',
    'M 9.2 7.2 L 7.4 19.4',
  ],
  '5': [
    'M 11.0 3.4 Q 7.4 3.8 4.4 3.6 L 3.4 10.2 C 6.4 9.0, 11.2 10.4, 10.6 15.2 C 10.0 18.8, 5.2 19.6, 2.4 17.6',
  ],
  '6': [
    'M 9.8 3.2 C 5.6 3.8, 2.4 10.4, 2.8 16.0 C 3.2 19.6, 8.8 19.8, 10.4 16.0 C 11.6 12.8, 8.0 10.6, 3.6 12.8',
  ],
  '7': [
    'M 2.4 4.0 Q 6.8 3.2 11.4 3.4 C 9.2 8.4, 6.6 14.0, 5.2 19.2',
    'M 4.4 11.6 Q 7.2 11.2 9.6 11.4',
  ],
  '8': [
    'M 7.8 10.4 C 11.2 8.2, 10.8 3.0, 7.0 3.2 C 3.4 3.4, 3.2 8.2, 6.8 10.6 C 10.8 13.0, 10.8 18.8, 6.4 19.0 C 2.4 19.2, 1.8 14.0, 6.4 10.8',
  ],
  '9': [
    'M 10.6 7.8 C 10.2 3.2, 4.4 2.8, 3.2 7.0 C 2.2 10.4, 6.4 12.2, 10.2 9.2 L 7.8 19.4',
  ],
  '/': ['M 10.4 2.4 C 8.2 8.4, 5.4 14.4, 3.0 20.2'],
  '-': ['M 2.6 12.0 Q 6.4 11.4 10.2 11.8'],
  '.': ['M 5.6 18.0 C 6.4 17.6, 6.8 18.8, 5.8 19.0 Z'],
};

function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Generates an inline SVG Data URL of the date rendered with natural ballpoint-pen handwriting paths.
 * Works identically in browser preview AND inside html-to-image PNG/PDF exports without external fonts.
 */
export function buildHandwrittenDateSvgDataUrl(
  rawDateText: string,
  inkColor: StampDateInkColor = 'blue',
): string {
  const cleanText = rawDateText.trim().slice(0, 20);
  if (!cleanText) return '';

  const strokeHex = inkColor === 'black' ? '#18181B' : '#1236B8';
  const strokeSoft = inkColor === 'black' ? 'rgba(24,24,27,0.22)' : 'rgba(18,54,184,0.24)';

  let cursorX = 4;
  const parts: string[] = [];

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    if (ch === ' ') {
      cursorX += 8;
      continue;
    }

    const n1 = seededNoise(i * 17 + ch.charCodeAt(0));
    const n2 = seededNoise(i * 31 + ch.charCodeAt(0) * 3);
    const dy = (n1 - 0.5) * 2.2;
    const rot = (n2 - 0.5) * 7.5;
    const scaleY = 0.94 + n1 * 0.11;

    const glyphPaths = HANDWRITTEN_GLYPHS[ch];
    if (glyphPaths) {
      const advance = ch === '/' || ch === '-' || ch === '.' ? 10.5 : 13.6;
      const transform = `translate(${cursorX.toFixed(1)}, ${(3.0 + dy).toFixed(1)}) rotate(${rot.toFixed(1)}, 7, 11) skewX(-7) scale(1, ${scaleY.toFixed(2)})`;
      parts.push(`<g transform="${transform}">`);
      for (const d of glyphPaths) {
        parts.push(
          `<path d="${d}" fill="none" stroke="${strokeSoft}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />`,
          `<path d="${d}" fill="none" stroke="${strokeHex}" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" />`,
        );
      }
      parts.push('</g>');
      cursorX += advance;
    } else {
      // Clean italic cursive fallback for letters if user types e.g. "08 Dec 2026"
      const escaped = ch
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      parts.push(
        `<text x="${(cursorX + 1).toFixed(1)}" y="${(19 + dy).toFixed(1)}" fill="${strokeHex}" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-weight="600" font-size="16" transform="rotate(${rot.toFixed(1)}, ${cursorX + 6}, 14)">${escaped}</text>`,
      );
      cursorX += 11.5;
    }
  }

  const totalWidth = Math.max(40, Math.ceil(cursorX + 6));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} 28" width="${totalWidth}" height="28">${parts.join('')}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
