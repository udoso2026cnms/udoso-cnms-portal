import type { RichDocBlock, RichTextSegment } from '../types/udoso';

interface InlineStyleState {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  sup?: boolean;
  sub?: boolean;
  color?: string;
  bgColor?: string;
  fontSizePt?: number;
  fontFamily?: string;
}

const FONT_TAG_SIZE_TO_PT: Record<string, number> = {
  '1': 8,
  '2': 10,
  '3': 12,
  '4': 14,
  '5': 18,
  '6': 20,
  '7': 24,
};

function normalizeColorValue(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const val = raw.trim().toLowerCase();
  if (
    !val ||
    val === 'transparent' ||
    val === 'inherit' ||
    val === 'initial' ||
    val === 'rgba(0, 0, 0, 0)'
  ) {
    return undefined;
  }
  return raw.trim();
}

function parseFontSizePt(el: HTMLElement): number | undefined {
  const dataPt = el.dataset?.pt;
  if (dataPt) {
    const n = Number(dataPt);
    if (Number.isFinite(n) && n >= 8 && n <= 36) return Math.round(n);
  }
  const styleFs = (el.style?.fontSize || '').trim().toLowerCase();
  if (styleFs.endsWith('pt')) {
    const n = parseFloat(styleFs);
    if (Number.isFinite(n) && n >= 8 && n <= 36) return Math.round(n);
  }
  if (styleFs.endsWith('px')) {
    const px = parseFloat(styleFs);
    if (Number.isFinite(px) && px >= 10 && px <= 48) {
      return Math.round(px * 0.75);
    }
  }
  if (el.tagName.toLowerCase() === 'font') {
    const sz = el.getAttribute('size');
    if (sz && FONT_TAG_SIZE_TO_PT[sz]) {
      return FONT_TAG_SIZE_TO_PT[sz];
    }
  }
  return undefined;
}

