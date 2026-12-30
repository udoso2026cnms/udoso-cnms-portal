import type {
  OfficialAnnouncementDoc,
  RichDocBlock,
  RichTextSegment,
} from '../types/udoso';

export const WATUMISHI_GUIDE_DOC_ID = 'ann_watumishi_guide_2026_12_24';

export const WATUMISHI_KIT_META = {
  title: 'KIKAO CHA PILI CHA UMOJA WA WANAFUNZI WATUMISHI — CNMS',
  guideTitle: 'MWONGOZO WA MWENYEKITI NA TAARIFA YA FEDHA — KIKAO CHA LEO',
  attendanceTitle: 'FOMU RASMI YA MAHUDHURIO YA KIKAO CHA WATUMISHI CNMS',
  dateIso: '2026-12-24',
  dateDisplay: 'Alhamisi, 24/12/2026',
  dateShort: '24/12/2026',
  previousDateDisplay: 'Jumatano, 23/12/2026',
  timeDisplay: 'Saa 1:00 Usiku – 2:30 Usiku (7:00 PM – 8:30 PM)',
  durationCap: 'Isizidi Saa 1 na Dakika 30 (Dakika 90)',
  venue: 'Ofisi ya Gavana, Block 11, Room 15',
  chairpersonName: 'Michael Fabian Jibulika',
  chairpersonTitle: 'Katibu Mkuu Mtendaji — UDOSO CNMS',
  accompanyingLeader: 'Katibu wa Elimu na Uvumbuzi',
  absenceNote:
    'Gavana na Naibu Gavana wamesafiri kuelekea nyumbani kwa ajili ya mapumziko mafupi (kurefresh mind na mambo ya kifamilia). Hivyo leo Ofisi ya Gavana inawakilishwa na Katibu Mkuu Mtendaji akiwa ameongozana na Katibu wa Elimu na Uvumbuzi.',
} as const;

export const WATUMISHI_FINANCE = {
  day1StaffReceived: 60000,
  laterStaffReceived: 10000,
  totalStaffAtOffice: 70000,
  governorOfficeContribution: 70000,
  totalReadyAtOffice: 140000,
  minimumPerMember: 10000,
  network: 'Halotel (HaloPesa)',
  lipaNamba: '23528254',
  accountName: 'Michael Fabian Jibulika',
} as const;

export interface MeetingRunStep {
  id: string;
  order: number;
  timeRange: string;
  minutes: number;
  title: string;
  lead: string;
  leadRole: 'kmm' | 'elimu' | 'umoja' | 'all';
  keyPoints: string[];
  scriptSw: string;
}

