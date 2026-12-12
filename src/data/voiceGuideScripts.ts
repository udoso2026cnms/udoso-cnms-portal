import type { NavTab } from '../components/OverviewDashboard';

export interface SpeechSegment {
  text: string;
  pauseAfterMs: number;
  styleHint?: string;
  staticAudioKey?: string;
}

export interface VoiceCheckpoint {
  topicLabel: string;
  questionAudioText: string;
  questionStaticAudioKey?: string;
  yesAckAudioText: string;
  yesAckStaticAudioKey?: string;
  clarifySegments: SpeechSegment[];
}

export interface VoiceGuideChapter {
  id: string;
  orderLabel: string;
  title: string;
  navTab: NavTab;
  segments: SpeechSegment[];
  checkpoint: VoiceCheckpoint;
  adminOnly?: boolean;
}

export interface StaticVoiceClipSpec {
  key: string;
  text: string;
  styleHint?: string;
}

export type SwahiliTimeSlot = 'morning' | 'afternoon' | 'evening' | 'night';

export function getSwahiliTimeGreeting(date = new Date()): {
  slot: SwahiliTimeSlot;
  greetingPhrase: string;
  periodLabel: string;
} {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) {
    return { slot: 'morning', greetingPhrase: 'Habari za asubuhi', periodLabel: 'Asubuhi njema' };
  }
  if (hour >= 12 && hour < 16) {
    return { slot: 'afternoon', greetingPhrase: 'Habari za mchana', periodLabel: 'Mchana mwema' };
  }
  if (hour >= 16 && hour < 19) {
    return { slot: 'evening', greetingPhrase: 'Habari za jioni', periodLabel: 'Jioni njema' };
  }
  return { slot: 'night', greetingPhrase: 'Habari za usiku', periodLabel: 'Usiku mwema' };
}

const STATIC_TIME_GREETINGS: Array<{
  key: string;
  slot: SwahiliTimeSlot;
  isAdmin: boolean;
  text: string;
}> = [
  {
    key: 'greet_morning_admin',
    slot: 'morning',
    isAdmin: true,
    text: 'Habari za asubuhi Mheshimiwa Katibu Mkuu Mtendaji. Mimi ni mwongozo wako wa sauti kutoka kwa mbunifu aliyekutengenezea mfumo huu wa UDOSO C N M S.',
  },
  {
    key: 'greet_afternoon_admin',
    slot: 'afternoon',
    isAdmin: true,
    text: 'Habari za mchana Mheshimiwa Katibu Mkuu Mtendaji. Mimi ni mwongozo wako wa sauti kutoka kwa mbunifu aliyekutengenezea mfumo huu wa UDOSO C N M S.',
  },
  {
    key: 'greet_evening_admin',
    slot: 'evening',
    isAdmin: true,
    text: 'Habari za jioni Mheshimiwa Katibu Mkuu Mtendaji. Mimi ni mwongozo wako wa sauti kutoka kwa mbunifu aliyekutengenezea mfumo huu wa UDOSO C N M S.',
  },
  {
    key: 'greet_night_admin',
    slot: 'night',
    isAdmin: true,
    text: 'Habari za usiku Mheshimiwa Katibu Mkuu Mtendaji. Mimi ni mwongozo wako wa sauti kutoka kwa mbunifu aliyekutengenezea mfumo huu wa UDOSO C N M S.',
  },
  {
    key: 'greet_morning_leader',
    slot: 'morning',
    isAdmin: false,
    text: 'Habari za asubuhi Mheshimiwa Kiongozi. Mimi ni mwongozo wako wa sauti niliyetayarishwa na mbunifu wa mfumo huu wa UDOSO C N M S, nikikusaidia kwa utulivu kuelewa kila sehemu.',
  },
  {
    key: 'greet_afternoon_leader',
    slot: 'afternoon',
    isAdmin: false,
    text: 'Habari za mchana Mheshimiwa Kiongozi. Mimi ni mwongozo wako wa sauti niliyetayarishwa na mbunifu wa mfumo huu wa UDOSO C N M S, nikikusaidia kwa utulivu kuelewa kila sehemu.',
  },
  {
    key: 'greet_evening_leader',
    slot: 'evening',
    isAdmin: false,
    text: 'Habari za jioni Mheshimiwa Kiongozi. Mimi ni mwongozo wako wa sauti niliyetayarishwa na mbunifu wa mfumo huu wa UDOSO C N M S, nikikusaidia kwa utulivu kuelewa kila sehemu.',
  },
  {
    key: 'greet_night_leader',
    slot: 'night',
    isAdmin: false,
    text: 'Habari za usiku Mheshimiwa Kiongozi. Mimi ni mwongozo wako wa sauti niliyetayarishwa na mbunifu wa mfumo huu wa UDOSO C N M S, nikikusaidia kwa utulivu kuelewa kila sehemu.',
  },
];