function parseFontFamily(el: HTMLElement): string | undefined {
  const ff = el.style?.fontFamily || el.getAttribute('face') || '';
  const cleaned = ff.replace(/['"]/g, '').split(',')[0]?.trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, 48);
}

function mergeAdjacentSegments(segs: RichTextSegment[]): RichTextSegment[] {
  const merged: RichTextSegment[] = [];
  for (const s of segs) {
    if (!s.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === Boolean(s.bold) &&
      Boolean(prev.italic) === Boolean(s.italic) &&
      Boolean(prev.underline) === Boolean(s.underline) &&
      Boolean(prev.strike) === Boolean(s.strike) &&
      Boolean(prev.sup) === Boolean(s.sup) &&
      Boolean(prev.sub) === Boolean(s.sub) &&
      (prev.color || '') === (s.color || '') &&
      (prev.bgColor || '') === (s.bgColor || '') &&
      (prev.fontSizePt || 0) === (s.fontSizePt || 0) &&
      (prev.fontFamily || '') === (s.fontFamily || '')
    ) {
      prev.text += s.text;
    } else {
      const clean: RichTextSegment = { text: s.text };
      if (s.bold) clean.bold = true;
      if (s.italic) clean.italic = true;
      if (s.underline) clean.underline = true;
      if (s.strike) clean.strike = true;
      if (s.sup) clean.sup = true;
      if (s.sub) clean.sub = true;
      if (s.color) clean.color = s.color;
      if (s.bgColor) clean.bgColor = s.bgColor;
      if (s.fontSizePt) clean.fontSizePt = s.fontSizePt;
      if (s.fontFamily) clean.fontFamily = s.fontFamily;
      merged.push(clean);
    }
  }
  return merged;
}

function extractSegments(node: Node, style: InlineStyleState = {}): RichTextSegment[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const txt = node.textContent || '';
    if (!txt) return [];
    return [{ text: txt, ...style }];
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') return [{ text: '\n', ...style }];

  const td = (el.style?.textDecoration || el.style?.textDecorationLine || '').toLowerCase();
  const fw = (el.style?.fontWeight || '').toLowerCase();
  const isBoldWeight = fw === 'bold' || fw === 'bolder' || (Number(fw) >= 600 && Number(fw) <= 900);

  const nextStyle: InlineStyleState = {
    bold: style.bold || tag === 'b' || tag === 'strong' || isBoldWeight,
    italic: style.italic || tag === 'i' || tag === 'em' || el.style?.fontStyle === 'italic',
    underline: style.underline || tag === 'u' || td.includes('underline'),
    strike:
      style.strike ||
      tag === 's' ||
      tag === 'strike' ||
      tag === 'del' ||
      td.includes('line-through'),
    sup: style.sup || tag === 'sup',
    sub: style.sub || tag === 'sub',
    color:
      normalizeColorValue(el.style?.color) ||
      normalizeColorValue(el.getAttribute('color')) ||
      style.color,
    bgColor:
      normalizeColorValue(el.style?.backgroundColor) ||
      (tag === 'mark' ? '#FEF08A' : undefined) ||
      style.bgColor,
    fontSizePt: parseFontSizePt(el) || style.fontSizePt,
    fontFamily: parseFontFamily(el) || style.fontFamily,
  };

  const result: RichTextSegment[] = [];
  el.childNodes.forEach((child) => {
    result.push(...extractSegments(child, nextStyle));
  });
  return result;
}

function detectAlignment(el: HTMLElement): 'left' | 'center' | 'right' | 'justify' {
  const raw = (el.style?.textAlign || el.getAttribute('align') || '').toLowerCase();
  if (raw === 'center') return 'center';
  if (raw === 'right') return 'right';
  if (raw === 'left') return 'left';
  if (raw === 'justify') return 'justify';
  return 'justify';
}

function detectIndent(el: HTMLElement): number {
  const ml = parseFloat(el.style?.marginLeft || '0') || 0;
  const pl = parseFloat(el.style?.paddingLeft || '0') || 0;
  const px = Math.max(ml, pl);
  if (px <= 8) return 0;
  return Math.min(4, Math.max(1, Math.round(px / 28)));
}

export function parseRichHtmlToBlocks(html: string): RichDocBlock[] {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = parsed.body.firstElementChild;
  if (!root) return [];

  const blocks: RichDocBlock[] = [];
  let idx = 0;

  const pushParagraph = (
    node: Node,
    type: 'paragraph' | 'heading1' | 'heading2' = 'paragraph',
    align: 'left' | 'center' | 'right' | 'justify' = 'justify',
    indent = 0,
  ) => {
    const segs = mergeAdjacentSegments(extractSegments(node));
    const hasText = segs.some((s) => s.text.trim().length > 0);
    if (!hasText) return;
    const block: RichDocBlock = {
      id: `blk_${idx++}`,
      type,
      align,
      segments: segs,
    };
    if (indent > 0) block.indent = indent;
    blocks.push(block);
  };

  const walk = (container: Element, inheritedIndent = 0) => {
    container.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        if ((child.textContent || '').trim()) {
          pushParagraph(child, 'paragraph', 'justify', inheritedIndent);
        }
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (tag === 'hr') {
        blocks.push({ id: `blk_${idx++}`, type: 'divider' });
        return;
      }

      if (tag === 'table') {
        const rows: RichTextSegment[][][] = [];
        let hasHeader = false;
        el.querySelectorAll('tr').forEach((tr, rIdx) => {
          const cells: RichTextSegment[][] = [];
          tr.querySelectorAll(':scope > th, :scope > td').forEach((cell) => {
            if (cell.tagName.toLowerCase() === 'th' && rIdx === 0) {
              hasHeader = true;
            }
            const segs = mergeAdjacentSegments(extractSegments(cell));
            cells.push(segs.length > 0 ? segs : [{ text: '' }]);
          });
          if (cells.length > 0) {
            rows.push(cells);
          }
        });
        if (rows.length > 0) {
          blocks.push({
            id: `blk_${idx++}`,
            type: 'table',
            tableRows: rows,
            tableHasHeader: hasHeader || Boolean(el.querySelector('thead')),
          });
        }
        return;
      }

      if (tag === 'ul' || tag === 'ol') {
        const items: RichTextSegment[][] = [];
        el.querySelectorAll(':scope > li').forEach((li) => {
          const segs = mergeAdjacentSegments(extractSegments(li));
          if (segs.some((s) => s.text.trim().length > 0)) {
            items.push(segs);
          }
        });
        if (items.length > 0) {
          blocks.push({
            id: `blk_${idx++}`,
            type: tag === 'ul' ? 'bullet_list' : 'ordered_list',
            align: detectAlignment(el),
            indent: inheritedIndent || detectIndent(el),
            items,
          });
        }
        return;
      }

      if (tag === 'blockquote') {
        const nextIndent = Math.min(4, inheritedIndent + 1);
        const hasBlockChildren = Array.from(el.children).some((c) =>
          ['p', 'div', 'ul', 'ol', 'h1', 'h2', 'h3', 'table', 'hr'].includes(
            c.tagName.toLowerCase(),
          ),
        );
        if (hasBlockChildren) {
          walk(el, nextIndent);
        } else {
          pushParagraph(el, 'paragraph', detectAlignment(el), nextIndent);
        }
        return;
      }

      if (tag === 'h1') {
        pushParagraph(el, 'heading1', detectAlignment(el), inheritedIndent);
        return;
      }
      if (tag === 'h2' || tag === 'h3') {
        pushParagraph(el, 'heading2', detectAlignment(el), inheritedIndent);
        return;
      }

      // If a div wraps nested block elements (e.g. pasted HTML or browser lines), recurse
      if (
        tag === 'div' &&
        Array.from(el.children).some((c) =>
          ['p', 'div', 'ul', 'ol', 'h1', 'h2', 'h3', 'table', 'hr', 'blockquote'].includes(
            c.tagName.toLowerCase(),
          ),
        )
      ) {
        walk(el, inheritedIndent || detectIndent(el));
        return;
      }

      const align = detectAlignment(el);
      const indent = Math.min(4, inheritedIndent + detectIndent(el));
      pushParagraph(el, 'paragraph', align, indent);
    });
  };

  walk(root);
  return blocks;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function blocksToSafeHtml(blocks: RichDocBlock[]): string {
  const renderSegs = (segs: RichTextSegment[] = []) =>
    segs
      .map((s) => {
        let out = escapeHtml(s.text).replace(/\n/g, '<br>');
        const styles: string[] = [];
        if (s.color) styles.push(`color:${escapeHtml(s.color)}`);
        if (s.bgColor) styles.push(`background-color:${escapeHtml(s.bgColor)}`);
        if (s.fontSizePt) styles.push(`font-size:${s.fontSizePt}pt`);
        if (s.fontFamily) styles.push(`font-family:${escapeHtml(s.fontFamily)}`);
        if (styles.length > 0) {
          out = `<span style="${styles.join(';')}">${out}</span>`;
        }
        if (s.sub) out = `<sub>${out}</sub>`;
        if (s.sup) out = `<sup>${out}</sup>`;
        if (s.strike) out = `<s>${out}</s>`;
        if (s.underline) out = `<u>${out}</u>`;
        if (s.italic) out = `<i>${out}</i>`;
        if (s.bold) out = `<b>${out}</b>`;
        return out;
      })
      .join('');

  return blocks
    .map((b) => {
      const marginStyle = b.indent ? `margin-left:${b.indent * 28}px;` : '';
      const alignStyle = `text-align:${b.align || 'justify'};`;

      if (b.type === 'divider') {
        return '<hr style="border:none;border-top:1px solid #94a3b8;margin:12px 0;" />';
      }
      if (b.type === 'table' && b.tableRows && b.tableRows.length > 0) {
        const rowsHtml = b.tableRows
          .map((row, rIdx) => {
            const cellTag = b.tableHasHeader && rIdx === 0 ? 'th' : 'td';
            const cellsHtml = row
              .map(
                (cellSegs) =>
                  `<${cellTag} style="border:1px solid #334155;padding:6px 8px;text-align:left;${
                    cellTag === 'th' ? 'background:#f1f5f9;font-weight:bold;' : ''
                  }">${renderSegs(cellSegs) || '&nbsp;'}</${cellTag}>`,
              )
              .join('');
            return `<tr>${cellsHtml}</tr>`;
          })
          .join('');
        return `<table style="width:100%;border-collapse:collapse;margin:10px 0;"><tbody>${rowsHtml}</tbody></table>`;
      }
      if (b.type === 'bullet_list') {
        const lis = (b.items || []).map((it) => `<li>${renderSegs(it)}</li>`).join('');
        return `<ul style="${marginStyle}">${lis}</ul>`;
      }
      if (b.type === 'ordered_list') {
        const lis = (b.items || []).map((it) => `<li>${renderSegs(it)}</li>`).join('');
        return `<ol style="${marginStyle}">${lis}</ol>`;
      }
      if (b.type === 'heading1') {
        return `<h1 style="${alignStyle}${marginStyle}font-size:16pt;font-weight:bold;">${renderSegs(b.segments)}</h1>`;
      }
      if (b.type === 'heading2') {
        return `<h2 style="${alignStyle}${marginStyle}font-size:13.5pt;font-weight:bold;">${renderSegs(b.segments)}</h2>`;
      }
      return `<p style="${alignStyle}${marginStyle}">${renderSegs(b.segments)}</p>`;
    })
    .join('');
}

export function sanitizePastedHtml(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  const allowedTags = new Set([
    'p',
    'div',
    'br',
    'b',
    'strong',
    'i',
    'em',
    'u',
    's',
    'strike',
    'del',
    'sup',
    'sub',
    'span',
    'font',
    'h1',
    'h2',
    'h3',
    'ul',
    'ol',
    'li',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'hr',
    'blockquote',
  ]);

  const cleanNode = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (['script', 'style', 'meta', 'link', 'xml', 'o:p'].includes(tag)) {
      return null;
    }

    if (!allowedTags.has(tag)) {
      const frag = document.createDocumentFragment();
      el.childNodes.forEach((c) => {
        const cleaned = cleanNode(c);
        if (cleaned) frag.appendChild(cleaned);
      });
      return frag;
    }

    const out = document.createElement(tag === 'h3' ? 'h2' : tag);
    if (el.style.fontWeight === 'bold' || Number(el.style.fontWeight) >= 600) {
      out.style.fontWeight = 'bold';
    }
    if (el.style.fontStyle === 'italic') out.style.fontStyle = 'italic';
    if (el.style.textDecoration.includes('underline')) {
      out.style.textDecoration = 'underline';
    }
    if (el.style.textAlign) out.style.textAlign = el.style.textAlign;
    const color = normalizeColorValue(el.style.color || el.getAttribute('color'));
    if (color && color !== '#000000' && color !== 'rgb(0, 0, 0)') {
      out.style.color = color;
    }
    const bg = normalizeColorValue(el.style.backgroundColor);
    if (bg) out.style.backgroundColor = bg;

    if (tag === 'table') {
      out.style.width = '100%';
      out.style.borderCollapse = 'collapse';
      out.style.margin = '10px 0';
    }
    if (tag === 'th' || tag === 'td') {
      out.style.border = '1px solid #334155';
      out.style.padding = '6px 8px';
    }

    el.childNodes.forEach((c) => {
      const cleaned = cleanNode(c);
      if (cleaned) out.appendChild(cleaned);
    });
    return out;
  };

  const wrapper = document.createElement('div');
  doc.body.childNodes.forEach((c) => {
    const cleaned = cleanNode(c);
    if (cleaned) wrapper.appendChild(cleaned);
  });
  return wrapper.innerHTML;
}

