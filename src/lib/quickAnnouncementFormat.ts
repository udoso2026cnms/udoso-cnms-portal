import type { OfficeId } from '../types/udoso';

export const QUICK_ANNOUNCEMENT_TOP_MARKER = 'TZTZTZTZTZ';

export const QUICK_ANNOUNCEMENT_HEADER_LINES = [
  QUICK_ANNOUNCEMENT_TOP_MARKER,
  'CHUO KIKUU CHA DODOMA',
  'NDAKI YA SAYANSI ASILIA NA HISABATI',
  'SERIKALI YA WANAFUNZI (UDOSO)',
] as const;

/**
 * Authorized issuing offices from the official UDOSO-CNMS PDF specification
 * (pages 6 & 11), plus the remaining portal secretariats clearly mapped.
 */
export const QUICK_ANNOUNCEMENT_OFFICES: Array<{
  officeId: OfficeId;
  pdfLabel: string;
  isCorePdfOffice: boolean;
}> = [
  {
    officeId: 'ofisi_ya_gavana',
    pdfLabel: 'OFISI YA GAVANA',
    isCorePdfOffice: true,
  },
  {
    officeId: 'afya_jinsia',
    pdfLabel: 'SEKRETARIETI YA AFYA, CHAKULA, JINSIA NA WATU WENYE MAHITAJI MAALUMU',
    isCorePdfOffice: true,
  },
  {
    officeId: 'ulinzi_usafirishaji',
    pdfLabel: 'SEKRETARIETI YA ULINZI NA USAFIRISHAJI',
    isCorePdfOffice: true,
  },
  {
    officeId: 'michezo_habari',
    pdfLabel: 'SEKRETARIETI YA MICHEZO, HABARI NA MAWASILIANO',
    isCorePdfOffice: true,
  },
  {
    officeId: 'makazi_mazingira',
    pdfLabel: 'SEKRETARIETI YA MAKAZI, MIUNDOMBINU, MAJI, UMEME NA MAZINGIRA',
    isCorePdfOffice: true,
  },
  {
    officeId: 'elimu_uvumbuzi',
    pdfLabel: 'SEKRETARIETI YA ELIMU NA UVUMBUZI',
    isCorePdfOffice: true,
  },
  {
    officeId: 'fedha_mikopo',
    pdfLabel: 'SEKRETARIETI YA FEDHA NA MIKOPO',
    isCorePdfOffice: false,
  },
  {
    officeId: 'katiba_sheria',
    pdfLabel: 'SEKRETARIETI YA KATIBA, SHERIA NA UTAWALA BORA',
    isCorePdfOffice: false,
  },
];

export function getOfficialOfficeHeaderLabel(officeId: OfficeId): string {
  return (
    QUICK_ANNOUNCEMENT_OFFICES.find((o) => o.officeId === officeId)?.pdfLabel ||
    'OFISI YA GAVANA'
  );
}

export interface QuickAnnouncementAuthor {
  leaderId: string;
  fullName: string;
  designation: string;
  officeLabel: string;
  phone: string;
}

export type QuickAnnouncementAuthorMode = 'single' | 'two' | 'office_all' | 'all_leaders';

export interface QuickAnnouncementData {
  officeId: OfficeId;
  issuingOfficeLabel: string;
  dateFormatted: string; // DD/MM/YYYY
  title: string;
  paragraphs: string[];
  instructionsAndDeadlines: string;
  authorCount: 1 | 2;
  authorMode?: QuickAnnouncementAuthorMode;
  authors: QuickAnnouncementAuthor[];
}

export function cleanPhoneDisplay(raw: string): string {
  return (raw || '').replace(/[^\d+/\s-]/g, '').trim();
}

export function isValidTanzanianPhone(raw: string): boolean {
  const digits = (raw || '').replace(/\D/g, '');
  return digits.length >= 9;
}

/**
 * Bold known official administrative labels (e.g., "Tarehe:", "Muda:", "Ukumbi:",
 * "Tarehe ya Mwisho:", "MUHIMU:", "ZINGATIA:") for crisp executive WhatsApp readability.
 */
