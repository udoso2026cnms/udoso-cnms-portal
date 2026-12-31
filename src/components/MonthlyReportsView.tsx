import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CalendarCheck2,
  CalendarX2,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  Layers,
  Lock,
  Mic,
  MicOff,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import {
  formatDisplayDateFromIso,
  formatMonthLabelSw,
} from '../data/cnmsConstants';
import { computeOfficeAllowedEmails } from '../lib/accessHelpers';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { resolvePublicPortalBaseUrl } from '../lib/portalUrl';
import {
  APPROVED_HATUA_OPTIONS,
  generateReportFieldsWithAi,
} from '../lib/reportAiClient';
import {
  buildCompactAiRulesSummary,
  DEFAULT_AI_TRAINING,
  loadAiTrainingConfig,
  type AiTrainingFields,
} from '../lib/aiTrainingStore';
import { transcribeShortAudio } from '../lib/aiAssistantClient';
import { diagnoseMicError, SimpleAudioRecorder } from '../lib/aiLiveVoiceClient';
import { getBrowserSpeechRecognitionCtor } from '../lib/voiceGuideClient';
import { exportOfficialDocToDocx } from '../lib/announcementDocxExport';
import { buildGavanaContactsQrText, generateQrDataUrl } from '../lib/qrContacts';
import { buildReminderLetterDraftData } from '../lib/reminderLetterBuilder';
import { exportReportToDocx, exportReportToPdf } from '../lib/reportExporters';
import {
  buildCumulativeReminderWhatsAppMessage,
  buildDailyReminderWhatsAppMessage,
  buildGavanaPrivateInboxMessage,
  buildWhatsAppSendTextUrl,
  computeCumulativeReportCompliance,
  computeDailyReportCompliance,
  extractDateKeyFromIso,
  formatMissingDatesCompact,
  formatSwahiliDateTimeLabel,
  getDefaultUniformMonthSchedule,
  normalizeGroupUrl,
  toLocalDateTimeInputValue,
} from '../lib/whatsappDispatch';
import type {
  DailyActivityLog,
  MergedReport,
  MergedReportSection,
  MonthlyReport,
  OfficeId,
  ReportDownloadRequest,
  ReportMonthSettings,
  ReportRow,
  ReportSignatoryInfo,
  WhatsAppGroupsConfig,
} from '../types/udoso';
import { AdminPasswordModal } from './AdminPasswordModal';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { LeadersGroupDispatchPanel } from './LeadersGroupDispatchPanel';
import type { StudioPrefillDraft } from './OfficialAnnouncementStudio';
import { OfficialHeaderBar } from './OfficialHeaderBar';
import type { AiReportPrefillPayload } from './UdosoAiAssistant';

function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatLateDurationSw(minutes: number): string {
  if (minutes <= 0) return 'muda mfupi';
  const days = Math.floor(minutes / (60 * 24));
  const remAfterDays = minutes % (60 * 24);
  const hours = Math.floor(remAfterDays / 60);
  const mins = remAfterDays % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`siku ${days}`);
  if (hours > 0) parts.push(`saa ${hours}`);
  if (mins > 0 && days === 0) parts.push(`dakika ${mins}`);
  return parts.join(', ') || 'dakika 1';
}

export interface MonthlyReportsViewProps {
  onOpenAnnouncementStudio?: (prefill: StudioPrefillDraft) => void;
  aiPrefillReport?: AiReportPrefillPayload | null;
  onConsumeAiPrefill?: () => void;
  forcedDateKey?: string | null;
  onConsumeForcedDate?: () => void;
}