export function estimateBlockUnits(block: RichDocBlock, bodyLineHeight = 1.55): number {
  const lhScale = bodyLineHeight / 1.55;
  if (block.type === 'divider') {
    return 18;
  }
  if (block.type === 'table') {
    const rows = block.tableRows || [];
    let height = 18;
    rows.forEach((row) => {
      const maxCellChars = Math.max(
        1,
        ...row.map((cell) => cell.reduce((acc, s) => acc + s.text.length, 0)),
      );
      const cols = Math.max(1, row.length);
      const charsPerLine = Math.max(10, Math.floor(72 / cols));
      const lines = Math.max(1, Math.ceil(maxCellChars / charsPerLine));
      height += lines * 20 * lhScale + 14;
    });
    return height;
  }
  if (block.type === 'heading1') {
    const chars = (block.segments || []).reduce((acc, s) => acc + s.text.length, 0);
    const lines = Math.max(1, Math.ceil(chars / 56));
    return lines * 30 * lhScale + 14;
  }
  if (block.type === 'heading2') {
    const chars = (block.segments || []).reduce((acc, s) => acc + s.text.length, 0);
    const lines = Math.max(1, Math.ceil(chars / 68));
    return lines * 26 * lhScale + 12;
  }
  if (block.type === 'paragraph') {
    const chars = (block.segments || []).reduce((acc, s) => acc + s.text.length, 0);
    const maxPt = Math.max(12, ...(block.segments || []).map((s) => s.fontSizePt || 12));
    const scale = maxPt / 12;
    const lines = Math.max(1, Math.ceil(chars / Math.max(40, 82 / scale)));
    return lines * 22 * scale * lhScale + 12;
  }
  const items = block.items || [];
  let sum = 10;
  items.forEach((it) => {
    const chars = it.reduce((acc, s) => acc + s.text.length, 0);
    const lines = Math.max(1, Math.ceil(chars / 74));
    sum += lines * 22 * lhScale + 6;
  });
  return sum;
}