export const MEETING_RUN_OF_SHOW: MeetingRunStep[] = [
  {
    id: 'step_prayer_open',
    order: 1,
    timeRange: '1:00 – 1:05',
    minutes: 5,
    title: 'Ufunguzi kwa Sala',
    lead: 'Katibu Mkuu Mtendaji',
    leadRole: 'kmm',
    keyPoints: [
      'Karibisha wajumbe wote na omba mmoja wao (au wewe mwenyewe) aongoze sala fupi.',
      'Weka utulivu na kumbusha kuwa kikao chetu kimepangwa kudumu si zaidi ya saa 1:30 (hadi saa 2:30 usiku).',
    ],
    scriptSw:
      '“Habari za jioni ndugu watumishi wote. Karibuni sana katika kikao chetu cha pili hapa Ofisi ya Gavana. Kabla hatujaanza rasmi, naomba tuanze kwa sala fupi — naomba mmoja wetu atuongoze katika sala.”',
  },
  {
    id: 'step_welcome_apology',
    order: 2,
    timeRange: '1:05 – 1:12',
    minutes: 7,
    title: 'Shukrani, Taarifa ya Viongozi & Kuomba Radhi',
    lead: 'Katibu Mkuu Mtendaji',
    leadRole: 'kmm',
    keyPoints: [
      'Washukuru watumishi wote waliojitoa kufika leo.',
      'Omba radhi kwa niaba ya Ofisi ya Gavana kwa kuhamisha kikao kutoka jana (Jumatano, 23/12/2026) hadi leo (Alhamisi, 24/12/2026) kutokana na mitihani — changamoto iliyokuwa nje ya uwezo wetu.',
      'Toa taarifa kuwa Gavana na Naibu Gavana wamesafiri kuelekea nyumbani kwa mapumziko mafupi (kurefresh mind na mambo ya kifamilia).',
      'Mtambulishe kiongozi uliyeambatana naye (Katibu wa Elimu na Uvumbuzi) na mruhusu ajitambulishe yeye mwenyewe.',
    ],
    scriptSw:
      '“Kwa niaba ya Ofisi ya Gavana CNMS, napenda kuwashukuru sana kwa kufika kwenye kikao hiki cha pili. Pia tunaomba mtuwie radhi wote kwa mabadiliko ya tarehe — kikao chetu kilipangwa jana Jumatano (23/12/2026), lakini kutokana na mitihani iliyokuwa ikiendelea ilitulazimu kukisogeza hadi leo Alhamisi; changamoto hiyo haikuwa ndani ya uwezo wetu. Napenda pia kuwajulisha kuwa Gavana na Naibu Gavana hawajweza kuwepo leo kwa sababu wamesafiri kuelekea nyumbani kwa mapumziko mafupi ya kifamilia. Mimi ni Michael Fabian Jibulika, Katibu Mkuu Mtendaji, na leo nimeongozana na Katibu wa Elimu na Uvumbuzi ambaye atajitambulisha yeye mwenyewe.”',
  },
  {
    id: 'step_introductions',
    order: 3,
    timeRange: '1:12 – 1:25',
    minutes: 13,
    title: 'Utambulisho Mfupi wa Kila Mshiriki',
    lead: 'Wajumbe Wote',
    leadRole: 'all',
    keyPoints: [
      'Kila mmoja ajitambulishe kwa haraka (sekunde ~20–30): Jina lake kamili na kazi anayofanya.',
      'Lengo: Kujuana vizuri zaidi kwa faida ya wote na pia kumsaidia Katibu Mkuu Mtendaji kukumbuka majina na sekta za kila mmoja.',
      'Zungusha fomu ya mahudhurio (SN 1–40) wakati utambulisho ukiendelea ili kuokoa muda.',
    ],
    scriptSw:
      '“Kabla hatujaingia kwenye ajenda zetu rasmi, nitaomba kila mmoja wetu ajitambulishe kwa haraka sana — ataje jina lake kamili na kazi anayofanya. Hii itatusaidia sote kufahamiana vizuri na pia itanisaidia mimi binafsi kukumbuka majina yenu. Wakati huohuo, naomba fomu ya mahudhurio izunguke ili kila mmoja ajaze taarifa zake na kusaini.”',
  },
  {
    id: 'step_agenda_1',
    order: 4,
    timeRange: '1:25 – 1:50',
    minutes: 25,
    title: 'AJENDA 1: Tathmini ya Michango & Mashindano ya Michezo CNMS',
    lead: 'Katibu Mkuu Mtendaji',
    leadRole: 'kmm',
    keyPoints: [
      'Siku ya kwanza Ofisi ya Gavana ilipokea Tsh 60,000/= kutoka kwa watumishi.',
      'Baadaye ilipokea Tsh 10,000/= kutoka kwa mtumishi mmoja -> Jumla ya michango ya watumishi iliyo Ofisi ya Gavana = Tsh 70,000/=.',
      'Ofisi ya Gavana nayo imechangia kuunga mkono kwa kutoa Tsh 70,000/=.',
      'JUMLA KUU ILIYO TAYARI OFISI YA GAVANA = Tsh 140,000/=.',
      'Uliza & thibitisha: Kiasi gani kimechangiwa kwa Mhasibu wa Watumishi (mbali na Tsh 70,000/= zilizopo ofisini)?',
      'Fanyeni makabidhiano ya fedha hizo kwa uwazi na tathminini kiwango cha mafanikio ya mkakati wetu.',
      'Toa shukrani za dhati kwa waliofika na waliochangia, kisha sisitiza wote wazidi kuchangia (kuanzia Tsh 10,000/= na kuendelea; HaloPesa Lipa Namba: 23528254 — Michael Fabian Jibulika).',
    ],
    scriptSw:
      '“Nikiingia kwenye Ajenda ya Kwanza inayohusu michango ya kufanikisha mashindano ya michezo CNMS: hadi sasa kama Ofisi ya Gavana, siku ya kwanza tulipokea jumla ya shilingi 60,000/= na baadaye nikapokea shilingi 10,000/= kutoka kwa mmoja wa watumishi — hivyo kufanya jumla ya shilingi 70,000/= za watumishi zilizopo ofisini. Aidha, sisi kama Ofisi ya Gavana tumechangia shilingi 70,000/= kuunga mkono juhudi hizi, kwa hiyo jumla iliyo tayari Ofisi ya Gavana sasa ni shilingi 140,000/=. Ningependa sasa tupate taarifa kutoka kwa Mhasibu wenu ni kiasi gani kingine kimekusanywa mbali na hizi zilizoko ofisini, ili tuweze kukabidhiana kwa uwazi na kutathmini ni kwa kiwango gani tumefanikiwa kwenye mkakati wetu. Nawashukuru sana wote mliofika na mliotoa michango yenu — imekuwa na mchango mkubwa mno. Naomba tuzidi kushirikiana na kuchangia zaidi ili kukamilisha zoezi hili zima.”',
  },
  {
    id: 'step_agenda_2',
    order: 5,
    timeRange: '1:50 – 2:05',
    minutes: 15,
    title: 'AJENDA 2: Mapokezi & Ushirikishwaji wa Mwaka wa Kwanza',
    lead: 'Kiongozi wa Umoja wa Watumishi CNMS',
    leadRole: 'umoja',
    keyPoints: [
      'Mkaguze kiongozi wa kikundi cha Umoja wa Wanafunzi Watumishi CNMS aongoze na kueleza ajenda hii kwa upana wake.',
      'Andika maazimio makuu na wahusika wa utekelezaji kwa kumbukumbu za ofisi.',
    ],
    scriptSw:
      '“Kwa Ajenda ya Pili inayohusu mikakati ya kuwapokea na kuwashirikisha wanafunzi wa mwaka wa kwanza katika umoja wetu, naomba sasa nimkaribishe kiongozi wa Umoja wa Wanafunzi Watumishi CNMS atuzungumzie jambo hili kwa upana wake.”',
  },
  {
    id: 'step_agenda_3',
    order: 6,
    timeRange: '2:05 – 2:20',
    minutes: 15,
    title: 'AJENDA 3: Uchaguzi wa Viongozi wa Umoja',
    lead: 'Kiongozi wa Umoja wa Watumishi CNMS',
    leadRole: 'umoja',
    keyPoints: [
      'Mwachie kiongozi wa Umoja wa Wanafunzi Watumishi CNMS asimamie ajenda hii kwa upana wake.',
      'Hakikisha majina ya viongozi watakaochaguliwa na namba zao za simu yanarekodiwa rasmi.',
    ],
    scriptSw:
      '“Sasa tuende kwenye Ajenda ya Tatu na ya mwisho ya msingi inayohusu uchaguzi wa viongozi watakaosimamia na kuendeleza uhai wa umoja wetu. Tena namkaribisha kiongozi wa umoja wetu atuongoze kwenye sehemu hii.”',
  },
  {
    id: 'step_aob',
    order: 7,
    timeRange: '2:20 – 2:27',
    minutes: 7,
    title: 'Mengineyo (AOB)',
    lead: 'Katibu Mkuu Mtendaji & Wajumbe',
    leadRole: 'kmm',
    keyPoints: [
      'Pokea hoja fupi, maswali au mapendekezo ya ziada kama yatakuwepo.',
      'Kumbusha mambo ya msingi: kukamilisha fomu ya mahudhurio na kuwasilisha michango iliyobaki.',
    ],
    scriptSw:
      '“Kabla hatujafunga, kama kuna mengineyo mafupi, swali au jambo lolote la nyongeza, karibuni kwa dakika chache — na hakikisheni kila mmoja amejaza jina na kusaini kwenye fomu yetu ya mahudhurio.”',
  },
  {
    id: 'step_prayer_close',
    order: 8,
    timeRange: '2:27 – 2:30',
    minutes: 3,
    title: 'Kufunga Kikao kwa Sala & Kuagana',
    lead: 'Katibu Mkuu Mtendaji',
    leadRole: 'kmm',
    keyPoints: [
      'Washukuru tena wajumbe wote na wapongeze kwa nidhamu ya muda.',
      'Funga kikao kwa sala fupi ifikapo saa 2:30 kamili usiku.',
    ],
    scriptSw:
      '“Asanteni sana ndugu zangu kwa muda wenu, michango yenu na ushirikiano mkubwa. Tumezingatia muda wetu vizuri. Naomba sasa mmoja wetu atuongoze kwa sala ya kufunga, kisha tuagane kwa amani. Umoja wetu ni nguvu yetu!”',
  },
];

