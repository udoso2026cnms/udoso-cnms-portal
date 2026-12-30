import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import {
  DEFAULT_HEADER_BAR_COLORS,
  OFFICIAL_HEADER_BAR_SEGMENTS,
} from '../data/cnmsConstants';
import {
  MEETING_RUN_OF_SHOW,
  WATUMISHI_FINANCE,
  WATUMISHI_KIT_META,
} from '../data/watumishiMeetingKit';
import type { BrandingConfig, LeaderProfile } from '../types/udoso';

export interface WatumishiKitExportOptions {
  branding: BrandingConfig;
  signatoryLeader?: LeaderProfile;
  signatureDataUrl?: string;
  officeStampDataUrl?: string;
  mhasibuAmount?: number | null;
  attendanceRows?: 40 | 50;
}

interface RasterImage {
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
  type: 'png' | 'jpg';
}

const NAVY_HEX = '0B1F3A';
const NAVY_RGB: [number, number, number] = [11, 31, 58];
const BORDER_HEX = '334155';
const LIGHT_BG_HEX = 'F1F5F9';
const ALT_ROW_HEX = 'F8FAFC';

function fmtTsh(n: number): string {
  return `Tsh ${Math.round(n).toLocaleString('en-US')}/=`;
}

function normalizeHexNoHash(color: string | undefined, fallback: string): string {
  const clean = (color || '').replace('#', '').trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHexNoHash(hex, NAVY_HEX);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2 || dataUrl.startsWith('data:image/svg+xml')) return null;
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

function loadImageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
    img.onerror = () => resolve({ w: 1, h: 1 });
    img.src = src;
  });
}

async function resolveRasterImage(src: string | undefined): Promise<RasterImage | null> {
  if (!src) return null;
  let dataUrl = src;
  if (!src.startsWith('data:')) {
    try {
      const resp = await fetch(src);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }
  if (dataUrl.startsWith('data:image/svg+xml')) return null;
  const bytes = dataUrlToUint8Array(dataUrl);
  if (!bytes) return null;
  const dim = await loadImageSize(dataUrl);
  const type: 'png' | 'jpg' =
    dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')
      ? 'jpg'
      : 'png';
  return { dataUrl, bytes, width: dim.w, height: dim.h, type };
}

function fitBox(srcW: number, srcH: number, maxW: number, maxH: number): { w: number; h: number } {
  const ratio = srcW / Math.max(1, srcH);
  let w = maxW;
  let h = w / ratio;
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }
  return { w: Math.max(1, w), h: Math.max(1, h) };
}

