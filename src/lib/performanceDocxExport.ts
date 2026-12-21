import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  WARNING_STATUS_LABELS,
  type PerformanceEvaluationResult,
} from './performanceEngine';

function headerCell(text: string, widthPct: number): TableCell {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    shading: { type: ShadingType.SOLID, color: '0B1F3A', fill: '0B1F3A' },
    margins: { top: 80, bottom: 80, left: 90, right: 90 },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text,
            bold: true,
            color: 'FFFFFF',
            size: 18,
            font: 'Times New Roman',
          }),
        ],
      }),
    ],
  });
}

function bodyCell(
  text: string,
  widthPct: number,
  opts?: { bold?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; color?: string; fill?: string },
): TableCell {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    shading: opts?.fill
      ? { type: ShadingType.SOLID, color: opts.fill, fill: opts.fill }
      : undefined,
    margins: { top: 70, bottom: 70, left: 90, right: 90 },
    children: [
      new Paragraph({
        alignment: opts?.align || AlignmentType.LEFT,
        children: [
          new TextRun({
            text,
            bold: opts?.bold,
            color: opts?.color || '0F172A',
            size: 18,
            font: 'Times New Roman',
          }),
        ],
      }),
    ],
  });
}

function bandFill(bandId: 'A' | 'B' | 'C' | 'D'): string {
  if (bandId === 'A') return 'ECFDF5';
  if (bandId === 'B') return 'EFF6FF';
  if (bandId === 'C') return 'FFFBEB';
  return 'FEF2F2';
}

