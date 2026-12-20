import { formatDisplayDateFromIso } from '../data/cnmsConstants';
import type {
  DailyActivityLog,
  DirectiveAnnouncement,
  LeaderProfile,
  OfficeId,
  OfficeUnit,
} from '../types/udoso';

/**
 * Normalizes a user-provided WhatsApp or web link into a safe http/https URL.
 * Returns '' for empty strings and null for malformed/unsafe URLs (e.g. javascript:).
 */
export function normalizeGroupUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)
      ? `https://${trimmed}`
      : '';
  if (!withProto) return null;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString().slice(0, 300);
  } catch {
    return null;
  }
}

export function buildWhatsAppSendTextUrl(text: string): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
}

export function dataUrlToFile(
  dataUrl: string,
  fileName: string,
  fallbackMime = 'application/octet-stream',
): File | null {
  if (!dataUrl || !dataUrl.startsWith('data:')) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(5, commaIdx);
  const base64Part = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/^([^;]+)/);
  const mime = mimeMatch?.[1] || fallbackMime;

  try {
    const binary = atob(base64Part);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const safeName =
      fileName.trim() ||
      (mime === 'application/pdf' ? 'Tangazo_UDOSO.pdf' : 'Tangazo_UDOSO.jpg');
    return new File([bytes], safeName, { type: mime });
  } catch {
    return null;
  }
}

export function canWebShareFiles(file?: File | null): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  if (!file) return true;
  if (typeof navigator.canShare === 'function') {
    try {
      return navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  }
  return false;
}

export async function shareViaSystemSheet(opts: {
  title: string;
  text: string;
  file?: File | null;
}): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }
  try {
    if (opts.file && canWebShareFiles(opts.file)) {
      await navigator.share({
        title: opts.title,
        text: opts.text,
        files: [opts.file],
      });
      return 'shared';
    }
    await navigator.share({
      title: opts.title,
      text: opts.text,
    });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export async function dataUrlImageToPngBlob(dataUrl: string): Promise<Blob | null> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 800;
        canvas.height = img.naturalHeight || img.height || 800;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((blob) => resolve(blob), 'image/png');
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export async function copyImageToClipboard(dataUrl: string): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  try {
    const pngBlob = await dataUrlImageToPngBlob(dataUrl);
    if (!pngBlob) return false;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
    return true;
  } catch {
    return false;
  }
}

export function copyTextWithFallback(text: string): boolean {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).catch(() => {});
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function buildDirectiveWhatsAppText(
  directive: DirectiveAnnouncement,
  targetLabels?: string[],
): string {
  const summaryText = directive.summary?.trim() ? `\n\n${directive.summary.trim()}` : '';
  const attachNote = directive.attachmentName
    ? `\n\nKiambatanisho: ${directive.attachmentName}`
    : '';
  const groupFooter =
    targetLabels && targetLabels.length > 0
      ? `\n\n_(Imetumwa kwenda: ${targetLabels.join(', ')})_`
      : '';
  return `*UDOSO-CNMS · ${directive.title.trim()}*${summaryText}${attachNote}${groupFooter}`;
}

export function buildLeadersDirectiveAlertText(opts: {
  directive: Pick<
    DirectiveAnnouncement,
    'title' | 'summary' | 'scope' | 'createdByName' | 'attachmentName'
  >;
  targetOfficeLabel: string;
  portalUrl: string;
}): string {
  const { directive, targetOfficeLabel, portalUrl } = opts;
  const rawSummary = (directive.summary || '').trim().replace(/\s+/g, ' ');
  const snippet =
    rawSummary.length > 260 ? `${rawSummary.slice(0, 257)}...` : rawSummary;

  const lines: string[] = [
    '*TAARIFA YA TANGAZO JIPYA · UDOSO-CNMS*',
    `*Kichwa:* ${directive.title.trim()}`,
    `*Walengwa:* ${targetOfficeLabel}`,
    `*Mchapishaji:* ${directive.createdByName}`,
  ];
  if (snippet) {
    lines.push(`*Muhtasari:* ${snippet}`);
  }
  if (directive.attachmentName) {
    lines.push(`*Kiambatanisho:* ${directive.attachmentName}`);
  }
  lines.push('');
  lines.push(`Fungua Portal kusoma au kusambaza kwa CRs: ${portalUrl}`);
  return lines.join('\n');
}