export function paginateBlocks(
  blocks: RichDocBlock[],
  hasSignature: boolean,
  bodyLineHeight = 1.55,
): RichDocBlock[][] {
  const FIRST_PAGE_BUDGET = 605;
  const NEXT_PAGE_BUDGET = 740;
  const SIGNATURE_HEIGHT = hasSignature ? 250 : 24;

  const pages: RichDocBlock[][] = [];
  let current: RichDocBlock[] = [];
  let used = 0;

  for (const blk of blocks) {
    const h = estimateBlockUnits(blk, bodyLineHeight);
    const budget = pages.length === 0 ? FIRST_PAGE_BUDGET : NEXT_PAGE_BUDGET;

    if (current.length > 0 && used + h > budget) {
      pages.push(current);
      current = [blk];
      used = h;
    } else {
      current.push(blk);
      used += h;
    }
  }

  if (current.length === 0) {
    pages.push([]);
  } else {
    const lastBudget = pages.length === 0 ? FIRST_PAGE_BUDGET : NEXT_PAGE_BUDGET;
    if (used + SIGNATURE_HEIGHT > lastBudget) {
      pages.push(current);
      pages.push([]);
    } else {
      pages.push(current);
    }
  }

  return pages;
}

export function blocksToPlainText(blocks: RichDocBlock[]): string {
  return blocks
    .map((b) => {
      if (b.type === 'divider') return '---';
      if (b.type === 'table') {
        return (b.tableRows || [])
          .map((row) => row.map((cell) => cell.map((s) => s.text).join('')).join(' | '))
          .join('\n');
      }
      if (b.type === 'bullet_list') {
        return (b.items || []).map((it) => `• ${it.map((s) => s.text).join('')}`).join('\n');
      }
      if (b.type === 'ordered_list') {
        return (b.items || [])
          .map((it, idx) => `${idx + 1}. ${it.map((s) => s.text).join('')}`)
          .join('\n');
      }
      return (b.segments || []).map((s) => s.text).join('');
    })
    .join('\n\n')
    .slice(0, 3800);
}

