import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  WidthType,
} from 'docx';
import { OFFICIAL_HEADER_BAR_SEGMENTS } from '../data/cnmsConstants';
import type {
  BrandingConfig,
  LeaderProfile,
  LeaderSignatureAsset,
  OfficialAnnouncementDoc,
  RichDocBlock,
  RichTextSegment,
} from '../types/udoso';

export interface AnnouncementExportPayload {
  docData: Pick<
    OfficialAnnouncementDoc,
    | 'officeName'
    | 'dateText'
    | 'title'
    | 'blocks'
    | 'bodyFontFamily'
    | 'bodyLineHeight'
    | 'headerBarColors'
    | 'headerBarHeightPx'
    | 'headerBarWidthPct'
    | 'includeStamp'
    | 'includeQr'
    | 'signatureSizePx'
    | 'stampSizePx'
  > & {
    titleColor?: string;
    footerRuleColor?: string;
    centeredQrSection?: {
      heading: string;
      subheading: string;
      note?: string;
    };
  };
  branding: BrandingConfig;
  signatoryLeaders: LeaderProfile[];
  leaderSignatures: Record<string, LeaderSignatureAsset>;
  officeStampDataUrl?: string;
  footerQrDataUrl?: string;
}

function normalizeHexNoHash(color: string | undefined, fallback: string): string {
  const clean = (color || '').replace('#', '').trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2 || dataUrl.startsWith('data:image/svg+xml')) {
      return null;
    }
    const bin = atob(parts[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      arr[i] = bin.charCodeAt(i);
    }
    return arr;
  } catch {
    return null;
  }
}

function detectImageType(dataUrl: string): 'png' | 'jpg' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return 'jpg';
  }
  return 'png';
}

function loadImageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
    img.onerror = () => resolve({ w: 1, h: 1 });
    img.src = src;
  });
}

