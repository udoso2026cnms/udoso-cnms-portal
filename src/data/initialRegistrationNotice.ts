import { DEFAULT_HEADER_BAR_COLORS } from './cnmsConstants';
import type {
  OfficialAnnouncementDoc,
  RichDocBlock,
  RichTextSegment,
} from '../types/udoso';

export const REGISTRATION_NOTICE_ID = 'ann_reg_urgent_cnms_2026';

const p = (
  segments: RichTextSegment[],
  align: 'left' | 'center' | 'right' | 'justify' = 'justify',
): RichDocBlock => ({
  id: '',
  type: 'paragraph',
  align,
  segments,
});

const rawBlocks: RichDocBlock[] = [
  p(
    [
      { text: 'Kumb. Na.: ', bold: true, fontSizePt: 10.5 },
      { text: 'UDOSO/CNMS/KMM/2026/........', fontSizePt: 10.5 },
    ],
    'left',
  ),
  p(
    [
      {
        text: 'Ndugu Wanafunzi wa Ndaki ya Sayansi Asilia na Hisabati (CNMS),',
        bold: true,
        fontSizePt: 11,
      },
    ],
    'left',
  ),
  p([
    {
      text: 'Ofisi ya Gavana, Serikali ya Wanafunzi (UDOSO) — Ndaki ya Sayansi Asilia na Hisabati (CNMS), inapenda kuwapa taarifa rasmi wanafunzi wote kuwa imepokea maelekezo kutoka kwa ',
      fontSizePt: 11,
    },
    {
      text: 'Mkuu wa Ndaki (Principal — CNMS)',
      bold: true,
      fontSizePt: 11,
    },
    {
      text: ' kuhusu ufuatiliaji na ukamilishaji wa usajili wa masomo kwa wanafunzi wote wa Ndaki yetu.',
      fontSizePt: 11,
    },
  ]),
  p([
    {
      text: 'Kwa mujibu wa maelekezo hayo, ',
      fontSizePt: 11,
    },
    {
      text: 'wanafunzi wote wa Ndaki ya Sayansi Asilia na Hisabati (CNMS) ambao bado hawajakamilisha usajili wao',
      bold: true,
      fontSizePt: 11,
    },
    {
      text: ' wanaagizwa kufika binafsi na bila kukosa katika ',
      fontSizePt: 11,
    },
    {
      text: 'Utawala Mkuu wa CNMS',
      bold: true,
      fontSizePt: 11,
    },
    {
      text: ' majira ya ',
      fontSizePt: 11,
    },
    {
      text: 'saa 3:00 kamili asubuhi',
      bold: true,
      color: '#991B1B',
      fontSizePt: 11,
    },
    {
      text: ' kwa ajili ya kuhudumiwa na kukamilisha taratibu husika za usajili.',
      fontSizePt: 11,
    },
  ]),
  {
    id: '',
    type: 'table',
    tableHasHeader: true,
    tableRows: [
      [
        [{ text: 'Kipengele', bold: true, fontSizePt: 10.5 }],
        [{ text: 'Maelezo Rasmi', bold: true, fontSizePt: 10.5 }],
      ],
      [
        [{ text: 'Walengwa', bold: true, fontSizePt: 10.5 }],
        [
          {
            text: 'Wanafunzi wote wa CNMS ambao hawajakamilisha usajili',
            fontSizePt: 10.5,
          },
        ],
      ],
      [
        [{ text: 'Mahali', bold: true, fontSizePt: 10.5 }],
        [
          {
            text: 'Utawala Mkuu wa CNMS, Chuo Kikuu cha Dodoma',
            bold: true,
            fontSizePt: 10.5,
          },
        ],
      ],
      [
        [{ text: 'Muda', bold: true, fontSizePt: 10.5 }],
        [
          {
            text: 'Saa 3:00 kamili asubuhi',
            bold: true,
            color: '#991B1B',
            fontSizePt: 10.5,
          },
        ],
      ],
      [
        [{ text: 'Umuhimu', bold: true, fontSizePt: 10.5 }],
        [
          {
            text: 'Ni LAZIMA kwa kila mwanafunzi husika kufika kwa wakati',
            bold: true,
            fontSizePt: 10.5,
          },
        ],
      ],
    ],
  },
  p([
    {
      text: 'Zingatia: ',
      bold: true,
      color: '#991B1B',
      fontSizePt: 10.8,
    },
    {
      text: 'Kufika kwa kila mwanafunzi wa CNMS ambaye hajakamilisha usajili ni ',
      fontSizePt: 10.8,
    },
    {
      text: 'LAZIMA',
      bold: true,
      fontSizePt: 10.8,
    },
    {
      text: '. Tafadhali zingatia muda uliotajwa na fika ukiwa na vielelezo vyako muhimu (kama vitambulisho au risiti za malipo) ili kurahisisha mchakato wa kuhudumiwa.',
      fontSizePt: 10.8,
    },
  ]),
  p([
    {
      text: 'Tunawaomba wanafunzi wote husika kutoa ushirikiano na kufuata maelekezo haya kwa umakini kwa maslahi ya masomo yenu. Asanteni kwa ushirikiano.',
      fontSizePt: 10.8,
    },
  ]),
  p(
    [
      {
        text: 'Imetolewa na:',
        bold: true,
        fontSizePt: 10.8,
      },
      { text: '\n' },
      {
        text: 'OFISI YA KATIBU MKUU MTENDAJI — UDOSO CNMS',
        bold: true,
        color: '#1E3A8A',
        fontSizePt: 10.5,
      },
    ],
    'left',
  ),
];

export const INITIAL_REGISTRATION_NOTICE: Omit<
  OfficialAnnouncementDoc,
  | 'createdByUid'
  | 'createdByEmail'
  | 'createdByName'
  | 'allowedEmails'
  | 'createdAt'
  | 'updatedAt'
> = {
  id: REGISTRATION_NOTICE_ID,
  officeId: 'ofisi_ya_gavana',
  officeName: 'OFISI YA GAVANA CNMS',
  themeId: 'gav_1',
  dateText: '21/12/2026',
  title:
    'TANGAZO MUHIMU KWA WANAFUNZI WOTE WA CNMS AMBAO HAWAJAKAMILISHA USAJILI',
  blocks: rawBlocks.map((b, idx) => ({ ...b, id: `reg_blk_${idx}` })),
  bodyFontFamily: 'Times New Roman',
  bodyLineHeight: 1.38,
  headerBarColors: [...DEFAULT_HEADER_BAR_COLORS],
  headerBarHeightPx: 3,
  headerBarWidthPct: 92,
  signatoryLeaderIds: ['michael_jibulika'],
  includeStamp: true,
  includeQr: true,
  stampPlacement: 'beside_signature',
  stampRotation: 0,
  stampSizePx: 132,
  signatureRotation: 0,
  signatureSizePx: 40,
  stampOffsetX: 0,
  stampOffsetY: 0,
  stampDateEnabled: false,
  stampDateText: '',
  stampDateColor: 'blue',
};
