import type { NavTab } from '../components/OverviewDashboard';
import {
  detectSwahiliOrEnglish,
  getTanzaniaTimeContext,
  type AiLanguageMode,
  type UdosoAiAction,
} from '../data/udosoAiKnowledge';

export interface LocalQaReply {
  answer: string;
  steps: string[];
  suggestedTab?: NavTab;
  suggestedTabLabel?: string;
  action?: UdosoAiAction;
}

interface BilingualRule {
  keywords: string[];
  sw: LocalQaReply;
  en: LocalQaReply;
}

const QA_RULES: BilingualRule[] = [
  {
    keywords: [
      'ripoti', 'rekodi', 'tukio', 'kila siku', 'jaza', 'report', 'reports',
      'daily', 'mwenzangu', 'duplicate', 'colleague', 'date range', 'tarehe',
    ],
    sw: {
      answer:
        'Kurekodi ripoti ya kila siku ni rahisi sana na unaweza kuandika kila siku bila kikomo! Kama mwenzako kwenye ofisi yako ameshaandika tukio tarehe hiyo, mfumo utakuonyesha alichokiandika na kukuuliza kama una tukio tofauti au ni hilohilo.',
      steps: [
        'Bonyeza "Rekodi Leo" juu kulia au "Ripoti za Kila Siku" kushoto.',
        'Chagua tarehe unayotaka kuandika tukio.',
        'Kama mwenzako ameshajaza, chagua "Tukio TOFAUTI" (kama ni jipya) au "Ni hilohilo" (kuzuia marudio).',
        'Tumia AI kuandaa Tukio, Utekelezaji na Hatua, kisha bonyeza "Hifadhi".',
        'Kwenye kichupo cha pili, chagua tarehe yoyote ya kuanza hadi mwisho kupakua PDF au Word.',
      ],
      suggestedTab: 'reports',
      suggestedTabLabel: 'Fungua Ripoti za Kila Siku',
    },
    en: {
      answer:
        'You can record daily reports every single day without lockouts! If your office colleague already logged an event for that date, the portal shows their entry and asks whether yours is the same or a different event to prevent duplicates.',
      steps: [
        'Click "Rekodi Leo" at top-right or "Ripoti za Kila Siku" on the left sidebar.',
        'Select the event date (multiple distinct events are allowed per day).',
        'If a colleague already submitted that date, choose "Different Event" or "Same Event".',
        'Type or speak briefly and let AI format Tukio, Utekelezaji, and Hatua, then save.',
        'On Tab 2, pick any start-to-end date range (even across months) and export PDF or Word.',
      ],
      suggestedTab: 'reports',
      suggestedTabLabel: 'Open Daily Reports',
    },
  },
  {
    keywords: [
      'haraka', 'tztz', 'whatsapp tangazo', 'bila muhuri', 'quick announcement',
      'no stamp', 'imetolewa na',
    ],
    sw: {
      answer:
        'Matangazo ya Haraka ni kwa ajili ya matangazo ya kiofisi ya WhatsApp/ujumbe yasiyohitaji muhuri wala barua, lakini yanafuata kikamilifu muundo wa PDF (TZTZTZTZTZ juu na Imetolewa na: chini kwa mwandishi 1 au 2) na AI inayakagua yote.',
      steps: [
        'Fungua "Matangazo ya Haraka" kwenye menyu ya kushoto.',
        'Chagua ofisi na mwandishi mmoja au wawili walioidhinishwa.',
        'Sema au andika kifupi ili AI iandae tangazo na kukagua muundo.',
        'Nakili au tuma moja kwa moja WhatsApp.',
      ],
      suggestedTab: 'quick_announcements',
      suggestedTabLabel: 'Fungua Matangazo ya Haraka',
    },
    en: {
      answer:
        'Quick Announcements creates official WhatsApp/messaging notices (no stamp required) that strictly follow the PDF format (TZTZTZTZTZ header & Imetolewa na: footer for 1 or 2 authorized authors) with an automated 11-point AI compliance check.',
      steps: [
        'Open "Matangazo ya Haraka" from the left sidebar.',
        'Pick the issuing office and 1 or 2 authorized authors.',
        'Speak or type briefly for AI to draft and verify compliance.',
        'Copy or send directly to WhatsApp.',
      ],
      suggestedTab: 'quick_announcements',
      suggestedTabLabel: 'Open Quick Announcements',
    },
  },
  {
    keywords: [
      'tangazo', 'barua', 'studio', 'pdf', 'word', 'docx', 'muhuri', 'sahihi',
      'letter', 'announcement', 'stamp', 'official',
    ],
    sw: {
      answer:
        'Studio ya Tangazo inakuwezesha kuandaa tangazo au barua rasmi yenye nembo za UDOM na UDOSO, mstari wa rangi 5, sahihi, muhuri na QR Code, kisha kupakua PDF, Word au PNG.',
      steps: [
        'Fungua "Studio ya Tangazo" upande wa kushoto.',
        'Chagua mandhari ya ofisi yako (ziko 5 kwa kila ofisi).',
        'Andika au tumia kichupo cha "Tangazo" hapa kwenye AI nikuandalie rasimu papo hapo.',
        'Hakiki ukurasa wa A4 kisha pakua PNG, PDF au Word (.docx).',
      ],
      suggestedTab: 'announcement_studio',
      suggestedTabLabel: 'Fungua Studio ya Tangazo',
    },
    en: {
      answer:
        'The Official Announcement & Letter Studio lets you create formal UDOM/UDOSO notices and letters with Times New Roman layout, 5-color ribbon, QR code, signature, and official stamp—ready to download as PNG, PDF, or Word (.docx).',
      steps: [
        'Open "Studio ya Tangazo" from the left menu.',
        'Pick one of your office’s 5 themes and fill in or let AI draft the content.',
        'Preview the clean single-page A4 layout.',
        'Download PNG, PDF, or Word (.docx) for sharing.',
      ],
      suggestedTab: 'announcement_studio',
      suggestedTabLabel: 'Open Announcement Studio',
    },
  },
  {
    keywords: ['cr', 'group', 'whatsapp', 'tuma', 'directive', 'mwaka', 'class rep', 'broadcast'],
    sw: {
      answer:
        'Matangazo & CRs ndipo unaposambaza taarifa kwa wawakilishi wa madarasa (CRs) wa Mwaka wa 1, 2 na 3 kwenye WhatsApp bila kurudia tangazo moja.',
      steps: [
        'Fungua "Matangazo & CRs" kwenye menyu ya kushoto.',
        'Pakia picha, PDF au andika ujumbe.',
        'Tuma kwa Mwaka 1, 2 au 3 — mfumo utaandika jina na muda wa aliyetuma.',
      ],
      suggestedTab: 'directives',
      suggestedTabLabel: 'Fungua Matangazo & CRs',
    },
    en: {
      answer:
        'Directives & CRs lets you send notices to Class Representatives (Year 1, Year 2, and Year 3 WhatsApp groups) while logging who sent each item and when, preventing duplicate sends.',
      steps: [
        'Open "Matangazo & CRs" in the left menu.',
        'Upload your poster, PDF, or message text.',
        'Share to Year 1, 2, or 3 and confirm the sent checkmark appears.',
      ],
      suggestedTab: 'directives',
      suggestedTabLabel: 'Open Directives & CRs',
    },
  },
  {
    keywords: ['kikao', 'agenda', 'mahudhurio', 'udhuru', 'meeting', 'presentation', 'slide', 'live', 'attendance', 'apology'],
    sw: {
      answer:
        'Kwenye Vikao & Agenda unaweza kuitisha kikao, kuweka agenda, kutengeneza fomu ya mahudhurio na udhuru yenye QR Code, na kuendesha Live Presentation ya slaidi yenye sauti na kura.',
      steps: [
        'Fungua "Vikao & Agenda" kwenye menyu ya kushoto.',
        'Bonyeza "Unda Kikao Kipya" kisha jaza tarehe, muda na ukumbi.',
        'Shiriki QR Code ya mahudhurio au anza Live Presentation.',
      ],
      suggestedTab: 'meetings',
      suggestedTabLabel: 'Fungua Vikao & Agenda',
    },
    en: {
      answer:
        'Meetings & Agenda lets you schedule official meetings, manage agendas, share QR attendance and apology (udhuru) forms, and run wireless Live Presentation slides with live audio, polls, and Q&A.',
      steps: [
        'Open "Vikao & Agenda" on the left menu.',
        'Create a meeting with title, date, time, and venue.',
        'Share the QR link for attendance/excuses or launch Live Presentation.',
      ],
      suggestedTab: 'meetings',
      suggestedTabLabel: 'Open Meetings',
    },
  },
  {
    keywords: ['poster', 'krismasi', 'christmas', 'mwaka mpya', 'new year', 'birthday', 'pongezi', 'congrats'],
    sw: {
      answer:
        'Poster ya Krismasi & Mwaka Mpya 2026/2027 (yenye picha 3 za viongozi wa Ofisi ya Gavana na QR ya mawasiliano) pamoja na kadi za Birthday na Pongezi ziko kwenye "Poster & Pongezi".',
      steps: [
        'Fungua "Poster & Pongezi" kushoto.',
        'Chagua tab ya Krismasi & Mwaka Mpya au Pongezi & Birthday.',
        'Hariri, pakia picha kisha pakua PNG/PDF au shiriki WhatsApp.',
      ],
      suggestedTab: 'congrats',
      suggestedTabLabel: 'Fungua Poster & Pongezi',
    },
    en: {
      answer:
        'You will find the Christmas & New Year 2026/2027 Holiday Poster (with the 3 Governor Office leaders and QR contact) plus Birthday and Congratulatory cards inside "Poster & Pongezi".',
      steps: [
        'Open "Poster & Pongezi" on the left menu.',
        'Pick the Holiday Poster or Birthday & Congrats tab.',
        'Customize text/photos and export PNG/PDF or share directly to WhatsApp.',
      ],
      suggestedTab: 'congrats',
      suggestedTabLabel: 'Open Poster Studio',
    },
  },
  {
    keywords: ['bango', 'mlango', 'chumba', 'block', 'room', 'plaque', 'hostel', 'door'],
    sw: {
      answer:
        'Bango la Chumba (QR) ni la kutengeneza bango la mlangoni hosteli (Block 10/11 wadada, 12/13/14 wanaume) lenye picha yako na QR ya Kupiga Simu, SMS na WhatsApp.',
      steps: [
        'Fungua "Bango la Chumba (QR)" kushoto.',
        'Jaza Block, namba ya chumba na simu yako.',
        'Pakua bango lako tayari kuchapisha.',
      ],
      suggestedTab: 'door_plaque',
      suggestedTabLabel: 'Fungua Bango la Chumba',
    },
    en: {
      answer:
        'Room Door Plaque (QR) builds a printable hostel door plaque (CNMS Blocks 10/11 female, 12/13/14 male) with your photo, room number, and quick Call/SMS/WhatsApp QR codes.',
      steps: [
        'Open "Bango la Chumba (QR)" on the left.',
        'Enter your block, room number, and phone.',
        'Download the ready-to-print plaque.',
      ],
      suggestedTab: 'door_plaque',
      suggestedTabLabel: 'Open Door Plaque Studio',
    },
  },
  {
    keywords: ['picha', 'profaili', 'profile', 'photo', 'signature', 'avatar', 'simu', 'phone'],
    sw: {
      answer:
        'Kubadili picha yako ya profile, sahihi binafsi au namba ya simu, bonyeza kitufe cha "Profaili" juu kulia au chini kushoto kwenye menyu. Mabadiliko yanaonekana moja kwa moja kwenye barua, vibao na poster zote.',
      steps: [
        'Bonyeza "Profaili" juu kulia.',
        'Pakia picha ya kiofisi au sahihi yako na sasisha namba ya simu.',
        'Bonyeza "Hifadhi".',
      ],
    },
    en: {
      answer:
        'To update your profile photo, personal signature, or phone number, click "Profaili" at the top-right corner (or bottom-left of the sidebar). Changes sync automatically across letters, door plaques, and posters.',
      steps: [
        'Click "Profaili" at top-right.',
        'Upload your photo/signature and confirm your phone number.',
        'Click Save.',
      ],
    },
  },
  {
    keywords: ['maoni', 'feedback', 'malalamiko', 'complaint', 'suggestion', 'inbox'],
    sw: {
      answer:
        'Maoni na malalamiko ya wanafunzi yanakuja moja kwa moja kwenye kikasha cha "Maoni ya Wanafunzi" ambapo ofisi yako inasoma na kuweka hatua iliyochukuliwa.',
      steps: [
        'Fungua "Maoni ya Wanafunzi" kushoto.',
        'Soma ujumbe, andika majibu/hatua kisha weka hadhi "Imeshughulikiwa".',
      ],
      suggestedTab: 'feedback',
      suggestedTabLabel: 'Fungua Maoni ya Wanafunzi',
    },
    en: {
      answer:
        'Student suggestions and complaints arrive inside the "Maoni ya Wanafunzi" inbox so your secretariat can review them, record action taken, and mark them resolved.',
      steps: [
        'Open "Maoni ya Wanafunzi" on the left menu.',
        'Read the submission, log your response/action, and mark it handled.',
      ],
      suggestedTab: 'feedback',
      suggestedTabLabel: 'Open Feedback Inbox',
    },
  },
  {
    keywords: ['tathmini', 'utendaji', 'alama', 'performance', 'score', 'posho', 'evaluation'],
    sw: {
      answer:
        'Tathmini ya Utendaji inaonyesha alama za mwezi, uwiano wa kazi na mchango wa kila kiongozi kwa uwazi katika ofisi yako na ofisi zote 8.',
      steps: [
        'Fungua "Tathmini ya Utendaji" kushoto.',
        'Chagua mwezi unaotaka kuukagua.',
      ],
      suggestedTab: 'performance',
      suggestedTabLabel: 'Fungua Tathmini ya Utendaji',
    },
    en: {
      answer:
        'Performance Evaluation displays monthly scores, participation balance, and each leader’s contribution across your office and all 8 secretariats.',
      steps: [
        'Open "Tathmini ya Utendaji" from the left sidebar.',
        'Select a month to inspect leadership metrics.',
      ],
      suggestedTab: 'performance',
      suggestedTabLabel: 'Open Performance',
    },
  },
  {
    keywords: ['gavana', 'governor', 'naibu', 'katibu', 'viongozi', 'leaders', 'michael', 'paul', 'judemarry', 'who', 'nani', 'orodha', 'wanafunzi', '479', 'students'],
    sw: {
      answer:
        'Ofisi ya Gavana CNMS ina viongozi watatu: Gavana Paul Elias Mashini, Naibu Gavana Judemarry Methodius, na Katibu Mkuu Mtendaji Michael Fabian Jibulika (0774303194). Jumla kuna ofisi 8, viongozi 13, na wanafunzi 479 kwenye orodha ya Admin (Mwaka 1: 260, Mwaka 2: 160, Mwaka 3: 59).',
      steps: [
        'Kwa orodha ya wanafunzi (Admin pekee): fungua "Orodha ya Wanafunzi".',
        'Kwa viongozi wa ofisi yako: angalia chini kwenye Dashibodi Kuu.',
      ],
      suggestedTab: 'overview',
      suggestedTabLabel: 'Angalia Dashibodi',
    },
    en: {
      answer:
        'The Office of the Governor CNMS has three leaders: Governor Paul Elias Mashini, Deputy Governor Judemarry Methodius, and Executive Secretary General Michael Fabian Jibulika (0774303194). Overall there are 8 secretariats, 13 leaders, and 479 students in the Admin lists (Year 1: 260, Year 2: 160, Year 3: 59).',
      steps: [
        'For student lists (Admin only): open "Orodha ya Wanafunzi".',
        'For office leaders: check the roster section on the Main Dashboard.',
      ],
      suggestedTab: 'overview',
      suggestedTabLabel: 'Open Dashboard',
    },
  },
  {
    keywords: ['watumishi', 'halopesa', 'lipa', '23528254', 'mchango', '140k', '05/01', '70k', '60k'],
    sw: {
      answer:
        'Kikao cha Watumishi kiliahirishwa hadi tarehe 05/01/2027 saa 1:00 usiku. Michango inaendelea kupitia HaloPesa Lipa Namba 23528254 (bila QR Code ya malipo kwa kuwa kila mtu anatumia mtandao au benki tofauti), na cash inakabidhiwa kwa Michael Fabian Jibulika (0774303194). Fedha zilizopo: 70k kutoka watumishi + 70k ofisi ya gavana = 140k.',
      steps: [
        'Kwa tangazo rasmi: fungua "Studio ya Tangazo" au kadi ya "Tangazo: Kikao 05/01/2027" kwenye Dashibodi.',
        'Kwa mwongozo wa kikao & fomu SN 1–40: fungua "Mwongozo wa Kikao" (Admin).',
      ],
      suggestedTab: 'watumishi_kit',
      suggestedTabLabel: 'Fungua Mwongozo wa Kikao',
    },
    en: {
      answer:
        'The Watumishi meeting was rescheduled to 05/01/2027 at 7:00 PM. Contributions continue via HaloPesa Lipa Namba 23528254 (no payment QR code because members pay from different networks/banks), or cash directly to Michael Fabian Jibulika (0774303194). Funds recorded so far: 70k collected + 70k Office of the Governor = 140k total.',
      steps: [
        'For the official notice: check Announcement Studio or Dashboard Admin cards.',
        'For the 90-min chairperson kit & attendance sheet SN 1–40: open "Mwongozo wa Kikao".',
      ],
      suggestedTab: 'watumishi_kit',
      suggestedTabLabel: 'Open Meeting Kit',
    },
  },
  {
    keywords: ['github', 'online', 'server', 'seva', 'url', 'fundisha', 'mafunzo', 'admin', 'train', 'nembo', 'settings', 'voiceapi'],
    sw: {
      answer:
        'Mfumo wa GitHub Pages unaunganishwa na seva ya AI ya moja kwa moja kupitia mipangilio ya Admin ("Live AI Server URL"). Pia Katibu Mkuu Mtendaji anaweza kumfundisha AI sheria za matangazo, barua na ripoti kupitia "Mafunzo ya AI".',
      steps: [
        'Kufundisha AI: fungua "Mafunzo ya AI" chini ya Admin.',
        'Kuunganisha seva/nembo/URL ya GitHub: fungua "Admin & Nembo Kuu".',
      ],
      suggestedTab: 'ai_training',
      suggestedTabLabel: 'Fungua Mafunzo ya AI',
    },
    en: {
      answer:
        'Your GitHub Pages portal connects directly to the live AI & voice server via the Live AI Server URL setting in Admin Vault. The Executive Secretary General can also train custom rules for announcements, letters, reports, and Q&A under "Mafunzo ya AI".',
      steps: [
        'To train AI behavior: open "Mafunzo ya AI" (Admin section).',
        'To check logos, GitHub URL, or live server URL: open "Admin & Nembo Kuu".',
      ],
      suggestedTab: 'admin',
      suggestedTabLabel: 'Open Admin Vault',
    },
  },
  {
    keywords: ['mambo', 'habari', 'shikamoo', 'hello', 'hi', 'hey', 'niaje', 'salamu', 'good morning', 'good afternoon', 'good evening'],
    sw: {
      answer:
        'Poa kabisa rafiki yangu! Nipo hapa kukusaidia haraka sana kwa Kiswahili au Kiingereza. Unataka tuandike ripoti, tangazo, au kuna jambo lolote kwenye mfumo ungependa nikuelekeze?',
      steps: [],
    },
    en: {
      answer:
        'Hey friend, I am doing great and ready to help right away in English or Kiswahili! Want to talk live, draft a report or notice, or walk through any part of the portal?',
      steps: [],
    },
  },
];