function cleanSegmentForFirestore(seg: RichTextSegment): Record<string, unknown> {
  const out: Record<string, unknown> = {
    text: typeof seg?.text === 'string' ? seg.text : '',
  };
  if (seg?.bold) out.bold = true;
  if (seg?.italic) out.italic = true;
  if (seg?.underline) out.underline = true;
  if (seg?.strike) out.strike = true;
  if (seg?.sup) out.sup = true;
  if (seg?.sub) out.sub = true;
  if (seg?.color) out.color = seg.color;
  if (seg?.bgColor) out.bgColor = seg.bgColor;
  if (typeof seg?.fontSizePt === 'number' && !Number.isNaN(seg.fontSizePt)) {
    out.fontSizePt = seg.fontSizePt;
  }
  if (seg?.fontFamily) out.fontFamily = seg.fontFamily;
  return out;
}

/**
 * Firestore rejects nested arrays (Array<Array<...>>).
 * Encodes list `items` as `{ segments: [...] }` and `tableRows` as `{ cells: [{ segments: [...] }] }`
 * so every block document is 100% Firestore-compliant while remaining lossless.
 */
export function serializeBlocksForFirestore(
  blocks: RichDocBlock[],
): Record<string, unknown>[] {
  return (blocks || []).map((b) => {
    const out: Record<string, unknown> = {
      id: b.id,
      type: b.type,
    };
    if (b.align) out.align = b.align;
    if (typeof b.indent === 'number' && b.indent !== 0) out.indent = b.indent;
    if (typeof b.lineHeight === 'number' && !Number.isNaN(b.lineHeight)) {
      out.lineHeight = b.lineHeight;
    }
    if (Array.isArray(b.segments)) {
      out.segments = b.segments.map(cleanSegmentForFirestore);
    }
    if (Array.isArray(b.items)) {
      out.items = b.items.map((itemSegs) => ({
        segments: (Array.isArray(itemSegs) ? itemSegs : []).map(cleanSegmentForFirestore),
      }));
    }
    if (Array.isArray(b.tableRows)) {
      out.tableRows = b.tableRows.map((row) => ({
        cells: (Array.isArray(row) ? row : []).map((cellSegs) => ({
          segments: (Array.isArray(cellSegs) ? cellSegs : []).map(cleanSegmentForFirestore),
        })),
      }));
    }
    if (typeof b.tableHasHeader === 'boolean') {
      out.tableHasHeader = b.tableHasHeader;
    }
    return out;
  });
}