function fitDocxBox(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number,
): { width: number; height: number } {
  const { w, h } = fitBox(srcW, srcH, maxW, maxH);
  return { width: w, height: h };
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const noBorder = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

const gridBorder = {
  top: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
  left: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
  right: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
};

async function loadCommonAssets(opts: WatumishiKitExportOptions) {
  const [udom, udoso, sig, stamp] = await Promise.all([
    resolveRasterImage(opts.branding.udomLogoDataUrl || '/assets/udom_emblem.png'),
    resolveRasterImage(opts.branding.udosoLogoDataUrl || '/assets/udoso_emblem.png'),
    resolveRasterImage(opts.signatureDataUrl),
    resolveRasterImage(opts.officeStampDataUrl),
  ]);
  const barColors =
    opts.branding.headerBarColors && opts.branding.headerBarColors.length === 5
      ? opts.branding.headerBarColors
      : DEFAULT_HEADER_BAR_COLORS;
  return { udom, udoso, sig, stamp, barColors };
}

function drawPdfHeader(
  pdf: jsPDF,
  pageW: number,
  marginX: number,
  yStart: number,
  assets: Awaited<ReturnType<typeof loadCommonAssets>>,
  compact = false,
): number {
  const logoMax = compact ? 17 : 22;
  let y = yStart;
  if (assets.udom) {
    const b = fitBox(assets.udom.width, assets.udom.height, logoMax, logoMax);
    pdf.addImage(
      assets.udom.dataUrl,
      assets.udom.type.toUpperCase(),
      marginX,
      y + (logoMax - b.h) / 2,
      b.w,
      b.h,
    );
  }
  if (assets.udoso) {
    const b = fitBox(assets.udoso.width, assets.udoso.height, logoMax, logoMax);
    pdf.addImage(
      assets.udoso.dataUrl,
      assets.udoso.type.toUpperCase(),
      pageW - marginX - b.w,
      y + (logoMax - b.h) / 2,
      b.w,
      b.h,
    );
  }

  const cx = pageW / 2;
  pdf.setFont('times', 'bold');
  pdf.setTextColor(0, 0, 0);
  pdf.setFontSize(compact ? 12.5 : 14);
  pdf.text('CHUO KIKUU CHA DODOMA (UDOM)', cx, y + (compact ? 4.8 : 6.2), {
    align: 'center',
  });
  pdf.setFontSize(compact ? 9.5 : 10.8);
  pdf.text('NDAKI YA SAYANSI ASILIA NA HISABATI (CNMS)', cx, y + (compact ? 9.5 : 11.8), {
    align: 'center',
  });
  pdf.setFontSize(compact ? 9 : 10.2);
  pdf.text(
    'SERIKALI YA WANAFUNZI (UDOSO) — OFISI YA GAVANA',
    cx,
    y + (compact ? 13.8 : 17),
    { align: 'center' },
  );

  y += logoMax + (compact ? 2.2 : 3);
  // 5-segment official divider bar
  const barW = pageW - marginX * 2;
  let bx = marginX;
  OFFICIAL_HEADER_BAR_SEGMENTS.forEach((seg, idx) => {
    const sw = (barW * seg.pct) / 100;
    const rgb = hexToRgb(assets.barColors[idx] || seg.color);
    pdf.setFillColor(rgb[0], rgb[1], rgb[2]);
    pdf.rect(bx, y, sw, compact ? 1.1 : 1.3, 'F');
    bx += sw;
  });

  return y + (compact ? 3.2 : 4.5);
}

// =====================================================================
// 1. ATTENDANCE FORM — A4 LANDSCAPE (SN 1–40 or 1–50, 20 rows/page)
// =====================================================================
export async function exportAttendanceFormPdf(
  opts: WatumishiKitExportOptions,
): Promise<void> {
  const rowCount: 40 | 50 = opts.attendanceRows === 50 ? 50 : 40;
  const rowsPerPage = 20;
  const totalPages = Math.ceil(rowCount / rowsPerPage);

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = 297;
  const pageH = 210;
  const marginX = 10;
  const contentW = pageW - marginX * 2; // 277mm
  const assets = await loadCommonAssets(opts);

  // Column widths (sum = 277mm)
  const colW = {
    sn: 10,
    name: 60,
    program: 47,
    job: 46,
    gov: 20,
    priv: 20,
    phone: 36,
    sig: 38,
  };

  for (let pIdx = 0; pIdx < totalPages; pIdx += 1) {
    if (pIdx > 0) pdf.addPage('a4', 'landscape');
    const isLast = pIdx === totalPages - 1;
    let y = drawPdfHeader(pdf, pageW, marginX, 7.5, assets, true);

    // Title Banner
    pdf.setFillColor(NAVY_RGB[0], NAVY_RGB[1], NAVY_RGB[2]);
    pdf.rect(marginX, y, contentW, 7.5, 'F');
    pdf.setFont('times', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(255, 255, 255);
    pdf.text(
      `${WATUMISHI_KIT_META.attendanceTitle}  (SN 1 – ${rowCount})`,
      pageW / 2,
      y + 5.1,
      { align: 'center' },
    );
    y += 8.5;

    // Metadata strip (full on page 1, compact on continuation pages)
    pdf.setDrawColor(51, 65, 85);
    pdf.setFillColor(248, 250, 252);
    pdf.rect(marginX, y, contentW, 7.5, 'FD');
    pdf.setTextColor(0, 0, 0);
    pdf.setFontSize(8.2);
    pdf.setFont('times', 'bold');
    pdf.text(
      `Tarehe: ${WATUMISHI_KIT_META.dateDisplay}   |   Muda: ${WATUMISHI_KIT_META.timeDisplay}   |   Mahali: ${WATUMISHI_KIT_META.venue}   |   Mwenyekiti: Katibu Mkuu Mtendaji`,
      pageW / 2,
      y + 4.9,
      { align: 'center' },
    );
    y += 9;

    // Double-row Table Header
    const hRow1 = 6;
    const hRow2 = 5.5;
    pdf.setFillColor(226, 232, 240);
    pdf.setDrawColor(30, 41, 59);
    pdf.setLineWidth(0.28);
    pdf.rect(marginX, y, contentW, hRow1 + hRow2, 'FD');

    let cx = marginX;
    const drawMergedHead = (label: string, w: number) => {
      pdf.line(cx, y, cx, y + hRow1 + hRow2);
      pdf.setFont('times', 'bold');
      pdf.setFontSize(8.1);
      pdf.setTextColor(0, 0, 0);
      pdf.text(label, cx + w / 2, y + (hRow1 + hRow2) / 2 + 1.1, { align: 'center' });
      cx += w;
    };

    drawMergedHead('SN', colW.sn);
    drawMergedHead('JINA KAMILI', colW.name);
    drawMergedHead('PROGRAMU ANAYOSOMA', colW.program);
    drawMergedHead('KAZI ANAYOFANYA SASA', colW.job);

    // Sekta merged top cell
    const sektaStart = cx;
    const sektaW = colW.gov + colW.priv;
    pdf.line(sektaStart, y, sektaStart, y + hRow1 + hRow2);
    pdf.line(sektaStart, y + hRow1, sektaStart + sektaW, y + hRow1);
    pdf.line(sektaStart + colW.gov, y + hRow1, sektaStart + colW.gov, y + hRow1 + hRow2);
    pdf.setFontSize(7.8);
    pdf.text('SEKTA (WEKA TICK)', sektaStart + sektaW / 2, y + 4.1, { align: 'center' });
    pdf.setFontSize(7.2);
    pdf.text('Serikalini', sektaStart + colW.gov / 2, y + hRow1 + 3.8, { align: 'center' });
    pdf.text('Binafsi', sektaStart + colW.gov + colW.priv / 2, y + hRow1 + 3.8, {
      align: 'center',
    });
    cx += sektaW;

    drawMergedHead('NAMBA YA SIMU', colW.phone);
    drawMergedHead('SAHIHI', colW.sig);
    pdf.line(cx, y, cx, y + hRow1 + hRow2);

    y += hRow1 + hRow2;

    // Rows
    const startIdx = pIdx * rowsPerPage;
    const endIdx = Math.min(rowCount, startIdx + rowsPerPage);
    const pageRowsCount = endIdx - startIdx;
    const reserveBottom = isLast ? 30 : 12;
    const availH = pageH - y - reserveBottom;
    const rowH = Math.min(7.9, Math.max(6.4, availH / Math.max(1, pageRowsCount)));

    for (let i = startIdx; i < endIdx; i += 1) {
      const sn = i + 1;
      const isAlt = (i - startIdx) % 2 === 1;
      if (isAlt) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(marginX, y, contentW, rowH, 'F');
      }
      pdf.setDrawColor(71, 85, 105);
      pdf.setLineWidth(0.2);
      pdf.rect(marginX, y, contentW, rowH, 'S');

      let rx = marginX;
      pdf.setFont('times', 'bold');
      pdf.setFontSize(8.2);
      pdf.setTextColor(0, 0, 0);
      pdf.text(String(sn), rx + colW.sn / 2, y + rowH / 2 + 1, { align: 'center' });

      const vLines = [
        colW.sn,
        colW.name,
        colW.program,
        colW.job,
        colW.gov,
        colW.priv,
        colW.phone,
      ];
      vLines.forEach((w) => {
        rx += w;
        pdf.line(rx, y, rx, y + rowH);
      });

      // Draw neat square tick checkboxes for Serikalini & Binafsi
      const cbSize = 3.2;
      const cbY = y + (rowH - cbSize) / 2;
      const govX = marginX + colW.sn + colW.name + colW.program + colW.job + (colW.gov - cbSize) / 2;
      const privX =
        marginX + colW.sn + colW.name + colW.program + colW.job + colW.gov + (colW.priv - cbSize) / 2;
      pdf.setDrawColor(51, 65, 85);
      pdf.setLineWidth(0.25);
      pdf.rect(govX, cbY, cbSize, cbSize, 'S');
      pdf.rect(privX, cbY, cbSize, cbSize, 'S');

      y += rowH;
    }

    // Last-page summary & sign-off
    if (isLast) {
      y += 4;
      pdf.setFillColor(241, 245, 249);
      pdf.setDrawColor(51, 65, 85);
      pdf.rect(marginX, y, 165, 16, 'FD');
      pdf.setFont('times', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(0, 0, 0);
      pdf.text('MUHTASARI WA MAHUDHURIO:', marginX + 4, y + 5.5);
      pdf.setFont('times', 'normal');
      pdf.setFontSize(8.5);
      pdf.text(
        'Jumla Waliohudhuria: __________     Serikalini: __________     Binafsi (Private): __________',
        marginX + 4,
        y + 11.8,
      );

      // Signatory + stamp on right side
      const sigAreaX = marginX + 178;
      pdf.setFont('times', 'bold');
      pdf.setFontSize(8.2);
      pdf.text('Imetolewa na;', sigAreaX, y + 3.5);
      if (assets.sig) {
        const sb = fitBox(assets.sig.width, assets.sig.height, 34, 9);
        pdf.addImage(assets.sig.dataUrl, assets.sig.type.toUpperCase(), sigAreaX, y + 4.3, sb.w, sb.h);
      }
      pdf.setFont('times', 'bold');
      pdf.setFontSize(8.4);
      pdf.text(
        opts.signatoryLeader?.fullName || WATUMISHI_KIT_META.chairpersonName,
        sigAreaX,
        y + 14.5,
      );
      pdf.setFont('times', 'normal');
      pdf.setFontSize(7.4);
      pdf.text('Katibu Mkuu Mtendaji — UDOSO CNMS', sigAreaX, y + 17.8);

      if (assets.stamp) {
        const stb = fitBox(assets.stamp.width, assets.stamp.height, 24, 24);
        pdf.addImage(
          assets.stamp.dataUrl,
          assets.stamp.type.toUpperCase(),
          pageW - marginX - stb.w - 2,
          y - 2,
          stb.w,
          stb.h,
        );
      }
    }

    // Footer page number
    pdf.setFont('times', 'normal');
    pdf.setFontSize(7.8);
    pdf.setTextColor(71, 85, 105);
    pdf.text(
      `UDOSO CNMS · Ofisi ya Gavana · Kikao cha Watumishi (${WATUMISHI_KIT_META.dateShort})`,
      marginX,
      pageH - 5.5,
    );
    pdf.text(
      `Ukurasa ${pIdx + 1} kati ya ${totalPages}`,
      pageW - marginX,
      pageH - 5.5,
      { align: 'right' },
    );
  }

  pdf.save(`Fomu_ya_Mahudhurio_Watumishi_CNMS_24_12_2026_SN1-${rowCount}.pdf`);
}

function buildDocxHeaderTable(
  assets: Awaited<ReturnType<typeof loadCommonAssets>>,
  isLandscape: boolean,
): Table[] {
  const logoPx = isLandscape ? 58 : 74;
  const sidePct = isLandscape ? 12 : 16;
  const midPct = 100 - sidePct * 2;
  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { ...noBorder, insideHorizontal: noBorder.top, insideVertical: noBorder.top },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: sidePct, type: WidthType.PERCENTAGE },
            borders: noBorder,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: assets.udom
                  ? [
                      new ImageRun({
                        data: assets.udom.bytes,
                        transformation: fitDocxBox(assets.udom.width, assets.udom.height, logoPx, logoPx),
                        type: assets.udom.type,
                      }),
                    ]
                  : [],
              }),
            ],
          }),
          new TableCell({
            width: { size: midPct, type: WidthType.PERCENTAGE },
            borders: noBorder,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 20 },
                children: [
                  new TextRun({
                    text: 'CHUO KIKUU CHA DODOMA (UDOM)',
                    bold: true,
                    font: 'Times New Roman',
                    size: isLandscape ? 26 : 28,
                    color: '000000',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 20 },
                children: [
                  new TextRun({
                    text: 'NDAKI YA SAYANSI ASILIA NA HISABATI (CNMS)',
                    bold: true,
                    font: 'Times New Roman',
                    size: isLandscape ? 20 : 22,
                    color: '000000',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: [
                  new TextRun({
                    text: 'SERIKALI YA WANAFUNZI (UDOSO) — OFISI YA GAVANA',
                    bold: true,
                    font: 'Times New Roman',
                    size: isLandscape ? 18 : 20,
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: sidePct, type: WidthType.PERCENTAGE },
            borders: noBorder,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: assets.udoso
                  ? [
                      new ImageRun({
                        data: assets.udoso.bytes,
                        transformation: fitDocxBox(assets.udoso.width, assets.udoso.height, logoPx, logoPx),
                        type: assets.udoso.type,
                      }),
                    ]
                  : [],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const barTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { ...noBorder, insideHorizontal: noBorder.top, insideVertical: noBorder.top },
    rows: [
      new TableRow({
        height: { value: 65, rule: 'exact' as const },
        children: OFFICIAL_HEADER_BAR_SEGMENTS.map(
          (seg, idx) =>
            new TableCell({
              width: { size: seg.pct, type: WidthType.PERCENTAGE },
              borders: noBorder,
              shading: {
                type: ShadingType.CLEAR,
                fill: normalizeHexNoHash(assets.barColors[idx] || seg.color, NAVY_HEX),
                color: 'auto',
              },
              children: [new Paragraph({ children: [] })],
            }),
        ),
      }),
    ],
  });

  return [headerTable, barTable];
}

export async function exportAttendanceFormDocx(
  opts: WatumishiKitExportOptions,
): Promise<void> {
  const rowCount: 40 | 50 = opts.attendanceRows === 50 ? 50 : 40;
  const assets = await loadCommonAssets(opts);
  const [headerTable, barTable] = buildDocxHeaderTable(assets, true);

  const colPct = {
    sn: 4,
    name: 22,
    program: 17,
    job: 17,
    gov: 7,
    priv: 7,
    phone: 13,
    sig: 13,
  };

  const headCell = (
    text: string,
    widthPct: number,
    rowSpan?: number,
    colSpan?: number,
    fontSize = 16,
  ) =>
    new TableCell({
      width: { size: widthPct, type: WidthType.PERCENTAGE },
      rowSpan,
      columnSpan: colSpan,
      borders: gridBorder,
      verticalAlign: VerticalAlign.CENTER,
      shading: { type: ShadingType.CLEAR, fill: 'E2E8F0', color: 'auto' },
      margins: { top: 45, bottom: 45, left: 40, right: 40 },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({
              text,
              bold: true,
              font: 'Times New Roman',
              size: fontSize,
              color: '000000',
            }),
          ],
        }),
      ],
    });

  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        headCell('SN', colPct.sn, 2),
        headCell('JINA KAMILI', colPct.name, 2),
        headCell('PROGRAMU ANAYOSOMA', colPct.program, 2),
        headCell('KAZI ANAYOFANYA SASA', colPct.job, 2),
        headCell('SEKTA (WEKA ✓)', colPct.gov + colPct.priv, undefined, 2, 15),
        headCell('NAMBA YA SIMU', colPct.phone, 2),
        headCell('SAHIHI', colPct.sig, 2),
      ],
    }),
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        headCell('Serikalini', colPct.gov, undefined, undefined, 14),
        headCell('Binafsi', colPct.priv, undefined, undefined, 14),
      ],
    }),
  ];

  for (let i = 1; i <= rowCount; i += 1) {
    const fill = i % 2 === 0 ? ALT_ROW_HEX : 'FFFFFF';
    const dataCell = (widthPct: number, text = '', center = false) =>
      new TableCell({
        width: { size: widthPct, type: WidthType.PERCENTAGE },
        borders: gridBorder,
        verticalAlign: VerticalAlign.CENTER,
        shading: { type: ShadingType.CLEAR, fill, color: 'auto' },
        margins: { top: 55, bottom: 55, left: 50, right: 50 },
        children: [
          new Paragraph({
            alignment: center ? AlignmentType.CENTER : AlignmentType.LEFT,
            children: text
              ? [
                  new TextRun({
                    text,
                    bold: i > 0 && center && text === String(i),
                    font: 'Times New Roman',
                    size: center && text === '☐' ? 20 : 17,
                    color: '000000',
                  }),
                ]
              : [],
          }),
        ],
      });

    rows.push(
      new TableRow({
        cantSplit: true,
        height: { value: 390, rule: 'atLeast' as const },
        children: [
          dataCell(colPct.sn, String(i), true),
          dataCell(colPct.name),
          dataCell(colPct.program),
          dataCell(colPct.job),
          dataCell(colPct.gov, '☐', true),
          dataCell(colPct.priv, '☐', true),
          dataCell(colPct.phone),
          dataCell(colPct.sig),
        ],
      }),
    );
  }

  const attendanceTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });

  const signOffTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { ...noBorder, insideHorizontal: noBorder.top, insideVertical: noBorder.top },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 60, type: WidthType.PERCENTAGE },
            borders: gridBorder,
            shading: { type: ShadingType.CLEAR, fill: LIGHT_BG_HEX, color: 'auto' },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 90, bottom: 90, left: 120, right: 120 },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 40 },
                children: [
                  new TextRun({
                    text: 'MUHTASARI WA MAHUDHURIO:',
                    bold: true,
                    font: 'Times New Roman',
                    size: 18,
                    color: '000000',
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: 'Jumla Waliohudhuria: __________   |   Serikalini: __________   |   Binafsi (Private): __________',
                    font: 'Times New Roman',
                    size: 17,
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 25, type: WidthType.PERCENTAGE },
            borders: noBorder,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 40, bottom: 40, left: 160, right: 40 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: 'Imetolewa na;',
                    bold: true,
                    font: 'Times New Roman',
                    size: 17,
                    color: '000000',
                  }),
                ],
              }),
              new Paragraph({
                children: assets.sig
                  ? [
                      new ImageRun({
                        data: assets.sig.bytes,
                        transformation: fitDocxBox(assets.sig.width, assets.sig.height, 96, 28),
                        type: assets.sig.type,
                      }),
                    ]
                  : [],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: opts.signatoryLeader?.fullName || WATUMISHI_KIT_META.chairpersonName,
                    bold: true,
                    font: 'Times New Roman',
                    size: 17,
                    color: '000000',
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: 'Katibu Mkuu Mtendaji — UDOSO CNMS',
                    font: 'Times New Roman',
                    size: 15,
                    color: '334155',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 15, type: WidthType.PERCENTAGE },
            borders: noBorder,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: assets.stamp
                  ? [
                      new ImageRun({
                        data: assets.stamp.bytes,
                        transformation: fitDocxBox(assets.stamp.width, assets.stamp.height, 84, 84),
                        type: assets.stamp.type,
                      }),
                    ]
                  : [],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: PageOrientation.LANDSCAPE,
              width: 11906,
              height: 16838,
            },
            margin: { top: 480, right: 540, bottom: 520, left: 540, footer: 280 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `UDOSO CNMS · Kikao cha Watumishi (${WATUMISHI_KIT_META.dateShort})   |   Ukurasa `,
                    font: 'Times New Roman',
                    size: 15,
                    color: '475569',
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], font: 'Times New Roman', size: 15, color: '475569' }),
                  new TextRun({ text: ' kati ya ', font: 'Times New Roman', size: 15, color: '475569' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], font: 'Times New Roman', size: 15, color: '475569' }),
                ],
              }),
            ],
          }),
        },
        children: [
          headerTable,
          barTable,
          new Paragraph({ spacing: { before: 70, after: 40 }, children: [] }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: noBorder,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    borders: noBorder,
                    shading: { type: ShadingType.CLEAR, fill: NAVY_HEX, color: 'auto' },
                    margins: { top: 60, bottom: 60, left: 80, right: 80 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: `${WATUMISHI_KIT_META.attendanceTitle}  (SN 1 – ${rowCount})`,
                            bold: true,
                            font: 'Times New Roman',
                            size: 21,
                            color: 'FFFFFF',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({
                    borders: gridBorder,
                    shading: { type: ShadingType.CLEAR, fill: ALT_ROW_HEX, color: 'auto' },
                    margins: { top: 45, bottom: 45, left: 80, right: 80 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: `Tarehe: ${WATUMISHI_KIT_META.dateDisplay}   |   Muda: ${WATUMISHI_KIT_META.timeDisplay}   |   Mahali: ${WATUMISHI_KIT_META.venue}   |   Mwenyekiti: Katibu Mkuu Mtendaji`,
                            bold: true,
                            font: 'Times New Roman',
                            size: 16,
                            color: '000000',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          new Paragraph({ spacing: { before: 60, after: 30 }, children: [] }),
          attendanceTable,
          new Paragraph({ spacing: { before: 90, after: 40 }, children: [] }),
          signOffTable,
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `Fomu_ya_Mahudhurio_Watumishi_CNMS_24_12_2026_SN1-${rowCount}.docx`);
}

// =====================================================================
// 2. CHAIRPERSON BRIEFING & SCRIPT — A4 PORTRAIT (PDF & WORD)
// =====================================================================
export async function exportMeetingGuidePdf(
  opts: WatumishiKitExportOptions,
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const assets = await loadCommonAssets(opts);
  const mhasibuVal =
    typeof opts.mhasibuAmount === 'number' && opts.mhasibuAmount >= 0
      ? opts.mhasibuAmount
      : null;

  let y = drawPdfHeader(pdf, pageW, marginX, 11, assets, false);

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - 18) {
      pdf.addPage('a4', 'portrait');
      y = 14;
    }
  };

  // Title banner
  pdf.setFillColor(NAVY_RGB[0], NAVY_RGB[1], NAVY_RGB[2]);
  pdf.rect(marginX, y, contentW, 9, 'F');
  pdf.setFont('times', 'bold');
  pdf.setFontSize(10.8);
  pdf.setTextColor(255, 255, 255);
  pdf.text(WATUMISHI_KIT_META.guideTitle, pageW / 2, y + 6, { align: 'center' });
  y += 11.5;

  // Meta box
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(51, 65, 85);
  pdf.setLineWidth(0.25);
  pdf.rect(marginX, y, contentW, 20, 'FD');
  pdf.setTextColor(0, 0, 0);
  pdf.setFontSize(9);
  pdf.setFont('times', 'bold');
  pdf.text(`Tarehe: ${WATUMISHI_KIT_META.dateDisplay}   |   Muda: ${WATUMISHI_KIT_META.timeDisplay}`, marginX + 3, y + 5.5);
  pdf.text(`Mahali: ${WATUMISHI_KIT_META.venue}   |   Kikomo: ${WATUMISHI_KIT_META.durationCap}`, marginX + 3, y + 10.6);
  pdf.setFont('times', 'normal');
  const absLines = pdf.splitTextToSize(`Taarifa ya Viongozi: ${WATUMISHI_KIT_META.absenceNote}`, contentW - 6);
  pdf.text(absLines.slice(0, 2), marginX + 3, y + 15.2);
  y += 23.5;

  // Financial Summary Table
  pdf.setFont('times', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(NAVY_RGB[0], NAVY_RGB[1], NAVY_RGB[2]);
  pdf.text('1. TAARIFA YA FEDHA — MICHANGO YA MASHINDANO YA MICHEZO (AJENDA 1)', marginX, y);
  y += 3;

  const finRows: Array<[string, string, boolean]> = [
    ['Siku ya kwanza (mchango wa watumishi -> Ofisi ya Gavana)', fmtTsh(WATUMISHI_FINANCE.day1StaffReceived), false],
    ['Baadaye (mchango wa mtumishi mmoja -> Ofisi ya Gavana)', fmtTsh(WATUMISHI_FINANCE.laterStaffReceived), false],
    ['Jumla ya michango ya watumishi iliyo Ofisi ya Gavana', fmtTsh(WATUMISHI_FINANCE.totalStaffAtOffice), true],
    ['Mchango wa Ofisi ya Gavana (kuunga mkono)', fmtTsh(WATUMISHI_FINANCE.governorOfficeContribution), false],
    ['JUMLA KUU ILIYO TAYARI OFISI YA GAVANA', fmtTsh(WATUMISHI_FINANCE.totalReadyAtOffice), true],
    [
      'Kiasi kilicho kwa Mhasibu wa Watumishi (mbali na ofisini)',
      mhasibuVal !== null ? fmtTsh(mhasibuVal) : '_______________________',
      false,
    ],
    [
      'JUMLA KUU YA PESA ZOTE (Ofisini + Mhasibu)',
      mhasibuVal !== null
        ? fmtTsh(WATUMISHI_FINANCE.totalReadyAtOffice + mhasibuVal)
        : '_______________________',
      true,
    ],
  ];

  const col1 = contentW * 0.68;
  const col2 = contentW - col1;
  finRows.forEach(([label, val, bold], idx) => {
    pdf.setFillColor(bold ? 226 : idx % 2 === 1 ? 248 : 255, bold ? 232 : idx % 2 === 1 ? 250 : 255, bold ? 240 : idx % 2 === 1 ? 252 : 255);
    pdf.setDrawColor(71, 85, 105);
    pdf.rect(marginX, y, contentW, 6.8, 'FD');
    pdf.line(marginX + col1, y, marginX + col1, y + 6.8);
    pdf.setFont('times', bold ? 'bold' : 'normal');
    pdf.setFontSize(9.1);
    pdf.setTextColor(0, 0, 0);
    pdf.text(label, marginX + 2.5, y + 4.7);
    pdf.text(val, marginX + col1 + col2 - 2.5, y + 4.7, { align: 'right' });
    y += 6.8;
  });

  y += 6;
  pdf.setFont('times', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(NAVY_RGB[0], NAVY_RGB[1], NAVY_RGB[2]);
  pdf.text('2. MTIRIRIKO WA KIKAO NA MANENO YA KUZUNGUMZA (DAKIKA 90)', marginX, y);
  y += 4;

  MEETING_RUN_OF_SHOW.forEach((step) => {
    const bulletText = step.keyPoints.map((kp) => `• ${kp}`).join('\n');
    const bLines = pdf.splitTextToSize(bulletText, contentW - 8);
    const sLines = pdf.splitTextToSize(`Maneno ya kusema: ${step.scriptSw}`, contentW - 8);
    const boxH = 9 + bLines.length * 4 + sLines.length * 4 + 4;
    ensureSpace(boxH + 3);

    // Header bar for step
    pdf.setFillColor(241, 245, 249);
    pdf.setDrawColor(51, 65, 85);
    pdf.rect(marginX, y, contentW, 6.8, 'FD');
    pdf.setFont('times', 'bold');
    pdf.setFontSize(9.2);
    pdf.setTextColor(NAVY_RGB[0], NAVY_RGB[1], NAVY_RGB[2]);
    pdf.text(`${step.order}. ${step.title}`, marginX + 2.5, y + 4.6);
    pdf.setFontSize(8.2);
    pdf.setTextColor(51, 65, 85);
    pdf.text(`${step.timeRange} (${step.minutes} dk) · ${step.lead}`, pageW - marginX - 2.5, y + 4.6, {
      align: 'right',
    });

    const bodyStart = y + 6.8;
    const bodyH = boxH - 6.8;
    pdf.setDrawColor(148, 163, 184);
    pdf.rect(marginX, bodyStart, contentW, bodyH, 'S');
    pdf.setTextColor(0, 0, 0);
    pdf.setFont('times', 'normal');
    pdf.setFontSize(8.7);
    pdf.text(bLines, marginX + 3.5, bodyStart + 4.8);
    const scriptY = bodyStart + 4.8 + bLines.length * 3.9 + 1.5;
    pdf.setFont('times', 'italic');
    pdf.setTextColor(30, 41, 59);
    pdf.text(sLines, marginX + 3.5, scriptY);

    y += boxH + 3;
  });

  // Sign-off block
  ensureSpace(34);
  y += 4;
  pdf.setTextColor(0, 0, 0);
  pdf.setFont('times', 'bold');
  pdf.setFontSize(10);
  pdf.text('Imetayarishwa na;', marginX, y + 4);
  if (assets.sig) {
    const sb = fitBox(assets.sig.width, assets.sig.height, 42, 12);
    pdf.addImage(assets.sig.dataUrl, assets.sig.type.toUpperCase(), marginX, y + 5.5, sb.w, sb.h);
  }
  pdf.setFont('times', 'bold');
  pdf.setFontSize(10);
  pdf.text(opts.signatoryLeader?.fullName || WATUMISHI_KIT_META.chairpersonName, marginX, y + 21);
  pdf.setFont('times', 'normal');
  pdf.setFontSize(9);
  pdf.text('Katibu Mkuu Mtendaji — UDOSO CNMS (SIRI)', marginX, y + 25.5);

  if (assets.stamp) {
    const stb = fitBox(assets.stamp.width, assets.stamp.height, 30, 30);
    pdf.addImage(assets.stamp.dataUrl, assets.stamp.type.toUpperCase(), marginX + 82, y - 1, stb.w, stb.h);
  }

  // Page numbering
  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    pdf.setPage(i);
    pdf.setFont('times', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(
      `SIRI — Akaunti ya Katibu Mkuu Mtendaji · ${WATUMISHI_KIT_META.dateShort}`,
      marginX,
      pageH - 7,
    );
    pdf.text(`Ukurasa ${i} kati ya ${totalPages}`, pageW - marginX, pageH - 7, { align: 'right' });
  }

  pdf.save(`Mwongozo_wa_Kikao_Watumishi_CNMS_24_12_2026.pdf`);
}

export async function exportMeetingGuideDocx(
  opts: WatumishiKitExportOptions,
): Promise<void> {
  const assets = await loadCommonAssets(opts);
  const [headerTable, barTable] = buildDocxHeaderTable(assets, false);
  const mhasibuVal =
    typeof opts.mhasibuAmount === 'number' && opts.mhasibuAmount >= 0
      ? opts.mhasibuAmount
      : null;

  const finRows: Array<[string, string, boolean]> = [
    ['Siku ya kwanza (mchango wa watumishi -> Ofisi ya Gavana)', fmtTsh(WATUMISHI_FINANCE.day1StaffReceived), false],
    ['Baadaye (mchango wa mtumishi mmoja -> Ofisi ya Gavana)', fmtTsh(WATUMISHI_FINANCE.laterStaffReceived), false],
    ['Jumla ya michango ya watumishi iliyo Ofisi ya Gavana', fmtTsh(WATUMISHI_FINANCE.totalStaffAtOffice), true],
    ['Mchango wa Ofisi ya Gavana (kuunga mkono)', fmtTsh(WATUMISHI_FINANCE.governorOfficeContribution), false],
    ['JUMLA KUU ILIYO TAYARI OFISI YA GAVANA', fmtTsh(WATUMISHI_FINANCE.totalReadyAtOffice), true],
    ['Kiasi kilicho kwa Mhasibu wa Watumishi (mbali na ofisini)', mhasibuVal !== null ? fmtTsh(mhasibuVal) : '____________________', false],
    ['JUMLA KUU YA PESA ZOTE (Ofisini + Mhasibu)', mhasibuVal !== null ? fmtTsh(WATUMISHI_FINANCE.totalReadyAtOffice + mhasibuVal) : '____________________', true],
  ];

  const financeTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: finRows.map(
      ([label, val, bold], idx) =>
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 68, type: WidthType.PERCENTAGE },
              borders: gridBorder,
              shading: {
                type: ShadingType.CLEAR,
                fill: bold ? 'E2E8F0' : idx % 2 === 1 ? ALT_ROW_HEX : 'FFFFFF',
                color: 'auto',
              },
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: label, bold, font: 'Times New Roman', size: 19, color: '000000' }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 32, type: WidthType.PERCENTAGE },
              borders: gridBorder,
              shading: {
                type: ShadingType.CLEAR,
                fill: bold ? 'E2E8F0' : idx % 2 === 1 ? ALT_ROW_HEX : 'FFFFFF',
                color: 'auto',
              },
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({ text: val, bold, font: 'Times New Roman', size: 19, color: '000000' }),
                  ],
                }),
              ],
            }),
          ],
        }),
    ),
  });

  const stepTables = MEETING_RUN_OF_SHOW.flatMap((step) => [
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 64, type: WidthType.PERCENTAGE },
              borders: gridBorder,
              shading: { type: ShadingType.CLEAR, fill: LIGHT_BG_HEX, color: 'auto' },
              margins: { top: 55, bottom: 55, left: 100, right: 80 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `${step.order}. ${step.title}`,
                      bold: true,
                      font: 'Times New Roman',
                      size: 19,
                      color: NAVY_HEX,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 36, type: WidthType.PERCENTAGE },
              borders: gridBorder,
              shading: { type: ShadingType.CLEAR, fill: LIGHT_BG_HEX, color: 'auto' },
              margins: { top: 55, bottom: 55, left: 60, right: 100 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: `${step.timeRange} (${step.minutes} dk) · ${step.lead}`,
                      bold: true,
                      font: 'Times New Roman',
                      size: 16,
                      color: '334155',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              columnSpan: 2,
              borders: gridBorder,
              margins: { top: 60, bottom: 60, left: 110, right: 110 },
              children: [
                ...step.keyPoints.map(
                  (kp) =>
                    new Paragraph({
                      spacing: { before: 15, after: 20 },
                      children: [
                        new TextRun({
                          text: `• ${kp}`,
                          font: 'Times New Roman',
                          size: 18,
                          color: '000000',
                        }),
                      ],
                    }),
                ),
                new Paragraph({
                  spacing: { before: 50, after: 0 },
                  children: [
                    new TextRun({
                      text: 'Maneno ya kusema: ',
                      bold: true,
                      italics: true,
                      font: 'Times New Roman',
                      size: 17,
                      color: '1E293B',
                    }),
                    new TextRun({
                      text: step.scriptSw,
                      italics: true,
                      font: 'Times New Roman',
                      size: 17,
                      color: '1E293B',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { before: 55, after: 30 }, children: [] }),
  ]);

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 640, right: 760, bottom: 680, left: 760, footer: 320 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `SIRI — Katibu Mkuu Mtendaji · ${WATUMISHI_KIT_META.dateShort}   |   Ukurasa `,
                    font: 'Times New Roman',
                    size: 16,
                    color: '64748B',
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], font: 'Times New Roman', size: 16, color: '64748B' }),
                  new TextRun({ text: ' kati ya ', font: 'Times New Roman', size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], font: 'Times New Roman', size: 16, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children: [
          headerTable,
          barTable,
          new Paragraph({ spacing: { before: 90, after: 40 }, children: [] }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: noBorder,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    borders: noBorder,
                    shading: { type: ShadingType.CLEAR, fill: NAVY_HEX, color: 'auto' },
                    margins: { top: 80, bottom: 80, left: 100, right: 100 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: WATUMISHI_KIT_META.guideTitle,
                            bold: true,
                            font: 'Times New Roman',
                            size: 21,
                            color: 'FFFFFF',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          new Paragraph({ spacing: { before: 70, after: 40 }, children: [] }),
          new Paragraph({
            spacing: { before: 20, after: 30 },
            children: [
              new TextRun({ text: 'Tarehe & Muda: ', bold: true, font: 'Times New Roman', size: 19 }),
              new TextRun({
                text: `${WATUMISHI_KIT_META.dateDisplay}, ${WATUMISHI_KIT_META.timeDisplay} | ${WATUMISHI_KIT_META.venue} | Kikomo: ${WATUMISHI_KIT_META.durationCap}`,
                font: 'Times New Roman',
                size: 19,
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 15, after: 80 },
            children: [
              new TextRun({ text: 'Taarifa ya Viongozi: ', bold: true, font: 'Times New Roman', size: 18 }),
              new TextRun({ text: WATUMISHI_KIT_META.absenceNote, font: 'Times New Roman', size: 18 }),
            ],
          }),
          new Paragraph({
            spacing: { before: 60, after: 50 },
            children: [
              new TextRun({
                text: '1. TAARIFA YA FEDHA — MICHANGO YA MASHINDANO YA MICHEZO (AJENDA 1)',
                bold: true,
                font: 'Times New Roman',
                size: 20,
                color: NAVY_HEX,
              }),
            ],
          }),
          financeTable,
          new Paragraph({
            spacing: { before: 120, after: 50 },
            children: [
              new TextRun({
                text: '2. MTIRIRIKO WA KIKAO NA MANENO YA KUZUNGUMZA (DAKIKA 90)',
                bold: true,
                font: 'Times New Roman',
                size: 20,
                color: NAVY_HEX,
              }),
            ],
          }),
          ...stepTables,
          new Paragraph({ spacing: { before: 100, after: 20 }, children: [] }),
          new Table({
            width: { size: 70, type: WidthType.PERCENTAGE },
            borders: { ...noBorder, insideHorizontal: noBorder.top, insideVertical: noBorder.top },
            rows: [
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    width: { size: 65, type: WidthType.PERCENTAGE },
                    borders: noBorder,
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({ text: 'Imetayarishwa na;', bold: true, font: 'Times New Roman', size: 19 }),
                        ],
                      }),
                      new Paragraph({
                        children: assets.sig
                          ? [
                              new ImageRun({
                                data: assets.sig.bytes,
                                transformation: fitDocxBox(assets.sig.width, assets.sig.height, 118, 34),
                                type: assets.sig.type,
                              }),
                            ]
                          : [],
                      }),
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: opts.signatoryLeader?.fullName || WATUMISHI_KIT_META.chairpersonName,
                            bold: true,
                            font: 'Times New Roman',
                            size: 19,
                          }),
                        ],
                      }),
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: 'Katibu Mkuu Mtendaji — UDOSO CNMS (SIRI)',
                            font: 'Times New Roman',
                            size: 17,
                            color: '334155',
                          }),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 35, type: WidthType.PERCENTAGE },
                    borders: noBorder,
                    verticalAlign: VerticalAlign.CENTER,
                    children: [
                      new Paragraph({
                        children: assets.stamp
                          ? [
                              new ImageRun({
                                data: assets.stamp.bytes,
                                transformation: fitDocxBox(assets.stamp.width, assets.stamp.height, 96, 96),
                                type: assets.stamp.type,
                              }),
                            ]
                          : [],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `Mwongozo_wa_Kikao_Watumishi_CNMS_24_12_2026.docx`);
}
