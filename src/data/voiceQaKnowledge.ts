import type { SpeechSegment, StaticVoiceClipSpec } from './voiceGuideScripts';

export interface StaticQaTopic {
  id: string;
  sectionHint: string;
  keywords: string[];
  segments: SpeechSegment[];
}

export const STATIC_QA_TOPICS: StaticQaTopic[] = [
  {
    id: 'daily_records',
    sectionHint: 'Rekodi za Kila Siku',
    keywords: [
      'rekodi',
      'kila siku',
      'tukio',
      'matukio',
      'shughuli',
      'daily',
      'jaza',
      'hakuna shughuli',
      'pengo',
      'utekelezaji',
      'hatua',
    ],
    segments: [
      {
        staticAudioKey: 'qa_daily_1',
        text: 'Mheshimiwa, ili kurekodi tukio la kila siku, fungua sehemu ya Ripoti za Mwezi kisha baki kwenye kichupo cha kwanza kinachoitwa Rekodi za Kila Siku.',
        pauseAfterMs: 950,
      },
      {
        staticAudioKey: 'qa_daily_2',
        text: 'Chagua tarehe husika, andika tukio ulilofanya, utekelezaji wake, na hatua zinazofuata kisha uhifadhi. Kama siku hiyo hukupata shughuli yoyote, bofya chaguo la Hakuna Shughuli iliyofanyika ili siku hiyo isihesabike kuwa na pengo.',
        pauseAfterMs: 1200,
      },
    ],
  },
  {
    id: 'late_report',
    sectionHint: 'Muda wa Mwisho & Onyo la Ripoti',
    keywords: [
      'chelewa',
      'kuchelewa',
      'onyo',
      'late',
      'deadline',
      'muda wa mwisho',
      'tarehe 24',
      'saa 6',
      'saa 8',
      'saa sita',
      'saa nane',
      'kufunga',
      'itakuwaje',
    ],
    segments: [
      {
        staticAudioKey: 'qa_late_1',
        text: 'Mheshimiwa, Katibu Mkuu Mtendaji huweka tarehe na saa ya mwisho ya kujaza rekodi pamoja na saa ya mwisho ya kutuma ripoti ya mwezi.',
        pauseAfterMs: 950,
      },
      {
        staticAudioKey: 'qa_late_2',
        text: 'Ukichelewa kutuma ripoti baada ya muda huo wa mwisho, mfumo bado utakuruhusu kuituma ili ifike kwa Katibu Mkuu, lakini utakupa Onyo la Kuchelewesha Ripoti moja kwa moja na kuweka alama hiyo kwenye uchujaji wa waliochelewa.',
        pauseAfterMs: 1200,
      },
    ],
  },
  {
    id: 'submit_merge_report',
    sectionHint: 'Kutuma na Kuunganisha Ripoti',
    keywords: [
      'tuma ripoti',
      'hakiki',
      'unganisha',
      'merge',
      'pakua ripoti',
      'pdf',
      'word',
      'mwezi',
      'ripoti kuu',
    ],
    segments: [
      {
        staticAudioKey: 'qa_submit_1',
        text: 'Ukishajaza rekodi za siku zote, nenda kwenye kichupo cha pili ndani ya Ripoti za Mwezi kinachoitwa Hakiki na Tuma Ripoti.',
        pauseAfterMs: 900,
      },
      {
        staticAudioKey: 'qa_submit_2',
        text: 'Hapo utakagua jedwali zima la ofisi yako, kisha ubofye Tuma Ripoti Kwenda kwa Katibu Mkuu. Baadaye Katibu Mkuu Mtendaji anaweza kuchuja ofisi zilizotuma ndani ya muda au zilizochelewa na kuunganisha ripoti kuu ya mwezi mmoja.',
        pauseAfterMs: 1200,
      },
    ],
  },
  {
    id: 'cr_whatsapp',
    sectionHint: 'Matangazo & Magroup ya CRs',
    keywords: [
      'cr',
      'crs',
      'wawakilishi',
      'tangazo',
      'matangazo',
      'whatsapp',
      'group',
      'magroup',
      'rudia',
      'kurudia',
      'majirudio',
      'mwaka wa kwanza',
      'mwaka wa pili',
      'mwaka wa tatu',
    ],
    segments: [
      {
        staticAudioKey: 'qa_cr_1',
        text: 'Ili kuzuia kurudia matangazo kwenye magroup ya wawakilishi wa madarasa yaani C R, fungua sehemu ya Matangazo na C R.',
        pauseAfterMs: 900,
      },
      {
        staticAudioKey: 'qa_cr_2',
        text: 'Pakia picha, faili la P D F, au ujumbe wako kisha utumie vitufe vya kutuma kwa Mwaka wa Kwanza, wa Pili, au wa Tatu vilivyopo hapo ndani. Mfumo huandika jina na muda wa kiongozi aliyetuma kwanza ili wengine waone kuwa tangazo tayari limefika.',
        pauseAfterMs: 1200,
      },
    ],
  },
  {
    id: 'profile_signature',
    sectionHint: 'Profaili, Sahihi na Muhuri',
    keywords: [
      'profaili',
      'profile',
      'sahihi',
      'signature',
      'picha',
      'photo',
      'muhuri',
      'stamp',
      'simu',
      'namba',
    ],
    segments: [
      {
        staticAudioKey: 'qa_prof_1',
        text: 'Mheshimiwa, kuweka picha, sahihi na muhuri wako ni rahisi sana. Bofya jina lako juu kulia au kitufe cha Profaili na Picha kilichopo chini kushoto.',
        pauseAfterMs: 900,
      },
      {
        staticAudioKey: 'qa_prof_2',
        text: 'Humo ndani unaweza kupakia picha yako rasmi, kuweka namba yako ya simu, na kuchora au kupakia sahihi yenye mandhari safi. Ukishahifadhi, sahihi yako itawekwa moja kwa moja kwenye matangazo na nyaraka zako za Studio.',
        pauseAfterMs: 1200,
      },
    ],
  },
  {
    id: 'official_studio',
    sectionHint: 'Studio ya Tangazo Rasmi',
    keywords: [
      'studio',
      'barua',
      'tangazo rasmi',
      'times new roman',
      'nembo',
      'mstari',
      'qr',
      'kurasa',
      'ukubwa',
    ],
    segments: [
      {
        staticAudioKey: 'qa_studio_1',
        text: 'Kwenye Studio ya Tangazo Rasmi, mfumo tayari umekuandalia muundo rasmi wa Chuo Kikuu cha Dodoma ukiwa na fonti ya Times New Roman, nembo za Chuo na UDOSO, pamoja na mstari wa rangi tano wa ofisi yako.',
        pauseAfterMs: 950,
      },
      {
        staticAudioKey: 'qa_studio_2',
        text: 'Andika tu kichwa cha tangazo, tarehe na maudhui ya barua yako, kisha angalia hakikisho upande wa kulia na chagua kurasa kama barua ni ndefu kabla ya kupakua faili safi la P D F au picha.',
        pauseAfterMs: 1200,
      },
    ],
  },
  {
    id: 'meetings_qr',
    sectionHint: 'Vikao, Agenda na Mahudhurio',
    keywords: [
      'kikao',
      'vikao',
      'agenda',
      'mahudhurio',
      'udhuru',
      'attendance',
      'mkutano',
      'fomu',
    ],
    segments: [
      {
        staticAudioKey: 'qa_mtg_1',
        text: 'Katika sehemu ya Vikao na Agenda, unaweza kutengeneza kikao kipya kwa kujaza jina la kikao, ukumbi, tarehe, muda na orodha ya agenda.',
        pauseAfterMs: 900,
      },
      {
        staticAudioKey: 'qa_mtg_2',
        text: 'Ukishaunda kikao, mfumo unakupa kiotomatiki msimbo wa Q R kwa ajili ya wajumbe kuthibitisha mahudhurio au kuomba udhuru mtandaoni, pamoja na fomu iliyopangwa vizuri ya P D F au Word.',
        pauseAfterMs: 1200,
      },
    ],
  },
  {
    id: 'live_presentation',
    sectionHint: 'Live Presentation & Sauti',
    keywords: [
      'live',
      'presentation',
      'uwasilishaji',
      'slide',
      'slides',
      'powerpoint',
      'pptx',
      'sauti',
      'maiki',
      'mic',
      'kura',
      'poll',
      'mkono',
    ],
    segments: [
      {
        staticAudioKey: 'qa_live_1',
        text: 'Kwenye Live Presentation ndani ya Kikao, unaweza kupakia PowerPoint au kutengeneza slides zako na kutoa Q R code moja kwa washiriki wote wa kikao.',
        pauseAfterMs: 950,
      },
      {
        staticAudioKey: 'qa_live_2',
        text: 'Washiriki wataona slides za umma pekee bila madondoo yako binafsi ya siri. Pia ukibonyeza washa sauti ya kikao na kisha uwashe maiki yako, sauti yako itawafikia wajumbe na wanaweza kunyoosha mkono uwape zamu ya kuzungumza.',
        pauseAfterMs: 1200,
      },
    ],
  },
  {
    id: 'congrats_cards',
    sectionHint: 'Studio ya Pongezi na Birthday',
    keywords: [
      'pongezi',
      'birthday',
      'kadi',
      'poster',
      'kuzaliwa',
      'hongera',
      'shukrani',
    ],
    segments: [
      {
        staticAudioKey: 'qa_card_1',
        text: 'Kwenye Studio ya Pongezi na Birthday, chagua aina ya kadi kama heri ya kuzaliwa, pongezi za ufaulu au shukrani, kisha pakia picha safi ya mhusika.',
        pauseAfterMs: 900,
      },
      {
        staticAudioKey: 'qa_card_2',
        text: 'Mfumo unatumia rangi tatu za heshima za sekretarieti yako kukupa kadi ya kisasa ambayo unaweza kuipakua kama picha na kuituma moja kwa moja kwenye magroup.',
        pauseAfterMs: 1150,
      },
    ],
  },
  {
    id: 'notifications_alerts',
    sectionHint: 'Arifa na Kengele ya Ukumbusho',
    keywords: [
      'arifa',
      'notification',
      'notifications',
      'kengele',
      'kumbusha',
      'ukumbusho',
      'kiongozi wa siku',
    ],
    segments: [
      {
        staticAudioKey: 'qa_notif_1',
        text: 'Alama ya kengele ya Arifa juu kulia inakukumbusha mara moja vikao vipya vilivyopangwa, matangazo muhimu, na siku zote ambazo bado hujajaza rekodi zako za kila siku.',
        pauseAfterMs: 950,
      },
      {
        staticAudioKey: 'qa_notif_2',
        text: 'Katibu Mkuu Mtendaji pia anaweza kutuma ujumbe wa ukumbusho wa pamoja kwenda kwenye group la WhatsApp la viongozi ili kila ofisi ikamilishe kumbukumbu zake kabla ya muda wa mwisho.',
        pauseAfterMs: 1150,
      },
    ],
  },
  {
    id: 'admin_controls',
    sectionHint: 'Udhibiti wa Admin (Katibu Mkuu)',
    keywords: [
      'admin',
      'katibu mkuu',
      'mtendaji',
      'idhinisha',
      'akaunti',
      'approve',
      'badilisha muda',
      'hariri muda',
      'nembo kuu',
      'link',
      'github',
    ],
    segments: [
      {
        staticAudioKey: 'qa_admin_1',
        text: 'Sehemu ya Admin na Nembo Kuu inampa Katibu Mkuu Mtendaji uwezo wa kusimamia nembo za chuo na UDOSO, viungo vya magroup ya WhatsApp, na kuidhinisha maombi mapya ya viongozi.',
        pauseAfterMs: 950,
      },
      {
        staticAudioKey: 'qa_admin_2',
        text: 'Pia ndani ya Ripoti za Mwezi kuna kitufe cha kuhariri tarehe na saa ya mwisho ya kujaza rekodi na kutuma ripoti kwa ofisi zote nane kwa usawa, pamoja na kuchuja waliotuma ndani ya muda na waliochelewa.',
        pauseAfterMs: 1200,
      },
    ],
  },
  {
    id: 'general_help',
    sectionHint: 'Msaada wa Jumla wa Mfumo',
    keywords: [],
    segments: [
      {
        staticAudioKey: 'qa_gen_1',
        text: 'Asante kwa swali lako Mheshimiwa. Mfumo huu wa UDOSO C N M S umepangwa katika sehemu kuu saba: Dashibodi na Arifa, Matangazo ya C R, Studio ya Tangazo Rasmi, Vikao na Live Presentation, Ripoti za Mwezi, Kadi za Pongezi, na Profaili yako.',
        pauseAfterMs: 1000,
      },
      {
        staticAudioKey: 'qa_gen_2',
        text: 'Unaweza kubofya sura yoyote kwenye orodha ya mwongozo hapo chini ili usikilize maelezo yake hatua kwa hatua, au uulize swali kuhusu rekodi za kila siku, muda wa mwisho wa ripoti, matangazo ya WhatsApp, vikao au sahihi yako.',
        pauseAfterMs: 1200,
      },
    ],
  },
];

