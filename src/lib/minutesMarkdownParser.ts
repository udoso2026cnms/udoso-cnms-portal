import { estimateBlockUnits } from './richDocUtils';
import type { RichDocBlock, RichTextSegment } from '../types/udoso';

export interface ParsedMinuteDraft {
  title?: string;
  meetingDateLabel?: string;
  meetingTime?: string;
  venue?: string;
  chairperson?: string;
  secretaryCoordinator?: string;
  participantsSummary?: string;
  blocks: RichDocBlock[];
}

function mergeSegments(segs: RichTextSegment[]): RichTextSegment[] {
  const out: RichTextSegment[] = [];
  for (const s of segs) {
    if (!s.text) continue;
    const prev = out[out.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === Boolean(s.bold) &&
      Boolean(prev.italic) === Boolean(s.italic) &&
      Boolean(prev.underline) === Boolean(s.underline) &&
      (prev.color || '') === (s.color || '')
    ) {
      prev.text += s.text;
    } else {
      out.push({ ...s });
    }
  }
  return out.length > 0 ? out : [{ text: '' }];
}

export function parseInlineMarkdown(raw: string): RichTextSegment[] {
  const segments: RichTextSegment[] = [];
  const pattern = /(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|__[^_]+__|(?<!\*)\*[^*\n]+\*(?!\*)|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: raw.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('***') && token.endsWith('***')) {
      segments.push({ text: token.slice(3, -3), bold: true, italic: true });
    } else if (token.startsWith('**') && token.endsWith('**')) {
      segments.push({ text: token.slice(2, -2), bold: true });
    } else if (token.startsWith('__') && token.endsWith('__')) {
      segments.push({ text: token.slice(2, -2), underline: true });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      segments.push({ text: token.slice(1, -1), italic: true });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      segments.push({ text: token.slice(1, -1), bold: true });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < raw.length) {
    segments.push({ text: raw.slice(lastIndex) });
  }

  return mergeSegments(segments);
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|');
  return cells.length > 0 && cells.every((c) => /^\s*:?-{2,}:?\s*$/.test(c));
}

function splitPipeRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