export function answerSystemQuestionLocally(
  question: string,
  language: AiLanguageMode = 'auto',
  leaderName?: string,
  officeName?: string,
): LocalQaReply {
  const q = question.toLowerCase().trim();
  const resolvedLang: 'sw' | 'en' =
    language === 'sw' || language === 'en' ? language : detectSwahiliOrEnglish(question);
  const tz = getTanzaniaTimeContext();
  const firstName = (leaderName || '').trim().split(/\s+/).filter(Boolean)[0] || 'rafiki';

  // Detect live time questions directly
  if (
    q.includes('saa ngapi') ||
    q.includes('muda gani') ||
    q.includes('what time') ||
    q.includes('tarehe gani') ||
    q.includes("today's date")
  ) {
    return {
      answer:
        resolvedLang === 'en'
          ? `${tz.greetingEn} ${firstName}! In Tanzania right now it is ${tz.time24} EAT (${tz.weekdayEn}, ${tz.dateFormatted}).`
          : `${tz.greetingSw} ${firstName}! Kwa muda wa Tanzania sasa hivi ni ${tz.spokenTimeSw} (${tz.time24}), siku ya ${tz.weekdaySw}, tarehe ${tz.dateFormatted}.`,
      steps: [],
    };
  }

  // Detect greeting directly with accurate Tanzania time
  if (
    ['mambo', 'habari', 'shikamoo', 'hello', 'hi', 'hey', 'niaje', 'salamu', 'good morning', 'good afternoon', 'good evening'].some(
      (g) => q === g || q.startsWith(`${g} `),
    ) &&
    q.split(/\s+/).length <= 5
  ) {
    return {
      answer:
        resolvedLang === 'en'
          ? `${tz.greetingEn} ${firstName}! It is ${tz.time24} in Tanzania. What can I build or open for you right now — a poster, announcement, letter, or daily report?`
          : `${tz.greetingSw} ${firstName}! Sasa ni ${tz.spokenTimeSw} kwa muda wa Tanzania. Ungependa nikuandalie au nikufungulie nini sasa hivi — bango, tangazo, barua, au ripoti?`,
      steps: [],
    };
  }

  // Detect real creation intents so even offline fallback actually opens & prefills the right studio!
  const wantsCreate =
    /andaa|tengeneza|niandalie|nitengenezee|andika|fanya|create|make|prepare|draft|write|build/.test(
      q,
    );

  if (wantsCreate && /bango|poster|kadi|krismasi|christmas|mwaka mpya|new year|birthday|pongezi/.test(q)) {
    const isHoliday = /krismasi|christmas|mwaka mpya|new year|sikukuu|holiday/.test(q);
    const occasionType: 'birthday' | 'congratulations' | 'appreciation' = /birthday|kuzaliwa/.test(q)
      ? 'birthday'
      : /shukrani|appreciation/.test(q)
        ? 'appreciation'
        : 'congratulations';
    const action: UdosoAiAction = isHoliday
      ? {
          type: 'create_poster',
          tab: 'congrats',
          posterMode: 'holiday',
          label: 'Fungua Poster ya Sikukuu',
        }
      : {
          type: 'create_poster',
          tab: 'congrats',
          posterMode: 'congrats',
          occasionType,
          headline:
            occasionType === 'birthday'
              ? 'HERI YA KUZALIWA!'
              : occasionType === 'appreciation'
                ? 'SHUKRANI & HESHIMA!'
                : 'PONGEZI ZA DHATI!',
          message: question.trim(),
          label: 'Fungua Studio ya Poster',
        };
    return {
      answer:
        resolvedLang === 'en'
          ? `Done ${firstName}! I opened Poster & Pongezi and loaded your draft directly on screen. Review the wording, add a photo if you want, then save or download.`
          : `Tayari ${firstName}! Nimefungua Poster & Pongezi na kukuwekea bango lako moja kwa moja kwenye skrini. Hakiki maneno, weka picha ukipenda, kisha hifadhi au pakua.`,
      steps: [],
      suggestedTab: 'congrats',
      suggestedTabLabel: resolvedLang === 'en' ? 'Open Poster Studio' : 'Fungua Poster & Pongezi',
      action,
    };
  }

  if (
    wantsCreate &&
    /tangazo la haraka|haraka|bila muhuri|whatsapp|quick notice|quick announcement|tztz/.test(q)
  ) {
    const draft = buildLocalAnnouncementDraft({
      instruction: question,
      docType: 'tangazo',
      officeName: officeName || 'OFISI YA GAVANA',
    });
    return {
      answer:
        resolvedLang === 'en'
          ? `Done ${firstName}! I opened Quick Announcements and drafted your strict PDF-formatted notice ready to copy for WhatsApp.`
          : `Tayari Mheshimiwa ${firstName}! Nimefungua Matangazo ya Haraka na kukuwekea tangazo kwa muundo rasmi wa PDF (bila muhuri) tayari kukagua na kutuma WhatsApp.`,
      steps: [],
      suggestedTab: 'quick_announcements',
      suggestedTabLabel:
        resolvedLang === 'en' ? 'Open Quick Announcements' : 'Fungua Matangazo ya Haraka',
      action: {
        type: 'create_quick_announcement',
        tab: 'quick_announcements',
        title: draft.title,
        paragraphs: draft.paragraphs,
        instructionsAndDeadlines: '',
      },
    };
  }

  if (wantsCreate && /tangazo|barua|letter|announcement|notice/.test(q)) {
    const docType: 'tangazo' | 'barua' = /barua|letter/.test(q) ? 'barua' : 'tangazo';
    const draft = buildLocalAnnouncementDraft({
      instruction: question,
      docType,
      officeName: officeName || 'UDOSO-CNMS',
    });
    return {
      answer:
        resolvedLang === 'en'
          ? `Done ${firstName}! I created your ${docType === 'barua' ? 'official letter' : 'official announcement'} draft and opened it directly in the Studio.`
          : `Tayari ${firstName}! Nimeandaa rasimu ya ${docType === 'barua' ? 'barua rasmi' : 'tangazo rasmi'} na kukufungulia moja kwa moja kwenye Studio.`,
      steps: [],
      suggestedTab: 'announcement_studio',
      suggestedTabLabel: resolvedLang === 'en' ? 'Open Studio' : 'Fungua Studio ya Tangazo',
      action: {
        type: 'create_announcement',
        tab: 'announcement_studio',
        docType,
        title: draft.title,
        paragraphs: draft.paragraphs,
      },
    };
  }

  if (wantsCreate && /ripoti|report|tukio|log/.test(q)) {
    const draft = buildLocalReportDraft(question, officeName || 'UDOSO-CNMS');
    return {
      answer:
        resolvedLang === 'en'
          ? `Done ${firstName}! I prepared your daily report fields and opened the form right in front of you.`
          : `Tayari ${firstName}! Nimekuandalia rasimu ya ripoti na kuifungua moja kwa moja kwenye fomu ya ripoti.`,
      steps: [],
      suggestedTab: 'reports',
      suggestedTabLabel: resolvedLang === 'en' ? 'Open Daily Reports' : 'Fungua Ripoti',
      action: {
        type: 'create_report',
        tab: 'reports',
        tukio: draft.tukio,
        utekelezaji: draft.utekelezaji,
        hatua: draft.hatua,
        rawDescription: question,
      },
    };
  }

  if (/fungua profaili|profaili yangu|open profile|change photo|badili picha/.test(q)) {
    return {
      answer:
        resolvedLang === 'en'
          ? `Opening your Profile right now, ${firstName}, so you can update your photo, signature, or phone number.`
          : `Nakufungulia Profaili yako sasa hivi, ${firstName}, ili uweze kusasisha picha, sahihi, au namba ya simu.`,
      steps: [],
      action: { type: 'open_profile' },
    };
  }

  let best: { score: number; rule: BilingualRule } | null = null;
  for (const rule of QA_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (q.includes(kw)) score += kw.length >= 6 ? 2 : 1;
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { score, rule };
    }
  }
  if (best) {
    const chosen = best.rule[resolvedLang];
    return {
      ...chosen,
      action: chosen.suggestedTab
        ? { type: 'navigate', tab: chosen.suggestedTab, label: chosen.suggestedTabLabel }
        : undefined,
    };
  }

  if (resolvedLang === 'en') {
    return {
      answer:
        'I am right here with you in English and Kiswahili! The UDOSO-CNMS portal has three clear sections on the left: Core Tasks (Dashboard, Daily Reports, Announcement Studio, Directives & CRs, Meetings), Office & Comms (Posters, Performance, Student Feedback, Room Door Plaque QR), and Admin Tools (AI Training, Meeting Kit, Student Lists, Research, Admin Vault). Tell me exactly what you need and I will guide you step by step.',
      steps: [
        'Log today’s activity → click "Rekodi Leo".',
        'Draft a notice or letter → open "Studio ya Tangazo".',
        'Update photo or signature → click "Profaili".',
      ],
      suggestedTab: 'overview',
      suggestedTabLabel: 'Go to Dashboard',
    };
  }

  return {
    answer:
      'Nipo hapa kukusaidia kwa Kiswahili na Kiingereza! Mfumo wa UDOSO-CNMS una sehemu tatu zilizo wazi kushoto: Kazi Kuu (Dashibodi, Ripoti za Kila Siku, Studio ya Tangazo, Matangazo & CRs, Vikao & Agenda), Ofisi & Mawasiliano (Poster & Pongezi, Tathmini, Maoni ya Wanafunzi, Bango la Chumba QR), na Admin. Niambie unahitaji nini hasa nikuongoze moja kwa moja.',
    steps: [
      'Kurekodi kazi ya leo → bonyeza "Rekodi Leo".',
      'Kuandaa tangazo au barua → chagua "Studio ya Tangazo".',
      'Kubadili picha au sahihi → bonyeza "Profaili".',
    ],
    suggestedTab: 'overview',
    suggestedTabLabel: 'Rudi Dashibodi',
  };
}

