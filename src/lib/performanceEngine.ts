import { formatMonthLabelSw } from '../data/cnmsConstants';
import type {
  DailyActivityLog,
  DirectiveAnnouncement,
  EmailBinding,
  LeaderEvaluationDoc,
  LeaderEvaluationWarningStatus,
  LeaderProfile,
  MeetingDoc,
  MonthlyReport,
  OfficeId,
  OfficePerformanceSummaryItem,
  OfficeUnit,
  OfficialAnnouncementDoc,
} from '../types/udoso';

export type AllowanceBandId = 'A' | 'B' | 'C' | 'D';
export type BalanceRoleFlag = 'solo' | 'balanced' | 'carrying' | 'free_riding' | 'inactive_office';

export interface LeaderPerformanceMetric {
  leader: LeaderProfile;
  office: OfficeUnit;
  officeLeaderCount: number;
  ownActiveLogs: number;
  ownNoActivityLogs: number;
  officeActiveLogs: number;
  officeNoActivityLogs: number;
  requiredDaysCount: number;
  directivesCreated: number;
  crSharesExecuted: number;
  announcementsCreated: number;
  meetingsCreated: number;
  submittedOfficeReport: boolean;
  officeReportStatus: OfficePerformanceSummaryItem['reportStatus'];
  totalOwnActions: number;
  officeTotalActions: number;
  sharePctInOffice: number;
  balanceFlag: BalanceRoleFlag;
  lastActiveDateKey: string;
  daysSinceLastActive: number | null;
  // Score breakdown (0–100 + optional offline adjustment)
  dailyScore: number; // max 35
  reportScore: number; // max 20
  commsScore: number; // max 20
  meetingsScore: number; // max 10
  balanceScore: number; // max 15
  systemScore: number; // sum 0–100
  offlineBonusPts: number; // -10..15
  finalScore: number; // clamped 0–100
  bandId: AllowanceBandId;
  gradeLabel: string;
  allowanceRecommendation: string;
  warningStatus: LeaderEvaluationWarningStatus;
  adminNote: string;
}

export interface OfficePerformanceGroup {
  office: OfficeUnit;
  leaders: LeaderPerformanceMetric[];
  summary: OfficePerformanceSummaryItem;
  carryingLeaderName: string;
  laggingLeaderName: string;
}

export interface ComputePerformanceInput {
  monthKey: string;
  trackingStartDateKey?: string;
  cutoffDateKey?: string;
  offices: OfficeUnit[];
  leaders: LeaderProfile[];
  emailBindings: EmailBinding[];
  activityLogs: DailyActivityLog[];
  monthlyReports: MonthlyReport[];
  directives: DirectiveAnnouncement[];
  officialAnnouncements: OfficialAnnouncementDoc[];
  meetings: MeetingDoc[];
  evaluations: Record<string, LeaderEvaluationDoc>;
}

export interface PerformanceEvaluationResult {
  monthKey: string;
  monthLabelSw: string;
  requiredDaysCount: number;
  leaderMetrics: LeaderPerformanceMetric[];
  officeGroups: OfficePerformanceGroup[];
  officeSummaries: OfficePerformanceSummaryItem[];
  stats: {
    evaluatedLeadersCount: number;
    averageScore: number;
    bandACount: number;
    bandBCount: number;
    bandCCount: number;
    bandDCount: number;
    imbalancedOfficesCount: number;
    silentLeadersCount: number;
  };
}

