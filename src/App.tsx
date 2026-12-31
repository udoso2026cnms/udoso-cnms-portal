import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Bot,
  CalendarDays,
  ClipboardList,
  DoorClosed,
  FileSpreadsheet,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  Send,
  ShieldCheck,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { AiTrainingPanel } from './components/AiTrainingPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { UdomEmblem } from './components/InstitutionalEmblems';
import { LoginGate } from './components/LoginGate';
import {
  MandatoryReportGateBanner,
  useMandatoryReportCompliance,
} from './components/MandatoryReportGate';
import type { StudioPrefillDraft } from './components/OfficialAnnouncementStudio';
import { NotificationsManager } from './components/NotificationsManager';
import type { NavTab } from './components/OverviewDashboard';
import type { AiQuickAnnouncementPrefillPayload } from './components/QuickAnnouncementsView';
import { StudentYearListsView } from './components/StudentYearListsView';
import {
  UdosoAiAssistant,
  type AiReportPrefillPayload,
} from './components/UdosoAiAssistant';
import { WatumishiMeetingKitView } from './components/WatumishiMeetingKitView';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { RECOMMENDATION_LETTER_ID } from './data/initialRecommendationLetter';
import { REGISTRATION_NOTICE_ID } from './data/initialRegistrationNotice';
import { WATUMISHI_MEETING_NOTICE_ID } from './data/initialWatumishiMeetingNotice';
import { getTanzaniaTimeContext } from './data/udosoAiKnowledge';
import type { AiPosterPrefillPayload } from './components/CongratsPosterStudio';
import type { OfficeId } from './types/udoso';

const OverviewDashboard = lazy(() =>
  import('./components/OverviewDashboard').then((m) => ({ default: m.OverviewDashboard })),
);
const DirectivesWhatsAppView = lazy(() =>
  import('./components/DirectivesWhatsAppView').then((m) => ({
    default: m.DirectivesWhatsAppView,
  })),
);
const OfficialAnnouncementStudio = lazy(() =>
  import('./components/OfficialAnnouncementStudio').then((m) => ({
    default: m.OfficialAnnouncementStudio,
  })),
);
const QuickAnnouncementsView = lazy(() =>
  import('./components/QuickAnnouncementsView').then((m) => ({
    default: m.QuickAnnouncementsView,
  })),
);
const MonthlyReportsView = lazy(() =>
  import('./components/MonthlyReportsView').then((m) => ({ default: m.MonthlyReportsView })),
);
const CongratsPosterStudio = lazy(() =>
  import('./components/CongratsPosterStudio').then((m) => ({
    default: m.CongratsPosterStudio,
  })),
);
const AdminVaultView = lazy(() =>
  import('./components/AdminVaultView').then((m) => ({ default: m.AdminVaultView })),
);
const ResearchSurveyView = lazy(() =>
  import('./components/ResearchSurveyView').then((m) => ({
    default: m.ResearchSurveyView,
  })),
);
const MeetingsView = lazy(() =>
  import('./components/MeetingsView').then((m) => ({ default: m.MeetingsView })),
);
const PublicMeetingPage = lazy(() =>
  import('./components/PublicMeetingPage').then((m) => ({ default: m.PublicMeetingPage })),
);
const PublicLivePresentationPage = lazy(() =>
  import('./components/PublicLivePresentationPage').then((m) => ({
    default: m.PublicLivePresentationPage,
  })),
);
const PublicSurveyPage = lazy(() =>
  import('./components/PublicSurveyPage').then((m) => ({ default: m.PublicSurveyPage })),
);
const PerformanceEvaluationView = lazy(() =>
  import('./components/PerformanceEvaluationView').then((m) => ({
    default: m.PerformanceEvaluationView,
  })),
);
const RoomDoorPlaqueStudio = lazy(() =>
  import('./components/RoomDoorPlaqueStudio').then((m) => ({
    default: m.RoomDoorPlaqueStudio,
  })),
);
const PublicLeaderContactPage = lazy(() =>
  import('./components/PublicLeaderContactPage').then((m) => ({
    default: m.PublicLeaderContactPage,
  })),
);
const PublicFeedbackPage = lazy(() =>
  import('./components/PublicFeedbackPage').then((m) => ({
    default: m.PublicFeedbackPage,
  })),
);
const PublicPaymentPage = lazy(() =>
  import('./components/PublicPaymentPage').then((m) => ({
    default: m.PublicPaymentPage,
  })),
);
const StudentFeedbackInboxView = lazy(() =>
  import('./components/StudentFeedbackInboxView').then((m) => ({
    default: m.StudentFeedbackInboxView,
  })),
);
const ProfileModal = lazy(() =>
  import('./components/ProfileModal').then((m) => ({ default: m.ProfileModal })),
);

