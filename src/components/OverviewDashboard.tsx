import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  CalendarDays,
  ClipboardList,
  DoorClosed,
  FileSpreadsheet,
  FileText,
  Headphones,
  Lock,
  Megaphone,
  ShieldCheck,
  TrendingUp,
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
  | 'performance'
  | 'door_plaque'
  | 'feedback'
  | 'congrats'
  | 'student_lists'
  | 'research'
  | 'admin';

interface OverviewProps {
  onNavigate: (tab: NavTab) => void;
  onOpenVoiceGuide?: (autoStart?: boolean) => void;
  onOpenRecommendationLetter?: () => void;
  onOpenRegistrationNotice?: () => void;
  onOpenWatumishiMeetingNotice?: () => void;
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
  onOpenRecommendationLetter,
  onOpenRegistrationNotice,
  onOpenWatumishiMeetingNotice,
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
      {/* Authoritative Royal Cobalt-Navy Welcome Hero */}
      <div className="bg-gradient-to-br from-[#0B1F3A] via-[#102A4F] to-[#1A3E72] text-white rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-[0_10px_28px_-12px_rgba(11,31,58,0.45)] border border-blue-900/40">
        <div className="flex items-center gap-4 min-w-0">
          {userAccount && leaderSignatures[userAccount.leaderId]?.photoDataUrl ? (
            <img
              src={leaderSignatures[userAccount.leaderId].photoDataUrl}
              alt={userAccount.fullName}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover border-2 border-amber-300/80 shrink-0 bg-white shadow-sm"
            />
          ) : (
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-blue-600/80 border-2 border-amber-300/60 text-white font-display font-bold text-lg flex items-center justify-center shrink-0">
              {getLeaderInitials(userAccount?.fullName || 'UD')}
            </div>
          )}
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-amber-300 truncate">
              Serikali ya Wanafunzi UDOSO-CNMS · {currentOffice?.name}
            </p>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-white tracking-tight truncate">
              Karibu, {userAccount?.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/90">
              {userAccount?.title} · Mwezi wa sasa: {formatMonthLabelSw(currentMonthKey)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('announcement_studio')}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl shadow-sm transition-colors self-start md:self-center whitespace-nowrap shrink-0"
        >
          <Megaphone className="w-4 h-4" />
          Andaa Tangazo Rasmi
        </button>
      </div>

      {/* Admin-Only Official 3-Year CNMS Student Lists Card */}
      {isAdmin && (
        <div className="bg-gradient-to-r from-blue-50 via-white to-amber-50/60 border-2 border-[#0B1F3A]/20 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-[0_2px_10px_rgba(11,31,58,0.06)]">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3A] text-amber-300 flex items-center justify-center shrink-0 shadow-sm">
              <Users className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 border border-blue-200 text-[11px] font-bold text-[#0B1F3A]">
                  Fomu 3 · Jumla Wanafunzi 479
                </span>
              </div>
              <h2 className="text-sm sm:text-base font-display font-bold text-slate-900 leading-snug">
                Orodha Rasmi za Wanafunzi wa CNMS 2026/2027 (Mwaka wa 1, 2 &amp; 3)
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                Fomu tatu rasmi zilizopangwa kwa miaka na programu (Mwaka 1: 260 · Mwaka 2: 160 · Mwaka 3: 59), zikiwa tayari na header, muhuri, sahihi ya Katibu Mkuu Mtendaji na upakuaji wa PDF au Word (.docx).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('student_lists')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-bold text-white bg-[#0B1F3A] hover:bg-[#16345c] rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0 self-start md:self-center"
          >
            <Users className="w-4 h-4 text-amber-300" />
            Fungua Fomu 3 (PDF/Word)
          </button>
        </div>
      )}

      {/* Admin-Only Watumishi Meeting & HaloPesa QR Notice Card */}
      {isAdmin && onOpenWatumishiMeetingNotice && (
        <div className="bg-gradient-to-r from-emerald-50 via-white to-amber-50/70 border-2 border-emerald-300/90 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-[0_2px_10px_rgba(6,95,70,0.08)]">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-emerald-800 text-amber-300 flex items-center justify-center shrink-0 shadow-sm">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-[11px] font-bold text-emerald-900">
                  <Lock className="w-3 h-3" />
                  Leo 24/12/2026 · Ukurasa Mmoja · HaloPesa QR
                </span>
              </div>
              <h2 className="text-sm sm:text-base font-display font-bold text-slate-900 leading-snug">
                Taarifa ya Kikao cha Watumishi &amp; Mchango wa Michezo CNMS
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                Saa 1:00 usiku (7:00 PM) · Block 11, Room 15 · Ajenda 3, Mchango Tsh 10,000/=, HaloPesa Lipa Namba 23528254 yenye QR Code, muhuri na sahihi ya Katibu Mkuu Mtendaji.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenWatumishiMeetingNotice}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0 self-start md:self-center"
          >
            <CalendarDays className="w-4 h-4 text-amber-300" />
            Fungua Kikao cha Leo (Ukurasa 1)
          </button>
        </div>
      )}

      {/* Admin-Only Urgent CNMS Registration Notice Card */}
      {isAdmin && onOpenRegistrationNotice && (
        <div className="bg-gradient-to-r from-red-50 via-white to-amber-50/70 border-2 border-red-300/90 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-[0_2px_10px_rgba(153,27,27,0.08)]">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-red-800 text-amber-300 flex items-center justify-center shrink-0 shadow-sm">
              <FileText className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 border border-red-300 text-[11px] font-bold text-red-900">
                  <Lock className="w-3 h-3" />
                  Siri · Katibu Mkuu Mtendaji Pekee · Ukurasa Mmoja
                </span>
              </div>
              <h2 className="text-sm sm:text-base font-display font-bold text-slate-900 leading-snug">
                Tangazo Muhimu: Wanafunzi Ambao Hawajakamilisha Usajili (Maelekezo ya Principal)
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                Wito wa lazima kwa wanafunzi wote wa CNMS kufika Utawala Mkuu wa CNMS saa 3:00 kamili asubuhi — tayari na muhuri, sahihi ya Katibu Mkuu Mtendaji na QR Code (PDF / PNG / Word).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenRegistrationNotice}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-bold text-white bg-red-800 hover:bg-red-900 rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0 self-start md:self-center"
          >
            <FileText className="w-4 h-4 text-amber-300" />
            Fungua Tangazo (Ukurasa 1)
          </button>
        </div>
      )}

