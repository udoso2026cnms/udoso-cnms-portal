import type {
  OfficialAnnouncementDoc,
  RichDocBlock,
  RichTextSegment,
} from '../types/udoso';

export const WATUMISHI_MEETING_NOTICE_ID = 'ann_watumishi_meeting_2026_12_24';

const BLACK = '#000000';
const NOTICE_HEADER_BAR_COLORS = [
  '#000000',
  '#27272A',
  '#000000',
  '#27272A',
  '#000000',
];

const p = (
  segments: RichTextSegment[],
  align: 'left' | 'center' | 'right' | 'justify' = 'justify',
): RichDocBlock => ({
  id: '',
  type: 'paragraph',
  align,
  segments,
});

const sectionTitle = (text: string): RichDocBlock =>
  p(
    [
      {
        text,
        bold: true,
        underline: true,
        color: BLACK,
        fontSizePt: 10.6,
      },
    ],
    'left',
  );

const cell = (
  text: string,
  bold = false,
  fontSizePt = 10.2,
): RichTextSegment[] => [
  {
    text,
    bold,
    color: BLACK,
    fontSizePt,
  },
];

const rawBlocks: RichDocBlock[] = [
  p(
    [
      {
        text: 'Ndugu Watumishi,',
        bold: true,
        color: BLACK,
        fontSizePt: 11,
      },
    ],
    'left',
  ),
  p([
    {
      text: 'Ofisi ya Gavana wa Ndaki ya Sayansi Asilia na Hisabati (CNMS) inapenda kuwataarifu kuwa kikao chetu kilichokuwa kimepangwa kufanyika ',
      color: BLACK,
      fontSizePt: 10.7,
    },
    {
      text: 'leo, Alhamisi tarehe 24/12/2026, kimeahirishwa',
      bold: true,
      color: BLACK,
      fontSizePt: 10.7,
    },
    {
      text: ' kutokana na watumishi wengi ambao ni wahusika kuwa wamekwenda likizo.',
      color: BLACK,
      fontSizePt: 10.7,
    },
  ]),
  p([
    {
      text: 'Hivyo basi, kikao hicho sasa kitafanyika ',
      color: BLACK,
      fontSizePt: 10.7,
    },
    {
      text: 'Jumanne, tarehe 05/01/2027, saa 1:00 kamili usiku (7:00 PM), katika Ofisi ya Gavana, Block 11, Room 15.',
      bold: true,
      color: BLACK,
      fontSizePt: 10.7,
    },
    {
      text: ' Tunaomba radhi kwa usumbufu wowote uliojitokeza.',
      color: BLACK,
      fontSizePt: 10.7,
    },
  ]),
  sectionTitle('UKUMBUSHO KUHUSU MCHANGO WA MASHINDANO YA MICHEZO'),
  p([
    {
      text: 'Wakati tukisubiri kikao hicho, tunawaomba watumishi wote ambao bado hawajatoa michango yao kuendelea kutuchangia (',
      color: BLACK,
      fontSizePt: 10.6,
    },
    {
      text: 'kuanzia Tsh 10,000/= na kuendelea',
      bold: true,
      color: BLACK,
      fontSizePt: 10.6,
    },
    {
      text: ') ili kufanikisha mashindano ya michezo yanayoendelea ndani ya CNMS. Tafadhali tumia taarifa hizi:',
      color: BLACK,
      fontSizePt: 10.6,
    },
  ]),
  {
    id: '',
    type: 'table',
    tableHasHeader: false,
    tableRows: [
      [
        cell('Mtandao wa Malipo', true),
        cell('Halotel (HaloPesa) — inalipwa pia kutoka Yas, Voda, Airtel, TTCL au Benki', false, 10),
      ],
      [cell('Lipa Namba (Malipo)', true), cell('23528254', true, 11.2)],
      [cell('Jina la Akaunti', true), cell('Michael Fabian Jibulika', true)],
      [
        cell('Malipo ya Cash (Taslimu)', true),
        [
          {
            text: 'Kwa walioko maeneo ya chuo, fikisha fedha taslimu moja kwa moja kwa ',
            color: BLACK,
            fontSizePt: 10,
          },
          {
            text: 'Katibu Mkuu Mtendaji CNMS, Michael Fabian Jibulika.',
            bold: true,
            color: BLACK,
            fontSizePt: 10,
          },
        ],
      ],
      [
        cell('Mawasiliano (Simu / WhatsApp)', true),
        [
          { text: '0774303194', bold: true, color: BLACK, fontSizePt: 10.8 },
          {
            text: ' — kwa mawasiliano ya kawaida na WhatsApp pekee (si namba ya malipo).',
            color: BLACK,
            fontSizePt: 9.8,
          },
        ],
      ],
    ],
  },
  p([
    {
      text: 'Tunawashukuru sana kwa ushirikiano, uelewa na moyo wenu wa kujitoa katika kuijenga CNMS yetu. Tunawatakia mapumziko mema ya likizo na tunatarajia kuwaona wote kwa wakati siku ya ',
      color: BLACK,
      fontSizePt: 10.5,
    },
    {
      text: 'Jumanne, tarehe 05/01/2027.',
      bold: true,
      color: BLACK,
      fontSizePt: 10.5,
    },
  ]),
  p(
    [
      {
        text: '“UMOJA WETU NI NGUVU YETU, NA MSHIKAMANO WETU NI MAFANIKIO YETU.”',
        bold: true,
        color: BLACK,
        fontSizePt: 10.4,
      },
    ],
    'center',
  ),
];

export const INITIAL_WATUMISHI_MEETING_NOTICE: Omit<
  OfficialAnnouncementDoc,
  | 'createdByUid'
  | 'createdByEmail'
  | 'createdByName'
  | 'allowedEmails'
  | 'createdAt'
  | 'updatedAt'
> = {
  id: WATUMISHI_MEETING_NOTICE_ID,
  officeId: 'ofisi_ya_gavana',
  officeName: 'OFISI YA GAVANA CNMS',
  themeId: 'gav_5',
  dateText: '24/12/2026',
  title:
    'TAARIFA YA KUAHIRISHA KIKAO CHA WATUMISHI NA UKUMBUSHO WA MCHANGO WA MICHEZO — CNMS',
  blocks: rawBlocks.map((b, idx) => ({ ...b, id: `wtm_blk_${idx}` })),
  bodyFontFamily: 'Times New Roman',
  bodyLineHeight: 1.34,
  headerBarColors: [...NOTICE_HEADER_BAR_COLORS],
  headerBarHeightPx: 3,
  headerBarWidthPct: 92,
  signatoryLeaderIds: ['michael_jibulika'],
  includeStamp: true,
  includeQr: false,
  stampPlacement: 'beside_signature',
  stampRotation: 0,
  stampSizePx: 126,
  signatureRotation: 0,
  signatureSizePx: 38,
  stampOffsetX: 0,
  stampOffsetY: 0,
  stampDateEnabled: false,
  stampDateText: '',
  stampDateColor: 'blue',
};
