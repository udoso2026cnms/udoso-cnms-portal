import { formatDisplayDateFromIso } from '../data/cnmsConstants';
import type { RichDocBlock, RichTextSegment } from '../types/udoso';
import {
  formatMissingDatesCompact,
  formatSwahiliDateTimeLabel,
  getDefaultUniformMonthSchedule,
  type CumulativeReportComplianceResult,
  type DailyReportComplianceResult,
} from './whatsappDispatch';

const p = (
  segments: RichTextSegment[],
  align: 'left' | 'center' | 'right' | 'justify' = 'justify',
): RichDocBlock => ({
  id: '',
  type: 'paragraph',
  align,
  segments,
});

export interface BuildReminderLetterInput {
  mode: 'cumulative' | 'single';
  monthKey: string;
  monthLabelSw: string;
  cumulativeCompliance: CumulativeReportComplianceResult;
  dailyCompliance: DailyReportComplianceResult;
  recordDeadlineIso?: string;
  submissionDeadlineIso?: string;
  portalUrl: string;
  senderLeaderId?: string;
  senderName?: string;
  senderTitle?: string;
}

export interface ReminderLetterDraftData {
  officeId: 'ofisi_ya_gavana';
  officeName: string;
  dateText: string;
  title: string;
  blocks: RichDocBlock[];
  signatoryLeaderIds: string[];
  includeStamp: true;
  includeQr: true;
}