// Compact Firestore OfficialAnnouncementDoc representation so the guide also sits
// strictly inside Katibu Mkuu Mtendaji's Saved Announcements (`allowedEmails: [BOOTSTRAP_ADMIN_EMAIL]`).
const BLACK = '#000000';
const p = (
  segments: RichTextSegment[],
  align: 'left' | 'center' | 'right' | 'justify' = 'justify',
): RichDocBlock => ({
  id: '',
  type: 'paragraph',
  align,
  segments,
});

const c = (text: string, bold = false): RichTextSegment[] => [
  { text, bold, color: BLACK, fontSizePt: 10 },
];

const guideRawBlocks: RichDocBlock[] = [
  p(
    [
      {
        text: 'SIRI — MWONGOZO BINAFSI WA KATIBU MKUU MTENDAJI',
        bold: true,
        color: BLACK,
        fontSizePt: 10.5,
      },
    ],
    'center',
  ),
  p([
    { text: 'Kikao: ', bold: true, color: BLACK, fontSizePt: 10.2 },
    {
      text: `${WATUMISHI_KIT_META.dateDisplay}, ${WATUMISHI_KIT_META.timeDisplay} | ${WATUMISHI_KIT_META.venue} | Muda: ${WATUMISHI_KIT_META.durationCap}.`,
      color: BLACK,
      fontSizePt: 10.2,
    },
  ]),
  p([
    { text: 'Uwepo wa Viongozi: ', bold: true, color: BLACK, fontSizePt: 10.2 },
    {
      text: `${WATUMISHI_KIT_META.absenceNote}`,
      color: BLACK,
      fontSizePt: 10.2,
    },
  ]),
  p(
    [{ text: 'TAARIFA YA FEDHA (AJENDA YA 1)', bold: true, underline: true, color: BLACK, fontSizePt: 10.4 }],
    'left',
  ),
  {
    id: '',
    type: 'table',
    tableHasHeader: true,
    tableRows: [
      [c('Maelezo ya Mchango', true), c('Kiasi (Tsh)', true)],
      [c('Siku ya kwanza (watumishi -> Ofisi ya Gavana)'), c('60,000/=')],
      [c('Baadaye (mtumishi mmoja -> Ofisi ya Gavana)'), c('10,000/=')],
      [c('Jumla ya watumishi iliyo Ofisi ya Gavana', true), c('70,000/=', true)],
      [c('Mchango wa Ofisi ya Gavana (kuunga mkono)'), c('70,000/=')],
      [c('JUMLA KUU ILIYO TAYARI OFISI YA GAVANA', true), c('140,000/=', true)],
      [c('Kiasi kilicho kwa Mhasibu wa Watumishi (thibitisha)'), c('________________')],
    ],
  },
  p(
    [{ text: 'MTIRIRIKO WA KIKAO (DAKIKA 90)', bold: true, underline: true, color: BLACK, fontSizePt: 10.4 }],
    'left',
  ),
  {
    id: '',
    type: 'ordered_list',
    align: 'left',
    items: MEETING_RUN_OF_SHOW.map((step) => [
      { text: `${step.timeRange} (${step.minutes} dk) — ${step.title}: `, bold: true, color: BLACK, fontSizePt: 10 },
      { text: `[${step.lead}]`, color: BLACK, fontSizePt: 10 },
    ]),
  },
  p([
    { text: 'Maelekezo ya Haraka: ', bold: true, color: BLACK, fontSizePt: 10.1 },
    {
      text: 'Omba radhi kwa kuhamisha kikao kutoka jana (23/12/2026) kutokana na mitihani; pitisha utambulisho wa jina na kazi; zungusha fomu ya mahudhurio (SN 1–40); shukuru na sisitiza michango iendelee (kuanzia Tsh 10,000/= | HaloPesa: 23528254 — Michael Fabian Jibulika); Ajenda ya 2 & 3 waongoze viongozi wa umoja; maliza na AOB na sala ya kufunga saa 2:30 usiku.',
      color: BLACK,
      fontSizePt: 10.1,
    },
  ]),
];