function applySmartWhatsAppEmphasis(text: string): string {
  if (!text) return '';
  const cleaned = text.trim();
  const labelPattern =
    /(^|[\n|]\s*)(Tarehe ya Tukio|Tarehe ya Mwisho|Maelekezo Muhimu|Mwisho wa Utekelezaji|Mwisho|Tarehe|Muda|Mahali|Ukumbi|Eneo|Walengwa|Ushiriki|Mawasiliano|Kwa Ufafanuzi|ZINGATIA|MUHIMU|ANGALIZO|TAFADHALI ZINGATIA)\s*:/gi;
  return cleaned.replace(labelPattern, (_m, prefix: string, label: string) => {
    const cleanLabel = label.replace(/\*+/g, '').trim();
    return `${prefix}*${cleanLabel}:*`;
  });
}

export function formatQuickAnnouncementHeader(
  officeId: OfficeId,
  issuingOfficeLabel: string,
  dateFormatted: string,
  opts?: { whatsappBold?: boolean },
): string[] {
  const bold = opts?.whatsappBold ?? true;
  const b = (s: string) => (bold && s.trim() ? `*${s.trim()}*` : s.trim());
  const issuing = (issuingOfficeLabel || getOfficialOfficeHeaderLabel(officeId))
    .trim()
    .toUpperCase();
  const dateLine = dateFormatted.trim() || '[DD/MM/YYYY]';

  return [
    QUICK_ANNOUNCEMENT_TOP_MARKER,
    bold ? '*CHUO KIKUU CHA DODOMA*' : 'CHUO KIKUU CHA DODOMA',
    bold ? '*NDAKI YA SAYANSI ASILIA NA HISABATI*' : 'NDAKI YA SAYANSI ASILIA NA HISABATI',
    bold ? '*SERIKALI YA WANAFUNZI (UDOSO)*' : 'SERIKALI YA WANAFUNZI (UDOSO)',
    b(issuing),
    b(dateLine),
  ];
}

export function formatQuickAnnouncementFooter(
  authors: QuickAnnouncementAuthor[],
  fallbackOfficeLabel: string,
  opts?: { whatsappBold?: boolean },
): string[] {
  const bold = opts?.whatsappBold ?? true;
  const b = (s: string) => (bold && s.trim() ? `*${s.trim()}*` : s.trim());
  const list = authors.filter((a) => Boolean(a && (a.fullName.trim() || a.leaderId)));
  const lines: string[] = [bold ? '*Imetolewa na:*' : 'Imetolewa na:'];

  if (list.length === 0) {
    lines.push(b('[Jina Kamili]'));
    lines.push('[Cheo Rasmi]');
    lines.push(fallbackOfficeLabel);
    lines.push('Simu: [Weka Namba Iliyothibitishwa]');
    return lines;
  }

  list.forEach((author, idx) => {
    if (idx > 0) lines.push('');
    lines.push(b(author.fullName.trim() || '[Jina Kamili]'));
    lines.push(author.designation.trim() || '[Cheo Rasmi]');
    lines.push(author.officeLabel.trim() || fallbackOfficeLabel);
    lines.push(
      author.phone.trim()
        ? `${bold ? '*Simu:*' : 'Simu:'} ${cleanPhoneDisplay(author.phone)}`
        : 'Simu: [Weka Namba Iliyothibitishwa]',
    );
  });

  return lines;
}

export function formatQuickAnnouncementText(
  data: QuickAnnouncementData,
  opts?: { whatsappBold?: boolean },
): string {
  const bold = opts?.whatsappBold ?? true;
  const b = (s: string) => (bold && s.trim() ? `*${s.trim()}*` : s.trim());
  const issuing = (data.issuingOfficeLabel || getOfficialOfficeHeaderLabel(data.officeId))
    .trim()
    .toUpperCase();
  const titleLine = data.title.trim().toUpperCase() || '[KICHWA CHA TANGAZO]';

  const lines: string[] = [
    ...formatQuickAnnouncementHeader(data.officeId, issuing, data.dateFormatted, {
      whatsappBold: bold,
    }),
    '',
    bold ? `*${titleLine.replace(/\*+/g, '')}*` : titleLine,
    '',
  ];

  const cleanParas = data.paragraphs.map((p) => p.trim()).filter(Boolean);
  if (cleanParas.length > 0) {
    cleanParas.forEach((p, idx) => {
      lines.push(bold ? applySmartWhatsAppEmphasis(p) : p);
      if (idx < cleanParas.length - 1) lines.push('');
    });
  } else {
    lines.push('[MAUDHUI KUU YA TANGAZO]');
  }

  if (data.instructionsAndDeadlines.trim()) {
    lines.push('');
    lines.push(
      bold
        ? applySmartWhatsAppEmphasis(data.instructionsAndDeadlines)
        : data.instructionsAndDeadlines.trim(),
    );
  }

  const mode = data.authorMode ?? (data.authorCount === 2 ? 'two' : 'single');
  const selectedAuthors =
    mode === 'office_all' || mode === 'all_leaders'
      ? data.authors
      : mode === 'two' && data.authors[1]
        ? [data.authors[0], data.authors[1]]
        : [data.authors[0]];

  lines.push('');
  lines.push(
    ...formatQuickAnnouncementFooter(selectedAuthors, issuing, { whatsappBold: bold }),
  );

  // Subtle trailing reference line only when bold=true and valid
  void b;
  return lines.join('\n');
}

