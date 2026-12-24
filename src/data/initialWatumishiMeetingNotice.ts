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
      text: 'Ofisi ya Gavana (CNMS) inawataarifu kuwa kikao cha jana (Jumatano, 23/12/2026) sasa kitafanyika ',
      color: BLACK,
      fontSizePt: 10.6,
    },
    {
      text: 'leo, Alhamisi 24/12/2026, saa 1:00 usiku (7:00 PM), Ofisi ya Gavana, Block 11, Room 15.',
      bold: true,
      color: BLACK,
      fontSizePt: 10.6,
    },
    {
      text: ' Mabadiliko haya ni kutokana na maandalizi ya mitihani iliyokuwa ikiendelea.',
      color: BLACK,
      fontSizePt: 10.6,
    },
  ]),
  sectionTitle('AJENDA KUU ZA KIKAO'),
  {
    id: '',
    type: 'ordered_list',
    align: 'left',
    items: [
      [
        {
          text: 'Tathmini ya michango katika kufanikisha mashindano ya michezo CNMS.',
          color: BLACK,
          fontSizePt: 10.4,
        },
      ],
      [
        {
          text: 'Mikakati ya kuwapokea na kuwashirikisha wanafunzi wa mwaka wa kwanza.',
          color: BLACK,
          fontSizePt: 10.4,
        },
      ],
      [
        {
          text: 'Uchaguzi wa viongozi wa kusimamia na kuendeleza uhai wa umoja wetu.',
          color: BLACK,
          fontSizePt: 10.4,
        },
      ],
    ],
  },
  sectionTitle('UKUMBUSHO WA MCHANGO WA MASHINDANO YA MICHEZO'),
  p([
    {
      text: 'Kila mtumishi anahimizwa kuchangia ',
      color: BLACK,
      fontSizePt: 10.5,
    },
    {
      text: 'kuanzia Tsh 10,000/= na kuendelea',
      bold: true,
      color: BLACK,
      fontSizePt: 10.5,
    },
    {
      text: '. Kwa wanaotaka ',
      color: BLACK,
      fontSizePt: 10.5,
    },
    {
      text: 'kulipa moja kwa moja kwenda Ofisi ya Gavana',
      bold: true,
      color: BLACK,
      fontSizePt: 10.5,
    },
    {
      text: ', tumia taarifa hizi:',
      color: BLACK,
      fontSizePt: 10.5,
    },
  ]),
  {
    id: '',
    type: 'table',
    tableHasHeader: false,
    tableRows: [
      [cell('Mtandao', true), cell('Halotel (HaloPesa)', true)],
      [cell('Lipa Namba', true), cell('23528254', true, 11)],
      [cell('Jina la Akaunti', true), cell('Michael Fabian Jibulika', true)],
      [cell('Kiasi / Mitandao Mingine', true), cell('Kuanzia Tsh 10,000/= (Yas, Voda, Airtel, TTCL au Benki)')],
    ],
  },
  p([
    {
      text: 'Ofisi ya Gavana inasisitiza mahudhurio ya wote kwa wakati. Tunawashukuru kwa ushirikiano na mshikamano wenu katika kuijenga CNMS yetu.',
      color: BLACK,
      fontSizePt: 10.4,
    },
  ]),
  p(
    [
      {
        text: '“UMOJA WETU NI NGUVU YETU, NA MSHIKAMANO WETU NI MAFANIKIO YETU.”',
        bold: true,
        color: BLACK,
        fontSizePt: 10.3,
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
    'TAARIFA YA KIKAO CHA WATUMISHI NA UKUMBUSHO WA MCHANGO WA MICHEZO — CNMS',
  blocks: rawBlocks.map((b, idx) => ({ ...b, id: `wtm_blk_${idx}` })),
  bodyFontFamily: 'Times New Roman',
  bodyLineHeight: 1.32,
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