export const STATIC_ESCALATION_CLIPS: {
  clarifyRetryIntro: SpeechSegment;
  leaderEscalation: SpeechSegment[];
  adminEscalation: SpeechSegment[];
} = {
  clarifyRetryIntro: {
    staticAudioKey: 'clarify_retry_intro',
    text: 'Sawa kabisa Mheshimiwa, ngoja nirudie maelezo haya kwa utulivu na kwa lugha nyepesi zaidi ili uelewe vizuri.',
    pauseAfterMs: 850,
  },
  leaderEscalation: [
    {
      staticAudioKey: 'escalate_leader_1',
      text: 'Mheshimiwa, nimeona bado kipengele hiki hakijaeleweka kikamilifu baada ya maelezo ya mara tatu.',
      pauseAfterMs: 950,
    },
    {
      staticAudioKey: 'escalate_leader_2',
      text: 'Ili usipate changamoto yoyote kwenye utekelezaji, tafadhali mtafute Mheshimiwa Katibu Mkuu Mtendaji moja kwa moja ili akupatie maelekezo ya kina hatua kwa hatua.',
      pauseAfterMs: 800,
    },
  ],
  adminEscalation: [
    {
      staticAudioKey: 'escalate_admin_1',
      text: 'Mheshimiwa Katibu Mkuu Mtendaji, baada ya maelezo haya ya mara tatu, unaweza kupumzika kidogo kisha ukajaribu moja kwa moja kwenye ukurasa husika au kurejea baadaye.',
      pauseAfterMs: 800,
    },
  ],
};