export function buildLocalReportDraft(description: string, officeName: string) {
  const clean = description.replace(/\s+/g, ' ').trim();
  const lower = clean.toLowerCase();
  const firstSentence = clean.split(/[.!?]/)[0]?.trim() || clean;
  const titleWords = firstSentence.split(/\s+/).slice(0, 12).join(' ');
  const tukio =
    titleWords.length >= 6
      ? titleWords.charAt(0).toUpperCase() + titleWords.slice(1)
      : `Shughuli ya ${officeName}`;

  let hatuaStatus = 'KWA TAARIFA';
  let hatua = 'Kwa Taarifa.';
  if (lower.includes('kamilika') || lower.includes('tumemaliza') || lower.includes('done') || lower.includes('completed')) {
    hatuaStatus = 'IMEKAMILIKA';
    hatua = 'Imekamilika.';
  } else if (lower.includes('ahirish') || lower.includes('postpone')) {
    hatuaStatus = 'IMEAHIRISHWA';
    hatua = 'Imeahirishwa.';
  } else if (lower.includes('subiri') || lower.includes('maamuzi') || lower.includes('pending decision')) {
    hatuaStatus = 'INASUBIRI MAAMUZI';
    hatua = 'Inasubiri Maamuzi.';
  } else if (lower.includes('endelea') || lower.includes('tunafuatilia') || lower.includes('ongoing') || lower.includes('follow up')) {
    hatuaStatus = 'UTEKELEZAJI UNAENDELEA';
    hatua = 'Utekelezaji Unaendelea.';
  } else if (lower.includes('tekelez') || lower.includes('action')) {
    hatuaStatus = 'KWA UTEKELEZAJI';
    hatua = 'Kwa Utekelezaji.';
  }

  return {
    tukio: tukio.slice(0, 180),
    utekelezaji: clean.charAt(0).toUpperCase() + clean.slice(1) + (clean.endsWith('.') ? '' : '.'),
    hatuaStatus,
    hatua,
  };
}

export function buildLocalAnnouncementDraft(params: {
  instruction: string;
  docType: 'tangazo' | 'barua';
  officeName: string;
}) {
  const clean = params.instruction.replace(/\s+/g, ' ').trim();
  const sentences = clean
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const subjectRaw = (sentences[0] || 'Taarifa Rasmi').slice(0, 120);
  const title =
    params.docType === 'barua'
      ? `YAH: ${subjectRaw.toUpperCase()}`
      : subjectRaw.toUpperCase();

  const body =
    sentences.length > 1
      ? sentences.slice(1).map((s) => `${s.charAt(0).toUpperCase() + s.slice(1)}.`)
      : [
          `${clean.charAt(0).toUpperCase() + clean.slice(1)}${clean.endsWith('.') ? '' : '.'}`,
        ];

  const greeting =
    params.docType === 'barua'
      ? 'Ndugu Mheshimiwa,'
      : `Ndugu Wanafunzi / Wahusika wa ${params.officeName},`;

  return {
    title,
    paragraphs: [
      greeting,
      `${params.officeName} inapenda kuwataarifu yafuatayo:`,
      ...body,
      'Tunawaomba ushirikiano wenu wa karibu na kuzingatia maelekezo haya kwa wakati.',
    ],
  };
}
