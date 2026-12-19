import { DEFAULT_HEADER_BAR_COLORS } from './cnmsConstants';
import type { OfficialAnnouncementDoc, RichDocBlock, RichTextSegment } from '../types/udoso';

export const RECOMMENDATION_LETTER_ID = 'ann_rec_michezo_2026';
export const RECOMMENDATION_LETTER_VERSION = '2026_12_19_v2';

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
      { text: 'S.L.P. 259, Dodoma.', fontSizePt: 11 },
      { text: '\n' },
      { text: 'Barua pepe: udoso@udom.ac.tz', fontSizePt: 11 },
      { text: '\n' },
      { text: 'Kumb. Na.: ', bold: true, fontSizePt: 11 },
      { text: 'UDOSO/CNMS/OG/2026/........', fontSizePt: 11 },
    ],
    'left',
  ),
  {
    id: '',
    type: 'divider',
  },
  p(
    [
      { text: 'KWA:', bold: true },
      { text: '\n' },
      { text: 'Katibu Mkuu Mtendaji,', bold: true },
      { text: '\n' },
      { text: 'Serikali ya Wanafunzi (UDOSO),' },
      { text: '\n' },
      { text: 'Chuo Kikuu cha Dodoma.' },
    ],
    'left',
  ),
  p([
    { text: 'Ndugu Katibu Mkuu Mtendaji,' },
  ]),
  p([
    {
      text: 'Ofisi ya Gavana, Serikali ya Wanafunzi (UDOSO) — Ndaki ya Sayansi Asilia na Hisabati (CNMS), kwa heshima kubwa inawasilisha rasmi mapendekezo ya kufanya mabadiliko ya uongozi katika nafasi ya ',
    },
    {
      text: 'Katibu wa Sekretarieti ya Michezo, Habari na Mawasiliano',
      bold: true,
    },
    {
      text: ', kwa kumuondoa kiongozi anayeshikilia nafasi hiyo kwa sasa (',
    },
    {
      text: 'BATHROMEO W. KANYUNGU',
      bold: true,
    },
    {
      text: ') na kupendekeza kiongozi mpya (',
    },
    {
      text: 'YESAYA JOSEPH KISIJA',
      bold: true,
    },
    {
      text: ') kujaza nafasi hiyo.',
    },
  ]),
  p([
    {
      text: 'Mapendekezo haya yametokana na tathmini ya kina ya mwenendo wa kiutendaji wa kiongozi aliyekuwepo katika nafasi hiyo, ambapo Ofisi ya Gavana imebaini changamoto kadhaa za kiutawala na kiutendaji zinazohitaji hatua za haraka ili kuimarisha uwajibikaji, nidhamu ya uongozi, ushirikiano na ufanisi katika utekelezaji wa majukumu ya Serikali ya Wanafunzi.',
    },
  ]),
  {
    id: '',
    type: 'heading2',
    align: 'left',
    segments: [
      {
        text: '1. TAARIFA ZA KIONGOZI ANAYEONDOLEWA (ALIYEKUWEPO)',
        bold: true,
        underline: true,
        color: '#991B1B',
        fontSizePt: 11.5,
      },
    ],
  },
  {
    id: '',
    type: 'table',
    tableHasHeader: true,
    tableRows: [
      [
        [{ text: 'Kipengele', bold: true }],
        [{ text: 'Taarifa Rasmi', bold: true }],
      ],
      [
        [{ text: 'Jina Kamili', bold: true }],
        [{ text: 'BATHROMEO W. KANYUNGU', bold: true }],
      ],
      [
        [{ text: 'Namba ya Usajili', bold: true }],
        [{ text: 'T24-03-23624' }],
      ],
      [
        [{ text: 'Programu ya Masomo', bold: true }],
        [{ text: 'BSc. AAQ' }],
      ],
      [
        [{ text: 'Nafasi Aliyokuwa Akishikilia', bold: true }],
        [{ text: 'Katibu wa Sekretarieti ya Michezo, Habari na Mawasiliano' }],
      ],
    ],
  },
  {
    id: '',
    type: 'heading2',
    align: 'left',
    segments: [
      {
        text: '2. SABABU NA CHANGAMOTO ZILIZOBAINIKA',
        bold: true,
        underline: true,
        color: '#1E3A8A',
        fontSizePt: 11.5,
      },
    ],
  },
  p(
    [
      {
        text: 'Miongoni mwa changamoto kuu zilizobainika katika utekelezaji wa majukumu yake ni kama ifuatavyo:',
      },
    ],
    'left',
  ),
  {
    id: '',
    type: 'ordered_list',
    align: 'justify',
    items: [
      [
        {
          text: 'Kutokushirikisha Ofisi ya Gavana katika shughuli za kiutendaji: ',
          bold: true,
        },
        {
          text: 'Kumekuwepo na mwenendo wa kupanga na kutekeleza baadhi ya shughuli bila kuishirikisha Ofisi ya Gavana, licha ya umuhimu wa shughuli hizo kuwasilishwa ofisini hapo kwa ajili ya kujadiliwa, kuratibiwa na kupata maelekezo au maamuzi stahiki kabla ya utekelezaji.',
        },
      ],
      [
        {
          text: 'Kutokuwasilisha taarifa za mapato na matumizi: ',
          bold: true,
        },
        {
          text: 'Kumekuwa na changamoto ya kutowasilisha taarifa za fedha zilizokusanywa kwa ajili ya shughuli mbalimbali, pamoja na kutowasilisha bajeti na taarifa za matumizi yake kwa Ofisi ya Gavana kwa wakati. Hali hii imeathiri uwezo wa ofisi kufuatilia uwazi, uwajibikaji na usimamizi sahihi wa rasilimali za Serikali ya Wanafunzi.',
        },
      ],
      [
        {
          text: 'Kutotekeleza majukumu kwa kuzingatia mfumo wa kiuongozi: ',
          bold: true,
        },
        {
          text: 'Kumebainika mwenendo wa kuendesha shughuli za sekretarieti kana kwamba ni chombo kinachojitegemea bila kuzingatia mfumo wa uongozi, usimamizi na uratibu uliowekwa ndani ya Serikali ya Wanafunzi.',
        },
      ],
      [
        {
          text: 'Kutowasilisha taarifa za kina kuhusu shughuli zinazotekelezwa: ',
          bold: true,
        },
        {
          text: 'Kumekuwepo na upungufu katika utoaji wa taarifa kamili kuhusu shughuli, mipango na hatua mbalimbali zinazotekelezwa na sekretarieti husika. Hali hii imekuwa ikifanya Ofisi ya Gavana kukosa taarifa za kutosha kuhusu mwenendo wa utekelezaji wa majukumu ya sekretarieti hiyo.',
        },
      ],
      [
        {
          text: 'Kutokuzingatia maelekezo ya kiuongozi: ',
          bold: true,
        },
        {
          text: 'Kumebainika changamoto ya usikivu na utekelezaji wa maelekezo yanayotolewa na Ofisi ya Gavana, jambo ambalo limeathiri ushirikiano na uratibu wa shughuli za Serikali ya Wanafunzi kwa ujumla.',
        },
      ],
    ],
  },
  p([
    {
      text: 'Kutokana na changamoto hizo, na kwa kuzingatia umuhimu wa kuwa na uongozi unaozingatia uwajibikaji, ushirikiano, uwazi na nidhamu ya kimfumo ndani ya Serikali ya Wanafunzi, Ofisi ya Gavana inapendekeza kufanyika kwa mabadiliko katika nafasi hiyo kama hatua ya kulinda uadilifu wa ofisi na kuboresha utendaji wa sekretarieti husika.',
    },
  ]),
  {
    id: '',
    type: 'heading2',
    align: 'left',
    segments: [
      {
        text: '3. TAARIFA ZA KIONGOZI ANAYEPENDEKEZWA (ANAYEINGIA)',
        bold: true,
        underline: true,
        color: '#1E3A8A',
        fontSizePt: 11.5,
      },
    ],
  },
  p([
    {
      text: 'Ofisi ya Gavana inapendekeza mwanafunzi mwenye sifa na taarifa zifuatazo kuzingatiwa kwa ajili ya kuteuliwa kujaza nafasi ya ',
    },
    {
      text: 'Katibu wa Sekretarieti ya Michezo, Habari na Mawasiliano',
      bold: true,
    },
    { text: ':' },
  ]),
  {
    id: '',
    type: 'table',
    tableHasHeader: true,
    tableRows: [
      [
        [{ text: 'Kipengele', bold: true }],
        [{ text: 'Taarifa Rasmi', bold: true }],
      ],
      [
        [{ text: 'Jina Kamili', bold: true }],
        [{ text: 'YESAYA JOSEPH KISIJA', bold: true }],
      ],
      [
        [{ text: 'Namba ya Usajili', bold: true }],
        [{ text: 'T25-03-26742' }],
      ],
      [
        [{ text: 'Programu ya Masomo', bold: true }],
        [{ text: 'Bachelor of Science in Biology (BSc. Biology)' }],
      ],
      [
        [{ text: 'Mwaka wa Masomo', bold: true }],
        [{ text: 'Wa Pili (Year II)' }],
      ],
      [
        [{ text: 'Namba za Simu', bold: true }],
        [{ text: '0745644761 / 0671763695' }],
      ],
      [
        [{ text: 'Nafasi Inayopendekezwa', bold: true }],
        [{ text: 'Katibu wa Sekretarieti ya Michezo, Habari na Mawasiliano' }],
      ],
    ],
  },
  p([
    {
      text: 'Ofisi ya Gavana inaamini kuwa kufanya mabadiliko haya kutatoa fursa ya kuimarisha usimamizi, uratibu na utekelezaji wa majukumu ya sekretarieti husika kwa kuzingatia misingi ya uongozi bora na utawala wenye uwajibikaji.',
    },
  ]),
  p([
    {
      text: 'Hivyo, tunaomba Ofisi ya Katibu Mkuu Mtendaji wa UDOSO ipokee na kuwasilisha mapendekezo haya kwa mamlaka husika kwa ajili ya kuyafanyia kazi na kutoa maamuzi stahiki kwa mujibu wa Katiba na taratibu za Serikali ya Wanafunzi.',
    },
  ]),
  p([
    {
      text: 'Tunatanguliza shukrani zetu za dhati kwa ushirikiano na hatua za kiutawala zitakazochukuliwa katika kuhakikisha mabadiliko haya yanafanyika kwa utaratibu unaostahili.',
    },
  ]),
  p(
    [
      { text: 'Wako katika ujenzi wa uongozi bora,', bold: true },
      { text: '\n' },
      {
        text: 'IMEWASILISHWA NA OFISI YA GAVANA, UDOSO CNMS.',
        bold: true,
        fontSizePt: 11,
      },
    ],
    'left',
  ),
];

