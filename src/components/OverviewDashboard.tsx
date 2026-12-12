import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CalendarDays,
  ClipboardList,
  FileSpreadsheet,
  Headphones,
  Megaphone,
  ShieldCheck,
  Users,
  Volume2,
} from 'lucide-react';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { formatMonthLabelSw } from '../data/cnmsConstants';
import { getSwahiliTimeGreeting } from '../data/voiceGuideScripts';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { DailyActivityLog, DirectiveAnnouncement, MonthlyReport } from '../types/udoso';

export type NavTab =
  | 'overview'
  | 'directives'
  | 'announcement_studio'
  | 'meetings'
  | 'reports'
  | 'congrats'
  | 'admin';

interface OverviewProps {
  onNavigate: (tab: NavTab) => void;
  onOpenVoiceGuide?: (autoStart?: boolean) => void;
}

function getLeaderInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'UD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const OverviewDashboard: React.FC<OverviewProps> = ({
  onNavigate,
  onOpenVoiceGuide,
}) => {
  const {
    firebaseUser,
    userAccount,
    offices,
    leaders,
    leaderSignatures,
    effectiveOfficeId,
    isAdmin,
  } = useAuth();

  const currentOffice = useMemo(
    () => offices.find((o) => o.id === effectiveOfficeId) || offices[0],
    [offices, effectiveOfficeId],
  );

  const officeLeaders = useMemo(
    () => leaders.filter((l) => l.officeId === effectiveOfficeId),
    [leaders, effectiveOfficeId],
  );

  const currentMonthKey = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const [directiveCount, setDirectiveCount] = useState(0);
  const [unsharedCrCount, setUnsharedCrCount] = useState(0);
  const [monthlyActivityCount, setMonthlyActivityCount] = useState(0);
  const [submittedReportsCount, setSubmittedReportsCount] = useState(0);

  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;

    const dirQuery = isAdmin
      ? collection(db, 'directives')
      : query(
          collection(db, 'directives'),
          where('allowedEmails', 'array-contains', userAccount.emailLower),
        );

    const unsubDir = onSnapshot(
      dirQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as DirectiveAnnouncement);
        setDirectiveCount(list.length);
        const pending = list.filter(
          (d) => !d.waYear1Shared || !d.waYear2Shared || !d.waYear3Shared,
        ).length;
        setUnsharedCrCount(pending);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'directives'),
    );

    const logQuery = isAdmin
      ? query(collection(db, 'activityLogs'), where('monthKey', '==', currentMonthKey))
      : query(
          collection(db, 'activityLogs'),
          where('allowedEmails', 'array-contains', userAccount.emailLower),
        );

    const unsubLogs = onSnapshot(
      logQuery,
      (snap) => {
        const logs = snap.docs
          .map((d) => d.data() as DailyActivityLog)
          .filter(
            (l) =>
              l.officeId === effectiveOfficeId &&
              l.monthKey === currentMonthKey &&
              !l.isNoActivity,
          );
        setMonthlyActivityCount(logs.length);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs'),
    );

    const repQuery = isAdmin
      ? query(collection(db, 'monthlyReports'), where('monthKey', '==', currentMonthKey))
      : query(
          collection(db, 'monthlyReports'),
          where('allowedEmails', 'array-contains', userAccount.emailLower),
        );

    const unsubRep = onSnapshot(
      repQuery,
      (snap) => {
        const reps = snap.docs
          .map((d) => d.data() as MonthlyReport)
          .filter(
            (r) =>
              r.monthKey === currentMonthKey &&
              (isAdmin || r.officeId === effectiveOfficeId),
          );
        setSubmittedReportsCount(reps.length);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'monthlyReports'),
    );

    return () => {
      unsubDir();
      unsubLogs();
      unsubRep();
    };
  }, [
    firebaseUser,
    userAccount?.active,
    userAccount?.emailLower,
    isAdmin,
    currentMonthKey,
    effectiveOfficeId,
  ]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {userAccount && leaderSignatures[userAccount.leaderId]?.photoDataUrl ? (
            <img
              src={leaderSignatures[userAccount.leaderId].photoDataUrl}
              alt={userAccount.fullName}
              className="w-14 h-14 rounded-full object-cover border-2 border-slate-200 shrink-0 bg-white"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-blue-900 text-white font-display font-bold text-lg flex items-center justify-center shrink-0">
              {getLeaderInitials(userAccount?.fullName || 'UD')}
            </div>
          )}
          <div className="space-y-1">
            <p className="text-xs font-medium text-blue-900">
              Serikali ya Wanafunzi UDOSO-CNMS · {currentOffice?.name}
            </p>
            <h1 className="text-2xl font-bold text-slate-900">
              Karibu, {userAccount?.fullName}
            </h1>
            <p className="text-sm text-slate-600">
              {userAccount?.title} · Mwezi wa sasa: {formatMonthLabelSw(currentMonthKey)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('announcement_studio')}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg self-start whitespace-nowrap"
        >
          <Megaphone className="w-4 h-4" />
          Andaa Tangazo Rasmi
        </button>
      </div>

      {/* Personalized Swahili Voice Onboarding Banner */}
      {onOpenVoiceGuide && userAccount && (
        <div className="bg-slate-900 text-white border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
              <Headphones className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-semibold text-amber-300">
                Msaidizi wa Sauti · Kwa Niaba ya Katibu Mkuu Mtendaji
              </p>
              <h2 className="text-sm sm:text-base font-bold text-white leading-snug">
                {getSwahiliTimeGreeting().greetingPhrase} Mheshimiwa {userAccount.fullName},{' '}
                {userAccount.title} · Ndaki ya CNMS
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                Sikiliza maelekezo ya sauti kwa Kiswahili kuhusu lengo la mfumo huu na namna ya kutumia kila sehemu kwa usahihi ili usifanye makosa.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenVoiceGuide(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap shrink-0"
            >
              <Volume2 className="w-4 h-4" />
              Sikiliza Maelekezo kwa Sauti
            </button>
            <button
              type="button"
              onClick={() => onOpenVoiceGuide(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg whitespace-nowrap shrink-0"
            >
              Uliza Swali
            </button>
          </div>
        </div>
      )}

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Matangazo &amp; Taarifa</p>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
            {directiveCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {unsharedCrCount} bado hayajatumwa kwa CRs wote
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            Matukio ya {formatMonthLabelSw(currentMonthKey)}
          </p>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
            {monthlyActivityCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Kwa {currentOffice?.shortName}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Viongozi wa Ofisi Hii</p>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
            {officeLeaders.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 truncate">
            {officeLeaders.map((l) => l.fullName).join(', ')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Ripoti Zilizowasilishwa</p>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
            {isAdmin ? `${submittedReportsCount}/8` : submittedReportsCount > 0 ? 'Imetumwa' : 'Bado'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Kwa mwezi {formatMonthLabelSw(currentMonthKey)}
          </p>
        </div>
      </div>

      {/* Main Action Shortcuts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('directives')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors flex items-start justify-between gap-4"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <ClipboardList className="w-4 h-4 text-blue-900" />
              Matangazo &amp; Magroup ya WhatsApp (CRs)
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Pakia matangazo ya picha/PDF, tuma taarifa binafsi au za ofisi, na zuia majirudio kwenye magroup ya Mwaka 1, 2, na 3.
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('announcement_studio')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors flex items-start justify-between gap-4"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <Megaphone className="w-4 h-4 text-blue-900" />
              Studio ya Matangazo Rasmi (Times New Roman 12pt)
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Andika matangazo yenye nembo za UDOM &amp; UDOSO, sahihi, muhuri, QR barcode, rangi 5 za ofisi yako, na pakua picha za kurasa zote.
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors flex items-start justify-between gap-4"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <FileSpreadsheet className="w-4 h-4 text-blue-900" />
              Kumbukumbu za Kila Siku &amp; Ripoti za Mwezi
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Rekodi shughuli za kila siku, pakua ripoti ya PDF au Word (.docx), na wasilisha kwa Katibu Mkuu Mtendaji.
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('congrats')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors flex items-start justify-between gap-4"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <Award className="w-4 h-4 text-blue-900" />
              Studio ya Pongezi &amp; Heri ya Kuzaliwa
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tengeneza kadi za Birthday na Pongezi kwa rangi 3 maalumu za sekretarieti yako na ushiriki kwa picha.
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('meetings')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors flex items-start justify-between gap-4"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <CalendarDays className="w-4 h-4 text-blue-900" />
              Vikao, Agenda, Mahudhurio (QR) &amp; Live Presentation
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Itisha kikao, tengeneza fomu za mahudhurio automatically (PDF/Word), QR ya udhuru/mahudhurio, na endesha Live PPTX Presentation bila waya.
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
        </button>
      </div>

      {/* Office Roster */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Users className="w-4 h-4 text-blue-900" />
            Viongozi wa {currentOffice?.shortName}
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 hover:underline"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Fungua Hifadhi ya Admin
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {officeLeaders.map((l) => {
            const photoUrl = leaderSignatures[l.id]?.photoDataUrl;
            return (
              <div
                key={l.id}
                className="border border-slate-200 rounded-lg p-3.5 flex items-center gap-3"
              >
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={l.fullName}
                    className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0 bg-white"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                    {getLeaderInitials(l.fullName)}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {l.fullName}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 truncate">{l.title}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