export function buildLeadersMeetingAlertText(opts: {
  title: string;
  officeName: string;
  meetingDate: string;
  meetingTime: string;
  venue: string;
  attendeesLabel: string;
  agendas: string[];
  description?: string;
  organizerName?: string;
  meetingUrl: string;
}): string {
  const dateDisplay = formatDisplayDateFromIso(opts.meetingDate);
  const topAgendas = opts.agendas
    .slice(0, 4)
    .map((ag, idx) => `${idx + 1}. ${ag}`)
    .join('\n');
  const moreAgendas =
    opts.agendas.length > 4 ? `\n...na agenda nyingine ${opts.agendas.length - 4}` : '';

  const lines: string[] = [
    '*TAARIFA YA KIKAO KIPYA · UDOSO-CNMS*',
    `*Kikao:* ${opts.title.trim()}`,
    `*Ofisi:* ${opts.officeName}`,
    `*Tarehe & Muda:* ${dateDisplay} · Saa ${opts.meetingTime}`,
    `*Mahali:* ${opts.venue.trim()}`,
    `*Wahusika:* ${opts.attendeesLabel.trim()}`,
  ];
  if (opts.description?.trim()) {
    const desc = opts.description.trim().replace(/\s+/g, ' ');
    lines.push(`*Maelezo Mafupi:* ${desc.length > 180 ? `${desc.slice(0, 177)}...` : desc}`);
  }
  if (topAgendas) {
    lines.push('');
    lines.push('*Agenda Kuu:*');
    lines.push(`${topAgendas}${moreAgendas}`);
  }
  lines.push('');
  lines.push(`Thibitisha kuhudhuria au omba ruhusa hapa: ${opts.meetingUrl}`);
  return lines.join('\n');
}

export function isExcludedFromPublicReminder(leader: LeaderProfile): boolean {
  return (
    leader.officeId === 'ofisi_ya_gavana' ||
    leader.isAdminRole === true ||
    leader.id === 'michael_jibulika' ||
    leader.title.toLowerCase().includes('katibu mkuu')
  );
}

export function buildGavanaPrivateInboxMessage(opts: {
  leader: LeaderProfile;
  missingDates: string[];
  mode: 'cumulative' | 'single';
  displayDate?: string;
  recordDeadlineIso?: string;
  submissionDeadlineIso?: string;
  portalUrl: string;
  monthKey: string;
}): string {
  const {
    leader,
    missingDates,
    mode,
    displayDate,
    recordDeadlineIso,
    submissionDeadlineIso,
    portalUrl,
    monthKey,
  } = opts;
  const defaults = getDefaultUniformMonthSchedule(monthKey);
  const recordLabel = formatSwahiliDateTimeLabel(
    recordDeadlineIso || defaults.recordDeadlineIso,
  );
  const submitLabel = formatSwahiliDateTimeLabel(
    submissionDeadlineIso || defaults.deadlineIso,
  );
  const dateInfo =
    mode === 'single'
      ? `tarehe *${displayDate || ''}*`
      : `siku *${missingDates.length}* (${formatMissingDatesCompact(missingDates)})`;

  return [
    `Habari Mheshimiwa *${leader.fullName}* (${leader.title}),`,
    '',
    `Ninakukumbusha kwa heshima kuwa Ofisi ya Gavana bado haijakamilisha kujaza kumbukumbu za shughuli kwa ${dateInfo}.`,
    `• *Mwisho wa Kujaza:* ${recordLabel}`,
    `• *Mwisho wa Kuwasilisha Ripoti:* ${submitLabel}`,
    '',
    `Unaweza kuingia hapa kujaza (au kuchagua *"Hakuna kilichofanyika"* kwa siku zisizo na tukio):`,
    portalUrl,
    '',
    'Ushirikiano wako ni muhimu sana. Asante!',
  ].join('\n');
}