export const INITIAL_RECOMMENDATION_LETTER: Omit<
  OfficialAnnouncementDoc,
  'createdByUid' | 'createdByEmail' | 'createdByName' | 'allowedEmails' | 'createdAt' | 'updatedAt'
> = {
  id: RECOMMENDATION_LETTER_ID,
  officeId: 'ofisi_ya_gavana',
  officeName: 'OFISI YA GAVANA CNMS',
  themeId: 'gavana_royal_navy',
  dateText: '19/12/2026',
  title:
    'YAH: MAPENDEKEZO YA KUMUONDOA KIONGOZI WA SEKRETARIETI YA MICHEZO, HABARI NA MAWASILIANO NA KUPENDEKEZA KIONGOZI MPYA WA KUJAZA NAFASI HIYO',
  blocks: rawBlocks.map((b, idx) => ({ ...b, id: `rec_blk_${idx}` })),
  bodyFontFamily: 'Times New Roman',
  bodyLineHeight: 1.45,
  headerBarColors: [...DEFAULT_HEADER_BAR_COLORS],
  headerBarHeightPx: 3,
  headerBarWidthPct: 92,
  signatoryLeaderIds: ['paul_mashini', 'judemarry_methodius', 'michael_jibulika'],
  includeStamp: true,
  includeQr: true,
  stampPlacement: 'beside_signature',
  stampRotation: 0,
  stampSizePx: 148,
  signatureRotation: 0,
  signatureSizePx: 40,
  stampOffsetX: 0,
  stampOffsetY: 0,
  stampDateEnabled: false,
  stampDateText: '',
  stampDateColor: 'blue',
};
