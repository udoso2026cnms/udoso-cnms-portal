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
import { jsPDF } from 'jspdf';
import { OFFICIAL_HEADER_BAR_SEGMENTS } from '../data/cnmsConstants';
import { buildHandwrittenDateSvgDataUrl, type StampDateInkColor } from './handwrittenDate';
import { captureElementToCompressedJpeg } from './imageUtils';
import type {
  BrandingConfig,
  LeaderProfile,
  LeaderSignatureAsset,
  MeetingMinuteDoc,
  RichDocBlock,
  RichTextSegment,
} from '../types/udoso';

export interface MinutesExportPayload {
  minute: MeetingMinuteDoc;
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
    if (parts.length < 2) return null;
    if (dataUrl.startsWith('data:image/svg+xml')) {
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

async function svgOrDataUrlToPngBytes(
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
  return segments.map(
    (s) =>
      new TextRun({
        text: s.text,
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

export async function buildMinutesDocxBlob(payload: MinutesExportPayload): Promise<Blob> {
  const {
    minute,
    branding,
    signatoryLeaders,
    leaderSignatures,
    officeStampDataUrl,
    footerQrDataUrl,
  } = payload;

  const baseFont = minute.bodyFontFamily || 'Times New Roman';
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

  const handwrittenSignDateSvg =
    minute.includeSignOffDateInk && minute.signOffDateText.trim()
      ? buildHandwrittenDateSvgDataUrl(
          minute.signOffDateText,
          (minute.signOffDateColor || 'blue') as StampDateInkColor,
        )
      : '';

  const [udomImg, udosoImg, stampImg, qrImg, signDateImg, ...sigImgs] = await Promise.all([
    branding.udomLogoDataUrl ? svgOrDataUrlToPngBytes(branding.udomLogoDataUrl) : Promise.resolve(null),
    branding.udosoLogoDataUrl ? svgOrDataUrlToPngBytes(branding.udosoLogoDataUrl) : Promise.resolve(null),
    minute.includeStamp && officeStampDataUrl
      ? svgOrDataUrlToPngBytes(officeStampDataUrl)
      : Promise.resolve(null),
    minute.includeQr && footerQrDataUrl
      ? svgOrDataUrlToPngBytes(footerQrDataUrl)
      : Promise.resolve(null),
    handwrittenSignDateSvg
      ? svgOrDataUrlToPngBytes(handwrittenSignDateSvg, 3)
      : Promise.resolve(null),
    ...signatoryLeaders.map((leader) => {
      const url = leaderSignatures[leader.id]?.signatureDataUrl;
      return url ? svgOrDataUrlToPngBytes(url) : Promise.resolve(null);
    }),
  ]);

  const udomBox = udomImg ? fitAspectBox(udomImg.width, udomImg.height, 84, 84) : { w: 84, h: 84 };
  const udosoBox = udosoImg ? fitAspectBox(udosoImg.width, udosoImg.height, 90, 90) : { w: 90, h: 90 };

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
                    size: 28,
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
                    text: minute.officeName.toUpperCase(),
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

  const barWidthPct = Math.max(50, Math.min(100, minute.headerBarWidthPct || branding.headerBarWidthPct || 92));
  const barHeightLine = Math.max(
    40,
    Math.min(140, Math.round((minute.headerBarHeightPx || branding.headerBarHeightPx || 3) * 18)),
  );
  const barColors =
    minute.headerBarColors && minute.headerBarColors.length === 5
      ? minute.headerBarColors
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
      alignment: AlignmentType.CENTER,
      spacing: { before: 220, after: 180 },
      children: [
        new TextRun({
          text: minute.title.toUpperCase(),
          bold: true,
          font: baseFont,
          size: 26,
          color: '1E3A8A',
        }),
      ],
    }),
  ];

  // Structured Meeting Metadata Block
  const metaItems: Array<{ label: string; value: string }> = [
    { label: 'Tarehe:', value: minute.meetingDateLabel },
    { label: 'Muda:', value: minute.meetingTime },
    { label: 'Mahali / Ukumbi:', value: minute.venue },
    { label: 'Mwenyekiti wa Kikao:', value: minute.chairperson },
    { label: 'Katibu / Msimamizi wa Kikao:', value: minute.secretaryCoordinator },
    { label: 'Washiriki:', value: minute.participantsSummary },
  ].filter((item) => item.value.trim().length > 0);

  if (metaItems.length > 0) {
    const metaRows = metaItems.map(
      (item) =>
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 32, type: WidthType.PERCENTAGE },
              borders: cellBorder,
              shading: { type: ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto' },
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [
                new Paragraph({
                  spacing: { before: 20, after: 20 },
                  children: [
                    new TextRun({
                      text: item.label,
                      bold: true,
                      font: baseFont,
                      size: 22,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 68, type: WidthType.PERCENTAGE },
              borders: cellBorder,
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [
                new Paragraph({
                  spacing: { before: 20, after: 20 },
                  children: [
                    new TextRun({
                      text: item.value,
                      font: baseFont,
                      size: 22,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
    );

    docChildren.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: metaRows,
      }),
      new Paragraph({ spacing: { before: 80, after: 80 }, children: [] }),
    );
  }

  // Convert RichDocBlock[] into editable Word elements
  const convertBlock = (blk: RichDocBlock) => {
    const leftIndent = blk.indent ? blk.indent * 360 : undefined;

    if (blk.type === 'divider') {
      docChildren.push(
        new Paragraph({
          spacing: { before: 120, after: 120 },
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
          keepNext: true,
          spacing: { before: 200, after: 90 },
          indent: leftIndent ? { left: leftIndent } : undefined,
          children: segmentsToTextRuns(blk.segments, baseFont, 27, true, '0F172A'),
        }),
      );
      return;
    }

    if (blk.type === 'heading2') {
      docChildren.push(
        new Paragraph({
          alignment: mapDocxAlignment(blk.align || 'left'),
          keepNext: true,
          spacing: { before: 150, after: 70 },
          indent: leftIndent ? { left: leftIndent } : undefined,
          children: segmentsToTextRuns(blk.segments, baseFont, 25, true, '1E293B'),
        }),
      );
      return;
    }

    if (blk.type === 'bullet_list') {
      (blk.items || []).forEach((it) => {
        docChildren.push(
          new Paragraph({
            alignment: mapDocxAlignment(blk.align || 'left'),
            spacing: { before: 40, after: 55, line: 320 },
            indent: { left: (leftIndent || 0) + 420, hanging: 220 },
            children: [
              new TextRun({ text: '•  ', bold: true, font: baseFont, size: 24 }),
              ...segmentsToTextRuns(it, baseFont, 24),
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
            alignment: mapDocxAlignment(blk.align || 'left'),
            spacing: { before: 40, after: 55, line: 320 },
            indent: { left: (leftIndent || 0) + 420, hanging: 260 },
            children: [
              new TextRun({ text: `${idx + 1}.  `, bold: true, font: baseFont, size: 24 }),
              ...segmentsToTextRuns(it, baseFont, 24),
            ],
          }),
        );
      });
      return;
    }

    if (blk.type === 'table' && blk.tableRows && blk.tableRows.length > 0) {
      const colCount = Math.max(1, blk.tableRows[0]?.length || 1);
      const colPct = Math.floor(100 / colCount);

      const tRows = blk.tableRows.map((row, rIdx) => {
        const isHeader = Boolean(blk.tableHasHeader && rIdx === 0);
        return new TableRow({
          tableHeader: isHeader,
          cantSplit: true,
          children: row.map((cellSegs, cIdx) => {
            const widthPct =
              colCount === 3 && cIdx === 0
                ? 10
                : colCount === 3 && cIdx === 1
                  ? 44
                  : colCount === 3 && cIdx === 2
                    ? 46
                    : colPct;
            return new TableCell({
              width: { size: widthPct, type: WidthType.PERCENTAGE },
              borders: cellBorder,
              shading: isHeader
                ? { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' }
                : undefined,
              margins: { top: 65, bottom: 65, left: 95, right: 95 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  spacing: { before: 20, after: 20, line: 280 },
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
        new Paragraph({ spacing: { before: 60, after: 60 }, children: [] }),
      );
      return;
    }

    docChildren.push(
      new Paragraph({
        alignment: mapDocxAlignment(blk.align || 'justify'),
        spacing: { before: 55, after: 85, line: Math.round((minute.bodyLineHeight || 1.5) * 240) },
        indent: leftIndent ? { left: leftIndent } : undefined,
        children: segmentsToTextRuns(blk.segments, baseFont, 24),
      }),
    );
  };

  minute.blocks.forEach(convertBlock);

  // Official Sign-off, Saved Leader Signatures, Office Stamp & Handwritten Pen Date
  if (signatoryLeaders.length > 0 || stampImg) {
    docChildren.push(
      new Paragraph({
        spacing: { before: 280, after: 120 },
        keepNext: true,
        children: [
          new TextRun({
            text: 'UTHIBITISHO WA MUHTASARI:',
            bold: true,
            font: baseFont,
            size: 24,
            color: '0F172A',
          }),
        ],
      }),
    );

    const signCells: TableCell[] = [];
    const colCount =
      signatoryLeaders.length + (stampImg && signatoryLeaders.length <= 2 ? 1 : 0);
    const sigWidthPct =
      stampImg && signatoryLeaders.length === 2
        ? 36
        : stampImg && signatoryLeaders.length === 1
          ? 60
          : Math.max(25, Math.floor(100 / Math.max(1, colCount)));

    signatoryLeaders.forEach((leader, idx) => {
      const sigAsset = sigImgs[idx] || null;
      const sigBox = sigAsset
        ? fitAspectBox(sigAsset.width, sigAsset.height, 140, minute.signatureSizePx || 44)
        : null;
      const dateBox = signDateImg
        ? fitAspectBox(signDateImg.width, signDateImg.height, 96, 20)
        : null;

      const roleCaption =
        signatoryLeaders.length === 2
          ? idx === 0
            ? 'IMEIDHINISHWA NA:'
            : 'IMETHIBITISHWA KATIKA KIKAO KINACHOFUATA NA:'
          : signatoryLeaders.length === 1
            ? 'IMEIDHINISHWA NA:'
            : '';

      const displayLeaderName =
        signatoryLeaders.length === 2
          ? idx === 0
            ? `${leader.fullName.toUpperCase()} (Katibu)`
            : `Jina: ${leader.fullName.toUpperCase()} (Mwenyekiti)`
          : leader.fullName.toUpperCase();

      const cellParagraphs: Paragraph[] = [
        ...(roleCaption
          ? [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 40, after: 20 },
                children: [
                  new TextRun({
                    text: roleCaption,
                    bold: true,
                    font: baseFont,
                    size: 18,
                    color: '1E293B',
                  }),
                ],
              }),
            ]
          : []),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 20, after: 40 },
          children: [
            new TextRun({
              text: displayLeaderName,
              bold: true,
              font: baseFont,
              size: 21,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 40, after: 10 },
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
                    text: '                                        ',
                    font: baseFont,
                    size: 22,
                  }),
                ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 35 },
          children: [
            new TextRun({
              text: 'Saini: ________________________',
              font: baseFont,
              size: 20,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 20 },
          children: [
            new TextRun({
              text: leader.title,
              bold: true,
              font: baseFont,
              size: 21,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: `UDOSO CNMS ${branding.academicYear}`,
              bold: true,
              font: baseFont,
              size: 19,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 30, after: 40 },
          children: [
            new TextRun({
              text: 'Tarehe:  ',
              bold: true,
              font: baseFont,
              size: 20,
            }),
            ...(signDateImg && dateBox
              ? [
                  new ImageRun({
                    data: signDateImg.bytes,
                    transformation: { width: dateBox.w, height: dateBox.h },
                    type: signDateImg.type,
                  }),
                ]
              : [
                  new TextRun({
                    text: minute.signOffDateText || '________________',
                    font: baseFont,
                    size: 20,
                  }),
                ]),
          ],
        }),
      ];

      signCells.push(
        new TableCell({
          width: { size: sigWidthPct, type: WidthType.PERCENTAGE },
          borders: noBorder,
          verticalAlign: VerticalAlign.BOTTOM,
          margins: { top: 40, bottom: 40, left: 60, right: 60 },
          children: cellParagraphs,
        }),
      );
    });

    if (stampImg) {
      const targetW = Math.min(180, Math.max(100, minute.stampSizePx || 155));
      const sBox = fitAspectBox(stampImg.width, stampImg.height, targetW, targetW);
      const stampCell = new TableCell({
        width: {
          size: signatoryLeaders.length === 2 ? 28 : signatoryLeaders.length === 1 ? 40 : 100,
          type: WidthType.PERCENTAGE,
        },
        borders: noBorder,
        verticalAlign: VerticalAlign.CENTER,
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new ImageRun({
                data: stampImg.bytes,
                transformation: { width: sBox.w, height: sBox.h },
                type: stampImg.type,
              }),
            ],
          }),
        ],
      });

      if (signatoryLeaders.length === 2) {
        signCells.splice(1, 0, stampCell);
      } else {
        signCells.push(stampCell);
      }
    }

    docChildren.push(
      new Table({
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
            cantSplit: true,
            children: signCells,
          }),
        ],
      }),
    );
  }

  // Official Running Footer matching image_30b52a69.png (Top black horizontal border + centered 3-line serif + right QR)
  const footerLine1 = minute.footerLine1Override?.trim() || branding.footerLine1;
  const footerLine2 = minute.footerLine2Override?.trim() || branding.footerLine2;
  const footerContact = minute.footerContactOverride?.trim() || branding.footerContact;
  const contactSplit = splitEmailFromFooterContact(footerContact);
  const qrBox = qrImg ? fitAspectBox(qrImg.width, qrImg.height, 58, 58) : { w: 58, h: 58 };

  const footerTopBorder = {
    top: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
    bottom: noBorder.bottom,
    left: noBorder.left,
    right: noBorder.right,
  };

  const footerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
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
            width: { size: qrImg ? 84 : 100, type: WidthType.PERCENTAGE },
            borders: footerTopBorder,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 80, bottom: 20, left: 40, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 40, after: 15 },
                children: [
                  new TextRun({
                    text: footerLine1,
                    font: 'Times New Roman',
                    size: 19,
                    color: '0F172A',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 15 },
                children: [
                  new TextRun({
                    text: footerLine2,
                    font: 'Times New Roman',
                    size: 19,
                    color: '0F172A',
                  }),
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
                        size: 19,
                        color: '0F172A',
                      }),
                      new TextRun({
                        text: contactSplit.email,
                        font: 'Times New Roman',
                        size: 19,
                        color: '0284C7',
                        underline: { type: UnderlineType.SINGLE, color: '0284C7' },
                      }),
                      ...(contactSplit.suffix
                        ? [
                            new TextRun({
                              text: contactSplit.suffix,
                              font: 'Times New Roman',
                              size: 19,
                              color: '0F172A',
                            }),
                          ]
                        : []),
                    ]
                  : [
                      new TextRun({
                        text: footerContact,
                        font: 'Times New Roman',
                        size: 19,
                        color: '0F172A',
                      }),
                    ],
              }),
            ],
          }),
          ...(qrImg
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
            margin: { top: 820, right: 860, bottom: 920, left: 860, footer: 420 },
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

export async function exportMinutesToDocx(
  payload: MinutesExportPayload,
  fileNameBase: string,
): Promise<void> {
  const blob = await buildMinutesDocxBlob(payload);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileNameBase}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function appendMinutesElementsToPdf(
  pdf: jsPDF,
  pageNodes: Array<HTMLElement | null>,
  startOnExistingFirstPage: boolean,
): Promise<number> {
  const validNodes = pageNodes.filter((n): n is HTMLElement => Boolean(n));
  for (let i = 0; i < validNodes.length; i += 1) {
    const jpegDataUrl = await captureElementToCompressedJpeg(validNodes[i], {
      pixelRatio: 1.55,
      quality: 0.78,
      backgroundColor: '#FFFFFF',
    });
    if (!startOnExistingFirstPage || i > 0) {
      pdf.addPage();
    }
    pdf.addImage(jpegDataUrl, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  }
  return validNodes.length;
}

export async function buildMinutesPdfBlobFromElements(
  pageNodes: Array<HTMLElement | null>,
): Promise<{ blob: Blob; pageCount: number }> {
  const validNodes = pageNodes.filter((n): n is HTMLElement => Boolean(n));
  if (validNodes.length === 0) {
    throw new Error('Hakuna kurasa za kuchapisha kwenye PDF.');
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  const count = await appendMinutesElementsToPdf(pdf, validNodes, true);
  const blob = pdf.output('blob');
  return { blob, pageCount: count };
}

export async function exportMinutesToPdfFromElements(
  pageNodes: Array<HTMLElement | null>,
  fileNameBase: string,
): Promise<{ pageCount: number; sizeBytes: number }> {
  const { blob, pageCount } = await buildMinutesPdfBlobFromElements(pageNodes);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileNameBase}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { pageCount, sizeBytes: blob.size };
}