export function formatMissingDatesCompact(dateKeys: string[]): string {
  if (!dateKeys || dateKeys.length === 0) return '';
  const sorted = [...new Set(dateKeys)].sort();
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  const isNextDay = (a: string, b: string): boolean => {
    const da = new Date(`${a}T00:00:00`);
    const db = new Date(`${b}T00:00:00`);
    if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) return false;
    return Math.round((db.getTime() - da.getTime()) / 86_400_000) === 1;
  };

  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    if (isNextDay(prev, cur)) {
      prev = cur;
    } else {
      ranges.push(
        start === prev
          ? formatShortDayMonth(start)
          : `${formatShortDayMonth(start)} – ${formatShortDayMonth(prev)}`,
      );
      start = cur;
      prev = cur;
    }
  }
  ranges.push(
    start === prev
      ? formatShortDayMonth(start)
      : `${formatShortDayMonth(start)} – ${formatShortDayMonth(prev)}`,
  );
  return ranges.join(', ');
}

export interface DailyReportComplianceResult {
  dateKey: string;
  displayDate: string;
  completedOfficeIds: Set<OfficeId>;
  completedOffices: OfficeUnit[];
  pendingOffices: OfficeUnit[];
  pendingLeaders: LeaderProfile[];
  completedLeadersCount: number;
  totalActiveLeadersCount: number;
}

export function computeDailyReportCompliance(opts: {
  leaders: LeaderProfile[];
  offices: OfficeUnit[];
  logs: DailyActivityLog[];
  dateKey: string;
}): DailyReportComplianceResult {
  const { leaders, offices, logs, dateKey } = opts;

  const completedOfficeIds = new Set<OfficeId>();
  for (const log of logs) {
    if (log.dateKey === dateKey) {
      completedOfficeIds.add(log.officeId);
    }
  }

  // Public mkeka excludes Ofisi ya Gavana completely (tracks only the 7 secretariats)
  const orderedOffices = [...offices]
    .filter((o) => o.id !== 'ofisi_ya_gavana')
    .sort((a, b) => a.order - b.order);
  const completedOffices = orderedOffices.filter((o) => completedOfficeIds.has(o.id));
  const pendingOffices = orderedOffices.filter((o) => !completedOfficeIds.has(o.id));

  // Exclude Ofisi ya Gavana (Gavana, Naibu Gavana, Katibu Mkuu Mtendaji) from public reminder rosters
  const activeLeaders = leaders
    .filter((l) => l.active && !isExcludedFromPublicReminder(l))
    .sort((a, b) => a.order - b.order);

  // Any leader whose office already logged for `dateKey` is automatically EXCLUDED!
  const pendingLeaders = activeLeaders.filter(
    (l) => !completedOfficeIds.has(l.officeId),
  );

  return {
    dateKey,
    displayDate: formatDisplayDateFromIso(dateKey),
    completedOfficeIds,
    completedOffices,
    pendingOffices,
    pendingLeaders,
    completedLeadersCount: activeLeaders.length - pendingLeaders.length,
    totalActiveLeadersCount: activeLeaders.length,
  };
}

