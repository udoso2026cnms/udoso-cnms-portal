import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  MapPin,
  MonitorPlay,
  Phone,
  Radio,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type {
  PresentationSlide,
  PublicMeetingDoc,
  PublicPresentationState,
} from '../types/udoso';
import { PresentationSlideStage, STAGE_THEMES } from './PresentationSlideStage';

interface PublicLivePresentationPageProps {
  meetingId: string;
  onOpenPortalLogin: () => void;
}

interface CheckedInViewer {
  fullName: string;
  phone: string;
  attendeeType: 'leader' | 'student';
  label: string;
}

export const PublicLivePresentationPage: React.FC<PublicLivePresentationPageProps> = ({
  meetingId,
  onOpenPortalLogin,
}) => {
  const [state, setState] = useState<PublicPresentationState | null>(null);
  const [fallbackMeeting, setFallbackMeeting] = useState<PublicMeetingDoc | null>(null);
  const [slides, setSlides] = useState<PresentationSlide[]>([]);
  const [loading, setLoading] = useState(true);

  const [viewerProfile, setViewerProfile] = useState<CheckedInViewer | null>(() => {
    try {
      const saved = localStorage.getItem(`udoso_live_viewer_${meetingId}`);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Check-in form state
  const [attendeeType, setAttendeeType] = useState<'leader' | 'student'>('student');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [leaderTitle, setLeaderTitle] = useState('');
  const [program, setProgram] = useState('');
  const [studyYear, setStudyYear] = useState('Mwaka wa 1');
  const [regNo, setRegNo] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkInError, setCheckInError] = useState<string | null>(null);

  useEffect(() => {
    if (!meetingId) {
      setLoading(false);
      return;
    }
    const unsubState = onSnapshot(
      doc(db, 'publicPresentations', meetingId),
      (snap) => {
        if (!snap.exists()) {
          setState(null);
          setLoading(false);
          return;
        }
        setState(snap.data() as PublicPresentationState);
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );

    const unsubMeeting = onSnapshot(
      doc(db, 'publicMeetings', meetingId),
      (snap) => {
        if (snap.exists()) {
          setFallbackMeeting(snap.data() as PublicMeetingDoc);
        } else {
          setFallbackMeeting(null);
        }
      },
      () => {},
    );

    return () => {
      unsubState();
      unsubMeeting();
    };
  }, [meetingId]);

  useEffect(() => {
    if (!meetingId || !viewerProfile || !state?.isLive) {
      setSlides([]);
      return;
    }
    const slidesQuery = query(
      collection(db, 'publicPresentations', meetingId, 'slides'),
      orderBy('index', 'asc'),
    );
    const unsubSlides = onSnapshot(
      slidesQuery,
      (snap) => {
        setSlides(snap.docs.map((d) => d.data() as PresentationSlide));
      },
      () => {
        setSlides([]);
      },
    );
    return () => unsubSlides();
  }, [meetingId, viewerProfile, state?.isLive]);

  const activeSlide = useMemo(() => {
    if (slides.length === 0 || !state) return null;
    const idx = Math.max(0, Math.min(slides.length - 1, state.currentSlideIndex));
    return slides[idx] || null;
  }, [slides, state]);

  const activeSlideIndex = useMemo(() => {
    if (slides.length === 0 || !state) return 0;
    return Math.max(0, Math.min(slides.length - 1, state.currentSlideIndex));
  }, [slides.length, state]);

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!state) return;
    setCheckInError(null);

    if (fullName.trim().length < 2) {
      setCheckInError('Tafadhali jaza majina yako kamili.');
      return;
    }
    if (phone.trim().length < 6) {
      setCheckInError('Tafadhali weka namba yako ya simu inayopatikana.');
      return;
    }
    if (attendeeType === 'leader' && leaderTitle.trim().length < 2) {
      setCheckInError('Tafadhali taja cheo chako.');
      return;
    }
    if (attendeeType === 'student') {
      if (program.trim().length < 2) {
        setCheckInError('Tafadhali jaza programu unayosoma.');
        return;
      }
      if (regNo.trim().length < 3) {
        setCheckInError('Tafadhali jaza Registration Number (Reg. No.) yako.');
        return;
      }
    }

    setCheckingIn(true);
    const viewerId = `vw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    try {
      await setDoc(doc(db, 'meetings', meetingId, 'presentationViewers', viewerId), {
        id: viewerId,
        meetingId,
        officeId: state.officeId,
        attendeeType,
        fullName: fullName.trim(),
        phone: phone.trim(),
        leaderTitle: attendeeType === 'leader' ? leaderTitle.trim() : '',
        program: attendeeType === 'student' ? program.trim() : '',
        studyYear: attendeeType === 'student' ? studyYear.trim() : '',
        regNo: attendeeType === 'student' ? regNo.trim().toUpperCase() : '',
        joinedAtLabel: nowLabel,
        createdAt: serverTimestamp(),
      });

      const cached: CheckedInViewer = {
        fullName: fullName.trim(),
        phone: phone.trim(),
        attendeeType,
        label:
          attendeeType === 'leader'
            ? leaderTitle.trim()
            : `${program.trim()} (${regNo.trim().toUpperCase()})`,
      };
      try {
        localStorage.setItem(`udoso_live_viewer_${meetingId}`, JSON.stringify(cached));
      } catch {
        // ignore
      }
      setViewerProfile(cached);
    } catch (err) {
      console.error('Failed viewer check-in:', err);
      setCheckInError('Imeshindwa kusajili taarifa zako. Hakikisha intaneti iko sawa.');
    } finally {
      setCheckingIn(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-sm font-semibold">Inapakia Live Presentation...</p>
          <p className="text-xs text-slate-400">UDOSO-CNMS · Chuo Kikuu cha Dodoma</p>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4">
          <MonitorPlay className="w-8 h-8 text-blue-900 mx-auto" />
          <h1 className="text-base font-bold text-slate-900">
            {fallbackMeeting
              ? `Wasilisho: ${fallbackMeeting.title}`
              : 'Wasilisho la Kikao Linaandaliwa'}
          </h1>
          {fallbackMeeting && (
            <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 text-left">
              <p className="font-semibold text-blue-900">{fallbackMeeting.officeName}</p>
              <p className="inline-flex items-center gap-1.5 mr-3">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                {fallbackMeeting.meetingDate} · Saa {fallbackMeeting.meetingTime}
              </p>
              <p className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-500" />
                {fallbackMeeting.venue}
              </p>
            </div>
          )}
          <p className="text-xs text-slate-600 leading-relaxed">
            Mtoa mada bado anakamilisha kuandaa au kuanzisha slides za kikao hiki. Ukurasa huu utafunguka moja kwa moja mara slides zitakapoanza kuwasilishwa.
          </p>
          <button
            type="button"
            onClick={onOpenPortalLogin}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg"
          >
            Fungua Portal ya Uongozi
          </button>
        </div>
      </div>
    );
  }

  // Step 1: Mandatory Attendee Check-In Form before accessing live slide stream
  if (!viewerProfile) {
    return (
      <div className="min-h-screen bg-slate-50 py-6 px-3 sm:px-6 flex items-center justify-center">
        <form
          onSubmit={handleCheckIn}
          className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="border-b border-slate-200 pb-4 space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-900">
              UDOSO-CNMS · Live Presentation Check-In
            </p>
            <h1 className="text-lg font-bold text-slate-900">{state.title}</h1>
            <p className="text-xs text-slate-600">
              {state.officeName} · Mtoa Mada: <span className="font-semibold">{state.presenterName}</span>
            </p>
          </div>

          <p className="text-xs text-slate-700 leading-relaxed bg-blue-50 border border-blue-200 rounded-lg p-3">
            Jaza taarifa zako za msingi hapa chini ili uweze kufuatilia slides za kikao mubashara (Live) kwenye simu au kompyuta yako. (Hauruhusiwi kupakua slides hizi).
          </p>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setAttendeeType('student')}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg border ${
                attendeeType === 'student'
                  ? 'bg-blue-900 text-white border-blue-900'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              Mimi ni Mwanafunzi
            </button>
            <button
              type="button"
              onClick={() => setAttendeeType('leader')}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg border ${
                attendeeType === 'leader'
                  ? 'bg-blue-900 text-white border-blue-900'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              Mimi ni Kiongozi
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Majina Kamili *
              </label>
              <input
                type="text"
                required
                placeholder="Mfano: Neema Joseph Peter"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3 h-3" />
                  Namba ya Simu *
                </span>
              </label>
              <input
                type="tel"
                required
                placeholder="07... au 06..."
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>

            {attendeeType === 'leader' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cheo Chako *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Mfano: CR BSc Biology Mwaka wa 1"
                  value={leaderTitle}
                  onChange={(e) => setLeaderTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Programu Unayosoma *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="BSc in Physics"
                    value={program}
                    onChange={(e) => setProgram(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mwaka *
                  </label>
                  <select
                    value={studyYear}
                    onChange={(e) => setStudyYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Mwaka wa 1">Mwaka wa 1</option>
                    <option value="Mwaka wa 2">Mwaka wa 2</option>
                    <option value="Mwaka wa 3">Mwaka wa 3</option>
                    <option value="Mwaka wa 4">Mwaka wa 4</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Registration Number (Reg. No.) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="T/UDOM/2025/00123"
                    value={regNo}
                    onChange={(e) => setRegNo(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>

          {checkInError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {checkInError}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              Muunganisho salama wa kikao
            </span>
            <button
              type="submit"
              disabled={checkingIn}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-60"
            >
              <UserCheck className="w-4 h-4" />
              {checkingIn ? 'Inasajili...' : 'Ingia Kwenye Wasilisho Live'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const theme = STAGE_THEMES[state.themeId] || STAGE_THEMES.navy;

  // Step 2: Live Synced View-Only Projector Canvas (Anti-download protected)
  return (
    <div
      className={`min-h-screen ${theme.bg} ${theme.text} flex flex-col select-none print:hidden`}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      {/* Top Bar */}
      <header className="px-4 sm:px-8 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-wider ${theme.accentText}`}>
            {state.officeName} · {state.title}
          </p>
          <p className={`text-xs ${theme.sub} truncate`}>
            Mtoa Mada: {state.presenterName}
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Radio
              className={`w-3.5 h-3.5 ${
                state.isLive ? 'text-emerald-400 animate-pulse' : 'text-slate-400'
              }`}
            />
            {state.isLive ? 'MUBASHARA (LIVE)' : 'INASUBIRI'}
          </span>
          {slides.length > 0 && state.isLive && (
            <span className={`font-mono-tabular ${theme.sub}`}>
              Slide {activeSlideIndex + 1} / {slides.length}
            </span>
          )}
        </div>
      </header>

      {/* Main Slide Viewport */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8 relative overflow-hidden">
        {/* Subtle Attendee Watermark */}
        <div className="pointer-events-none fixed bottom-12 right-4 text-[10px] opacity-25 font-mono-tabular z-20">
          {viewerProfile.fullName} · {viewerProfile.phone}
        </div>

        {!state.isLive ? (
          <div className={`max-w-lg w-full border rounded-2xl p-8 text-center space-y-3 ${theme.card}`}>
            <MonitorPlay className={`w-10 h-10 mx-auto ${theme.accentText}`} />
            <h2 className="text-lg font-bold">
              Wasilisho Halijaanza au Limehitimishwa
            </h2>
            <p className={`text-xs leading-relaxed ${theme.sub}`}>
              Umefanikiwa kujiunga kama <span className="font-semibold">{viewerProfile.fullName}</span>. Skrini hii itabadilika moja kwa moja mara tu mtoa mada atakapoanzisha slides.
            </p>
            <div className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400 font-medium pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Mahudhurio yako yamethibitishwa
            </div>
          </div>
        ) : !activeSlide ? (
          <div className={`max-w-lg w-full border rounded-2xl p-8 text-center ${theme.card}`}>
            <p className="text-sm font-semibold">Inapakia yaliyomo ya slide...</p>
          </div>
        ) : (
          <div className="max-w-5xl w-full mx-auto">
            <PresentationSlideStage
              slide={activeSlide}
              slideIndex={activeSlideIndex}
              totalSlides={slides.length}
              visiblePointCount={state.visiblePointCount}
              themeId={state.themeId}
              globalTransition={state.transitionEffect || 'drop'}
              dimPreviousPoints={Boolean(state.dimPreviousPoints)}
              officeName={state.officeName}
              presenterName={state.presenterName}
              academicYear={fallbackMeeting?.academicYear || '2026/2027'}
              size="public"
            />
          </div>
        )}
      </main>

      <footer className="px-4 sm:px-8 py-2.5 border-t border-white/10 flex items-center justify-between text-[11px] opacity-75">
        <span>Inaonyeshwa moja kwa moja — hairuhusiwi kupakua</span>
        <span>UDOSO-CNMS · Chuo Kikuu cha Dodoma</span>
      </footer>
    </div>
  );
};