export function buildPersonalizedVoiceGuideChapters(params: {
  fullName: string;
  title: string;
  officeName: string;
  isAdmin: boolean;
  now?: Date;
}): VoiceGuideChapter[] {
  const { fullName, title, officeName, isAdmin, now = new Date() } = params;
  const { slot, greetingPhrase } = getSwahiliTimeGreeting(now);
  const cleanName = fullName.trim() || 'Kiongozi';
  const cleanTitle = title.trim() || 'Kiongozi wa Serikali ya Wanafunzi';
  const cleanOffice = officeName.trim() || 'UDOSO C N M S';
  const greetingKey = `greet_${slot}_${isAdmin ? 'admin' : 'leader'}`;

  const introSegment: SpeechSegment = isAdmin
    ? {
        staticAudioKey: greetingKey,
        text: `${greetingPhrase} Mheshimiwa ${cleanName}, ${cleanTitle}. Mimi ni mwongozo wako wa sauti kutoka kwa mbunifu aliyekutengenezea mfumo huu wa UDOSO C N M S.`,
        pauseAfterMs: 1400,
      }
    : {
        staticAudioKey: greetingKey,
        text: `${greetingPhrase} Mheshimiwa ${cleanName}, ${cleanTitle} katika ${cleanOffice}. Mimi ni mwongozo wako wa sauti niliyetayarishwa na mbunifu wa mfumo huu wa UDOSO C N M S, nikikusaidia kwa utulivu kuelewa kila sehemu.`,
        pauseAfterMs: 1450,
      };

  const chapters: VoiceGuideChapter[] = [
    {
      id: 'welcome_purpose',
      orderLabel: '01',
      title: 'Salamu Rasmi na Lengo la Mfumo',
      navTab: 'overview',
      segments: [
        introSegment,
        {
          staticAudioKey: 'ch01_seg2',
          text: 'Lengo kuu la kujenga mfumo huu ni kuziunganisha Ofisi ya Gavana na Sekretarieti zote saba pamoja, ili kazi za uongozi zifanyike kwa uwazi, kwa mpangilio rasmi, na bila kupoteza taarifa yoyote.',
          pauseAfterMs: 1850,
        },
        {
          staticAudioKey: 'ch01_seg3',
          text: 'Kupitia jukwaa hili, tunahifadhi matukio ya kila siku, tunaandaa matangazo yenye ubora wa chuo, tunazuia kurudia taarifa kwenye magroup ya wanafunzi, na tunakusanya ripoti za mwezi kwa wakati mmoja.',
          pauseAfterMs: 1200,
        },
      ],
      checkpoint: {
        topicLabel: 'Utangulizi na Lengo Kuu la Mfumo',
        questionAudioText:
          'Je, Mheshimiwa, utangulizi na lengo kuu la mfumo huu limeeleweka vizuri, au ungependa nikufafanulie zaidi?',
        questionStaticAudioKey: 'ch01_q',
        yesAckAudioText:
          'Vizuri sana Mheshimiwa. Basi tuendelee sasa na sehemu inayofuata kwa utulivu.',
        yesAckStaticAudioKey: 'ch01_yes',
        clarifySegments: [
          {
            staticAudioKey: 'ch01_clar1',
            text: 'Sawa kabisa Mheshimiwa, ngoja nikufafanulie kwa kifupi na kwa uwazi zaidi.',
            pauseAfterMs: 950,
          },
          {
            staticAudioKey: 'ch01_clar2',
            text: 'Fikiria mfumo huu kama ofisi yako ya kidijitali. Kila unachofanya kwenye ofisi yako, kuanzia matangazo, vikao, hadi shughuli za kila siku, kinarekodiwa hapa ili Katibu Mkuu na Gavana waone mchango wako kwa usawa bila makaratasi kupotea.',
            pauseAfterMs: 1600,
          },
        ],
      },
    },
    {
      id: 'overview_notifications',
      orderLabel: '02',
      title: 'Dashibodi, Profaili na Arifa',
      navTab: 'overview',
      segments: [
        {
          staticAudioKey: 'ch02_seg1',
          text: 'Unapoingia ndani ya mfumo, ukurasa wa kwanza unaouona ni Dashibodi ya Ofisi yako.',
          pauseAfterMs: 950,
        },
        {
          staticAudioKey: 'ch02_seg2',
          text: 'Hapa unaona muhtasari wa matangazo yako, idadi ya shughuli za mwezi ulizorekodi, pamoja na alama ya kengele ya Arifa juu kulia inayokukumbusha vikao vipya na siku ambazo bado hujajaza kumbukumbu zako.',
          pauseAfterMs: 1900,
        },
        {
          staticAudioKey: 'ch02_seg3',
          text: 'Jambo la kwanza muhimu sana: fungua sehemu ya Profaili na Picha, pakia picha yako rasmi, namba ya simu, sahihi yako, na muhuri. Ukiziweka mara moja tu, mfumo utazitumia moja kwa moja kwenye kila barua utakayoiandika.',
          pauseAfterMs: 1200,
        },
      ],
      checkpoint: {
        topicLabel: 'Dashibodi ya Ofisi na Profaili Yako',
        questionAudioText:
          'Je, Mheshimiwa, namna ya kutumia Dashibodi, Arifa, na kuweka Profaili imeeleweka vizuri?',
        questionStaticAudioKey: 'ch02_q',
        yesAckAudioText:
          'Sawa kabisa Mheshimiwa, nimefurahi kusikia hivyo. Sasa tuingie kwenye kipengele cha matangazo.',
        yesAckStaticAudioKey: 'ch02_yes',
        clarifySegments: [
          {
            staticAudioKey: 'ch02_clar1',
            text: 'Sawa, ngoja nilieleze hatua kwa hatua ili liwe jepesi kabisa.',
            pauseAfterMs: 900,
          },
          {
            staticAudioKey: 'ch02_clar2',
            text: 'Angalia upande wa kushoto chini au juu kulia kwenye jina lako. Ukibofya Profaili na Picha, utapata sehemu ya kuchagua picha na kuchora au kupakia sahihi yako. Ukishaihifadhi, huhitaji kuisaini tena kila unapoandika tangazo jipya.',
            pauseAfterMs: 1650,
          },
        ],
      },
    },
    {
      id: 'directives',
      orderLabel: '03',
      title: 'Matangazo kwa Magroup ya C R',
      navTab: 'directives',
      segments: [
        {
          staticAudioKey: 'ch03_seg1',
          text: 'Sasa tuangalie sehemu ya Matangazo na wawakilishi wa madarasa, yaani C R.',
          pauseAfterMs: 950,
        },
        {
          staticAudioKey: 'ch03_seg2',
          text: 'Hapa unaweza kupakia picha ya tangazo, faili la P D F, au ujumbe wa maandishi, kisha kuuchagua uwafikie viongozi wote au ofisi yako pekee.',
          pauseAfterMs: 1750,
        },
        {
          staticAudioKey: 'ch03_seg3',
          text: 'Zingatia ulinzi huu muhimu tuliouweka: unapohitaji kutuma tangazo kwenda WhatsApp ya Mwaka wa Kwanza, wa Pili, au wa Tatu, tumia vitufe vilivyopo hapa ndani ya mfumo. Mfumo unarekodi jina lako na muda uliotuma, ili kiongozi mwingine asije akarudia tangazo hilohilo.',
          pauseAfterMs: 1200,
        },
      ],
      checkpoint: {
        topicLabel: 'Utumaji wa Matangazo Bila Majirudio',
        questionAudioText:
          'Je, Mheshimiwa, utaratibu huu wa kutuma matangazo kwa C R bila kurudia umeeleweka vizuri?',
        questionStaticAudioKey: 'ch03_q',
        yesAckAudioText:
          'Vizuri sana Mheshimiwa. Basi sasa tusogee kwenye Studio ya kuandaa barua na matangazo rasmi.',
        yesAckStaticAudioKey: 'ch03_yes',
        clarifySegments: [
          {
            staticAudioKey: 'ch03_clar1',
            text: 'Ngoja nikupatie mfano wa wazi wa jinsi ulinzi huo unavyokusaidia.',
            pauseAfterMs: 900,
          },
          {
            staticAudioKey: 'ch03_clar2',
            text: 'Tuseme Katibu tayari ametuma tangazo kwenye group la Mwaka wa Kwanza kupitia kitufe kilichopo hapa. Naibu Katibu akiingia baadaye, ataona alama inayoonyesha tayari limetumwa na saa iliyotumwa, hivyo hatajituma mara ya pili na kuepusha fujo kwenye magroup ya wanafunzi.',
            pauseAfterMs: 1700,
          },
        ],
      },
    },
    {
      id: 'announcement_studio',
      orderLabel: '04',
      title: 'Studio ya Tangazo Rasmi',
      navTab: 'announcement_studio',
      segments: [
        {
          staticAudioKey: 'ch04_seg1',
          text: 'Sehemu ya nne ni Studio ya Tangazo Rasmi, ambapo unaandaa barua na matangazo yenye hadhi ya Chuo Kikuu cha Dodoma.',
          pauseAfterMs: 950,
        },
        {
          staticAudioKey: 'ch04_seg2',
          text: 'Mfumo tayari umeweka fonti rasmi ya Times New Roman, nembo za Chuo na UDOSO, mstari wa rangi tano wa ofisi yako, na msimbo wa Q R kwa mawasiliano.',
          pauseAfterMs: 1750,
        },
        {
          staticAudioKey: 'ch04_seg3',
          text: 'Kazi yako ni kuandika kichwa cha tangazo, tarehe, na ujumbe wako, kisha ukague hakikisho upande wa kulia kuona kurasa zote zimekaa sawa kabla ya kupakua picha au P D F.',
          pauseAfterMs: 1200,
        },
      ],
      checkpoint: {
        topicLabel: 'Studio ya Tangazo Rasmi',
        questionAudioText:
          'Je, Mheshimiwa, namna ya kutengeneza tangazo rasmi hapa imeeleweka vizuri?',
        questionStaticAudioKey: 'ch04_q',
        yesAckAudioText:
          'Hongera Mheshimiwa. Sasa tuangalie sehemu ya Vikao na Uwasilishaji Mubashara.',
        yesAckStaticAudioKey: 'ch04_yes',
        clarifySegments: [
          {
            staticAudioKey: 'ch04_clar1',
            text: 'Sawa, ngoja nifafanue sehemu moja ambayo watu wengi huuliza.',
            pauseAfterMs: 900,
          },
          {
            staticAudioKey: 'ch04_clar2',
            text: 'Ikiwa barua yako ni ndefu, usijali kuhusu vipimo vya karatasi. Studio inagawanya kurasa kiotomatiki, na chini ya hakikisho unaweza kubonyeza ukurasa wa kwanza au wa pili kuhakikisha sahihi yako na muhuri zimekaa vizuri kabla hujapakua.',
            pauseAfterMs: 1700,
          },
        ],
      },
    },
    {
      id: 'meetings',
      orderLabel: '05',
      title: 'Vikao, Mahudhurio na Live Presentation',
      navTab: 'meetings',
      segments: [
        {
          staticAudioKey: 'ch05_seg1',
          text: 'Katika sehemu ya Vikao na Agenda, unaweza kuitisha kikao kipya kwa kuweka jina la kikao, tarehe, muda, mahali, na agenda.',
          pauseAfterMs: 950,
        },
        {
          staticAudioKey: 'ch05_seg2',
          text: 'Mfumo utakupa fomu za mahudhurio za P D F au Word, na msimbo wa Q R ambapo wajumbe wanaweza kuthibitisha mahudhurio au kuomba udhuru mtandaoni.',
          pauseAfterMs: 1850,
        },
        {
          staticAudioKey: 'ch05_seg3',
          text: 'Zaidi ya hapo, kwenye Live Presentation unaweza kupakia PowerPoint au kuunda slides zako, kupiga kura mubashara, na kuwasha sauti ya kikao mtandaoni ili wajumbe wakusikie na waombe ruhusa ya kuongea kwa zamu.',
          pauseAfterMs: 1200,
        },
      ],
      checkpoint: {
        topicLabel: 'Vikao, Mahudhurio na Live Presentation',
        questionAudioText:
          'Je, Mheshimiwa, kipengele hiki cha Vikao na Live Presentation kimeeleweka vizuri?',
        questionStaticAudioKey: 'ch05_q',
        yesAckAudioText:
          'Safi sana Mheshimiwa. Sasa tuingie kwenye sehemu muhimu zaidi ya mfumo huu: Ripoti za Mwezi.',
        yesAckStaticAudioKey: 'ch05_yes',
        clarifySegments: [
          {
            staticAudioKey: 'ch05_clar1',
            text: 'Ngoja nikueleze kwa utulivu hasa kuhusu Live Presentation na sauti ya kikao.',
            pauseAfterMs: 900,
          },
          {
            staticAudioKey: 'ch05_clar2',
            text: 'Unapowasha Live Presentation, unatoa Q R code moja kwa wajumbe. Wakii-scan kwenye simu zao, wanaona slides za umma pekee bila kuona madondoo yako ya siri. Na ukiwasha sauti ya kikao, maiki yako inasikika moja kwa moja kwao.',
            pauseAfterMs: 1700,
          },
        ],
      },
    },
    {
      id: 'reports',
      orderLabel: '06',
      title: 'Rekodi za Kila Siku na Ripoti za Mwezi',
      navTab: 'reports',
      segments: [
        {
          staticAudioKey: 'ch06_seg1',
          text: 'Hii sehemu ya Ripoti za Mwezi ndiyo moyo wa uwajibikaji wa Serikali ya Wanafunzi, hivyo naomba uisikilize kwa utulivu.',
          pauseAfterMs: 1000,
        },
        {
          staticAudioKey: 'ch06_seg2',
          text: 'Kuna vichupo viwili vikuu kwa kila ofisi. Kichupo cha kwanza ni Rekodi za Kila Siku. Kila siku jaza shughuli uliyofanya pamoja na matokeo yake, au kama hukufanya shughuli yoyote siku hiyo, bofya chaguo la Hakuna Shughuli iliyofanyika ili siku hiyo isihesabike kama pengo.',
          pauseAfterMs: 1950,
        },
        {
          staticAudioKey: 'ch06_seg3',
          text: 'Katibu Mkuu Mtendaji huweka tarehe na saa ya mwisho ya kujaza rekodi na ya kutuma ripoti. Ukikamilisha, nenda kwenye kichupo cha pili cha Hakiki na Tuma Ripoti. Kumbuka: ukichelewa kutuma baada ya saa ya mwisho iliyowekwa, ripoti itafika kwa Katibu Mkuu lakini mfumo utakupa moja kwa moja Onyo la Kuchelewesha Ripoti.',
          pauseAfterMs: 1250,
        },
      ],
      checkpoint: {
        topicLabel: 'Rekodi za Kila Siku na Onyo la Kuchelewa Ripoti',
        questionAudioText:
          'Je, Mheshimiwa, utaratibu wa kujaza rekodi za kila siku na muda wa mwisho wa ripoti umeeleweka vizuri?',
        questionStaticAudioKey: 'ch06_q',
        yesAckAudioText:
          'Nimefurahi sana kusikia hivyo Mheshimiwa. Sasa tuangalie kipengele cha Pongezi na mambo muhimu ya kuzingatia.',
        yesAckStaticAudioKey: 'ch06_yes',
        clarifySegments: [
          {
            staticAudioKey: 'ch06_clar1',
            text: 'Sawa kabisa, ngoja nirudie kwa mfano rahisi ili usisahau kamwe.',
            pauseAfterMs: 900,
          },
          {
            staticAudioKey: 'ch06_clar2',
            text: 'Tuseme Katibu Mkuu ameweka mwisho wa kutuma ripoti kuwa tarehe ishirini na nne saa nane mchana. Ukijaza matukio yako kila siku jioni kwa dakika mbili tu, ukifika tarehe ishirini na nne unakagua tu na kubofya Tuma Ripoti ndani ya muda, hivyo huepuki kabisa onyo la kuchelewa.',
            pauseAfterMs: 1750,
          },
        ],
      },
    },
    {
      id: 'congrats_profile',
      orderLabel: '07',
      title: 'Studio ya Pongezi na Muhtasari wa Mwisho',
      navTab: 'congrats',
      segments: [
        {
          staticAudioKey: 'ch07_seg1',
          text: 'Katika Studio ya Pongezi na Birthday, unaweza kutengeneza kadi za heri ya kuzaliwa, pongezi za ufaulu, au shukrani zikiwa na rangi tatu maalumu za sekretarieti yako.',
          pauseAfterMs: 1700,
        },
        {
          staticAudioKey: 'ch07_seg2',
          text: `Mwisho kabisa, Mheshimiwa ${cleanName}, kumbuka mambo matatu makuu: jaza shughuli zako kila siku bila kuacha pengo, tumia vitufe vya mfumo unapotuma matangazo kwa C R ili kuzuia majirudio, na pakia picha na sahihi yako mapema kwenye Profaili.`,
          pauseAfterMs: 1200,
        },
      ],
      checkpoint: {
        topicLabel: 'Studio ya Pongezi na Kanuni Kuu',
        questionAudioText:
          'Je, Mheshimiwa, maelezo haya ya mwisho na kadi za pongezi yameeleweka vizuri?',
        questionStaticAudioKey: 'ch07_q',
        yesAckAudioText: isAdmin
          ? 'Vizuri sana Mheshimiwa Katibu Mkuu. Sasa tuangalie sura yako maalumu ya Admin na Udhibiti Mkuu.'
          : 'Hongera sana Mheshimiwa! Umekamilisha mwongozo wote kwa ufanisi. Ukikwama popote, tumia sehemu ya kuuliza swali hapa chini wakati wowote.',
        yesAckStaticAudioKey: isAdmin ? 'ch07_yes_admin' : 'ch07_yes_leader',
        clarifySegments: [
          {
            staticAudioKey: 'ch07_clar1',
            text: 'Sawa Mheshimiwa, ngoja nikuongezee dokezo moja rahisi kuhusu kadi za pongezi.',
            pauseAfterMs: 900,
          },
          {
            staticAudioKey: 'ch07_clar2',
            text: 'Chagua picha ya mhusika aliye wazi, andika jina lake kwa usahihi na ujumbe mfupi wa heshima, kisha pakua picha safi ya kadi. Kama una swali jingine lolote baada ya hapa, bonyeza tu kitufe cha kuuliza swali kwa sauti au maandishi.',
            pauseAfterMs: 1650,
          },
        ],
      },
    },
  ];

  if (isAdmin) {
    chapters.push({
      id: 'admin_control',
      orderLabel: '08',
      title: 'Udhibiti Mkuu wa Katibu Mkuu (Admin)',
      navTab: 'admin',
      adminOnly: true,
      segments: [
        {
          staticAudioKey: 'ch08_seg1',
          text: 'Sasa Mheshimiwa Katibu Mkuu Mtendaji, hii ni sehemu yako binafsi ya udhibiti mkuu wa mfumo mzima.',
          pauseAfterMs: 950,
        },
        {
          staticAudioKey: 'ch08_seg2',
          text: 'Ndani ya kichupo cha Admin na Nembo Kuu, unaweza kubadilisha nembo za chuo na UDOSO, kusimamia viungo vya magroup ya WhatsApp ya viongozi na C R, pamoja na kuidhinisha akaunti mpya za viongozi.',
          pauseAfterMs: 1850,
        },
        {
          staticAudioKey: 'ch08_seg3',
          text: 'Na ukiingia kwenye Ripoti za Mwezi kichupo cha tatu, unaweza kuweka na kubadilisha tarehe na saa ya mwisho ya rekodi za kila siku na ripoti, kuchuja ofisi zilizotuma ndani ya muda au zilizochelewa na kupewa onyo, na kuunganisha ripoti kuu ya mwezi mmoja.',
          pauseAfterMs: 1200,
        },
      ],
      checkpoint: {
        topicLabel: 'Udhibiti Mkuu wa Katibu Mkuu',
        questionAudioText:
          'Je, Mheshimiwa Katibu Mkuu, zana zako za usimamizi na udhibiti wa ripoti zimeeleweka vizuri?',
        questionStaticAudioKey: 'ch08_q',
        yesAckAudioText:
          'Basi hongera sana Mheshimiwa Katibu Mkuu Mtendaji. Mfumo wote uko mikononi mwako sasa, na ukihitaji ushauri wowote uliza tu swali hapa chini.',
        yesAckStaticAudioKey: 'ch08_yes',
        clarifySegments: [
          {
            staticAudioKey: 'ch08_clar1',
            text: 'Sawa Mheshimiwa, ngoja nikuonyeshe sehemu ya haraka zaidi ya kubadilisha muda wa mwisho.',
            pauseAfterMs: 900,
          },
          {
            staticAudioKey: 'ch08_clar2',
            text: 'Ukifungua Ripoti za Mwezi, pale juu kwenye bango la ratiba kuna kitufe cha Hariri Tarehe na Muda wa Mwisho. Ukibofya tu, unachagua tarehe na saa ya kujaza matukio na ya kutuma ripoti mara moja kwa ofisi zote nane.',
            pauseAfterMs: 1700,
          },
        ],
      },
    });
  }

  return chapters;
}

