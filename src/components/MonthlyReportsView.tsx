import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarX2,
  CheckCircle2,
  Download,
  FileText,
  Layers,
  Lock,
  Pencil,
  Plus,
  Save,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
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
import { exportReportToDocx, exportReportToPdf } from '../lib/reportExporters';
import type {
  DailyActivityLog,
  MergedReport,
  MergedReportSection,
  MonthlyReport,
  ReportRow,
  ReportSignatoryInfo,
} from '../types/udoso';
import { AdminPasswordModal } from './AdminPasswordModal';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';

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

export const MonthlyReportsView: React.FC = () => {
  const {
    firebaseUser,
    userAccount,
    branding,
    offices,
    leaders,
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

  // Firestore data
  const [officeLogs, setOfficeLogs] = useState<DailyActivityLog[]>([]);
  const [monthlyReports, setMonthlyReports] = useState<MonthlyReport[]>([]);
  const [mergedReport, setMergedReport] = useState<MergedReport | null>(null);
  const [submittingReport, setSubmittingReport] = useState<boolean>(false);
  const [mergingAll, setMergingAll] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
        const list = snap.docs
          .map((d) => d.data() as DailyActivityLog)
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
    return () => unsub();
  }, [firebaseUser, userAccount?.active, isAdmin, monthKey]);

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

  const activeReportRows: ReportRow[] = useMemo(() => {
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
  }, [officeLogs, currentOfficeSubmission]);

  const isLockedForLeader =
    !isAdmin &&
    (currentOfficeSubmission?.status === 'submitted' ||
      currentOfficeSubmission?.status === 'merged');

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
    return `RIPOTI YA UTEKELEZAJI WA SHUGHULI ZA ${currentOffice?.name || 'SEKRETARIETI CNMS'} KWA MWEZI ${monthLabelSw}.`;
  }, [currentOffice?.name, monthLabelSw]);

  const resetLogForm = () => {
    setEditingLog(null);
    setTukio('');
    setUtekelezaji('');
    setCustomDisplayDate('');
    setHatua('Kwa taarifa');
    setIsNoActivity(false);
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
    setFeedback(null);
    setErrorMsg(null);
  };

  const handleSaveDailyLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount) return;
    if (isLockedForLeader) {
      setErrorMsg(
        'Ripoti ya mwezi huu imeshawasilishwa kwa Katibu Mkuu Mtendaji. Hairuhusiwi kuhariri tena.',
      );
      return;
    }
    setErrorMsg(null);
    setFeedback(null);

    if (!isNoActivity && (!tukio.trim() || !utekelezaji.trim())) {
      setErrorMsg('Tafadhali jaza Tukio na Utekelezaji, au chagua "Hakuna kilichofanyika".');
      return;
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
    if (isLockedForLeader) {
      setErrorMsg(
        'Ripoti hii imeshawasilishwa kwa Katibu Mkuu Mtendaji na imefungwa.',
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
        `Ripoti ya ${currentOffice.shortName} kwa mwezi ${monthLabelSw} imetumwa kikamilifu kwa Katibu Mkuu Mtendaji. Haiwezi kuhaririwa tena.`,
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

  const handleDownloadOfficeReport = async (format: 'pdf' | 'docx') => {
    if (!currentOffice) return;
    setErrorMsg(null);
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
      if (format === 'docx') {
        await exportReportToDocx(payload);
      } else {
        exportReportToPdf(payload);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kupakua faili la ripoti.');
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
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  activeTab === 'merge'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                3. Merge Ripoti Zote ({submittedReportsList.length}/8)
              </button>
            )}
          </div>
        </div>
      </div>

      {isLockedForLeader && (
        <div className="flex items-start gap-2.5 text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Ripoti ya <span className="font-semibold">{currentOffice?.shortName}</span> kwa mwezi{' '}
            <span className="font-semibold">{monthLabelSw}</span> imeshawasilishwa kwa Katibu Mkuu Mtendaji. Imefungwa dhidi ya mabadiliko ili kulinda uadilifu wa kumbukumbu.
          </span>
        </div>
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

            {!isNoActivity && (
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

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    HATUA
                  </label>
                  <input
                    type="text"
                    placeholder="Mfano: Kwa taarifa / Zoezi limekamilika / Utekelezaji unaendelea"
                    value={hatua}
                    disabled={isLockedForLeader}
                    onChange={(e) => setHatua(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={savingLog || isLockedForLeader}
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
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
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

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={activeReportRows.length === 0}
                onClick={() => void handleDownloadOfficeReport('pdf')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                Pakua PDF
              </button>
              <button
                type="button"
                disabled={activeReportRows.length === 0}
                onClick={() => void handleDownloadOfficeReport('docx')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              >
                <FileText className="w-3.5 h-3.5" />
                Pakua Word (.docx)
              </button>
              <button
                type="button"
                disabled={
                  submittingReport ||
                  activeReportRows.length === 0 ||
                  isLockedForLeader
                }
                onClick={() => void handleSubmitMonthlyReport()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-40"
              >
                {isLockedForLeader ? <Lock className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                {isLockedForLeader
                  ? currentOfficeSubmission?.status === 'merged'
                    ? 'Imeshaunganishwa (Merged)'
                    : 'Imeshawasilishwa (Imefungwa)'
                  : submittingReport
                    ? 'Inatuma...'
                    : isAdmin && currentOfficeSubmission
                      ? 'Sasisha & Tuma Tena kwa Katibu Mkuu'
                      : 'Tuma Ripoti kwa Katibu Mkuu Mtendaji'}
              </button>
            </div>
          </div>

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
          {/* Submission Matrix for all 8 units */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Hali ya Ripoti za Ofisi ya Gavana na Sekretarieti Zote (Mwezi {monthLabelSw})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ripoti zinazowasilishwa tu ndizo huunganishwa. Kama kuna sekretarieti imechelewa kuwasilisha, ikishatuma bofya tena &ldquo;Sasisha Merge&rdquo; ili iongezwe.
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

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {offices.map((office) => {
                const sub = monthlyReports.find((r) => r.officeId === office.id);
                const isSubmitted = sub && (sub.status === 'submitted' || sub.status === 'merged');
                const isPendingMerge = sub?.status === 'submitted';
                const isMergedStatus = sub?.status === 'merged';
                return (
                  <button
                    key={office.id}
                    type="button"
                    onClick={() => {
                      if (!sub) return;
                      setPreviewOfficeId(office.id);
                      setActiveTab('preview');
                    }}
                    disabled={!sub}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      isMergedStatus
                        ? 'bg-emerald-50/70 border-emerald-200 hover:border-emerald-400 cursor-pointer'
                        : isPendingMerge
                          ? 'bg-blue-50/70 border-blue-200 hover:border-blue-400 cursor-pointer'
                          : 'bg-slate-50 border-slate-200 cursor-default'
                    }`}
                  >
                    <p className="text-[11px] font-mono-tabular text-slate-500">
                      #{office.order}
                    </p>
                    <p className="text-xs font-bold text-slate-900 truncate mt-0.5">
                      {office.shortName}
                    </p>
                    <p className="text-[11px] mt-1 font-medium">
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
                  </button>
                );
              })}
            </div>
          </div>

          {/* Merged Full Report Preview */}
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
                {mergedReport.sections.map((sec) => (
                  <div key={sec.officeId} className="space-y-3">
                    <h3 className="font-bold text-xs sm:text-sm md:text-base">
                      {sec.officeOrder}. {sec.sectionTitle}
                    </h3>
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
                  </div>
                ))}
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