      {/* Admin-Only Confidential Recommendation Letter Card */}
      {isAdmin && onOpenRecommendationLetter && (
        <div className="bg-gradient-to-r from-amber-50 via-white to-blue-50/70 border-2 border-amber-300/90 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-[0_2px_10px_rgba(180,83,9,0.08)]">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 shadow-sm">
              <FileText className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-950">
                  <Lock className="w-3 h-3" />
                  Siri · Katibu Mkuu Mtendaji Pekee
                </span>
              </div>
              <h2 className="text-sm sm:text-base font-display font-bold text-slate-900 leading-snug">
                Barua ya Mapendekezo — Sekretarieti ya Michezo, Habari na Mawasiliano
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                Mapendekezo ya kumuondoa kiongozi na kumpendekeza Yesaya Joseph Kisija (BSc. Biology, Mwaka II). Tayari kwa kuhariri na kupakua kama PDF au Microsoft Word (.docx).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenRecommendationLetter}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-bold text-white bg-[#0B1F3A] hover:bg-blue-950 rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0 self-start md:self-center"
          >
            <FileText className="w-4 h-4 text-amber-300" />
            Fungua Barua (PDF / Word)
          </button>
        </div>
      )}

      {/* Personalized Swahili Voice Onboarding Banner — Warm Light Contrast */}
      {onOpenVoiceGuide && userAccount && (
        <div className="bg-gradient-to-r from-white via-white to-amber-50/70 border border-blue-200/80 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-[0_1px_3px_rgba(11,31,58,0.05)]">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3A] text-amber-300 flex items-center justify-center shrink-0 shadow-sm">
              <Headphones className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-bold text-[#1D4ED8]">
                Msaidizi wa Sauti · Kwa Niaba ya Katibu Mkuu Mtendaji
              </p>
              <h2 className="text-sm sm:text-base font-display font-bold text-slate-900 leading-snug">
                {getSwahiliTimeGreeting().greetingPhrase} Mheshimiwa {userAccount.fullName},{' '}
                {userAccount.title} · Ndaki ya CNMS
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                Sikiliza maelekezo ya sauti kwa Kiswahili kuhusu lengo la mfumo huu na namna ya kutumia kila sehemu kwa usahihi ili usifanye makosa.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenVoiceGuide(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              <Volume2 className="w-4 h-4 text-amber-300" />
              Sikiliza Maelekezo kwa Sauti
            </button>
            <button
              type="button"
              onClick={() => onOpenVoiceGuide(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              Uliza Swali
            </button>
          </div>
        </div>
      )}

      {/* 4-Column KPI Strip with Tinted Semantic Icon Wells */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Matangazo &amp; Taarifa</p>
            <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
              {directiveCount}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {unsharedCrCount} bado hayajatumwa kwa CRs
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#1D4ED8] flex items-center justify-center shrink-0">
            <ClipboardList className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">
              Matukio ya {formatMonthLabelSw(currentMonthKey)}
            </p>
            <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
              {monthlyActivityCount}
            </p>
            <p className="text-xs text-slate-500 mt-1 truncate">
              Kwa {currentOffice?.shortName}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-500">Viongozi wa Ofisi Hii</p>
            <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
              {officeLeaders.length}
            </p>
            <p className="text-xs text-slate-500 mt-1 truncate">
              {officeLeaders.map((l) => l.fullName).join(', ')}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Ripoti Zilizowasilishwa</p>
            <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
              {isAdmin ? `${submittedReportsCount}/8` : submittedReportsCount > 0 ? 'Imetumwa' : 'Bado'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Mwezi {formatMonthLabelSw(currentMonthKey)}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <CalendarDays className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Main Action Shortcuts with Domain Accent Icon Wells */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('directives')}
          className="group bg-white border border-slate-200/90 rounded-2xl p-5 text-left hover:border-blue-300 hover:shadow-md transition-all duration-150 flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1D4ED8] flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 group-hover:text-[#1D4ED8] transition-colors">
                Matangazo &amp; Magroup ya WhatsApp (CRs)
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Pakia matangazo ya picha/PDF, tuma taarifa binafsi au za ofisi, na zuia majirudio kwenye magroup ya Mwaka 1, 2, na 3.
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1D4ED8] group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('announcement_studio')}
          className="group bg-white border border-slate-200/90 rounded-2xl p-5 text-left hover:border-indigo-300 hover:shadow-md transition-all duration-150 flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                Studio ya Matangazo Rasmi (Times New Roman 12pt)
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Andika matangazo yenye nembo za UDOM &amp; UDOSO, sahihi, muhuri, QR barcode, rangi 5 za ofisi yako, na pakua picha za kurasa zote.
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-700 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="group bg-white border border-slate-200/90 rounded-2xl p-5 text-left hover:border-emerald-300 hover:shadow-md transition-all duration-150 flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 group-hover:text-emerald-800 transition-colors">
                Kumbukumbu za Kila Siku &amp; Ripoti za Mwezi
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Rekodi shughuli za kila siku, pakua ripoti ya PDF au Word (.docx), na wasilisha kwa Katibu Mkuu Mtendaji.
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('congrats')}
          className="group bg-white border border-slate-200/90 rounded-2xl p-5 text-left hover:border-amber-300 hover:shadow-md transition-all duration-150 flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 group-hover:text-amber-800 transition-colors">
                Studio ya Pongezi &amp; Heri ya Kuzaliwa
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Tengeneza kadi za Birthday na Pongezi kwa rangi 3 maalumu za sekretarieti yako na ushiriki kwa picha.
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-700 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('meetings')}
          className="group md:col-span-2 bg-white border border-slate-200/90 rounded-2xl p-5 text-left hover:border-teal-300 hover:shadow-md transition-all duration-150 flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 group-hover:text-teal-800 transition-colors">
                Vikao, Agenda, Mahudhurio (QR) &amp; Live Presentation
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Itisha kikao, tengeneza fomu za mahudhurio automatically (PDF/Word), QR ya udhuru/mahudhurio, na endesha Live PPTX Presentation bila waya.
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('performance')}
          className="group bg-white border border-slate-200/90 rounded-2xl p-5 text-left hover:border-blue-300 hover:shadow-md transition-all duration-150 flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-800 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 group-hover:text-blue-800 transition-colors">
                Tathmini ya Utendaji &amp; Uwiano wa Kazi
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isAdmin
                  ? 'Ona mchango wa kila kiongozi, gundua kutegeana kazi, na pakua ripoti rasmi ya posho (Word .docx).'
                  : 'Angalia alama zako za mwezi, uwiano wa kazi ndani ya ofisi yako, na maendeleo ya ofisi zote 8.'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-800 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('door_plaque')}
          className="group bg-white border border-slate-200/90 rounded-2xl p-5 text-left hover:border-amber-300 hover:shadow-md transition-all duration-150 flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center shrink-0">
              <DoorClosed className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 group-hover:text-amber-800 transition-colors">
                Bango la Chumba cha Kiongozi (QR)
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Tengeneza bango la mlangoni (Block 10/11 wadada, 12/13/14 wanaume) lenye QR ya WhatsApp, Piga Simu &amp; SMS.
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-800 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
        </button>
      </div>

      {/* Office Roster — Clean Single-Elevation Grid */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(11,31,58,0.04)]">
        <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-[#1D4ED8] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            Viongozi wa {currentOffice?.shortName}
          </div>
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('research')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:underline whitespace-nowrap shrink-0"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Utafiti &amp; KoboToolbox
              </button>
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Fungua Hifadhi ya Admin
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {officeLeaders.map((l) => {
            const photoUrl = leaderSignatures[l.id]?.photoDataUrl;
            return (
              <div
                key={l.id}
                className="bg-slate-50/70 hover:bg-blue-50/40 border border-slate-200/80 rounded-xl p-3.5 flex items-center gap-3 transition-colors"
              >
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={l.fullName}
                    className="w-10 h-10 rounded-full object-cover border border-blue-200 shrink-0 bg-white"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[#0B1F3A] text-white text-xs font-bold flex items-center justify-center shrink-0">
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
