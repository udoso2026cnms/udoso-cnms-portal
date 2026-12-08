import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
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
import { OFFICIAL_HEADER_BAR_SEGMENTS } from '../data/cnmsConstants';
import type {
  BrandingConfig,
  MergedReportSection,
  ReportRow,
  ReportSignatoryInfo,
} from '../types/udoso';

export interface ReportExportPayload {
  officeHeaderLine: string;
  heading: string;
  sections: MergedReportSection[];
  signatories: ReportSignatoryInfo[];
  academicYear: string;
  branding: BrandingConfig;
  fileNameBase: string;
  isMerged: boolean;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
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

function normalizeHexNoHash(color: string | undefined, fallback: string): string {
  const clean = (color || '').replace('#', '').trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}

function hexToRgbTuple(color: string | undefined, fallback: [number, number, number]): [number, number, number] {
  const clean = (color || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export async function buildReportDocxBlob(payload: ReportExportPayload): Promise<Blob> {
  const {
    officeHeaderLine,
    heading,
    sections,
    signatories,
    academicYear,
    branding,
    isMerged,
  } = payload;

  const fitAspectBox = (
    natW: number,
    natH: number,
    maxW: number,
    maxH: number,
  ): { w: number; h: number } => {
    if (!natW || !natH) return { w: maxW, h: maxH };
    const ratio = Math.min(maxW / natW, maxH / natH);
    return {
      w: Math.max(1, Math.round(natW * ratio)),
      h: Math.max(1, Math.round(natH * ratio)),
    };
  };

  const loadImgDim = (dataUrl: string): Promise<{ w: number; h: number }> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
      img.onerror = () => resolve({ w: 1, h: 1 });
      img.src = dataUrl;
    });

  const udomBytes = branding.udomLogoDataUrl
    ? dataUrlToUint8Array(branding.udomLogoDataUrl)
    : null;
  const udosoBytes = branding.udosoLogoDataUrl
    ? dataUrlToUint8Array(branding.udosoLogoDataUrl)
    : null;

  const [udomNat, udosoNat] = await Promise.all([
    branding.udomLogoDataUrl ? loadImgDim(branding.udomLogoDataUrl) : Promise.resolve({ w: 1, h: 1 }),
    branding.udosoLogoDataUrl ? loadImgDim(branding.udosoLogoDataUrl) : Promise.resolve({ w: 1, h: 1 }),
  ]);
  const udomBox = fitAspectBox(udomNat.w, udomNat.h, 88, 88);
  const udosoBox = fitAspectBox(udosoNat.w, udosoNat.h, 96, 96);

  const noBorder = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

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
            width: { size: 19, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: noBorder,
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: udomBytes
                  ? [
                      new ImageRun({
                        data: udomBytes,
                        transformation: { width: udomBox.w, height: udomBox.h },
                        type: detectImageType(branding.udomLogoDataUrl || ''),
                      }),
                    ]
                  : [
                      new TextRun({
                        text: 'UDOM',
                        bold: true,
                        font: 'Times New Roman',
                        size: 22,
                      }),
                    ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 62, type: WidthType.PERCENTAGE },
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
                    font: 'Times New Roman',
                    size: 26,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 30 },
                children: [
                  new TextRun({
                    text: 'NDAKI YA SAYANSI ASILIA NA HISABATI',
                    bold: true,
                    font: 'Times New Roman',
                    size: 24,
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
                    font: 'Times New Roman',
                    size: 24,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 40 },
                children: [
                  new TextRun({
                    text: officeHeaderLine.toUpperCase(),
                    bold: true,
                    font: 'Times New Roman',
                    size: 24,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: `S.L.P 259, DODOMA  ${branding.footerContact}`,
                    font: 'Times New Roman',
                    size: 18,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 19, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: noBorder,
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: udosoBytes
                  ? [
                      new ImageRun({
                        data: udosoBytes,
                        transformation: { width: udosoBox.w, height: udosoBox.h },
                        type: detectImageType(branding.udosoLogoDataUrl || ''),
                      }),
                    ]
                  : [
                      new TextRun({
                        text: 'UDOSO',
                        bold: true,
                        font: 'Times New Roman',
                        size: 22,
                      }),
                    ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const barColors = branding.headerBarColors;
  const barWidthPct = Math.max(50, Math.min(100, branding.headerBarWidthPct || 92));
  const barHeightLine = Math.max(40, Math.min(140, Math.round((branding.headerBarHeightPx || 3) * 18)));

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

  const children: Array<Paragraph | Table> = [
    headerTable,
    dividerBarTable,
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 240, after: 240 },
      children: [
        new TextRun({
          text: heading.toUpperCase(),
          bold: true,
          font: 'Times New Roman',
          size: 24,
        }),
      ],
    }),
  ];

  const cellBorder = {
    top: { style: BorderStyle.SINGLE, size: 6, color: '0F172A' },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: '0F172A' },
    left: { style: BorderStyle.SINGLE, size: 6, color: '0F172A' },
    right: { style: BorderStyle.SINGLE, size: 6, color: '0F172A' },
  };

  sections.forEach((sec, secIndex) => {
    if (isMerged || sections.length > 1) {
      children.push(
        new Paragraph({
          spacing: { before: secIndex === 0 ? 120 : 280, after: 120 },
          children: [
            new TextRun({
              text: `${sec.officeOrder}. ${sec.sectionTitle.toUpperCase()}`,
              bold: true,
              font: 'Times New Roman',
              size: 24,
            }),
          ],
        }),
      );
    }

    const tableRows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: [
          { text: 'S/N', pct: 7 },
          { text: 'TAREHE', pct: 15 },
          { text: 'TUKIO', pct: 24 },
          { text: 'UTEKELEZAJI', pct: 39 },
          { text: 'HATUA', pct: 15 },
        ].map(
          (col) =>
            new TableCell({
              width: { size: col.pct, type: WidthType.PERCENTAGE },
              borders: cellBorder,
              shading: { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' },
              children: [
                new Paragraph({
                  alignment: col.text === 'S/N' ? AlignmentType.CENTER : AlignmentType.LEFT,
                  spacing: { before: 60, after: 60 },
                  children: [
                    new TextRun({
                      text: col.text,
                      bold: true,
                      font: 'Times New Roman',
                      size: 22,
                    }),
                  ],
                }),
              ],
            }),
        ),
      }),
    ];

    sec.rows.forEach((r: ReportRow, idx: number) => {
      const vals = [
        String(r.sn || idx + 1),
        r.tarehe,
        r.tukio,
        r.utekelezaji,
        r.hatua,
      ];
      const widths = [7, 15, 24, 39, 15];

      tableRows.push(
        new TableRow({
          cantSplit: true,
          children: vals.map(
            (val, cIdx) =>
              new TableCell({
                width: { size: widths[cIdx], type: WidthType.PERCENTAGE },
                borders: cellBorder,
                children: [
                  new Paragraph({
                    alignment: cIdx === 0 ? AlignmentType.CENTER : AlignmentType.LEFT,
                    spacing: { before: 60, after: 60 },
                    children: [
                      new TextRun({
                        text: val || '-',
                        font: 'Times New Roman',
                        size: 22,
                      }),
                    ],
                  }),
                ],
              }),
          ),
        }),
      );
    });

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: tableRows,
      }),
    );
  });

  // Official Attribution Footer (NO signatures, NO stamps per user requirement)
  children.push(
    new Paragraph({
      spacing: { before: 360, after: 80 },
      children: [
        new TextRun({
          text: isMerged ? 'IMEANDALIWA NA:' : 'Imeandaliwa na,',
          bold: true,
          font: 'Times New Roman',
          size: 24,
        }),
      ],
    }),
  );

  signatories.forEach((sig) => {
    children.push(
      new Paragraph({
        spacing: { before: 80, after: 20 },
        children: [
          new TextRun({
            text: isMerged ? sig.fullName.toUpperCase() : sig.fullName,
            bold: true,
            font: 'Times New Roman',
            size: 24,
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 20 },
        children: [
          new TextRun({
            text: isMerged ? sig.title.toUpperCase() : sig.title,
            bold: isMerged,
            font: 'Times New Roman',
            size: 24,
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: `UDOSO CNMS ${academicYear}`,
            bold: true,
            font: 'Times New Roman',
            size: 24,
          }),
        ],
      }),
    );
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 900, right: 900, bottom: 900, left: 900 },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function exportReportToDocx(payload: ReportExportPayload): Promise<void> {
  const blob = await buildReportDocxBlob(payload);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${payload.fileNameBase}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildReportPdfBlob(payload: ReportExportPayload): Blob {
  const {
    officeHeaderLine,
    heading,
    sections,
    signatories,
    academicYear,
    branding,
    isMerged,
  } = payload;

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  let y = 14;

  // Header Logos (Larger, aspect-preserved; square UDOSO emblem on the right)
  const fitPdfBox = (dataUrl: string, maxMm: number): { w: number; h: number } => {
    try {
      const props = pdf.getImageProperties(dataUrl);
      if (props?.width && props?.height) {
        const ratio = Math.min(maxMm / props.width, maxMm / props.height);
        return { w: props.width * ratio, h: props.height * ratio };
      }
    } catch {
      // fallback to square box
    }
    return { w: maxMm, h: maxMm };
  };

  if (branding.udomLogoDataUrl) {
    try {
      const udomBoxMm = fitPdfBox(branding.udomLogoDataUrl, 26);
      pdf.addImage(
        branding.udomLogoDataUrl,
        detectImageType(branding.udomLogoDataUrl).toUpperCase(),
        marginX + 4,
        y + (26 - udomBoxMm.h) / 2,
        udomBoxMm.w,
        udomBoxMm.h,
      );
    } catch {
      // ignore if unsupported format
    }
  }
  if (branding.udosoLogoDataUrl) {
    try {
      const udosoBoxMm = fitPdfBox(branding.udosoLogoDataUrl, 29);
      pdf.addImage(
        branding.udosoLogoDataUrl,
        detectImageType(branding.udosoLogoDataUrl).toUpperCase(),
        pageWidth - marginX - 4 - udosoBoxMm.w,
        y + (26 - udosoBoxMm.h) / 2,
        udosoBoxMm.w,
        udosoBoxMm.h,
      );
    } catch {
      // ignore
    }
  }

  pdf.setFont('times', 'bold');
  pdf.setTextColor(0, 0, 0);
  pdf.setFontSize(12);
  pdf.text('CHUO KIKUU CHA DODOMA', pageWidth / 2, y + 4.5, { align: 'center' });
  pdf.setFontSize(10.5);
  pdf.text('NDAKI YA SAYANSI ASILIA NA HISABATI', pageWidth / 2, y + 9.5, {
    align: 'center',
  });
  pdf.text('SERIKALI YA WANAFUNZI (UDOSO)', pageWidth / 2, y + 14.5, {
    align: 'center',
  });
  pdf.text(officeHeaderLine.toUpperCase(), pageWidth / 2, y + 19.5, {
    align: 'center',
  });

  pdf.setFont('times', 'normal');
  pdf.setFontSize(8.5);
  pdf.text(
    `S.L.P 259, DODOMA  ${branding.footerContact}`,
    pageWidth / 2,
    y + 24.5,
    { align: 'center' },
  );

  // Single Sleek 5-Color Horizontal Divider Bar (Lighter Blue -> Black -> Golden Amber -> Black -> Lighter Blue)
  const pdfDefaultRgbs: [number, number, number][] = [
    [59, 130, 246],
    [30, 41, 59],
    [245, 158, 11],
    [30, 41, 59],
    [59, 130, 246],
  ];
  const barWidthRatio = Math.max(0.5, Math.min(1, (branding.headerBarWidthPct || 92) / 100));
  const barTotalWidth = contentWidth * barWidthRatio;
  const barHeightMm = Math.max(0.5, Math.min(2.8, (branding.headerBarHeightPx || 3) * 0.34));
  let barX = marginX + (contentWidth - barTotalWidth) / 2;

  OFFICIAL_HEADER_BAR_SEGMENTS.forEach((seg, idx) => {
    const segW = (barTotalWidth * seg.pct) / 100;
    const rgb = hexToRgbTuple(branding.headerBarColors?.[idx], pdfDefaultRgbs[idx]);
    pdf.setFillColor(rgb[0], rgb[1], rgb[2]);
    pdf.rect(barX, y + 27.5, segW, barHeightMm, 'F');
    barX += segW;
  });

  y += 35;

  // Main Report Heading
  pdf.setFont('times', 'bold');
  pdf.setFontSize(11);
  const headingLines = pdf.splitTextToSize(heading.toUpperCase(), contentWidth);
  pdf.text(headingLines, pageWidth / 2, y, { align: 'center' });
  y += headingLines.length * 5.2 + 4;

  // Table Columns: S/N (11), TAREHE (26), TUKIO (44), UTEKELEZAJI (73), HATUA (28) = 182mm
  const colWidths = [11, 26, 44, 73, 28];
  const colHeaders = ['S/N', 'TAREHE', 'TUKIO', 'UTEKELEZAJI', 'HATUA'];
  const lineH = 4.4;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 16) {
      pdf.addPage();
      y = 16;
      return true;
    }
    return false;
  };

  const drawTableHeader = () => {
    ensureSpace(10);
    let cx = marginX;
    colHeaders.forEach((h, idx) => {
      pdf.setFillColor(241, 245, 249);
      pdf.setDrawColor(15, 23, 42);
      pdf.setLineWidth(0.25);
      pdf.rect(cx, y, colWidths[idx], 8, 'FD');
      pdf.setFont('times', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(0, 0, 0);
      pdf.text(h, cx + (idx === 0 ? colWidths[idx] / 2 : 2), y + 5.3, {
        align: idx === 0 ? 'center' : 'left',
      });
      cx += colWidths[idx];
    });
    y += 8;
  };

  sections.forEach((sec, secIdx) => {
    if (isMerged || sections.length > 1) {
      ensureSpace(18);
      if (secIdx > 0) y += 4;
      pdf.setFont('times', 'bold');
      pdf.setFontSize(11);
      pdf.setTextColor(0, 0, 0);
      pdf.text(`${sec.officeOrder}. ${sec.sectionTitle.toUpperCase()}`, marginX, y);
      y += 5;
    }

    drawTableHeader();

    sec.rows.forEach((r, rowIdx) => {
      pdf.setFont('times', 'normal');
      pdf.setFontSize(9.5);
      const cells = [
        String(r.sn || rowIdx + 1),
        r.tarehe || '-',
        r.tukio || '-',
        r.utekelezaji || '-',
        r.hatua || '-',
      ];

      const wrappedCells = cells.map((txt, idx) =>
        pdf.splitTextToSize(txt, colWidths[idx] - 3.5),
      );
      const maxLines = Math.max(...wrappedCells.map((lines) => lines.length), 1);
      const rowHeight = maxLines * lineH + 4;

      if (y + rowHeight > pageHeight - 16) {
        pdf.addPage();
        y = 16;
        drawTableHeader();
      }

      let cx = marginX;
      pdf.setDrawColor(15, 23, 42);
      pdf.setLineWidth(0.2);
      pdf.setFont('times', 'normal');
      pdf.setFontSize(9.5);
      pdf.setTextColor(0, 0, 0);

      wrappedCells.forEach((lines, idx) => {
        pdf.rect(cx, y, colWidths[idx], rowHeight, 'S');
        if (idx === 0) {
          pdf.text(lines, cx + colWidths[idx] / 2, y + 4.8, { align: 'center' });
        } else {
          pdf.text(lines, cx + 1.8, y + 4.8);
        }
        cx += colWidths[idx];
      });

      y += rowHeight;
    });

    y += 4;
  });

  // Final Signatories Block (NO signatures, NO stamps)
  ensureSpace(14 + signatories.length * 18);
  y += 6;
  pdf.setFont('times', 'bold');
  pdf.setFontSize(11);
  pdf.text(isMerged ? 'IMEANDALIWA NA:' : 'Imeandaliwa na,', marginX, y);
  y += 7;

  signatories.forEach((sig) => {
    ensureSpace(18);
    pdf.setFont('times', 'bold');
    pdf.setFontSize(11);
    pdf.text(isMerged ? sig.fullName.toUpperCase() : sig.fullName, marginX, y);
    y += 5;
    pdf.setFont('times', isMerged ? 'bold' : 'normal');
    pdf.text(isMerged ? sig.title.toUpperCase() : sig.title, marginX, y);
    y += 5;
    pdf.setFont('times', 'bold');
    pdf.text(`UDOSO CNMS ${academicYear}`, marginX, y);
    y += 8;
  });

  return pdf.output('blob');
}

export function exportReportToPdf(payload: ReportExportPayload): void {
  const blob = buildReportPdfBlob(payload);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${payload.fileNameBase}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
