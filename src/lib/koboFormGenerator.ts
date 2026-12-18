import * as XLSX from 'xlsx';
import {
  CNMS_PROGRAM_OPTIONS,
  IN_CAMPUS_BLOCK_OPTIONS,
  IN_SERVICE_WHATSAPP_URL,
} from '../data/cnmsSurveyCatalog';
import type { SurveyResponseDoc } from '../types/udoso';

export type KoboFormVariant = 'unified' | 'mwaka_1' | 'mwaka_2' | 'mwaka_3';

interface XlsFormSurveyRow {
  type: string;
  name: string;
  label: string;
  hint?: string;
  required?: string;
  required_message?: string;
  relevant?: string;
  choice_filter?: string;
  constraint?: string;
  constraint_message?: string;
  appearance?: string;
  calculation?: string;
  default?: string;
}

interface XlsFormChoiceRow {
  list_name: string;
  name: string;
  label: string;
  mwaka_tag?: string;
  jinsia_tag?: string;
}

function getVariantMeta(variant: KoboFormVariant): {
  formTitle: string;
  formId: string;
  yearSubtitle: string;
  fileName: string;
} {
  switch (variant) {
    case 'mwaka_1':
      return {
        formTitle: 'UDOSO CNMS - Utafiti Rasmi wa Wanafunzi wa Mwaka wa Kwanza',
        formId: 'udoso_cnms_utafiti_mwaka_1',
        yearSubtitle: 'WANAFUNZI WA MWAKA WA KWANZA (YEAR 1)',
        fileName: 'UDOSO_CNMS_Kobo_Fomu_Mwaka_wa_1.xlsx',
      };
    case 'mwaka_2':
      return {
        formTitle: 'UDOSO CNMS - Utafiti Rasmi wa Wanafunzi wa Mwaka wa Pili',
        formId: 'udoso_cnms_utafiti_mwaka_2',
        yearSubtitle: 'WANAFUNZI WA MWAKA WA PILI (YEAR 2)',
        fileName: 'UDOSO_CNMS_Kobo_Fomu_Mwaka_wa_2.xlsx',
      };
    case 'mwaka_3':
      return {
        formTitle: 'UDOSO CNMS - Utafiti Rasmi wa Wanafunzi wa Mwaka wa Tatu',
        formId: 'udoso_cnms_utafiti_mwaka_3',
        yearSubtitle: 'WANAFUNZI WA MWAKA WA TATU (YEAR 3)',
        fileName: 'UDOSO_CNMS_Kobo_Fomu_Mwaka_wa_3.xlsx',
      };
    default:
      return {
        formTitle: 'UDOSO CNMS - Sensa na Utafiti Rasmi wa Wanafunzi Wote',
        formId: 'udoso_cnms_utafiti_wote',
        yearSubtitle: 'WANAFUNZI WOTE WA CNMS (MWAKA WA 1, 2 NA 3)',
        fileName: 'UDOSO_CNMS_Kobo_Fomu_Rasmi_Wote.xlsx',
      };
  }
}

