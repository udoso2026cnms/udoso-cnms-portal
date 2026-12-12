import type { NavTab } from '../components/OverviewDashboard';

export interface VoiceGuideChapter {
  id: string;
  orderLabel: string;
  title: string;
  navTab: NavTab;
  shortPurpose: string;
  keyMistakeToAvoid: string;
  spokenText: string;
  adminOnly?: boolean;
}

export function getSwahiliTimeGreeting(date = new Date()): {
  greetingPhrase: string;
  periodLabel: string;
} {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) {
    return { greetingPhrase: 'Habari za asubuhi', periodLabel: 'Asubuhi njema' };
  }
  if (hour >= 12 && hour < 16) {
    return { greetingPhrase: 'Habari za mchana', periodLabel: 'Mchana mwema' };
  }
  if (hour >= 16 && hour < 19) {
    return { greetingPhrase: 'Habari za jioni', periodLabel: 'Jioni njema' };
  }
  return { greetingPhrase: 'Habari za usiku', periodLabel: 'Usiku mwema' };
}

export function buildPersonalizedVoiceGuideChapters(params: {
  fullName: string;
  title: string;
  officeName: string;
  isAdmin: boolean;
  now?: Date;
}): VoiceGuideChapter[] {
  const { fullName, title, officeName, isAdmin, now = new Date() } = params;
  const { greetingPhrase } = getSwahiliTimeGreeting(now);
  const cleanName = fullName.trim() || 'Kiongozi';
  const cleanTitle = title.trim() || 'Kiongozi wa Serikali ya Wanafunzi';
  const cleanOffice = officeName.trim() || 'UDOSO CNMS';

  const formalRespectGreeting = `${greetingPhrase} Mheshimiwa ${cleanName}, ${cleanTitle}, Ndaki ya C N M S.`;

  const introSpeakerContext = isAdmin
    ? `Kwa heshima kubwa, mimi ni Msaidizi wa Sauti wa Ofisi yako ya Katibu Mkuu Mtendaji. Nimeandaliwa kukupa muhtasari wa mfumo mzima na kuhakikisha kila kiongozi anapata maelekezo sahihi bila usumbufu.`
    : `Kwa niaba ya Katibu Mkuu Mtendaji wa Serikali ya Wanafunzi U D O S O, Ndaki ya Sayansi Asilia na Hisabati, napenda kukukaribisha rasmi kwenye akaunti yako ya ${cleanOffice}. Nimewekwa hapa ili kukuelekeza kwa uwazi namna kila sehemu ya mfumo huu inavyotumika, ili ufanye kazi zako kwa ufanisi na usifanye makosa yoyote.`;

  const chapters: VoiceGuideChapter[] = [
    {
      id: 'welcome_purpose',
      orderLabel: '01',
      title: 'Salamu Rasmi & Lengo Kuu la Mfumo',
      navTab: 'overview',
      shortPurpose:
        'Utambulisho wa mfumo wa UDOSO-CNMS na malengo yake ya uwazi, nidhamu ya muda, na uratibu wa pamoja.',
      keyMistakeToAvoid:
        'Usitumie akaunti ya kiongozi mwingine au kufanya maamuzi ya ofisi nje ya muhtasari wa mfumo.',
      spokenText: `${formalRespectGreeting} ${introSpeakerContext} Lengo kuu la mfumo huu wa U D O S O C N M S ni kuunganisha Ofisi ya Gavana na Sekretarieti zote saba katika jukwaa moja la kidijitali. Mfumo huu unatusaidia kuhifadhi kumbukumbu za shughuli za kila siku, kuandaa matangazo rasmi yenye viwango vya chuo, kuzuia taarifa kutumwa mara mbili kwenye magroup ya wanafunzi, kuratibu vikao na mahudhurio, pamoja na kuhakikisha ripoti za kila mwezi zinawasilishwa kwa wakati bila kupoteza taarifa yoyote.`,
    },
    {
      id: 'overview_notifications',
      orderLabel: '02',
      title: 'Dashibodi ya Ofisi, Wasifu & Kengele ya Arifa',
      navTab: 'overview',
      shortPurpose:
        'Kusoma takwimu za ofisi yako, kupokea arifa za haraka, na kuweka picha, sahihi na muhuri wako.',
      keyMistakeToAvoid:
        'Usipuuze alama ya kengele ya arifa juu kulia wala kuacha Profaili yako bila sahihi na picha.',
      spokenText: `Sehemu ya kwanza unayofungua ni Dashibodi ya Ofisi. Hapa utaona salamu yako, muhtasari wa idadi ya matangazo, matukio ya mwezi uliyorekodi, viongozi wenzako wa ofisi, na hali ya ripoti yako ya mwezi. Juu kulia kuna alama ya kengele ya Arifa inayokukumbusha matangazo mapya, vikao vipya, na siku ambazo hujajaza kumbukumbu zako. Pia chini kushoto au juu kulia kwenye Profaili na Picha, hakikisha unapakia picha yako rasmi, namba ya simu, na sahihi yako mara moja tu, kwa sababu mfumo utaitumia kiotomatiki kwenye kila barua au tangazo utakaloandika.`,
    },
    {
      id: 'directives',
      orderLabel: '03',
      title: 'Matangazo & Magroup ya WhatsApp (CRs)',
      navTab: 'directives',
      shortPurpose:
        'Kupakia matangazo ya picha, PDF au maandishi na kuyatuma bila kujirudia kwa CRs wa Mwaka 1, 2 na 3.',
      keyMistakeToAvoid:
        'Usitume tangazo kwenye group la WhatsApp bila kubofya kitufe cha kuthibitisha ndani ya mfumo — utasababisha majirudio.',
      spokenText: `Sasa tuangalie sehemu ya Matangazo na C R s. Hapa ndipo unapotuma taarifa na matangazo kwenda kwenye magroup ya WhatsApp ya wawakilishi wa madarasa, yaani Mwaka wa Kwanza, Mwaka wa Pili, na Mwaka wa Tatu. Unaweza kupakia picha ya tangazo, faili la P D F, au kuandika ujumbe wa maandishi na kuchagua kama tangazo ni kwa viongozi wote au ofisi yako pekee. Kumbuka jambo muhimu sana: mfumo una ulinzi wa kuzuia majirudio. Kabla ya kutuma kwenye group lolote, tumia vitufe vilivyopo hapa hapa kwenye mfumo ili rekodi iweke jina lako na saa uliyotuma. Hivyo viongozi wengine wataona tayari tangazo limetumwa na hawatalirudia tena.`,
    },
    {
      id: 'announcement_studio',
      orderLabel: '04',
      title: 'Studio ya Tangazo Rasmi (Times New Roman 12pt)',
      navTab: 'announcement_studio',
      shortPurpose:
        'Kuandika barua na matangazo rasmi yenye nembo za UDOM na UDOSO, sahihi, muhuri, QR code, na kupakua kurasa.',
      keyMistakeToAvoid:
        'Usipakue tangazo kabla ya kuhakiki kurasa zote kwenye hakikisho (Preview) wala kabla ya kuchagua sahihi na muhuri.',
      spokenText: `Sehemu ya tatu ni Studio ya Tangazo Rasmi. Hii hutumika kuandaa barua na matangazo rasmi yenye muundo wa Chuo Kikuu cha Dodoma, yakitumia maandishi ya Times New Roman. Unachotakiwa kufanya ni kuandika kichwa cha tangazo, tarehe, na ujumbe wako. Mfumo utaweka moja kwa moja nembo za chuo na U D O S O, mstari wa rangi tano wa ofisi yako, QR code ya mawasiliano ya ofisi, sahihi yako, na muhuri wa ofisi. Ukimaliza kuandika, angalia hakikisho upande wa kulia kuhakikisha mpangilio wa ukurasa uko safi, kisha pakua kama picha au P D F tayari kwa kusambaza.`,
    },
    {
      id: 'meetings',
      orderLabel: '05',
      title: 'Vikao, Agenda, Mahudhurio (QR) & Live Presentation',
      navTab: 'meetings',
      shortPurpose:
        'Kuitisha kikao, kupakua fomu za mahudhurio, kupokea udhuru kwa QR, na kuwasilisha slides live.',
      keyMistakeToAvoid:
        'Usisahau kuanzisha Live Presentation na kufungua Sauti ya Kikao kama unataka wajumbe wakusikie kupitia simu zao.',
      spokenText: `Sehemu ya nne ni Vikao na Agenda. Hapa unaweza kuitisha kikao kipya, kuweka mahali, tarehe, muda na agenda za kikao. Mfumo unakutengenezea fomu za mahudhurio za P D F au Word kiotomatiki, pamoja na QR code ya kuthibitisha mahudhurio au kutuma udhuru kwa wajumbe wasioweza kufika. Zaidi ya hapo, ndani ya kikao kuna Live Presentation ambapo unaweza kupakia PowerPoint au kuunda slides zako, kuweka kura au maswali ya moja kwa moja kwa wajumbe, na kuwasha sauti ya kikao mtandaoni ili wajumbe wakusikie na waombe ruhusa ya kuongea kwa zamu.`,
    },
    {
      id: 'reports',
      orderLabel: '06',
      title: 'Kumbukumbu za Kila Siku & Ripoti za Mwezi',
      navTab: 'reports',
      shortPurpose:
        'Kurekodi matukio ya kila siku bila kuacha pengo, na kutuma ripoti kamili ya mwezi kabla ya muda wa mwisho.',
      keyMistakeToAvoid:
        'Usisubiri mwisho wa mwezi ndipo uanze kukumbuka shughuli za nyuma, na usichelewe kutuma ripoti ili kuepuka Onyo la Kuchelewesha Ripoti.',
      spokenText: `Sehemu hii ya Ripoti za Mwezi ndiyo moyo wa uwajibikaji wetu na tafadhali izingatie kwa makini ili usifanye makosa. Ndani yake kuna vichupo viwili vikuu kwa kila ofisi. Kichupo cha kwanza ni Rekodi za Kila Siku. Kila siku hakikisha unajaza shughuli uliyofanya siku hiyo na matokeo yake, au kama siku hiyo hukufanya shughuli yoyote, bofya chaguo la Hakuna Shughuli iliyofanyika ili siku hiyo isihesabike kuwa umeisahau. Katibu Mkuu Mtendaji huweka tarehe na saa ya mwisho ya kujaza rekodi na kutuma ripoti kwa mwezi husika. Ukikamilisha rekodi zako, nenda kwenye kichupo cha pili cha Hakiki na Tuma Ripoti, kagua jedwali zima, kisha bofya Tuma Ripoti kwa Katibu Mkuu. Tafadhali kumbuka: ukichelewa kutuma baada ya tarehe na saa ya mwisho iliyowekwa, ripoti yako itafika kwa Katibu Mkuu lakini mfumo utakupa moja kwa moja Onyo la Kuchelewesha Ripoti.`,
    },
    {
      id: 'congrats_profile',
      orderLabel: '07',
      title: 'Studio ya Pongezi & Mambo Muhimu ya Kuepuka',
      navTab: 'congrats',
      shortPurpose:
        'Kutengeneza kadi za Birthday na Pongezi pamoja na kanuni kuu za kuepuka makosa ya kiutendaji.',
      keyMistakeToAvoid:
        'Epuka kutoa kadi yenye jina lililokosewa au taarifa ambazo hazijakaguliwa na ofisi husika.',
      spokenText: `Sehemu ya Pongezi na Birthday inakuwezesha kutengeneza kadi za heri ya kuzaliwa, pongezi za ufaulu, au shukrani kwa kutumia rangi tatu maalumu za sekretarieti yako. Chagua picha ya mhusika, andika jina na ujumbe mfupi wa heshima, kisha pakua picha safi ya kadi yako. Mwisho kabisa, Mheshimiwa ${cleanName}, ili mambo yote yaende sawa kila wakati, zingatia mambo manne: kwanza, jaza rekodi yako ya shughuli kila siku bila kuchelewa; pili, tumia vitufe vya mfumo kutuma matangazo kwa C R s ili kuzuia majirudio; tatu, pakia picha, sahihi na muhuri wako kwenye Profaili mapema; na nne, ukikwama popote, tumia sanduku la kuniuliza swali hapa chini nami nitakujibu na kukuelekeza kwa sauti mara moja.`,
    },
  ];

  if (isAdmin) {
    chapters.push({
      id: 'admin_control',
      orderLabel: '08',
      title: 'Admin, Nembo Kuu & Udhibiti wa Katibu Mkuu',
      navTab: 'admin',
      shortPurpose:
        'Kusimamia nembo kuu, viungo vya WhatsApp, viongozi, na kuchuja au kuunganisha ripoti zote 8.',
      keyMistakeToAvoid:
        'Hakikisha tarehe na saa ya mwisho ya mwezi zimesetiwa kabla ya tarehe 20 ili viongozi wote wapate arifa kwa usawa.',
      adminOnly: true,
      spokenText: `Kwa nafasi yako ya Msimamizi Mkuu katika kichupo cha Admin na Nembo Kuu, unaweza kubadilisha nembo kuu za Chuo Kikuu na U D O S O, kuweka anuani rasmi ya mfumo, kusimamia viungo vya magroup ya WhatsApp ya viongozi na C R s, pamoja na kuidhinisha au kufunga akaunti za viongozi. Pia kwenye menyu ya pembeni unaweza kubadilisha na kukagua dashibodi ya ofisi yoyote kati ya ofisi zote nane. Kwenye Ripoti za Mwezi kichupo cha tatu, unaweza kuweka tarehe na saa ya mwisho ya kujaza rekodi na kutuma ripoti kwa mwezi mzima, kuchuja ofisi zilizotuma ndani ya muda au zilizochelewa na kupewa onyo, na hatimaye kuunganisha ripoti kuu ya mwezi mmoja.`,
    });
  }

  return chapters;
}