const TabLoadingFallback: React.FC = () => (
  <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-1.5">
    <p className="text-xs font-semibold text-slate-800">Inafungua sehemu...</p>
    <p className="text-[11px] text-slate-500">Tafadhali subiri sekunde chache.</p>
  </div>
);

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'UD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const MainShell: React.FC = () => {
  const {
    authReady,
    loadingAccount,
    firebaseUser,
    userAccount,
    branding,
    offices,
    leaderSignatures,
    effectiveOfficeId,
    previewOfficeId,
    setPreviewOfficeId,
    isAdmin,
    logout,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);
  const [aiReportPrefill, setAiReportPrefill] = useState<AiReportPrefillPayload | null>(null);
  const [aiPosterPrefill, setAiPosterPrefill] = useState<AiPosterPrefillPayload | null>(null);
  const [aiQuickPrefill, setAiQuickPrefill] =
    useState<AiQuickAnnouncementPrefillPayload | null>(null);
  const [forcedReportDateKey, setForcedReportDateKey] = useState<string | null>(null);
  const [meetingStudioPrefill, setMeetingStudioPrefill] =
    useState<StudioPrefillDraft | null>(null);
  const [autoOpenStudioDocId, setAutoOpenStudioDocId] = useState<string | null>(null);

  const reportCompliance = useMandatoryReportCompliance();

  // Force non-Admin leaders with missing daily reports straight onto the Reports screen
  useEffect(() => {
    if (reportCompliance.isLocked && activeTab !== 'reports') {
      setActiveTab('reports');
    }
  }, [reportCompliance.isLocked, activeTab]);

  const handleOpenAiAssistant = useCallback(() => {
    setAiAssistantOpen(true);
  }, []);

  const handleConsumeAiReportPrefill = useCallback(() => {
    setAiReportPrefill(null);
  }, []);

  const handleConsumeAiPosterPrefill = useCallback(() => {
    setAiPosterPrefill(null);
  }, []);

  const handleConsumeAiQuickPrefill = useCallback(() => {
    setAiQuickPrefill(null);
  }, []);

  const handleConsumeForcedReportDate = useCallback(() => {
    setForcedReportDateKey(null);
  }, []);

  const handleApplyAiAnnouncementDraft = useCallback(
    (draft: { title: string; paragraphs: string[]; docType: 'tangazo' | 'barua' }) => {
      const escapeHtml = (s: string) =>
        s
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      const htmlBody = draft.paragraphs
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join('');
      const tz = getTanzaniaTimeContext();
      setMeetingStudioPrefill({
        title: draft.title,
        htmlBody,
        dateText: tz.dateFormatted,
        includeStamp: true,
        includeQr: true,
        feedbackMessage: `Rasimu ya ${draft.docType === 'barua' ? 'barua rasmi' : 'tangazo rasmi'} kutoka kwa Msaidizi wa AI imewekwa kwenye Studio (${tz.dateFormatted}). Hakiki kabla ya kupakua.`,
      });
    },
    [],
  );

  const handleConsumePrefill = useCallback(() => {
    setMeetingStudioPrefill(null);
  }, []);

  const handleOpenRecommendationLetter = useCallback(() => {
    setPreviewOfficeId('ofisi_ya_gavana');
    setAutoOpenStudioDocId(RECOMMENDATION_LETTER_ID);
    setActiveTab('announcement_studio');
  }, [setPreviewOfficeId]);

  const handleOpenRegistrationNotice = useCallback(() => {
    setPreviewOfficeId('ofisi_ya_gavana');
    setAutoOpenStudioDocId(REGISTRATION_NOTICE_ID);
    setActiveTab('announcement_studio');
  }, [setPreviewOfficeId]);

  const handleOpenWatumishiMeetingNotice = useCallback(() => {
    setPreviewOfficeId('ofisi_ya_gavana');
    setAutoOpenStudioDocId(WATUMISHI_MEETING_NOTICE_ID);
    setActiveTab('announcement_studio');
  }, [setPreviewOfficeId]);

  const handleConsumeAutoOpenDoc = useCallback(() => {
    setAutoOpenStudioDocId(null);
  }, []);

  const handleSelectNav = useCallback(
    (tab: NavTab) => {
      if (reportCompliance.isLocked && tab !== 'reports') {
        setActiveTab('reports');
        setMobileMenuOpen(false);
        return;
      }
      setActiveTab(tab);
      setMobileMenuOpen(false);
    },
    [reportCompliance.isLocked],
  );

  // Preload core lazy view chunks cleanly during browser idle time for instantaneous tab switching
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const timer = window.setTimeout(() => {
      void import('./components/MonthlyReportsView');
      void import('./components/DirectivesWhatsAppView');
      void import('./components/QuickAnnouncementsView');
      void import('./components/MeetingsView');
      void import('./components/OfficialAnnouncementStudio');
      if (isAdmin) {
        void import('./components/ResearchSurveyView');
        void import('./components/AdminVaultView');
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [firebaseUser, userAccount?.active, isAdmin]);

  if (!authReady || loadingAccount) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200/90 rounded-2xl px-8 py-7 text-center space-y-2.5 shadow-[0_10px_30px_-10px_rgba(11,31,58,0.12)] max-w-sm w-full">
          <div className="w-10 h-10 mx-auto rounded-xl bg-[#0B1F3A] text-amber-300 flex items-center justify-center font-display font-bold text-sm">
            UD
          </div>
          <p className="text-sm font-bold text-slate-900">
            Inapakia Mfumo wa UDOSO-CNMS...
          </p>
          <p className="text-xs text-slate-500">
            Inahakiki taarifa za uongozi na hifadhi ya mtandaoni.
          </p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userAccount?.active) {
    return <LoginGate />;
  }

  const currentOffice = offices.find((o) => o.id === effectiveOfficeId) || offices[0];
  const currentUserPhoto = leaderSignatures[userAccount.leaderId]?.photoDataUrl || '';
  const currentUserInitials = getUserInitials(userAccount.fullName);

  const navGroups: Array<{
    title: string;
    items: Array<{ id: NavTab; label: string; icon: React.ReactNode }>;
  }> = [
    {
      title: 'KAZI KUU',
      items: [
        {
          id: 'overview',
          label: 'Dashibodi Kuu',
          icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'reports',
          label: 'Ripoti za Kila Siku',
          icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'quick_announcements',
          label: 'Matangazo ya Haraka',
          icon: <Send className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'announcement_studio',
          label: 'Studio ya Tangazo',
          icon: <Megaphone className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'directives',
          label: 'Matangazo & CRs',
          icon: <ClipboardList className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'meetings',
          label: 'Vikao & Agenda',
          icon: <CalendarDays className="w-4 h-4 shrink-0" />,
        },
      ],
    },
    {
      title: 'OFISI & MAWASILIANO',
      items: [
        {
          id: 'congrats',
          label: 'Poster & Pongezi',
          icon: <Award className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'performance',
          label: 'Tathmini ya Utendaji',
          icon: <TrendingUp className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'feedback',
          label: 'Maoni ya Wanafunzi',
          icon: <MessageSquareText className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'door_plaque',
          label: 'Bango la Chumba (QR)',
          icon: <DoorClosed className="w-4 h-4 shrink-0" />,
        },
      ],
    },
  ];

  if (isAdmin) {
    navGroups.push({
      title: 'USIMAMIZI WA ADMIN',
      items: [
        {
          id: 'ai_training',
          label: 'Mafunzo ya AI',
          icon: <Bot className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'watumishi_kit',
          label: 'Mwongozo wa Kikao',
          icon: <ClipboardList className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'student_lists',
          label: 'Orodha ya Wanafunzi',
          icon: <Users className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'research',
          label: 'Utafiti & KoboToolbox',
          icon: <BarChart3 className="w-4 h-4 shrink-0" />,
        },
        {
          id: 'admin',
          label: 'Admin & Nembo Kuu',
          icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
        },
      ],
    });
  }

  return (
    <div className="min-h-screen bg-[#F3F6FB] flex overflow-x-hidden">
      {/* Desktop Sidebar — Deep UDOM Royal Academic Navy */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-[#0B1F3A] text-white border-r border-slate-800/80 shrink-0">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <div className="p-1 rounded-xl bg-white shadow-sm shrink-0">
            <UdomEmblem dataUrl={branding.udomLogoDataUrl} alt="UDOM" size={34} />
          </div>
          <div className="min-w-0">
            <p className="font-display font-bold text-sm tracking-tight text-white truncate">
              UDOSO-CNMS
            </p>
            <p className="text-[11px] font-medium text-amber-300/90 truncate">
              {branding.academicYear} · UDOM
            </p>
          </div>
        </div>

        {/* 5-color hairline institutional ribbon */}
        <div className="h-[3px] w-full flex" aria-hidden="true">
          <span className="flex-1 bg-blue-500" />
          <span className="w-8 bg-slate-900" />
          <span className="flex-1 bg-amber-400" />
          <span className="w-8 bg-slate-900" />
          <span className="flex-1 bg-blue-500" />
        </div>

        <div className="p-4 border-b border-white/10">
          <div className="bg-white/[0.06] border border-white/10 rounded-xl p-3 space-y-1.5">
            <p className="text-[11px] font-semibold text-amber-300">
              {isAdmin ? 'Msimamizi Mkuu (Admin)' : 'Ofisi / Sekretarieti Yako'}
            </p>
            <p className="text-xs font-bold text-white leading-snug">
              {currentOffice?.shortName}
            </p>

            {isAdmin && (
              <div className="pt-1.5">
                <label className="block text-[10px] font-medium text-slate-300 mb-1">
                  Fungua Dashboard ya Ofisi:
                </label>
                <select
                  value={previewOfficeId || userAccount.officeId}
                  onChange={(e) => setPreviewOfficeId(e.target.value as OfficeId)}
                  className="w-full px-2.5 py-1.5 text-xs bg-[#10294C] text-white border border-white/20 rounded-lg focus:border-amber-300"
                >
                  {offices.map((o) => (
                    <option key={o.id} value={o.id} className="bg-[#0B1F3A] text-white">
                      {o.order}. {o.shortName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <p className="px-3 text-[10px] font-bold tracking-wider text-amber-300/80 uppercase">
                {group.title}
              </p>
              {group.items.map((item) => {
                const active = activeTab === item.id;
                const locked = reportCompliance.isLocked && item.id !== 'reports';
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={locked}
                    onClick={() => handleSelectNav(item.id)}
                    title={
                      locked
                        ? 'Kamilisha ripoti za siku zilizobaki kwanza'
                        : item.label
                    }
                    className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 min-h-[38px] text-xs font-medium rounded-xl transition-all whitespace-nowrap ${
                      locked
                        ? 'text-slate-500 opacity-55 cursor-not-allowed'
                        : active
                          ? 'bg-blue-600 text-white font-semibold shadow-sm cursor-pointer'
                          : 'text-slate-300 hover:bg-white/[0.08] hover:text-white cursor-pointer'
                    }`}
                  >
                    <span className={active ? 'text-amber-300' : 'text-slate-400'}>{item.icon}</span>
                    <span className="truncate flex-1 text-left">{item.label}</span>
                    {locked && <Lock className="w-3 h-3 shrink-0 text-amber-300/70" />}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5 bg-[#091A31]">
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-left transition-colors group"
            title="Fungua Profaili na Pakia Picha"
          >
            {currentUserPhoto ? (
              <img
                src={currentUserPhoto}
                alt={userAccount.fullName}
                className="w-9 h-9 rounded-full object-cover border border-amber-300/60 shrink-0 bg-white"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 border border-white/20">
                {currentUserInitials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">
                {userAccount.fullName}
              </p>
              <p className="text-[11px] text-slate-300 truncate">{userAccount.title}</p>
              <p className="text-[10px] font-semibold text-amber-300 group-hover:underline">
                Profaili &amp; Picha
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-200 border border-white/15 rounded-xl hover:bg-white/[0.08] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Toka Kwenye Mfumo
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-full bg-[#0B1F3A] text-white h-full flex flex-col z-10 border-r border-white/10">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-1 rounded-lg bg-white">
                  <UdomEmblem dataUrl={branding.udomLogoDataUrl} alt="UDOM" size={26} />
                </div>
                <span className="font-display font-bold text-sm text-white">
                  UDOSO-CNMS
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isAdmin && (
              <div className="p-4 border-b border-white/10">
                <label className="block text-[11px] font-medium text-amber-300 mb-1">
                  Chagua Dashboard ya Ofisi:
                </label>
                <select
                  value={previewOfficeId || userAccount.officeId}
                  onChange={(e) => setPreviewOfficeId(e.target.value as OfficeId)}
                  className="w-full px-2.5 py-2 text-xs bg-[#10294C] text-white border border-white/20 rounded-lg"
                >
                  {offices.map((o) => (
                    <option key={o.id} value={o.id} className="bg-[#0B1F3A] text-white">
                      {o.order}. {o.shortName}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
              {navGroups.map((group) => (
                <div key={group.title} className="space-y-1">
                  <p className="px-3 text-[10px] font-bold tracking-wider text-amber-300/80 uppercase">
                    {group.title}
                  </p>
                  {group.items.map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectNav(item.id)}
                        className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 min-h-[42px] text-xs font-medium rounded-xl ${
                          active
                            ? 'bg-blue-600 text-white font-semibold'
                            : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                        }`}
                      >
                        <span className={active ? 'text-amber-300' : 'text-slate-400'}>
                          {item.icon}
                        </span>
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
            <div className="p-4 border-t border-white/10 space-y-2.5 bg-[#091A31]">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowProfileModal(true);
                }}
                className="w-full flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-left"
              >
                {currentUserPhoto ? (
                  <img
                    src={currentUserPhoto}
                    alt={userAccount.fullName}
                    className="w-8 h-8 rounded-full object-cover border border-amber-300/60 shrink-0 bg-white"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    {currentUserInitials}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">
                    {userAccount.fullName}
                  </p>
                  <p className="text-[10px] font-semibold text-amber-300">
                    Profaili &amp; Picha
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-200 border border-white/15 rounded-xl"
              >
                <LogOut className="w-3.5 h-3.5" />
                Toka
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean 3-Zone Top Bar */}
        <header className="bg-white/95 backdrop-blur-sm border-b border-slate-200/90 px-3 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-700 border border-slate-200 rounded-xl hover:bg-slate-50 shrink-0"
              aria-label="Fungua menyu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden sm:inline-block w-2 h-2 rounded-full bg-[#1D4ED8] shrink-0" />
              <span className="text-xs sm:text-sm font-bold text-slate-900 truncate whitespace-nowrap">
                {currentOffice?.shortName}
              </span>
            </div>
          </div>

          <nav
            aria-label="Njia za haraka"
            className="hidden md:flex items-center gap-5 text-xs font-medium"
          >
            {(
              [
                ['quick_announcements', 'Haraka (WA)'],
                ['announcement_studio', 'Studio ya Barua'],
                ['meetings', 'Vikao'],
                ['reports', 'Ripoti'],
                ['congrats', 'Pongezi'],
              ] as Array<[NavTab, string]>
            ).map(([tabKey, label]) => {
              const isCurrent = activeTab === tabKey;
              return (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => handleSelectNav(tabKey)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    isCurrent
                      ? 'text-[#1D4ED8] font-semibold border-[#1D4ED8]'
                      : 'text-slate-600 hover:text-slate-900 border-transparent'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0 flex items-center gap-1.5 sm:gap-2">
            <NotificationsManager onNavigate={handleSelectNav} />
            <button
              type="button"
              onClick={handleOpenAiAssistant}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 min-h-[38px] text-[11px] sm:text-xs font-bold text-[#0B1F3A] bg-amber-400 hover:bg-amber-300 rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Fungua Msaidizi wa AI (Sauti & Maandishi)"
            >
              <Bot className="w-4 h-4 shrink-0" />
              <span className="hidden xs:inline sm:inline">Msaidizi wa AI</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectNav('reports')}
              className="px-3 sm:px-4 py-2 min-h-[38px] text-[11px] sm:text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Rekodi Leo
            </button>
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="inline-flex items-center gap-2 pl-1 pr-1 sm:pr-2.5 py-1 rounded-full border border-slate-200 bg-white hover:bg-slate-50 transition-colors shrink-0"
              title="Profaili Yangu & Picha"
            >
              {currentUserPhoto ? (
                <img
                  src={currentUserPhoto}
                  alt={userAccount.fullName}
                  className="w-7 h-7 rounded-full object-cover bg-white border border-slate-200"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-[#0B1F3A] text-white text-[10px] font-bold flex items-center justify-center">
                  {currentUserInitials}
                </div>
              )}
              <span className="hidden sm:inline text-xs font-semibold text-slate-700 max-w-[110px] truncate">
                Profaili
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto min-w-0">
          <MandatoryReportGateBanner
            compliance={reportCompliance}
            onSelectMissingDate={(dateKey) => {
              setActiveTab('reports');
              setForcedReportDateKey(dateKey);
            }}
          />
          <Suspense fallback={<TabLoadingFallback />}>
            {activeTab === 'overview' && (
              <OverviewDashboard
                onNavigate={handleSelectNav}
                onOpenAiAssistant={handleOpenAiAssistant}
                onOpenRecommendationLetter={isAdmin ? handleOpenRecommendationLetter : undefined}
                onOpenRegistrationNotice={isAdmin ? handleOpenRegistrationNotice : undefined}
                onOpenWatumishiMeetingNotice={
                  isAdmin ? handleOpenWatumishiMeetingNotice : undefined
                }
              />
            )}
            {activeTab === 'directives' && <DirectivesWhatsAppView />}
            {activeTab === 'quick_announcements' && (
              <QuickAnnouncementsView
                aiPrefill={aiQuickPrefill}
                onConsumeAiPrefill={handleConsumeAiQuickPrefill}
              />
            )}
            {activeTab === 'announcement_studio' && (
              <OfficialAnnouncementStudio
                prefillDraft={meetingStudioPrefill}
                onConsumePrefill={handleConsumePrefill}
                autoOpenDocId={autoOpenStudioDocId}
                onConsumeAutoOpenDoc={handleConsumeAutoOpenDoc}
              />
            )}
            {activeTab === 'meetings' && (
              <MeetingsView
                onOpenAnnouncementStudio={(prefill) => {
                  setMeetingStudioPrefill(prefill);
                  setActiveTab('announcement_studio');
                }}
                onNavigateDirectives={() => setActiveTab('directives')}
              />
            )}
            {activeTab === 'reports' && (
              <MonthlyReportsView
                aiPrefillReport={aiReportPrefill}
                onConsumeAiPrefill={handleConsumeAiReportPrefill}
                forcedDateKey={forcedReportDateKey}
                onConsumeForcedDate={handleConsumeForcedReportDate}
                onOpenAnnouncementStudio={(prefill) => {
                  if (prefill.officeId) {
                    setPreviewOfficeId(prefill.officeId);
                  }
                  setMeetingStudioPrefill(prefill);
                  setActiveTab('announcement_studio');
                }}
              />
            )}
            {activeTab === 'performance' && <PerformanceEvaluationView />}
            {activeTab === 'door_plaque' && <RoomDoorPlaqueStudio />}
            {activeTab === 'feedback' && <StudentFeedbackInboxView />}
            {activeTab === 'congrats' && (
              <CongratsPosterStudio
                aiPrefillPoster={aiPosterPrefill}
                onConsumeAiPrefill={handleConsumeAiPosterPrefill}
              />
            )}
            {activeTab === 'ai_training' && isAdmin && <AiTrainingPanel />}
            {activeTab === 'watumishi_kit' && isAdmin && <WatumishiMeetingKitView />}
            {activeTab === 'student_lists' && isAdmin && <StudentYearListsView />}
            {activeTab === 'research' && isAdmin && <ResearchSurveyView />}
            {activeTab === 'admin' && <AdminVaultView />}
          </Suspense>
        </main>
      </div>

      {showProfileModal && (
        <Suspense fallback={null}>
          <ProfileModal onClose={() => setShowProfileModal(false)} />
        </Suspense>
      )}

      <UdosoAiAssistant
        isOpen={aiAssistantOpen}
        onClose={() => setAiAssistantOpen(false)}
        activeTab={activeTab}
        onNavigate={handleSelectNav}
        onApplyReportDraft={(draft) => setAiReportPrefill(draft)}
        onApplyAnnouncementDraft={handleApplyAiAnnouncementDraft}
        onApplyQuickAnnouncementDraft={(draft) =>
          setAiQuickPrefill({
            id: Date.now(),
            title: draft.title,
            paragraphs: draft.paragraphs,
            instructionsAndDeadlines: draft.instructionsAndDeadlines,
          })
        }
        onApplyPosterDraft={(draft) => setAiPosterPrefill(draft)}
        onOpenProfile={() => setShowProfileModal(true)}
      />
    </div>
  );
};

function detectPublicQrRoute(): {
  type: 'meeting' | 'live' | 'survey' | 'kiongozi' | 'maoni' | 'lipa';
  id: string;
} | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const liveId = params.get('live')?.trim();
    if (liveId) return { type: 'live', id: liveId };
    const meetingId = params.get('meeting')?.trim();
    if (meetingId) return { type: 'meeting', id: meetingId };
    const surveyId = params.get('survey')?.trim();
    if (surveyId) return { type: 'survey', id: surveyId };
    const kiongoziId = params.get('kiongozi')?.trim();
    if (kiongoziId) return { type: 'kiongozi', id: kiongoziId };
    const maoniTarget = params.get('maoni')?.trim();
    if (maoniTarget) return { type: 'maoni', id: maoniTarget };
    const lipaNamba = params.get('lipa')?.trim();
    if (lipaNamba) return { type: 'lipa', id: lipaNamba };

    // Fallback: parse query params embedded in hash (e.g. #/?meeting=...)
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx !== -1) {
      const hashParams = new URLSearchParams(hash.slice(qIdx));
      const hLive = hashParams.get('live')?.trim();
      if (hLive) return { type: 'live', id: hLive };
      const hMeeting = hashParams.get('meeting')?.trim();
      if (hMeeting) return { type: 'meeting', id: hMeeting };
      const hSurvey = hashParams.get('survey')?.trim();
      if (hSurvey) return { type: 'survey', id: hSurvey };
      const hKiongozi = hashParams.get('kiongozi')?.trim();
      if (hKiongozi) return { type: 'kiongozi', id: hKiongozi };
      const hMaoni = hashParams.get('maoni')?.trim();
      if (hMaoni) return { type: 'maoni', id: hMaoni };
      const hLipa = hashParams.get('lipa')?.trim();
      if (hLipa) return { type: 'lipa', id: hLipa };
    }
  } catch {
    // ignore malformed URL
  }
  return null;
}

export default function App() {
  const [publicRoute, setPublicRoute] = useState<{
    type: 'meeting' | 'live' | 'survey' | 'kiongozi' | 'maoni' | 'lipa';
    id: string;
  } | null>(() => detectPublicQrRoute());

  const handleOpenPortalLogin = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('meeting');
      url.searchParams.delete('live');
      url.searchParams.delete('survey');
      url.searchParams.delete('kiongozi');
      url.searchParams.delete('maoni');
      url.searchParams.delete('lipa');
      if (
        url.hash.includes('meeting=') ||
        url.hash.includes('live=') ||
        url.hash.includes('survey=') ||
        url.hash.includes('kiongozi=') ||
        url.hash.includes('maoni=') ||
        url.hash.includes('lipa=')
      ) {
        url.hash = '';
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore history errors
    }
    setPublicRoute(null);
  };

  if (publicRoute?.type === 'meeting') {
    return (
      <ErrorBoundary>
        <Suspense fallback={<TabLoadingFallback />}>
          <PublicMeetingPage
            meetingId={publicRoute.id}
            onOpenPortalLogin={handleOpenPortalLogin}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (publicRoute?.type === 'live') {
    return (
      <ErrorBoundary>
        <Suspense fallback={<TabLoadingFallback />}>
          <PublicLivePresentationPage
            meetingId={publicRoute.id}
            onOpenPortalLogin={handleOpenPortalLogin}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (publicRoute?.type === 'survey') {
    return (
      <ErrorBoundary>
        <Suspense fallback={<TabLoadingFallback />}>
          <PublicSurveyPage
            surveyId={publicRoute.id}
            onOpenPortalLogin={handleOpenPortalLogin}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (publicRoute?.type === 'kiongozi') {
    return (
      <ErrorBoundary>
        <Suspense fallback={<TabLoadingFallback />}>
          <PublicLeaderContactPage
            leaderId={publicRoute.id}
            onOpenPortalLogin={handleOpenPortalLogin}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (publicRoute?.type === 'maoni') {
    return (
      <ErrorBoundary>
        <Suspense fallback={<TabLoadingFallback />}>
          <PublicFeedbackPage
            initialTarget={publicRoute.id === '1' ? undefined : publicRoute.id}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (publicRoute?.type === 'lipa') {
    return (
      <ErrorBoundary>
        <Suspense fallback={<TabLoadingFallback />}>
          <PublicPaymentPage
            lipaNamba={publicRoute.id}
            onOpenPortalLogin={handleOpenPortalLogin}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <AuthProvider>
        <MainShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