export const WARNING_STATUS_LABELS: Record<LeaderEvaluationWarningStatus, string> = {
  none: 'Hali ya Kawaida',
  commendation: 'Pongezi / Mfano Bora',
  reminder: 'Kikumbusho Cha Kwanza',
  warning: 'Onyo Rasmi',
  allowance_review: 'Posho Ijadiliwe / Isimamishwe',
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

function extractMonthKeyFromTimestampOrIso(ts: unknown, fallbackIso?: string): string {
  if (typeof fallbackIso === 'string' && /^\d{4}-\d{2}/.test(fallbackIso)) {
    return fallbackIso.slice(0, 7);
  }
  if (!ts) return '';
  try {
    if (typeof ts === 'string' && /^\d{4}-\d{2}/.test(ts)) {
      return ts.slice(0, 7);
    }
    if (
      typeof ts === 'object' &&
      ts !== null &&
      'toDate' in ts &&
      typeof (ts as { toDate: () => Date }).toDate === 'function'
    ) {
      const d = (ts as { toDate: () => Date }).toDate();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    }
    if (
      typeof ts === 'object' &&
      ts !== null &&
      'seconds' in ts &&
      typeof (ts as { seconds: number }).seconds === 'number'
    ) {
      const d = new Date((ts as { seconds: number }).seconds * 1000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    }
  } catch {
    return '';
  }
  return '';
}

function extractDateKeyFromTimestamp(ts: unknown): string {
  if (!ts) return '';
  try {
    if (typeof ts === 'string' && /^\d{4}-\d{2}-\d{2}/.test(ts)) {
      return ts.slice(0, 10);
    }
    if (
      typeof ts === 'object' &&
      ts !== null &&
      'toDate' in ts &&
      typeof (ts as { toDate: () => Date }).toDate === 'function'
    ) {
      const d = (ts as { toDate: () => Date }).toDate();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate(),
      ).padStart(2, '0')}`;
    }
    if (
      typeof ts === 'object' &&
      ts !== null &&
      'seconds' in ts &&
      typeof (ts as { seconds: number }).seconds === 'number'
    ) {
      const d = new Date((ts as { seconds: number }).seconds * 1000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate(),
      ).padStart(2, '0')}`;
    }
  } catch {
    return '';
  }
  return '';
}

function daysBetweenIso(fromIso: string, toIso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromIso) || !/^\d{4}-\d{2}-\d{2}$/.test(toIso)) {
    return null;
  }
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.max(0, Math.round((toMs - fromMs) / 86_400_000));
}