export const INITIAL_WATUMISHI_MEETING_GUIDE: Omit<
  OfficialAnnouncementDoc,
  | 'createdByUid'
  | 'createdByEmail'
  | 'createdByName'
  | 'allowedEmails'
  | 'createdAt'
  | 'updatedAt'
> = {
  id: WATUMISHI_GUIDE_DOC_ID,
  officeId: 'ofisi_ya_gavana',
  officeName: 'OFISI YA GAVANA CNMS',
  themeId: 'gav_5',
  dateText: '24/12/2026',
  title: 'MWONGOZO WA KATIBU MKUU MTENDAJI — KIKAO CHA WATUMISHI (24/12/2026)',
  blocks: guideRawBlocks.map((b, idx) => ({ ...b, id: `wtm_guide_blk_${idx}` })),
  bodyFontFamily: 'Times New Roman',
  bodyLineHeight: 1.28,
  headerBarColors: ['#000000', '#27272A', '#000000', '#27272A', '#000000'],
  headerBarHeightPx: 3,
  headerBarWidthPct: 92,
  signatoryLeaderIds: ['michael_jibulika'],
  includeStamp: true,
  includeQr: false,
  stampPlacement: 'beside_signature',
  stampRotation: 0,
  stampSizePx: 118,
  signatureRotation: 0,
  signatureSizePx: 34,
  stampOffsetX: 0,
  stampOffsetY: 0,
  stampDateEnabled: false,
  stampDateText: '',
  stampDateColor: 'blue',
};