export function buildDailyReminderWhatsAppMessage(opts: {
  compliance: DailyReportComplianceResult;
  recordDeadlineIso?: string;
  submissionDeadlineIso?: string;
  portalUrl: string;
}): string {
  const { compliance, recordDeadlineIso, submissionDeadlineIso, portalUrl } = opts;
  const monthKey = /^\d{4}-\d{2}/.test(compliance.dateKey)
    ? compliance.dateKey.slice(0, 7)
    : undefined;
  const defaults = getDefaultUniformMonthSchedule(monthKey || '');
  const effectiveRecordLabel = formatSwahiliDateTimeLabel(
    recordDeadlineIso || defaults.recordDeadlineIso,
  );
  const effectiveSubmitLabel = formatSwahiliDateTimeLabel(
    submissionDeadlineIso || defaults.deadlineIso,
  );

  if (compliance.pendingLeaders.length === 0) {
    return [
      '*CHUO KIKUU CHA DODOMA (UDOM)*',
      '*SERIKALI YA WANAFUNZI (UDOSO) — CNMS*',
      '━━━━━━━━━━━━━━━━━━━━',
      `*PONGEZI · KUMBUKUMBU ZA TAREHE ${compliance.displayDate}*`,
      '',
      `Waheshimiwa Viongozi, tunawashukuru na kuwapongeza! Sekretarieti zote *${compliance.completedOffices.length}/${compliance.completedOffices.length + compliance.pendingOffices.length}* zimekamilisha kumbukumbu za tarehe hii.`,
      '',
      `• *Mwisho wa Kujaza:* ${effectiveRecordLabel}`,
      `• *Mwisho wa Kuwasilisha Ripoti:* ${effectiveSubmitLabel}`,
      '',
      '*Ushirikiano wenu ni muhimu sana* katika kuhakikisha utendaji bora wa UDOSO-CNMS. Asanteni!',
      '',
      '_Ofisi ya Katibu Mkuu Mtendaji · UDOSO-CNMS_',
    ].join('\n');
  }

  const lines: string[] = [
    '*CHUO KIKUU CHA DODOMA (UDOM)*',
    '*SERIKALI YA WANAFUNZI (UDOSO) — CNMS*',
    '*OFISI YA KATIBU MKUU MTENDAJI*',
    '━━━━━━━━━━━━━━━━━━━━',
    `*KIKUMBUSHO RASMI CHA KUMBUKUMBU (${compliance.displayDate})*`,
    '',
    'Waheshimiwa Viongozi,',
    'Salamu za heshima na uwajibikaji.',
    '',
    `Tunawakumbusha rasmi viongozi ambao ofisi zao bado hazijajaza kumbukumbu ya shughuli kwa tarehe *${compliance.displayDate}*.`,
    `• *Mwisho wa Kujaza Kumbukumbu:* ${effectiveRecordLabel}`,
    `• *Mwisho wa Kuwasilisha Ripoti:* ${effectiveSubmitLabel}`,
    '_(Muda huu unawahusu viongozi wote kwa usawa bila upendeleo.)_',
    '',
    `Hali ya Ujazaji: Sekretarieti *${compliance.completedOffices.length}/${compliance.completedOffices.length + compliance.pendingOffices.length}* zimeshakamilisha (majina yao yameondolewa kiotomatiki).`,
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    `*ORODHA (MKEKA) YA VIONGOZI AMBAO HAWAKUJAZA (${compliance.pendingLeaders.length}):*`,
    '',
  ];

  compliance.pendingLeaders.forEach((leader, idx) => {
    lines.push(`*${idx + 1}. ${leader.fullName}*`);
    lines.push(`   • Nafasi: ${leader.title}`);
    lines.push(`   • Tarehe ambayo haijajazwa: *${compliance.displayDate}*`);
  });

  lines.push('');
  lines.push('━━━━━━━━━━━━━━━━━━━━');
  lines.push('*Maelekezo Muhimu:*');
  lines.push(
    `Tafadhali ingia kwenye mfumo ujaze taarifa ya tarehe *${compliance.displayDate}* (au chagua *"Hakuna kilichofanyika"* kama hakukuwa na shughuli rasmi) kabla ya *${effectiveRecordLabel}*, kisha hakikisha unawasilisha ripoti yako kabla ya *${effectiveSubmitLabel}*.`,
  );
  lines.push('');
  lines.push(`Fungua Mfumo Hapa:\n${portalUrl}`);
  lines.push('');
  lines.push(
    '*Ushirikiano wenu na uwajibikaji wenu ni muhimu sana* katika kufanikisha uwasilishaji bora na wa wakati wa taarifa za UDOSO-CNMS. Asanteni sana!',
  );
  lines.push('');
  lines.push('_Imetolewa na:_');
  lines.push('*Ofisi ya Katibu Mkuu Mtendaji*');
  lines.push('*UDOSO — CNMS, Chuo Kikuu cha Dodoma*');
  return lines.join('\n');
}

export interface UniformMonthSchedule {
  monthKey: string;
  trackingStartDate: string;
  recordDeadlineIso: string;
  deadlineIso: string;
}

export function getDefaultUniformMonthSchedule(monthKey: string): UniformMonthSchedule {
  const safeMonth = /^\d{4}-\d{2}$/.test(monthKey)
    ? monthKey
    : (() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      })();

  return {
    monthKey: safeMonth,
    trackingStartDate: `${safeMonth}-01`,
    recordDeadlineIso: `${safeMonth}-24T12:00`,
    deadlineIso: `${safeMonth}-24T14:00`,
  };
}