export function downloadKoboXlsForm(params: {
  variant: KoboFormVariant;
  academicYear: string;
  introduction?: string;
}): string {
  const meta = getVariantMeta(params.variant);
  const yearLabel = params.academicYear || '2026/2027';
  const introText =
    (params.introduction || '').trim() ||
    'Ofisi ya Katibu Mkuu Mtendaji (UDOSO-CNMS) inakusanya taarifa rasmi za wanafunzi wote wa Ndaki ya Sayansi Asilia na Hisabati (CNMS) kwa lengo la kuboresha huduma za usajili, makazi, mikopo, ustawi na vipaji. Kila mwanafunzi anawajibika kujaza fomu hii kwa usahihi.';

  const surveyRows: XlsFormSurveyRow[] = [
    {
      type: 'start',
      name: 'start',
      label: '',
    },
    {
      type: 'end',
      name: 'end',
      label: '',
    },
    {
      type: 'note',
      name: 'udoso_header_note',
      label:
        `**CHUO KIKUU CHA DODOMA**\n` +
        `**SERIKALI YA WANAFUNZI (UDOSO) — NDAKI YA SAYANSI ASILIA NA HISABATI (CNMS)**\n` +
        `OFISI YA GAVANA & KATIBU MKUU MTENDAJI (${yearLabel})\n\n` +
        `**FOMU RASMI YA KUKUSANYA TAARIFA ZA WANAFUNZI — ${meta.yearSubtitle}**\n\n` +
        `${introText}`,
    },
    {
      type: 'begin_group',
      name: 'grp_taarifa_binafsi',
      label: 'SEHEMU A: TAARIFA BINAFSI NA USAJILI WA CHUO',
      appearance: 'field-list',
    },
    {
      type: 'text',
      name: 'majina_matatu',
      label: '1. Majina yako matatu kamili',
      hint: 'Andika Jina la Kwanza, Jina la Kati, na Jina la Mwisho (mfano: Asha Juma Mwakyusa).',
      required: 'yes',
      required_message: 'Tafadhali jaza majina yako matatu kamili.',
      constraint: "string-length(.) >= 5",
      constraint_message: 'Tafadhali andika majina matatu kamili.',
    },
    {
      type: 'select_one jinsia_list',
      name: 'jinsia',
      label: '2. Jinsia ya mwanafunzi (Gender)',
      required: 'yes',
      required_message: 'Chagua jinsia yako.',
    },
    {
      type: 'text',
      name: 'reg_no',
      label: '3. Namba yako ya Usajili (Registration No.)',
      hint: 'Mfano: T25-03-01234 au T/UDOM/2025/01234',
      required: 'yes',
      required_message: 'Tafadhali jaza Registration Number yako.',
      constraint: "string-length(.) >= 5",
      constraint_message: 'Registration Number haijakamilika.',
    },
    {
      type: 'end_group',
      name: 'grp_taarifa_binafsi',
      label: '',
    },
    {
      type: 'begin_group',
      name: 'grp_masomo',
      label: 'SEHEMU B: MWAKA WA MASOMO NA PROGRAMU',
    },
  ];

  if (params.variant === 'unified') {
    surveyRows.push({
      type: 'select_one mwaka_list',
      name: 'mwaka_wa_masomo',
      label: '4. Unasoma mwaka wa ngapi wa masomo?',
      required: 'yes',
      required_message: 'Chagua mwaka wako wa masomo.',
    });
  } else {
    surveyRows.push({
      type: 'calculate',
      name: 'mwaka_wa_masomo',
      label: '',
      calculation: `'${params.variant}'`,
    });
  }

  surveyRows.push(
    {
      type: 'select_one programu_list',
      name: 'programu',
      label: '5. Programu unayosoma ni ipi?',
      hint: 'Orodha ya programu inaonekana kulingana na mwaka wako wa masomo.',
      required: 'yes',
      required_message: 'Chagua programu unayosoma.',
      choice_filter: 'selected(mwaka_tag, ${mwaka_wa_masomo})',
      appearance: 'minimal',
    },
    {
      type: 'end_group',
      name: 'grp_masomo',
      label: '',
    },
    {
      type: 'begin_group',
      name: 'grp_makazi_na_usajili',
      label: 'SEHEMU C: MAKAZI NA HALI YA USAJILI WA MUHULA',
    },
    {
      type: 'select_one makazi_list',
      name: 'makazi_aina',
      label: '6. Je, unaishi ndani ya chuo (In-Campus) au nje ya chuo (Out of Campus)?',
      required: 'yes',
      required_message: 'Chagua mahali unapoishi.',
    },
    {
      type: 'select_one block_list',
      name: 'block_incampus',
      label: '7. Kama unaishi In-Campus, unaishi Block gani?',
      hint: 'Kwa wanawake ni Block 10 au Block 11; kwa wanaume ni Block 12, Block 13 au Block 14.',
      required: 'yes',
      required_message: 'Chagua Block unaloishi.',
      relevant: "${makazi_aina} = 'in_campus'",
      choice_filter: 'selected(jinsia_tag, ${jinsia})',
    },
    {
      type: 'text',
      name: 'eneo_nje_chuo',
      label: '7. Kama unaishi Out of Campus, taja sehemu husika hapa Dodoma unakoishi',
      hint: 'Mfano: Chimwaga, Swaswa, Kikuyu, Area D, Iyumbu, Ng’hong’ona, n.k.',
      required: 'yes',
      required_message: 'Tafadhali taja mtaa/sehemu unayoishi hapa Dodoma.',
      relevant: "${makazi_aina} = 'out_of_campus'",
    },
    {
      type: 'select_one ndiyo_hapana_usajili',
      name: 'amekamilisha_usajili',
      label: '8. Je, umekamilisha usajili (Registration) kwa muhula wa kwanza wa masomo?',
      required: 'yes',
      required_message: 'Jibu kama umekamilisha usajili au bado.',
    },
    {
      type: 'text',
      name: 'sababu_kutokamilisha_usajili',
      label: '9. Eleza sababu iliyokusababisha usikamilishe usajili kwa muhula wa kwanza wa masomo',
      hint: 'Eleza changamoto halisi (mfano: ada, mkopo/HESLB, mfumo wa SR, n.k.) ili ofisi ikusaidie.',
      required: 'yes',
      required_message: 'Tafadhali eleza sababu ya kutokamilisha usajili.',
      relevant: "${amekamilisha_usajili} = 'hapana'",
      appearance: 'multiline',
    },
    {
      type: 'end_group',
      name: 'grp_makazi_na_usajili',
      label: '',
    },
    {
      type: 'begin_group',
      name: 'grp_ajira_ustawi',
      label: 'SEHEMU D: HALI YA AJIRA, USTAWI NA MIKOPO',
    },
    {
      type: 'select_one ajira_list',
      name: 'hali_ya_ajira',
      label: '10. Je, kwa sasa umeajiriwa ama hujaajiriwa?',
      required: 'yes',
      required_message: 'Chagua hali yako ya ajira.',
    },
    {
      type: 'select_one sekta_list',
      name: 'sekta_ya_ajira',
      label: '11. Kama umeajiriwa, umeajiriwa katika sekta ipi?',
      required: 'yes',
      required_message: 'Chagua sekta uliyoajiriwa.',
      relevant: "${hali_ya_ajira} = 'ameajiriwa'",
    },
    {
      type: 'select_one ndiyo_hapana',
      name: 'ana_ulemavu',
      label: '12. Je, una ulemavu wowote (mahitaji maalumu)?',
      required: 'yes',
      required_message: 'Tafadhali jibu swali hili.',
    },
    {
      type: 'text',
      name: 'maelezo_ulemavu',
      label: '12b. Aina ya ulemavu / msaada maalumu unaohitajika (Hiari)',
      hint: 'Taarifa hii inasaidia Sekretarieti ya Afya na Watu Wenye Mahitaji Maalumu kukupatia huduma stahiki.',
      required: 'no',
      relevant: "${ana_ulemavu} = 'ndiyo'",
    },
    {
      type: 'select_one ndiyo_hapana',
      name: 'ana_changamoto',
      label: '13. Je, una changamoto yoyote inayokutatiza ambayo inahitaji msaada wa mapema kutoka UDOSO-CNMS?',
      required: 'yes',
      required_message: 'Chagua Ndiyo au Hapana.',
    },
    {
      type: 'text',
      name: 'maelezo_changamoto',
      label: '13b. Itaje changamoto hiyo inayohitaji msaada wa mapema',
      required: 'yes',
      required_message: 'Tafadhali taja changamoto yako kwa ufupi.',
      relevant: "${ana_changamoto} = 'ndiyo'",
      appearance: 'multiline',
    },
    {
      type: 'select_one heslb_list',
      name: 'mnufaika_heslb',
      label: '14. Je, wewe ni mnufaika wa Bodi ya Mikopo ya Elimu ya Juu (HESLB) ama siyo?',
      required: 'yes',
      required_message: 'Chagua hali yako kuhusu Bodi ya Mikopo (HESLB).',
    },
    {
      type: 'end_group',
      name: 'grp_ajira_ustawi',
      label: '',
    },
    {
      type: 'begin_group',
      name: 'grp_vipaji_mawasiliano',
      label: 'SEHEMU E: VIPAJI, MAWAZO YA MAENDELEO NA MAWASILIANO',
    },
    {
      type: 'select_one ndiyo_hapana',
      name: 'ana_kipaji_au_idea',
      label: '15. Je, una kipaji chochote ama wazo (idea) lolote linaloweza kuwa na manufaa kwa wanafunzi wa UDOM na Chuo kwa ujumla?',
      required: 'yes',
      required_message: 'Chagua Ndiyo au Hapana.',
    },
    {
      type: 'text',
      name: 'maelezo_kipaji_idea',
      label: '15b. Tuambie ni kipaji au wazo gani kwa ufupi',
      required: 'yes',
      required_message: 'Tafadhali eleza kipaji au wazo lako kwa ufupi.',
      relevant: "${ana_kipaji_au_idea} = 'ndiyo'",
      appearance: 'multiline',
    },
    {
      type: 'text',
      name: 'namba_whatsapp',
      label: '16. Namba yako ya simu inayopatikana WhatsApp',
      hint: 'Andika namba sahihi inayopatikana WhatsApp (mfano: 0712345678 au +255712345678).',
      required: 'yes',
      required_message: 'Tafadhali jaza namba yako ya WhatsApp.',
      constraint: "regex(., '^(\\+?255|0)[67][0-9]{8}$')",
      constraint_message: 'Tafadhali andika namba halali ya Tanzania inayopatikana WhatsApp (mfano: 0712345678).',
    },
    {
      type: 'note',
      name: 'inservice_whatsapp_note',
      label:
        `**HATUA YA LAZIMA KWA WANAFUNZI WATUMISHI (IN-SERVICE):**\n` +
        `Kwa kuwa umechagua kuwa umeajiriwa, unapaswa kujiunga moja kwa moja na Group la WhatsApp la **Umoja wa Wanafunzi Watumishi (In-Service) UDOM-CNMS** kupitia link hii:\n\n` +
        `[BOFYA HAPA KUJIUNGA NA GROUP LA WHATSAPP LA IN-SERVICE UDOM-CNMS](${IN_SERVICE_WHATSAPP_URL})`,
      relevant: "${hali_ya_ajira} = 'ameajiriwa'",
    },
    {
      type: 'select_one uthibitisho_inservice',
      name: 'umebonyeza_link_inservice',
      label: '17. Uthibitisho wa Kujiunga na Group la In-Service UDOM-CNMS',
      hint: 'Bofya link hapo juu kwanza ujiunge na group, kisha thibitisha hapa ndipo utaweza kuwasilisha (Submit) fomu hii.',
      required: 'yes',
      required_message: 'Lazima ubofye link ya WhatsApp hapo juu na uthibitishe kabla ya kuwasilisha fomu.',
      relevant: "${hali_ya_ajira} = 'ameajiriwa'",
      constraint: ". = 'ndiyo_nimejiunga'",
      constraint_message: 'Tafadhali bofya link ya Group la In-Service hapo juu kisha chagua Ndiyo kabla ya kuwasilisha.',
    },
    {
      type: 'end_group',
      name: 'grp_vipaji_mawasiliano',
      label: '',
    },
  );

  const choiceRows: XlsFormChoiceRow[] = [
    { list_name: 'jinsia_list', name: 'mwanamke', label: 'Mwanamke (Female)' },
    { list_name: 'jinsia_list', name: 'mwanaume', label: 'Mwanaume (Male)' },

    { list_name: 'mwaka_list', name: 'mwaka_1', label: 'Mwaka wa 1' },
    { list_name: 'mwaka_list', name: 'mwaka_2', label: 'Mwaka wa 2' },
    { list_name: 'mwaka_list', name: 'mwaka_3', label: 'Mwaka wa 3' },

    ...CNMS_PROGRAM_OPTIONS.map((p) => ({
      list_name: 'programu_list',
      name: p.code,
      label: p.label,
      mwaka_tag: p.years.join(' '),
    })),

    { list_name: 'makazi_list', name: 'in_campus', label: 'In-Campus (Ndani ya Chuo)' },
    { list_name: 'makazi_list', name: 'out_of_campus', label: 'Out of Campus (Nje ya Chuo)' },

    ...IN_CAMPUS_BLOCK_OPTIONS.map((b) => ({
      list_name: 'block_list',
      name: b.code,
      label: b.label,
      jinsia_tag: b.gender,
    })),

    {
      list_name: 'ndiyo_hapana_usajili',
      name: 'ndiyo',
      label: 'Ndiyo, nimekamilisha usajili',
    },
    {
      list_name: 'ndiyo_hapana_usajili',
      name: 'hapana',
      label: 'Hapana, bado sijakamilisha usajili',
    },

    {
      list_name: 'ajira_list',
      name: 'ameajiriwa',
      label: 'Nimeajiriwa (Mwanafunzi Mtumishi / In-Service)',
    },
    {
      list_name: 'ajira_list',
      name: 'hajaajiriwa',
      label: 'Sijaajiriwa (Pre-Service / Mwanafunzi wa Kawaida)',
    },

    {
      list_name: 'sekta_list',
      name: 'serikalini',
      label: 'Serikalini / Sekta ya Umma',
    },
    {
      list_name: 'sekta_list',
      name: 'private',
      label: 'Sekta Binafsi (Private Sector)',
    },

    { list_name: 'ndiyo_hapana', name: 'ndiyo', label: 'Ndiyo' },
    { list_name: 'ndiyo_hapana', name: 'hapana', label: 'Hapana' },

    {
      list_name: 'heslb_list',
      name: 'ndiyo',
      label: 'Ndiyo, ni mnufaika wa Bodi ya Mikopo (HESLB)',
    },
    {
      list_name: 'heslb_list',
      name: 'hapana',
      label: 'Hapana, siyo mnufaika wa Bodi ya Mikopo',
    },

    {
      list_name: 'uthibitisho_inservice',
      name: 'ndiyo_nimejiunga',
      label: 'Ndiyo, nimebofya link na kujiunga na Group la WhatsApp la In-Service UDOM-CNMS',
    },
  ];

  const settingsRows = [
    {
      form_title: meta.formTitle,
      form_id: meta.formId,
      version: `udoso_${yearLabel.replace(/[^0-9]/g, '') || '2026'}_v1`,
      default_language: 'Kiswahili (sw)',
      style: 'theme-grid',
      allow_choice_duplicates: 'yes',
    },
  ];

  const wb = XLSX.utils.book_new();
  const surveySheet = XLSX.utils.json_to_sheet(surveyRows);
  const choicesSheet = XLSX.utils.json_to_sheet(choiceRows);
  const settingsSheet = XLSX.utils.json_to_sheet(settingsRows);

  surveySheet['!cols'] = [
    { wch: 28 },
    { wch: 28 },
    { wch: 56 },
    { wch: 46 },
    { wch: 10 },
    { wch: 36 },
    { wch: 36 },
    { wch: 36 },
    { wch: 36 },
    { wch: 40 },
    { wch: 16 },
    { wch: 20 },
  ];
  choicesSheet['!cols'] = [
    { wch: 24 },
    { wch: 34 },
    { wch: 54 },
    { wch: 28 },
    { wch: 14 },
  ];
  settingsSheet['!cols'] = [
    { wch: 54 },
    { wch: 32 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 24 },
  ];

  XLSX.utils.book_append_sheet(wb, surveySheet, 'survey');
  XLSX.utils.book_append_sheet(wb, choicesSheet, 'choices');
  XLSX.utils.book_append_sheet(wb, settingsSheet, 'settings');

  XLSX.writeFile(wb, meta.fileName);
  return meta.fileName;
}