export interface QuickAnnouncementCheck {
  id: string;
  label: string;
  ok: boolean;
  note: string;
}

export interface QuickAnnouncementAudit {
  passed: boolean;
  score: number;
  total: number;
  checks: QuickAnnouncementCheck[];
}

const INFORMAL_WORDS_REGEX = /\b(mambo|niaje|poa|oya|jamani|wewe|basi bwana|kiukweli|sijui|hivi|eti)\b/i;

/**
 * Strict 11-point quality & format validator matching PDF page 14 (Section H: Final Quality Control).
 */
export function validateQuickAnnouncementCompliance(
  data: QuickAnnouncementData,
  renderedText?: string,
): QuickAnnouncementAudit {
  const fullText = renderedText ?? formatQuickAnnouncementText(data, { whatsappBold: false });
  const bodyJoined = [data.title, ...data.paragraphs, data.instructionsAndDeadlines].join(' ');
  const mode = data.authorMode ?? (data.authorCount === 2 ? 'two' : 'single');
  const activeAuthors =
    mode === 'office_all' || mode === 'all_leaders'
      ? data.authors.filter(Boolean)
      : mode === 'two'
        ? [data.authors[0], data.authors[1]].filter(Boolean)
        : [data.authors[0]].filter(Boolean);

  const hasExactHeader =
    fullText.startsWith(QUICK_ANNOUNCEMENT_TOP_MARKER) &&
    fullText.includes('CHUO KIKUU CHA DODOMA') &&
    fullText.includes('NDAKI YA SAYANSI ASILIA NA HISABATI') &&
    fullText.includes('SERIKALI YA WANAFUNZI (UDOSO)');

  const hasOffice =
    Boolean(data.issuingOfficeLabel.trim()) &&
    fullText.includes(data.issuingOfficeLabel.trim().toUpperCase());

  const hasValidDate = /^\d{2}\/\d{2}\/\d{4}$/.test(data.dateFormatted.trim());
  const hasTitle = data.title.trim().length >= 5 && !data.title.includes('[KICHWA');
  const hasAudience =
    /wanafunzi|viongozi|wawakilishi|wahusika|wakaazi|watumishi|jamii|cr|cnms|katibu|gavana/i.test(
      bodyJoined,
    );
  const hasCompleteBody =
    data.paragraphs.map((p) => p.trim()).filter(Boolean).length >= 1 &&
    data.paragraphs.join(' ').trim().length >= 30 &&
    !data.paragraphs.join(' ').includes('[');
  const hasInstructions =
    data.instructionsAndDeadlines.trim().length >= 8 ||
    /tafadhali|saa |tarehe |ukumbi|muhimu|mwisho|block|zingatia|fika|kikao/i.test(bodyJoined);

  const hasAuthorCount =
    mode === 'two'
      ? activeAuthors.length === 2 &&
        Boolean(activeAuthors[0]?.leaderId) &&
        Boolean(activeAuthors[1]?.leaderId) &&
        activeAuthors[0]?.leaderId !== activeAuthors[1]?.leaderId
      : activeAuthors.length >= 1 && Boolean(activeAuthors[0]?.fullName.trim());

  const allAuthorsNamedAndTitled =
    activeAuthors.length > 0 &&
    activeAuthors.every(
      (a) =>
        a &&
        a.fullName.trim().length >= 3 &&
        a.designation.trim().length >= 3 &&
        a.officeLabel.trim().length >= 3,
    );

  const allPhonesVerified =
    activeAuthors.length > 0 && activeAuthors.every((a) => a && isValidTanzanianPhone(a.phone));
  const hasCleanFormalLanguage =
    !INFORMAL_WORDS_REGEX.test(bodyJoined) &&
    !/kashfa|mjinga|mpumbavu|dharau|utajuta/i.test(bodyJoined) &&
    fullText.includes('Imetolewa na:');

  const checks: QuickAnnouncementCheck[] = [
    {
      id: 'header',
      label: 'Utambulisho Rasmi (TZTZTZTZTZ + UDOM/CNMS/UDOSO)',
      ok: hasExactHeader,
      note: hasExactHeader
        ? 'Kichwa cha juu kinafuata muundo rasmi wa PDF.'
        : 'Hakikisha mstari wa TZTZTZTZTZ na utambulisho wa chuo vipo juu.',
    },
    {
      id: 'office',
      label: 'Ofisi / Sekretarieti Inayotoa Tangazo',
      ok: hasOffice,
      note: hasOffice
        ? data.issuingOfficeLabel
        : 'Chagua ofisi au sekretarieti sahihi inayotoa tangazo.',
    },
    {
      id: 'date',
      label: 'Tarehe ya Tangazo (DD/MM/YYYY)',
      ok: hasValidDate,
      note: hasValidDate ? data.dateFormatted : 'Weka tarehe sahihi kwa muundo DD/MM/YYYY.',
    },
    {
      id: 'title',
      label: 'Kichwa Rasmi cha Tangazo',
      ok: hasTitle,
      note: hasTitle ? 'Kichwa kipo wazi.' : 'Andika kichwa kifupi na rasmi cha tangazo.',
    },
    {
      id: 'audience',
      label: 'Walengwa Wamebainishwa',
      ok: hasAudience,
      note: hasAudience
        ? 'Walengwa (wanafunzi/viongozi/wahusika) wametajwa.'
        : 'Taja wazi tangazo linamlenga nani (mf. wanafunzi wote wa CNMS).',
    },
    {
      id: 'content',
      label: 'Maudhui Kuu Kamili (Bila nafasi tupu)',
      ok: hasCompleteBody,
      note: hasCompleteBody
        ? 'Maudhui yana ufafanuzi wa kutosha.'
        : 'Kamilisha aya kuu au jaza nafasi zilizowekwa kwenye mabano [ ].',
    },
    {
      id: 'instructions',
      label: 'Maelekezo / Muda / Tarehe ya Mwisho',
      ok: hasInstructions,
      note: hasInstructions
        ? 'Maelekezo au muda muhimu upo.'
        : 'Ongeza maelekezo mahususi (siku, saa, ukumbi au tarehe ya mwisho).',
    },
    {
      id: 'author_mode',
      label:
        data.authorCount === 2
          ? 'Waandishi Wawili Tofauti Wamechaguliwa'
          : 'Mwandishi Mmoja Ameidhinishwa',
      ok: hasAuthorCount,
      note: hasAuthorCount
        ? 'Chaguo la mwandishi lipo sahihi.'
        : data.authorCount === 2
          ? 'Chagua viongozi WAWILI tofauti chini ya "Imetolewa na:".'
          : 'Chagua kiongozi mhusika anayetoa tangazo.',
    },
    {
      id: 'author_details',
      label: 'Majina, Vyeo na Ofisi za Waandishi',
      ok: allAuthorsNamedAndTitled,
      note: allAuthorsNamedAndTitled
        ? 'Kila mwandishi ana jina, cheo na ofisi yake sahihi.'
        : 'Hakikisha kila mwandishi ana jina kamili, cheo rasmi na ofisi.',
    },
    {
      id: 'phones',
      label: 'Namba za Simu Zilizothibitishwa',
      ok: allPhonesVerified,
      note: allPhonesVerified
        ? 'Namba za simu zimekamilika.'
        : 'Weka namba sahihi ya simu kwa kila mwandishi (mfumo haubuni namba!).',
    },
    {
      id: 'language_format',
      label: 'Lugha Rasmi ya Kiofisi & "Imetolewa na:"',
      ok: hasCleanFormalLanguage,
      note: hasCleanFormalLanguage
        ? 'Tayari kunakili na kutuma WhatsApp bila makosa.'
        : 'Ondoa maneno ya mitaani/yasiyo rasmi na hakikisha "Imetolewa na:" ipo.',
    },
  ];

  const score = checks.filter((c) => c.ok).length;
  return {
    passed: score === checks.length,
    score,
    total: checks.length,
    checks,
  };
}