export function getChapterStaticVoiceClips(): StaticVoiceClipSpec[] {
  const seen = new Map<string, StaticVoiceClipSpec>();

  for (const g of STATIC_TIME_GREETINGS) {
    seen.set(g.key, { key: g.key, text: g.text });
  }

  for (const esc of [
    STATIC_ESCALATION_CLIPS.clarifyRetryIntro,
    ...STATIC_ESCALATION_CLIPS.leaderEscalation,
    ...STATIC_ESCALATION_CLIPS.adminEscalation,
  ]) {
    if (esc.staticAudioKey) {
      seen.set(esc.staticAudioKey, {
        key: esc.staticAudioKey,
        text: esc.text,
        styleHint: esc.styleHint,
      });
    }
  }

  const adminChapters = buildPersonalizedVoiceGuideChapters({
    fullName: 'Kiongozi',
    title: 'Katibu Mkuu Mtendaji',
    officeName: 'Ofisi ya Gavana',
    isAdmin: true,
  });

  const leaderChapters = buildPersonalizedVoiceGuideChapters({
    fullName: 'Kiongozi',
    title: 'Kiongozi',
    officeName: 'Sekretarieti',
    isAdmin: false,
  });

  for (const ch of [...adminChapters, ...leaderChapters]) {
    for (const seg of ch.segments) {
      if (seg.staticAudioKey && !seg.staticAudioKey.startsWith('greet_')) {
        const textForStatic =
          seg.staticAudioKey === 'ch07_seg2'
            ? 'Mwisho kabisa, Mheshimiwa Kiongozi, kumbuka mambo matatu makuu: jaza shughuli zako kila siku bila kuacha pengo, tumia vitufe vya mfumo unapotuma matangazo kwa C R ili kuzuia majirudio, na pakia picha na sahihi yako mapema kwenye Profaili.'
            : seg.text;
        if (!seen.has(seg.staticAudioKey)) {
          seen.set(seg.staticAudioKey, {
            key: seg.staticAudioKey,
            text: textForStatic,
            styleHint: seg.styleHint,
          });
        }
      }
    }
    if (ch.checkpoint.questionStaticAudioKey) {
      seen.set(ch.checkpoint.questionStaticAudioKey, {
        key: ch.checkpoint.questionStaticAudioKey,
        text: ch.checkpoint.questionAudioText,
        styleHint: 'Warm inquisitive gentle question asking if the listener understood clearly.',
      });
    }
    if (ch.checkpoint.yesAckStaticAudioKey) {
      seen.set(ch.checkpoint.yesAckStaticAudioKey, {
        key: ch.checkpoint.yesAckStaticAudioKey,
        text: ch.checkpoint.yesAckAudioText,
      });
    }
    for (const clar of ch.checkpoint.clarifySegments) {
      if (clar.staticAudioKey && !seen.has(clar.staticAudioKey)) {
        seen.set(clar.staticAudioKey, {
          key: clar.staticAudioKey,
          text: clar.text,
          styleHint: clar.styleHint,
        });
      }
    }
  }

  return Array.from(seen.values());
}
