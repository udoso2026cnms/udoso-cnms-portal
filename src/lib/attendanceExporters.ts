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
  LeaderProfile,
  MeetingDoc,
  MeetingResponseDoc,
} from '../types/udoso';

export interface AttendanceExportPayload {
  meeting: MeetingDoc;
  branding: BrandingConfig;
  officeHeaderLine: string;
  academicYear: string;
  officeLeaders: LeaderProfile[];
  attendingRsvps: MeetingResponseDoc[];
  prefillLeaders: boolean;
  prefillConfirmedRsvps: boolean;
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

function hexToRgbTuple(
  color: string | undefined,
  fallback: [number, number, number],
): [number, number, number] {
  const clean = (color || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function formatMeetingDateDisplay(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

interface AttendanceTableSpec {
  sectionTitle?: string;
  columns: Array<{ label: string; pct: number; pdfMm: number; center?: boolean }>;
  rows: string[][];
}

export function buildAttendanceTableSpecs(payload: AttendanceExportPayload): AttendanceTableSpec[] {
  const { meeting, officeLeaders, attendingRsvps, prefillLeaders, prefillConfirmedRsvps } = payload;
  const includeStudyYearCol = meeting.targetStudentYear === 'all';
  const targetRows = Math.max(5, Math.min(200, meeting.expectedRowsCount || 20));

  const leaderRowsFromRsvp = prefillConfirmedRsvps
    ? attendingRsvps.filter((r) => r.attendeeType === 'leader')
    : [];
  const studentRowsFromRsvp = prefillConfirmedRsvps
    ? attendingRsvps.filter((r) => r.attendeeType === 'student')
    : [];

  const buildLeadersSpec = (sectionTitle?: string, rowCount?: number): AttendanceTableSpec => {
    const columns = [
      { label: 'S/N', pct: 8, pdfMm: 12, center: true },
      { label: 'MAJINA KAMILI', pct: 38, pdfMm: 70 },
      { label: 'CHEO', pct: 32, pdfMm: 60 },
      { label: 'SAHIHI', pct: 22, pdfMm: 40 },
    ];
    const entries: Array<{ name: string; title: string }> = [];
    if (prefillLeaders) {
      for (const l of officeLeaders) {
        entries.push({ name: l.fullName, title: l.title });
      }
    }
    for (const r of leaderRowsFromRsvp) {
      if (!entries.some((e) => e.name.toLowerCase() === r.fullName.toLowerCase())) {
        entries.push({ name: r.fullName, title: r.leaderTitle });
      }
    }
    const finalCount = Math.max(rowCount ?? targetRows, entries.length);
    const rows: string[][] = [];
    for (let i = 0; i < finalCount; i += 1) {
      const item = entries[i];
      rows.push([String(i + 1), item?.name || '', item?.title || '', '']);
    }
    return { sectionTitle, columns, rows };
  };

  const buildStudentsSpec = (sectionTitle?: string, rowCount?: number): AttendanceTableSpec => {
    const columns = includeStudyYearCol
      ? [
          { label: 'S/N', pct: 7, pdfMm: 10, center: true },
          { label: 'MAJINA KAMILI', pct: 28, pdfMm: 52 },
          { label: 'PROGRAMU', pct: 22, pdfMm: 40 },
          { label: 'MWAKA', pct: 10, pdfMm: 18, center: true },
          { label: 'REG. NO.', pct: 18, pdfMm: 34 },
          { label: 'SAHIHI', pct: 15, pdfMm: 28 },
        ]
      : [
          { label: 'S/N', pct: 8, pdfMm: 12, center: true },
          { label: 'MAJINA KAMILI', pct: 32, pdfMm: 58 },
          { label: 'PROGRAMU', pct: 25, pdfMm: 46 },
          { label: 'REG. NO.', pct: 19, pdfMm: 36 },
          { label: 'SAHIHI', pct: 16, pdfMm: 30 },
        ];

    const finalCount = Math.max(rowCount ?? targetRows, studentRowsFromRsvp.length);
    const rows: string[][] = [];
    for (let i = 0; i < finalCount; i += 1) {
      const item = studentRowsFromRsvp[i];
      if (includeStudyYearCol) {
        rows.push([
          String(i + 1),
          item?.fullName || '',
          item?.program || '',
          item?.studyYear || '',
          item?.regNo || '',
          '',
        ]);
      } else {
        rows.push([
          String(i + 1),
          item?.fullName || '',
          item?.program || '',
          item?.regNo || '',
          '',
        ]);
      }
    }
    return { sectionTitle, columns, rows };
  };

  if (meeting.audienceType === 'leaders') {
    return [buildLeadersSpec()];
  }
  if (meeting.audienceType === 'students') {
    return [buildStudentsSpec()];
  }
  // mixed: Leaders first, then Students / other non-leader attendees
  const leadersCount = Math.max(officeLeaders.length + 4, 8);
  const studentsCount = Math.max(8, targetRows - leadersCount);
  return [
    buildLeadersSpec('SEHEMU A: MAHUDHURIO YA VIONGOZI', leadersCount),
    buildStudentsSpec('SEHEMU B: MAHUDHURIO YA WANAFUNZI / WAJUMBE WENGINE', studentsCount),
  ];
}

export async function exportAttendanceSheetDocx(
  payload: AttendanceExportPayload,
): Promise<void> {
  const { meeting, branding, officeHeaderLine, academicYear } = payload;
  const specs = buildAttendanceTableSpecs(payload);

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
  const udomBox = fitAspectBox(udomNat.w, udomNat.h, 82, 82);
  const udosoBox = fitAspectBox(udosoNat.w, udosoNat.h, 90, 90);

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
                  : [new TextRun({ text: 'UDOM', bold: true, font: 'Times New Roman', size: 22 })],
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
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: 'CHUO KIKUU CHA DODOMA',
                    bold: true,
                    font: 'Times New Roman',
                    size: 24,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: 'NDAKI YA SAYANSI ASILIA NA HISABATI (CNMS)',
                    bold: true,
                    font: 'Times New Roman',
                    size: 22,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: `SERIKALI YA WANAFUNZI (UDOSO) · ${academicYear}`,
                    bold: true,
                    font: 'Times New Roman',
                    size: 21,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 30 },
                children: [
                  new TextRun({
                    text: officeHeaderLine.toUpperCase(),
                    bold: true,
                    font: 'Times New Roman',
                    size: 22,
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
                  : [new TextRun({ text: 'UDOSO', bold: true, font: 'Times New Roman', size: 22 })],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const barColors = branding.headerBarColors;
  const barWidthPct = Math.max(50, Math.min(100, branding.headerBarWidthPct || 92));
  const barHeightLine = Math.max(
    40,
    Math.min(140, Math.round((branding.headerBarHeightPx || 3) * 18)),
  );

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

  const yearSpecLabel =
    meeting.audienceType !== 'leaders' && meeting.targetStudentYear !== 'all'
      ? ` (WANAFUNZI WA MWAKA WA ${meeting.targetStudentYear})`
      : '';

  const children: Array<Paragraph | Table> = [
    headerTable,
    dividerBarTable,
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 200, after: 100 },
      children: [
        new TextRun({
          text: `FOMU YA MAHUDHURIO YA KIKAO: ${meeting.title.toUpperCase()}${yearSpecLabel}`,
          bold: true,
          font: 'Times New Roman',
          size: 24,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 50 },
      children: [
        new TextRun({ text: 'Tarehe & Muda: ', bold: true, font: 'Times New Roman', size: 21 }),
        new TextRun({
          text: `${formatMeetingDateDisplay(meeting.meetingDate)} · Saa ${meeting.meetingTime}`,
          font: 'Times New Roman',
          size: 21,
        }),
        new TextRun({ text: '    |    Mahali: ', bold: true, font: 'Times New Roman', size: 21 }),
        new TextRun({ text: meeting.venue, font: 'Times New Roman', size: 21 }),
      ],
    }),
    new Paragraph({
      spacing: { after: 120 },
      children: [
        new TextRun({ text: 'Wahusika: ', bold: true, font: 'Times New Roman', size: 21 }),
        new TextRun({ text: meeting.attendeesLabel, font: 'Times New Roman', size: 21 }),
      ],
    }),
  ];

  const cellBorder = {
    top: { style: BorderStyle.SINGLE, size: 6, color: '0F172A' },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: '0F172A' },
    left: { style: BorderStyle.SINGLE, size: 6, color: '0F172A' },
    right: { style: BorderStyle.SINGLE, size: 6, color: '0F172A' },
  };

  specs.forEach((spec, idx) => {
    if (spec.sectionTitle) {
      children.push(
        new Paragraph({
          spacing: { before: idx === 0 ? 80 : 240, after: 90 },
          children: [
            new TextRun({
              text: spec.sectionTitle,
              bold: true,
              font: 'Times New Roman',
              size: 22,
            }),
          ],
        }),
      );
    }

    const tableRows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: spec.columns.map(
          (col) =>
            new TableCell({
              width: { size: col.pct, type: WidthType.PERCENTAGE },
              borders: cellBorder,
              shading: { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' },
              children: [
                new Paragraph({
                  alignment: col.center ? AlignmentType.CENTER : AlignmentType.LEFT,
                  spacing: { before: 70, after: 70 },
                  children: [
                    new TextRun({
                      text: col.label,
                      bold: true,
                      font: 'Times New Roman',
                      size: 20,
                    }),
                  ],
                }),
              ],
            }),
        ),
      }),
    ];

    spec.rows.forEach((rVals) => {
      tableRows.push(
        new TableRow({
          cantSplit: true,
          children: rVals.map(
            (val, cIdx) =>
              new TableCell({
                width: { size: spec.columns[cIdx].pct, type: WidthType.PERCENTAGE },
                borders: cellBorder,
                children: [
                  new Paragraph({
                    alignment: spec.columns[cIdx].center
                      ? AlignmentType.CENTER
                      : AlignmentType.LEFT,
                    spacing: { before: 95, after: 95 },
                    children: [
                      new TextRun({
                        text: val || ' ',
                        font: 'Times New Roman',
                        size: 20,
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

  children.push(
    new Paragraph({
      spacing: { before: 300, after: 40 },
      children: [
        new TextRun({
          text: `Imethibitishwa na: ______________________________________   Sahihi & Muhuri: ___________________`,
          font: 'Times New Roman',
          size: 20,
        }),
      ],
    }),
  );

  const document = new Document({
    sections: [
      {
        properties: {
          page: { margin: { top: 820, right: 820, bottom: 820, left: 820 } },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(document);
  const url = URL.createObjectURL(blob);
  const a = window.document.createElement('a');
  a.href = url;
  a.download = `Mahudhurio_${meeting.meetingDate}_${meeting.id}.docx`;
  window.document.body.appendChild(a);
  a.click();
  window.document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportAttendanceSheetPdf(payload: AttendanceExportPayload): void {
  const { meeting, branding, officeHeaderLine, academicYear } = payload;
  const specs = buildAttendanceTableSpecs(payload);

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  let y = 13;

  const fitPdfBox = (dataUrl: string, maxMm: number): { w: number; h: number } => {
    try {
      const props = pdf.getImageProperties(dataUrl);
      if (props?.width && props?.height) {
        const ratio = Math.min(maxMm / props.width, maxMm / props.height);
        return { w: props.width * ratio, h: props.height * ratio };
      }
    } catch {
      // ignore
    }
    return { w: maxMm, h: maxMm };
  };

  if (branding.udomLogoDataUrl) {
    try {
      const box = fitPdfBox(branding.udomLogoDataUrl, 24);
      pdf.addImage(
        branding.udomLogoDataUrl,
        detectImageType(branding.udomLogoDataUrl).toUpperCase(),
        marginX + 3,
        y + (24 - box.h) / 2,
        box.w,
        box.h,
      );
    } catch {
      // ignore
    }
  }
  if (branding.udosoLogoDataUrl) {
    try {
      const box = fitPdfBox(branding.udosoLogoDataUrl, 26);
      pdf.addImage(
        branding.udosoLogoDataUrl,
        detectImageType(branding.udosoLogoDataUrl).toUpperCase(),
        pageWidth - marginX - 3 - box.w,
        y + (24 - box.h) / 2,
        box.w,
        box.h,
      );
    } catch {
      // ignore
    }
  }

  pdf.setFont('times', 'bold');
  pdf.setTextColor(0, 0, 0);
  pdf.setFontSize(12);
  pdf.text('CHUO KIKUU CHA DODOMA', pageWidth / 2, y + 4.5, { align: 'center' });
  pdf.setFontSize(10);
  pdf.text('NDAKI YA SAYANSI ASILIA NA HISABATI (CNMS)', pageWidth / 2, y + 9.2, {
    align: 'center',
  });
  pdf.text(`SERIKALI YA WANAFUNZI (UDOSO) · ${academicYear}`, pageWidth / 2, y + 13.9, {
    align: 'center',
  });
  pdf.text(officeHeaderLine.toUpperCase(), pageWidth / 2, y + 18.6, { align: 'center' });
  pdf.setFont('times', 'normal');
  pdf.setFontSize(8.5);
  pdf.text(`S.L.P 259, DODOMA  ${branding.footerContact}`, pageWidth / 2, y + 23.2, {
    align: 'center',
  });

  const pdfDefaultRgbs: [number, number, number][] = [
    [59, 130, 246],
    [30, 41, 59],
    [245, 158, 11],
    [30, 41, 59],
    [59, 130, 246],
  ];
  const barWidthRatio = Math.max(0.5, Math.min(1, (branding.headerBarWidthPct || 92) / 100));
  const barTotalWidth = contentWidth * barWidthRatio;
  const barHeightMm = Math.max(0.5, Math.min(2.6, (branding.headerBarHeightPx || 3) * 0.34));
  let barX = marginX + (contentWidth - barTotalWidth) / 2;

  OFFICIAL_HEADER_BAR_SEGMENTS.forEach((seg, idx) => {
    const segW = (barTotalWidth * seg.pct) / 100;
    const rgb = hexToRgbTuple(branding.headerBarColors?.[idx], pdfDefaultRgbs[idx]);
    pdf.setFillColor(rgb[0], rgb[1], rgb[2]);
    pdf.rect(barX, y + 26, segW, barHeightMm, 'F');
    barX += segW;
  });

  y += 32.5;

  const yearSpecLabel =
    meeting.audienceType !== 'leaders' && meeting.targetStudentYear !== 'all'
      ? ` (MWAKA WA ${meeting.targetStudentYear})`
      : '';
  pdf.setFont('times', 'bold');
  pdf.setFontSize(11);
  const titleLines = pdf.splitTextToSize(
    `FOMU YA MAHUDHURIO YA KIKAO: ${meeting.title.toUpperCase()}${yearSpecLabel}`,
    contentWidth,
  );
  pdf.text(titleLines, pageWidth / 2, y, { align: 'center' });
  y += titleLines.length * 4.8 + 2;

  pdf.setFont('times', 'normal');
  pdf.setFontSize(9.5);
  pdf.text(
    `Tarehe: ${formatMeetingDateDisplay(meeting.meetingDate)}   |   Muda: Saa ${meeting.meetingTime}   |   Mahali: ${meeting.venue}`,
    marginX,
    y,
  );
  y += 4.8;
  const attLines = pdf.splitTextToSize(`Wahusika: ${meeting.attendeesLabel}`, contentWidth);
  pdf.text(attLines, marginX, y);
  y += attLines.length * 4.4 + 3;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 16) {
      pdf.addPage();
      y = 15;
      return true;
    }
    return false;
  };

  specs.forEach((spec, sIdx) => {
    if (spec.sectionTitle) {
      ensureSpace(14);
      if (sIdx > 0) y += 4;
      pdf.setFont('times', 'bold');
      pdf.setFontSize(10.5);
      pdf.text(spec.sectionTitle, marginX, y);
      y += 4.5;
    }

    const drawHeader = () => {
      ensureSpace(9);
      let cx = marginX;
      spec.columns.forEach((col) => {
        pdf.setFillColor(241, 245, 249);
        pdf.setDrawColor(15, 23, 42);
        pdf.setLineWidth(0.25);
        pdf.rect(cx, y, col.pdfMm, 7.5, 'FD');
        pdf.setFont('times', 'bold');
        pdf.setFontSize(8.8);
        pdf.text(col.label, cx + (col.center ? col.pdfMm / 2 : 2), y + 5, {
          align: col.center ? 'center' : 'left',
        });
        cx += col.pdfMm;
      });
      y += 7.5;
    };

    drawHeader();

    spec.rows.forEach((rVals) => {
      const rowH = 8.2;
      if (y + rowH > pageHeight - 16) {
        pdf.addPage();
        y = 15;
        drawHeader();
      }
      let cx = marginX;
      pdf.setFont('times', 'normal');
      pdf.setFontSize(9);
      pdf.setDrawColor(15, 23, 42);
      pdf.setLineWidth(0.2);
      rVals.forEach((val, idx) => {
        const col = spec.columns[idx];
        pdf.rect(cx, y, col.pdfMm, rowH, 'S');
        if (val) {
          const truncated = pdf.splitTextToSize(val, col.pdfMm - 3)[0] || val;
          pdf.text(truncated, cx + (col.center ? col.pdfMm / 2 : 1.8), y + 5.5, {
            align: col.center ? 'center' : 'left',
          });
        }
        cx += col.pdfMm;
      });
      y += rowH;
    });
  });

  ensureSpace(14);
  y += 8;
  pdf.setFont('times', 'normal');
  pdf.setFontSize(9.5);
  pdf.text(
    'Imethibitishwa na: _____________________________________   Sahihi & Muhuri: ___________________',
    marginX,
    y,
  );

  pdf.save(`Mahudhurio_${meeting.meetingDate}_${meeting.id}.pdf`);
}
