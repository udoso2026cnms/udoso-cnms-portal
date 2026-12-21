import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Info,
  Pencil,
  RefreshCw,
  Send,
  Share2,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { formatMonthLabelSw } from '../data/cnmsConstants';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { exportPerformanceReportToDocx } from '../lib/performanceDocxExport';
import {
  WARNING_STATUS_LABELS,
  buildPerformanceCoachingWhatsAppMessage,
  computeLeaderPerformance,
  type AllowanceBandId,
  type LeaderPerformanceMetric,
} from '../lib/performanceEngine';
import { resolvePublicPortalBaseUrl } from '../lib/portalUrl';
import { buildWhatsAppSendTextUrl } from '../lib/whatsappDispatch';
import type {
  DailyActivityLog,
  DirectiveAnnouncement,
  LeaderEvaluationDoc,
  LeaderEvaluationWarningStatus,
  MeetingDoc,
  MonthlyReport,
  OfficePerformanceSnapshotDoc,
  OfficialAnnouncementDoc,
  ReportMonthSettings,
} from '../types/udoso';

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getBandBadgeClasses(bandId: AllowanceBandId): string {
  switch (bandId) {
    case 'A':
      return 'bg-emerald-100 text-emerald-900 border-emerald-300';
    case 'B':
      return 'bg-blue-100 text-blue-900 border-blue-300';
    case 'C':
      return 'bg-amber-100 text-amber-950 border-amber-300';
    case 'D':
    default:
      return 'bg-red-100 text-red-900 border-red-300';
  }
}

function getBarColor(bandId: AllowanceBandId): string {
  switch (bandId) {
    case 'A':
      return 'bg-emerald-600';
    case 'B':
      return 'bg-blue-600';
    case 'C':
      return 'bg-amber-500';
    case 'D':
    default:
      return 'bg-red-600';
  }
}

function reportStatusLabel(
  status: 'not_submitted' | 'draft' | 'submitted_on_time' | 'submitted_late' | 'merged',
): string {
  if (status === 'submitted_on_time' || status === 'merged') return 'Imewasilishwa Kwa Wakati';
  if (status === 'submitted_late') return 'Imewasilishwa Kwa Kuchelewa';
  if (status === 'draft') return 'Rasimu';
  return 'Haijawasilishwa';
}