function getTodayDisplayDate(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Generates an official signed & stamped reminder letter from Katibu Mkuu Mtendaji.
 * Public roster tables strictly include ONLY the 7 secretariats — Ofisi ya Gavana is never listed.
 */
export function buildReminderLetterDraftData(
  input: BuildReminderLetterInput,
): ReminderLetterDraftData {
  const {
    mode,
    monthKey,
    monthLabelSw,
    cumulativeCompliance,
    dailyCompliance,
    recordDeadlineIso,
    submissionDeadlineIso,
    portalUrl,
    senderLeaderId = 'michael_jibulika',
  } = input;

  const defaults = getDefaultUniformMonthSchedule(monthKey);
  const effectiveRecordLabel = formatSwahiliDateTimeLabel(
    recordDeadlineIso || defaults.recordDeadlineIso,
  );
  const effectiveSubmitLabel = formatSwahiliDateTimeLabel(
    submissionDeadlineIso || defaults.deadlineIso,
  );
  const todayDisplay = getTodayDisplayDate();
  const year = /^\d{4}/.test(monthKey) ? monthKey.slice(0, 4) : String(new Date().getFullYear());

  const totalSecretariats =
    mode === 'cumulative'
      ? cumulativeCompliance.completedOffices.length + cumulativeCompliance.pendingOffices.length
      : dailyCompliance.completedOffices.length + dailyCompliance.pendingOffices.length;
  const completedCount =
    mode === 'cumulative'
      ? cumulativeCompliance.completedOffices.length
      : dailyCompliance.completedOffices.length;

  const isAllComplete =
    mode === 'cumulative'
      ? cumulativeCompliance.pendingLeaders.length === 0
      : dailyCompliance.pendingLeaders.length === 0;

  const title = isAllComplete
    ? `YAH: PONGEZI KWA SEKRETARIETI ZOTE KWA KUKAMILISHA KUMBUKUMBU ZA RIPOTI — ${monthLabelSw.toUpperCase()}`
    : mode === 'cumulative'
      ? `YAH: KIKUMBUSHO RASMI CHA KUKAMILISHA KUMBUKUMBU ZA SHUGHULI NA UWASILISHAJI WA RIPOTI YA MWEZI ${monthLabelSw.toUpperCase()}`
      : `YAH: KIKUMBUSHO RASMI CHA KUMBUKUMBU ZA SHUGHULI ZA TAREHE ${dailyCompliance.displayDate}`;

  const periodDesc =
    mode === 'cumulative'
      ? `${formatDisplayDateFromIso(cumulativeCompliance.startDateKey)} hadi ${formatDisplayDateFromIso(cumulativeCompliance.endDateKey)} (Siku ${cumulativeCompliance.requiredDates.length})`
      : `Tarehe ${dailyCompliance.displayDate}`;

  const blocks: RichDocBlock[] = [
    p(
      [
        { text: 'S.L.P. 259, Dodoma.', fontSizePt: 11 },
        { text: '\n' },
        { text: 'Barua pepe: udoso@udom.ac.tz', fontSizePt: 11 },
        { text: '\n' },
        { text: 'Kumb. Na.: ', bold: true, fontSizePt: 11 },
        { text: `UDOSO/CNMS/KMM/${year}/........`, fontSizePt: 11 },
      ],
      'left',
    ),
    { id: '', type: 'divider' },
    p(
      [
        { text: 'KWA:', bold: true },
        { text: '\n' },
        { text: 'Wakatibu na Manaibu Wakatibu Wote wa Sekretarieti,', bold: true },
        { text: '\n' },
        { text: 'Serikali ya Wanafunzi (UDOSO) — Ndaki ya Sayansi Asilia na Hisabati (CNMS),' },
        { text: '\n' },
        { text: 'Chuo Kikuu cha Dodoma.' },
      ],
      'left',
    ),
    p([{ text: 'Waheshimiwa Viongozi,' }], 'left'),
  ];

  if (isAllComplete) {
    blocks.push(
      p([
        {
          text: 'Ofisi ya Katibu Mkuu Mtendaji, Serikali ya Wanafunzi (UDOSO) — CNMS, inapenda kutoa pongezi za dhati kwa sekretarieti zote ',
        },
        { text: `${completedCount}/${totalSecretariats}`, bold: true },
        {
          text: ` kwa kukamilisha kikamilifu kumbukumbu zote za shughuli za kila siku kwa kipindi cha `,
        },
        { text: periodDesc, bold: true },
        { text: '.' },
      ]),
      p([
        {
          text: 'Tafadhali hakikisheni mnaendelea kudumisha nidhamu hii ya utendaji na kuwasilisha ripoti zenu rasmi kabla ya muda wa mwisho uliowekwa: ',
        },
        { text: effectiveSubmitLabel, bold: true },
        { text: '.' },
      ]),
    );
  } else {
    blocks.push(
      p([
        {
          text: 'Ofisi ya Katibu Mkuu Mtendaji, Serikali ya Wanafunzi (UDOSO) — CNMS, kwa heshima kubwa inawakumbusha rasmi viongozi wa sekretarieti ambao bado hawajakamilisha kujaza kumbukumbu za shughuli za kila siku kwa kipindi cha ',
        },
        { text: periodDesc, bold: true },
        { text: '.' },
      ]),
      p([
        { text: 'Ratiba Rasmi Iliyowekwa kwa Usawa:', bold: true },
        { text: '\n' },
        { text: '• Mwisho wa Kujaza Kumbukumbu za Siku: ', bold: true },
        { text: effectiveRecordLabel },
        { text: '\n' },
        { text: '• Mwisho wa Kuwasilisha Ripoti kwa Katibu Mkuu Mtendaji: ', bold: true },
        { text: effectiveSubmitLabel },
        { text: '\n' },
        {
          text: `• Hali ya Ujazaji hadi sasa: Sekretarieti ${completedCount}/${totalSecretariats} zimeshakamilisha (majina yao yameondolewa kiotomatiki kwenye orodha hii).`,
        },
      ], 'left'),
      {
        id: '',
        type: 'heading2',
        align: 'left',
        segments: [
          {
            text: 'ORODHA (MKEKA) YA VIONGOZI NA SIKU AMBAZO HAZIJAJAZWA',
            bold: true,
            underline: true,
            color: '#1E3A8A',
            fontSizePt: 11.5,
          },
        ],
      },
    );

    const headerRow: RichTextSegment[][] = [
      [{ text: 'Na.', bold: true }],
      [{ text: 'Jina la Kiongozi & Nafasi', bold: true }],
      [{ text: 'Sekretarieti', bold: true }],
      [{ text: 'Siku Ambazo Hazijajazwa', bold: true }],
    ];

    const bodyRows: RichTextSegment[][][] =
      mode === 'cumulative'
        ? cumulativeCompliance.pendingLeaders.map((item, idx) => [
            [{ text: String(idx + 1), bold: true }],
            [
              { text: item.leader.fullName, bold: true },
              { text: '\n' },
              { text: item.leader.title, fontSizePt: 10 },
            ],
            [{ text: item.office.shortName, fontSizePt: 10.5 }],
            [
              { text: `Siku ${item.missingCount}: `, bold: true, color: '#991B1B' },
              { text: formatMissingDatesCompact(item.missingDates), fontSizePt: 10.5 },
            ],
          ])
        : dailyCompliance.pendingLeaders.map((leader, idx) => [
            [{ text: String(idx + 1), bold: true }],
            [
              { text: leader.fullName, bold: true },
              { text: '\n' },
              { text: leader.title, fontSizePt: 10 },
            ],
            [{ text: leader.officeName.replace(/^SEKRETARIETI YA\s+/i, ''), fontSizePt: 10 }],
            [{ text: `Tarehe ${dailyCompliance.displayDate}`, bold: true, color: '#991B1B' }],
          ]);

    blocks.push({
      id: '',
      type: 'table',
      tableHasHeader: true,
      tableRows: [headerRow, ...bodyRows],
    });

    blocks.push(
      p([
        { text: 'Maelekezo Muhimu: ', bold: true },
        {
          text: `Kila kiongozi aliyetajwa anaombwa kuingia kwenye mfumo (${portalUrl}) na kukamilisha kujaza siku zote zilizoorodheshwa hapo juu kabla ya `,
        },
        { text: effectiveRecordLabel, bold: true },
        {
          text: '. Kwa siku ambayo hakukuwa na shughuli rasmi, tafadhali chagua chaguo la ',
        },
        { text: '"Hakuna kilichofanyika"', bold: true },
        {
          text: '. Mara baada ya kukamilisha, hakikisha unawasilisha ripoti yako rasmi kabla ya ',
        },
        { text: effectiveSubmitLabel, bold: true },
        {
          text: ' ili kuepuka onyo la kuchelewesha ripoti.',
        },
      ]),
    );
  }

  blocks.push(
    p([
      {
        text: 'Ushirikiano wenu na uwajibikaji wenu wa pamoja ni muhimu sana ',
        bold: true,
      },
      {
        text: 'katika kuhakikisha taarifa za Serikali ya Wanafunzi (UDOSO — CNMS) zinakamilika kwa ubora, uadilifu na kwa wakati uliopangwa.',
      },
    ]),
    p(
      [
        { text: 'Tunatanguliza shukrani zetu za dhati kwa ushirikiano wenu.', bold: true },
        { text: '\n' },
        {
          text: 'Wako katika ujenzi wa uongozi bora,',
          italic: true,
        },
      ],
      'left',
    ),
  );

  return {
    officeId: 'ofisi_ya_gavana',
    officeName: 'OFISI YA KATIBU MKUU MTENDAJI · UDOSO CNMS',
    dateText: todayDisplay,
    title,
    blocks: blocks.map((b, idx) => ({ ...b, id: `rem_blk_${idx}` })),
    signatoryLeaderIds: [senderLeaderId],
    includeStamp: true,
    includeQr: true,
  };
}