function normalizeSegmentArray(raw: unknown): RichTextSegment[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s) => {
    const obj = (s && typeof s === 'object' ? s : {}) as Partial<RichTextSegment>;
    const seg: RichTextSegment = {
      text: typeof obj.text === 'string' ? obj.text : '',
    };
    if (obj.bold) seg.bold = true;
    if (obj.italic) seg.italic = true;
    if (obj.underline) seg.underline = true;
    if (obj.strike) seg.strike = true;
    if (obj.sup) seg.sup = true;
    if (obj.sub) seg.sub = true;
    if (typeof obj.color === 'string' && obj.color) seg.color = obj.color;
    if (typeof obj.bgColor === 'string' && obj.bgColor) seg.bgColor = obj.bgColor;
    if (typeof obj.fontSizePt === 'number') seg.fontSizePt = obj.fontSizePt;
    if (typeof obj.fontFamily === 'string' && obj.fontFamily) seg.fontFamily = obj.fontFamily;
    return seg;
  });
}

/**
 * Decodes Firestore-safe `{ segments }` / `{ cells }` blocks back into standard RichDocBlock[],
 * while staying backward-compatible with raw in-memory array blocks.
 */
export function deserializeBlocksFromFirestore(rawBlocks: unknown): RichDocBlock[] {
  if (!Array.isArray(rawBlocks)) return [];
  return rawBlocks.map((entry, idx) => {
    const raw = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const blk: RichDocBlock = {
      id: typeof raw.id === 'string' && raw.id ? raw.id : `blk_${idx}`,
      type: (typeof raw.type === 'string' ? raw.type : 'paragraph') as RichDocBlock['type'],
    };
    if (typeof raw.align === 'string') blk.align = raw.align as RichDocBlock['align'];
    if (typeof raw.indent === 'number') blk.indent = raw.indent;
    if (typeof raw.lineHeight === 'number') blk.lineHeight = raw.lineHeight;
    if (Array.isArray(raw.segments)) {
      blk.segments = normalizeSegmentArray(raw.segments);
    }
    if (Array.isArray(raw.items)) {
      blk.items = raw.items.map((it) => {
        if (Array.isArray(it)) return normalizeSegmentArray(it);
        if (it && typeof it === 'object' && Array.isArray((it as { segments?: unknown }).segments)) {
          return normalizeSegmentArray((it as { segments: unknown }).segments);
        }
        return [{ text: '' }];
      });
    }
    if (Array.isArray(raw.tableRows)) {
      blk.tableRows = raw.tableRows.map((row) => {
        const rawCells = Array.isArray(row)
          ? row
          : row && typeof row === 'object' && Array.isArray((row as { cells?: unknown }).cells)
            ? (row as { cells: unknown[] }).cells
            : [];
        return rawCells.map((cell) => {
          if (Array.isArray(cell)) return normalizeSegmentArray(cell);
          if (cell && typeof cell === 'object' && Array.isArray((cell as { segments?: unknown }).segments)) {
            return normalizeSegmentArray((cell as { segments: unknown }).segments);
          }
          return [{ text: '' }];
        });
      });
    }
    if (typeof raw.tableHasHeader === 'boolean') {
      blk.tableHasHeader = raw.tableHasHeader;
    }
    return blk;
  });
}

