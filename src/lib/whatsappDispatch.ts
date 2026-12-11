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

  const orderedOffices = [...offices].sort((a, b) => a.order - b.order);
  const completedOffices = orderedOffices.filter((o) => completedOfficeIds.has(o.id));
  const pendingOffices = orderedOffices.filter((o) => !completedOfficeIds.has(o.id));

  const activeLeaders = leaders
    .filter((l) => l.active)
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
  portalUrl: string;
}): string {
  const { compliance, portalUrl } = opts;

  if (compliance.pendingLeaders.length === 0) {
    return `*PONGEZI · RIPOTI ZA KILA SIKU (${compliance.displayDate})*\n\nOfisi zote ${compliance.completedOffices.length}/8 za UDOSO-CNMS zimeshakamilisha kumbukumbu za leo. Asanteni kwa uwajibikaji!`;
  }

  const lines: string[] = [
    `*KIKUMBUSHO CHA RIPOTI YA SIKU (${compliance.displayDate}) · UDOSO-CNMS*`,
    '',
    `Habari Viongozi, muda wa kurekodi shughuli za leo umefika. Ofisi zilizokamilisha tayari ni *${compliance.completedOffices.length}/8* (majina yao yameondolewa kwenye orodha hii).`,
    '',
    `*Viongozi ambao ofisi zao bado hazijarekodi leo (${compliance.pendingLeaders.length}):*`,
  ];

  compliance.pendingLeaders.forEach((leader, idx) => {
    lines.push(`${idx + 1}. *${leader.fullName}* — ${leader.title}`);
  });

  lines.push('');
  lines.push(
    'Tafadhali ingia kwenye mfumo urekodi tukio la leo (au bonyeza *"Hakuna kilichofanyika"* kama hakukuwa na shughuli) ili ofisi yako iondoke kwenye kikumbusho hiki:',
  );
  lines.push(portalUrl);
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

  const orderedOffices = [...offices].sort((a, b) => a.order - b.order);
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

  const activeLeaders = leaders
    .filter((l) => l.active)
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
    return `*TAARIFA YA KUMBUKUMBU ZA RIPOTI · UDOSO-CNMS*\n\nMuda wa kurekodi shughuli za kila siku unaanza tarehe ${formatDisplayDateFromIso(compliance.startDateKey)}.\n*Mwisho wa Kujaza:* ${effectiveRecordLabel}\n*Mwisho wa Kutuma Ripoti:* ${effectiveSubmitLabel}\n\n${portalUrl}`;
  }

  const startLabel = formatDisplayDateFromIso(compliance.startDateKey);
  const endLabel = formatDisplayDateFromIso(compliance.endDateKey);

  if (compliance.pendingLeaders.length === 0) {
    return [
      `*PONGEZI · KUMBUKUMBU ZOTE ZIMEKAMILIKA (${startLabel} – ${endLabel})*`,
      '',
      `Ofisi zote *${compliance.completedOffices.length}/8* za UDOSO-CNMS zimejaza kumbukumbu za siku zote zilizopangwa.`,
      `*Mwisho wa Kutuma Ripoti kwa Katibu Mkuu Mtendaji:* ${effectiveSubmitLabel}`,
      '',
      portalUrl,
    ].join('\n');
  }

  const lines: string[] = [
    '*KIKUMBUSHO CHA KUMBUKUMBU ZA SIKU ZILIZOKOSEKANA · UDOSO-CNMS*',
    '',
    `Kipindi kinachokaguliwa: *${startLabel}* hadi *${endLabel}* (Siku ${compliance.requiredDates.length}).`,
    `*Mwisho wa Kujaza Kumbukumbu:* ${effectiveRecordLabel}`,
    `*Mwisho wa Kutuma Ripoti kwa Katibu Mkuu:* ${effectiveSubmitLabel}`,
    `_(Muda huu unatumika kwa viongozi wote kwa usawa bila upendeleo)_`,
    '',
    `Ofisi zilizokamilisha siku zote hadi sasa: *${compliance.completedOffices.length}/8* (majina yao yameondolewa).`,
    '',
    `*Viongozi ambao bado hawajajaza siku zilizopita (${compliance.pendingLeaders.length}):*`,
  ];

  compliance.pendingLeaders.forEach((item, idx) => {
    const shownDates = item.missingDates.slice(0, 6).map(formatShortDayMonth).join(', ');
    const extraCount = item.missingDates.length - 6;
    const datesSummary =
      extraCount > 0 ? `${shownDates} (+siku ${extraCount} zaidi)` : shownDates;
    lines.push(
      `${idx + 1}. *${item.leader.fullName}* (${item.office.shortName}) — Hujajaza *siku ${item.missingCount}*: ${datesSummary}`,
    );
  });

  lines.push('');
  lines.push(
    'Tafadhali ingia kwenye mfumo ujaze tarehe zote ulizoruka (au chagua *"Hakuna kitu kilichofanyika"* kwa siku zisizo na tukio) kabla ya muda wa mwisho ili jina lako liondolewe moja kwa moja:',
  );
  lines.push(portalUrl);
  return lines.join('\n');
}