export function parseMarkdownToMinuteDraft(markdown: string): ParsedMinuteDraft {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const draft: ParsedMinuteDraft = { blocks: [] };
  let blkIdx = 0;
  let i = 0;

  // Check if line is a top-level metadata key-value line near the start (before any ## section)
  let seenSectionHeading = false;

  const tryConsumeMetaLine = (trimmed: string): boolean => {
    if (seenSectionHeading) return false;
    const m = trimmed.match(/^\*\*([^*]+?):\*\*\s*(.+)$/) || trimmed.match(/^\*\*([^*]+?)\*\*:\s*(.+)$/);
    if (!m) return false;
    const key = m[1].trim().toLowerCase();
    const val = m[2].trim();
    if (key.includes('tarehe')) {
      draft.meetingDateLabel = val;
      return true;
    }
    if (key.includes('muda') || key.includes('saa')) {
      draft.meetingTime = val;
      return true;
    }
    if (key.includes('mahali') || key.includes('ukumbi') || key.includes('eneo')) {
      draft.venue = val;
      return true;
    }
    if (key.includes('mwenyekiti')) {
      draft.chairperson = val;
      return true;
    }
    if (key.includes('msimamizi') || key.includes('katibu')) {
      draft.secretaryCoordinator = val;
      return true;
    }
    if (key.includes('washiriki')) {
      draft.participantsSummary = val;
      return true;
    }
    return false;
  };

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      if (seenSectionHeading) {
        draft.blocks.push({ id: `mblk_${blkIdx++}`, type: 'divider' });
      }
      i += 1;
      continue;
    }

    // Top H1 title
    if (trimmed.startsWith('# ') && !draft.title && !seenSectionHeading) {
      draft.title = trimmed.slice(2).trim();
      i += 1;
      continue;
    }

    // Section heading H2 / H3
    if (trimmed.startsWith('## ')) {
      seenSectionHeading = true;
      draft.blocks.push({
        id: `mblk_${blkIdx++}`,
        type: 'heading1',
        align: 'left',
        segments: parseInlineMarkdown(trimmed.slice(3).trim()),
      });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ') || trimmed.startsWith('#### ')) {
      seenSectionHeading = true;
      const headingText = trimmed.replace(/^#{3,4}\s+/, '').trim();
      draft.blocks.push({
        id: `mblk_${blkIdx++}`,
        type: 'heading2',
        align: 'left',
        segments: parseInlineMarkdown(headingText),
      });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('# ')) {
      seenSectionHeading = true;
      draft.blocks.push({
        id: `mblk_${blkIdx++}`,
        type: 'heading1',
        align: 'left',
        segments: parseInlineMarkdown(trimmed.slice(2).trim()),
      });
      i += 1;
      continue;
    }

    if (tryConsumeMetaLine(trimmed)) {
      i += 1;
      continue;
    }

    // Markdown Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      seenSectionHeading = true;
      const headerCells = splitPipeRow(trimmed);
      const tableRows: RichTextSegment[][][] = [
        headerCells.map((cell) => parseInlineMarkdown(cell)),
      ];
      i += 2;
      while (i < lines.length) {
        const rowTrimmed = lines[i].trim();
        if (!rowTrimmed || !rowTrimmed.includes('|')) break;
        const rawCells = splitPipeRow(rowTrimmed);
        const normalized: RichTextSegment[][] = [];
        for (let c = 0; c < headerCells.length; c += 1) {
          normalized.push(parseInlineMarkdown(rawCells[c] || ''));
        }
        tableRows.push(normalized);
        i += 1;
      }
      draft.blocks.push({
        id: `mblk_${blkIdx++}`,
        type: 'table',
        tableHasHeader: true,
        tableRows,
      });
      continue;
    }

    // Bullet list
    if (/^[-*+]\s+/.test(trimmed)) {
      seenSectionHeading = true;
      const items: RichTextSegment[][] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^[-*+]\s+/, '')));
        i += 1;
      }
      draft.blocks.push({
        id: `mblk_${blkIdx++}`,
        type: 'bullet_list',
        align: 'left',
        items,
      });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      seenSectionHeading = true;
      const items: RichTextSegment[][] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^\d+[.)]\s+/, '')));
        i += 1;
      }
      draft.blocks.push({
        id: `mblk_${blkIdx++}`,
        type: 'ordered_list',
        align: 'left',
        items,
      });
      continue;
    }

    // Regular paragraph (consume contiguous non-empty lines until block break)
    seenSectionHeading = true;
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next.startsWith('#') ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(next) ||
        /^[-*+]\s+/.test(next) ||
        /^\d+[.)]\s+/.test(next) ||
        (next.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) ||
        / {2}$/.test(lines[i - 1]) ||
        /^\*\*[^*]+:\*\*/.test(next)
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }

    draft.blocks.push({
      id: `mblk_${blkIdx++}`,
      type: 'paragraph',
      align: 'justify',
      segments: parseInlineMarkdown(paraLines.join(' ')),
    });
  }

  return draft;
}

function estimateSingleTableRowUnits(
  row: RichTextSegment[][],
  bodyLineHeight: number,
): number {
  const lhScale = bodyLineHeight / 1.5;
  const cols = Math.max(1, row.length);
  const charsPerLine = Math.max(10, Math.floor(72 / cols));
  const maxCellChars = Math.max(
    1,
    ...row.map((cell) => cell.reduce((acc, s) => acc + s.text.length, 0)),
  );
  const lines = Math.max(1, Math.ceil(maxCellChars / charsPerLine));
  return lines * 19 * lhScale + 13;
}

/**
 * Splits tall tables and long lists seamlessly across fixed A4 pages while repeating table headers
 * so multi-page official minutes never overflow or clip at page bottoms.
 */