export function exportSurveyResponsesToExcel(
  responses: SurveyResponseDoc[],
  surveyTitle: string,
): string {
  const wb = XLSX.utils.book_new();

  const rows = responses.map((r, idx) => ({
    'S/N': idx + 1,
    'Majina Matatu': r.fullName,
    Jinsia: r.gender === 'mwanamke' ? 'Mwanamke' : 'Mwanaume',
    'Reg. No.': r.regNo,
    'Mwaka wa Masomo':
      r.studyYear === 'mwaka_1'
        ? 'Mwaka wa 1'
        : r.studyYear === 'mwaka_2'
          ? 'Mwaka wa 2'
          : 'Mwaka wa 3',
    Programu: r.programLabel,
    'Aina ya Makazi': r.residenceType === 'in_campus' ? 'In-Campus' : 'Out of Campus',
    'Block (In-Campus)': r.campusBlock || '-',
    'Sehemu (Out of Campus)': r.offCampusLocation || '-',
    'Usajili Umekamilika?': r.registrationCompleted ? 'Ndiyo' : 'Hapana',
    'Sababu ya Kutokamilisha Usajili': r.registrationIncompleteReason || '-',
    'Hali ya Ajira': r.isEmployed ? 'Ameajiriwa (In-Service)' : 'Hajaajiriwa',
    'Sekta ya Ajira':
      r.employmentSector === 'serikalini'
        ? 'Serikalini'
        : r.employmentSector === 'private'
          ? 'Private Sekta'
          : '-',
    'Ana Ulemavu?': r.hasDisability ? 'Ndiyo' : 'Hapana',
    'Maelezo ya Ulemavu': r.disabilityDetails || '-',
    'Ana Changamoto ya Mapema?': r.hasUrgentChallenge ? 'Ndiyo' : 'Hapana',
    'Changamoto Iliyotajwa': r.urgentChallengeDetails || '-',
    'Mnufaika wa HESLB?': r.isHeslbBeneficiary ? 'Ndiyo' : 'Hapana',
    'Ana Kipaji / Idea?': r.hasTalentOrIdea ? 'Ndiyo' : 'Hapana',
    'Maelezo ya Kipaji / Idea': r.talentOrIdeaDetails || '-',
    'Namba ya WhatsApp': r.whatsappPhone,
    'Amethibitisha Link ya In-Service?': r.inServiceGroupJoined ? 'Ndiyo' : '-',
    'Muda wa Kuwasilisha': r.submittedAtIso || '-',
  }));

  const rawSheet = XLSX.utils.json_to_sheet(rows);
  rawSheet['!cols'] = [
    { wch: 6 },
    { wch: 28 },
    { wch: 12 },
    { wch: 20 },
    { wch: 14 },
    { wch: 36 },
    { wch: 14 },
    { wch: 12 },
    { wch: 22 },
    { wch: 16 },
    { wch: 34 },
    { wch: 22 },
    { wch: 16 },
    { wch: 12 },
    { wch: 26 },
    { wch: 16 },
    { wch: 34 },
    { wch: 14 },
    { wch: 14 },
    { wch: 34 },
    { wch: 16 },
    { wch: 18 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, rawSheet, 'Majibu_Yote');

  const incompleteReg = rows.filter((r) => r['Usajili Umekamilika?'] === 'Hapana');
  if (incompleteReg.length > 0) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(incompleteReg),
      'Hawajakamilisha_Usajili',
    );
  }

  const urgentChallenges = rows.filter((r) => r['Ana Changamoto ya Mapema?'] === 'Ndiyo');
  if (urgentChallenges.length > 0) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(urgentChallenges),
      'Changamoto_za_Mapema',
    );
  }

  const inServiceRows = rows.filter((r) => r['Hali ya Ajira'] === 'Ameajiriwa (In-Service)');
  if (inServiceRows.length > 0) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(inServiceRows),
      'Watumishi_In_Service',
    );
  }

  const safeSlug = surveyTitle
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'UDOSO_CNMS_Utafiti';
  const fileName = `${safeSlug}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}
