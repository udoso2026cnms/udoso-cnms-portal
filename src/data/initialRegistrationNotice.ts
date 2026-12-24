import type {
  OfficialAnnouncementDoc,
  RichDocBlock,
  RichTextSegment,
} from '../types/udoso';

export const REGISTRATION_NOTICE_ID = 'ann_reg_urgent_cnms_2026';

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

const rawBlocks: RichDocBlock[] = [
  p(
    [
      {
        text: 'Ndugu Wanafunzi wa Ndaki ya Sayansi Asilia na Hisabati (CNMS),',
        bold: true,
        color: BLACK,
        fontSizePt: 11.5,
      },
    ],
    'left',
  ),
  p([
    {
      text: 'Kufuatia kikao cha ',
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: 'Utawala Mkuu wa CNMS',
      bold: true,
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: ' cha leo tarehe ',
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: '22/12/2026',
      bold: true,
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: ', Ofisi ya Gavana (UDOSO — CNMS) inapenda kuwataarifu ',
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: 'wanafunzi wote wa CNMS ambao hawajakamilisha usajili mpaka sasa hivi',
      bold: true,
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: ' — na waliokuwa wamepangiwa kufika katika ',
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: 'kundi la pili la saa 8:00 mchana',
      bold: true,
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: ' — kuwa ',
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: 'hawana haja ya kwenda',
      bold: true,
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: ' katika kikao hicho.',
      color: BLACK,
      fontSizePt: 11.5,
    },
  ]),
  {
    id: '',
    type: 'bullet_list',
    align: 'left',
    items: [
      [
        { text: 'Walengwa: ', bold: true, color: BLACK, fontSizePt: 11.2 },
        {
          text: 'Wanafunzi wote wa CNMS ambao hawajakamilisha usajili mpaka sasa hivi (kundi la saa 8:00 mchana).',
          bold: true,
          color: BLACK,
          fontSizePt: 11.2,
        },
      ],
      [
        { text: 'Maelekezo: ', bold: true, color: BLACK, fontSizePt: 11.2 },
        {
          text: 'Hawana haja ya kwenda Utawala Mkuu leo saa 8:00 mchana.',
          bold: true,
          color: BLACK,
          fontSizePt: 11.2,
        },
      ],
      [
        {
          text: 'Upatikanaji wa Taarifa: ',
          bold: true,
          color: BLACK,
          fontSizePt: 11.2,
        },
        {
          text: 'Yote yaliyozungumzwa yatapatikana kwa wenzao waliohudhuria kikao cha ',
          color: BLACK,
          fontSizePt: 11.2,
        },
        {
          text: 'kundi la kwanza (saa 2:30 asubuhi)',
          bold: true,
          color: BLACK,
          fontSizePt: 11.2,
        },
        {
          text: '.',
          color: BLACK,
          fontSizePt: 11.2,
        },
      ],
    ],
  },
  p([
    {
      text: 'Hivyo, mwanafunzi yeyote wa CNMS ambaye hajakamilisha usajili mpaka sasa na alikuwa kwenye kundi la saa 8:00 mchana ',
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: 'asiende Utawala Mkuu saa 8:00 mchana',
      bold: true,
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: ', bali apate taarifa zote za kikao kutoka kwa wenzake walioenda kwenye ',
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: 'kundi la kwanza la saa 2:30 asubuhi',
      bold: true,
      color: BLACK,
      fontSizePt: 11.5,
    },
    {
      text: '. Asanteni kwa ushirikiano.',
      color: BLACK,
      fontSizePt: 11.5,
    },
  ]),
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
  themeId: 'gav_5',
  dateText: '22/12/2026',
  title:
    'TAARIFA MUHIMU KWA WANAFUNZI WA CNMS AMBAO HAWAJAKAMILISHA USAJILI: KUSITISHWA KWA KIKAO CHA SAA 8:00 MCHANA',
  blocks: rawBlocks.map((b, idx) => ({ ...b, id: `reg_blk_${idx}` })),
  bodyFontFamily: 'Times New Roman',
  bodyLineHeight: 1.32,
  headerBarColors: [...NOTICE_HEADER_BAR_COLORS],
  headerBarHeightPx: 3,
  headerBarWidthPct: 92,
  signatoryLeaderIds: ['michael_jibulika'],
  includeStamp: true,
  includeQr: true,
  stampPlacement: 'beside_signature',
  stampRotation: 0,
  stampSizePx: 128,
  signatureRotation: 0,
  signatureSizePx: 38,
  stampOffsetX: 0,
  stampOffsetY: 0,
  stampDateEnabled: false,
  stampDateText: '',
  stampDateColor: 'blue',
};