function normalizeText(s: string | undefined): string {
  return (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildLeaderMatcher(leaders: LeaderProfile[], emailBindings: EmailBinding[]) {
  const emailToLeaderId = new Map<string, string>();
  for (const b of emailBindings) {
    if (b.active && b.emailLower && b.leaderId) {
      emailToLeaderId.set(b.emailLower.trim().toLowerCase(), b.leaderId);
    }
  }
  const nameToLeaderId = new Map<string, string>();
  for (const l of leaders) {
    nameToLeaderId.set(normalizeText(l.fullName), l.id);
  }

  return (opts: {
    email?: string;
    name?: string;
    officeId?: OfficeId;
  }): string | null => {
    const emailKey = (opts.email || '').trim().toLowerCase();
    if (emailKey && emailToLeaderId.has(emailKey)) {
      return emailToLeaderId.get(emailKey) || null;
    }
    const cleanName = normalizeText(opts.name);
    if (!cleanName) return null;
    if (nameToLeaderId.has(cleanName)) {
      return nameToLeaderId.get(cleanName) || null;
    }
    // Partial match scoped to the same office first (for co-leaders sharing similar names)
    const candidates = opts.officeId
      ? leaders.filter((l) => l.officeId === opts.officeId)
      : leaders;
    for (const l of candidates) {
      const ln = normalizeText(l.fullName);
      if (ln.includes(cleanName) || cleanName.includes(ln)) {
        return l.id;
      }
      const firstToken = ln.split(' ')[0];
      if (firstToken && firstToken.length >= 4 && cleanName.includes(firstToken)) {
        return l.id;
      }
    }
    return null;
  };
}

export function getAllowanceBand(score: number): {
  bandId: AllowanceBandId;
  gradeLabel: string;
  statusLabel: string;
  allowanceRecommendation: string;
} {
  if (score >= 80) {
    return {
      bandId: 'A',
      gradeLabel: 'A · Bora Sana',
      statusLabel: 'Kazi Nzuri Sana',
      allowanceRecommendation: 'Anastahili 100% ya Posho (Mfano wa Kuigwa)',
    };
  }
  if (score >= 60) {
    return {
      bandId: 'B',
      gradeLabel: 'B · Nzuri',
      statusLabel: 'Inaridhisha',
      allowanceRecommendation: 'Anastahili Posho Kamili — Aendelee na Kasi',
    };
  }
  if (score >= 40) {
    return {
      bandId: 'C',
      gradeLabel: 'C · Wastani',
      statusLabel: 'Inahitaji Msukumo',
      allowanceRecommendation: 'Apewe Onyo / Kikao cha Ufuatiliaji Kabla ya Posho',
    };
  }
  return {
    bandId: 'D',
    gradeLabel: 'D · Hafifu',
    statusLabel: 'Amelala / Hajaonekana',
    allowanceRecommendation: 'Simamisha / Punguza Posho Hadi Atoe Maelezo',
  };
}

function computeRequiredDaysCount(
  monthKey: string,
  trackingStartDateKey?: string,
  cutoffDateKey?: string,
): number {
  const today = getTodayIso();
  const [y, m] = monthKey.split('-').map(Number);
  const lastDayOfMonth = new Date(y, m, 0).getDate();
  const defaultStart = `${monthKey}-01`;
  const defaultCutoff = `${monthKey}-${String(Math.min(24, lastDayOfMonth)).padStart(2, '0')}`;

  const startIso =
    trackingStartDateKey && trackingStartDateKey.startsWith(monthKey)
      ? trackingStartDateKey
      : defaultStart;
  let endIso =
    cutoffDateKey && cutoffDateKey.startsWith(monthKey) ? cutoffDateKey : defaultCutoff;
  if (monthKey === today.slice(0, 7) && today < endIso) {
    endIso = today;
  }
  if (endIso < startIso) return 1;
  const startDay = Number(startIso.slice(8, 10));
  const endDay = Number(endIso.slice(8, 10));
  return Math.max(1, endDay - startDay + 1);
}

export function computeLeaderPerformance(
  input: ComputePerformanceInput,
): PerformanceEvaluationResult {
  const {
    monthKey,
    trackingStartDateKey,
    cutoffDateKey,
    offices,
    leaders,
    emailBindings,
    activityLogs,
    monthlyReports,
    directives,
    officialAnnouncements,
    meetings,
    evaluations,
  } = input;

  const today = getTodayIso();
  const monthLabelSw = formatMonthLabelSw(monthKey);
  const requiredDaysCount = computeRequiredDaysCount(
    monthKey,
    trackingStartDateKey,
    cutoffDateKey,
  );
  const matchLeader = buildLeaderMatcher(leaders, emailBindings);

  const orderedOffices = [...offices].sort((a, b) => a.order - b.order);
  const activeLeaders = [...leaders]
    .filter((l) => l.active)
    .sort((a, b) => a.order - b.order);

  // Per-leader accumulators
  const leaderStats = new Map<
    string,
    {
      ownActiveLogs: number;
      ownNoActivityLogs: number;
      directivesCreated: number;
      crSharesExecuted: number;
      announcementsCreated: number;
      meetingsCreated: number;
      submittedOfficeReport: boolean;
      lastActiveDateKey: string;
    }
  >();

  for (const l of activeLeaders) {
    leaderStats.set(l.id, {
      ownActiveLogs: 0,
      ownNoActivityLogs: 0,
      directivesCreated: 0,
      crSharesExecuted: 0,
      announcementsCreated: 0,
      meetingsCreated: 0,
      submittedOfficeReport: false,
      lastActiveDateKey: '',
    });
  }

  const updateLastDate = (leaderId: string, dateKey: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    const st = leaderStats.get(leaderId);
    if (!st) return;
    if (!st.lastActiveDateKey || dateKey > st.lastActiveDateKey) {
      st.lastActiveDateKey = dateKey;
    }
  };

  // Per-office accumulators
  const officeCounts = new Map<
    OfficeId,
    {
      activeLogs: number;
      noActivityLogs: number;
      directivesCount: number;
      crSharesCount: number;
      announcementsCount: number;
      meetingsCount: number;
      reportStatus: OfficePerformanceSummaryItem['reportStatus'];
    }
  >();

  for (const o of orderedOffices) {
    officeCounts.set(o.id, {
      activeLogs: 0,
      noActivityLogs: 0,
      directivesCount: 0,
      crSharesCount: 0,
      announcementsCount: 0,
      meetingsCount: 0,
      reportStatus: 'not_submitted',
    });
  }

  // 1) Activity logs for monthKey
  for (const log of activityLogs) {
    if (log.monthKey !== monthKey) continue;
    const oc = officeCounts.get(log.officeId);
    if (oc) {
      if (log.isNoActivity) oc.noActivityLogs += 1;
      else oc.activeLogs += 1;
    }
    const lid = matchLeader({
      email: log.createdByEmail,
      name: log.createdByName,
      officeId: log.officeId,
    });
    if (lid && leaderStats.has(lid)) {
      const st = leaderStats.get(lid)!;
      if (log.isNoActivity) st.ownNoActivityLogs += 1;
      else st.ownActiveLogs += 1;
      updateLastDate(lid, log.dateKey);
    }
  }

  // 2) Monthly reports for monthKey
  for (const rep of monthlyReports) {
    if (rep.monthKey !== monthKey) continue;
    const oc = officeCounts.get(rep.officeId);
    if (oc) {
      if (rep.status === 'merged') {
        oc.reportStatus = 'merged';
      } else if (rep.status === 'submitted') {
        oc.reportStatus = rep.submittedOnTime === false ? 'submitted_late' : 'submitted_on_time';
      } else {
        oc.reportStatus = 'draft';
      }
    }
    if (rep.status === 'submitted' || rep.status === 'merged') {
      const lid = matchLeader({
        email: rep.submittedByEmail,
        name: rep.submittedByName,
        officeId: rep.officeId,
      });
      if (lid && leaderStats.has(lid)) {
        leaderStats.get(lid)!.submittedOfficeReport = true;
        updateLastDate(lid, extractDateKeyFromTimestamp(rep.submittedAtIso || rep.updatedAt));
      }
    }
  }

  // 3) Directives & CR WhatsApp shares in monthKey
  for (const dir of directives) {
    const dMonth = extractMonthKeyFromTimestampOrIso(dir.createdAt || dir.updatedAt);
    const matchesMonth = !dMonth || dMonth === monthKey;
    if (matchesMonth) {
      const oc = officeCounts.get(dir.createdByOfficeId as OfficeId);
      if (oc) oc.directivesCount += 1;
      const lid = matchLeader({
        email: dir.createdByEmail,
        name: dir.createdByName,
        officeId: dir.createdByOfficeId as OfficeId,
      });
      if (lid && leaderStats.has(lid)) {
        leaderStats.get(lid)!.directivesCreated += 1;
        updateLastDate(lid, extractDateKeyFromTimestamp(dir.createdAt || dir.updatedAt));
      }
    }
    const sharePairs: Array<[boolean, string | undefined, string | undefined]> = [
      [dir.waYear1Shared, dir.waYear1SharedBy, dir.waYear1SharedAt],
      [dir.waYear2Shared, dir.waYear2SharedBy, dir.waYear2SharedAt],
      [dir.waYear3Shared, dir.waYear3SharedBy, dir.waYear3SharedAt],
    ];
    for (const [shared, byName, atIso] of sharePairs) {
      if (!shared || !byName) continue;
      const sMonth = extractMonthKeyFromTimestampOrIso(atIso, atIso);
      if (sMonth && sMonth !== monthKey) continue;
      const lid = matchLeader({ name: byName });
      if (lid && leaderStats.has(lid)) {
        leaderStats.get(lid)!.crSharesExecuted += 1;
        const lObj = activeLeaders.find((x) => x.id === lid);
        if (lObj) {
          const oc = officeCounts.get(lObj.officeId);
          if (oc) oc.crSharesCount += 1;
        }
        updateLastDate(lid, extractDateKeyFromTimestamp(atIso));
      }
    }
  }

  // 4) Official Studio announcements in monthKey
  for (const ann of officialAnnouncements) {
    const aMonth = extractMonthKeyFromTimestampOrIso(ann.createdAt || ann.updatedAt);
    if (aMonth && aMonth !== monthKey) continue;
    const oc = officeCounts.get(ann.officeId);
    if (oc) oc.announcementsCount += 1;
    const lid = matchLeader({
      email: ann.createdByEmail,
      name: ann.createdByName,
      officeId: ann.officeId,
    });
    if (lid && leaderStats.has(lid)) {
      leaderStats.get(lid)!.announcementsCreated += 1;
      updateLastDate(lid, extractDateKeyFromTimestamp(ann.createdAt || ann.updatedAt));
    }
  }

  // 5) Meetings in monthKey
  for (const mtg of meetings) {
    const mMonth = (mtg.meetingDate || '').slice(0, 7);
    if (mMonth !== monthKey) continue;
    const oc = officeCounts.get(mtg.officeId);
    if (oc) oc.meetingsCount += 1;
    const lid = matchLeader({
      email: mtg.createdByEmail,
      name: mtg.createdByName,
      officeId: mtg.officeId,
    });
    if (lid && leaderStats.has(lid)) {
      leaderStats.get(lid)!.meetingsCreated += 1;
      updateLastDate(lid, mtg.meetingDate);
    }
  }

  // Build office groups & compute individual scores
  const officeGroups: OfficePerformanceGroup[] = [];
  const allLeaderMetrics: LeaderPerformanceMetric[] = [];

  for (const office of orderedOffices) {
    const oLeaders = activeLeaders.filter((l) => l.officeId === office.id);
    const oc = officeCounts.get(office.id)!;

    const leaderRawActions = oLeaders.map((l) => {
      const st = leaderStats.get(l.id)!;
      const totalOwnActions =
        st.ownActiveLogs +
        st.ownNoActivityLogs * 0.35 +
        st.directivesCreated * 1.5 +
        st.crSharesExecuted +
        st.announcementsCreated * 1.5 +
        st.meetingsCreated * 2 +
        (st.submittedOfficeReport ? 2 : 0);
      return { leader: l, st, totalOwnActions };
    });

    const officeTotalActions = leaderRawActions.reduce(
      (sum, item) => sum + item.totalOwnActions,
      0,
    );

    const officeLoggedTotal = oc.activeLogs + oc.noActivityLogs;
    const officeCoverageRatio = clamp(officeLoggedTotal / requiredDaysCount, 0, 1);

    let hasImbalance = false;
    let carryingLeaderName = '';
    let laggingLeaderName = '';

    const metricsForOffice: LeaderPerformanceMetric[] = leaderRawActions.map(
      ({ leader, st, totalOwnActions }) => {
        const sharePctInOffice =
          officeTotalActions > 0
            ? Math.round((totalOwnActions / officeTotalActions) * 100)
            : oLeaders.length > 0
              ? 0
              : 0;

        let balanceFlag: BalanceRoleFlag = 'solo';
        if (oLeaders.length >= 2) {
          if (officeTotalActions < 1) {
            balanceFlag = 'inactive_office';
          } else if (sharePctInOffice >= 75) {
            balanceFlag = 'carrying';
            hasImbalance = true;
            carryingLeaderName = leader.fullName;
          } else if (sharePctInOffice <= 25) {
            balanceFlag = 'free_riding';
            hasImbalance = true;
            laggingLeaderName = leader.fullName;
          } else {
            balanceFlag = 'balanced';
          }
        }

        // Pillar 1: Daily Logs (max 35 pts)
        const ownActivePts = Math.min(25, st.ownActiveLogs * 5);
        const ownNoActPts = Math.min(5, Math.round(st.ownNoActivityLogs * 1.5));
        const officeCovPts = Math.round(officeCoverageRatio * 5);
        const dailyScore = Math.min(35, ownActivePts + ownNoActPts + officeCovPts);

        // Pillar 2: Monthly Report Timeliness & Submission (max 20 pts)
        let reportBasePts = 0;
        if (oc.reportStatus === 'submitted_on_time' || oc.reportStatus === 'merged') {
          reportBasePts = 12;
        } else if (oc.reportStatus === 'submitted_late') {
          reportBasePts = 6;
        }
        let reportSubmitCredit = 0;
        if (st.submittedOfficeReport) {
          reportSubmitCredit = 8;
        } else if (
          (oc.reportStatus === 'submitted_on_time' ||
            oc.reportStatus === 'submitted_late' ||
            oc.reportStatus === 'merged') &&
          st.ownActiveLogs + st.directivesCreated + st.announcementsCreated >= 2
        ) {
          reportSubmitCredit = 4;
        }
        const reportScore = Math.min(20, reportBasePts + reportSubmitCredit);

        // Pillar 3: Directives, CR Sharing & Studio Announcements (max 20 pts)
        const dirPts = Math.min(8, st.directivesCreated * 4);
        const crPts = Math.min(6, st.crSharesExecuted * 3);
        const annPts = Math.min(6, st.announcementsCreated * 4);
        const commsScore = Math.min(20, dirPts + crPts + annPts);

        // Pillar 4: Meetings & Coordination (max 10 pts)
        const meetingsScore = Math.min(10, st.meetingsCreated * 5);

        // Pillar 5: Co-Leader Fairness / Anti-Free-Riding Share (max 15 pts)
        let balanceScore = 0;
        if (oLeaders.length === 1) {
          balanceScore = Math.min(15, Math.round((totalOwnActions / 4) * 15));
        } else if (officeTotalActions > 0) {
          if (sharePctInOffice >= 35) balanceScore = 15;
          else balanceScore = Math.round((sharePctInOffice / 35) * 15);
        }

        const systemScore = clamp(
          dailyScore + reportScore + commsScore + meetingsScore + balanceScore,
          0,
          100,
        );

        const evalKey = `${monthKey}__${leader.id}`;
        const savedEval = evaluations[evalKey];
        const offlineBonusPts = clamp(savedEval?.offlineBonusPts ?? 0, -10, 15);
        const finalScore = clamp(systemScore + offlineBonusPts, 0, 100);
        const band = getAllowanceBand(finalScore);

        const refDate =
          monthKey === today.slice(0, 7)
            ? today
            : cutoffDateKey && cutoffDateKey.startsWith(monthKey)
              ? cutoffDateKey
              : today;
        const daysSinceLastActive = st.lastActiveDateKey
          ? daysBetweenIso(st.lastActiveDateKey, refDate)
          : null;

        const metric: LeaderPerformanceMetric = {
          leader,
          office,
          officeLeaderCount: oLeaders.length,
          ownActiveLogs: st.ownActiveLogs,
          ownNoActivityLogs: st.ownNoActivityLogs,
          officeActiveLogs: oc.activeLogs,
          officeNoActivityLogs: oc.noActivityLogs,
          requiredDaysCount,
          directivesCreated: st.directivesCreated,
          crSharesExecuted: st.crSharesExecuted,
          announcementsCreated: st.announcementsCreated,
          meetingsCreated: st.meetingsCreated,
          submittedOfficeReport: st.submittedOfficeReport,
          officeReportStatus: oc.reportStatus,
          totalOwnActions: Math.round(totalOwnActions * 10) / 10,
          officeTotalActions: Math.round(officeTotalActions * 10) / 10,
          sharePctInOffice,
          balanceFlag,
          lastActiveDateKey: st.lastActiveDateKey,
          daysSinceLastActive,
          dailyScore,
          reportScore,
          commsScore,
          meetingsScore,
          balanceScore,
          systemScore,
          offlineBonusPts,
          finalScore,
          bandId: band.bandId,
          gradeLabel: band.gradeLabel,
          allowanceRecommendation: band.allowanceRecommendation,
          warningStatus: savedEval?.warningStatus || 'none',
          adminNote: savedEval?.adminNote || '',
        };

        allLeaderMetrics.push(metric);
        return metric;
      },
    );

    const avgOfficeScore =
      metricsForOffice.length > 0
        ? Math.round(
            metricsForOffice.reduce((sum, m) => sum + m.finalScore, 0) /
              metricsForOffice.length,
          )
        : 0;
    const officeBand = getAllowanceBand(avgOfficeScore);

    const summary: OfficePerformanceSummaryItem = {
      officeId: office.id,
      officeName: office.name,
      shortName: office.shortName,
      order: office.order,
      leaderCount: oLeaders.length,
      activeDaysLogged: oc.activeLogs,
      noActivityDays: oc.noActivityLogs,
      totalRequiredDays: requiredDaysCount,
      reportStatus: oc.reportStatus,
      directivesCount: oc.directivesCount,
      crSharesCount: oc.crSharesCount,
      announcementsCount: oc.announcementsCount,
      meetingsCount: oc.meetingsCount,
      officeScore: avgOfficeScore,
      gradeLabel: officeBand.gradeLabel,
      statusLabel: officeBand.statusLabel,
      hasImbalance,
    };

    officeGroups.push({
      office,
      leaders: metricsForOffice,
      summary,
      carryingLeaderName,
      laggingLeaderName,
    });
  }

  // Stats exclude Katibu Mkuu Mtendaji (Admin) so the allowance matrix reflects the 12 peer leaders cleanly
  const peerMetrics = allLeaderMetrics.filter((m) => !m.leader.isAdminRole && m.leader.id !== 'michael_jibulika');
  const averageScore =
    peerMetrics.length > 0
      ? Math.round(peerMetrics.reduce((s, m) => s + m.finalScore, 0) / peerMetrics.length)
      : 0;

  return {
    monthKey,
    monthLabelSw,
    requiredDaysCount,
    leaderMetrics: allLeaderMetrics,
    officeGroups,
    officeSummaries: officeGroups.map((g) => g.summary),
    stats: {
      evaluatedLeadersCount: peerMetrics.length,
      averageScore,
      bandACount: peerMetrics.filter((m) => m.bandId === 'A').length,
      bandBCount: peerMetrics.filter((m) => m.bandId === 'B').length,
      bandCCount: peerMetrics.filter((m) => m.bandId === 'C').length,
      bandDCount: peerMetrics.filter((m) => m.bandId === 'D').length,
      imbalancedOfficesCount: officeGroups.filter((g) => g.summary.hasImbalance).length,
      silentLeadersCount: peerMetrics.filter((m) => m.totalOwnActions === 0).length,
    },
  };
}

export function buildPerformanceCoachingWhatsAppMessage(
  metric: LeaderPerformanceMetric,
  monthLabelSw: string,
  portalUrl: string,
): string {
  const imbalanceLine =
    metric.balanceFlag === 'free_riding'
      ? `\n*Kumbuka:* Kwenye sekretarieti yenu mchango wako unaonekana kuwa *${metric.sharePctInOffice}%* pekee ukilinganishwa na mwenzako. Ni muhimu tugawane majukumu kwa usawa ili kiongozi mmoja asitegewe mzigo wote.`
      : '';

  return [
    `Habari Mheshimiwa *${metric.leader.fullName}* (${metric.leader.title}),`,
    '',
    `Kwa heshima kubwa, Ofisi ya Katibu Mkuu Mtendaji (UDOSO — CNMS) inakupa mrejesho wa tathmini ya utendaji kazi wako kwa mwezi *${monthLabelSw}*.`,
    '',
    `• *Alama ya Utendaji:* *${metric.finalScore}/100* (${metric.gradeLabel})`,
    `• *Kumbukumbu Ulizojaza:* Siku ${metric.ownActiveLogs} zenye shughuli (${metric.ownNoActivityLogs} bila shughuli)`,
    `• *Matangazo / CR Sharing:* ${metric.directivesCreated} matangazo · ${metric.crSharesExecuted} CR shares · ${metric.announcementsCreated} Studio`,
    `• *Vikao Ulivyoandaa:* ${metric.meetingsCreated}`,
    imbalanceLine,
    '',
    `Tunaelewa kabisa kuwa sote ni wanafunzi wenye ratiba ngumu ya masomo, hata hivyo majukumu ya uongozi yanahitaji uwajibikaji wa pamoja ili tathmini na posho za mwisho wa mwezi ziwe za haki kwa kila mmoja.`,
    '',
    `Tafadhali ingia kwenye mfumo (${portalUrl}) na uendelee kutekeleza majukumu yako. Kama kuna changamoto ya kiafya, mitihani au kazi za nje ya mtandao unazofanya, tafadhali nijulishe mapema ili zizingatiwe kwenye tathmini.`,
    '',
    'Tunathamini sana ushirikiano wako.',
    '_Ofisi ya Katibu Mkuu Mtendaji — UDOSO CNMS_',
  ]
    .filter(Boolean)
    .join('\n');
}