export function matchStaticSwahiliQaTopic(
  rawQuestion: string,
  currentSection?: string,
): StaticQaTopic {
  const q = rawQuestion
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();

  let bestTopic: StaticQaTopic | null = null;
  let bestScore = 0;

  for (const topic of STATIC_QA_TOPICS) {
    if (topic.keywords.length === 0) continue;
    let score = 0;
    for (const kw of topic.keywords) {
      if (q.includes(kw)) {
        score += kw.includes(' ') ? 4 : 2;
      }
    }
    if (currentSection && topic.sectionHint.toLowerCase().includes(currentSection.toLowerCase())) {
      score += 0.5;
    }
    if (score > bestScore) {
      bestScore = score;
      bestTopic = topic;
    }
  }

  return bestTopic || STATIC_QA_TOPICS[STATIC_QA_TOPICS.length - 1];
}

export function getQaStaticVoiceClips(): StaticVoiceClipSpec[] {
  const seen = new Map<string, StaticVoiceClipSpec>();
  for (const topic of STATIC_QA_TOPICS) {
    for (const seg of topic.segments) {
      if (seg.staticAudioKey && !seen.has(seg.staticAudioKey)) {
        seen.set(seg.staticAudioKey, {
          key: seg.staticAudioKey,
          text: seg.text,
          styleHint: seg.styleHint,
        });
      }
    }
  }
  return Array.from(seen.values());
}
