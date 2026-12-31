import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Bot,
  CalendarDays,
  ClipboardList,
  DoorClosed,
  FileSpreadsheet,
  FileText,
  Lock,
  Megaphone,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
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
  | 'quick_announcements'
  | 'announcement_studio'
  | 'meetings'
  | 'reports'
  | 'performance'
  | 'door_plaque'
  | 'feedback'
  | 'congrats'
  | 'student_lists'
  | 'watumishi_kit'
  | 'research'
  | 'ai_training'
  | 'admin';

interface OverviewProps {
  onNavigate: (tab: NavTab) => void;
  onOpenAiAssistant?: () => void;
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
  onOpenAiAssistant,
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

  const coreTasks: Array<{
    tab: NavTab;
    title: string;
    desc: string;
    icon: React.ReactNode;
    accent: string;
  }> = [
    {
      tab: 'reports',
      title: 'Ripoti za Kila Siku',
      desc: 'Rekodi tukio lako kila siku, epuka marudio na mwenzako, na pakua ripoti ya tarehe yoyote.',
      icon: <FileSpreadsheet className="w-5 h-5" />,
      accent: 'bg-emerald-50 text-emerald-700',
    },
    {
      tab: 'quick_announcements',
      title: 'Matangazo ya Haraka',
      desc: 'Muundo rasmi wa WhatsApp (TZTZTZTZTZ & Imetolewa na: bila muhuri) wenye ukaguzi wa AI.',
      icon: <Megaphone className="w-5 h-5" />,
      accent: 'bg-amber-50 text-amber-800',
    },
    {
      tab: 'announcement_studio',
      title: 'Studio ya Tangazo & Barua',
      desc: 'Andika tangazo au barua rasmi yenye nembo, sahihi, muhuri na pakua PDF/Word.',
      icon: <FileText className="w-5 h-5" />,
      accent: 'bg-indigo-50 text-indigo-700',
    },
    {
      tab: 'directives',
      title: 'Matangazo & CRs',
      desc: 'Tuma taarifa kwa wawakilishi wa madarasa (Mwaka 1, 2 & 3) bila kurudia.',
      icon: <ClipboardList className="w-5 h-5" />,
      accent: 'bg-blue-50 text-[#1D4ED8]',
    },
    {
      tab: 'meetings',
      title: 'Vikao & Agenda',
      desc: 'Itisha kikao, tengeneza mahudhurio/udhuru (QR) na endesha Live Presentation.',
      icon: <CalendarDays className="w-5 h-5" />,
      accent: 'bg-teal-50 text-teal-700',
    },
    {
      tab: 'congrats',
      title: 'Poster & Pongezi',
      desc: 'Tengeneza Poster ya Krismasi & Mwaka Mpya, Birthday na kadi za pongezi.',
      icon: <Award className="w-5 h-5" />,
      accent: 'bg-amber-50 text-amber-700',
    },
    {
      tab: 'performance',
      title: 'Tathmini ya Utendaji',
      desc: 'Angalia alama za mwezi, uwiano wa kazi na mchango wa kila kiongozi.',
      icon: <TrendingUp className="w-5 h-5" />,
      accent: 'bg-sky-50 text-sky-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Clean Royal Navy Welcome Hero with 2 Clear Primary CTAs */}
      <div className="bg-gradient-to-br from-[#0B1F3A] via-[#102A4F] to-[#1A3E72] text-white rounded-2xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-[0_10px_28px_-12px_rgba(11,31,58,0.45)] border border-blue-900/40">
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
              {getSwahiliTimeGreeting().greetingPhrase} · {currentOffice?.shortName}
            </p>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-white tracking-tight truncate">
              Karibu, {userAccount?.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/90">
              {userAccount?.title} · Mwezi wa sasa: {formatMonthLabelSw(currentMonthKey)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-extrabold text-[#0B1F3A] bg-amber-400 hover:bg-amber-300 rounded-xl shadow-sm transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Rekodi Ripoti ya Leo
          </button>
          {onOpenAiAssistant && (
            <button
              type="button"
              onClick={onOpenAiAssistant}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-bold text-white bg-white/12 hover:bg-white/20 border border-white/25 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Bot className="w-4 h-4 text-amber-300" />
              Ongea na AI
            </button>
          )}
        </div>
      </div>

      {/* 6 Open & Unmistakable Core Work Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-slate-900">
            Kazi Kuu za Kila Siku
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {coreTasks.map((task) => (
            <button
              key={task.tab}
              type="button"
              onClick={() => onNavigate(task.tab)}
              className="group bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 text-left hover:border-blue-300 hover:shadow-md transition-all flex items-start justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${task.accent}`}>
                  {task.icon}
                </div>
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-bold text-slate-900 group-hover:text-[#1D4ED8] transition-colors">
                    {task.title}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {task.desc}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1D4ED8] group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
            </button>
          ))}
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Matangazo &amp; Taarifa</p>
            <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
              {directiveCount}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {unsharedCrCount} hayajatumwa CRs
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#1D4ED8] flex items-center justify-center shrink-0">
            <ClipboardList className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Matukio Mwezi Huu</p>
            <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
              {monthlyActivityCount}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {currentOffice?.shortName}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-500">Viongozi wa Ofisi</p>
            <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
              {officeLeaders.length}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {officeLeaders.map((l) => l.fullName).join(', ')}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(11,31,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Ripoti Zilizotumwa</p>
            <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
              {isAdmin ? `${submittedReportsCount}/8` : submittedReportsCount > 0 ? 'Imetumwa' : 'Bado'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {formatMonthLabelSw(currentMonthKey)}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <CalendarDays className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Compact Secondary Tools Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('feedback')}
          className="bg-white border border-slate-200 hover:border-blue-300 rounded-xl px-4 py-3.5 flex items-center gap-3 text-left transition cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <MessageSquareText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900">Maoni ya Wanafunzi</p>
            <p className="text-[11px] text-slate-500 truncate">Kikasha cha malalamiko &amp; majibu</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('door_plaque')}
          className="bg-white border border-slate-200 hover:border-amber-300 rounded-xl px-4 py-3.5 flex items-center gap-3 text-left transition cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-800 flex items-center justify-center shrink-0">
            <DoorClosed className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900">Bango la Chumba (QR)</p>
            <p className="text-[11px] text-slate-500 truncate">Block &amp; mawasiliano ya mlangoni</p>
          </div>
        </button>

        {onOpenAiAssistant && (
          <button
            type="button"
            onClick={onOpenAiAssistant}
            className="bg-blue-50/70 border border-blue-200 hover:border-blue-400 rounded-xl px-4 py-3.5 flex items-center gap-3 text-left transition cursor-pointer"
          >
            <div className="w-9 h-9 rounded-lg bg-[#0B1F3A] text-amber-300 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0B1F3A]">Msaidizi wa AI (Sauti)</p>
              <p className="text-[11px] text-slate-600 truncate">Uliza chochote, ujibiwe kwa sauti</p>
            </div>
          </button>
        )}
      </div>

      {/* Compact Organized Grid for Special & Admin Documents (No Cluttered Stacked Walls) */}
      {(isAdmin || effectiveOfficeId === 'ofisi_ya_gavana') && (
        <section className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3.5 shadow-[0_1px_3px_rgba(11,31,58,0.04)]">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-amber-300 flex items-center justify-center">
                <Lock className="w-3.5 h-3.5" />
              </div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Nyaraka &amp; Zana za Katibu Mkuu Mtendaji
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              Zimepangwa kwa urahisi
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('congrats')}
              className="p-3.5 rounded-xl bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-2 text-emerald-900 font-bold text-xs">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                Poster ya Krismasi 2026/2027
              </div>
              <p className="text-[11px] text-emerald-800/90 mt-1">
                Picha 3 za viongozi, mawasiliano na QR.
              </p>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('ai_training')}
                className="p-3.5 rounded-xl bg-blue-50/80 hover:bg-blue-50 border border-blue-200 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2 text-[#0B1F3A] font-bold text-xs">
                  <Bot className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                  Mafunzo ya Msaidizi wa AI
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Fundisha AI muundo wa matangazo, barua &amp; ripoti.
                </p>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('student_lists')}
                className="p-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2 text-slate-900 font-bold text-xs">
                  <Users className="w-4 h-4 text-[#0B1F3A] shrink-0" />
                  Orodha ya Wanafunzi (479)
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Fomu 3: Mwaka 1 (260), 2 (160), 3 (59).
                </p>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('watumishi_kit')}
                className="p-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2 text-slate-900 font-bold text-xs">
                  <ClipboardList className="w-4 h-4 text-indigo-700 shrink-0" />
                  Mwongozo wa Kikao (Dk 90)
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Hotuba, hesabu 140k &amp; Fomu SN 1–40.
                </p>
              </button>
            )}

            {isAdmin && onOpenWatumishiMeetingNotice && (
              <button
                type="button"
                onClick={onOpenWatumishiMeetingNotice}
                className="p-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2 text-slate-900 font-bold text-xs">
                  <CalendarDays className="w-4 h-4 text-emerald-700 shrink-0" />
                  Tangazo: Kikao 05/01/2027
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Kuahirishwa · HaloPesa 23528254.
                </p>
              </button>
            )}

            {isAdmin && onOpenRegistrationNotice && (
              <button
                type="button"
                onClick={onOpenRegistrationNotice}
                className="p-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2 text-slate-900 font-bold text-xs">
                  <FileText className="w-4 h-4 text-red-700 shrink-0" />
                  Tangazo la Usajili (Principal)
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Wito wa wanafunzi ambao hawajasajiliwa.
                </p>
              </button>
            )}

            {isAdmin && onOpenRecommendationLetter && (
              <button
                type="button"
                onClick={onOpenRecommendationLetter}
                className="p-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2 text-slate-900 font-bold text-xs">
                  <FileText className="w-4 h-4 text-amber-700 shrink-0" />
                  Barua ya Mapendekezo
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Sekretarieti ya Michezo &amp; Habari.
                </p>
              </button>
            )}
          </div>
        </section>
      )}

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