async function svgOrDataUrlToBytes(
  dataUrl: string,
  scale = 3,
): Promise<{ bytes: Uint8Array; width: number; height: number; type: 'png' | 'jpg' } | null> {
  if (!dataUrl) return null;

  if (!dataUrl.startsWith('data:image/svg+xml')) {
    const bytes = dataUrlToUint8Array(dataUrl);
    if (!bytes) return null;
    const dim = await loadImageSize(dataUrl);
    return {
      bytes,
      width: dim.w,
      height: dim.h,
      type: detectImageType(dataUrl),
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = Math.max(40, Math.round((img.naturalWidth || 140) * scale));
      const h = Math.max(20, Math.round((img.naturalHeight || 28) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const pngDataUrl = canvas.toDataURL('image/png');
      const bytes = dataUrlToUint8Array(pngDataUrl);
      if (!bytes) {
        resolve(null);
        return;
      }
      resolve({
        bytes,
        width: img.naturalWidth || 140,
        height: img.naturalHeight || 28,
        type: 'png',
      });
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function fitAspectBox(
  natW: number,
  natH: number,
  maxW: number,
  maxH: number,
): { w: number; h: number } {
  if (!natW || !natH) return { w: maxW, h: maxH };
  const ratio = Math.min(maxW / natW, maxH / natH);
  return {
    w: Math.max(1, Math.round(natW * ratio)),
    h: Math.max(1, Math.round(natH * ratio)),
  };
}

function mapDocxAlignment(
  align?: 'left' | 'center' | 'right' | 'justify',
): (typeof AlignmentType)[keyof typeof AlignmentType] {
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'right') return AlignmentType.RIGHT;
  if (align === 'left') return AlignmentType.LEFT;
  return AlignmentType.JUSTIFIED;
}

function segmentsToTextRuns(
  segments: RichTextSegment[] = [],
  baseFont: string,
  baseSizeHalfPt = 24,
  forceBold = false,
  forceColor?: string,
): TextRun[] {
  if (segments.length === 0) {
    return [new TextRun({ text: '', font: baseFont, size: baseSizeHalfPt })];
  }

  const runs: TextRun[] = [];
  segments.forEach((s) => {
    const parts = (s.text || '').split('\n');
    parts.forEach((part, pIdx) => {
      runs.push(
        new TextRun({
          text: part,
          break: pIdx > 0 ? 1 : undefined,
          bold: Boolean(forceBold || s.bold),
          italics: Boolean(s.italic),
          underline: s.underline ? { type: UnderlineType.SINGLE } : undefined,
          strike: Boolean(s.strike),
          superScript: Boolean(s.sup),
          subScript: Boolean(s.sub),
          font: s.fontFamily || baseFont,
          size: s.fontSizePt ? Math.round(s.fontSizePt * 2) : baseSizeHalfPt,
          color: forceColor || (s.color ? normalizeHexNoHash(s.color, '000000') : '000000'),
        }),
      );
    });
  });

  return runs;
}

function splitEmailFromFooterContact(contactText: string): {
  prefix: string;
  email: string;
  suffix: string;
} {
  const m = contactText.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  if (!m || m.index === undefined) {
    return { prefix: contactText, email: '', suffix: '' };
  }
  const idx = m.index;
  return {
    prefix: contactText.slice(0, idx),
    email: m[1],
    suffix: contactText.slice(idx + m[1].length),
  };
}

function buildSignatoryCell(params: {
  leader: LeaderProfile;
  sigAsset: { bytes: Uint8Array; width: number; height: number; type: 'png' | 'jpg' } | null;
  signatureSizePx: number;
  baseFont: string;
  academicYear: string;
  widthPct: number;
  indexLabel?: string;
}): TableCell {
  const { leader, sigAsset, signatureSizePx, baseFont, academicYear, widthPct, indexLabel } =
    params;
  const noBorder = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };
  const sigBox = sigAsset
    ? fitAspectBox(sigAsset.width, sigAsset.height, 130, signatureSizePx || 40)
    : null;

  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    borders: noBorder,
    verticalAlign: VerticalAlign.BOTTOM,
    margins: { top: 80, bottom: 60, left: 60, right: 60 },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 40, after: 20 },
        children: [
          new TextRun({
            text: `${indexLabel ? `${indexLabel} ` : ''}${leader.fullName.toUpperCase()}`,
            bold: true,
            font: baseFont,
            size: 20,
            color: '000000',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 30, after: 10 },
        children:
          sigAsset && sigBox
            ? [
                new ImageRun({
                  data: sigAsset.bytes,
                  transformation: { width: sigBox.w, height: sigBox.h },
                  type: sigAsset.type,
                }),
              ]
            : [
                new TextRun({
                  text: ' ',
                  font: baseFont,
                  size: 36,
                }),
              ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 30 },
        children: [
          new TextRun({
            text: 'Sahihi: ________________________',
            font: baseFont,
            size: 19,
            color: '0F172A',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 10 },
        children: [
          new TextRun({
            text: leader.title.toUpperCase(),
            bold: true,
            font: baseFont,
            size: 19,
            color: '000000',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20 },
        children: [
          new TextRun({
            text: `UDOSO CNMS ${academicYear}`,
            bold: true,
            font: baseFont,
            size: 18,
            color: '0F172A',
          }),
        ],
      }),
    ],
  });
}

export async function buildOfficialDocDocxBlob(
  payload: AnnouncementExportPayload,
): Promise<Blob> {
  const {
    docData,
    branding,
    signatoryLeaders,
    leaderSignatures,
    officeStampDataUrl,
    footerQrDataUrl,
  } = payload;

  const baseFont = docData.bodyFontFamily || 'Times New Roman';
  const lineTwips = Math.round((docData.bodyLineHeight || 1.45) * 240);
  const isFormalLetter = docData.title.trim().toUpperCase().startsWith('YAH:');
  const titleHex = normalizeHexNoHash(docData.titleColor, '1E3A8A');
  const footerRuleHex = normalizeHexNoHash(docData.footerRuleColor, '1E3A8A');

  const noBorder = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };
  const cellBorder = {
    top: { style: BorderStyle.SINGLE, size: 6, color: '334155' },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: '334155' },
    left: { style: BorderStyle.SINGLE, size: 6, color: '334155' },
    right: { style: BorderStyle.SINGLE, size: 6, color: '334155' },
  };

  const [udomImg, udosoImg, stampImg, qrImg, ...sigImgs] = await Promise.all([
    branding.udomLogoDataUrl ? svgOrDataUrlToBytes(branding.udomLogoDataUrl) : Promise.resolve(null),
    branding.udosoLogoDataUrl ? svgOrDataUrlToBytes(branding.udosoLogoDataUrl) : Promise.resolve(null),
    docData.includeStamp && officeStampDataUrl
      ? svgOrDataUrlToBytes(officeStampDataUrl)
      : Promise.resolve(null),
    docData.includeQr && footerQrDataUrl
      ? svgOrDataUrlToBytes(footerQrDataUrl)
      : Promise.resolve(null),
    ...signatoryLeaders.map((leader) => {
      const url = leaderSignatures[leader.id]?.signatureDataUrl;
      return url ? svgOrDataUrlToBytes(url) : Promise.resolve(null);
    }),
  ]);

  const udomBox = udomImg ? fitAspectBox(udomImg.width, udomImg.height, 86, 86) : { w: 86, h: 86 };
  const udosoBox = udosoImg ? fitAspectBox(udosoImg.width, udosoImg.height, 92, 92) : { w: 92, h: 92 };

  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: noBorder.top,
      bottom: noBorder.bottom,
      left: noBorder.left,
      right: noBorder.right,
      insideHorizontal: noBorder.top,
      insideVertical: noBorder.top,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 18, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: noBorder,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: udomImg
                  ? [
                      new ImageRun({
                        data: udomImg.bytes,
                        transformation: { width: udomBox.w, height: udomBox.h },
                        type: udomImg.type,
                      }),
                    ]
                  : [new TextRun({ text: 'UDOM', bold: true, font: baseFont, size: 22 })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 64, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: noBorder,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 30 },
                children: [
                  new TextRun({
                    text: 'CHUO KIKUU CHA DODOMA',
                    bold: true,
                    font: baseFont,
                    size: 29,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 30 },
                children: [
                  new TextRun({
                    text: 'SERIKALI YA WANAFUNZI (UDOSO)',
                    bold: true,
                    font: baseFont,
                    size: 25,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: docData.officeName.toUpperCase(),
                    bold: true,
                    font: baseFont,
                    size: 23,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 18, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: noBorder,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: udosoImg
                  ? [
                      new ImageRun({
                        data: udosoImg.bytes,
                        transformation: { width: udosoBox.w, height: udosoBox.h },
                        type: udosoImg.type,
                      }),
                    ]
                  : [new TextRun({ text: 'UDOSO', bold: true, font: baseFont, size: 22 })],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const barWidthPct = Math.max(
    50,
    Math.min(100, docData.headerBarWidthPct || branding.headerBarWidthPct || 92),
  );
  const barHeightLine = Math.max(
    40,
    Math.min(140, Math.round((docData.headerBarHeightPx || branding.headerBarHeightPx || 3) * 18)),
  );
  const barColors =
    docData.headerBarColors && docData.headerBarColors.length === 5
      ? docData.headerBarColors
      : branding.headerBarColors;

  const dividerBarTable = new Table({
    width: { size: barWidthPct, type: WidthType.PERCENTAGE },
    alignment: AlignmentType.CENTER,
    borders: {
      top: noBorder.top,
      bottom: noBorder.bottom,
      left: noBorder.left,
      right: noBorder.right,
      insideHorizontal: noBorder.top,
      insideVertical: noBorder.top,
    },
    rows: [
      new TableRow({
        children: OFFICIAL_HEADER_BAR_SEGMENTS.map(
          (seg, idx) =>
            new TableCell({
              width: { size: seg.pct, type: WidthType.PERCENTAGE },
              borders: noBorder,
              shading: {
                type: ShadingType.CLEAR,
                fill: normalizeHexNoHash(barColors?.[idx], seg.hexNoHash),
                color: 'auto',
              },
              margins: { top: 0, bottom: 0, left: 0, right: 0 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 0, line: barHeightLine },
                  children: [new TextRun({ text: ' ', size: 2 })],
                }),
              ],
            }),
        ),
      }),
    ],
  });

  const docChildren: Array<Paragraph | Table> = [
    headerTable,
    dividerBarTable,
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 160, after: 80 },
      children: [
        new TextRun({
          text: `Tarehe: ${docData.dateText}`,
          bold: isFormalLetter,
          font: baseFont,
          size: 22,
          color: '000000',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 160 },
      children: [
        new TextRun({
          text: docData.title.toUpperCase(),
          bold: true,
          font: baseFont,
          size: isFormalLetter ? 24 : 26,
          color: titleHex,
          underline: isFormalLetter ? { type: UnderlineType.SINGLE, color: titleHex } : undefined,
        }),
      ],
    }),
  ];

  const convertBlock = (blk: RichDocBlock) => {
    const leftIndent = blk.indent ? blk.indent * 360 : 0;

    if (blk.type === 'divider') {
      docChildren.push(
        new Paragraph({
          spacing: { before: 60, after: 100 },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 6, color: '94A3B8' },
          },
          children: [],
        }),
      );
      return;
    }

    if (blk.type === 'heading1') {
      docChildren.push(
        new Paragraph({
          alignment: mapDocxAlignment(blk.align || 'left'),
          spacing: { before: 160, after: 80, line: 300 },
          indent: leftIndent ? { left: leftIndent } : undefined,
          keepNext: true,
          children: segmentsToTextRuns(blk.segments, baseFont, 30, true),
        }),
      );
      return;
    }

    if (blk.type === 'heading2') {
      docChildren.push(
        new Paragraph({
          alignment: mapDocxAlignment(blk.align || 'left'),
          spacing: { before: 160, after: 70, line: 280 },
          indent: leftIndent ? { left: leftIndent } : undefined,
          keepNext: true,
          children: segmentsToTextRuns(blk.segments, baseFont, 24, true, '1E3A8A'),
        }),
      );
      return;
    }

    if (blk.type === 'bullet_list') {
      (blk.items || []).forEach((it) => {
        docChildren.push(
          new Paragraph({
            alignment: mapDocxAlignment(blk.align || 'justify'),
            spacing: { before: 40, after: 55, line: lineTwips },
            indent: { left: leftIndent + 420, hanging: 240 },
            children: [
              new TextRun({ text: '•  ', bold: true, font: baseFont, size: 24 }),
              ...segmentsToTextRuns(it, baseFont, 23),
            ],
          }),
        );
      });
      return;
    }

    if (blk.type === 'ordered_list') {
      (blk.items || []).forEach((it, idx) => {
        docChildren.push(
          new Paragraph({
            alignment: mapDocxAlignment(blk.align || 'justify'),
            spacing: { before: 45, after: 65, line: lineTwips },
            indent: { left: leftIndent + 420, hanging: 260 },
            children: [
              new TextRun({ text: `${idx + 1}.  `, bold: true, font: baseFont, size: 23 }),
              ...segmentsToTextRuns(it, baseFont, 23),
            ],
          }),
        );
      });
      return;
    }

    if (blk.type === 'table' && blk.tableRows && blk.tableRows.length > 0) {
      const colCount = Math.max(1, blk.tableRows[0]?.length || 1);
      const tRows = blk.tableRows.map((row, rIdx) => {
        const isHeader = Boolean(blk.tableHasHeader && rIdx === 0);
        return new TableRow({
          tableHeader: isHeader,
          cantSplit: true,
          children: row.map((cellSegs, cIdx) => {
            const widthPct =
              colCount === 2 && cIdx === 0
                ? 36
                : colCount === 2 && cIdx === 1
                  ? 64
                  : Math.floor(100 / colCount);
            return new TableCell({
              width: { size: widthPct, type: WidthType.PERCENTAGE },
              borders: cellBorder,
              shading: isHeader
                ? { type: ShadingType.CLEAR, fill: 'E2E8F0', color: 'auto' }
                : colCount === 2 && cIdx === 0
                  ? { type: ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto' }
                  : undefined,
              margins: { top: 75, bottom: 75, left: 110, right: 110 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  spacing: { before: 20, after: 20, line: 270 },
                  children: segmentsToTextRuns(cellSegs, baseFont, 22, isHeader),
                }),
              ],
            });
          }),
        });
      });

      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tRows,
        }),
        new Paragraph({ spacing: { before: 70, after: 50 }, children: [] }),
      );
      return;
    }

    docChildren.push(
      new Paragraph({
        alignment: mapDocxAlignment(blk.align || 'justify'),
        spacing: { before: 55, after: 80, line: lineTwips },
        indent: leftIndent ? { left: leftIndent } : undefined,
        children: segmentsToTextRuns(blk.segments, baseFont, 23),
      }),
    );
  };

  docData.blocks.forEach(convertBlock);

  // Optional Centered Payment QR Card RIGHT BEFORE Signatory Block
  if (docData.centeredQrSection && qrImg) {
    const centerQrBox = fitAspectBox(qrImg.width, qrImg.height, 108, 108);
    docChildren.push(
      new Paragraph({ spacing: { before: 80, after: 40 }, children: [] }),
      new Table({
        width: { size: 76, type: WidthType.PERCENTAGE },
        alignment: AlignmentType.CENTER,
        borders: {
          top: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
          bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
          left: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
          right: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
          insideHorizontal: noBorder.top,
          insideVertical: noBorder.top,
        },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                borders: noBorder,
                margins: { top: 80, bottom: 80, left: 100, right: 100 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 0, after: 40 },
                    children: [
                      new TextRun({
                        text: docData.centeredQrSection.heading,
                        bold: true,
                        font: baseFont,
                        size: 17,
                        color: '000000',
                      }),
                    ],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 0, after: 40 },
                    children: [
                      new ImageRun({
                        data: qrImg.bytes,
                        transformation: { width: centerQrBox.w, height: centerQrBox.h },
                        type: qrImg.type,
                      }),
                    ],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 0, after: docData.centeredQrSection.note ? 30 : 0 },
                    children: [
                      new TextRun({
                        text: docData.centeredQrSection.subheading,
                        bold: true,
                        font: baseFont,
                        size: 17,
                        color: '000000',
                      }),
                    ],
                  }),
                  ...(docData.centeredQrSection.note
                    ? [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { before: 0, after: 0 },
                          children: [
                            new TextRun({
                              text: docData.centeredQrSection.note,
                              bold: true,
                              font: baseFont,
                              size: 14,
                              color: '000000',
                            }),
                          ],
                        }),
                      ]
                    : []),
                ],
              }),
            ],
          }),
        ],
      }),
    );
  }

  // Official Signatories (supports 1, 2, or 3 signatories + Stamp cleanly)
  if (signatoryLeaders.length > 0 || stampImg) {
    const stampBox = stampImg
      ? fitAspectBox(
          stampImg.width,
          stampImg.height,
          Math.min(130, docData.stampSizePx || 125),
          Math.min(130, docData.stampSizePx || 125),
        )
      : null;

    if (!isFormalLetter) {
      docChildren.push(
        new Paragraph({
          spacing: { before: 200, after: 80 },
          keepNext: true,
          children: [
            new TextRun({
              text: 'Imetolewa na;',
              bold: true,
              font: baseFont,
              size: 23,
            }),
          ],
        }),
      );
    } else {
      docChildren.push(new Paragraph({ spacing: { before: 120, after: 20 }, children: [] }));
    }

    const noTableBorders = {
      top: noBorder.top,
      bottom: noBorder.bottom,
      left: noBorder.left,
      right: noBorder.right,
      insideHorizontal: noBorder.top,
      insideVertical: noBorder.top,
    };

    const stampCell = (widthPct: number) =>
      new TableCell({
        width: { size: widthPct, type: WidthType.PERCENTAGE },
        borders: noBorder,
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 40, bottom: 40, left: 40, right: 40 },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children:
              stampImg && stampBox
                ? [
                    new ImageRun({
                      data: stampImg.bytes,
                      transformation: { width: stampBox.w, height: stampBox.h },
                      type: stampImg.type,
                    }),
                  ]
                : [],
          }),
        ],
      });

    if (signatoryLeaders.length >= 3) {
      // Balanced 2 + 1 layout so all 3 names, real signatures, and the official stamp never crowd
      const topRow = new TableRow({
        cantSplit: true,
        children: [
          buildSignatoryCell({
            leader: signatoryLeaders[0],
            sigAsset: sigImgs[0] || null,
            signatureSizePx: docData.signatureSizePx || 40,
            baseFont,
            academicYear: branding.academicYear,
            widthPct: 50,
            indexLabel: '1.',
          }),
          buildSignatoryCell({
            leader: signatoryLeaders[1],
            sigAsset: sigImgs[1] || null,
            signatureSizePx: docData.signatureSizePx || 40,
            baseFont,
            academicYear: branding.academicYear,
            widthPct: 50,
            indexLabel: '2.',
          }),
        ],
      });

      const bottomRow = new TableRow({
        cantSplit: true,
        children: stampImg
          ? [
              buildSignatoryCell({
                leader: signatoryLeaders[2],
                sigAsset: sigImgs[2] || null,
                signatureSizePx: docData.signatureSizePx || 40,
                baseFont,
                academicYear: branding.academicYear,
                widthPct: 60,
                indexLabel: '3.',
              }),
              stampCell(40),
            ]
          : [
              buildSignatoryCell({
                leader: signatoryLeaders[2],
                sigAsset: sigImgs[2] || null,
                signatureSizePx: docData.signatureSizePx || 40,
                baseFont,
                academicYear: branding.academicYear,
                widthPct: 100,
                indexLabel: '3.',
              }),
            ],
      });

      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noTableBorders,
          rows: [topRow],
        }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noTableBorders,
          rows: [bottomRow],
        }),
      );
    } else if (signatoryLeaders.length === 2) {
      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noTableBorders,
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                buildSignatoryCell({
                  leader: signatoryLeaders[0],
                  sigAsset: sigImgs[0] || null,
                  signatureSizePx: docData.signatureSizePx || 40,
                  baseFont,
                  academicYear: branding.academicYear,
                  widthPct: stampImg ? 36 : 50,
                }),
                ...(stampImg ? [stampCell(28)] : []),
                buildSignatoryCell({
                  leader: signatoryLeaders[1],
                  sigAsset: sigImgs[1] || null,
                  signatureSizePx: docData.signatureSizePx || 40,
                  baseFont,
                  academicYear: branding.academicYear,
                  widthPct: stampImg ? 36 : 50,
                }),
              ],
            }),
          ],
        }),
      );
    } else if (signatoryLeaders.length === 1) {
      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noTableBorders,
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                buildSignatoryCell({
                  leader: signatoryLeaders[0],
                  sigAsset: sigImgs[0] || null,
                  signatureSizePx: docData.signatureSizePx || 40,
                  baseFont,
                  academicYear: branding.academicYear,
                  widthPct: stampImg ? 60 : 100,
                }),
                ...(stampImg ? [stampCell(40)] : []),
              ],
            }),
          ],
        }),
      );
    } else if (stampImg) {
      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noTableBorders,
          rows: [new TableRow({ cantSplit: true, children: [stampCell(100)] })],
        }),
      );
    }
  }

  // Official Footer with thin royal blue rule & optional QR barcode
  const footerLine1 = branding.footerLine1;
  const footerLine2 = branding.footerLine2;
  const footerContact = branding.footerContact;
  const contactSplit = splitEmailFromFooterContact(footerContact);
  const showFooterQr = Boolean(qrImg && !docData.centeredQrSection);
  const qrBox = showFooterQr && qrImg ? fitAspectBox(qrImg.width, qrImg.height, 58, 58) : { w: 58, h: 58 };

  const footerTopBorder = {
    top: { style: BorderStyle.SINGLE, size: 8, color: footerRuleHex },
    bottom: noBorder.bottom,
    left: noBorder.left,
    right: noBorder.right,
  };

  const footerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: footerTopBorder.top,
      bottom: noBorder.bottom,
      left: noBorder.left,
      right: noBorder.right,
      insideHorizontal: noBorder.top,
      insideVertical: noBorder.top,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: showFooterQr ? 84 : 100, type: WidthType.PERCENTAGE },
            borders: footerTopBorder,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 80, bottom: 20, left: 40, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 15 },
                children: [
                  new TextRun({ text: footerLine1, font: 'Times New Roman', size: 18, color: '1E293B' }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 15 },
                children: [
                  new TextRun({ text: footerLine2, font: 'Times New Roman', size: 18, color: '1E293B' }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: contactSplit.email
                  ? [
                      new TextRun({
                        text: contactSplit.prefix,
                        font: 'Times New Roman',
                        size: 18,
                        color: '1E293B',
                      }),
                      new TextRun({
                        text: contactSplit.email,
                        font: 'Times New Roman',
                        size: 18,
                        color: '0284C7',
                        underline: { type: UnderlineType.SINGLE, color: '0284C7' },
                      }),
                      ...(contactSplit.suffix
                        ? [
                            new TextRun({
                              text: contactSplit.suffix,
                              font: 'Times New Roman',
                              size: 18,
                              color: '1E293B',
                            }),
                          ]
                        : []),
                    ]
                  : [
                      new TextRun({
                        text: footerContact,
                        font: 'Times New Roman',
                        size: 18,
                        color: '1E293B',
                      }),
                    ],
              }),
            ],
          }),
          ...(showFooterQr && qrImg
            ? [
                new TableCell({
                  width: { size: 16, type: WidthType.PERCENTAGE },
                  borders: footerTopBorder,
                  verticalAlign: VerticalAlign.CENTER,
                  margins: { top: 80, bottom: 20, left: 40, right: 0 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [
                        new ImageRun({
                          data: qrImg.bytes,
                          transformation: { width: qrBox.w, height: qrBox.h },
                          type: qrImg.type,
                        }),
                      ],
                    }),
                  ],
                }),
              ]
            : []),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 760, right: 860, bottom: 860, left: 860, footer: 400 },
          },
        },
        footers: {
          default: new Footer({
            children: [footerTable],
          }),
        },
        children: docChildren,
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function exportOfficialDocToDocx(
  payload: AnnouncementExportPayload,
  fileNameBase: string,
): Promise<void> {
  const blob = await buildOfficialDocDocxBlob(payload);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileNameBase}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