export const MonthlyReportsView: React.FC<MonthlyReportsViewProps> = ({
  onOpenAnnouncementStudio,
  aiPrefillReport,
  onConsumeAiPrefill,
  forcedDateKey,
  onConsumeForcedDate,
}) => {
  const {
    firebaseUser,
    userAccount,
    branding,
    offices,
    officeAssets,
    leaders,
    leaderSignatures,
    emailBindings,
    effectiveOfficeId,
    setPreviewOfficeId,
    isAdmin,
  } = useAuth();

  const [monthKey, setMonthKey] = useState<string>(getCurrentMonthKey);
  const [activeTab, setActiveTab] = useState<'daily' | 'preview' | 'merge'>('daily');

  // Daily activity logger form state
  const [dateKey, setDateKey] = useState<string>(getTodayIso);
  const [customDisplayDate, setCustomDisplayDate] = useState<string>('');
  const [isNoActivity, setIsNoActivity] = useState<boolean>(false);
  const [tukio, setTukio] = useState<string>('');
  const [utekelezaji, setUtekelezaji] = useState<string>('');
  const [hatua, setHatua] = useState<string>('Kwa taarifa');
  const [savingLog, setSavingLog] = useState<boolean>(false);
  const [editingLog, setEditingLog] = useState<DailyActivityLog | null>(null);
  const [pendingDeleteLog, setPendingDeleteLog] = useState<DailyActivityLog | null>(null);

  // AI Monthly Reporting Assistant state (Human-in-the-loop: never auto-saves)
  const [entryMode, setEntryMode] = useState<'manual' | 'ai'>('manual');
  const [aiRawDescription, setAiRawDescription] = useState<string>('');
  const [aiClarificationQuestion, setAiClarificationQuestion] = useState<string | null>(null);
  const [aiClarificationAnswer, setAiClarificationAnswer] = useState<string>('');
  const [aiGenerating, setAiGenerating] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiDraft, setAiDraft] = useState<{
    tukio: string;
    utekelezaji: string;
    hatuaStatus: string;
    hatua: string;
  } | null>(null);
  const [aiTrainingConfig, setAiTrainingConfig] =
    useState<AiTrainingFields>(DEFAULT_AI_TRAINING);
  const [isDictatingAi, setIsDictatingAi] = useState<boolean>(false);
  const reportRecorderRef = useRef<SimpleAudioRecorder | null>(null);

  // Co-leader same-day duplicate prevention gate
  const [sameDayChoice, setSameDayChoice] = useState<'pending' | 'same' | 'different'>(
    'pending',
  );

  // Flexible cross-month date-range report filter (available to leaders & Admin)
  const [rangeEnabled, setRangeEnabled] = useState<boolean>(false);
  const [rangeFromDate, setRangeFromDate] = useState<string>(`${getCurrentMonthKey()}-01`);
  const [rangeToDate, setRangeToDate] = useState<string>(getTodayIso());
  const [rangeLogs, setRangeLogs] = useState<DailyActivityLog[]>([]);
  const [rangeLoading, setRangeLoading] = useState<boolean>(false);

  // Firestore data
  const [officeLogs, setOfficeLogs] = useState<DailyActivityLog[]>([]);
  const [allMonthLogs, setAllMonthLogs] = useState<DailyActivityLog[]>([]);
  const [monthlyReports, setMonthlyReports] = useState<MonthlyReport[]>([]);
  const [mergedReport, setMergedReport] = useState<MergedReport | null>(null);
  const [reportSettings, setReportSettings] = useState<ReportMonthSettings | null>(null);
  const [waGroupsConfig, setWaGroupsConfig] = useState<WhatsAppGroupsConfig | null>(null);
  const [reminderMode, setReminderMode] = useState<'cumulative' | 'single'>('cumulative');
  const [reminderDateIso, setReminderDateIso] = useState<string>(getTodayIso);
  const [showAdminReminderPanel, setShowAdminReminderPanel] = useState<boolean>(false);
  const [downloadingReminderDocx, setDownloadingReminderDocx] = useState<boolean>(false);
  const [submittingReport, setSubmittingReport] = useState<boolean>(false);
  const [mergingAll, setMergingAll] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Admin month deadline & tracking start date config
  const [trackingStartInput, setTrackingStartInput] = useState<string>('');
  const [recordDeadlineInput, setRecordDeadlineInput] = useState<string>('');
  const [deadlineInput, setDeadlineInput] = useState<string>('');
  const [forceClosedInput, setForceClosedInput] = useState<boolean>(false);
  const [savingSettings, setSavingSettings] = useState<boolean>(false);
  const [showScheduleEditorInDaily, setShowScheduleEditorInDaily] = useState<boolean>(false);
  const [reportFilter, setReportFilter] = useState<'all' | 'on_time' | 'late' | 'not_submitted'>('all');

  // Katibu Mkuu Mtendaji silent post-merge editing & full-table replace state
  const [editingMergedOfficeId, setEditingMergedOfficeId] = useState<OfficeId | null>(null);
  const [editingMergedRows, setEditingMergedRows] = useState<ReportRow[]>([]);
  const [savingMergedEdit, setSavingMergedEdit] = useState<boolean>(false);
  const [pasteReplaceModalOfficeId, setPasteReplaceModalOfficeId] = useState<OfficeId | null>(null);
  const [pasteTableText, setPasteTableText] = useState<string>('');

  // Early one-time report download request & Admin approval workflow
  const [downloadRequests, setDownloadRequests] = useState<ReportDownloadRequest[]>([]);
  const [showDownloadRequestForm, setShowDownloadRequestForm] = useState<boolean>(false);
  const [downloadRequestReason, setDownloadRequestReason] = useState<string>('');
  const [submittingDownloadRequest, setSubmittingDownloadRequest] = useState<boolean>(false);
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const [consumingDownload, setConsumingDownload] = useState<boolean>(false);

  const currentOffice = useMemo(
    () => offices.find((o) => o.id === effectiveOfficeId) || offices[0],
    [offices, effectiveOfficeId],
  );

  const monthLabelSw = useMemo(() => formatMonthLabelSw(monthKey), [monthKey]);

  // Subscribe to daily logs for selected month
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const colRef = collection(db, 'activityLogs');
    const q = isAdmin
      ? query(colRef, where('monthKey', '==', monthKey))
      : query(
          colRef,
          where('allowedEmails', 'array-contains', userAccount.emailLower),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const rawDocs = snap.docs.map((d) => d.data() as DailyActivityLog);
        if (isAdmin) {
          setAllMonthLogs(rawDocs);
        }
        const list = rawDocs
          .filter((d) => d.officeId === effectiveOfficeId && d.monthKey === monthKey)
          .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
        setOfficeLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs'),
    );
    return () => unsub();
  }, [firebaseUser, userAccount?.active, userAccount?.emailLower, isAdmin, monthKey, effectiveOfficeId]);

  // Subscribe to monthlyReports for selected month
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const colRef = collection(db, 'monthlyReports');
    const q = isAdmin
      ? query(colRef, where('monthKey', '==', monthKey))
      : query(
          colRef,
          where('allowedEmails', 'array-contains', userAccount.emailLower),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as MonthlyReport)
          .filter(
            (r) =>
              r.monthKey === monthKey &&
              (isAdmin || r.officeId === effectiveOfficeId),
          )
          .sort((a, b) => a.officeOrder - b.officeOrder);
        setMonthlyReports(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'monthlyReports'),
    );
    return () => unsub();
  }, [firebaseUser, userAccount?.active, userAccount?.emailLower, isAdmin, monthKey, effectiveOfficeId]);

  // Subscribe to one-time early report download requests for selected month
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const colRef = collection(db, 'reportDownloadRequests');
    const q = isAdmin
      ? query(colRef, where('monthKey', '==', monthKey))
      : query(
          colRef,
          where('allowedEmails', 'array-contains', userAccount.emailLower),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as ReportDownloadRequest)
          .filter(
            (r) =>
              r.monthKey === monthKey &&
              (isAdmin || r.officeId === effectiveOfficeId),
          )
          .sort((a, b) => (b.requestedAtIso || '').localeCompare(a.requestedAtIso || ''));
        setDownloadRequests(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reportDownloadRequests'),
    );
    return () => unsub();
  }, [firebaseUser, userAccount?.active, userAccount?.emailLower, isAdmin, monthKey, effectiveOfficeId]);

  // Subscribe to mergedReport for selected month (Katibu Mkuu Mtendaji / Admin only)
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active || !isAdmin) {
      setMergedReport(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'mergedReports', monthKey),
      (snap) => {
        setMergedReport(snap.exists() ? (snap.data() as MergedReport) : null);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `mergedReports/${monthKey}`),
    );
    const unsubWa = onSnapshot(
      doc(db, 'settings', 'whatsappGroups'),
      (snap) => {
        setWaGroupsConfig(snap.exists() ? (snap.data() as WhatsAppGroupsConfig) : null);
      },
      () => {},
    );
    return () => {
      unsub();
      unsubWa();
    };
  }, [firebaseUser, userAccount?.active, isAdmin, monthKey]);

  // Subscribe to reportSettings for selected month (trackingStartDate + uniform record cutoff + submission deadline)
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const defaults = getDefaultUniformMonthSchedule(monthKey);
    const unsub = onSnapshot(
      doc(db, 'reportSettings', monthKey),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as ReportMonthSettings;
          setReportSettings(data);
          setTrackingStartInput(data.trackingStartDate || defaults.trackingStartDate);
          setForceClosedInput(Boolean(data.isForceClosed));
          setRecordDeadlineInput(
            toLocalDateTimeInputValue(data.recordDeadlineIso) || defaults.recordDeadlineIso,
          );
          setDeadlineInput(
            toLocalDateTimeInputValue(data.deadlineIso) || defaults.deadlineIso,
          );
        } else {
          setReportSettings(null);
          setTrackingStartInput(defaults.trackingStartDate);
          setRecordDeadlineInput(defaults.recordDeadlineIso);
          setDeadlineInput(defaults.deadlineIso);
          setForceClosedInput(false);
        }
      },
      () => {},
    );
    return () => unsub();
  }, [firebaseUser, userAccount?.active, monthKey]);

  // Keep monthKey synced when user picks a dateKey
  useEffect(() => {
    if (dateKey && dateKey.length >= 7) {
      const m = dateKey.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) {
        setMonthKey(m);
      }
    }
  }, [dateKey]);

  const currentOfficeSubmission = useMemo(
    () => monthlyReports.find((r) => r.officeId === effectiveOfficeId),
    [monthlyReports, effectiveOfficeId],
  );

  const officeLeaders: ReportSignatoryInfo[] = useMemo(() => {
    if (effectiveOfficeId === 'ofisi_ya_gavana') {
      const katibu = leaders.find(
        (m) => m.officeId === 'ofisi_ya_gavana' && m.id === 'michael_jibulika',
      );
      return [
        {
          fullName: katibu?.fullName || 'Michael Fabian Jibulika',
          title: katibu?.title || 'Katibu Mkuu Mtendaji',
        },
      ];
    }
    const members = leaders.filter((l) => l.officeId === effectiveOfficeId);
    if (members.length > 0) {
      return members.map((m) => ({ fullName: m.fullName, title: m.title }));
    }
    if (currentOfficeSubmission?.preparedByLeaders?.length) {
      return currentOfficeSubmission.preparedByLeaders;
    }
    return [];
  }, [leaders, effectiveOfficeId, currentOfficeSubmission]);

  const sameDayLogs = useMemo(
    () =>
      officeLogs.filter(
        (l) =>
          l.dateKey === dateKey &&
          !l.isNoActivity &&
          l.id !== editingLog?.id,
      ),
    [officeLogs, dateKey, editingLog?.id],
  );

  const sameDayDuplicateBlocked = Boolean(
    !editingLog &&
      !isNoActivity &&
      sameDayLogs.length > 0 &&
      sameDayChoice !== 'different',
  );

  useEffect(() => {
    setSameDayChoice('pending');
  }, [dateKey, effectiveOfficeId]);

  useEffect(() => {
    let active = true;
    loadAiTrainingConfig()
      .then((cfg) => {
        if (active) setAiTrainingConfig(cfg);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!aiPrefillReport) return;
    setActiveTab('daily');
    setEditingLog(null);
    setIsNoActivity(false);
    setTukio(aiPrefillReport.tukio);
    setUtekelezaji(aiPrefillReport.utekelezaji);
    setHatua(aiPrefillReport.hatua || 'Kwa Taarifa.');
    if (aiPrefillReport.rawDescription) {
      setAiRawDescription(aiPrefillReport.rawDescription);
    }
    setEntryMode('manual');
    setFeedback(
      'Rasimu kutoka kwa Msaidizi wa AI imewekwa kwenye fomu. Hakiki kisha bofya "Ongeza Tukio Kwenye Ripoti".',
    );
    onConsumeAiPrefill?.();
  }, [aiPrefillReport, onConsumeAiPrefill]);

  useEffect(() => {
    if (!forcedDateKey) return;
    setActiveTab('daily');
    setEditingLog(null);
    if (/^\d{4}-\d{2}/.test(forcedDateKey)) {
      setMonthKey(forcedDateKey.slice(0, 7));
    }
    setDateKey(forcedDateKey);
    setFeedback(
      `Umechagua tarehe ${formatDisplayDateFromIso(forcedDateKey)}. Jaza tukio la siku hii au weka alama ya "Hakuna kilichofanyika" kisha hifadhi.`,
    );
    onConsumeForcedDate?.();
  }, [forcedDateKey, onConsumeForcedDate]);

  useEffect(() => {
    if (!rangeEnabled || !firebaseUser || !userAccount?.active || !rangeFromDate || !rangeToDate) {
      return;
    }
    let active = true;
    setRangeLoading(true);
    const colRef = collection(db, 'activityLogs');
    const q = isAdmin
      ? query(colRef, where('officeId', '==', effectiveOfficeId))
      : query(colRef, where('allowedEmails', 'array-contains', userAccount.emailLower));
    getDocs(q)
      .then((snap) => {
        if (!active) return;
        const rows = snap.docs
          .map((d) => d.data() as DailyActivityLog)
          .filter(
            (l) =>
              !l.isNoActivity &&
              l.officeId === effectiveOfficeId &&
              l.dateKey >= rangeFromDate &&
              l.dateKey <= rangeToDate,
          )
          .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
        setRangeLogs(rows);
      })
      .catch(() => {
        if (active) setRangeLogs([]);
      })
      .finally(() => {
        if (active) setRangeLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    rangeEnabled,
    rangeFromDate,
    rangeToDate,
    firebaseUser,
    userAccount?.active,
    userAccount?.emailLower,
    isAdmin,
    effectiveOfficeId,
    officeLogs.length,
  ]);

  const activeReportRows: ReportRow[] = useMemo(() => {
    if (rangeEnabled) {
      return rangeLogs.map((l, idx) => ({
        sn: idx + 1,
        tarehe: l.displayDate,
        tukio: l.tukio,
        utekelezaji: l.utekelezaji,
        hatua: l.hatua,
      }));
    }
    if (
      currentOfficeSubmission?.rows &&
      currentOfficeSubmission.rows.length > 0 &&
      (currentOfficeSubmission.status === 'submitted' ||
        currentOfficeSubmission.status === 'merged')
    ) {
      return currentOfficeSubmission.rows;
    }
    const fromLogs = officeLogs
      .filter((l) => !l.isNoActivity)
      .map((l, idx) => ({
        sn: idx + 1,
        tarehe: l.displayDate,
        tukio: l.tukio,
        utekelezaji: l.utekelezaji,
        hatua: l.hatua,
      }));
    if (fromLogs.length > 0) return fromLogs;
    if (currentOfficeSubmission?.rows && currentOfficeSubmission.rows.length > 0) {
      return currentOfficeSubmission.rows;
    }
    return [];
  }, [officeLogs, currentOfficeSubmission, rangeEnabled, rangeLogs]);

  const defaultSchedule = useMemo(
    () => getDefaultUniformMonthSchedule(monthKey),
    [monthKey],
  );

  const effectiveTrackingStartDate = useMemo(() => {
    if (
      reportSettings?.trackingStartDate &&
      reportSettings.trackingStartDate.startsWith(monthKey)
    ) {
      return reportSettings.trackingStartDate;
    }
    return defaultSchedule.trackingStartDate;
  }, [reportSettings?.trackingStartDate, monthKey, defaultSchedule.trackingStartDate]);

  const effectiveRecordDeadlineIso =
    reportSettings?.recordDeadlineIso || defaultSchedule.recordDeadlineIso;

  const effectiveDeadlineIso =
    reportSettings?.deadlineIso || defaultSchedule.deadlineIso;

  const effectiveRecordCutoffDateKey = useMemo(() => {
    const extracted = extractDateKeyFromIso(effectiveRecordDeadlineIso);
    if (extracted && extracted.startsWith(monthKey)) return extracted;
    return defaultSchedule.recordDeadlineIso.slice(0, 10);
  }, [effectiveRecordDeadlineIso, monthKey, defaultSchedule.recordDeadlineIso]);

  const isForceClosed = Boolean(reportSettings?.isForceClosed);

  const deadlineMs = useMemo(
    () => new Date(effectiveDeadlineIso).getTime(),
    [effectiveDeadlineIso],
  );

  const isDeadlineExpired = useMemo(() => {
    if (isForceClosed) return true;
    return !Number.isNaN(deadlineMs) && Date.now() > deadlineMs;
  }, [isForceClosed, deadlineMs]);

  const isRecordDeadlineExpired = useMemo(() => {
    if (isForceClosed) return true;
    const ms = new Date(effectiveRecordDeadlineIso).getTime();
    return !Number.isNaN(ms) && Date.now() > ms;
  }, [isForceClosed, effectiveRecordDeadlineIso]);

  const lateMinutesNow = useMemo(() => {
    if (Number.isNaN(deadlineMs) || Date.now() <= deadlineMs) return 0;
    return Math.max(1, Math.round((Date.now() - deadlineMs) / 60000));
  }, [deadlineMs]);

  // Late submissions are delivered to Katibu Mkuu with automatic warning unless month is force-closed
  const isSubmissionLockedForLeader =
    !isAdmin &&
    (currentOfficeSubmission?.status === 'submitted' ||
      currentOfficeSubmission?.status === 'merged' ||
      isForceClosed);

  const isLockedForLeader =
    !isAdmin &&
    (currentOfficeSubmission?.status === 'submitted' ||
      currentOfficeSubmission?.status === 'merged' ||
      isRecordDeadlineExpired ||
      isForceClosed);

  const currentDownloadRequest = useMemo(
    () =>
      downloadRequests.find(
        (r) => r.officeId === effectiveOfficeId && r.monthKey === monthKey,
      ) || null,
    [downloadRequests, effectiveOfficeId, monthKey],
  );

  const pendingDownloadRequestsCount = useMemo(
    () => downloadRequests.filter((r) => r.status === 'pending').length,
    [downloadRequests],
  );

  // Official download window opens ONLY at/after the exact deadline date & time set by Katibu Mkuu Mtendaji (never during force close)
  const isOfficialDownloadWindowOpen = useMemo(() => {
    if (isForceClosed) return false;
    const ms = new Date(effectiveRecordDeadlineIso).getTime();
    return !Number.isNaN(ms) && Date.now() >= ms;
  }, [isForceClosed, effectiveRecordDeadlineIso]);

  const isPreviewingOtherOffice = isAdmin && effectiveOfficeId !== 'ofisi_ya_gavana';
  const showEarlyDownloadRequestUi =
    (!isAdmin || isPreviewingOtherOffice) && !isOfficialDownloadWindowOpen;

  const hasApprovedOneTimeDownload = currentDownloadRequest?.status === 'approved';

  const canDownloadOfficeReport =
    isAdmin || isOfficialDownloadWindowOpen || hasApprovedOneTimeDownload;

  const portalUrl = useMemo(
    () => resolvePublicPortalBaseUrl(branding.publicPortalUrl),
    [branding.publicPortalUrl],
  );

  const cumulativeCompliance = useMemo(
    () =>
      computeCumulativeReportCompliance({
        leaders,
        offices,
        logs: allMonthLogs,
        monthKey,
        trackingStartDate: effectiveTrackingStartDate,
        recordCutoffDateKey: effectiveRecordCutoffDateKey,
        upToDateIso: getTodayIso(),
      }),
    [
      leaders,
      offices,
      allMonthLogs,
      monthKey,
      effectiveTrackingStartDate,
      effectiveRecordCutoffDateKey,
    ],
  );

  const cumulativeReminderMessage = useMemo(
    () =>
      buildCumulativeReminderWhatsAppMessage({
        compliance: cumulativeCompliance,
        recordDeadlineIso: effectiveRecordDeadlineIso,
        submissionDeadlineIso: effectiveDeadlineIso,
        portalUrl,
      }),
    [
      cumulativeCompliance,
      effectiveRecordDeadlineIso,
      effectiveDeadlineIso,
      portalUrl,
    ],
  );

  const dailyCompliance = useMemo(
    () =>
      computeDailyReportCompliance({
        leaders,
        offices,
        logs: allMonthLogs,
        dateKey: reminderDateIso,
      }),
    [leaders, offices, allMonthLogs, reminderDateIso],
  );

  const dailyReminderMessage = useMemo(
    () =>
      buildDailyReminderWhatsAppMessage({
        compliance: dailyCompliance,
        recordDeadlineIso: effectiveRecordDeadlineIso,
        submissionDeadlineIso: effectiveDeadlineIso,
        portalUrl,
      }),
    [dailyCompliance, effectiveRecordDeadlineIso, effectiveDeadlineIso, portalUrl],
  );

  const activeReminderMessage =
    reminderMode === 'cumulative' ? cumulativeReminderMessage : dailyReminderMessage;

  const totalCumulativeSecretariats =
    cumulativeCompliance.completedOffices.length + cumulativeCompliance.pendingOffices.length;
  const totalDailySecretariats =
    dailyCompliance.completedOffices.length + dailyCompliance.pendingOffices.length;

  const gavanaMissingDates = useMemo(() => {
    const gavanaLogged = new Set(
      allMonthLogs
        .filter((l) => l.officeId === 'ofisi_ya_gavana')
        .map((l) => l.dateKey),
    );
    if (reminderMode === 'single') {
      return gavanaLogged.has(reminderDateIso) ? [] : [reminderDateIso];
    }
    return cumulativeCompliance.requiredDates.filter((d) => !gavanaLogged.has(d));
  }, [allMonthLogs, reminderMode, reminderDateIso, cumulativeCompliance.requiredDates]);

  const gavanaInboxLeaders = useMemo(
    () =>
      leaders.filter(
        (l) =>
          l.active &&
          l.officeId === 'ofisi_ya_gavana' &&
          l.id !== 'michael_jibulika' &&
          !l.title.toLowerCase().includes('katibu mkuu'),
      ),
    [leaders],
  );

  const katibuMkuuLeader = useMemo(
    () =>
      leaders.find((l) => l.id === 'michael_jibulika') ||
      leaders.find((l) => l.title.toLowerCase().includes('katibu mkuu')) ||
      leaders.find((l) => l.officeId === 'ofisi_ya_gavana') ||
      null,
    [leaders],
  );

  const buildCurrentReminderLetterDraft = () =>
    buildReminderLetterDraftData({
      mode: reminderMode,
      monthKey,
      monthLabelSw,
      cumulativeCompliance,
      dailyCompliance,
      recordDeadlineIso: effectiveRecordDeadlineIso,
      submissionDeadlineIso: effectiveDeadlineIso,
      portalUrl,
      senderLeaderId: katibuMkuuLeader?.id || 'michael_jibulika',
      senderName: katibuMkuuLeader?.fullName,
      senderTitle: katibuMkuuLeader?.title,
    });

  const handleOpenReminderLetterInStudio = () => {
    if (!onOpenAnnouncementStudio) return;
    const draft = buildCurrentReminderLetterDraft();
    onOpenAnnouncementStudio({
      officeId: 'ofisi_ya_gavana',
      title: draft.title,
      dateText: draft.dateText,
      blocks: draft.blocks,
      signatoryLeaderIds: draft.signatoryLeaderIds,
      includeStamp: true,
      includeQr: true,
      adminOnlyPrivate: true,
      feedbackMessage:
        'Barua rasmi ya kikumbusho imefunguliwa ikiwa na sahihi yako na muhuri wa Ofisi. Unaweza kuipakua kama PDF, PNG au Word (.docx). Ofisi ya Gavana haijatajwa kabisa kwenye orodha.',
    });
  };

  const handleDownloadReminderLetterDocx = async () => {
    setDownloadingReminderDocx(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const draft = buildCurrentReminderLetterDraft();
      const qrText = buildGavanaContactsQrText(leaders, {}, branding.academicYear);
      const footerQrDataUrl = await generateQrDataUrl(qrText);
      await exportOfficialDocToDocx(
        {
          docData: {
            officeName: draft.officeName,
            dateText: draft.dateText,
            title: draft.title,
            blocks: draft.blocks,
            bodyFontFamily: 'Times New Roman',
            bodyLineHeight: 1.45,
            headerBarColors: branding.headerBarColors,
            headerBarHeightPx: branding.headerBarHeightPx,
            headerBarWidthPct: branding.headerBarWidthPct,
            includeStamp: true,
            includeQr: true,
          },
          branding,
          signatoryLeaders: katibuMkuuLeader ? [katibuMkuuLeader] : [],
          leaderSignatures,
          officeStampDataUrl: officeAssets.ofisi_ya_gavana?.stampDataUrl,
          footerQrDataUrl,
        },
        `Barua_Rasmi_Kikumbusho_UDOSO_CNMS_${reminderMode === 'single' ? reminderDateIso : monthKey}`,
      );
      setFeedback(
        'Barua rasmi ya kikumbusho yenye sahihi yako na muhuri imepakuliwa kama Word (.docx)!',
      );
    } catch (err) {
      console.error('Failed to export reminder letter docx:', err);
      setErrorMsg('Imeshindikana kupakua barua rasmi ya Word. Tafadhali jaribu tena.');
    } finally {
      setDownloadingReminderDocx(false);
    }
  };

  const leadersGroupTarget = useMemo(() => {
    const cleanUrl = normalizeGroupUrl(waGroupsConfig?.leadersGroupUrl) || '';
    if (!cleanUrl) return [];
    return [
      {
        id: 'leaders_group',
        label: waGroupsConfig?.leadersGroupName || 'Group la Viongozi Wote',
        url: cleanUrl,
      },
    ];
  }, [waGroupsConfig]);

  // Compute missing earlier days from effectiveTrackingStartDate up to min(target - 1, today, cutoffDate)
  const getMissingPreviousDates = useMemo(() => {
    const today = getTodayIso();
    const maxAllowedToday =
      today <= effectiveRecordCutoffDateKey ? today : effectiveRecordCutoffDateKey;

    return (targetIso: string): string[] => {
      if (!targetIso.startsWith(monthKey)) return [];
      const cappedTarget =
        targetIso <= effectiveRecordCutoffDateKey
          ? targetIso
          : effectiveRecordCutoffDateKey;
      const cap = cappedTarget <= maxAllowedToday ? cappedTarget : maxAllowedToday;
      const loggedDates = new Set(officeLogs.map((l) => l.dateKey));
      const missing: string[] = [];

      const startDay = Number(effectiveTrackingStartDate.slice(8, 10));
      const capDay = Number(cap.slice(8, 10));
      const targetDay = Number(cappedTarget.slice(8, 10));
      const maxPrevDay = cappedTarget <= maxAllowedToday ? targetDay - 1 : capDay;

      for (let d = startDay; d <= maxPrevDay; d += 1) {
        const iso = `${monthKey}-${String(d).padStart(2, '0')}`;
        if (!loggedDates.has(iso)) {
          missing.push(iso);
        }
      }
      return missing;
    };
  }, [monthKey, effectiveTrackingStartDate, effectiveRecordCutoffDateKey, officeLogs]);

  const missingPriorDaysForSelectedDate = useMemo(
    () => (editingLog ? [] : getMissingPreviousDates(dateKey)),
    [editingLog, getMissingPreviousDates, dateKey],
  );

  useEffect(() => {
    if (isLockedForLeader && editingLog) {
      setEditingLog(null);
    }
  }, [isLockedForLeader, editingLog]);

  const submittedReportsList = useMemo(
    () =>
      monthlyReports.filter(
        (r) => r.status === 'submitted' || r.status === 'merged',
      ),
    [monthlyReports],
  );

  const pendingLateCount = useMemo(
    () => monthlyReports.filter((r) => r.status === 'submitted').length,
    [monthlyReports],
  );

  const officeHeading = useMemo(() => {
    if (rangeEnabled && rangeFromDate && rangeToDate) {
      return `RIPOTI YA UTEKELEZAJI WA SHUGHULI ZA ${currentOffice?.name || 'SEKRETARIETI CNMS'} KUANZIA ${formatDisplayDateFromIso(rangeFromDate)} HADI ${formatDisplayDateFromIso(rangeToDate)}.`;
    }
    return `RIPOTI YA UTEKELEZAJI WA SHUGHULI ZA ${currentOffice?.name || 'SEKRETARIETI CNMS'} KWA MWEZI ${monthLabelSw}.`;
  }, [currentOffice?.name, monthLabelSw, rangeEnabled, rangeFromDate, rangeToDate]);

  const resetLogForm = () => {
    setEditingLog(null);
    setTukio('');
    setUtekelezaji('');
    setCustomDisplayDate('');
    setHatua('Kwa Taarifa.');
    setIsNoActivity(false);
    setAiRawDescription('');
    setAiClarificationQuestion(null);
    setAiClarificationAnswer('');
    setAiDraft(null);
    setAiError(null);
    setEntryMode('manual');
  };

  const handleGenerateAiReport = async (withClarification = false) => {
    if (!userAccount || isLockedForLeader || isNoActivity) return;
    if (!aiRawDescription.trim() || aiRawDescription.trim().length < 4) {
      setAiError('Tafadhali andika kwanza maelezo mafupi ya shughuli iliyofanyika.');
      return;
    }
    if (withClarification && !aiClarificationAnswer.trim()) {
      setAiError('Tafadhali jibu swali la ufafanuzi kwanza ili AI ikamilishe kwa usahihi.');
      return;
    }
    setAiError(null);
    setAiGenerating(true);
    const displayDate = customDisplayDate.trim() || formatDisplayDateFromIso(dateKey);
    const res = await generateReportFieldsWithAi({
      description: aiRawDescription,
      clarificationAnswer: withClarification ? aiClarificationAnswer : '',
      officeName: currentOffice?.name || 'UDOSO-CNMS',
      officeShortName: currentOffice?.shortName || 'CNMS',
      leaderName: userAccount.fullName,
      leaderTitle: userAccount.title,
      displayDate,
      adminRules: buildCompactAiRulesSummary(aiTrainingConfig, 'report'),
      apiBaseUrl: branding.voiceApiBaseUrl,
    });
    setAiGenerating(false);

    if (res.error || !res.data) {
      setAiError(res.error || 'Imeshindwa kuandaa rasimu ya ripoti kwa AI.');
      return;
    }

    if (res.data.needsClarification && res.data.clarificationQuestion) {
      setAiClarificationQuestion(res.data.clarificationQuestion);
      if (res.data.tukio || res.data.utekelezaji) {
        setAiDraft({
          tukio: res.data.tukio,
          utekelezaji: res.data.utekelezaji,
          hatuaStatus: res.data.hatuaStatus || '',
          hatua: res.data.hatua || '',
        });
      }
      return;
    }

    setAiClarificationQuestion(null);
    setAiDraft({
      tukio: res.data.tukio,
      utekelezaji: res.data.utekelezaji,
      hatuaStatus: res.data.hatuaStatus,
      hatua: res.data.hatua,
    });
  };

  const handleAcceptAiDraft = () => {
    if (!aiDraft) return;
    setTukio(aiDraft.tukio.trim());
    setUtekelezaji(aiDraft.utekelezaji.trim());
    setHatua(aiDraft.hatua.trim() || 'Kwa Taarifa.');
    setEntryMode('manual');
    setFeedback(
      'Rasimu ya AI imewekwa kwenye fomu. Tafadhali hakiki tena kisha bofya "Ongeza Tukio Kwenye Ripoti" ili kuhifadhi.',
    );
  };

  const handleStartEditLog = (log: DailyActivityLog) => {
    if (isLockedForLeader) return;
    setEditingLog(log);
    setDateKey(log.dateKey);
    setCustomDisplayDate(
      log.displayDate && log.displayDate !== formatDisplayDateFromIso(log.dateKey)
        ? log.displayDate
        : '',
    );
    setIsNoActivity(log.isNoActivity);
    setTukio(log.isNoActivity ? '' : log.tukio);
    setUtekelezaji(log.isNoActivity ? '' : log.utekelezaji);
    setHatua(log.isNoActivity ? 'Kwa taarifa' : log.hatua || 'Kwa taarifa');
    setEntryMode('manual');
    setAiDraft(null);
    setAiClarificationQuestion(null);
    setAiError(null);
    setFeedback(null);
    setErrorMsg(null);
  };

  const handleSaveDailyLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount) return;
    if (isLockedForLeader) {
      setErrorMsg(
        isRecordDeadlineExpired
          ? `Muda wa kujaza kumbukumbu za kila siku (${formatSwahiliDateTimeLabel(effectiveRecordDeadlineIso)}) umefungwa kwa usawa kwa ofisi zote.`
          : 'Ripoti ya mwezi huu imeshawasilishwa kwa Katibu Mkuu Mtendaji. Hairuhusiwi kuhariri tena.',
      );
      return;
    }
    setErrorMsg(null);
    setFeedback(null);

    if (!isAdmin && dateKey.startsWith(monthKey) && dateKey > effectiveRecordCutoffDateKey) {
      setErrorMsg(
        `Huwezi kujaza tarehe baada ya ${formatDisplayDateFromIso(effectiveRecordCutoffDateKey)}! Rekodi za mwezi ${monthLabelSw} zinaishia tarehe hiyo ili ofisi zote ziwe na muda ulio sawa.`,
      );
      return;
    }

    if (!isAdmin && !editingLog && missingPriorDaysForSelectedDate.length > 0) {
      const firstMissing = formatDisplayDateFromIso(missingPriorDaysForSelectedDate[0]);
      setErrorMsg(
        `Huwezi kuruka tarehe! Kuna siku ${missingPriorDaysForSelectedDate.length} za nyuma hazijarekodiwa (ikianza na ${firstMissing}). Tafadhali rekodi tukio au chagua "Hakuna kilichofanyika" kwa tarehe hizo kwanza.`,
      );
      return;
    }

    if (sameDayDuplicateBlocked) {
      setErrorMsg(
        sameDayChoice === 'same'
          ? 'Tukio hili tayari limerekodiwa na mwenzako kwenye tarehe hii — hakuna haja ya kuliandika tena.'
          : 'Kuna tukio tayari kwenye tarehe hii kutoka kwa mwenzako. Tafadhali thibitisha kwanza kama una tukio TOFAUTI kabla ya kuhifadhi.',
      );
      return;
    }

    if (!isNoActivity && (!tukio.trim() || !utekelezaji.trim())) {
      setErrorMsg('Tafadhali jaza Tukio na Utekelezaji, au chagua "Hakuna kilichofanyika".');
      return;
    }

    if (!isNoActivity && !editingLog && sameDayLogs.length > 0) {
      const normalizedTitle = tukio.trim().toLowerCase().replace(/\s+/g, ' ');
      const exactDup = sameDayLogs.some(
        (l) => l.tukio.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedTitle,
      );
      if (exactDup) {
        setErrorMsg(
          'Kichwa hiki cha TUKIO kinafanana kabisa na tukio lililokwishaandikwa na mwenzako leo. Badilisha jina kama ni tukio tofauti.',
        );
        return;
      }
    }

    setSavingLog(true);
    const logMonth = dateKey.slice(0, 7);
    const displayDate = customDisplayDate.trim() || formatDisplayDateFromIso(dateKey);
    const allowedEmails = computeOfficeAllowedEmails(
      effectiveOfficeId,
      userAccount.emailLower,
      emailBindings,
    );

    const cleanTukio = isNoActivity ? 'Hakuna kilichofanyika' : tukio.trim();
    const cleanUtekelezaji = isNoActivity
      ? 'Siku hii haikuwa na tukio (imeondolewa kwenye ripoti).'
      : utekelezaji.trim();
    const cleanHatua = isNoActivity ? '-' : hatua.trim() || 'Kwa taarifa';

    try {
      if (editingLog) {
        await updateDoc(doc(db, 'activityLogs', editingLog.id), {
          monthKey: logMonth,
          dateKey,
          displayDate,
          isNoActivity,
          tukio: cleanTukio,
          utekelezaji: cleanUtekelezaji,
          hatua: cleanHatua,
          allowedEmails,
          updatedAt: serverTimestamp(),
        });
        resetLogForm();
        setFeedback(`Tukio la tarehe ${displayDate} limesahihishwa na kuhifadhiwa.`);
      } else {
        const id = `log_${Date.now()}`;
        await setDoc(doc(db, 'activityLogs', id), {
          id,
          officeId: effectiveOfficeId,
          monthKey: logMonth,
          dateKey,
          displayDate,
          isNoActivity,
          tukio: cleanTukio,
          utekelezaji: cleanUtekelezaji,
          hatua: cleanHatua,
          createdByUid: firebaseUser.uid,
          createdByEmail: userAccount.emailLower,
          createdByName: userAccount.fullName,
          allowedEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        resetLogForm();
        setFeedback(
          isNoActivity
            ? `Tarehe ${displayDate} imewekwa kama siku isiyo na tukio (haitaonekana kwenye jedwali la ripoti).`
            : `Tukio la tarehe ${displayDate} limeongezwa kwenye kumbukumbu za kila siku.`,
        );
      }
    } catch (err) {
      console.error('Failed saving daily log:', err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kuhifadhi tukio la siku. Jaribu tena.',
      );
    } finally {
      setSavingLog(false);
    }
  };

  const handleDeleteLog = async (id: string) => {
    if (!isAdmin) return;
    setErrorMsg(null);
    try {
      await deleteDoc(doc(db, 'activityLogs', id));
      if (editingLog?.id === id) {
        resetLogForm();
      }
      setFeedback('Kumbukumbu ya siku imefutwa baada ya uthibitisho wa nywila ya Admin.');
    } catch (err) {
      console.error('Failed deleting daily log:', err);
      setErrorMsg(
        err instanceof Error ? err.message : 'Imeshindwa kufuta kumbukumbu hii.',
      );
    }
  };

  const handleSubmitMonthlyReport = async () => {
    if (!firebaseUser || !userAccount || !currentOffice) return;
    if (isSubmissionLockedForLeader) {
      setErrorMsg(
        isForceClosed
          ? `Mwezi huu (${monthLabelSw}) umefungwa moja kwa moja na Katibu Mkuu Mtendaji.`
          : 'Ripoti hii imeshawasilishwa kwa Katibu Mkuu Mtendaji na imefungwa.',
      );
      return;
    }
    if (activeReportRows.length === 0) {
      setErrorMsg('Hakuna matukio yaliyorekodiwa kwa mwezi huu ili kuwasilisha.');
      return;
    }

    setSubmittingReport(true);
    setErrorMsg(null);
    setFeedback(null);
    const reportId = `${monthKey}__${effectiveOfficeId}`;
    const allowedEmails = computeOfficeAllowedEmails(
      effectiveOfficeId,
      userAccount.emailLower,
      emailBindings,
    );

    const nowMs = Date.now();
    const isLateSubmission = !Number.isNaN(deadlineMs) && nowMs > deadlineMs;
    const lateByMinutes = isLateSubmission
      ? Math.max(1, Math.round((nowMs - deadlineMs) / 60000))
      : 0;
    const submittedOnTime = !isLateSubmission;
    const submittedAtIso = new Date(nowMs).toISOString();
    const submissionWarning = isLateSubmission
      ? `ONYO LA KUCHELEWESHA RIPOTI: ${currentOffice.shortName} imewasilisha ripoti ya ${monthLabelSw} nje ya muda uliowekwa na Katibu Mkuu Mtendaji (${formatSwahiliDateTimeLabel(effectiveDeadlineIso)}) kwa kuchelewa ${formatLateDurationSw(lateByMinutes)}.`
      : '';

    const payload = {
      id: reportId,
      monthKey,
      monthLabelSw,
      officeId: effectiveOfficeId,
      officeName: currentOffice.name,
      officeOrder: currentOffice.order,
      heading: officeHeading,
      rows: activeReportRows,
      preparedByLeaders: officeLeaders,
      status: 'submitted' as const,
      submittedByUid: firebaseUser.uid,
      submittedByEmail: userAccount.emailLower,
      submittedByName: userAccount.fullName,
      submittedOnTime,
      lateByMinutes,
      submissionWarning,
      submittedAtIso,
      allowedEmails,
      updatedAt: serverTimestamp(),
    };

    try {
      if (currentOfficeSubmission) {
        await updateDoc(doc(db, 'monthlyReports', reportId), payload);
      } else {
        await setDoc(doc(db, 'monthlyReports', reportId), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
      setFeedback(
        isLateSubmission
          ? `${submissionWarning} Ripoti imefika kwa Katibu Mkuu Mtendaji ikiwa na alama ya kuchelewa.`
          : `Ripoti ya ${currentOffice.shortName} kwa mwezi ${monthLabelSw} imetumwa ndani ya muda kwa Katibu Mkuu Mtendaji. Haiwezi kuhaririwa tena.`,
      );
    } catch (err) {
      console.error('Failed submitting monthly report:', err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kutuma ripoti ya mwezi. Jaribu tena.',
      );
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleMergeAllReports = async () => {
    if (!isAdmin || !firebaseUser) return;
    if (submittedReportsList.length === 0) {
      setErrorMsg('Hakuna ripoti yoyote iliyowasilishwa kwa mwezi huu bado.');
      return;
    }

    setMergingAll(true);
    setErrorMsg(null);
    setFeedback(null);

    const orderedSections: MergedReportSection[] = offices
      .map((office) => {
        const rep = submittedReportsList.find((r) => r.officeId === office.id);
        if (!rep || !rep.rows || rep.rows.length === 0) return null;
        return {
          officeId: office.id,
          officeOrder: office.order,
          sectionTitle: office.name,
          rows: rep.rows,
        };
      })
      .filter((s): s is MergedReportSection => Boolean(s));

    const mergedHeading = `RIPOTI YA UTEKELEZAJI WA SHUGHULI ZA OFISI YA GAVANA NA SEKRETARIETI ZA UDOSO CNMS KWA MWEZI ${monthLabelSw}.`;

    try {
      const mergedPayload = {
        id: monthKey,
        monthKey,
        monthLabelSw,
        heading: mergedHeading,
        sections: orderedSections,
        preparedByName: 'MICHAEL FABIAN JIBULIKA',
        preparedByTitle: 'KATIBU MKUU MTENDAJI',
        mergedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };

      if (mergedReport) {
        await updateDoc(doc(db, 'mergedReports', monthKey), mergedPayload);
      } else {
        await setDoc(doc(db, 'mergedReports', monthKey), {
          ...mergedPayload,
          createdAt: serverTimestamp(),
        });
      }

      const newlyMergedReps = submittedReportsList.filter((r) => r.status === 'submitted');
      if (newlyMergedReps.length > 0) {
        const batch = writeBatch(db);
        for (const rep of newlyMergedReps) {
          batch.update(doc(db, 'monthlyReports', rep.id), {
            status: 'merged',
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }

      setFeedback(
        mergedReport
          ? `Ripoti Kuu imesasishwa! Sasa inajumuisha ofisi/sekretarieti ${orderedSections.length} kati ya 8 zilizowasilisha kwa ${monthLabelSw}.`
          : `Ripoti zilizowasilishwa (${orderedSections.length} kati ya 8) zimeunganishwa (Merged) kuwa ripoti moja rasmi ya ${monthLabelSw}!`,
      );
    } catch (err) {
      console.error('Failed merging monthly reports:', err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kuunganisha ripoti zote. Jaribu tena.',
      );
    } finally {
      setMergingAll(false);
    }
  };

  const handleApplyOfficial24thSchedule = () => {
    const defaults = getDefaultUniformMonthSchedule(monthKey);
    setTrackingStartInput(defaults.trackingStartDate);
    setRecordDeadlineInput(defaults.recordDeadlineIso);
    setDeadlineInput(defaults.deadlineIso);
    setForceClosedInput(false);
    setFeedback(
      `Ratiba rasmi ya ${monthLabelSw} imewekwa kwenye fomu (Mwisho kujaza: Tarehe 24 Saa 6:00 Mchana · Kutuma Ripoti: Saa 8:00 Mchana). Bofya "Hifadhi Mipangilio" kuthibitisha.`,
    );
  };

  const handleOpenContinuousDailyPreset = () => {
    setTrackingStartInput(`${monthKey}-01`);
    setRecordDeadlineInput('2027-12-31T23:59');
    setDeadlineInput('2027-12-31T23:59');
    setForceClosedInput(false);
    setFeedback(
      `Hali ya Kujaza Kila Siku (Bila Kikomo) imewekwa kwa ${monthLabelSw}! Bofya "Hifadhi Tarehe & Muda" ili viongozi wote waendelee kurekodi kila siku.`,
    );
  };

  const handleToggleAiDictation = async () => {
    if (isDictatingAi) {
      reportRecorderRef.current?.stop();
      setIsDictatingAi(false);
      return;
    }

    setAiError(null);
    if (!reportRecorderRef.current) {
      reportRecorderRef.current = new SimpleAudioRecorder();
    }

    const res = await reportRecorderRef.current.start({
      maxDurationMs: 25000,
      onStop: async (blob: Blob) => {
        setIsDictatingAi(false);
        if (blob.size < 400) {
          setAiError('Hakuna sauti iliyosikika vizuri. Sema karibu na maiki kisha jaribu tena.');
          return;
        }
        const text = await transcribeShortAudio({
          audioBlob: blob,
          language: 'auto',
          apiBaseUrl: branding.voiceApiBaseUrl,
        });
        if (text) {
          setAiRawDescription((prev) => (prev ? `${prev} ${text}` : text));
        } else {
          setAiError('Imeshindwa kutafsiri sauti kwa sasa. Hakikisha mtandao upo kisha jaribu tena.');
        }
      },
    });

    if (res.ok) {
      setIsDictatingAi(true);
      return;
    }

    if (res.kind !== 'unsupported') {
      const diagnosed = diagnoseMicError(res.error, 'sw');
      setAiError(diagnosed.message);
      setIsDictatingAi(false);
      return;
    }

    const SpeechRecCtor = getBrowserSpeechRecognitionCtor();
    if (!SpeechRecCtor) {
      setAiError(
        'Kivinjari hiki hakina utambuzi wa sauti. Tumia kitufe cha "Msaidizi wa AI" juu ya skrini au andika maelezo yako.',
      );
      return;
    }
    setIsDictatingAi(true);
    try {
      const rec = new SpeechRecCtor();
      rec.lang = 'sw-TZ';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          setAiRawDescription((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
        setIsDictatingAi(false);
      };
      rec.onerror = () => {
        setIsDictatingAi(false);
        setAiError('Sauti haikusikika vizuri. Sema karibu na maiki au andika maelezo yako.');
      };
      rec.onend = () => {
        setIsDictatingAi(false);
      };
      rec.start();
    } catch {
      setIsDictatingAi(false);
    }
  };

  const handleSaveReportSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !firebaseUser) return;
    setSavingSettings(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const defaults = getDefaultUniformMonthSchedule(monthKey);
      const recordIsoVal = recordDeadlineInput
        ? new Date(recordDeadlineInput).toISOString()
        : new Date(defaults.recordDeadlineIso).toISOString();
      const deadlineIsoVal = deadlineInput
        ? new Date(deadlineInput).toISOString()
        : new Date(defaults.deadlineIso).toISOString();

      const payload: Record<string, unknown> = {
        monthKey,
        trackingStartDate: trackingStartInput || defaults.trackingStartDate,
        recordDeadlineIso: recordIsoVal,
        recordDeadlineTimestamp: recordIsoVal
          ? Timestamp.fromDate(new Date(recordIsoVal))
          : deleteField(),
        deadlineIso: deadlineIsoVal,
        deadlineTimestamp: deadlineIsoVal
          ? Timestamp.fromDate(new Date(deadlineIsoVal))
          : deleteField(),
        isForceClosed: forceClosedInput,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'reportSettings', monthKey), payload, { merge: true });
      setFeedback(
        `Mipangilio ya usawa ya mwezi ${monthLabelSw} (Mwisho wa kujaza: ${formatSwahiliDateTimeLabel(recordIsoVal)} · Kutuma ripoti: ${formatSwahiliDateTimeLabel(deadlineIsoVal)}) imehifadhiwa kikamilifu.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Imeshindwa kuhifadhi mipangilio ya ripoti.',
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const persistSilentOfficeTableEdit = async (
    targetOfficeId: OfficeId,
    nextRows: ReportRow[],
  ) => {
    if (!isAdmin || !firebaseUser || !userAccount) return;
    const office = offices.find((o) => o.id === targetOfficeId);
    if (!office) return;
    const cleanedRows: ReportRow[] = nextRows.map((r, i) => ({
      sn: i + 1,
      tarehe: r.tarehe.trim(),
      tukio: r.tukio.trim(),
      utekelezaji: r.utekelezaji.trim(),
      hatua: r.hatua.trim() || 'Kwa taarifa',
    }));

    setSavingMergedEdit(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const reportId = `${monthKey}__${targetOfficeId}`;
      const existingSub = monthlyReports.find((r) => r.officeId === targetOfficeId);
      const officeMemberEmails = computeOfficeAllowedEmails(
        targetOfficeId,
        userAccount.emailLower,
        emailBindings,
      );
      const officeSignatories: ReportSignatoryInfo[] =
        targetOfficeId === 'ofisi_ya_gavana'
          ? [{ fullName: 'Michael Fabian Jibulika', title: 'Katibu Mkuu Mtendaji' }]
          : leaders
              .filter((l) => l.officeId === targetOfficeId)
              .map((l) => ({ fullName: l.fullName, title: l.title }));

      if (existingSub) {
        await updateDoc(doc(db, 'monthlyReports', reportId), {
          rows: cleanedRows,
          status: 'merged',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'monthlyReports', reportId), {
          id: reportId,
          monthKey,
          monthLabelSw,
          officeId: targetOfficeId,
          officeName: office.name,
          officeOrder: office.order,
          heading: `RIPOTI YA UTEKELEZAJI WA SHUGHULI ZA ${office.name} KWA MWEZI ${monthLabelSw}.`,
          rows: cleanedRows,
          preparedByLeaders: officeSignatories,
          status: 'merged',
          submittedByUid: firebaseUser.uid,
          submittedByEmail: userAccount.emailLower,
          submittedByName: userAccount.fullName,
          submittedOnTime: true,
          lateByMinutes: 0,
          submissionWarning: '',
          submittedAtIso: new Date().toISOString(),
          allowedEmails: officeMemberEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Sync into mergedReports/{monthKey}
      const existingSections = mergedReport?.sections ? [...mergedReport.sections] : [];
      const secIdx = existingSections.findIndex((s) => s.officeId === targetOfficeId);
      const updatedSection: MergedReportSection = {
        officeId: targetOfficeId,
        officeOrder: office.order,
        sectionTitle: office.name,
        rows: cleanedRows,
      };
      if (secIdx >= 0) {
        existingSections[secIdx] = updatedSection;
      } else {
        existingSections.push(updatedSection);
      }
      existingSections.sort((a, b) => a.officeOrder - b.officeOrder);

      const mergedHeading =
        mergedReport?.heading ||
        `RIPOTI YA UTEKELEZAJI WA SHUGHULI ZA OFISI YA GAVANA NA SEKRETARIETI ZA UDOSO CNMS KWA MWEZI ${monthLabelSw}.`;

      if (mergedReport) {
        await updateDoc(doc(db, 'mergedReports', monthKey), {
          sections: existingSections,
          mergedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'mergedReports', monthKey), {
          id: monthKey,
          monthKey,
          monthLabelSw,
          heading: mergedHeading,
          sections: existingSections,
          preparedByName: 'MICHAEL FABIAN JIBULIKA',
          preparedByTitle: 'KATIBU MKUU MTENDAJI',
          mergedByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      setEditingMergedOfficeId(null);
      setPasteReplaceModalOfficeId(null);
      setPasteTableText('');
      setFeedback(
        `Jedwali la ${office.shortName} limehifadhiwa kimya kimya (Ripoti ya Ofisi & Merged Report zimesawazishwa).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kuhifadhi mabadiliko ya jedwali.');
    } finally {
      setSavingMergedEdit(false);
    }
  };

  const handleCopyOfficeTable = async (sec: MergedReportSection) => {
    const lines = sec.rows.map((r, idx) =>
      [r.sn || idx + 1, r.tarehe, r.tukio, r.utekelezaji, r.hatua].join('\t'),
    );
    const tsv = ['S/N\tTAREHE\tTUKIO\tUTEKELEZAJI\tHATUA', ...lines].join('\n');
    try {
      await navigator.clipboard?.writeText(tsv);
      setFeedback(`Jedwali kamili la ${sec.sectionTitle} (${sec.rows.length} matukio) limenakiliwa (Copied)!`);
    } catch {
      setErrorMsg('Imeshindwa kunakili kwenye clipboard.');
    }
  };

  const parsedPasteRows: ReportRow[] = useMemo(() => {
    if (!pasteTableText.trim()) return [];
    const lines = pasteTableText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: ReportRow[] = [];
    for (const line of lines) {
      const cols = line.includes('\t')
        ? line.split('\t').map((c) => c.trim())
        : line.split('|').map((c) => c.trim());
      if (cols.length < 3) continue;
      // Skip header line
      const joined = cols.join(' ').toUpperCase();
      if (
        (joined.includes('TAREHE') && joined.includes('TUKIO')) ||
        joined.startsWith('S/N')
      ) {
        continue;
      }
      // Support 5 columns [SN, TAREHE, TUKIO, UTEKELEZAJI, HATUA] or 4 columns [TAREHE, TUKIO, UTEKELEZAJI, HATUA]
      const hasSnFirst = cols.length >= 5 && /^\d+[.)]?$/.test(cols[0]);
      const tarehe = hasSnFirst ? cols[1] : cols[0];
      const tukioCol = hasSnFirst ? cols[2] : cols[1];
      const utekelezajiCol = hasSnFirst ? cols[3] : cols[2];
      const hatuaCol = hasSnFirst ? cols[4] || 'Kwa taarifa' : cols[3] || 'Kwa taarifa';
      if (!tarehe && !tukioCol) continue;
      parsed.push({
        sn: parsed.length + 1,
        tarehe,
        tukio: tukioCol,
        utekelezaji: utekelezajiCol,
        hatua: hatuaCol,
      });
    }
    return parsed;
  }, [pasteTableText]);

  const handleRequestEarlyDownload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount || !currentOffice) return;
    setSubmittingDownloadRequest(true);
    setErrorMsg(null);
    setFeedback(null);

    const requestId = `${monthKey}__${effectiveOfficeId}`;
    const allowedEmails = computeOfficeAllowedEmails(
      effectiveOfficeId,
      userAccount.emailLower,
      emailBindings,
    );
    const cleanReason = downloadRequestReason.trim().slice(0, 500);
    const nowIso = new Date().toISOString();

    try {
      if (currentDownloadRequest) {
        await updateDoc(doc(db, 'reportDownloadRequests', requestId), {
          requestedByUid: firebaseUser.uid,
          requestedByEmail: userAccount.emailLower,
          requestedByName: userAccount.fullName,
          reason: cleanReason,
          status: 'pending',
          requestCount: (currentDownloadRequest.requestCount || 0) + 1,
          requestedAtIso: nowIso,
          approvedByUid: '',
          approvedByName: '',
          approvedAtIso: '',
          consumedAtIso: '',
          consumedFormat: '',
          adminNote: '',
          allowedEmails,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'reportDownloadRequests', requestId), {
          id: requestId,
          monthKey,
          monthLabelSw,
          officeId: effectiveOfficeId,
          officeName: currentOffice.name,
          requestedByUid: firebaseUser.uid,
          requestedByEmail: userAccount.emailLower,
          requestedByName: userAccount.fullName,
          reason: cleanReason,
          status: 'pending',
          requestCount: 1,
          requestedAtIso: nowIso,
          approvedByUid: '',
          approvedByName: '',
          approvedAtIso: '',
          consumedAtIso: '',
          consumedFormat: '',
          adminNote: '',
          allowedEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setShowDownloadRequestForm(false);
      setDownloadRequestReason('');
      setFeedback(
        'Ombi lako la kudownload ripoti kabla ya muda limetumwa kwa Katibu Mkuu Mtendaji. Utapata ruhusa ya kudownload mara moja pindi atakapolikubali.',
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kutuma ombi la kudownload. Jaribu tena.',
      );
      console.error(`reportDownloadRequests/${requestId} write error:`, err);
    } finally {
      setSubmittingDownloadRequest(false);
    }
  };

  const handleAdminDecisionDownloadRequest = async (
    reqItem: ReportDownloadRequest,
    decision: 'approved' | 'rejected',
  ) => {
    if (!isAdmin || !firebaseUser || !userAccount) return;
    setProcessingRequestId(reqItem.id);
    setErrorMsg(null);
    setFeedback(null);
    const nowIso = new Date().toISOString();

    try {
      await updateDoc(doc(db, 'reportDownloadRequests', reqItem.id), {
        status: decision,
        approvedByUid: decision === 'approved' ? firebaseUser.uid : '',
        approvedByName: decision === 'approved' ? userAccount.fullName : '',
        approvedAtIso: decision === 'approved' ? nowIso : '',
        consumedAtIso: '',
        consumedFormat: '',
        adminNote:
          decision === 'approved'
            ? 'Ruhusa ya kudownload mara moja imetolewa.'
            : 'Ombi halijakubaliwa kwa sasa. Tafadhali subiri muda rasmi au wasiliana na Katibu Mkuu Mtendaji.',
        updatedAt: serverTimestamp(),
      });
      setFeedback(
        decision === 'approved'
          ? `Umeruhusu ${reqItem.officeName} kudownload ripoti ya ${monthLabelSw} MARA MOJA.`
          : `Umekataa ombi la kudownload kutoka ${reqItem.officeName}.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Imeshindwa kusasisha uamuzi wa ombi.',
      );
      console.error(`reportDownloadRequests/${reqItem.id} update error:`, err);
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleDownloadOfficeReport = async (format: 'pdf' | 'docx') => {
    if (!currentOffice || consumingDownload) return;
    setErrorMsg(null);

    if (!canDownloadOfficeReport) {
      setErrorMsg(
        'Kudownload ripoti kabla ya siku ya mwisho kunahitaji ruhusa ya Katibu Mkuu Mtendaji. Bonyeza "Naomba Kudownload Kabla ya Muda".',
      );
      return;
    }

    const requiresConsume =
      !isAdmin && !isOfficialDownloadWindowOpen && currentDownloadRequest?.status === 'approved';

    const payload = {
      officeHeaderLine: currentOffice.name,
      heading: officeHeading,
      sections: [
        {
          officeId: effectiveOfficeId,
          officeOrder: currentOffice.order,
          sectionTitle: currentOffice.name,
          rows: activeReportRows,
        },
      ],
      signatories: officeLeaders,
      academicYear: branding.academicYear,
      branding,
      fileNameBase: `Ripoti_${currentOffice.id}_${monthKey}`,
      isMerged: false,
    };

    try {
      setConsumingDownload(true);
      if (requiresConsume && currentDownloadRequest) {
        await updateDoc(doc(db, 'reportDownloadRequests', currentDownloadRequest.id), {
          status: 'consumed',
          consumedAtIso: new Date().toISOString(),
          consumedFormat: format,
          updatedAt: serverTimestamp(),
        });
      }
      if (format === 'docx') {
        await exportReportToDocx(payload);
      } else {
        exportReportToPdf(payload);
      }
      if (requiresConsume) {
        setFeedback(
          `Ripoti imepakuliwa (${format.toUpperCase()}). Ruhusa yako ya kudownload mara moja imetumika; kuipakua tena kabla ya ${formatDisplayDateFromIso(effectiveRecordCutoffDateKey)}, omba ruhusa nyingine.`,
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kupakua faili la ripoti.');
    } finally {
      setConsumingDownload(false);
    }
  };

  const handleDownloadMergedReport = async (format: 'pdf' | 'docx') => {
    if (!mergedReport) return;
    setErrorMsg(null);
    const payload = {
      officeHeaderLine: 'OFISI YA GAVANA CNMS',
      heading: mergedReport.heading,
      sections: mergedReport.sections,
      signatories: [
        {
          fullName: mergedReport.preparedByName,
          title: mergedReport.preparedByTitle,
        },
      ],
      academicYear: branding.academicYear,
      branding,
      fileNameBase: `Ripoti_Kuu_UDOSO_CNMS_${monthKey}`,
      isMerged: true,
    };

    try {
      if (format === 'docx') {
        await exportReportToDocx(payload);
      } else {
        exportReportToPdf(payload);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kupakua ripoti kuu.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Ripoti za Kila Mwezi · {currentOffice?.shortName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Rekodi shughuli za kila siku, pakua ripoti kama PDF au Word (.docx), na uwasilishe kwa Katibu Mkuu Mtendaji kwa kuunganishwa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { key: '2026-10', label: 'Okt 2026' },
              { key: '2026-11', label: 'Nov 2026' },
              { key: '2026-12', label: 'Des 2026' },
            ].map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => {
                  setMonthKey(m.key);
                  if ((m.key === '2026-10' || m.key === '2026-11') && activeTab === 'daily') {
                    setActiveTab('preview');
                  }
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  monthKey === m.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <input
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="px-3 py-2 text-xs font-mono-tabular bg-white border border-slate-300 rounded-lg"
          />

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
            <button
              type="button"
              onClick={() => setActiveTab('daily')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                activeTab === 'daily'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              1. Kumbukumbu za Siku
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                activeTab === 'preview'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              2. Ripoti ya Mwezi ({activeReportRows.length})
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('merge')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  activeTab === 'merge'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>3. Merge Ripoti Zote ({submittedReportsList.length}/8)</span>
                {pendingDownloadRequestsCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-amber-500 text-white">
                    {pendingDownloadRequestsCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {isLockedForLeader && (
        <div className="flex items-start gap-2.5 text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            {isForceClosed ? (
              <>
                Mwezi wa <span className="font-semibold">{monthLabelSw}</span> umefungwa moja kwa moja na Katibu Mkuu Mtendaji.
              </>
            ) : currentOfficeSubmission?.status === 'submitted' ||
              currentOfficeSubmission?.status === 'merged' ? (
              <>
                Ripoti ya <span className="font-semibold">{currentOffice?.shortName}</span> kwa mwezi{' '}
                <span className="font-semibold">{monthLabelSw}</span> imeshawasilishwa kwa Katibu Mkuu Mtendaji. Imefungwa dhidi ya mabadiliko ili kulinda uadilifu wa kumbukumbu.
              </>
            ) : (
              <>
                Muda wa kujaza kumbukumbu za kila siku ({formatSwahiliDateTimeLabel(effectiveRecordDeadlineIso)}) umepita kwa ofisi zote.{' '}
                {!isSubmissionLockedForLeader && (
                  <span className="font-semibold text-blue-900">
                    {isDeadlineExpired
                      ? 'Bado unaweza kuwasilisha ripoti yako kwenye Tab 2 (itapokelewa na Katibu Mkuu ikiwa na Onyo la Kuchelewa).'
                      : `Bado unaweza kuwasilisha ripoti yako kwenye Tab 2 kabla ya ${formatSwahiliDateTimeLabel(effectiveDeadlineIso)}.`}
                  </span>
                )}
              </>
            )}
          </span>
        </div>
      )}

      {/* Always-visible Early Report Download Request Banner on BOTH Tab 1 & Tab 2 for all Katibu & Naibu Katibu accounts */}
      {activeTab !== 'merge' && showEarlyDownloadRequestUi && (
        <div className="space-y-2.5">
          {currentDownloadRequest?.status === 'approved' && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs text-emerald-950">
              <div className="flex items-start gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    Umeruhusiwa na Katibu Mkuu Mtendaji kudownload ripoti hii MARA MOJA pekee!
                  </p>
                  <p className="text-emerald-900 mt-0.5">
                    Nenda kwenye <strong>2. Ripoti ya Mwezi</strong> kisha bonyeza <strong>Pakua PDF</strong> au <strong>Pakua Word (.docx)</strong>. Baada ya kupakua mara moja, ruhusa hii itajifunga kiotomatiki hadi uombe tena au ufike muda wa mwisho ({formatSwahiliDateTimeLabel(effectiveRecordDeadlineIso)}).
                  </p>
                </div>
              </div>
              {activeTab === 'daily' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('preview')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Fungua &amp; Pakua Ripoti
                </button>
              )}
            </div>
          )}

          {currentDownloadRequest?.status === 'pending' && (
            <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-950">
              <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  Ombi lako la kudownload kabla ya muda linasubiri idhini ya Katibu Mkuu Mtendaji.
                </p>
                {currentDownloadRequest.reason && (
                  <p className="text-amber-900 mt-0.5">
                    Sababu: &ldquo;{currentDownloadRequest.reason}&rdquo;
                  </p>
                )}
                {isPreviewingOtherOffice && (
                  <p className="text-[11px] text-amber-800 mt-1 italic">
                    (Hakikisho la Admin: unaweza kulikubali au kulikataa kwenye kichupo cha 3. Merge Ripoti Zote.)
                  </p>
                )}
              </div>
            </div>
          )}

          {currentDownloadRequest?.status === 'consumed' && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-100 border border-slate-300 rounded-xl px-4 py-3 text-xs text-slate-800">
              <div className="flex items-start gap-2.5 min-w-0">
                <Lock className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    Ruhusa ya kudownload mara moja imeshatumika ({currentDownloadRequest.consumedFormat.toUpperCase() || 'OK'}).
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    Ili kudownload tena kabla ya muda uliowekwa ({formatSwahiliDateTimeLabel(effectiveRecordDeadlineIso)}), omba ruhusa nyingine au subiri muda wa mwisho.
                  </p>
                </div>
              </div>
              {!isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowDownloadRequestForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Omba Tena Kudownload
                </button>
              )}
            </div>
          )}

          {currentDownloadRequest?.status === 'rejected' && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-950">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Ombi la awali la kudownload halikukubaliwa.</p>
                  {currentDownloadRequest.adminNote && (
                    <p className="text-rose-900 mt-0.5">{currentDownloadRequest.adminNote}</p>
                  )}
                </div>
              </div>
              {!isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowDownloadRequestForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Omba Tena Kudownload
                </button>
              )}
            </div>
          )}

          {!currentDownloadRequest && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50/70 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-950">
              <div className="flex items-start gap-2.5 min-w-0">
                <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">
                    Kudownload ripoti (PDF / Word) kunafunguka kiotomatiki:{' '}
                    <span className="font-bold text-amber-900">
                      {formatSwahiliDateTimeLabel(effectiveRecordDeadlineIso)}
                    </span>
                  </p>
                  <p className="text-slate-700 mt-0.5">
                    {isPreviewingOtherOffice
                      ? `Hakikisho la Admin: Kitufe cha kuomba ruhusa ya mara moja kimewashwa kwa Katibu na Naibu Katibu wote wa ${currentOffice?.shortName}.`
                      : 'Ikiwa unahitaji kudownload ripoti ya sekretarieti yako kabla ya muda huo, omba ruhusa ya mara moja kwa Katibu Mkuu Mtendaji.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (isPreviewingOtherOffice) {
                    setFeedback(
                      `Hili ni hakikisho la Admin: Katibu na Naibu Katibu wote wa ${currentOffice?.shortName} wanaona kitufe hiki na wakibonyeza ombi linakuja kwenye kichupo cha 3. Merge Ripoti Zote.`,
                    );
                    return;
                  }
                  setShowDownloadRequestForm((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-950 bg-amber-200/80 hover:bg-amber-200 border border-amber-400 rounded-lg shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Naomba Kudownload Kabla ya Muda
              </button>
            </div>
          )}

          {showDownloadRequestForm && !isAdmin && (
            <form
              onSubmit={(e) => void handleRequestEarlyDownload(e)}
              className="bg-amber-50/80 border border-amber-300 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-700" />
                  Ombi la Kudownload Ripoti Kabla ya Muda ({monthLabelSw})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowDownloadRequestForm(false)}
                  className="text-amber-800 hover:text-amber-950"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-amber-900">
                Eleza kwa ufupi kwa nini unahitaji kupakua ripoti ya <strong>{currentOffice?.shortName}</strong> kabla ya {formatSwahiliDateTimeLabel(effectiveRecordDeadlineIso)}. Katibu Mkuu Mtendaji akiruhusu, utaweza kudownload <strong>mara moja pekee</strong>.
              </p>
              <textarea
                rows={2}
                maxLength={500}
                value={downloadRequestReason}
                onChange={(e) => setDownloadRequestReason(e.target.value)}
                placeholder="Mfano: Inahitajika kwa ajili ya kikao cha sekretarieti ya ndani kabla ya mwisho wa mwezi..."
                className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDownloadRequestForm(false)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  disabled={submittingDownloadRequest}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {submittingDownloadRequest ? 'Inatuma Ombi...' : 'Tuma Ombi kwa Katibu Mkuu'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {!isAdmin && !isLockedForLeader && missingPriorDaysForSelectedDate.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 space-y-2">
          <div className="flex items-start gap-2 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                Kuna siku {missingPriorDaysForSelectedDate.length} za nyuma ambazo hazijarekodiwa!
              </p>
              <p className="text-amber-900 mt-0.5">
                Huwezi kurekodi tarehe ya mbele bila kujaza siku za nyuma (rekodi tukio au chagua &ldquo;Hakuna kilichofanyika&rdquo;). Bofya tarehe hapa chini ili kuijaza sasa:
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 pl-6">
            {missingPriorDaysForSelectedDate.slice(0, 8).map((iso) => (
              <button
                key={iso}
                type="button"
                onClick={() => {
                  setDateKey(iso);
                  setActiveTab('daily');
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono-tabular font-semibold bg-white border border-amber-300 text-amber-950 rounded-md hover:bg-amber-100"
              >
                <CalendarCheck2 className="w-3 h-3" />
                {formatDisplayDateFromIso(iso)}
              </button>
            ))}
            {missingPriorDaysForSelectedDate.length > 8 && (
              <span className="text-[11px] text-amber-800 self-center">
                +{missingPriorDaysForSelectedDate.length - 8} zaidi...
              </span>
            )}
          </div>
        </div>
      )}

      <div
        className={`flex flex-wrap items-center justify-between gap-2 text-xs rounded-lg px-4 py-2.5 border ${
          isForceClosed
            ? 'text-rose-950 bg-rose-50 border-rose-200'
            : isDeadlineExpired
              ? 'text-amber-950 bg-amber-50 border-amber-200'
              : 'text-blue-950 bg-blue-50 border-blue-200'
        }`}
      >
        <div className="flex items-center gap-2">
          <Clock
            className={`w-4 h-4 shrink-0 ${
              isForceClosed
                ? 'text-rose-700'
                : isDeadlineExpired
                  ? 'text-amber-700'
                  : 'text-blue-800'
            }`}
          />
          <span>
            Ratiba Rasmi ({monthLabelSw}): Mwisho wa Kujaza Matukio:{' '}
            <span className="font-mono-tabular font-bold">
              {formatSwahiliDateTimeLabel(effectiveRecordDeadlineIso)}
            </span>
            {' · '}Mwisho wa Kutuma Ripoti:{' '}
            <span className="font-mono-tabular font-bold">
              {formatSwahiliDateTimeLabel(effectiveDeadlineIso)}
            </span>
            {isDeadlineExpired && !isForceClosed && (
              <span className="ml-2 font-bold text-rose-800">
                (Muda umepita — wanaochelewa watapewa onyo na ripoti itafika)
              </span>
            )}
          </span>
        </div>
        {isAdmin ? (
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'merge') {
                setShowScheduleEditorInDaily(false);
              } else {
                setShowScheduleEditorInDaily((v) => !v);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-white bg-blue-900 hover:bg-blue-950 rounded-md shrink-0"
          >
            <Pencil className="w-3 h-3" />
            {activeTab === 'merge'
              ? 'Hariri Ratiba Hapa Chini'
              : showScheduleEditorInDaily
                ? 'Funga Kuhariri Muda'
                : 'Hariri Tarehe & Muda wa Mwisho'}
          </button>
        ) : (
          <span className="text-[11px] font-medium opacity-80">
            Muda wa usawa kwa ofisi zote 8
          </span>
        )}
      </div>

      {isAdmin && showScheduleEditorInDaily && activeTab !== 'merge' && (
        <form
          onSubmit={handleSaveReportSettings}
          className="bg-white border-2 border-blue-200 rounded-xl p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-900" />
                Hariri Mwisho wa Kujaza Matukio &amp; Kutuma Ripoti ({monthLabelSw})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Mabadiliko haya yanatumika kwa ofisi zote 8 kwa usawa. Yeyote atakayewasilisha baada ya muda wa kutuma ripoti atapewa onyo moja kwa moja kabla ripoti haijafika kwako.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleOpenContinuousDailyPreset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Fungua Kila Siku (Bila Kikomo)
              </button>
              <button
                type="button"
                onClick={handleApplyOfficial24thSchedule}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg"
              >
                <CalendarCheck2 className="w-3.5 h-3.5" />
                Weka Tarehe 24 (Saa 6 &amp; Saa 8)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tarehe ya Kuanza Kurekodi
              </label>
              <input
                type="date"
                value={trackingStartInput}
                onChange={(e) => setTrackingStartInput(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mwisho wa Kujaza Matukio (Tarehe &amp; Muda)
              </label>
              <input
                type="datetime-local"
                value={recordDeadlineInput}
                onChange={(e) => setRecordDeadlineInput(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mwisho wa Kutuma Ripoti (Tarehe &amp; Muda)
              </label>
              <input
                type="datetime-local"
                value={deadlineInput}
                onChange={(e) => setDeadlineInput(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={forceClosedInput}
                onChange={(e) => setForceClosedInput(e.target.checked)}
              />
              Funga Mwezi Moja kwa Moja (Zima kurekodi &amp; kutuma hata kwa wanaochelewa)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowScheduleEditorInDaily(false)}
                className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Funga
              </button>
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingSettings ? 'Inahifadhi...' : 'Hifadhi Tarehe & Muda'}
              </button>
            </div>
          </div>
        </form>
      )}

      {feedback && (
        <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {errorMsg}
        </div>
      )}

      {isAdmin && activeTab === 'daily' && (
        <div className="bg-white border border-emerald-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-emerald-700 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Kikumbusho cha Siku Zote Zilizokosa ({formatDisplayDateFromIso(cumulativeCompliance.startDateKey)} – {formatDisplayDateFromIso(cumulativeCompliance.endDateKey)}) · Sekretarieti Zilizokamilisha Zote: {cumulativeCompliance.completedOffices.length}/{totalCumulativeSecretariats}
                </p>
                <p className="text-[11px] text-slate-600">
                  {cumulativeCompliance.pendingLeaders.length === 0
                    ? `Sekretarieti zote ${totalCumulativeSecretariats} zimeshajaza siku zote zinazotakiwa — hakuna anayesubiri kikumbusho.`
                    : `Viongozi ${cumulativeCompliance.pendingLeaders.length} wana siku ambazo hawajawahi kujaza. Waliokamilisha na Ofisi ya Gavana (Gavana, Naibu Gavana & Katibu Mkuu Mtendaji) wameondolewa kabisa kwenye mkeka wa hadhara.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAdminReminderPanel((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
            >
              <Send className="w-3.5 h-3.5" />
              {showAdminReminderPanel
                ? 'Funga Kituo cha Kikumbusho'
                : 'Tuma Kikumbusho Group la Viongozi'}
            </button>
          </div>

          {showAdminReminderPanel && (
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setReminderMode('cumulative')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                      reminderMode === 'cumulative'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Siku Zote Ambazo Hazijajazwa
                  </button>
                  <button
                    type="button"
                    onClick={() => setReminderMode('single')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                      reminderMode === 'single'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Kagua Siku Moja Pekee
                  </button>
                </div>

                {reminderMode === 'single' && (
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                    Tarehe:
                    <input
                      type="date"
                      value={reminderDateIso}
                      onChange={(e) => {
                        const val = e.target.value;
                        setReminderDateIso(val);
                        if (val && val.length >= 7) {
                          setMonthKey(val.slice(0, 7));
                        }
                      }}
                      className="px-2.5 py-1 text-xs font-mono-tabular border border-slate-300 rounded-md bg-white"
                    />
                  </label>
                )}

                <span className="text-[11px] text-slate-500">
                  {leadersGroupTarget.length > 0
                    ? `Imeunganishwa: ${leadersGroupTarget[0].label}`
                    : 'Admin & Nembo Kuu -> Magroup ya WhatsApp kuweka link ya Group la Viongozi'}
                </span>
              </div>

              {reminderMode === 'cumulative' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="border border-emerald-200 bg-emerald-50/50 rounded-lg p-3 space-y-1.5">
                    <p className="font-bold text-emerald-950">
                      Wamekamilisha Siku Zote ({cumulativeCompliance.completedOffices.length}/{totalCumulativeSecretariats} — Hawaombwi Tena)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {cumulativeCompliance.completedOffices.length === 0 ? (
                        <span className="text-[11px] text-slate-500">
                          Bado hakuna ofisi iliyojaza siku zote mfululizo.
                        </span>
                      ) : (
                        cumulativeCompliance.completedOffices.map((o) => (
                          <span
                            key={o.id}
                            className="px-2 py-0.5 text-[11px] font-medium bg-white border border-emerald-200 text-emerald-900 rounded"
                          >
                            {o.shortName}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="border border-amber-200 bg-amber-50/50 rounded-lg p-3 space-y-1.5">
                    <p className="font-bold text-amber-950">
                      Waliokosa Siku Za Nyuma ({cumulativeCompliance.pendingLeaders.length} Viongozi)
                    </p>
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {cumulativeCompliance.pendingLeaders.length === 0 ? (
                        <span className="text-[11px] text-emerald-800 font-semibold">
                          Viongozi wote wamekamilisha siku zote!
                        </span>
                      ) : (
                        cumulativeCompliance.pendingLeaders.map((item) => (
                          <div
                            key={item.leader.id}
                            className="px-2 py-1 text-[11px] bg-white border border-amber-200 text-amber-950 rounded flex items-center justify-between gap-2"
                          >
                            <span className="font-semibold truncate">{item.leader.fullName}</span>
                            <span className="font-mono-tabular text-red-700 shrink-0 text-right">
                              Siku {item.missingCount}: {formatMissingDatesCompact(item.missingDates)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="border border-emerald-200 bg-emerald-50/50 rounded-lg p-3 space-y-1.5">
                    <p className="font-bold text-emerald-950">
                      Wamekamilisha ({dailyCompliance.completedOffices.length}/{totalDailySecretariats} — Hawaombwi Tena)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {dailyCompliance.completedOffices.length === 0 ? (
                        <span className="text-[11px] text-slate-500">Hakuna ofisi iliyorekodi tarehe hii.</span>
                      ) : (
                        dailyCompliance.completedOffices.map((o) => (
                          <span
                            key={o.id}
                            className="px-2 py-0.5 text-[11px] font-medium bg-white border border-emerald-200 text-emerald-900 rounded"
                          >
                            {o.shortName}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="border border-amber-200 bg-amber-50/50 rounded-lg p-3 space-y-1.5">
                    <p className="font-bold text-amber-950">
                      Bado Hawajarekodi ({dailyCompliance.pendingLeaders.length} Viongozi)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {dailyCompliance.pendingLeaders.length === 0 ? (
                        <span className="text-[11px] text-emerald-800 font-semibold">
                          Wote wamekamilisha!
                        </span>
                      ) : (
                        dailyCompliance.pendingLeaders.map((l) => (
                          <span
                            key={l.id}
                            className="px-2 py-0.5 text-[11px] font-medium bg-white border border-amber-200 text-amber-950 rounded"
                          >
                            {l.fullName}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Barua Rasmi ya Kikumbusho (Sahihi & Muhuri wa Katibu Mkuu Mtendaji)
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Inaorodhesha sekretarieti {totalCumulativeSecretariats} pekee (Ofisi ya Gavana haijatajwa kabisa), ikiwa na sahihi yako halisi, muhuri rasmi, na QR code.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenAnnouncementStudio && (
                    <button
                      type="button"
                      onClick={handleOpenReminderLetterInStudio}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Fungua Barua Rasmi (PDF / Muhuri / Sahihi)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadReminderLetterDocx}
                    disabled={downloadingReminderDocx}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-white border border-blue-900/30 hover:bg-blue-50 disabled:opacity-50 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingReminderDocx
                      ? 'Inaandaa Word...'
                      : 'Pakua Barua Rasmi (Word .docx)'}
                  </button>
                </div>
              </div>

              {gavanaMissingDates.length > 0 && gavanaInboxLeaders.length > 0 && (
                <div className="bg-amber-50/70 border border-amber-300 rounded-lg p-3 space-y-2">
                  <div>
                    <p className="text-xs font-bold text-amber-950">
                      Kikumbusho cha Siri (Inbox) — Ofisi ya Gavana Pekee (Hawawekwi Kwenye Mkeka)
                    </p>
                    <p className="text-[11px] text-amber-900">
                      Ofisi ya Gavana ina{' '}
                      {reminderMode === 'single'
                        ? `tarehe ${dailyCompliance.displayDate}`
                        : `siku ${gavanaMissingDates.length} (${formatMissingDatesCompact(gavanaMissingDates)})`}{' '}
                      ambazo hazijajazwa. Tuma ujumbe binafsi inbox badala ya kuwataja hadharani:
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {gavanaInboxLeaders.map((leader) => {
                      const privateText = buildGavanaPrivateInboxMessage({
                        leader,
                        missingDates: gavanaMissingDates,
                        mode: reminderMode,
                        displayDate: dailyCompliance.displayDate,
                        recordDeadlineIso: effectiveRecordDeadlineIso,
                        submissionDeadlineIso: effectiveDeadlineIso,
                        portalUrl,
                        monthKey,
                      });
                      return (
                        <div
                          key={leader.id}
                          className="flex flex-wrap items-center gap-1.5 bg-white border border-amber-200 rounded-md px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="font-semibold text-slate-900">
                            {leader.fullName}
                          </span>
                          <span className="text-slate-500">({leader.title})</span>
                          <a
                            href={buildWhatsAppSendTextUrl(privateText)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded"
                          >
                            <Send className="w-3 h-3" />
                            Inbox WhatsApp
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(privateText).then(() => {
                                setFeedback(
                                  `Ujumbe wa inbox kwa ${leader.fullName} umenakiliwa!`,
                                );
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            <Copy className="w-3 h-3" />
                            Nakili
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <LeadersGroupDispatchPanel
                compact
                heading={
                  reminderMode === 'cumulative'
                    ? `Kikumbusho cha Siku Zote Zilizokosa (${formatDisplayDateFromIso(cumulativeCompliance.startDateKey)} – ${formatDisplayDateFromIso(cumulativeCompliance.endDateKey)})`
                    : `Tuma Kikumbusho · ${dailyCompliance.displayDate}`
                }
                subheading="Orodha inahusisha sekretarieti 7 pekee; waliokamilisha na Ofisi ya Gavana nzima wameondolewa moja kwa moja."
                defaultMessage={activeReminderMessage}
                targetGroups={leadersGroupTarget}
                onAfterAction={(msg) => setFeedback(msg)}
              />
            </div>
          )}
        </div>
      )}

      {activeTab === 'daily' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Daily Entry / Edit Form */}
          <form
            onSubmit={handleSaveDailyLog}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                {editingLog
                  ? `Hariri Tukio (${editingLog.displayDate})`
                  : `Ongeza Tukio la Siku (${currentOffice?.shortName})`}
              </h2>
              {editingLog && (
                <button
                  type="button"
                  onClick={resetLogForm}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 rounded-md hover:bg-slate-200"
                >
                  <X className="w-3 h-3" />
                  Ghairi Kuhariri
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tarehe ya Tukio
                </label>
                <input
                  type="date"
                  value={dateKey}
                  max={!isAdmin ? effectiveRecordCutoffDateKey : undefined}
                  disabled={isLockedForLeader}
                  onChange={(e) => setDateKey(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Muda wa Tarehe (Hiari, mf. 17/10–24/10/2026)
                </label>
                <input
                  type="text"
                  placeholder={formatDisplayDateFromIso(dateKey)}
                  value={customDisplayDate}
                  disabled={isLockedForLeader}
                  onChange={(e) => setCustomDisplayDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 p-3 border border-slate-200 rounded-lg bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={isNoActivity}
                disabled={isLockedForLeader}
                onChange={(e) => setIsNoActivity(e.target.checked)}
              />
              <div className="text-xs">
                <span className="font-semibold text-slate-900">
                  Hakuna kitu kilichofanyika siku husika
                </span>
                <p className="text-slate-500">
                  Siku hii itahifadhiwa kwenye kumbukumbu lakini haitaingizwa kwenye jedwali la ripoti ya mwezi.
                </p>
              </div>
            </label>

            {!isNoActivity && !editingLog && sameDayLogs.length > 0 && (
              <div className="rounded-xl border-2 border-amber-300 bg-amber-50/90 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-extrabold text-amber-950">
                      Tarehe hii tayari ina {sameDayLogs.length === 1 ? 'tukio 1' : `matukio ${sameDayLogs.length}`} kutoka kwa ofisi yako!
                    </p>
                    <p className="text-[11px] text-amber-900 mt-0.5">
                      Soma maelezo yaliyoandikwa na mwenzako hapa chini, kisha chagua kama una tukio <strong>TOFAUTI</strong> au ni <strong>HILOHILO</strong>:
                    </p>
                  </div>
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {sameDayLogs.map((existing) => (
                    <div
                      key={existing.id}
                      className="bg-white border border-amber-200 rounded-lg p-2.5 text-[11px] space-y-0.5"
                    >
                      <p className="font-bold text-slate-900">
                        {existing.tukio}{' '}
                        <span className="font-normal text-slate-500">
                          — {existing.createdByName}
                        </span>
                      </p>
                      <p className="text-slate-700">{existing.utekelezaji}</p>
                      <p className="text-blue-800 font-semibold">Hatua: {existing.hatua}</p>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSameDayChoice('same')}
                    className={`flex-1 min-w-[160px] py-2 px-3 rounded-lg text-xs font-bold border transition ${
                      sameDayChoice === 'same'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-800 border-amber-300 hover:bg-amber-100'
                    }`}
                  >
                    Ni hilohilo (Usiandike tena)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSameDayChoice('different')}
                    className={`flex-1 min-w-[160px] py-2 px-3 rounded-lg text-xs font-bold border transition ${
                      sameDayChoice === 'different'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                    }`}
                  >
                    Nina tukio TOFAUTI (Fungua Fomu)
                  </button>
                </div>
                {sameDayChoice === 'same' && (
                  <p className="text-[11px] font-semibold text-emerald-900 bg-emerald-100/80 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    Safi sana! Tukio lako tayari limerekodiwa na mwenzako — fomu imefungwa kwa tukio hili ili kuepusha marudio.
                  </p>
                )}
              </div>
            )}

            {!isNoActivity && !sameDayDuplicateBlocked && (
              <>
                {!isLockedForLeader && (
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2 bg-slate-50 border border-slate-200 rounded-xl">
                    <span className="text-[11px] font-semibold text-slate-700 pl-1">
                      Njia ya Kuandika Ripoti:
                    </span>
                    <div className="inline-flex rounded-lg bg-white p-0.5 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setEntryMode('manual')}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                          entryMode === 'manual'
                            ? 'bg-[#0B1F3A] text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Andika Mwenyewe
                      </button>
                      <button
                        type="button"
                        onClick={() => setEntryMode('ai')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                          entryMode === 'ai'
                            ? 'bg-[#1D4ED8] text-white'
                            : 'text-blue-800 hover:bg-blue-50'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        Msaidizi wa AI (UDOSO)
                      </button>
                    </div>
                  </div>
                )}

                {entryMode === 'ai' && !isLockedForLeader ? (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
                          <Wand2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                          Msaidizi wa AI wa Ripoti za UDOSO-CNMS
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Andika kwa kawaida (Kiswahili, Kiingereza au mchanganyiko) kilichofanyika, mahali, washiriki, maamuzi au hatua iliyobaki. AI haitunga taarifa zisizopo na hutumia ofisi yako (<span className="font-semibold text-slate-800">{currentOffice?.shortName}</span>).
                        </p>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Eleza kwa ufupi au kawaida kilichofanyika *
                      </label>
                      <textarea
                        rows={4}
                        value={aiRawDescription}
                        onChange={(e) => setAiRawDescription(e.target.value)}
                        placeholder="Mfano: Leo tulikutana na viongozi wa bodi ya mikopo chuoni ofisini kwa gavana kujadili wanafunzi 15 waliokosa allocation. Tulikubaliana majina yao yapelekwe kwa Dean of Students kesho asubuhi kwa hatua zaidi."
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-blue-200 rounded-lg focus:border-blue-600"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleAiDictation()}
                        disabled={aiGenerating}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg border transition ${
                          isDictatingAi
                            ? 'bg-red-600 text-white border-red-600 animate-pulse'
                            : 'bg-white text-[#1D4ED8] border-blue-300 hover:bg-blue-50'
                        }`}
                      >
                        {isDictatingAi ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                        {isDictatingAi ? 'Bonyeza Kumaliza' : 'Ongea kwa Sauti'}
                      </button>
                      <button
                        type="button"
                        disabled={aiGenerating}
                        onClick={() => void handleGenerateAiReport(false)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {aiGenerating ? 'AI inaandaa ripoti rasmi...' : 'Tengeneza TUKIO, UTEKELEZAJI na HATUA'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEntryMode('manual')}
                        className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        Rudi Kujaza Mwenyewe
                      </button>
                    </div>

                    {aiError && (
                      <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                        {aiError}
                      </div>
                    )}

                    {aiClarificationQuestion && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
                        <p className="text-xs font-bold text-amber-950">
                          Ufafanuzi Unahitajika Ili Kuchagua HATUA Sahihi:
                        </p>
                        <p className="text-xs text-amber-900">{aiClarificationQuestion}</p>
                        <input
                          type="text"
                          value={aiClarificationAnswer}
                          onChange={(e) => setAiClarificationAnswer(e.target.value)}
                          placeholder="Andika ufafanuzi mfupi hapa..."
                          className="w-full px-3 py-1.5 text-xs bg-white border border-amber-300 rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={aiGenerating}
                          onClick={() => void handleGenerateAiReport(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {aiGenerating ? 'Inakamilisha...' : 'Kamilisha Rasimu Kwa Ufafanuzi Huu'}
                        </button>
                      </div>
                    )}

                    {aiDraft && (
                      <div className="rounded-xl border border-emerald-200 bg-white p-3.5 space-y-3 shadow-xs">
                        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                          <span className="text-xs font-bold text-emerald-900">
                            Mapendekezo ya AI (Hariri kabla ya kukubali)
                          </span>
                          <button
                            type="button"
                            disabled={aiGenerating}
                            onClick={() => void handleGenerateAiReport(Boolean(aiClarificationAnswer.trim()))}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Tengeneza Upya
                          </button>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            1. TUKIO (Unaweza kuhariri)
                          </label>
                          <input
                            type="text"
                            value={aiDraft.tukio}
                            onChange={(e) =>
                              setAiDraft((prev) =>
                                prev ? { ...prev, tukio: e.target.value } : prev,
                              )
                            }
                            className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            2. UTEKELEZAJI (Unaweza kuhariri)
                          </label>
                          <textarea
                            rows={4}
                            value={aiDraft.utekelezaji}
                            onChange={(e) =>
                              setAiDraft((prev) =>
                                prev ? { ...prev, utekelezaji: e.target.value } : prev,
                              )
                            }
                            className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-[11px] font-bold text-slate-700">
                            3. HATUA (Hadhi ya Kiutawala — Unaweza kuhariri)
                          </label>
                          <select
                            value={aiDraft.hatuaStatus}
                            onChange={(e) => {
                              const picked = APPROVED_HATUA_OPTIONS.find(
                                (opt) => opt.code === e.target.value,
                              );
                              setAiDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      hatuaStatus: e.target.value,
                                      hatua: picked ? `${picked.label}.` : prev.hatua,
                                    }
                                  : prev,
                              );
                            }}
                            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50"
                          >
                            <option value="">-- Chagua Hadhi ya Kiutawala (Hiari) --</option>
                            {APPROVED_HATUA_OPTIONS.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.code} — {opt.hint}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={aiDraft.hatua}
                            onChange={(e) =>
                              setAiDraft((prev) =>
                                prev ? { ...prev, hatua: e.target.value } : prev,
                              )
                            }
                            className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleAcceptAiDraft}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Kubali Yote &amp; Weka Kwenye Fomu
                          </button>
                          <button
                            type="button"
                            onClick={() => setEntryMode('manual')}
                            className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
                          >
                            Rudi Manual
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        TUKIO
                      </label>
                      <input
                        type="text"
                        placeholder="Mfano: Ushiriki katika kikao cha Kamati ya Mapokezi"
                        value={tukio}
                        disabled={isLockedForLeader}
                        onChange={(e) => setTukio(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        UTEKELEZAJI
                      </label>
                      <textarea
                        rows={4}
                        placeholder="Eleza kwa kina namna sekretarieti/ofisi ilivyotekeleza tukio hili..."
                        value={utekelezaji}
                        disabled={isLockedForLeader}
                        onChange={(e) => setUtekelezaji(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-slate-700">
                          HATUA
                        </label>
                        {!isLockedForLeader && (
                          <select
                            value=""
                            onChange={(e) => {
                              const opt = APPROVED_HATUA_OPTIONS.find(
                                (o) => o.code === e.target.value,
                              );
                              if (opt) setHatua(`${opt.label}.`);
                            }}
                            className="text-[11px] px-2 py-0.5 border border-slate-200 rounded bg-slate-50 text-slate-700 max-w-[210px]"
                          >
                            <option value="">Chagua hadhi rasmi...</option>
                            {APPROVED_HATUA_OPTIONS.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.code}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <input
                        type="text"
                        placeholder="Mfano: Kwa Taarifa / Imekamilika / Utekelezaji Unaendelea"
                        value={hatua}
                        disabled={isLockedForLeader}
                        onChange={(e) => setHatua(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                      />
                    </div>
                  </>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={savingLog || isLockedForLeader || sameDayDuplicateBlocked}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50"
            >
              {editingLog ? (
                <Save className="w-4 h-4" />
              ) : isNoActivity ? (
                <CalendarX2 className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              {isLockedForLeader
                ? 'Ripoti Imewasilishwa · Imefungwa'
                : savingLog
                  ? 'Inahifadhi...'
                  : editingLog
                    ? 'Hifadhi Marekebisho ya Tukio'
                    : isNoActivity
                      ? 'Hifadhi Siku Isiyo na Tukio'
                      : 'Ongeza Tukio Kwenye Ripoti'}
            </button>
          </form>

          {/* Daily Log List */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Kumbukumbu za Mwezi {monthLabelSw}
              </h2>
              <span className="text-xs font-mono-tabular text-slate-500">
                Matukio hai: {activeReportRows.length} · Jumla: {officeLogs.length}
              </span>
            </div>

            {officeLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Hakuna kumbukumbu za mwezi huu bado. Tumia fomu kurekodi matukio ya kila siku (kuanzia Desemba 2026 na kuendelea).
              </div>
            ) : (
              <div className="divide-y divide-slate-200 max-h-[640px] overflow-y-auto">
                {officeLogs.map((log) => (
                  <div
                    key={log.id}
                    className={`p-4 flex items-start justify-between gap-3 ${
                      editingLog?.id === log.id ? 'bg-blue-50/60' : ''
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-tabular font-semibold text-blue-900">
                          {log.displayDate}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            log.isNoActivity
                              ? 'text-slate-500 italic'
                              : 'font-semibold text-slate-700'
                          }
                        >
                          {log.isNoActivity ? 'Hakuna tukio (Haiingii kwenye ripoti)' : log.hatua}
                        </span>
                      </div>
                      {!log.isNoActivity && (
                        <>
                          <p className="text-sm font-semibold text-slate-900 break-words">
                            {log.tukio}
                          </p>
                          <p className="text-xs text-slate-600 leading-relaxed break-words">
                            {log.utekelezaji}
                          </p>
                        </>
                      )}
                      {log.createdByName && (
                        <p className="text-[11px] text-slate-400">
                          Imeandikwa na: {log.createdByName}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {!isLockedForLeader && (
                        <button
                          type="button"
                          onClick={() => handleStartEditLog(log)}
                          className="p-1.5 text-slate-500 hover:text-blue-900 rounded-lg hover:bg-blue-50"
                          title="Hariri tukio hili (kabla ya kuwasilisha)"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteLog(log)}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg hover:bg-red-50"
                          title="Futa rekodi (Inahitaji nywila ya Admin)"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'preview' && (
        <div className="space-y-4">
          {!isForceClosed &&
            isDeadlineExpired &&
            !isSubmissionLockedForLeader &&
            (!currentOfficeSubmission || currentOfficeSubmission.status === 'draft') && (
              <div className="bg-rose-50 border border-rose-300 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-rose-950">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold">
                    ONYO LA MFUMO — MUDA WA KUWASILISHA RIPOTI UMEPITA ({formatLateDurationSw(lateMinutesNow)})
                  </p>
                  <p>
                    Muda rasmi wa kuwasilisha uliowekwa na Katibu Mkuu Mtendaji ulikuwa{' '}
                    <span className="font-mono-tabular font-semibold">
                      {formatSwahiliDateTimeLabel(effectiveDeadlineIso)}
                    </span>
                    . Bado unaweza kutuma ripoti yako sasa hivi — mfumo utakupa{' '}
                    <span className="font-bold">Onyo la Kuchelewesha Ripoti</span> moja kwa moja na kuirekodi kwa Katibu Mkuu kama iliyowasilishwa nje ya muda.
                  </p>
                </div>
              </div>
            )}

          {currentOfficeSubmission &&
            (currentOfficeSubmission.status === 'submitted' ||
              currentOfficeSubmission.status === 'merged') &&
            (currentOfficeSubmission.submittedOnTime === false ||
              Boolean(currentOfficeSubmission.submissionWarning)) && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-rose-900">
                    {currentOfficeSubmission.submissionWarning ||
                      'ONYO LA KUCHELEWESHA RIPOTI: Ripoti hii iliwasilishwa nje ya muda uliopangwa.'}
                  </p>
                  {currentOfficeSubmission.submittedAtIso && (
                    <p className="text-[11px] text-amber-900 font-mono-tabular">
                      Muda iliowasilishwa: {formatSwahiliDateTimeLabel(currentOfficeSubmission.submittedAtIso)}
                    </p>
                  )}
                </div>
              </div>
            )}

          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 flex flex-col md:flex-row md:items-end justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-extrabold text-[#0B1F3A]">
                Chagua Kipindi cha Ripoti (Kuanzia Tarehe → Hadi Tarehe)
              </p>
              <p className="text-[11px] text-slate-600">
                Unaweza kuangalia na kupakua ripoti ya mwezi huu mzima au kuchagua tarehe maalum hata zikiwa miezi tofauti.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Kuanzia Tarehe
                </label>
                <input
                  type="date"
                  value={rangeFromDate}
                  onChange={(e) => {
                    setRangeFromDate(e.target.value);
                    setRangeEnabled(true);
                  }}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Hadi Tarehe
                </label>
                <input
                  type="date"
                  value={rangeToDate}
                  onChange={(e) => {
                    setRangeToDate(e.target.value);
                    setRangeEnabled(true);
                  }}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <button
                type="button"
                onClick={() => setRangeEnabled((v) => !v)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition ${
                  rangeEnabled
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-[#1D4ED8] border-blue-300 hover:bg-blue-100'
                }`}
              >
                {rangeLoading
                  ? 'Inapakia...'
                  : rangeEnabled
                    ? 'Rudi Ripoti ya Mwezi'
                    : 'Tumia Kipindi Hiki'}
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 space-y-0.5">
              <div>
                Hali ya uwasilishaji kwa Katibu Mkuu Mtendaji:{' '}
                <span className="font-semibold text-slate-900">
                  {currentOfficeSubmission
                    ? currentOfficeSubmission.status === 'merged'
                      ? 'Imeshawasilishwa na Kuunganishwa (Merged)'
                      : currentOfficeSubmission.status === 'submitted'
                        ? 'Imetumwa kwa Katibu Mkuu Mtendaji (Imefungwa)'
                        : 'Rasimu (Bado Haijawasilishwa)'
                    : 'Bado Haijawasilishwa'}
                </span>
              </div>
              {currentOfficeSubmission &&
                (currentOfficeSubmission.status === 'submitted' ||
                  currentOfficeSubmission.status === 'merged') && (
                  <p
                    className={`text-[11px] font-semibold ${
                      currentOfficeSubmission.submittedOnTime === false
                        ? 'text-rose-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {currentOfficeSubmission.submittedOnTime === false
                      ? `Iliwasilishwa Nje ya Muda (Imechelewa ${formatLateDurationSw(
                          currentOfficeSubmission.lateByMinutes || 0,
                        )})`
                      : 'Iliwasilishwa Ndani ya Muda'}
                  </p>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={
                  activeReportRows.length === 0 ||
                  !canDownloadOfficeReport ||
                  consumingDownload
                }
                onClick={() => void handleDownloadOfficeReport('pdf')}
                title={
                  !canDownloadOfficeReport
                    ? 'Inahitaji ruhusa ya Katibu Mkuu Mtendaji kabla ya siku ya mwisho'
                    : undefined
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              >
                {!canDownloadOfficeReport ? (
                  <Lock className="w-3.5 h-3.5 text-amber-700" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {consumingDownload ? 'Inapakua...' : 'Pakua PDF'}
              </button>
              <button
                type="button"
                disabled={
                  activeReportRows.length === 0 ||
                  !canDownloadOfficeReport ||
                  consumingDownload
                }
                onClick={() => void handleDownloadOfficeReport('docx')}
                title={
                  !canDownloadOfficeReport
                    ? 'Inahitaji ruhusa ya Katibu Mkuu Mtendaji kabla ya siku ya mwisho'
                    : undefined
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              >
                {!canDownloadOfficeReport ? (
                  <Lock className="w-3.5 h-3.5 text-amber-700" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                {consumingDownload ? 'Inapakua...' : 'Pakua Word (.docx)'}
              </button>
              {showEarlyDownloadRequestUi && !hasApprovedOneTimeDownload && (
                <button
                  type="button"
                  disabled={!isAdmin && currentDownloadRequest?.status === 'pending'}
                  onClick={() => {
                    if (isPreviewingOtherOffice) {
                      setFeedback(
                        `Hili ni hakikisho la Admin: Katibu na Naibu Katibu wote wa ${currentOffice?.shortName} wanaona kitufe hiki na wakibonyeza ombi linakuja kwenye kichupo cha 3. Merge Ripoti Zote.`,
                      );
                      return;
                    }
                    setShowDownloadRequestForm((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {currentDownloadRequest?.status === 'pending'
                    ? 'Ombi Linasubiri Idhini...'
                    : currentDownloadRequest?.status === 'consumed' ||
                        currentDownloadRequest?.status === 'rejected'
                      ? 'Omba Tena Kudownload'
                      : 'Naomba Kudownload Kabla ya Muda'}
                </button>
              )}
              <button
                type="button"
                disabled={
                  submittingReport ||
                  activeReportRows.length === 0 ||
                  isSubmissionLockedForLeader
                }
                onClick={() => void handleSubmitMonthlyReport()}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-40 ${
                  isDeadlineExpired && !isForceClosed && !isSubmissionLockedForLeader
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-blue-900 hover:bg-blue-950'
                }`}
              >
                {isSubmissionLockedForLeader ? <Lock className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                {isSubmissionLockedForLeader
                  ? currentOfficeSubmission?.status === 'merged'
                    ? 'Imeshaunganishwa (Merged)'
                    : isForceClosed
                      ? 'Mwezi Umefungwa'
                      : 'Imeshawasilishwa (Imefungwa)'
                  : submittingReport
                    ? 'Inatuma...'
                    : isAdmin && currentOfficeSubmission
                      ? 'Sasisha & Tuma Tena kwa Katibu Mkuu'
                      : isDeadlineExpired
                        ? 'Tuma Ripoti (Nje ya Muda + Onyo)'
                        : 'Tuma Ripoti kwa Katibu Mkuu Mtendaji'}
              </button>
            </div>
          </div>

          {/* (Early download status banner & request form are rendered globally above Tab 1 & Tab 2) */}

          {/* Official Report Sheet Preview (Matches User's Exact Format) */}
          <div className="bg-white border border-slate-300 rounded-xl p-4 sm:p-8 md:p-12 max-w-5xl mx-auto font-official-doc text-black">
            <div className="max-w-[710px] mx-auto flex items-center justify-center gap-2 sm:gap-4">
              <div className="shrink-0">
                <UdomEmblem dataUrl={branding.udomLogoDataUrl} alt="UDOM" size={0} className="w-[64px] h-[64px] sm:w-[102px] sm:h-[102px]" />
              </div>
              <div className="text-center flex-1 min-w-0 leading-snug">
                <p className="font-bold text-xs sm:text-base">CHUO KIKUU CHA DODOMA</p>
                <p className="font-bold text-[11px] sm:text-sm">NDAKI YA SAYANSI ASILIA NA HISABATI</p>
                <p className="font-bold text-[11px] sm:text-sm">SERIKALI YA WANAFUNZI (UDOSO)</p>
                <p className="font-bold text-[11px] sm:text-sm">{currentOffice?.name}</p>
                <p className="text-[10px] sm:text-xs mt-1 break-words">
                  S.L.P 259, DODOMA · {branding.footerContact}
                </p>
              </div>
              <div className="shrink-0">
                <UdosoEmblem dataUrl={branding.udosoLogoDataUrl} alt="UDOSO" size={0} className="w-[70px] h-[70px] sm:w-[112px] sm:h-[112px]" />
              </div>
            </div>

            <div className="mt-3 mb-6">
              <OfficialHeaderBar
                colors={branding.headerBarColors}
                heightPx={branding.headerBarHeightPx ?? 3}
                widthPct={branding.headerBarWidthPct ?? 92}
              />
            </div>

            <h2 className="text-center font-bold text-xs sm:text-sm md:text-base mb-6">{officeHeading}</h2>

            {activeReportRows.length === 0 ? (
              <p className="text-center text-sm text-slate-500 py-8">
                Hakuna matukio yaliyorekodiwa kwa mwezi huu (siku zisizo na matukio hazionyeshwi).
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-black text-xs md:text-sm">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-black px-2 py-2 text-center w-12">S/N</th>
                      <th className="border border-black px-2 py-2 text-left w-28">TAREHE</th>
                      <th className="border border-black px-2 py-2 text-left w-48">TUKIO</th>
                      <th className="border border-black px-2 py-2 text-left">UTEKELEZAJI</th>
                      <th className="border border-black px-2 py-2 text-left w-32">HATUA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeReportRows.map((row) => (
                      <tr key={row.sn} className="align-top">
                        <td className="border border-black px-2 py-2 text-center">{row.sn}</td>
                        <td className="border border-black px-2 py-2 whitespace-nowrap">
                          {row.tarehe}
                        </td>
                        <td className="border border-black px-2 py-2">{row.tukio}</td>
                        <td className="border border-black px-2 py-2">{row.utekelezaji}</td>
                        <td className="border border-black px-2 py-2">{row.hatua}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-8 text-sm space-y-3">
              <p className="font-bold">Imeandaliwa na,</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {officeLeaders.map((sig, i) => (
                  <div key={i} className="leading-snug">
                    <p className="font-bold">{sig.fullName}</p>
                    <p>{sig.title}</p>
                    <p className="font-bold">UDOSO CNMS {branding.academicYear}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'merge' && isAdmin && (
        <div className="space-y-6">
          {/* Daily Compliance & Automated Defaulter-Only Multi-Day Reminder Center */}
          <div className="bg-white border border-emerald-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-700" />
                  Ufuatiliaji wa Kumbukumbu za Siku Zote &amp; Kikumbusho Kwenye Group la Viongozi
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Mfumo hukagua siku zote zisizojazwa tangu tarehe ya kuanza ({formatDisplayDateFromIso(cumulativeCompliance.startDateKey)}) hadi leo/tarehe ya mwisho. Kiongozi akishajaza siku zote jina lake huondoka moja kwa moja.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setReminderMode('cumulative')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                      reminderMode === 'cumulative'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Siku Zote Zilizokosa
                  </button>
                  <button
                    type="button"
                    onClick={() => setReminderMode('single')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                      reminderMode === 'single'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Siku Moja
                  </button>
                </div>
                {reminderMode === 'single' && (
                  <input
                    type="date"
                    value={reminderDateIso}
                    onChange={(e) => {
                      const val = e.target.value;
                      setReminderDateIso(val);
                      if (val && val.length >= 7) {
                        setMonthKey(val.slice(0, 7));
                      }
                    }}
                    className="px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 rounded-lg bg-white"
                  />
                )}
              </div>
            </div>

            {reminderMode === 'cumulative' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="border border-emerald-200 bg-emerald-50/50 rounded-lg p-3 space-y-1.5">
                  <p className="font-bold text-emerald-950">
                    Waliokamilisha Siku Zote ({cumulativeCompliance.completedOffices.length}/8 Ofisi · Wameondolewa)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {cumulativeCompliance.completedOffices.length === 0 ? (
                      <span className="text-[11px] text-slate-500">Bado hakuna ofisi iliyokamilisha siku zote mfululizo.</span>
                    ) : (
                      cumulativeCompliance.completedOffices.map((o) => (
                        <span
                          key={o.id}
                          className="px-2 py-0.5 text-[11px] font-medium bg-white border border-emerald-200 text-emerald-900 rounded"
                        >
                          {o.shortName}
                        </span>
                      ))
                    )}
                  </div>
                </div>
                <div className="border border-amber-200 bg-amber-50/50 rounded-lg p-3 space-y-1.5">
                  <p className="font-bold text-amber-950">
                    Waliokosa Siku Za Nyuma ({cumulativeCompliance.pendingLeaders.length} Viongozi)
                  </p>
                  <div className="space-y-1 max-h-44 overflow-y-auto">
                    {cumulativeCompliance.pendingLeaders.length === 0 ? (
                      <span className="text-[11px] text-emerald-800 font-semibold">
                        Wote wamekamilisha siku zote!
                      </span>
                    ) : (
                      cumulativeCompliance.pendingLeaders.map((item) => (
                        <div
                          key={item.leader.id}
                          className="px-2 py-1 text-[11px] bg-white border border-amber-200 text-amber-950 rounded flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold truncate">{item.leader.fullName}</span>
                          <span className="font-mono-tabular text-red-700 shrink-0">
                            Siku {item.missingCount}:{' '}
                            {item.missingDates
                              .slice(0, 4)
                              .map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`)
                              .join(', ')}
                            {item.missingDates.length > 4
                              ? ` +${item.missingDates.length - 4}`
                              : ''}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="border border-emerald-200 bg-emerald-50/50 rounded-lg p-3 space-y-1.5">
                  <p className="font-bold text-emerald-950">
                    Waliokamilisha ({dailyCompliance.completedOffices.length}/8 Ofisi · Wameondolewa)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {dailyCompliance.completedOffices.length === 0 ? (
                      <span className="text-[11px] text-slate-500">Bado hakuna ofisi iliyorekodi tarehe hii.</span>
                    ) : (
                      dailyCompliance.completedOffices.map((o) => (
                        <span
                          key={o.id}
                          className="px-2 py-0.5 text-[11px] font-medium bg-white border border-emerald-200 text-emerald-900 rounded"
                        >
                          {o.shortName}
                        </span>
                      ))
                    )}
                  </div>
                </div>
                <div className="border border-amber-200 bg-amber-50/50 rounded-lg p-3 space-y-1.5">
                  <p className="font-bold text-amber-950">
                    Wanaohitaji Kikumbusho ({dailyCompliance.pendingLeaders.length} Viongozi)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {dailyCompliance.pendingLeaders.length === 0 ? (
                      <span className="text-[11px] text-emerald-800 font-semibold">
                        Wote wamekamilisha tarehe hii!
                      </span>
                    ) : (
                      dailyCompliance.pendingLeaders.map((l) => (
                        <span
                          key={l.id}
                          className="px-2 py-0.5 text-[11px] font-medium bg-white border border-amber-200 text-amber-950 rounded"
                        >
                          {l.fullName}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            <LeadersGroupDispatchPanel
              compact
              heading={
                reminderMode === 'cumulative'
                  ? `Kikumbusho cha Siku Zote Zilizokosa (${formatDisplayDateFromIso(cumulativeCompliance.startDateKey)} – ${formatDisplayDateFromIso(cumulativeCompliance.endDateKey)})`
                  : `Kikumbusho cha Ripoti (${dailyCompliance.displayDate})`
              }
              subheading={
                leadersGroupTarget.length > 0
                  ? `Tayari kutumwa kwenda ${leadersGroupTarget[0].label}.`
                  : 'Kidokezo: Weka link ya Group la Viongozi kwenye Admin & Nembo Kuu -> Magroup ya WhatsApp ili kitufe cha "Fungua Group la Viongozi" kionekane hapa.'
              }
              defaultMessage={activeReminderMessage}
              targetGroups={leadersGroupTarget}
              onAfterAction={(msg) => setFeedback(msg)}
            />
          </div>

          {/* Admin Approval Panel: One-Time Early Report Download Requests */}
          <div className="bg-white border border-amber-200 rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                  Maombi ya Kudownload Ripoti Kabla ya Muda ({monthLabelSw})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ruhusu sekretarieti husika kupakua ripoti <strong>mara moja pekee</strong> kabla ya siku ya mwisho. Baada ya kupakua, ruhusa hujifunga yenyewe.
                </p>
              </div>
              {pendingDownloadRequestsCount > 0 ? (
                <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                  {pendingDownloadRequestsCount} Yanasubiri Idhini
                </span>
              ) : (
                <span className="px-2.5 py-1 text-[11px] font-medium rounded-full bg-slate-100 text-slate-600">
                  Hakuna Maombi Mapya
                </span>
              )}
            </div>

            {downloadRequests.length === 0 ? (
              <div className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg px-4 py-3">
                Hakuna sekretarieti iliyoomba kudownload ripoti kabla ya muda kwa mwezi huu ({monthLabelSw}). Pindi kiongozi atakapobonyeza &ldquo;Naomba Kudownload Kabla ya Muda&rdquo;, ombi lake litatokea hapa mara moja.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {downloadRequests.map((reqItem) => {
                  const isBusy = processingRequestId === reqItem.id;
                  return (
                    <div
                      key={reqItem.id}
                      className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        reqItem.status === 'pending' ? 'bg-amber-50/50' : 'bg-white'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            {reqItem.officeName}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                              reqItem.status === 'pending'
                                ? 'bg-amber-100 text-amber-900'
                                : reqItem.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : reqItem.status === 'consumed'
                                    ? 'bg-slate-200 text-slate-700'
                                    : 'bg-rose-100 text-rose-900'
                            }`}
                          >
                            {reqItem.status === 'pending'
                              ? 'Inasubiri Idhini'
                              : reqItem.status === 'approved'
                                ? 'Imeruhusiwa (Mara 1)'
                                : reqItem.status === 'consumed'
                                  ? `Imepakuliwa (${reqItem.consumedFormat.toUpperCase() || 'OK'})`
                                  : 'Imekataliwa'}
                          </span>
                          {reqItem.requestCount > 1 && (
                            <span className="text-[10px] font-medium text-slate-500">
                              Ombi #{reqItem.requestCount}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600">
                          Mwombaji: <strong className="text-slate-800">{reqItem.requestedByName}</strong>
                          {reqItem.requestedAtIso && (
                            <> · {formatSwahiliDateTimeLabel(reqItem.requestedAtIso)}</>
                          )}
                        </p>
                        {reqItem.reason && (
                          <p className="text-[11px] text-slate-700 italic">
                            &ldquo;{reqItem.reason}&rdquo;
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {reqItem.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleAdminDecisionDownloadRequest(reqItem, 'approved')
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {isBusy ? 'Inahifadhi...' : 'Ruhusu Mara Moja'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleAdminDecisionDownloadRequest(reqItem, 'rejected')
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg disabled:opacity-50"
                            >
                              <X className="w-3.5 h-3.5" />
                              Kataa
                            </button>
                          </>
                        ) : reqItem.status === 'approved' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleAdminDecisionDownloadRequest(reqItem, 'rejected')
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
                          >
                            <Lock className="w-3 h-3" />
                            Ondoa Ruhusa
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Admin Uniform Monthly Cutoff & Submission Schedule Configuration */}
          <form
            onSubmit={handleSaveReportSettings}
            className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-900" />
                  Udhibiti wa Usawa wa Kurekodi &amp; Muda wa Mwisho ({monthLabelSw})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chagua tarehe ya kuanza, muda wa mwisho wa kujaza kumbukumbu za siku (kawaida Tarehe 24 Saa 6:00 Mchana), na muda wa mwisho wa kutuma ripoti kwa Katibu Mkuu (Tarehe 24 Saa 8:00 Mchana) ili ofisi zote ziwe na usawa.
                </p>
              </div>
              <button
                type="button"
                onClick={handleApplyOfficial24thSchedule}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg"
              >
                <CalendarCheck2 className="w-3.5 h-3.5" />
                Weka Ratiba Rasmi (Tarehe 24 · Saa 6 &amp; Saa 8)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tarehe ya Kuanza Kurekodi
                </label>
                <input
                  type="date"
                  value={trackingStartInput}
                  onChange={(e) => setTrackingStartInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mwisho wa Kujaza Kumbukumbu za Siku (Saa 6 Mchana)
                </label>
                <input
                  type="datetime-local"
                  value={recordDeadlineInput}
                  onChange={(e) => setRecordDeadlineInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mwisho wa Kutuma Ripoti kwa Katibu Mkuu (Saa 8 Mchana)
                </label>
                <input
                  type="datetime-local"
                  value={deadlineInput}
                  onChange={(e) => setDeadlineInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceClosedInput}
                  onChange={(e) => setForceClosedInput(e.target.checked)}
                />
                Funga Mwezi Moja kwa Moja (Zima kurekodi &amp; kutuma)
              </label>
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingSettings ? 'Inahifadhi...' : 'Hifadhi Mipangilio ya Usawa'}
              </button>
            </div>
          </form>

          {/* Submission Matrix for all 8 units */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Hali ya Ripoti za Ofisi ya Gavana na Sekretarieti Zote (Mwezi {monthLabelSw})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ripoti zinazowasilishwa tu ndizo huunganishwa. Unaweza pia kuhariri jedwali lolote kimya kimya hapa chini au kubadilisha jedwali lote kwa Paste.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={mergingAll || submittedReportsList.length === 0}
                  onClick={() => void handleMergeAllReports()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-40"
                >
                  <Layers className="w-4 h-4" />
                  {mergingAll
                    ? 'Inaunganisha...'
                    : mergedReport && pendingLateCount > 0
                      ? `Sasisha Merge (+${pendingLateCount} Zilizochelewa)`
                      : mergedReport
                        ? 'Sasisha Merge Ripoti Zote'
                        : `Merge Ripoti Zilizotumwa (${submittedReportsList.length})`}
                </button>
                {mergedReport && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleDownloadMergedReport('pdf')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Pakua Merged PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadMergedReport('docx')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Pakua Merged Word (.docx)
                    </button>
                  </>
                )}
              </div>
            </div>

            {mergedReport && pendingLateCount > 0 && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 text-xs text-blue-950">
                Kuna sekretarieti <span className="font-bold">{pendingLateCount}</span> ambazo zimewasilisha baada ya merge iliyopita. Bofya <span className="font-semibold">&ldquo;Sasisha Merge (+{pendingLateCount} Zilizochelewa)&rdquo;</span> hapo juu kuziingiza kwenye Ripoti Kuu.
              </div>
            )}

            {(() => {
              const classifyOffice = (officeId: OfficeId) => {
                const sub = monthlyReports.find((r) => r.officeId === officeId);
                const isSubmitted =
                  Boolean(sub) && (sub?.status === 'submitted' || sub?.status === 'merged');
                if (!isSubmitted || !sub) return 'not_submitted' as const;
                const isLate =
                  sub.submittedOnTime === false || (sub.lateByMinutes ?? 0) > 0;
                return isLate ? ('late' as const) : ('on_time' as const);
              };

              const onTimeCount = offices.filter((o) => classifyOffice(o.id) === 'on_time').length;
              const lateCount = offices.filter((o) => classifyOffice(o.id) === 'late').length;
              const notSubmittedCount = offices.filter(
                (o) => classifyOffice(o.id) === 'not_submitted',
              ).length;

              const visibleOffices = offices.filter((o) => {
                if (reportFilter === 'all') return true;
                return classifyOffice(o.id) === reportFilter;
              });

              return (
                <>
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
                      Chuja (Filter):
                    </span>
                    {[
                      {
                        id: 'all' as const,
                        label: `Zote (${offices.length})`,
                        activeCls: 'bg-slate-900 text-white border-slate-900',
                        idleCls: 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50',
                      },
                      {
                        id: 'on_time' as const,
                        label: `Ndani ya Muda (${onTimeCount})`,
                        activeCls: 'bg-emerald-700 text-white border-emerald-700',
                        idleCls: 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100',
                      },
                      {
                        id: 'late' as const,
                        label: `Nje ya Muda / Waliochelewa (${lateCount})`,
                        activeCls: 'bg-rose-700 text-white border-rose-700',
                        idleCls: 'bg-rose-50 text-rose-900 border-rose-200 hover:bg-rose-100',
                      },
                      {
                        id: 'not_submitted' as const,
                        label: `Bado Hawajatuma (${notSubmittedCount})`,
                        activeCls: 'bg-amber-700 text-white border-amber-700',
                        idleCls: 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100',
                      },
                    ].map((btn) => (
                      <button
                        key={btn.id}
                        type="button"
                        onClick={() => setReportFilter(btn.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                          reportFilter === btn.id ? btn.activeCls : btn.idleCls
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>

                  {visibleOffices.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-lg">
                      Hakuna sekretarieti/ofisi inayolingana na kichujio hiki kwa sasa.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {visibleOffices.map((office) => {
                        const sub = monthlyReports.find((r) => r.officeId === office.id);
                        const isSubmitted =
                          sub && (sub.status === 'submitted' || sub.status === 'merged');
                        const isPendingMerge = sub?.status === 'submitted';
                        const isMergedStatus = sub?.status === 'merged';
                        const isLate =
                          isSubmitted &&
                          (sub?.submittedOnTime === false || (sub?.lateByMinutes ?? 0) > 0);
                        return (
                          <div
                            key={office.id}
                            className={`p-3 rounded-lg border text-left space-y-2 ${
                              isLate
                                ? 'bg-rose-50/70 border-rose-300'
                                : isMergedStatus
                                  ? 'bg-emerald-50/70 border-emerald-200'
                                  : isPendingMerge
                                    ? 'bg-blue-50/70 border-blue-200'
                                    : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (!sub) return;
                                setPreviewOfficeId(office.id);
                                setActiveTab('preview');
                              }}
                              disabled={!sub}
                              className="w-full text-left disabled:cursor-default space-y-1"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[11px] font-mono-tabular text-slate-500">
                                  #{office.order}
                                </span>
                                {isSubmitted ? (
                                  <span
                                    className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${
                                      isLate
                                        ? 'bg-rose-100 text-rose-900 border-rose-300'
                                        : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                    }`}
                                  >
                                    {isLate
                                      ? `Nje ya Muda (+${formatLateDurationSw(
                                          sub?.lateByMinutes || 1,
                                        )})`
                                      : 'Ndani ya Muda'}
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded border bg-white text-slate-600 border-slate-300">
                                    Haijawasilishwa
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {office.shortName}
                              </p>
                              <p className="text-[11px] font-medium">
                                {isMergedStatus ? (
                                  <span className="text-emerald-800">
                                    Imeunganishwa ({sub.rows.length} matukio) · Tazama
                                  </span>
                                ) : isPendingMerge ? (
                                  <span className="text-blue-900">
                                    Imewasilishwa ({sub.rows.length}) · Inasubiri Merge
                                  </span>
                                ) : isSubmitted ? (
                                  <span className="text-emerald-800">
                                    Imetumwa ({sub.rows.length} matukio)
                                  </span>
                                ) : (
                                  <span className="text-slate-500">Bado haijawasilishwa</span>
                                )}
                              </p>
                              {isLate && sub?.submissionWarning && (
                                <p className="text-[10px] text-rose-800 leading-snug line-clamp-2">
                                  {sub.submissionWarning}
                                </p>
                              )}
                              {isSubmitted && sub?.submittedAtIso && (
                                <p className="text-[10px] font-mono-tabular text-slate-500">
                                  Ilitumwa: {formatSwahiliDateTimeLabel(sub.submittedAtIso)}
                                </p>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPasteReplaceModalOfficeId(office.id);
                                setPasteTableText('');
                              }}
                              className="w-full inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-900 bg-white border border-slate-300 rounded hover:bg-slate-50"
                            >
                              <Upload className="w-3 h-3" />
                              Pandisha / Badilisha Jedwali
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          {/* Merged Full Report Preview + Katibu Mkuu Silent Editor */}
          {mergedReport && (
            <div className="bg-white border border-slate-300 rounded-xl p-4 sm:p-8 md:p-12 max-w-5xl mx-auto font-official-doc text-black space-y-6">
              <div className="max-w-[710px] mx-auto flex items-center justify-center gap-2 sm:gap-4">
                <div className="shrink-0">
                  <UdomEmblem dataUrl={branding.udomLogoDataUrl} alt="UDOM" size={0} className="w-[64px] h-[64px] sm:w-[102px] sm:h-[102px]" />
                </div>
                <div className="text-center flex-1 min-w-0 leading-snug">
                  <p className="font-bold text-xs sm:text-base">CHUO KIKUU CHA DODOMA</p>
                  <p className="font-bold text-[11px] sm:text-sm">NDAKI YA SAYANSI ASILIA NA HISABATI</p>
                  <p className="font-bold text-[11px] sm:text-sm">SERIKALI YA WANAFUNZI (UDOSO)</p>
                  <p className="font-bold text-[11px] sm:text-sm">OFISI YA GAVANA CNMS</p>
                  <p className="text-[10px] sm:text-xs mt-1 break-words">
                    S.L.P 259, DODOMA · {branding.footerContact}
                  </p>
                </div>
                <div className="shrink-0">
                  <UdosoEmblem dataUrl={branding.udosoLogoDataUrl} alt="UDOSO" size={0} className="w-[70px] h-[70px] sm:w-[112px] sm:h-[112px]" />
                </div>
              </div>

              <OfficialHeaderBar
                colors={branding.headerBarColors}
                heightPx={branding.headerBarHeightPx ?? 3}
                widthPct={branding.headerBarWidthPct ?? 92}
              />

              <h2 className="text-center font-bold text-xs sm:text-sm md:text-base">
                {mergedReport.heading}
              </h2>

              <div className="space-y-8">
                {mergedReport.sections.map((sec) => {
                  const isEditingThis = editingMergedOfficeId === sec.officeId;
                  return (
                    <div key={sec.officeId} className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-bold text-xs sm:text-sm md:text-base">
                          {sec.officeOrder}. {sec.sectionTitle}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5 font-sans">
                          <button
                            type="button"
                            onClick={() => void handleCopyOfficeTable(sec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                            title="Nakili jedwali lote la ofisi hii (TSV ya Excel/Word)"
                          >
                            <Copy className="w-3 h-3" />
                            Copy Jedwali
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPasteReplaceModalOfficeId(sec.officeId);
                              setPasteTableText(
                                sec.rows
                                  .map((r, i) =>
                                    [
                                      r.sn || i + 1,
                                      r.tarehe,
                                      r.tukio,
                                      r.utekelezaji,
                                      r.hatua,
                                    ].join('\t'),
                                  )
                                  .join('\n'),
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-md"
                          >
                            <Upload className="w-3 h-3" />
                            Badilisha Jedwali Lote
                          </button>
                          {!isEditingThis ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMergedOfficeId(sec.officeId);
                                setEditingMergedRows(
                                  sec.rows.map((r) => ({ ...r })),
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-md"
                            >
                              <Pencil className="w-3 h-3" />
                              Hariri Mistari (Kimya)
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={savingMergedEdit}
                                onClick={() =>
                                  void persistSilentOfficeTableEdit(
                                    sec.officeId,
                                    editingMergedRows,
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                              >
                                <Save className="w-3 h-3" />
                                {savingMergedEdit ? 'Inahifadhi...' : 'Hifadhi Kimya'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMergedOfficeId(null);
                                  setEditingMergedRows([]);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 rounded-md"
                              >
                                Ghairi
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isEditingThis ? (
                        <div className="space-y-2 font-sans border border-amber-300 bg-amber-50/40 rounded-lg p-3">
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse border border-slate-300 text-xs bg-white">
                              <thead>
                                <tr className="bg-slate-100">
                                  <th className="border border-slate-300 px-2 py-1.5 w-10">S/N</th>
                                  <th className="border border-slate-300 px-2 py-1.5 w-28">TAREHE</th>
                                  <th className="border border-slate-300 px-2 py-1.5 w-44">TUKIO</th>
                                  <th className="border border-slate-300 px-2 py-1.5">UTEKELEZAJI</th>
                                  <th className="border border-slate-300 px-2 py-1.5 w-32">HATUA</th>
                                  <th className="border border-slate-300 px-2 py-1.5 w-10">Futa</th>
                                </tr>
                              </thead>
                              <tbody>
                                {editingMergedRows.map((row, idx) => (
                                  <tr key={idx} className="align-top">
                                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono-tabular">
                                      {idx + 1}
                                    </td>
                                    <td className="border border-slate-300 p-1">
                                      <input
                                        type="text"
                                        value={row.tarehe}
                                        onChange={(e) => {
                                          const next = [...editingMergedRows];
                                          next[idx] = { ...next[idx], tarehe: e.target.value };
                                          setEditingMergedRows(next);
                                        }}
                                        className="w-full px-1.5 py-1 text-xs border border-slate-200 rounded"
                                      />
                                    </td>
                                    <td className="border border-slate-300 p-1">
                                      <textarea
                                        rows={2}
                                        value={row.tukio}
                                        onChange={(e) => {
                                          const next = [...editingMergedRows];
                                          next[idx] = { ...next[idx], tukio: e.target.value };
                                          setEditingMergedRows(next);
                                        }}
                                        className="w-full px-1.5 py-1 text-xs border border-slate-200 rounded"
                                      />
                                    </td>
                                    <td className="border border-slate-300 p-1">
                                      <textarea
                                        rows={2}
                                        value={row.utekelezaji}
                                        onChange={(e) => {
                                          const next = [...editingMergedRows];
                                          next[idx] = {
                                            ...next[idx],
                                            utekelezaji: e.target.value,
                                          };
                                          setEditingMergedRows(next);
                                        }}
                                        className="w-full px-1.5 py-1 text-xs border border-slate-200 rounded"
                                      />
                                    </td>
                                    <td className="border border-slate-300 p-1">
                                      <input
                                        type="text"
                                        value={row.hatua}
                                        onChange={(e) => {
                                          const next = [...editingMergedRows];
                                          next[idx] = { ...next[idx], hatua: e.target.value };
                                          setEditingMergedRows(next);
                                        }}
                                        className="w-full px-1.5 py-1 text-xs border border-slate-200 rounded"
                                      />
                                    </td>
                                    <td className="border border-slate-300 p-1 text-center">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditingMergedRows((prev) =>
                                            prev.filter((_, i) => i !== idx),
                                          )
                                        }
                                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingMergedRows((prev) => [
                                ...prev,
                                {
                                  sn: prev.length + 1,
                                  tarehe: formatDisplayDateFromIso(getTodayIso()),
                                  tukio: '',
                                  utekelezaji: '',
                                  hatua: 'Kwa taarifa',
                                },
                              ])
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-white border border-blue-200 rounded-md hover:bg-blue-50"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Ongeza Mstari Mpya
                          </button>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse border border-black text-xs md:text-sm">
                            <thead>
                              <tr className="bg-slate-100">
                                <th className="border border-black px-2 py-2 text-center w-12">
                                  S/N
                                </th>
                                <th className="border border-black px-2 py-2 text-left w-28">
                                  TAREHE
                                </th>
                                <th className="border border-black px-2 py-2 text-left w-48">
                                  TUKIO
                                </th>
                                <th className="border border-black px-2 py-2 text-left">
                                  UTEKELEZAJI
                                </th>
                                <th className="border border-black px-2 py-2 text-left w-32">
                                  HATUA
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {sec.rows.map((r, idx) => (
                                <tr key={idx} className="align-top">
                                  <td className="border border-black px-2 py-2 text-center">
                                    {r.sn || idx + 1}
                                  </td>
                                  <td className="border border-black px-2 py-2 whitespace-nowrap">
                                    {r.tarehe}
                                  </td>
                                  <td className="border border-black px-2 py-2">{r.tukio}</td>
                                  <td className="border border-black px-2 py-2">{r.utekelezaji}</td>
                                  <td className="border border-black px-2 py-2">{r.hatua}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pt-6 text-sm leading-snug">
                <p className="font-bold mb-2">IMEANDALIWA NA:</p>
                <p className="font-bold">{mergedReport.preparedByName}</p>
                <p className="font-bold">{mergedReport.preparedByTitle}</p>
                <p className="font-bold">UDOSO CNMS {branding.academicYear}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Full-Table Copy & Replace Modal for Katibu Mkuu Mtendaji */}
      {isAdmin && pasteReplaceModalOfficeId && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Badilisha Jedwali Kamili ·{' '}
                  {offices.find((o) => o.id === pasteReplaceModalOfficeId)?.name}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Bandika (Paste) jedwali kutoka Word/Excel (safu zilizotenganishwa na Tab au |):{' '}
                  <span className="font-mono-tabular">S/N | TAREHE | TUKIO | UTEKELEZAJI | HATUA</span>.
                  Ripoti ya ofisi husika na Ripoti Kuu zitasasishwa kimya kimya.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPasteReplaceModalOfficeId(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              rows={8}
              value={pasteTableText}
              onChange={(e) => setPasteTableText(e.target.value)}
              placeholder={'1\t02/12/2026\tKikao cha Kamati\tTumekaa kikao...\tKwa taarifa'}
              className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg"
            />

            {parsedPasteRows.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-emerald-800">
                  Muhtasari wa Mistari Iliyosomwa ({parsedPasteRows.length}):
                </p>
                <div className="max-h-52 overflow-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-slate-50 sticky top-0">
                      <tr>
                        <th className="border-b border-slate-200 px-2 py-1.5 text-center">S/N</th>
                        <th className="border-b border-slate-200 px-2 py-1.5 text-left">TAREHE</th>
                        <th className="border-b border-slate-200 px-2 py-1.5 text-left">TUKIO</th>
                        <th className="border-b border-slate-200 px-2 py-1.5 text-left">UTEKELEZAJI</th>
                        <th className="border-b border-slate-200 px-2 py-1.5 text-left">HATUA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsedPasteRows.map((r) => (
                        <tr key={r.sn} className="border-b border-slate-100 align-top">
                          <td className="px-2 py-1 text-center">{r.sn}</td>
                          <td className="px-2 py-1 whitespace-nowrap">{r.tarehe}</td>
                          <td className="px-2 py-1">{r.tukio}</td>
                          <td className="px-2 py-1">{r.utekelezaji}</td>
                          <td className="px-2 py-1">{r.hatua}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPasteReplaceModalOfficeId(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Ghairi
              </button>
              <button
                type="button"
                disabled={savingMergedEdit || parsedPasteRows.length === 0}
                onClick={() =>
                  void persistSilentOfficeTableEdit(
                    pasteReplaceModalOfficeId,
                    parsedPasteRows,
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                {savingMergedEdit
                  ? 'Inahifadhi...'
                  : `Hifadhi Jedwali Jipya (${parsedPasteRows.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminPasswordModal
        open={pendingDeleteLog !== null}
        mode="confirm_delete"
        title="Thibitisha Kufuta Tukio la Siku"
        description="Kumbukumbu hii itafutwa kabisa kutoka mfumo wa UDOSO-CNMS. Weka nywila ya Admin ili kuendelea."
        itemCountLabel={
          pendingDeleteLog
            ? `${pendingDeleteLog.displayDate} — ${pendingDeleteLog.tukio}`
            : undefined
        }
        onClose={() => setPendingDeleteLog(null)}
        onVerified={async () => {
          if (pendingDeleteLog) {
            await handleDeleteLog(pendingDeleteLog.id);
          }
        }}
      />
    </div>
  );
};
