import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  Award,
  CalendarDays,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { UdomEmblem } from './components/InstitutionalEmblems';
import { LoginGate } from './components/LoginGate';
import type { MeetingStudioPrefill } from './components/MeetingsView';
import { NotificationsManager } from './components/NotificationsManager';
import type { NavTab } from './components/OverviewDashboard';
import { SwahiliVoiceGuideBot } from './components/SwahiliVoiceGuideBot';
import { AuthProvider, useAuth } from './contexts/AuthContext';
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
  const [voiceGuideOpen, setVoiceGuideOpen] = useState(false);
  const [voiceGuideAutoStartSignal, setVoiceGuideAutoStartSignal] = useState(0);
  const [meetingStudioPrefill, setMeetingStudioPrefill] =
    useState<MeetingStudioPrefill | null>(null);

  const handleOpenVoiceGuide = useCallback((autoStart = false) => {
    setVoiceGuideOpen(true);
    if (autoStart) {
      setVoiceGuideAutoStartSignal((n) => n + 1);
    }
  }, []);

  const handleConsumePrefill = useCallback(() => {
    setMeetingStudioPrefill(null);
  }, []);

  // Preload core lazy view chunks cleanly during browser idle time for instantaneous tab switching
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const timer = window.setTimeout(() => {
      void import('./components/MonthlyReportsView');
      void import('./components/DirectivesWhatsAppView');
      void import('./components/MeetingsView');
      void import('./components/OfficialAnnouncementStudio');
      if (isAdmin) {
        void import('./components/AdminVaultView');
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [firebaseUser, userAccount?.active, isAdmin]);

  if (!authReady || loadingAccount) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-8 py-6 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">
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

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    {
      id: 'overview',
      label: 'Dashibodi ya Ofisi',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'directives',
      label: 'Matangazo & CRs',
      icon: <ClipboardList className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'announcement_studio',
      label: 'Studio ya Tangazo',
      icon: <Megaphone className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'meetings',
      label: 'Vikao & Agenda',
      icon: <CalendarDays className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'reports',
      label: 'Ripoti za Mwezi',
      icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'congrats',
      label: 'Pongezi & Birthday',
      icon: <Award className="w-4 h-4 shrink-0" />,
    },
  ];

  if (isAdmin) {
    navItems.push({
      id: 'admin',
      label: 'Admin & Nembo Kuu',
      icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
    });
  }

  const handleSelectNav = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-slate-200 shrink-0">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <UdomEmblem dataUrl={branding.udomLogoDataUrl} alt="UDOM" size={38} />
          <div className="min-w-0">
            <p className="font-display font-bold text-sm text-slate-900 truncate">
              UDOSO-CNMS
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {branding.academicYear} · UDOM
            </p>
          </div>
        </div>

        <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-2">
          <p className="text-[11px] font-medium text-slate-500">
            {isAdmin ? 'Msimamizi Mkuu (Admin)' : 'Ofisi / Sekretarieti Yako'}
          </p>
          <p className="text-xs font-bold text-slate-900 leading-snug">
            {currentOffice?.shortName}
          </p>

          {isAdmin && (
            <div className="pt-1">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Fungua Dashboard ya Ofisi:
              </label>
              <select
                value={previewOfficeId || userAccount.officeId}
                onChange={(e) => setPreviewOfficeId(e.target.value as OfficeId)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {offices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.order}. {o.shortName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5">
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="w-full flex items-center gap-2.5 p-2 -mx-1 rounded-lg hover:bg-slate-100 text-left transition-colors group"
            title="Fungua Profaili na Pakia Picha"
          >
            {currentUserPhoto ? (
              <img
                src={currentUserPhoto}
                alt={userAccount.fullName}
                className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0 bg-white"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-blue-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                {currentUserInitials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {userAccount.fullName}
              </p>
              <p className="text-[11px] text-slate-500 truncate">{userAccount.title}</p>
              <p className="text-[10px] font-medium text-blue-800 group-hover:underline">
                Profaili &amp; Picha
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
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
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-full bg-white h-full flex flex-col z-10 border-r border-slate-200">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display font-bold text-sm text-slate-900">
                UDOSO-CNMS
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isAdmin && (
              <div className="p-4 border-b border-slate-200">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Chagua Dashboard ya Ofisi:
                </label>
                <select
                  value={previewOfficeId || userAccount.officeId}
                  onChange={(e) => setPreviewOfficeId(e.target.value as OfficeId)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  {offices.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.order}. {o.shortName}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-lg ${
                    activeTab === item.id
                      ? 'bg-blue-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowProfileModal(true);
                }}
                className="w-full flex items-center gap-2.5 p-2 rounded-lg bg-slate-50 hover:bg-slate-100 text-left"
              >
                {currentUserPhoto ? (
                  <img
                    src={currentUserPhoto}
                    alt={userAccount.fullName}
                    className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0 bg-white"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-blue-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    {currentUserInitials}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {userAccount.fullName}
                  </p>
                  <p className="text-[10px] font-medium text-blue-800">
                    Profaili &amp; Picha
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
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
        <header className="bg-white border-b border-slate-200 px-3 sm:px-6 lg:px-8 py-3 sm:py-3.5 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-700 border border-slate-200 rounded-lg shrink-0"
              aria-label="Fungua menyu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-xs sm:text-sm font-bold text-slate-900 truncate whitespace-nowrap">
              {currentOffice?.shortName}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-5 text-xs font-medium text-slate-600">
            <button
              type="button"
              onClick={() => handleSelectNav('directives')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Matangazo
            </button>
            <button
              type="button"
              onClick={() => handleSelectNav('announcement_studio')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Studio ya Barua
            </button>
            <button
              type="button"
              onClick={() => handleSelectNav('meetings')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Vikao
            </button>
            <button
              type="button"
              onClick={() => handleSelectNav('reports')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Ripoti
            </button>
            <button
              type="button"
              onClick={() => handleSelectNav('congrats')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Pongezi
            </button>
          </div>

          <div className="shrink-0 flex items-center gap-1.5 sm:gap-2.5">
            <NotificationsManager onNavigate={handleSelectNav} />
            <button
              type="button"
              onClick={() => handleSelectNav('reports')}
              className="px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
            >
              Rekodi Shughuli
            </button>
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="inline-flex items-center gap-2 pl-1 pr-1 sm:pr-2.5 py-1 rounded-full border border-slate-200 hover:bg-slate-50 transition-colors shrink-0"
              title="Profaili Yangu & Picha"
            >
              {currentUserPhoto ? (
                <img
                  src={currentUserPhoto}
                  alt={userAccount.fullName}
                  className="w-7 h-7 rounded-full object-cover bg-white"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-blue-900 text-white text-[10px] font-bold flex items-center justify-center">
                  {currentUserInitials}
                </div>
              )}
              <span className="hidden sm:inline text-xs font-medium text-slate-700 max-w-[110px] truncate">
                Profaili
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto min-w-0">
          <Suspense fallback={<TabLoadingFallback />}>
            {activeTab === 'overview' && (
              <OverviewDashboard
                onNavigate={handleSelectNav}
                onOpenVoiceGuide={handleOpenVoiceGuide}
              />
            )}
            {activeTab === 'directives' && <DirectivesWhatsAppView />}
            {activeTab === 'announcement_studio' && (
              <OfficialAnnouncementStudio
                prefillDraft={meetingStudioPrefill}
                onConsumePrefill={handleConsumePrefill}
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
            {activeTab === 'reports' && <MonthlyReportsView />}
            {activeTab === 'congrats' && <CongratsPosterStudio />}
            {activeTab === 'admin' && <AdminVaultView />}
          </Suspense>
        </main>
      </div>

      {showProfileModal && (
        <Suspense fallback={null}>
          <ProfileModal onClose={() => setShowProfileModal(false)} />
        </Suspense>
      )}

      <SwahiliVoiceGuideBot
        open={voiceGuideOpen}
        onOpenChange={setVoiceGuideOpen}
        autoStartTourSignal={voiceGuideAutoStartSignal}
        fullName={userAccount.fullName}
        title={userAccount.title}
        officeName={currentOffice?.name || currentOffice?.shortName || 'UDOSO-CNMS'}
        isAdmin={isAdmin}
        activeTab={activeTab}
        onNavigate={handleSelectNav}
        voiceApiBaseUrl={branding.voiceApiBaseUrl}
      />
    </div>
  );
};

function detectPublicQrRoute(): { type: 'meeting' | 'live'; id: string } | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const liveId = params.get('live')?.trim();
    if (liveId) return { type: 'live', id: liveId };
    const meetingId = params.get('meeting')?.trim();
    if (meetingId) return { type: 'meeting', id: meetingId };

    // Fallback: parse query params embedded in hash (e.g. #/?meeting=...)
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx !== -1) {
      const hashParams = new URLSearchParams(hash.slice(qIdx));
      const hLive = hashParams.get('live')?.trim();
      if (hLive) return { type: 'live', id: hLive };
      const hMeeting = hashParams.get('meeting')?.trim();
      if (hMeeting) return { type: 'meeting', id: hMeeting };
    }
  } catch {
    // ignore malformed URL
  }
  return null;
}

export default function App() {
  const [publicRoute, setPublicRoute] = useState<{
    type: 'meeting' | 'live';
    id: string;
  } | null>(() => detectPublicQrRoute());

  const handleOpenPortalLogin = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('meeting');
      url.searchParams.delete('live');
      if (url.hash.includes('meeting=') || url.hash.includes('live=')) {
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

  return (
    <ErrorBoundary>
      <AuthProvider>
        <MainShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