export function paginateMinuteBlocks(
  blocks: RichDocBlock[],
  hasSignOff: boolean,
  bodyLineHeight = 1.5,
  hasMetadataBox = true,
): RichDocBlock[][] {
  const FIRST_PAGE_BUDGET = hasMetadataBox ? 520 : 620;
  const NEXT_PAGE_BUDGET = 740;
  const SIGN_OFF_HEIGHT = hasSignOff ? 235 : 24;

  const pages: RichDocBlock[][] = [];
  let current: RichDocBlock[] = [];
  let used = 0;

  const getCurrentBudget = () => (pages.length === 0 ? FIRST_PAGE_BUDGET : NEXT_PAGE_BUDGET);

  const flushPage = () => {
    pages.push(current);
    current = [];
    used = 0;
  };

  for (const blk of blocks) {
    if (blk.type === 'table' && blk.tableRows && blk.tableRows.length > 1) {
      const rows = blk.tableRows;
      const hasHeader = Boolean(blk.tableHasHeader);
      const headerRow = hasHeader ? rows[0] : null;
      const bodyRows = hasHeader ? rows.slice(1) : rows;

      let chunkRows: RichTextSegment[][][] = headerRow ? [headerRow] : [];
      let chunkCost =
        16 + (headerRow ? estimateSingleTableRowUnits(headerRow, bodyLineHeight) : 0);

      // If not even header + first body row fits on current page, start new page first
      const firstRowCost = bodyRows[0]
        ? estimateSingleTableRowUnits(bodyRows[0], bodyLineHeight)
        : 0;
      if (current.length > 0 && used + chunkCost + firstRowCost > getCurrentBudget()) {
        flushPage();
      }

      for (let rIdx = 0; rIdx < bodyRows.length; rIdx += 1) {
        const row = bodyRows[rIdx];
        const rowCost = estimateSingleTableRowUnits(row, bodyLineHeight);
        const budget = getCurrentBudget();

        if (
          used + chunkCost + rowCost > budget &&
          (chunkRows.length > (headerRow ? 1 : 0) || current.length > 0)
        ) {
          if (chunkRows.length > (headerRow ? 1 : 0)) {
            current.push({
              ...blk,
              id: `${blk.id}_p${pages.length}`,
              tableRows: chunkRows,
            });
          }
          flushPage();
          chunkRows = headerRow ? [headerRow, row] : [row];
          chunkCost =
            16 +
            (headerRow ? estimateSingleTableRowUnits(headerRow, bodyLineHeight) : 0) +
            rowCost;
        } else {
          chunkRows.push(row);
          chunkCost += rowCost;
        }
      }

      if (chunkRows.length > 0) {
        current.push({
          ...blk,
          id: `${blk.id}_p${pages.length}_end`,
          tableRows: chunkRows,
        });
        used += chunkCost;
      }
      continue;
    }

    if (
      (blk.type === 'bullet_list' || blk.type === 'ordered_list') &&
      blk.items &&
      blk.items.length > 3
    ) {
      let chunkItems: RichTextSegment[][] = [];
      let chunkCost = 10;

      for (let idx = 0; idx < blk.items.length; idx += 1) {
        const it = blk.items[idx];
        const chars = it.reduce((acc, s) => acc + s.text.length, 0);
        const lines = Math.max(1, Math.ceil(chars / 74));
        const itemCost = lines * 22 * (bodyLineHeight / 1.55) + 6;
        if (
          used + chunkCost + itemCost > getCurrentBudget() &&
          (chunkItems.length > 0 || current.length > 0)
        ) {
          if (chunkItems.length > 0) {
            current.push({
              ...blk,
              id: `${blk.id}_p${pages.length}`,
              items: chunkItems,
            });
          }
          flushPage();
          chunkItems = [it];
          chunkCost = 10 + itemCost;
        } else {
          chunkItems.push(it);
          chunkCost += itemCost;
        }
      }

      if (chunkItems.length > 0) {
        current.push({
          ...blk,
          id: `${blk.id}_p${pages.length}_end`,
          items: chunkItems,
        });
        used += chunkCost;
      }
      continue;
    }

    const h = estimateBlockUnits(blk, bodyLineHeight);
    if (current.length > 0 && used + h > getCurrentBudget()) {
      flushPage();
    }
    current.push(blk);
    used += h;
  }

  if (current.length === 0) {
    pages.push([]);
  } else {
    const lastBudget = pages.length === 0 ? FIRST_PAGE_BUDGET : NEXT_PAGE_BUDGET;
    if (used + SIGN_OFF_HEIGHT > lastBudget) {
      pages.push(current);
      pages.push([]);
    } else {
      pages.push(current);
    }
  }

  return pages;
}