export function toLocalDateTimeInputValue(isoOrLocal?: string): string {
  const raw = (isoOrLocal || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) {
    return raw;
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes(),
  ).padStart(2, '0')}`;
}

export function extractDateKeyFromIso(isoOrLocal?: string): string {
  const local = toLocalDateTimeInputValue(isoOrLocal);
  if (local.length >= 10) return local.slice(0, 10);
  const raw = (isoOrLocal || '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : '';
}

export function formatSwahiliDateTimeLabel(isoOrLocal?: string): string {
  const local = toLocalDateTimeInputValue(isoOrLocal);
  if (!local || local.length < 16) return '';
  const datePart = formatDisplayDateFromIso(local.slice(0, 10));
  const hh = Number(local.slice(11, 13));
  const mm = local.slice(14, 16);
  const swHour = ((hh + 6) % 12) || 12;
  const period =
    hh >= 5 && hh < 12
      ? 'Asubuhi'
      : hh >= 12 && hh < 16
        ? 'Mchana'
        : hh >= 16 && hh < 19
          ? 'Jioni'
          : 'Usiku';
  return `${datePart} · Saa ${swHour}:${mm} ${period} (${String(hh).padStart(2, '0')}:${mm})`;
}

export interface CumulativeOfficeMissing {
  office: OfficeUnit;
  missingDates: string[];
}

export interface CumulativeLeaderPending {
  leader: LeaderProfile;
  office: OfficeUnit;
  missingDates: string[];
  missingCount: number;
}

export interface CumulativeReportComplianceResult {
  monthKey: string;
  startDateKey: string;
  endDateKey: string;
  requiredDates: string[];
  completedOffices: OfficeUnit[];
  pendingOffices: CumulativeOfficeMissing[];
  pendingLeaders: CumulativeLeaderPending[];
  totalActiveLeadersCount: number;
}

export function computeCumulativeReportCompliance(opts: {
  leaders: LeaderProfile[];
  offices: OfficeUnit[];
  logs: DailyActivityLog[];
  monthKey: string;
  trackingStartDate?: string;
  recordCutoffDateKey?: string;
  upToDateIso: string;
}): CumulativeReportComplianceResult {
  const {
    leaders,
    offices,
    logs,
    monthKey,
    trackingStartDate,
    recordCutoffDateKey,
    upToDateIso,
  } = opts;

  const defaults = getDefaultUniformMonthSchedule(monthKey);
  const startDateKey =
    trackingStartDate && trackingStartDate.startsWith(monthKey)
      ? trackingStartDate
      : defaults.trackingStartDate;

  const cutoffDateKey =
    recordCutoffDateKey && recordCutoffDateKey.startsWith(monthKey)
      ? recordCutoffDateKey
      : defaults.recordDeadlineIso.slice(0, 10);

  let effectiveEnd = upToDateIso;
  if (!effectiveEnd.startsWith(monthKey)) {
    effectiveEnd = upToDateIso > monthKey ? cutoffDateKey : '';
  }
  if (effectiveEnd && effectiveEnd > cutoffDateKey) {
    effectiveEnd = cutoffDateKey;
  }

  const requiredDates: string[] = [];
  if (effectiveEnd && effectiveEnd >= startDateKey) {
    const startDay = Number(startDateKey.slice(8, 10));
    const endDay = Number(effectiveEnd.slice(8, 10));
    const year = Number(monthKey.slice(0, 4));
    const month = Number(monthKey.slice(5, 7));
    const daysInMonth = new Date(year, month, 0).getDate();
    const boundedEnd = Math.min(endDay, daysInMonth);
    for (let d = Math.max(1, startDay); d <= boundedEnd; d += 1) {
      requiredDates.push(`${monthKey}-${String(d).padStart(2, '0')}`);
    }
  }

  const loggedByOffice = new Map<OfficeId, Set<string>>();
  for (const log of logs) {
    if (log.monthKey !== monthKey) continue;
    let set = loggedByOffice.get(log.officeId);
    if (!set) {
      set = new Set<string>();
      loggedByOffice.set(log.officeId, set);
    }
    set.add(log.dateKey);
  }

  // Public mkeka excludes Ofisi ya Gavana completely (tracks only the 7 secretariats)
  const orderedOffices = [...offices]
    .filter((o) => o.id !== 'ofisi_ya_gavana')
    .sort((a, b) => a.order - b.order);
  const completedOffices: OfficeUnit[] = [];
  const pendingOffices: CumulativeOfficeMissing[] = [];
  const missingByOffice = new Map<OfficeId, string[]>();
  const officeById = new Map<OfficeId, OfficeUnit>();

  for (const office of orderedOffices) {
    officeById.set(office.id, office);
    const logged = loggedByOffice.get(office.id);
    const missingDates = requiredDates.filter((d) => !logged?.has(d));
    if (missingDates.length === 0) {
      completedOffices.push(office);
    } else {
      pendingOffices.push({ office, missingDates });
      missingByOffice.set(office.id, missingDates);
    }
  }

  // Exclude Ofisi ya Gavana (Gavana, Naibu Gavana, Katibu Mkuu Mtendaji) from public reminder rosters
  const activeLeaders = leaders
    .filter((l) => l.active && !isExcludedFromPublicReminder(l))
    .sort((a, b) => a.order - b.order);

  // Leaders whose office logged every required day have 0 missingDates and are automatically EXCLUDED!
  const pendingLeaders: CumulativeLeaderPending[] = [];
  for (const leader of activeLeaders) {
    const missingDates = missingByOffice.get(leader.officeId);
    const office = officeById.get(leader.officeId);
    if (missingDates && missingDates.length > 0 && office) {
      pendingLeaders.push({
        leader,
        office,
        missingDates,
        missingCount: missingDates.length,
      });
    }
  }

  return {
    monthKey,
    startDateKey,
    endDateKey: effectiveEnd || startDateKey,
    requiredDates,
    completedOffices,
    pendingOffices,
    pendingLeaders,
    totalActiveLeadersCount: activeLeaders.length,
  };
}

function formatShortDayMonth(dateKey: string): string {
  if (!dateKey || dateKey.length < 10) return dateKey;
  return `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`;
}

export function buildCumulativeReminderWhatsAppMessage(opts: {
  compliance: CumulativeReportComplianceResult;
  recordDeadlineIso?: string;
  submissionDeadlineIso?: string;
  portalUrl: string;
}): string {
  const { compliance, recordDeadlineIso, submissionDeadlineIso, portalUrl } = opts;
  const defaults = getDefaultUniformMonthSchedule(compliance.monthKey);
  const effectiveRecordLabel = formatSwahiliDateTimeLabel(
    recordDeadlineIso || defaults.recordDeadlineIso,
  );
  const effectiveSubmitLabel = formatSwahiliDateTimeLabel(
    submissionDeadlineIso || defaults.deadlineIso,
  );

  if (compliance.requiredDates.length === 0) {
    return [
      '*CHUO KIKUU CHA DODOMA (UDOM)*',
      '*SERIKALI YA WANAFUNZI (UDOSO) — CNMS*',
      '*OFISI YA KATIBU MKUU MTENDAJI*',
      '━━━━━━━━━━━━━━━━━━━━',
      '*TAARIFA RASMI YA KUMBUKUMBU ZA RIPOTI*',
      '',
      `Muda wa kurekodi shughuli za kila siku unaanza tarehe *${formatDisplayDateFromIso(compliance.startDateKey)}*.`,
      `• *Mwisho wa Kujaza Kumbukumbu:* ${effectiveRecordLabel}`,
      `• *Mwisho wa Kuwasilisha Ripoti:* ${effectiveSubmitLabel}`,
      '',
      `Fungua Mfumo Hapa:\n${portalUrl}`,
      '',
      '*Ushirikiano wenu ni muhimu sana* katika kuhakikisha taarifa za UDOSO-CNMS zinakamilika kwa wakati. Asanteni!',
    ].join('\n');
  }

  const startLabel = formatDisplayDateFromIso(compliance.startDateKey);
  const endLabel = formatDisplayDateFromIso(compliance.endDateKey);

  if (compliance.pendingLeaders.length === 0) {
    return [
      '*CHUO KIKUU CHA DODOMA (UDOM)*',
      '*SERIKALI YA WANAFUNZI (UDOSO) — CNMS*',
      '━━━━━━━━━━━━━━━━━━━━',
      `*PONGEZI · KUMBUKUMBU ZOTE ZIMEKAMILIKA (${startLabel} – ${endLabel})*`,
      '',
      `Waheshimiwa Viongozi, tunawapongeza sana! Sekretarieti zote *${compliance.completedOffices.length}/${compliance.completedOffices.length + compliance.pendingOffices.length}* zimekamilisha kujaza kumbukumbu za siku zote zilizopangwa.`,
      `• *Mwisho wa Kuwasilisha Ripoti:* ${effectiveSubmitLabel}`,
      '',
      `Fungua Mfumo Hapa:\n${portalUrl}`,
      '',
      '*Ushirikiano wenu ni muhimu sana.* Asanteni kwa uwajibikaji wenu!',
      '',
      '_Ofisi ya Katibu Mkuu Mtendaji · UDOSO-CNMS_',
    ].join('\n');
  }

  const lines: string[] = [
    '*CHUO KIKUU CHA DODOMA (UDOM)*',
    '*SERIKALI YA WANAFUNZI (UDOSO) — CNMS*',
    '*OFISI YA KATIBU MKUU MTENDAJI*',
    '━━━━━━━━━━━━━━━━━━━━',
    '*TAARIFA RASMI NA KIKUMBUSHO CHA KUMBUKUMBU ZA RIPOTI*',
    '',
    'Waheshimiwa Viongozi,',
    'Salamu za heshima na uwajibikaji.',
    '',
    'Ofisi ya Katibu Mkuu Mtendaji inapenda kuwakumbusha rasmi viongozi ambao ofisi zao bado hazijakamilisha kujaza kumbukumbu za shughuli za kila siku kwa kipindi kilichokaguliwa:',
    `• *Kipindi:* ${startLabel} hadi ${endLabel} (Siku ${compliance.requiredDates.length})`,
    `• *Mwisho wa Kujaza Kumbukumbu:* ${effectiveRecordLabel}`,
    `• *Mwisho wa Kuwasilisha Ripoti:* ${effectiveSubmitLabel}`,
    '_(Muda huu unawahusu viongozi wote kwa usawa bila upendeleo.)_',
    '',
    `Hali ya Ujazaji: Sekretarieti *${compliance.completedOffices.length}/${compliance.completedOffices.length + compliance.pendingOffices.length}* zimekamilisha siku zote (majina yao yameondolewa kiotomatiki).`,
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    `*ORODHA (MKEKA) YA VIONGOZI NA SIKU AMBAZO HAZIJAJAZWA (${compliance.pendingLeaders.length}):*`,
    '',
  ];

  compliance.pendingLeaders.forEach((item, idx) => {
    const datesSummary = formatMissingDatesCompact(item.missingDates);
    lines.push(`*${idx + 1}. ${item.leader.fullName}*`);
    lines.push(`   • Nafasi: ${item.leader.title} (${item.office.shortName})`);
    lines.push(`   • Siku zilizokosekana *(siku ${item.missingCount})*: ${datesSummary}`);
  });

  lines.push('');
  lines.push('━━━━━━━━━━━━━━━━━━━━');
  lines.push('*Maelekezo Muhimu:*');
  lines.push(
    `Tafadhali ingia kwenye mfumo ukamilishe kujaza siku zote zilizoorodheshwa hapo juu kabla ya *${effectiveRecordLabel}*. Kwa siku ambayo hakukuwa na shughuli rasmi, chagua *"Hakuna kilichofanyika"*. Mara baada ya kukamilisha, hakikisha unawasilisha ripoti yako rasmi kabla ya *${effectiveSubmitLabel}* ili kuepuka onyo la kuchelewa.`,
  );
  lines.push('');
  lines.push(`Fungua Mfumo Hapa:\n${portalUrl}`);
  lines.push('');
  lines.push(
    '*Ushirikiano wenu na uwajibikaji wenu wa pamoja ni muhimu sana* katika kuhakikisha taarifa za UDOSO-CNMS zinakamilika kwa ubora, uadilifu na kwa wakati.',
  );
  lines.push('');
  lines.push('Asanteni sana kwa ushirikiano wenu.');
  lines.push('_Imetolewa na:_');
  lines.push('*Ofisi ya Katibu Mkuu Mtendaji*');
  lines.push('*UDOSO — CNMS, Chuo Kikuu cha Dodoma*');
  return lines.join('\n');
}