export async function exportPerformanceReportToDocx(
  result: PerformanceEvaluationResult,
  preparedByName: string,
  academicYear: string,
): Promise<void> {
  const tableBorders = {
    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  };

  const officeRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        headerCell('Na.', 6),
        headerCell('Ofisi / Sekretarieti', 32),
        headerCell('Siku Hai', 11),
        headerCell('Ripoti', 15),
        headerCell('Matangazo / Vikao', 14),
        headerCell('Alama', 10),
        headerCell('Hali / Uwiano', 12),
      ],
    }),
    ...result.officeSummaries.map((o, idx) => {
      const reportTxt =
        o.reportStatus === 'submitted_on_time' || o.reportStatus === 'merged'
          ? 'Kwa Wakati'
          : o.reportStatus === 'submitted_late'
            ? 'Imechelewa'
            : o.reportStatus === 'draft'
              ? 'Rasimu'
              : 'Haijawasilishwa';
      return new TableRow({
        children: [
          bodyCell(String(idx + 1), 6, { align: AlignmentType.CENTER }),
          bodyCell(o.shortName, 32, { bold: true }),
          bodyCell(`${o.activeDaysLogged}/${o.totalRequiredDays}`, 11, {
            align: AlignmentType.CENTER,
          }),
          bodyCell(reportTxt, 15, { align: AlignmentType.CENTER }),
          bodyCell(`${o.directivesCount + o.announcementsCount} / ${o.meetingsCount}`, 14, {
            align: AlignmentType.CENTER,
          }),
          bodyCell(`${o.officeScore}/100`, 10, {
            bold: true,
            align: AlignmentType.CENTER,
          }),
          bodyCell(o.hasImbalance ? 'Kutegeana!' : o.statusLabel, 12, {
            align: AlignmentType.CENTER,
            color: o.hasImbalance ? 'B45309' : '0F172A',
            fill: o.hasImbalance ? 'FFFBEB' : undefined,
          }),
        ],
      });
    }),
  ];

  const sortedLeaders = [...result.leaderMetrics].sort(
    (a, b) => b.finalScore - a.finalScore,
  );

  const leaderRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        headerCell('Na.', 5),
        headerCell('Jina la Kiongozi & Ofisi', 24),
        headerCell('Kazi / Share', 13),
        headerCell('Mfumo', 8),
        headerCell('Nje', 6),
        headerCell('Jumla', 8),
        headerCell('Pendekezo la Posho', 20),
        headerCell('Hali / Maoni', 16),
      ],
    }),
    ...sortedLeaders.map((m, idx) => {
      const shareTxt =
        m.officeLeaderCount >= 2 ? `${m.totalOwnActions} (${m.sharePctInOffice}%)` : `${m.totalOwnActions}`;
      const noteTxt = [
        m.warningStatus !== 'none' ? WARNING_STATUS_LABELS[m.warningStatus] : '',
        m.balanceFlag === 'free_riding'
          ? 'Anategemea mwenzake'
          : m.balanceFlag === 'carrying'
            ? 'Anabeba kazi yote'
            : '',
        m.adminNote,
      ]
        .filter(Boolean)
        .join(' · ') || '—';

      return new TableRow({
        children: [
          bodyCell(String(idx + 1), 5, { align: AlignmentType.CENTER }),
          bodyCell(`${m.leader.fullName}\n${m.office.shortName}`, 24, { bold: true }),
          bodyCell(shareTxt, 13, { align: AlignmentType.CENTER }),
          bodyCell(String(m.systemScore), 8, { align: AlignmentType.CENTER }),
          bodyCell(m.offlineBonusPts > 0 ? `+${m.offlineBonusPts}` : String(m.offlineBonusPts), 6, {
            align: AlignmentType.CENTER,
          }),
          bodyCell(`${m.finalScore}`, 8, {
            bold: true,
            align: AlignmentType.CENTER,
            fill: bandFill(m.bandId),
          }),
          bodyCell(`${m.gradeLabel}\n${m.allowanceRecommendation}`, 20, {
            fill: bandFill(m.bandId),
          }),
          bodyCell(noteTxt, 16),
        ],
      });
    }),
  ];

  const today = new Date();
  const dateStr = `${String(today.getDate()).padStart(2, '0')}/${String(
    today.getMonth() + 1,
  ).padStart(2, '0')}/${today.getFullYear()}`;

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: 'CHUO KIKUU CHA DODOMA (UDOM)',
                bold: true,
                size: 26,
                font: 'Times New Roman',
                color: '0B1F3A',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: `SERIKALI YA WANAFUNZI (UDOSO — CNMS) · MWAKA ${academicYear}`,
                bold: true,
                size: 22,
                font: 'Times New Roman',
                color: '1E3A8A',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `RIPOTI RASMI YA TATHMINI YA UTENDAJI KAZI WA VIONGOZI — ${result.monthLabelSw.toUpperCase()}`,
                bold: true,
                underline: {},
                size: 22,
                font: 'Times New Roman',
                color: '0F172A',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 140 },
            children: [
              new TextRun({
                text: `Tarehe ya Tathmini: ${dateStr}   |   Imeandaliwa na: ${preparedByName} (Katibu Mkuu Mtendaji)   |   Wastani wa Utendaji: ${result.stats.averageScore}/100`,
                size: 20,
                font: 'Times New Roman',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 160 },
            children: [
              new TextRun({
                text: `Muhtasari wa Posho (Viongozi ${result.stats.evaluatedLeadersCount}): Daraja A (${result.stats.bandACount}) · Daraja B (${result.stats.bandBCount}) · Daraja C (${result.stats.bandCCount}) · Daraja D (${result.stats.bandDCount}) · Ofisi zenye Kutegeana: ${result.stats.imbalancedOfficesCount} · Viongozi Wasioonekana Kabisa: ${result.stats.silentLeadersCount}.`,
                bold: true,
                size: 19,
                font: 'Times New Roman',
                color: '1E293B',
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 120, after: 80 },
            children: [
              new TextRun({
                text: '1. MUHTASARI WA UTENDAJI KWA KILA OFISI / SEKRETARIETI',
                bold: true,
                size: 21,
                font: 'Times New Roman',
                color: '0B1F3A',
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: tableBorders,
            rows: officeRows,
          }),
          new Paragraph({
            spacing: { before: 220, after: 80 },
            children: [
              new TextRun({
                text: '2. TATHMINI YA KIONGOZI MMOJA MMOJA & UWIANO WA KAZI (SIRI YA UTAWALA)',
                bold: true,
                size: 21,
                font: 'Times New Roman',
                color: '0B1F3A',
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: tableBorders,
            rows: leaderRows,
          }),
          new Paragraph({
            spacing: { before: 220, after: 80 },
            children: [
              new TextRun({
                text: 'Vigezo vya Haki (Jumla Alama 100): ',
                bold: true,
                size: 19,
                font: 'Times New Roman',
              }),
              new TextRun({
                text: 'Kumbukumbu za Kila Siku (35) · Uwasilishaji & Muda wa Ripoti ya Mwezi (20) · Matangazo, CR Sharing & Studio Rasmi (20) · Vikao & Uratibu (10) · Uwiano wa Kazi Bila Kutegeana (15) · Marekebisho ya Kazi za Nje ya Mtandao / Mitihani (-10 hadi +15).',
                size: 19,
                font: 'Times New Roman',
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 280 },
            children: [
              new TextRun({
                text: '.........................................................',
                font: 'Times New Roman',
                size: 20,
              }),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: preparedByName,
                bold: true,
                font: 'Times New Roman',
                size: 20,
              }),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: 'Katibu Mkuu Mtendaji · Serikali ya Wanafunzi (UDOSO — CNMS)',
                italics: true,
                font: 'Times New Roman',
                size: 19,
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Tathmini_Utendaji_UDOSO_CNMS_${result.monthKey}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