export const PerformanceEvaluationView: React.FC = () => {
  const {
    firebaseUser,
    userAccount,
    branding,
    offices,
    leaders,
    leaderSignatures,
    emailBindings,
    effectiveOfficeId,
    isAdmin,
  } = useAuth();

  const [monthKey, setMonthKey] = useState<string>(getCurrentMonthKey);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const [activityLogs, setActivityLogs] = useState<DailyActivityLog[]>([]);
  const [monthlyReports, setMonthlyReports] = useState<MonthlyReport[]>([]);
  const [directives, setDirectives] = useState<DirectiveAnnouncement[]>([]);
  const [announcements, setAnnouncements] = useState<OfficialAnnouncementDoc[]>([]);
  const [meetings, setMeetings] = useState<MeetingDoc[]>([]);
  const [reportSettings, setReportSettings] = useState<ReportMonthSettings | null>(null);
  const [evaluations, setEvaluations] = useState<Record<string, LeaderEvaluationDoc>>({});
  const [publishedSnapshot, setPublishedSnapshot] =
    useState<OfficePerformanceSnapshotDoc | null>(null);

  const [showAdvice, setShowAdvice] = useState<boolean>(false);
  const [filterMode, setFilterMode] = useState<'all' | 'imbalance' | 'low' | 'top'>('all');
  const [showGavanaInAdmin, setShowGavanaInAdmin] = useState<boolean>(true);
  const [publishing, setPublishing] = useState<boolean>(false);
  const [exportingDocx, setExportingDocx] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Admin inline/modal editor for a leader's offline bonus & note
  const [editingMetric, setEditingMetric] = useState<LeaderPerformanceMetric | null>(null);
  const [bonusInput, setBonusInput] = useState<number>(0);
  const [warningInput, setWarningInput] = useState<LeaderEvaluationWarningStatus>('none');
  const [noteInput, setNoteInput] = useState<string>('');
  const [savingEval, setSavingEval] = useState<boolean>(false);

  const monthLabelSw = useMemo(() => formatMonthLabelSw(monthKey), [monthKey]);
  const portalUrl = useMemo(
    () => resolvePublicPortalBaseUrl(branding.publicPortalUrl),
    [branding.publicPortalUrl],
  );

  const loadData = useCallback(async () => {
    if (!firebaseUser || !userAccount?.active) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const emailLower = userAccount.emailLower;

      const logQ = isAdmin
        ? query(collection(db, 'activityLogs'), where('monthKey', '==', monthKey), limit(400))
        : query(
            collection(db, 'activityLogs'),
            where('allowedEmails', 'array-contains', emailLower),
            limit(200),
          );

      const repQ = isAdmin
        ? query(collection(db, 'monthlyReports'), where('monthKey', '==', monthKey), limit(30))
        : query(
            collection(db, 'monthlyReports'),
            where('allowedEmails', 'array-contains', emailLower),
            limit(30),
          );

      const dirQ = isAdmin
        ? query(collection(db, 'directives'), limit(200))
        : query(
            collection(db, 'directives'),
            where('allowedEmails', 'array-contains', emailLower),
            limit(120),
          );

      const annQ = isAdmin
        ? query(collection(db, 'officialAnnouncements'), limit(200))
        : query(
            collection(db, 'officialAnnouncements'),
            where('allowedEmails', 'array-contains', emailLower),
            limit(120),
          );

      const mtgQ = isAdmin
        ? query(collection(db, 'meetings'), limit(150))
        : query(
            collection(db, 'meetings'),
            where('allowedEmails', 'array-contains', emailLower),
            limit(100),
          );

      const evalQ = isAdmin
        ? query(
            collection(db, 'leaderEvaluations'),
            where('monthKey', '==', monthKey),
            limit(40),
          )
        : query(
            collection(db, 'leaderEvaluations'),
            where('leaderId', '==', userAccount.leaderId),
            limit(20),
          );

      const [logSnap, repSnap, dirSnap, annSnap, mtgSnap, evalSnap, settingsSnap, snapDoc] =
        await Promise.all([
          getDocs(logQ),
          getDocs(repQ),
          getDocs(dirQ),
          getDocs(annQ),
          getDocs(mtgQ),
          getDocs(evalQ),
          getDoc(doc(db, 'reportSettings', monthKey)),
          getDoc(doc(db, 'officePerformanceSnapshots', monthKey)),
        ]);

      setActivityLogs(logSnap.docs.map((d) => d.data() as DailyActivityLog));
      setMonthlyReports(repSnap.docs.map((d) => d.data() as MonthlyReport));
      setDirectives(dirSnap.docs.map((d) => d.data() as DirectiveAnnouncement));
      setAnnouncements(annSnap.docs.map((d) => d.data() as OfficialAnnouncementDoc));
      setMeetings(mtgSnap.docs.map((d) => d.data() as MeetingDoc));
      setReportSettings(settingsSnap.exists() ? (settingsSnap.data() as ReportMonthSettings) : null);
      setPublishedSnapshot(
        snapDoc.exists() ? (snapDoc.data() as OfficePerformanceSnapshotDoc) : null,
      );

      const evalMap: Record<string, LeaderEvaluationDoc> = {};
      evalSnap.docs.forEach((d) => {
        const data = d.data() as LeaderEvaluationDoc;
        if (data.monthKey === monthKey) {
          evalMap[data.id] = data;
        }
      });
      setEvaluations(evalMap);
    } catch (err) {
      console.error('Failed to load performance evaluation data:', err);
      setErrorMsg('Imeshindikana kupakia takwimu za tathmini. Tafadhali jaribu tena.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, userAccount, isAdmin, monthKey]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  const result = useMemo(
    () =>
      computeLeaderPerformance({
        monthKey,
        trackingStartDateKey: reportSettings?.trackingStartDate || '',
        cutoffDateKey: reportSettings?.recordDeadlineIso
          ? reportSettings.recordDeadlineIso.slice(0, 10)
          : '',
        offices,
        leaders,
        emailBindings,
        activityLogs,
        monthlyReports,
        directives,
        officialAnnouncements: announcements,
        meetings,
        evaluations,
      }),
    [
      monthKey,
      reportSettings,
      offices,
      leaders,
      emailBindings,
      activityLogs,
      monthlyReports,
      directives,
      announcements,
      meetings,
      evaluations,
    ],
  );

  const visibleLeaderMetrics = useMemo(() => {
    let list = result.leaderMetrics;
    if (!showGavanaInAdmin) {
      list = list.filter((m) => m.office.id !== 'ofisi_ya_gavana');
    }
    if (filterMode === 'imbalance') {
      list = list.filter(
        (m) => m.balanceFlag === 'carrying' || m.balanceFlag === 'free_riding',
      );
    } else if (filterMode === 'low') {
      list = list.filter((m) => m.finalScore < 60);
    } else if (filterMode === 'top') {
      list = list.filter((m) => m.finalScore >= 80);
    }
    return [...list].sort((a, b) => a.finalScore - b.finalScore);
  }, [result.leaderMetrics, showGavanaInAdmin, filterMode]);

  const myOfficeGroup = useMemo(
    () => result.officeGroups.find((g) => g.office.id === effectiveOfficeId) || null,
    [result.officeGroups, effectiveOfficeId],
  );

  const myMetric = useMemo(
    () =>
      result.leaderMetrics.find((m) => m.leader.id === userAccount?.leaderId) || null,
    [result.leaderMetrics, userAccount?.leaderId],
  );

  const handleOpenEdit = (m: LeaderPerformanceMetric) => {
    setEditingMetric(m);
    setBonusInput(m.offlineBonusPts);
    setWarningInput(m.warningStatus);
    setNoteInput(m.adminNote);
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMetric || !firebaseUser || !isAdmin) return;
    setSavingEval(true);
    setErrorMsg(null);
    setFeedback(null);
    const evalId = `${monthKey}__${editingMetric.leader.id}`;
    const safeBonus = Math.max(-10, Math.min(15, Math.round(Number(bonusInput) || 0)));
    const safeNote = noteInput.trim().slice(0, 600);
    try {
      await setDoc(doc(db, 'leaderEvaluations', evalId), {
        id: evalId,
        monthKey,
        leaderId: editingMetric.leader.id,
        officeId: editingMetric.office.id,
        offlineBonusPts: safeBonus,
        warningStatus: warningInput,
        adminNote: safeNote,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      setEvaluations((prev) => ({
        ...prev,
        [evalId]: {
          id: evalId,
          monthKey,
          leaderId: editingMetric.leader.id,
          officeId: editingMetric.office.id,
          offlineBonusPts: safeBonus,
          warningStatus: warningInput,
          adminNote: safeNote,
          updatedByUid: firebaseUser.uid,
        },
      }));
      setFeedback(`Tathmini ya ${editingMetric.leader.fullName} imehifadhiwa!`);
      setEditingMetric(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `leaderEvaluations/${evalId}`);
    } finally {
      setSavingEval(false);
    }
  };

  const handlePublishSnapshotToAllOffices = async () => {
    if (!firebaseUser || !userAccount || !isAdmin) return;
    setPublishing(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const nowIso = new Date().toISOString();
      const payload: OfficePerformanceSnapshotDoc = {
        id: monthKey,
        monthKey,
        monthLabelSw,
        isPublished: true,
        publishedByUid: firebaseUser.uid,
        publishedByName: userAccount.fullName,
        offices: result.officeSummaries,
        publishedAtIso: nowIso,
      };
      await setDoc(doc(db, 'officePerformanceSnapshots', monthKey), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      setPublishedSnapshot(payload);
      setFeedback(
        `Muhtasari wa utendaji wa ofisi zote 8 (${monthLabelSw}) umechapishwa kwa ofisi zote! (Majina na alama binafsi za viongozi zinabaki siri kwako pekee.)`,
      );
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `officePerformanceSnapshots/${monthKey}`,
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleExportDocx = async () => {
    if (!userAccount) return;
    setExportingDocx(true);
    setErrorMsg(null);
    try {
      await exportPerformanceReportToDocx(
        result,
        userAccount.fullName,
        branding.academicYear,
      );
      setFeedback(`Ripoti rasmi ya tathmini (${monthLabelSw}) imepakuliwa kama Word (.docx)!`);
    } catch (err) {
      console.error('Failed to export performance report:', err);
      setErrorMsg('Imeshindikana kupakua ripoti ya Word. Tafadhali jaribu tena.');
    } finally {
      setExportingDocx(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#0B1F3A] via-[#102A4F] to-[#1A3E72] text-white rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border border-blue-900/40 shadow-sm">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-amber-300">
            {isAdmin
              ? 'Usimamizi wa Uwajibikaji & Haki ya Posho · Katibu Mkuu Mtendaji'
              : 'Tathmini ya Utendaji & Ushirikiano wa Ofisi'}
          </p>
          <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight">
            Tathmini ya Utendaji Kazi — {monthLabelSw}
          </h1>
          <p className="text-xs text-blue-100/90 max-w-2xl leading-relaxed">
            {isAdmin
              ? 'Ona mchango halisi wa kila kiongozi mmoja mmoja, gundua ofisi zenye kutegeana kazi, na fanya maamuzi ya haki kuhusu posho za mwisho wa mwezi.'
              : 'Fuatilia mchango wako binafsi, uwiano wa kazi ndani ya ofisi yako, na maendeleo ya jumla ya ofisi zote 8 za UDOSO-CNMS.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            type="month"
            value={monthKey}
            onChange={(e) => {
              if (e.target.value) setMonthKey(e.target.value);
            }}
            className="px-3 py-2 text-xs font-mono-tabular font-semibold bg-white text-slate-900 rounded-xl border border-white/20"
          />
          <button
            type="button"
            onClick={() => setRefreshTick((n) => n + 1)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 rounded-xl border border-white/20 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sasisha
          </button>
        </div>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Professional Governance Advice & Rubric Accordion */}
      <div className="bg-white border border-blue-200 rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvice((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-blue-50/40 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-800 flex items-center justify-center shrink-0">
              <Info className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">
                Ushauri wa Kitaalamu &amp; Vigezo vya Haki (Alama 100 — Bila Kutegeana)
              </p>
              <p className="text-[11px] text-slate-600">
                Namna mfumo unavyopima kazi kwa haki hata kwa viongozi wanaosoma masomo magumu.
              </p>
            </div>
          </div>
          {showAdvice ? (
            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
          )}
        </button>

        {showAdvice && (
          <div className="px-5 pb-5 pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700 leading-relaxed">
            <div className="space-y-2">
              <p className="font-bold text-slate-900">Vigezo Rasmi vya Alama 100:</p>
              <ul className="space-y-1 list-disc pl-4">
                <li><b>Kumbukumbu za Kila Siku (35):</b> Kila shughuli unayoingiza mwenyewe inakupa alama; kuchagua <i>&quot;Hakuna kilichofanyika&quot;</i> siku za mitihani bado kunakupa alama ya uwajibikaji.</li>
                <li><b>Ripoti ya Mwezi (20):</b> Kuwasilisha kwa wakati (alama 12) + alama ya ziada (8) kwa anayewasilisha au anayeshiriki kikamilifu.</li>
                <li><b>Matangazo, CR Sharing &amp; Studio (20):</b> Kutuma matangazo kwa magroup ya Mwaka 1–3 na kuandaa barua/matangazo rasmi.</li>
                <li><b>Vikao &amp; Uratibu (10):</b> Kuandaa na kurekodi vikao kwenye mfumo.</li>
                <li><b>Uwiano Bila Kutegeana (15):</b> Kwenye ofisi ya viongozi wawili, ukibaki chini ya 35% ya kazi za ofisi, alama hii inapungua ili asiyejituma asipande mgongoni mwa mwenzake.</li>
              </ul>
            </div>
            <div className="space-y-2 bg-amber-50/70 border border-amber-200 rounded-xl p-3.5">
              <p className="font-bold text-amber-950">Ushauri kwa Katibu Mkuu Mtendaji (Sera ya Haki):</p>
              <ul className="space-y-1 list-disc pl-4 text-amber-950/90">
                <li><b>Kazi za Nje ya Mtandao:</b> Tumia marekebisho ya <b>(-10 hadi +15)</b> kumzingatia kiongozi anayetatua migogoro uso kwa uso au mwenye ruhusa ya mitihani/ugonjwa.</li>
                <li><b>Kanuni ya Wiki:</b> Pitia grafu ya kutegeana mara moja kila wiki — ukimkumbusha mapema kwa <b>Inbox WhatsApp</b>, tatizo linakwisha kabla ya siku ya posho.</li>
                <li><b>Uwazi bila Aibu:</b> Chapisha <i>Muhtasari wa Ofisi Zote 8</i> kwa wote ili kuleta ari ya kazi, lakini <b>alama za mtu mmoja mmoja zibaki siri yako na mhusika pekee</b>.</li>
                <li><b>Posho kwa Haki:</b> Daraja A &amp; B = posho kamili; Daraja C = onyo/mazungumzo; Daraja D = isimamishwe hadi atoe maelezo.</li>
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================ */}
      {/* REGULAR LEADER VIEW: Own Score + Office Balance + All 8 Offices */}
      {/* ================================================================ */}
      {!isAdmin && (
        <div className="space-y-5">
          {myMetric && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-blue-800">
                    Mchango Wako Binafsi · {myMetric.office.shortName}
                  </p>
                  <h2 className="text-lg font-display font-bold text-slate-900 mt-0.5">
                    {myMetric.leader.fullName} — {myMetric.finalScore}/100
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {myMetric.allowanceRecommendation}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center px-3 py-1.5 rounded-xl border text-xs font-bold ${getBandBadgeClasses(myMetric.bandId)}`}
                >
                  {myMetric.gradeLabel}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {[
                  { label: 'Kumbukumbu', val: myMetric.dailyScore, max: 35 },
                  { label: 'Ripoti ya Mwezi', val: myMetric.reportScore, max: 20 },
                  { label: 'Matangazo & CRs', val: myMetric.commsScore, max: 20 },
                  { label: 'Vikao', val: myMetric.meetingsScore, max: 10 },
                  { label: 'Uwiano wa Kazi', val: myMetric.balanceScore, max: 15 },
                ].map((p) => (
                  <div
                    key={p.label}
                    className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5"
                  >
                    <p className="text-[11px] font-medium text-slate-600">{p.label}</p>
                    <p className="text-base font-bold font-mono-tabular text-slate-900">
                      {p.val}/{p.max}
                    </p>
                    <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${getBarColor(myMetric.bandId)}`}
                        style={{ width: `${Math.min(100, Math.round((p.val / p.max) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {myMetric.officeLeaderCount >= 2 && myOfficeGroup && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-900">
                      Uwiano wa Mgawanyo wa Kazi Ndani ya {myOfficeGroup.office.shortName}
                    </span>
                    <span
                      className={`font-semibold ${
                        myOfficeGroup.summary.hasImbalance
                          ? 'text-amber-800'
                          : 'text-emerald-800'
                      }`}
                    >
                      {myOfficeGroup.summary.hasImbalance
                        ? '⚠️ Kazi hazijagawanywa sawa — shirikianeni!'
                        : '✓ Mgawanyo mzuri'}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {myOfficeGroup.leaders.map((m) => (
                      <div key={m.leader.id} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-800">
                            {m.leader.fullName}
                            {m.leader.id === userAccount?.leaderId ? ' (Wewe)' : ''}
                          </span>
                          <span className="font-mono-tabular text-slate-700">
                            {m.totalOwnActions} hatua ({m.sharePctInOffice}%)
                          </span>
                        </div>
                        <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              m.sharePctInOffice <= 25 ? 'bg-amber-500' : 'bg-blue-700'
                            }`}
                            style={{ width: `${m.sharePctInOffice}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(myMetric.offlineBonusPts !== 0 ||
                myMetric.adminNote ||
                myMetric.warningStatus !== 'none') && (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-950 space-y-1">
                  <p className="font-bold">
                    Mrejesho wa Katibu Mkuu Mtendaji:{' '}
                    {WARNING_STATUS_LABELS[myMetric.warningStatus]}
                    {myMetric.offlineBonusPts !== 0
                      ? ` (${myMetric.offlineBonusPts > 0 ? '+' : ''}${myMetric.offlineBonusPts} alama za kazi za nje/udhibiti)`
                      : ''}
                  </p>
                  {myMetric.adminNote && <p>{myMetric.adminNote}</p>}
                </div>
              )}
            </div>
          )}

          {/* Published Overview of ALL 8 Offices */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Muhtasari wa Utendaji wa Ofisi Zote 8 ({monthLabelSw})
              </h2>
              <p className="text-xs text-slate-600">
                {publishedSnapshot
                  ? `Umechapishwa na ${publishedSnapshot.publishedByName} · Kila ofisi inaona maendeleo ya jumla ya UDOSO-CNMS.`
                  : 'Katibu Mkuu Mtendaji bado hajachapisha muhtasari rasmi wa ofisi zote kwa mwezi huu.'}
              </p>
            </div>

            {publishedSnapshot && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                      <th className="text-left px-3 py-2 font-bold">Ofisi / Sekretarieti</th>
                      <th className="text-center px-3 py-2 font-bold">Siku Hai</th>
                      <th className="text-center px-3 py-2 font-bold">Ripoti</th>
                      <th className="text-center px-3 py-2 font-bold">Alama ya Ofisi</th>
                      <th className="text-center px-3 py-2 font-bold">Hali</th>
                    </tr>
                  </thead>
                  <tbody>
                    {publishedSnapshot.offices.map((o) => (
                      <tr
                        key={o.officeId}
                        className={`border-b border-slate-100 ${
                          o.officeId === effectiveOfficeId ? 'bg-blue-50/60' : ''
                        }`}
                      >
                        <td className="px-3 py-2.5 font-semibold text-slate-900">
                          {o.shortName}
                          {o.officeId === effectiveOfficeId ? ' (Ofisi Yako)' : ''}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono-tabular">
                          {o.activeDaysLogged}/{o.totalRequiredDays}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {reportStatusLabel(o.reportStatus)}
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold font-mono-tabular">
                          {o.officeScore}/100
                        </td>
                        <td className="px-3 py-2.5 text-center text-[11px] font-semibold">
                          {o.statusLabel}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* ADMIN (KATIBU MKUU MTENDAJI) FULL FAIRNESS & ALLOWANCE MATRIX     */}
      {/* ================================================================ */}
      {isAdmin && (
        <div className="space-y-5">
          {/* 4 Executive KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Wastani wa Utendaji</span>
                <TrendingUp className="w-4 h-4 text-blue-700" />
              </div>
              <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
                {result.stats.averageScore}/100
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Viongozi {result.stats.evaluatedLeadersCount} (ukiondoa Admin)
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Wanastahili Posho Kamili</span>
                <Award className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="text-2xl font-bold font-mono-tabular text-emerald-800 mt-1.5">
                {result.stats.bandACount + result.stats.bandBCount}/
                {result.stats.evaluatedLeadersCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Daraja A ({result.stats.bandACount}) · Daraja B ({result.stats.bandBCount})
              </p>
            </div>

            <div className="bg-white border border-amber-200 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-amber-800">
                <span>Ofisi Zenye Kutegeana</span>
                <Users className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-bold font-mono-tabular text-amber-900 mt-1.5">
                {result.stats.imbalancedOfficesCount}
              </p>
              <p className="text-[11px] text-amber-800/80 mt-0.5">
                Mgawanyo &gt;= 75% / &lt;= 25%
              </p>
            </div>

            <div className="bg-white border border-red-200 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-red-800">
                <span>Waliolala / Chini ya 60</span>
                <AlertTriangle className="w-4 h-4 text-red-600" />
              </div>
              <p className="text-2xl font-bold font-mono-tabular text-red-900 mt-1.5">
                {result.stats.bandCCount + result.stats.bandDCount}
              </p>
              <p className="text-[11px] text-red-700 mt-0.5">
                Hawajaonekana kabisa: {result.stats.silentLeadersCount}
              </p>
            </div>
          </div>

          {/* Admin Export & Publish Actions */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              {publishedSnapshot ? (
                <span className="text-emerald-800 font-semibold">
                  ✓ Muhtasari wa ofisi zote umechapishwa kwa mwezi {monthLabelSw}.
                </span>
              ) : (
                <span>
                  Chapisha muhtasari wa ofisi zote ili kila sekretarieti ione hali ya kazi (bila kuaibisha majina binafsi).
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePublishSnapshotToAllOffices}
                disabled={publishing || loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl"
              >
                <Share2 className="w-3.5 h-3.5" />
                {publishing
                  ? 'Inachapisha...'
                  : 'Chapisha Muhtasari kwa Ofisi Zote'}
              </button>
              <button
                type="button"
                onClick={handleExportDocx}
                disabled={exportingDocx || loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-blue-950 disabled:opacity-50 rounded-xl"
              >
                <Download className="w-3.5 h-3.5 text-amber-300" />
                {exportingDocx
                  ? 'Inaandaa Word...'
                  : 'Pakua Ripoti ya Tathmini (Word .docx)'}
              </button>
            </div>
          </div>

          {/* Office-by-Office Co-Leader Balance Radar (Who is carrying vs sleeping?) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                1. Rada ya Ofisi Zote 8 — Kugundua Kutegeana Kazi
              </h2>
              <p className="text-xs text-slate-600">
                Kwa ofisi zenye viongozi wawili au zaidi, mfumo unaonyesha nani anabeba mzigo na nani hachangii vya kutosha.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {result.officeGroups.map((g) => (
                <div
                  key={g.office.id}
                  className={`rounded-xl border p-3.5 space-y-2.5 ${
                    g.summary.hasImbalance
                      ? 'bg-amber-50/50 border-amber-300'
                      : 'bg-slate-50/60 border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {g.office.order}. {g.office.shortName}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Siku hai: {g.summary.activeDaysLogged}/{g.summary.totalRequiredDays} ·{' '}
                        {reportStatusLabel(g.summary.reportStatus)}
                      </p>
                    </div>
                    <span className="text-xs font-bold font-mono-tabular px-2 py-0.5 rounded bg-white border border-slate-200 shrink-0">
                      {g.summary.officeScore}/100
                    </span>
                  </div>

                  {g.summary.hasImbalance && (
                    <div className="text-[11px] font-semibold text-amber-950 bg-amber-100 border border-amber-300 rounded-lg px-2.5 py-1.5">
                      ⚠️ Kutegeana: <b>{g.carryingLeaderName}</b> anabeba mzigo mkubwa;{' '}
                      <b>{g.laggingLeaderName}</b> yuko nyuma sana.
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {g.leaders.map((m) => (
                      <div key={m.leader.id} className="space-y-0.5">
                        <div className="flex items-center justify-between text-[11px] gap-2">
                          <span className="font-medium text-slate-800 truncate">
                            {m.leader.fullName}
                          </span>
                          <span className="font-mono-tabular text-slate-700 shrink-0">
                            {m.finalScore} pts
                            {m.officeLeaderCount >= 2 ? ` · ${m.sharePctInOffice}% share` : ''}
                          </span>
                        </div>
                        <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${getBarColor(m.bandId)}`}
                            style={{ width: `${m.finalScore}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Individual Leader Accountability & Allowance Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  2. Jedwali la Uwajibikaji wa Kila Kiongozi &amp; Pendekezo la Posho
                </h2>
                <p className="text-xs text-slate-600">
                  Limepangwa kuanzia wanaohitaji ufuatiliaji wa haraka hadi wanaofanya vizuri zaidi.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                  {(
                    [
                      ['all', 'Wote'],
                      ['imbalance', 'Kutegeana'],
                      ['low', 'Chini ya 60'],
                      ['top', 'Bora (80+)'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilterMode(key)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                        filterMode === key
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={showGavanaInAdmin}
                    onChange={(e) => setShowGavanaInAdmin(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Onyesha Ofisi ya Gavana
                </label>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#0B1F3A] text-white">
                    <th className="text-left px-3 py-2.5 font-semibold">Kiongozi &amp; Ofisi</th>
                    <th className="text-center px-2 py-2.5 font-semibold">Kumb.</th>
                    <th className="text-center px-2 py-2.5 font-semibold">CR / Tang.</th>
                    <th className="text-center px-2 py-2.5 font-semibold">Share</th>
                    <th className="text-center px-2 py-2.5 font-semibold">Alama</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Pendekezo la Posho</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Hatua</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLeaderMetrics.map((m) => {
                    const photo = leaderSignatures[m.leader.id]?.photoDataUrl;
                    const coachingMsg = buildPerformanceCoachingWhatsAppMessage(
                      m,
                      monthLabelSw,
                      portalUrl,
                    );
                    return (
                      <tr
                        key={m.leader.id}
                        className="border-b border-slate-200 hover:bg-slate-50 align-top"
                      >
                        <td className="px-3 py-3">
                          <div className="flex items-start gap-2.5">
                            {photo ? (
                              <img
                                src={photo}
                                alt={m.leader.fullName}
                                className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-slate-800 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                {m.leader.fullName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900">{m.leader.fullName}</p>
                              <p className="text-[11px] text-slate-500">
                                {m.office.shortName}
                              </p>
                              {m.balanceFlag === 'free_riding' && (
                                <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] font-bold bg-red-100 text-red-800 rounded">
                                  Anategemea Mwenzake
                                </span>
                              )}
                              {m.balanceFlag === 'carrying' && (
                                <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-900 rounded">
                                  Anabeba Kazi Yote
                                </span>
                              )}
                              {m.daysSinceLastActive !== null &&
                                m.daysSinceLastActive >= 5 && (
                                  <p className="text-[10px] text-red-700 mt-0.5">
                                    Kimya siku {m.daysSinceLastActive}
                                  </p>
                                )}
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-3 text-center font-mono-tabular">
                          <span className="font-semibold text-slate-900">
                            {m.ownActiveLogs}
                          </span>
                          {m.ownNoActivityLogs > 0 && (
                            <span className="block text-[10px] text-slate-500">
                              +{m.ownNoActivityLogs} kimya
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-3 text-center font-mono-tabular">
                          {m.directivesCreated + m.announcementsCreated}
                          <span className="block text-[10px] text-slate-500">
                            {m.crSharesExecuted} CR · {m.meetingsCreated} kikao
                          </span>
                        </td>
                        <td className="px-2 py-3 text-center font-mono-tabular">
                          {m.officeLeaderCount >= 2 ? (
                            <span
                              className={`font-bold ${
                                m.sharePctInOffice <= 25
                                  ? 'text-red-700'
                                  : m.sharePctInOffice >= 75
                                    ? 'text-amber-800'
                                    : 'text-emerald-800'
                              }`}
                            >
                              {m.sharePctInOffice}%
                            </span>
                          ) : (
                            <span className="text-slate-400">Solo</span>
                          )}
                        </td>
                        <td className="px-2 py-3 text-center font-mono-tabular">
                          <span className="text-sm font-bold text-slate-900">
                            {m.finalScore}
                          </span>
                          {m.offlineBonusPts !== 0 && (
                            <span className="block text-[10px] text-blue-700 font-semibold">
                              (nje {m.offlineBonusPts > 0 ? '+' : ''}
                              {m.offlineBonusPts})
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 max-w-[240px]">
                          <span
                            className={`inline-block px-2 py-0.5 text-[10px] font-bold rounded border ${getBandBadgeClasses(m.bandId)}`}
                          >
                            {m.gradeLabel}
                          </span>
                          <p className="text-[11px] text-slate-700 mt-1">
                            {m.allowanceRecommendation}
                          </p>
                          {m.warningStatus !== 'none' && (
                            <p className="text-[10px] font-semibold text-blue-900 mt-0.5">
                              • {WARNING_STATUS_LABELS[m.warningStatus]}
                            </p>
                          )}
                          {m.adminNote && (
                            <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-2">
                              {m.adminNote}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex flex-col gap-1.5 items-end">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
                            >
                              <Pencil className="w-3 h-3" />
                              Kadiria / Maoni
                            </button>
                            <a
                              href={buildWhatsAppSendTextUrl(coachingMsg)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                            >
                              <Send className="w-3 h-3" />
                              Inbox WhatsApp
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Admin Offline Evaluation Modal */}
      {editingMetric && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEvaluation}
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold text-blue-800">
                  Marekebisho ya Haki &amp; Maoni · {monthLabelSw}
                </p>
                <h3 className="text-base font-bold text-slate-900">
                  {editingMetric.leader.fullName}
                </h3>
                <p className="text-xs text-slate-500">
                  Alama ya mfumo sasa: <b>{editingMetric.systemScore}/100</b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMetric(null)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-800">
                Alama za Kazi za Nje ya Mtandao / Udhibiti (-10 hadi +15):
              </span>
              <input
                type="number"
                min={-10}
                max={15}
                value={bonusInput}
                onChange={(e) => setBonusInput(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
              <span className="text-[11px] text-slate-500">
                Alama mpya ya mwisho itakuwa:{' '}
                <b>
                  {Math.max(
                    0,
                    Math.min(100, editingMetric.systemScore + (Number(bonusInput) || 0)),
                  )}
                  /100
                </b>
              </span>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-800">
                Hali ya Tathmini / Onyo:
              </span>
              <select
                value={warningInput}
                onChange={(e) =>
                  setWarningInput(e.target.value as LeaderEvaluationWarningStatus)
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(
                  Object.keys(WARNING_STATUS_LABELS) as LeaderEvaluationWarningStatus[]
                ).map((k) => (
                  <option key={k} value={k}>
                    {WARNING_STATUS_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-800">
                Maoni Rasmi (yatasomwa na mhusika na Admin pekee):
              </span>
              <textarea
                rows={3}
                maxLength={600}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Mfano: Alisaidia kusuluhisha changamoto ya malazi Block 12 kwa vitendo..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg resize-none"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMetric(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Ghairi
              </button>
              <button
                type="submit"
                disabled={savingEval}
                className="px-4 py-2 text-xs font-bold text-white bg-[#0B1F3A] hover:bg-blue-950 rounded-lg disabled:opacity-50"
              >
                {savingEval ? 'Inahifadhi...' : 'Hifadhi Tathmini'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
