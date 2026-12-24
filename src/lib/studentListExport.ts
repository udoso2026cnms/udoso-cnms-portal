import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  PageNumber,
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
  CNMS_SURVEY_DATE_TEXT,
  CNMS_SURVEY_FORM_TITLE,
  type StudentYearListDoc,
} from '../data/cnmsSurveyStudents2026';
import type { BrandingConfig, LeaderProfile } from '../types/udoso';

export interface StudentListExportOptions {
  yearList: StudentYearListDoc;
  branding: BrandingConfig;
  signatoryLeader?: LeaderProfile;
  signatureDataUrl?: string;
  officeStampDataUrl?: string;
  footerQrDataUrl?: string;
  dateText?: string;
}

interface RasterImage {
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
  type: 'png' | 'jpg';
}

function normalizeHexNoHash(color: string | undefined, fallback: string): string {
  const clean = (color || '').replace('#', '').trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHexNoHash(hex, '0B1F3A');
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

async function resolveRasterImage(src: string | undefined, scale = 3): Promise<RasterImage | null> {
  if (!src) return null;

  // Handle local /assets/... or relative URLs by fetching as data URL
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

  if (!dataUrl.startsWith('data:image/svg+xml')) {
    const bytes = dataUrlToUint8Array(dataUrl);
    if (!bytes) return null;
    const dim = await loadImageSize(dataUrl);
    return {
      dataUrl,
      bytes,
      width: dim.w,
      height: dim.h,
      type: detectImageType(dataUrl),
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = Math.max(48, Math.round((img.naturalWidth || 120) * scale));
      const h = Math.max(48, Math.round((img.naturalHeight || 120) * scale));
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
      const pngUrl = canvas.toDataURL('image/png');
      const bytes = dataUrlToUint8Array(pngUrl);
      if (!bytes) {
        resolve(null);
        return;
      }
      resolve({
        dataUrl: pngUrl,
        bytes,
        width: img.naturalWidth || 120,
        height: img.naturalHeight || 120,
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
    w: Math.max(1, Math.round(natW * ratio * 10) / 10),
    h: Math.max(1, Math.round(natH * ratio * 10) / 10),
  };
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Generates a crisp, multi-page official A4 PDF using vector jsPDF typography
 * with real UDOM/UDOSO emblems, repeating table headers, Katibu Mkuu Mtendaji
 * signature, official stamp, and page numbering.
 */
export async function exportYearListPdf(opts: StudentListExportOptions): Promise<void> {
  const {
    yearList,
    branding,
    signatoryLeader,
    signatureDataUrl,
    officeStampDataUrl,
    footerQrDataUrl,
    dateText = CNMS_SURVEY_DATE_TEXT,
  } = opts;

  const [udomImg, udosoImg, sigImg, stampImg, qrImg] = await Promise.all([
    resolveRasterImage(branding.udomLogoDataUrl),
    resolveRasterImage(branding.udosoLogoDataUrl),
    resolveRasterImage(signatureDataUrl),
    resolveRasterImage(officeStampDataUrl),
    resolveRasterImage(footerQrDataUrl),
  ]);

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const marginX = 16;
  const contentW = pageW - marginX * 2;
  const topY = 14;
  const footerTopY = pageH - 22;
  const maxBodyY = footerTopY - 4;

  const barColors =
    branding.headerBarColors && branding.headerBarColors.length === 5
      ? branding.headerBarColors
      : DEFAULT_HEADER_BAR_COLORS;

  const drawDividerBar = (y: number) => {
    const barW = contentW * 0.96;
    const startX = (pageW - barW) / 2;
    const totalSeg = OFFICIAL_HEADER_BAR_SEGMENTS.reduce((acc, s) => acc + s.pct, 0);
    let curX = startX;
    OFFICIAL_HEADER_BAR_SEGMENTS.forEach((seg, idx) => {
      const segW = (seg.pct / totalSeg) * barW;
      const [r, g, b] = hexToRgb(barColors[idx] || seg.color);
      pdf.setFillColor(r, g, b);
      pdf.rect(curX, y, segW, 1.1, 'F');
      curX += segW;
    });
  };

  const drawFirstPageHeader = (): number => {
    let y = topY;
    const logoMax = 21;
    if (udomImg) {
      const b = fitAspectBox(udomImg.width, udomImg.height, logoMax, logoMax);
      pdf.addImage(
        udomImg.dataUrl,
        udomImg.type === 'jpg' ? 'JPEG' : 'PNG',
        marginX + (logoMax - b.w) / 2,
        y + (logoMax - b.h) / 2,
        b.w,
        b.h,
      );
    }
    if (udosoImg) {
      const b = fitAspectBox(udosoImg.width, udosoImg.height, logoMax, logoMax);
      pdf.addImage(
        udosoImg.dataUrl,
        udosoImg.type === 'jpg' ? 'JPEG' : 'PNG',
        pageW - marginX - logoMax + (logoMax - b.w) / 2,
        y + (logoMax - b.h) / 2,
        b.w,
        b.h,
      );
    }

    pdf.setTextColor(0, 0, 0);
    pdf.setFont('times', 'bold');
    pdf.setFontSize(13.5);
    pdf.text('CHUO KIKUU CHA DODOMA', pageW / 2, y + 6.5, { align: 'center' });
    pdf.setFontSize(11.5);
    pdf.text('SERIKALI YA WANAFUNZI (UDOSO)', pageW / 2, y + 12.2, { align: 'center' });
    pdf.setFontSize(10.5);
    pdf.text('OFISI YA GAVANA CNMS', pageW / 2, y + 17.5, { align: 'center' });

    y += 23.5;
    drawDividerBar(y);
    y += 6.5;

    // Date line
    pdf.setFont('times', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`Tarehe: ${dateText}`, pageW - marginX, y, { align: 'right' });
    y += 7;

    // Document Title
    pdf.setFont('times', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(11, 31, 58);
    const titleLines = pdf.splitTextToSize(yearList.documentTitle, contentW);
    pdf.text(titleLines, pageW / 2, y, { align: 'center' });
    y += titleLines.length * 5.2 + 1.5;

    pdf.setFont('times', 'italic');
    pdf.setFontSize(9.5);
    pdf.setTextColor(51, 65, 85);
    pdf.text(
      `Orodha rasmi ya wanafunzi waliojaza fomu ya ${CNMS_SURVEY_FORM_TITLE} (Jumla: ${yearList.totalStudents})`,
      pageW / 2,
      y,
      { align: 'center' },
    );
    y += 7;
    return y;
  };

  const drawContinuationHeader = (): number => {
    pdf.setFont('times', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(11, 31, 58);
    pdf.text(yearList.documentTitle, marginX, topY + 2);
    pdf.setDrawColor(11, 31, 58);
    pdf.setLineWidth(0.35);
    pdf.line(marginX, topY + 4, pageW - marginX, topY + 4);
    return topY + 9;
  };

  const drawTableHeader = (y: number, col1Label: string, col2Label: string): number => {
    const rowH = 6.8;
    const col1W = 18;
    pdf.setFillColor(11, 31, 58);
    pdf.rect(marginX, y, contentW, rowH, 'F');
    pdf.setDrawColor(11, 31, 58);
    pdf.setLineWidth(0.2);
    pdf.rect(marginX, y, col1W, rowH, 'S');
    pdf.rect(marginX + col1W, y, contentW - col1W, rowH, 'S');

    pdf.setFont('times', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(255, 255, 255);
    pdf.text(col1Label, marginX + col1W / 2, y + 4.6, { align: 'center' });
    pdf.text(col2Label, marginX + col1W + 3, y + 4.6);
    return y + rowH;
  };

  let curY = drawFirstPageHeader();

  // Summary Table by Program
  pdf.setFont('times', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(11, 31, 58);
  pdf.text(`MUHTASARI WA IDADI KWA PROGRAMU — ${yearList.labelSw}`, marginX, curY);
  curY += 3;

  const sumProgW = contentW - 30;
  const sumRowH = 6.0;
  // Summary Header
  pdf.setFillColor(11, 31, 58);
  pdf.rect(marginX, curY, contentW, 6.8, 'F');
  pdf.setFont('times', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text('Na.', marginX + 7, curY + 4.6, { align: 'center' });
  pdf.text('Programu', marginX + 16, curY + 4.6);
  pdf.text('Idadi', pageW - marginX - 15, curY + 4.6, { align: 'center' });
  curY += 6.8;

  yearList.programs.forEach((grp, idx) => {
    if (curY + sumRowH > maxBodyY) {
      pdf.addPage();
      curY = drawContinuationHeader();
    }
    if (idx % 2 === 1) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(marginX, curY, contentW, sumRowH, 'F');
    }
    pdf.setDrawColor(203, 213, 225);
    pdf.setLineWidth(0.18);
    pdf.rect(marginX, curY, 14, sumRowH, 'S');
    pdf.rect(marginX + 14, curY, sumProgW - 14, sumRowH, 'S');
    pdf.rect(pageW - marginX - 30, curY, 30, sumRowH, 'S');

    pdf.setFont('times', 'normal');
    pdf.setFontSize(9.3);
    pdf.setTextColor(15, 23, 42);
    pdf.text(String(idx + 1), marginX + 7, curY + 4.2, { align: 'center' });
    pdf.text(grp.program, marginX + 16, curY + 4.2);
    pdf.setFont('times', 'bold');
    pdf.text(String(grp.students.length), pageW - marginX - 15, curY + 4.2, {
      align: 'center',
    });
    curY += sumRowH;
  });

  // Grand total row
  pdf.setFillColor(226, 232, 240);
  pdf.rect(marginX, curY, contentW, 6.8, 'F');
  pdf.setDrawColor(100, 116, 139);
  pdf.setLineWidth(0.25);
  pdf.rect(marginX, curY, contentW - 30, 6.8, 'S');
  pdf.rect(pageW - marginX - 30, curY, 30, 6.8, 'S');
  pdf.setFont('times', 'bold');
  pdf.setFontSize(9.6);
  pdf.setTextColor(11, 31, 58);
  pdf.text(`JUMLA KUU — ${yearList.labelSw}`, marginX + 16, curY + 4.6);
  pdf.text(String(yearList.totalStudents), pageW - marginX - 15, curY + 4.6, {
    align: 'center',
  });
  curY += 13;

  // Individual Program Student Tables
  const rowH = 5.9;
  const col1W = 18;
  yearList.programs.forEach((grp, pIdx) => {
    // Prevent orphaned heading: require heading + header + at least 2 student rows
    if (curY + 8 + 6.8 + rowH * Math.min(2, grp.students.length) > maxBodyY) {
      pdf.addPage();
      curY = drawContinuationHeader();
    }

    pdf.setFont('times', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(11, 31, 58);
    pdf.text(
      `${pIdx + 1}. ${grp.program.toUpperCase()} (${grp.students.length})`,
      marginX,
      curY,
    );
    curY += 2.6;

    curY = drawTableHeader(curY, 'Na.', 'Jina Kamili');

    grp.students.forEach((studentName, sIdx) => {
      if (curY + rowH > maxBodyY) {
        pdf.addPage();
        curY = drawContinuationHeader();
        pdf.setFont('times', 'italic');
        pdf.setFontSize(8.8);
        pdf.setTextColor(71, 85, 105);
        pdf.text(`${grp.program} (inaendelea...)`, marginX, curY);
        curY += 2.5;
        curY = drawTableHeader(curY, 'Na.', 'Jina Kamili');
      }

      if (sIdx % 2 === 1) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(marginX, curY, contentW, rowH, 'F');
      }
      pdf.setDrawColor(203, 213, 225);
      pdf.setLineWidth(0.16);
      pdf.rect(marginX, curY, col1W, rowH, 'S');
      pdf.rect(marginX + col1W, curY, contentW - col1W, rowH, 'S');

      pdf.setFont('times', 'bold');
      pdf.setFontSize(9.2);
      pdf.setTextColor(30, 41, 59);
      pdf.text(String(sIdx + 1), marginX + col1W / 2, curY + 4.1, { align: 'center' });

      pdf.setFont('times', 'normal');
      pdf.setFontSize(9.4);
      pdf.setTextColor(0, 0, 0);
      pdf.text(studentName, marginX + col1W + 3, curY + 4.1);
      curY += rowH;
    });

    curY += 7.5;
  });

  // Official Signatory Block (kept together on the same page!)
  const sigBlockHeight = 52;
  if (curY + sigBlockHeight > maxBodyY) {
    pdf.addPage();
    curY = drawContinuationHeader() + 6;
  } else {
    curY += 4;
  }

  const signerName = (signatoryLeader?.fullName || 'MICHAEL FABIAN JIBULIKA').toUpperCase();
  const signerTitle = (signatoryLeader?.title || 'KATIBU MKUU MTENDAJI').toUpperCase();

  pdf.setFont('times', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(0, 0, 0);
  pdf.text('Imetolewa na;', marginX, curY);
  curY += 7;

  const sigCenterX = marginX + 46;
  pdf.setFont('times', 'bold');
  pdf.setFontSize(10.2);
  pdf.setTextColor(0, 0, 0);
  pdf.text(signerName, sigCenterX, curY, { align: 'center' });
  curY += 2.5;

  // Signature image above line
  if (sigImg) {
    const sb = fitAspectBox(sigImg.width, sigImg.height, 48, 15);
    pdf.addImage(
      sigImg.dataUrl,
      sigImg.type === 'jpg' ? 'JPEG' : 'PNG',
      sigCenterX - sb.w / 2,
      curY + (15 - sb.h),
      sb.w,
      sb.h,
    );
  }
  const lineY = curY + 15.5;
  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(0.35);
  pdf.line(sigCenterX - 28, lineY, sigCenterX + 28, lineY);

  // Official stamp beside signature
  if (stampImg) {
    const stb = fitAspectBox(stampImg.width, stampImg.height, 34, 34);
    pdf.addImage(
      stampImg.dataUrl,
      stampImg.type === 'jpg' ? 'JPEG' : 'PNG',
      marginX + 86,
      curY - 8,
      stb.w,
      stb.h,
    );
  }

  pdf.setFont('times', 'bold');
  pdf.setFontSize(9.8);
  pdf.text(signerTitle, sigCenterX, lineY + 4.8, { align: 'center' });
  pdf.setFontSize(9.2);
  pdf.text(`UDOSO CNMS ${branding.academicYear}`, sigCenterX, lineY + 9.2, {
    align: 'center',
  });

  // Stamp official footer + page numbers onto EVERY page
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    pdf.setPage(p);
    pdf.setDrawColor(11, 31, 58);
    pdf.setLineWidth(0.3);
    pdf.line(marginX, footerTopY, pageW - marginX, footerTopY);

    if (qrImg) {
      const qb = fitAspectBox(qrImg.width, qrImg.height, 14, 14);
      pdf.addImage(
        qrImg.dataUrl,
        qrImg.type === 'jpg' ? 'JPEG' : 'PNG',
        pageW - marginX - qb.w,
        footerTopY + 1.8,
        qb.w,
        qb.h,
      );
    }

    const textCenterX = qrImg ? (marginX + (pageW - marginX - 18)) / 2 : pageW / 2;
    pdf.setFont('times', 'normal');
    pdf.setFontSize(7.8);
    pdf.setTextColor(30, 41, 59);
    pdf.text(branding.footerLine1, textCenterX, footerTopY + 4.2, { align: 'center' });
    pdf.text(branding.footerLine2, textCenterX, footerTopY + 7.7, { align: 'center' });
    pdf.text(branding.footerContact, textCenterX, footerTopY + 11.2, { align: 'center' });

    pdf.setFont('times', 'bold');
    pdf.setFontSize(7.8);
    pdf.setTextColor(11, 31, 58);
    pdf.text(`Ukurasa ${p} kati ya ${totalPages}`, textCenterX, footerTopY + 15.2, {
      align: 'center',
    });
  }

  pdf.save(`${yearList.fileSlug}.pdf`);
}

/**
 * Generates a native editable Microsoft Word (.docx) document with official
 * UDOSO letterhead, summary table, per-program student tables with repeating
 * headers, Katibu Mkuu Mtendaji signature, official stamp, and page numbers.
 */
export async function exportYearListDocx(opts: StudentListExportOptions): Promise<void> {
  const {
    yearList,
    branding,
    signatoryLeader,
    signatureDataUrl,
    officeStampDataUrl,
    footerQrDataUrl,
    dateText = CNMS_SURVEY_DATE_TEXT,
  } = opts;

  const [udomImg, udosoImg, sigImg, stampImg, qrImg] = await Promise.all([
    resolveRasterImage(branding.udomLogoDataUrl),
    resolveRasterImage(branding.udosoLogoDataUrl),
    resolveRasterImage(signatureDataUrl),
    resolveRasterImage(officeStampDataUrl),
    resolveRasterImage(footerQrDataUrl),
  ]);

  const baseFont = 'Times New Roman';
  const noBorder = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };
  const gridBorder = {
    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  };
  const navyBorder = {
    top: { style: BorderStyle.SINGLE, size: 6, color: '0B1F3A' },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: '0B1F3A' },
    left: { style: BorderStyle.SINGLE, size: 6, color: '0B1F3A' },
    right: { style: BorderStyle.SINGLE, size: 6, color: '0B1F3A' },
  };
  const noTableBorders = {
    top: noBorder.top,
    bottom: noBorder.bottom,
    left: noBorder.left,
    right: noBorder.right,
    insideHorizontal: noBorder.top,
    insideVertical: noBorder.top,
  };

  const udomBox = udomImg ? fitAspectBox(udomImg.width, udomImg.height, 66, 66) : { w: 66, h: 66 };
  const udosoBox = udosoImg
    ? fitAspectBox(udosoImg.width, udosoImg.height, 68, 68)
    : { w: 68, h: 68 };

  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noTableBorders,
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
                    color: '000000',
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
                    size: 24,
                    color: '000000',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'OFISI YA GAVANA CNMS',
                    bold: true,
                    font: baseFont,
                    size: 22,
                    color: '000000',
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

  const barColors =
    branding.headerBarColors && branding.headerBarColors.length === 5
      ? branding.headerBarColors
      : DEFAULT_HEADER_BAR_COLORS;
  const totalSegPct = OFFICIAL_HEADER_BAR_SEGMENTS.reduce((acc, s) => acc + s.pct, 0);

  const dividerBarTable = new Table({
    width: { size: 96, type: WidthType.PERCENTAGE },
    alignment: AlignmentType.CENTER,
    borders: noTableBorders,
    rows: [
      new TableRow({
        children: OFFICIAL_HEADER_BAR_SEGMENTS.map((seg, idx) => {
          const hex = normalizeHexNoHash(barColors[idx] || seg.color, '0B1F3A');
          const pct = Math.round((seg.pct / totalSegPct) * 100);
          return new TableCell({
            width: { size: pct, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: hex },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 24, color: hex },
              bottom: noBorder.bottom,
              left: noBorder.left,
              right: noBorder.right,
            },
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
            children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: [] })],
          });
        }),
      }),
    ],
  });

  const docChildren: Array<Paragraph | Table> = [
    headerTable,
    new Paragraph({ spacing: { before: 80, after: 40 }, children: [] }),
    dividerBarTable,
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 140, after: 80 },
      children: [
        new TextRun({
          text: `Tarehe: ${dateText}`,
          bold: true,
          font: baseFont,
          size: 20,
          color: '000000',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 60, after: 40 },
      children: [
        new TextRun({
          text: yearList.documentTitle,
          bold: true,
          font: baseFont,
          size: 24,
          color: '0B1F3A',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 180 },
      children: [
        new TextRun({
          text: `Orodha rasmi ya wanafunzi waliojaza fomu ya ${CNMS_SURVEY_FORM_TITLE} (Jumla: ${yearList.totalStudents})`,
          italics: true,
          font: baseFont,
          size: 19,
          color: '334155',
        }),
      ],
    }),
    new Paragraph({
      keepNext: true,
      spacing: { before: 80, after: 80 },
      children: [
        new TextRun({
          text: `MUHTASARI WA IDADI KWA PROGRAMU — ${yearList.labelSw}`,
          bold: true,
          font: baseFont,
          size: 21,
          color: '0B1F3A',
        }),
      ],
    }),
  ];

  // Summary Table
  docChildren.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 10, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: '0B1F3A' },
              borders: navyBorder,
              margins: { top: 65, bottom: 65, left: 80, right: 80 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({ text: 'Na.', bold: true, font: baseFont, size: 19, color: 'FFFFFF' }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 74, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: '0B1F3A' },
              borders: navyBorder,
              margins: { top: 65, bottom: 65, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: 'Programu',
                      bold: true,
                      font: baseFont,
                      size: 19,
                      color: 'FFFFFF',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 16, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: '0B1F3A' },
              borders: navyBorder,
              margins: { top: 65, bottom: 65, left: 80, right: 80 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: 'Idadi',
                      bold: true,
                      font: baseFont,
                      size: 19,
                      color: 'FFFFFF',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        ...yearList.programs.map(
          (grp, idx) =>
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  width: { size: 10, type: WidthType.PERCENTAGE },
                  shading: idx % 2 === 1 ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' } : undefined,
                  borders: gridBorder,
                  margins: { top: 50, bottom: 50, left: 80, right: 80 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [
                        new TextRun({ text: String(idx + 1), font: baseFont, size: 19, color: '0F172A' }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 74, type: WidthType.PERCENTAGE },
                  shading: idx % 2 === 1 ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' } : undefined,
                  borders: gridBorder,
                  margins: { top: 50, bottom: 50, left: 100, right: 100 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({ text: grp.program, font: baseFont, size: 19, color: '000000' }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 16, type: WidthType.PERCENTAGE },
                  shading: idx % 2 === 1 ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' } : undefined,
                  borders: gridBorder,
                  margins: { top: 50, bottom: 50, left: 80, right: 80 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [
                        new TextRun({
                          text: String(grp.students.length),
                          bold: true,
                          font: baseFont,
                          size: 19,
                          color: '000000',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
        ),
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              columnSpan: 2,
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'E2E8F0' },
              borders: gridBorder,
              margins: { top: 65, bottom: 65, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `JUMLA KUU — ${yearList.labelSw}`,
                      bold: true,
                      font: baseFont,
                      size: 20,
                      color: '0B1F3A',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'E2E8F0' },
              borders: gridBorder,
              margins: { top: 65, bottom: 65, left: 80, right: 80 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: String(yearList.totalStudents),
                      bold: true,
                      font: baseFont,
                      size: 20,
                      color: '0B1F3A',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  );

  // Program-by-Program Tables
  yearList.programs.forEach((grp, pIdx) => {
    docChildren.push(
      new Paragraph({
        keepNext: true,
        spacing: { before: 220, after: 70 },
        children: [
          new TextRun({
            text: `${pIdx + 1}. ${grp.program.toUpperCase()} (${grp.students.length})`,
            bold: true,
            font: baseFont,
            size: 21,
            color: '0B1F3A',
          }),
        ],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 11, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, color: 'auto', fill: '0B1F3A' },
                borders: navyBorder,
                margins: { top: 60, bottom: 60, left: 80, right: 80 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: 'Na.',
                        bold: true,
                        font: baseFont,
                        size: 19,
                        color: 'FFFFFF',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 89, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, color: 'auto', fill: '0B1F3A' },
                borders: navyBorder,
                margins: { top: 60, bottom: 60, left: 110, right: 110 },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: 'Jina Kamili',
                        bold: true,
                        font: baseFont,
                        size: 19,
                        color: 'FFFFFF',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          ...grp.students.map(
            (studentName, sIdx) =>
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    width: { size: 11, type: WidthType.PERCENTAGE },
                    shading:
                      sIdx % 2 === 1
                        ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' }
                        : undefined,
                    borders: gridBorder,
                    margins: { top: 48, bottom: 48, left: 80, right: 80 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: String(sIdx + 1),
                            bold: true,
                            font: baseFont,
                            size: 19,
                            color: '1E293B',
                          }),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 89, type: WidthType.PERCENTAGE },
                    shading:
                      sIdx % 2 === 1
                        ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' }
                        : undefined,
                    borders: gridBorder,
                    margins: { top: 48, bottom: 48, left: 110, right: 110 },
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: studentName,
                            font: baseFont,
                            size: 19,
                            color: '000000',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
          ),
        ],
      }),
    );
  });

  // Official Signatory Block
  const signerName = (signatoryLeader?.fullName || 'MICHAEL FABIAN JIBULIKA').toUpperCase();
  const signerTitle = (signatoryLeader?.title || 'KATIBU MKUU MTENDAJI').toUpperCase();
  const sigBox = sigImg ? fitAspectBox(sigImg.width, sigImg.height, 145, 42) : null;
  const stampBox = stampImg ? fitAspectBox(stampImg.width, stampImg.height, 110, 110) : null;

  docChildren.push(
    new Paragraph({
      keepNext: true,
      spacing: { before: 260, after: 100 },
      children: [
        new TextRun({
          text: 'Imetolewa na;',
          bold: true,
          font: baseFont,
          size: 21,
          color: '000000',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: noTableBorders,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: stampImg ? 60 : 100, type: WidthType.PERCENTAGE },
              borders: noBorder,
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 40, bottom: 40, left: 0, right: 80 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 60 },
                  children: [
                    new TextRun({
                      text: signerName,
                      bold: true,
                      font: baseFont,
                      size: 21,
                      color: '000000',
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 20, after: 20 },
                  children:
                    sigImg && sigBox
                      ? [
                          new ImageRun({
                            data: sigImg.bytes,
                            transformation: { width: sigBox.w, height: sigBox.h },
                            type: sigImg.type,
                          }),
                        ]
                      : [new TextRun({ text: ' ', size: 40 })],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 60 },
                  border: {
                    bottom: { style: BorderStyle.SINGLE, size: 8, color: '000000' },
                  },
                  indent: { left: 600, right: 600 },
                  children: [],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 40, after: 20 },
                  children: [
                    new TextRun({
                      text: signerTitle,
                      bold: true,
                      font: baseFont,
                      size: 20,
                      color: '000000',
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: `UDOSO CNMS ${branding.academicYear}`,
                      bold: true,
                      font: baseFont,
                      size: 19,
                      color: '0F172A',
                    }),
                  ],
                }),
              ],
            }),
            ...(stampImg && stampBox
              ? [
                  new TableCell({
                    width: { size: 40, type: WidthType.PERCENTAGE },
                    borders: noBorder,
                    verticalAlign: VerticalAlign.CENTER,
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new ImageRun({
                            data: stampImg.bytes,
                            transformation: { width: stampBox.w, height: stampBox.h },
                            type: stampImg.type,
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
    }),
  );

  // Official Footer with Page X of Y
  const qrBox = qrImg ? fitAspectBox(qrImg.width, qrImg.height, 48, 48) : { w: 48, h: 48 };
  const footerTopBorder = {
    top: { style: BorderStyle.SINGLE, size: 8, color: '0B1F3A' },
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
            width: { size: qrImg ? 85 : 100, type: WidthType.PERCENTAGE },
            borders: footerTopBorder,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 60, bottom: 20, left: 40, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 15 },
                children: [
                  new TextRun({
                    text: branding.footerLine1,
                    font: baseFont,
                    size: 16,
                    color: '1E293B',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 15 },
                children: [
                  new TextRun({
                    text: branding.footerLine2,
                    font: baseFont,
                    size: 16,
                    color: '1E293B',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 25 },
                children: [
                  new TextRun({
                    text: branding.footerContact,
                    font: baseFont,
                    size: 16,
                    color: '1E293B',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'Ukurasa ',
                    bold: true,
                    font: baseFont,
                    size: 16,
                    color: '0B1F3A',
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    bold: true,
                    font: baseFont,
                    size: 16,
                    color: '0B1F3A',
                  }),
                  new TextRun({
                    text: ' kati ya ',
                    bold: true,
                    font: baseFont,
                    size: 16,
                    color: '0B1F3A',
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    bold: true,
                    font: baseFont,
                    size: 16,
                    color: '0B1F3A',
                  }),
                ],
              }),
            ],
          }),
          ...(qrImg
            ? [
                new TableCell({
                  width: { size: 15, type: WidthType.PERCENTAGE },
                  borders: footerTopBorder,
                  verticalAlign: VerticalAlign.CENTER,
                  margins: { top: 60, bottom: 20, left: 40, right: 0 },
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
            margin: { top: 720, right: 820, bottom: 820, left: 820, footer: 380 },
          },
        },
        footers: {
          default: new Footer({ children: [footerTable] }),
        },
        children: docChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${yearList.fileSlug}.docx`);
}
