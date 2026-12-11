import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  Hand,
  MapPin,
  MessageSquareText,
  Mic,
  MicOff,
  MonitorPlay,
  Phone,
  Radio,
  Send,
  ShieldCheck,
  UserCheck,
  Volume2,
  VolumeX,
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
import { AudienceAudioListener } from '../lib/audioRoom';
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
  viewerId: string;
  fullName: string;
  phone: string;
  attendeeType: 'leader' | 'student';
  label: string;
}

function makeViewerId(): string {
  return `vw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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
      if (!saved) return null;
      const parsed = JSON.parse(saved) as Partial<CheckedInViewer>;
      if (!parsed.fullName) return null;
      const viewerId =
        parsed.viewerId && /^[a-zA-Z0-9_-]+$/.test(parsed.viewerId)
          ? parsed.viewerId
          : makeViewerId();
      const normalized: CheckedInViewer = {
        viewerId,
        fullName: parsed.fullName,
        phone: parsed.phone || '',
        attendeeType: parsed.attendeeType === 'leader' ? 'leader' : 'student',
        label: parsed.label || '',
      };
      if (!parsed.viewerId) {
        localStorage.setItem(`udoso_live_viewer_${meetingId}`, JSON.stringify(normalized));
      }
      return normalized;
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

  // Interactive Slide Poll / Q&A State
  const [votedPolls, setVotedPolls] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem(`udoso_live_votes_${meetingId}`);
      return saved ? (JSON.parse(saved) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });
  const [submittingVote, setSubmittingVote] = useState(false);
  const [qaDraft, setQaDraft] = useState('');
  const [submittingQa, setSubmittingQa] = useState(false);
  const [qaSubmittedCount, setQaSubmittedCount] = useState<Record<string, number>>({});
  const [interactionNotice, setInteractionNotice] = useState<string | null>(null);
  const [interactionError, setInteractionError] = useState<string | null>(null);

  // Online Meeting Audio State
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioListenerRef = useRef<AudienceAudioListener | null>(null);
  const [audioStatus, setAudioStatus] = useState<'idle' | 'connecting' | 'connected' | 'failed'>(
    'idle',
  );
  const [outputMuted, setOutputMuted] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [raisingHand, setRaisingHand] = useState(false);
  const [speakerMicActive, setSpeakerMicActive] = useState(false);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);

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

  // Clear slide-level transient message when slide changes
  useEffect(() => {
    setInteractionNotice(null);
    setInteractionError(null);
    setQaDraft('');
  }, [activeSlide?.id]);

  const joinedEpochRef = useRef<number | null>(null);

  // Audio session cleanup, epoch resync & presenter-revoked speaker protection
  useEffect(() => {
    if (!state?.audioSessionActive || !state?.isLive) {
      audioListenerRef.current?.leave();
      audioListenerRef.current = null;
      joinedEpochRef.current = null;
      setAudioStatus('idle');
      setSpeakerMicActive(false);
      setHandRaised(false);
      setAudioNotice(null);
      return;
    }
    const currentEpoch = state.audioSessionEpoch || 1;
    if (
      joinedEpochRef.current !== null &&
      joinedEpochRef.current !== currentEpoch &&
      audioListenerRef.current &&
      remoteAudioRef.current &&
      viewerProfile
    ) {
      joinedEpochRef.current = currentEpoch;
      void audioListenerRef.current.join({
        meetingId,
        officeId: state.officeId,
        viewerId: viewerProfile.viewerId,
        sessionEpoch: currentEpoch,
        audioElement: remoteAudioRef.current,
        onConnectionState: (st) => {
          setAudioStatus(st);
          if (st === 'failed') {
            setAudioNotice(
              'Mtandao umeshindwa kuunganisha sauti moja kwa moja. Bofya "Jiunge na Sauti" kujaribu tena.',
            );
          }
        },
      });
    }
  }, [
    meetingId,
    state?.audioSessionActive,
    state?.isLive,
    state?.audioSessionEpoch,
    state?.officeId,
    viewerProfile,
  ]);

  const isApprovedSpeaker = Boolean(
    viewerProfile &&
      state?.audioSessionActive &&
      state?.approvedSpeakerId &&
      state.approvedSpeakerId === viewerProfile.viewerId,
  );

  useEffect(() => {
    if (!isApprovedSpeaker && speakerMicActive) {
      setSpeakerMicActive(false);
      void audioListenerRef.current?.setSpeakerMic(false);
    }
    if (isApprovedSpeaker) {
      setHandRaised(false);
    }
  }, [isApprovedSpeaker, speakerMicActive]);

  useEffect(() => {
    return () => {
      audioListenerRef.current?.leave();
      audioListenerRef.current = null;
    };
  }, []);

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
    const viewerId = makeViewerId();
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
        viewerId,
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

  const handleVoteOption = async (optionText: string, optionIndex: number) => {
    if (!state || !activeSlide || !viewerProfile) return;
    if (!activeSlide.interactionOpen || submittingVote) return;

    setInteractionError(null);
    setInteractionNotice(null);
    setSubmittingVote(true);

    const responseId = `${activeSlide.id}__${viewerProfile.viewerId}`;
    try {
      await setDoc(doc(db, 'meetings', meetingId, 'slideResponses', responseId), {
        id: responseId,
        meetingId,
        officeId: state.officeId,
        slideId: activeSlide.id,
        slideIndex: activeSlideIndex,
        responseType: 'poll',
        viewerId: viewerProfile.viewerId,
        viewerName: viewerProfile.fullName,
        viewerRoleLabel: viewerProfile.label.slice(0, 155),
        attendeeType: viewerProfile.attendeeType,
        selectedOption: optionText.slice(0, 195),
        selectedOptionIndex: optionIndex,
        answerText: '',
        createdAt: serverTimestamp(),
      });

      const nextVotes = { ...votedPolls, [activeSlide.id]: optionText };
      setVotedPolls(nextVotes);
      try {
        localStorage.setItem(`udoso_live_votes_${meetingId}`, JSON.stringify(nextVotes));
      } catch {
        // ignore
      }
      setInteractionNotice(`Kura yako ("${optionText}") imerekodiwa kwa Mwasilishaji.`);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'already-exists' || code === 'permission-denied') {
        const nextVotes = { ...votedPolls, [activeSlide.id]: optionText };
        setVotedPolls(nextVotes);
        try {
          localStorage.setItem(`udoso_live_votes_${meetingId}`, JSON.stringify(nextVotes));
        } catch {
          // ignore
        }
        setInteractionNotice('Kura yako kwenye slide hii tayari imerekodiwa.');
      } else {
        setInteractionError('Imeshindwa kutuma kura yako. Hakikisha mtandao upo sawa.');
      }
    } finally {
      setSubmittingVote(false);
    }
  };

  const handleSubmitQa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!state || !activeSlide || !viewerProfile) return;
    const cleanText = qaDraft.trim();
    if (!cleanText || !activeSlide.interactionOpen || submittingQa) return;

    setInteractionError(null);
    setInteractionNotice(null);
    setSubmittingQa(true);

    const responseId = `qa_${activeSlide.id}_${viewerProfile.viewerId}_${Date.now().toString(36)}`.slice(
      0,
      115,
    );
    try {
      await setDoc(doc(db, 'meetings', meetingId, 'slideResponses', responseId), {
        id: responseId,
        meetingId,
        officeId: state.officeId,
        slideId: activeSlide.id,
        slideIndex: activeSlideIndex,
        responseType: 'qa',
        viewerId: viewerProfile.viewerId,
        viewerName: viewerProfile.fullName,
        viewerRoleLabel: viewerProfile.label.slice(0, 155),
        attendeeType: viewerProfile.attendeeType,
        selectedOption: '',
        selectedOptionIndex: -1,
        answerText: cleanText.slice(0, 1180),
        createdAt: serverTimestamp(),
      });

      setQaDraft('');
      setQaSubmittedCount((prev) => ({
        ...prev,
        [activeSlide.id]: (prev[activeSlide.id] || 0) + 1,
      }));
      setInteractionNotice('Jibu lako limetumwa na kurekodiwa kwenye akaunti ya Mwasilishaji.');
    } catch {
      setInteractionError('Imeshindwa kutuma jibu lako. Hakikisha upigaji majibu bado uko wazi.');
    } finally {
      setSubmittingQa(false);
    }
  };

  const handleJoinAudio = async (): Promise<boolean> => {
    if (!state?.audioSessionActive || !viewerProfile || !remoteAudioRef.current) return false;
    setAudioNotice(null);
    if (!audioListenerRef.current) {
      audioListenerRef.current = new AudienceAudioListener();
    }
    const epoch = state.audioSessionEpoch || 1;
    try {
      const ok = await audioListenerRef.current.join({
        meetingId,
        officeId: state.officeId,
        viewerId: viewerProfile.viewerId,
        sessionEpoch: epoch,
        audioElement: remoteAudioRef.current,
        onConnectionState: (st) => {
          setAudioStatus(st);
          if (st === 'failed') {
            setAudioNotice(
              'Mtandao umeshindwa kuunganisha sauti moja kwa moja. Bofya "Jiunge na Sauti" kujaribu tena.',
            );
          }
        },
      });
      if (ok) {
        joinedEpochRef.current = epoch;
      }
      return ok;
    } catch {
      setAudioStatus('failed');
      setAudioNotice('Imeshindwa kuanzisha muunganisho wa sauti ya kikao.');
      return false;
    }
  };

  const handleLeaveAudio = () => {
    audioListenerRef.current?.leave();
    audioListenerRef.current = null;
    joinedEpochRef.current = null;
    setAudioStatus('idle');
    setSpeakerMicActive(false);
    setAudioNotice(null);
  };

  const handleToggleSpeakerMic = async () => {
    if (!isApprovedSpeaker) return;
    setAudioNotice(null);
    if (audioStatus !== 'connected' || !audioListenerRef.current) {
      const joined = await handleJoinAudio();
      if (!joined) return;
    }
    const next = !speakerMicActive;
    try {
      await audioListenerRef.current?.setSpeakerMic(next);
      setSpeakerMicActive(next);
      setAudioNotice(
        next ? 'Maiki yako iko hewani — wajumbe wanakusikia sasa.' : 'Maiki yako imezimwa.',
      );
    } catch (err) {
      setAudioNotice(
        err instanceof Error
          ? err.message
          : 'Ruhusu matumizi ya kipaza sauti (Microphone) kwenye kivinjari chako.',
      );
    }
  };

  const handleRaiseHand = async () => {
    if (!state?.audioSessionActive || !viewerProfile || raisingHand) return;
    setRaisingHand(true);
    setAudioNotice(null);
    try {
      await setDoc(doc(db, 'meetings', meetingId, 'audioHands', viewerProfile.viewerId), {
        viewerId: viewerProfile.viewerId,
        meetingId,
        officeId: state.officeId,
        viewerName: viewerProfile.fullName,
        viewerRoleLabel: viewerProfile.label.slice(0, 155),
        status: 'waiting',
        updatedAt: serverTimestamp(),
      });
      setHandRaised(true);
      setAudioNotice('Ombi lako la kuongea limetumwa kwa Mwasilishaji. Subiri ruhusa.');
    } catch {
      setAudioNotice('Imeshindwa kutuma ombi la kuongea.');
    } finally {
      setRaisingHand(false);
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
            Jaza taarifa zako za msingi hapa chini ili uweze kufuatilia slides, kupiga kura au kujibu maswali mubashara (Live) kwenye simu au kompyuta yako.
          </p>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setAttendeeType('student')}
              className={`flex-1 py-2.5 text-xs font-semibold rounded-lg border ${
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
              className={`flex-1 py-2.5 text-xs font-semibold rounded-lg border ${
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
  const activeInteractionMode = activeSlide?.interactionMode || 'none';
  const activeOptions = (activeSlide?.interactionOptions || []).filter((o) => o.trim().length > 0);
  const myPollVote = activeSlide ? votedPolls[activeSlide.id] : undefined;

  return (
    <div
      className={`min-h-screen ${theme.bg} ${theme.text} flex flex-col print:hidden`}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Screen-reader-only audio element (not display:none so mobile browsers keep decoding audio) */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />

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

      {/* Online Meeting Audio Bar (Visible ONLY when presenter enables online audio) */}
      {state.isLive && state.audioSessionActive && (
        <div className="px-4 sm:px-8 py-2.5 border-b border-white/10 bg-black/25">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-xs min-w-0">
              {isApprovedSpeaker ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                  <Mic className="w-4 h-4 shrink-0" />
                  {speakerMicActive
                    ? 'Maiki Yako Iko Hewani — Unasikika Kwa Wote'
                    : "UMERUHUSIWA KUONGEA — Bofya 'Washa Maiki Yangu' uongee kwa wote!"}
                </span>
              ) : state.approvedSpeakerId ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                  <Volume2 className="w-4 h-4 shrink-0" />
                  Mchangiaji Anaongea: {state.approvedSpeakerName || 'Mjumbe'}
                </span>
              ) : state.presenterMicOn ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                  <Volume2 className="w-4 h-4 shrink-0" />
                  Sauti ya Mtoa Mada ({state.presenterName}) Iko Hewani
                </span>
              ) : (
                <span className={`inline-flex items-center gap-1.5 ${theme.sub}`}>
                  <VolumeX className="w-4 h-4 shrink-0" />
                  Sauti ya Kikao Imewashwa · Mtoa Mada Hajaanza Kuongea
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {audioStatus === 'idle' || audioStatus === 'failed' ? (
                <button
                  type="button"
                  onClick={() => void handleJoinAudio()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg min-h-[40px]"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Jiunge na Sauti (Sikiliza)
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !outputMuted;
                      setOutputMuted(next);
                      audioListenerRef.current?.setMutedOutput(next);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white/10 hover:bg-white/20 rounded-lg min-h-[40px]"
                  >
                    {outputMuted ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5 text-rose-300" />
                        Fungua Spika
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
                        {audioStatus === 'connecting' ? 'Inaunganisha...' : 'Nyamazisha Spika'}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleLeaveAudio}
                    className="px-3 py-2 text-xs font-medium text-rose-200 border border-rose-400/40 rounded-lg hover:bg-rose-950/50 min-h-[40px]"
                  >
                    Ondoka Sauti
                  </button>
                </>
              )}

              {isApprovedSpeaker ? (
                <button
                  type="button"
                  onClick={() => void handleToggleSpeakerMic()}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg min-h-[40px] ${
                    speakerMicActive
                      ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  }`}
                >
                  {speakerMicActive ? (
                    <>
                      <MicOff className="w-3.5 h-3.5" />
                      Zima Maiki Yangu
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" />
                      Washa Maiki Yangu
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={handRaised || raisingHand}
                  onClick={() => void handleRaiseHand()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg disabled:opacity-60 min-h-[40px]"
                >
                  <Hand className="w-3.5 h-3.5 text-amber-300" />
                  {handRaised ? 'Ombi Limetumwa' : 'Omba Kuongea'}
                </button>
              )}
            </div>
          </div>
          {audioNotice && (
            <p className="max-w-5xl mx-auto text-[11px] text-amber-200 mt-1.5">{audioNotice}</p>
          )}
        </div>
      )}

      {/* Main Slide Viewport & Interactive Participation */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8 relative overflow-hidden gap-5">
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
          <div className="max-w-5xl w-full mx-auto space-y-5">
            <div className="select-none" onDragStart={(e) => e.preventDefault()}>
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

            {/* Interactive Slide Participation Widget (Poll/Election or Q&A) */}
            {activeInteractionMode !== 'none' && (
              <section
                aria-label="Ushiriki wa Wajumbe"
                className="bg-white text-slate-900 border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4 shadow-lg"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2">
                    {activeInteractionMode === 'poll' ? (
                      <BarChart3 className="w-4 h-4 text-blue-900" />
                    ) : (
                      <MessageSquareText className="w-4 h-4 text-blue-900" />
                    )}
                    <h3 className="text-sm font-bold text-slate-900">
                      {activeInteractionMode === 'poll'
                        ? 'Piga Kura / Fanya Uchaguzi Sasa'
                        : 'Toa Jibu au Mchango Wako Sasa'}
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500 font-mono-tabular">
                    {activeSlide.interactionOpen ? 'Dirisha Liko Wazi' : 'Dirisha Limefungwa'}
                  </span>
                </div>

                {activeSlide.interactionQuestion && (
                  <p className="text-sm font-semibold text-slate-900">
                    {activeSlide.interactionQuestion}
                  </p>
                )}

                {activeInteractionMode === 'poll' && (
                  <div className="space-y-3">
                    {!activeSlide.interactionOpen && !myPollVote ? (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                        Upigaji kura kwenye slide hii bado haujafunguliwa au umeshafungwa na Mwasilishaji.
                      </p>
                    ) : myPollVote ? (
                      <div className="flex items-center gap-2 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg p-3 font-medium">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>
                          Umeshapiga kura: <span className="font-bold">{myPollVote}</span> (Imerekodiwa kwa Mwasilishaji).
                        </span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {activeOptions.map((opt, idx) => (
                          <button
                            key={idx}
                            type="button"
                            disabled={submittingVote || !activeSlide.interactionOpen}
                            onClick={() => void handleVoteOption(opt, idx)}
                            className="w-full text-left px-4 py-3 text-sm font-semibold text-slate-900 bg-slate-50 hover:bg-blue-900 hover:text-white border border-slate-300 hover:border-blue-900 rounded-xl transition-colors disabled:opacity-50 min-h-[44px]"
                          >
                            {idx + 1}. {opt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeInteractionMode === 'qa' && (
                  <form onSubmit={handleSubmitQa} className="space-y-3">
                    {!activeSlide.interactionOpen ? (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                        Mwasilishaji bado hajafungua au ameshafunga nafasi ya kuandika majibu kwenye slide hii.
                      </p>
                    ) : (
                      <>
                        <textarea
                          rows={3}
                          required
                          maxLength={1000}
                          value={qaDraft}
                          onChange={(e) => setQaDraft(e.target.value)}
                          placeholder="Andika jibu lako, pendekezo au swali hapa..."
                          className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            Majibu yanatumwa moja kwa moja kwa {state.presenterName}
                            {(qaSubmittedCount[activeSlide.id] || 0) > 0
                              ? ` · Umetuma ${qaSubmittedCount[activeSlide.id]}`
                              : ''}
                          </span>
                          <button
                            type="submit"
                            disabled={submittingQa || qaDraft.trim().length === 0}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50 min-h-[44px]"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {submittingQa ? 'Inatuma...' : 'Tuma Jibu Kwa Mwasilishaji'}
                          </button>
                        </div>
                      </>
                    )}
                  </form>
                )}

                {interactionNotice && (
                  <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                    {interactionNotice}
                  </p>
                )}
                {interactionError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {interactionError}
                  </p>
                )}
              </section>
            )}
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
