import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Headphones,
  HelpCircle,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  buildPersonalizedVoiceGuideChapters,
  STATIC_ESCALATION_CLIPS,
  type SpeechSegment,
} from '../data/voiceGuideScripts';
import {
  askSwahiliGuideBot,
  askSwahiliGuideBotByVoice,
  getBrowserSpeechRecognitionCtor,
  resolveVoiceApiBaseUrl,
  SwahiliVoicePlayer,
  type VoicePersona,
  type VoicePlaybackStatus,
} from '../lib/voiceGuideClient';
import type { NavTab } from './OverviewDashboard';

interface SwahiliVoiceGuideBotProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  autoStartTourSignal: number;
  fullName: string;
  title: string;
  officeName: string;
  isAdmin: boolean;
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  voiceApiBaseUrl?: string;
}

type CheckpointPhase =
  | 'none'
  | 'asking_question'
  | 'awaiting_reply'
  | 'explaining_more'
  | 'escalating_to_admin'
  | 'escalated_to_sec_gen'
  | 'transitioning';

const QUICK_QUESTIONS: string[] = [
  'Nifanyeje kurekodi tukio la kila siku?',
  'Nikichelewa kutuma ripoti ya mwezi itakuwaje?',
  'Nitawekaje sahihi na picha yangu kwenye barua?',
  'Nitazuiaje kurudia tangazo kwenye magroup ya CRs?',
];

export const SwahiliVoiceGuideBot: React.FC<SwahiliVoiceGuideBotProps> = ({
  open,
  onOpenChange,
  autoStartTourSignal,
  fullName,
  title,
  officeName,
  isAdmin,
  activeTab,
  onNavigate,
  voiceApiBaseUrl,
}) => {
  const chapters = useMemo(
    () =>
      buildPersonalizedVoiceGuideChapters({
        fullName,
        title,
        officeName,
        isAdmin,
      }),
    [fullName, title, officeName, isAdmin],
  );

  const playerRef = useRef<SwahiliVoicePlayer | null>(null);
  if (!playerRef.current) {
    playerRef.current = new SwahiliVoicePlayer();
  }

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [continuousTour, setContinuousTour] = useState(true);
  const [askCheckpoints, setAskCheckpoints] = useState(true);
  const [syncTabsWithAudio, setSyncTabsWithAudio] = useState(true);
  const [voicePersona, setVoicePersona] = useState<VoicePersona>('Charon');
  const [playbackRate, setPlaybackRate] = useState<number>(0.95);
  const [playbackStatus, setPlaybackStatus] = useState<VoicePlaybackStatus>('idle');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [segmentProgress, setSegmentProgress] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0,
  });
  const [checkpointPhase, setCheckpointPhase] = useState<CheckpointPhase>('none');
  const [clarifyAttempts, setClarifyAttempts] = useState<number>(0);
  const [speakingCustomAnswer, setSpeakingCustomAnswer] = useState(false);

  const [questionInput, setQuestionInput] = useState('');
  const [askingBot, setAskingBot] = useState(false);
  const [lastAnswerAudio, setLastAnswerAudio] = useState<{
    questionLabel: string;
    segments: SpeechSegment[];
  } | null>(null);
  const [qaError, setQaError] = useState<string | null>(null);

  // Voice recording & speech recognition for spoken questions
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const [recordingQuestion, setRecordingQuestion] = useState(false);

  const continuousRef = useRef(continuousTour);
  const askCheckpointsRef = useRef(askCheckpoints);
  const syncTabsRef = useRef(syncTabsWithAudio);
  const voiceRef = useRef(voicePersona);
  const rateRef = useRef(playbackRate);
  const chaptersRef = useRef(chapters);
  const voiceApiBaseRef = useRef(voiceApiBaseUrl);

  continuousRef.current = continuousTour;
  askCheckpointsRef.current = askCheckpoints;
  syncTabsRef.current = syncTabsWithAudio;
  voiceRef.current = voicePersona;
  rateRef.current = playbackRate;
  chaptersRef.current = chapters;
  voiceApiBaseRef.current = voiceApiBaseUrl;

  const currentChapter = chapters[selectedIndex] || chapters[0];

  const handleAudioStatus = useCallback((st: VoicePlaybackStatus, detail?: string) => {
    setPlaybackStatus(st);
    if (st === 'error' && detail) {
      setStatusError(detail);
    } else if (st === 'playing' || st === 'loading') {
      setStatusError(null);
    }
  }, []);

  const playChapterAtIndex = useCallback(
    (idx: number, navigateNow = true) => {
      const list = chaptersRef.current;
      const target = list[idx];
      if (!target || !playerRef.current) return;

      playerRef.current.unlockAudioContextSync();
      setSelectedIndex(idx);
      setSpeakingCustomAnswer(false);
      setCheckpointPhase('none');
      setClarifyAttempts(0);
      setStatusError(null);

      if (navigateNow && syncTabsRef.current) {
        onNavigate(target.navTab);
      }

      void playerRef.current.playSequence({
        segments: target.segments,
        voiceName: voiceRef.current,
        playbackRate: rateRef.current,
        voiceApiBaseUrl: voiceApiBaseRef.current,
        onStatusChange: handleAudioStatus,
        onSegmentChange: (current, total) => setSegmentProgress({ current: current + 1, total }),
        onEnded: () => {
          if (askCheckpointsRef.current && target.checkpoint) {
            setCheckpointPhase('asking_question');
            void playerRef.current?.playSequence({
              segments: [
                {
                  staticAudioKey: target.checkpoint.questionStaticAudioKey,
                  text: target.checkpoint.questionAudioText,
                  pauseAfterMs: 0,
                  styleHint: 'Warm inquisitive gentle question asking if the listener understood clearly.',
                },
              ],
              voiceName: voiceRef.current,
              playbackRate: rateRef.current,
              voiceApiBaseUrl: voiceApiBaseRef.current,
              onStatusChange: handleAudioStatus,
              onEnded: () => {
                setCheckpointPhase('awaiting_reply');
              },
            });
            return;
          }

          if (continuousRef.current && idx + 1 < list.length) {
            playChapterAtIndex(idx + 1, true);
          }
        },
      });
    },
    [onNavigate, handleAudioStatus],
  );

  // Triggered from dashboard CTA button inside click turn
  const lastSignalRef = useRef(0);
  useEffect(() => {
    if (autoStartTourSignal > 0 && autoStartTourSignal !== lastSignalRef.current) {
      lastSignalRef.current = autoStartTourSignal;
      setContinuousTour(true);
      playChapterAtIndex(0, true);
    }
  }, [autoStartTourSignal, playChapterAtIndex]);

  useEffect(() => {
    const player = playerRef.current;
    return () => {
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      player?.dispose();
    };
  }, []);

  const handleStopAudio = () => {
    playerRef.current?.stop();
    setPlaybackStatus('idle');
    setSpeakingCustomAnswer(false);
    setCheckpointPhase('none');
    setClarifyAttempts(0);
    setSegmentProgress({ current: 0, total: 0 });
  };

  const handleTogglePlayPause = () => {
    playerRef.current?.unlockAudioContextSync();
    if (playbackStatus === 'playing' || playbackStatus === 'pausing') {
      playerRef.current?.pause();
      return;
    }
    if (playbackStatus === 'paused') {
      playerRef.current?.resume();
      return;
    }
    playChapterAtIndex(selectedIndex, true);
  };

  const handleExplainCurrentTab = () => {
    const foundIdx = chapters.findIndex((c) => c.navTab === activeTab);
    const targetIdx = foundIdx >= 0 ? foundIdx : 0;
    setContinuousTour(false);
    playChapterAtIndex(targetIdx, false);
  };

  const playCheckpointQuestionForCurrent = useCallback(() => {
    const target = chaptersRef.current[selectedIndex];
    if (!target || !playerRef.current) return;
    playerRef.current.unlockAudioContextSync();
    setCheckpointPhase('asking_question');
    void playerRef.current.playSequence({
      segments: [
        {
          staticAudioKey: target.checkpoint.questionStaticAudioKey,
          text: target.checkpoint.questionAudioText,
          pauseAfterMs: 0,
          styleHint: 'Warm inquisitive gentle question asking if the listener understood clearly.',
        },
      ],
      voiceName: voiceRef.current,
      playbackRate: rateRef.current,
      voiceApiBaseUrl: voiceApiBaseRef.current,
      onStatusChange: handleAudioStatus,
      onEnded: () => {
        setCheckpointPhase('awaiting_reply');
      },
    });
  }, [selectedIndex, handleAudioStatus]);

  const playEscalationToSecGen = useCallback(() => {
    if (!playerRef.current) return;
    playerRef.current.unlockAudioContextSync();
    setCheckpointPhase('escalating_to_admin');
    const escSegments = isAdmin
      ? STATIC_ESCALATION_CLIPS.adminEscalation
      : STATIC_ESCALATION_CLIPS.leaderEscalation;
    void playerRef.current.playSequence({
      segments: escSegments,
      voiceName: voiceRef.current,
      playbackRate: rateRef.current,
      voiceApiBaseUrl: voiceApiBaseRef.current,
      onStatusChange: handleAudioStatus,
      onSegmentChange: (current, total) => setSegmentProgress({ current: current + 1, total }),
      onEnded: () => {
        setCheckpointPhase('escalated_to_sec_gen');
      },
    });
  }, [isAdmin, handleAudioStatus]);

  const handleCheckpointYes = () => {
    const target = chapters[selectedIndex];
    if (!target || !playerRef.current) return;
    playerRef.current.unlockAudioContextSync();
    setCheckpointPhase('transitioning');
    setClarifyAttempts(0);

    const hasNext = selectedIndex + 1 < chapters.length;
    void playerRef.current.playSequence({
      segments: [
        {
          staticAudioKey: target.checkpoint.yesAckStaticAudioKey,
          text: target.checkpoint.yesAckAudioText,
          pauseAfterMs: hasNext ? 1100 : 0,
        },
      ],
      voiceName: voiceRef.current,
      playbackRate: rateRef.current,
      voiceApiBaseUrl: voiceApiBaseRef.current,
      onStatusChange: handleAudioStatus,
      onEnded: () => {
        setCheckpointPhase('none');
        if (hasNext) {
          playChapterAtIndex(selectedIndex + 1, true);
        }
      },
    });
  };

  const handleCheckpointExplainMore = () => {
    const target = chapters[selectedIndex];
    if (!target || !playerRef.current) return;
    playerRef.current.unlockAudioContextSync();

    const nextAttempt = clarifyAttempts + 1;
    setClarifyAttempts(nextAttempt);

    if (nextAttempt >= 3) {
      playEscalationToSecGen();
      return;
    }

    setCheckpointPhase('explaining_more');
    const segmentsToPlay =
      nextAttempt === 2
        ? [STATIC_ESCALATION_CLIPS.clarifyRetryIntro, ...target.checkpoint.clarifySegments]
        : target.checkpoint.clarifySegments;

    void playerRef.current.playSequence({
      segments: segmentsToPlay,
      voiceName: voiceRef.current,
      playbackRate: rateRef.current,
      voiceApiBaseUrl: voiceApiBaseRef.current,
      onStatusChange: handleAudioStatus,
      onSegmentChange: (current, total) => setSegmentProgress({ current: current + 1, total }),
      onEnded: () => {
        setCheckpointPhase('awaiting_reply');
      },
    });
  };

  const playAnswerAudioSegments = useCallback(
    (label: string, segments: SpeechSegment[]) => {
      if (!playerRef.current) return;
      playerRef.current.unlockAudioContextSync();
      setLastAnswerAudio({ questionLabel: label, segments });
      setSpeakingCustomAnswer(true);
      setCheckpointPhase('none');
      setContinuousTour(false);

      void playerRef.current.playSequence({
        segments,
        voiceName: voiceRef.current,
        playbackRate: rateRef.current,
        voiceApiBaseUrl: voiceApiBaseRef.current,
        onStatusChange: (st, detail) => {
          handleAudioStatus(st, detail);
          if (st === 'idle') setSpeakingCustomAnswer(false);
        },
        onSegmentChange: (current, total) => setSegmentProgress({ current: current + 1, total }),
      });
    },
    [handleAudioStatus],
  );

  const handleAskQuestion = async (rawQuestion?: string) => {
    const q = (rawQuestion ?? questionInput).trim();
    if (!q || askingBot) return;

    // Unlock AudioContext immediately on click before awaiting server
    playerRef.current?.unlockAudioContextSync();
    playerRef.current?.stop(true);
    setAskingBot(true);
    setQaError(null);
    if (!rawQuestion) {
      setQuestionInput('');
    }

    const activeSectionLabel =
      chapters.find((c) => c.navTab === activeTab)?.title || 'Dashibodi ya Ofisi';

    const result = await askSwahiliGuideBot({
      question: q,
      leaderName: fullName,
      leaderTitle: title,
      officeName,
      currentSection: activeSectionLabel,
      voiceApiBaseUrl: voiceApiBaseRef.current,
    });

    setAskingBot(false);

    if (result.error || !result.segments || result.segments.length === 0) {
      setQaError(result.error || 'Imeshindwa kupata jibu la sauti.');
      return;
    }

    playAnswerAudioSegments(q, result.segments);
  };

  const handleToggleVoiceRecord = async () => {
    if (askingBot) return;

    if (recordingQuestion) {
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          setRecordingQuestion(false);
        }
        return;
      }
      if (mediaRecorderRef.current) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          setRecordingQuestion(false);
        }
      }
      return;
    }

    const apiBase = resolveVoiceApiBaseUrl(voiceApiBaseRef.current);

    // On GitHub Pages without a separate live backend, use native browser Swahili speech recognition
    if (apiBase === null) {
      const SpeechRecCtor = getBrowserSpeechRecognitionCtor();
      if (!SpeechRecCtor) {
        setQaError(
          'Andika swali lako kwenye kisanduku hapo chini au bofya moja ya maswali ya haraka ili usikilize jibu la sauti.',
        );
        return;
      }
      playerRef.current?.unlockAudioContextSync();
      playerRef.current?.stop(true);
      setQaError(null);

      try {
        const rec = new SpeechRecCtor();
        rec.lang = 'sw-TZ';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        let answered = false;

        rec.onresult = (ev) => {
          const transcript = ev.results?.[0]?.[0]?.transcript?.trim() || '';
          if (transcript.length >= 2) {
            answered = true;
            setRecordingQuestion(false);
            void handleAskQuestion(transcript);
          }
        };
        rec.onerror = () => {
          setRecordingQuestion(false);
          if (!answered) {
            setQaError(
              'Sauti haikusikika vizuri. Andika swali lako hapo chini au bofya maswali ya haraka.',
            );
          }
        };
        rec.onend = () => {
          setRecordingQuestion(false);
          speechRecRef.current = null;
        };

        speechRecRef.current = rec;
        setRecordingQuestion(true);
        rec.start();
      } catch {
        setRecordingQuestion(false);
        setQaError('Ruhusu maiki au andika swali lako hapo chini ili usikilize jibu la sauti.');
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setQaError('Kivinjari hiki hakiauni kurekodi swali la sauti. Andika swali hapo chini.');
      return;
    }

    playerRef.current?.unlockAudioContextSync();
    playerRef.current?.stop(true);
    setQaError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        setRecordingQuestion(false);
        stream.getTracks().forEach((t) => t.stop());

        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        if (blob.size < 600) {
          setQaError('Sauti haikurekodiwa kwa muda wa kutosha. Shikilia sekunde chache ukiongea.');
          return;
        }

        setAskingBot(true);
        const reader = new FileReader();
        reader.onloadend = async () => {
          const resultStr = typeof reader.result === 'string' ? reader.result : '';
          const base64 = resultStr.includes(',') ? resultStr.split(',')[1] : '';
          if (!base64) {
            setAskingBot(false);
            setQaError('Imeshindwa kusoma sauti iliyorekodiwa.');
            return;
          }

          const activeSectionLabel =
            chapters.find((c) => c.navTab === activeTab)?.title || 'Dashibodi ya Ofisi';

          const reply = await askSwahiliGuideBotByVoice({
            audioBase64: base64,
            mimeType,
            leaderName: fullName,
            leaderTitle: title,
            officeName,
            currentSection: activeSectionLabel,
            voiceApiBaseUrl: voiceApiBaseRef.current,
          });

          setAskingBot(false);
          if (reply.error || !reply.segments || reply.segments.length === 0) {
            setQaError(reply.error || 'Imeshindwa kujibu swali lako la sauti.');
            return;
          }
          playAnswerAudioSegments('Swali Lako la Sauti', reply.segments);
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingQuestion(true);
    } catch {
      setRecordingQuestion(false);
      setQaError('Ruhusu kipaza sauti (Microphone) kwenye kivinjari chako ili uulize kwa sauti.');
    }
  };

  const isBusySpeaking =
    playbackStatus === 'playing' ||
    playbackStatus === 'loading' ||
    playbackStatus === 'pausing';

  const statusHeadline =
    playbackStatus === 'loading'
      ? 'Inaandaa sauti halisi ya mshauri...'
      : playbackStatus === 'playing'
        ? speakingCustomAnswer
          ? 'Mshauri anajibu swali lako kwa sauti...'
          : checkpointPhase === 'asking_question'
            ? 'Mshauri anakuuliza swali...'
            : checkpointPhase === 'explaining_more'
              ? 'Anafafanua zaidi kwa utulivu...'
              : checkpointPhase === 'escalating_to_admin'
                ? 'Anashauri uwasiliane na Katibu Mkuu Mtendaji...'
                : 'Mbunifu wa mfumo anaeleza kwa sauti...'
        : playbackStatus === 'pausing'
          ? 'Anatulia kidogo ili upumue...'
          : playbackStatus === 'paused'
            ? 'Sauti imesimamishwa muda'
            : checkpointPhase === 'awaiting_reply'
              ? 'Anasubiri uthibitishe kama umeelewa'
              : checkpointPhase === 'escalated_to_sec_gen'
                ? 'Mtafute Katibu Mkuu Mtendaji kwa maelekezo zaidi'
                : 'Tayari kusikiliza maelekezo kwa sauti';

  const secGenWhatsAppUrl = useMemo(() => {
    const topic = currentChapter?.checkpoint?.topicLabel || currentChapter?.title || 'Mfumo wa UDOSO-CNMS';
    const msg = `Habari Mheshimiwa Katibu Mkuu Mtendaji, mimi ni ${fullName} (${title}). Naomba maelekezo ya ziada kuhusu kipengele cha "${topic}" kwenye mfumo wa UDOSO-CNMS.`;
    return `https://wa.me/255774303194?text=${encodeURIComponent(msg)}`;
  }, [currentChapter, fullName, title]);

  return (
    <>
      {/* Persistent Bottom-Right Compact Launcher */}
      {!open && (
        <div className="fixed bottom-4 right-4 z-40 print:hidden">
          <button
            type="button"
            onClick={() => onOpenChange(true)}
            className="inline-flex items-center gap-2.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#132E56] rounded-xl shadow-[0_10px_25px_-6px_rgba(11,31,58,0.45)] border border-blue-800/60 transition-all whitespace-nowrap shrink-0"
          >
            <Headphones className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {isBusySpeaking
                ? `Inasikika (${currentChapter.orderLabel}/${String(chapters.length).padStart(2, '0')})`
                : 'Msaidizi wa Sauti'}
            </span>
          </button>
        </div>
      )}

      {/* Slide-Over Pure-Audio Voice Mentor Drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end print:hidden">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[1px]"
            onClick={() => onOpenChange(false)}
          />

          <aside
            aria-label="Msaidizi wa Sauti wa UDOSO-CNMS"
            className="relative z-10 w-full max-w-lg bg-[#F3F6FB] h-full border-l border-slate-200 flex flex-col shadow-2xl"
          >
            {/* Header — Royal Academic Navy */}
            <div className="px-5 py-4 bg-[#0B1F3A] text-white border-b border-white/10 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-semibold text-amber-300">
                  Mwongozo wa Sauti · Mbunifu wa Mfumo UDOSO-CNMS
                </p>
                <h2 className="text-base font-display font-bold text-white truncate">
                  Mheshimiwa {fullName}
                </h2>
                <p className="text-xs text-blue-100/80 truncate">
                  {title} · {officeName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="p-2 text-slate-300 hover:text-white hover:bg-white/10 rounded-xl shrink-0"
                aria-label="Funga Msaidizi wa Sauti"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Primary Audio Player & Controls */}
              <section className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3 shadow-[0_1px_3px_rgba(11,31,58,0.04)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setContinuousTour(true);
                      playChapterAtIndex(0, true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 text-amber-300" />
                    Sikiliza Mwongozo Wote
                  </button>

                  <button
                    type="button"
                    onClick={handleExplainCurrentTab}
                    className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Compass className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    Eleza Sehemu Hii
                  </button>
                </div>

                {/* Playback Transport Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={selectedIndex === 0}
                      onClick={() => playChapterAtIndex(Math.max(0, selectedIndex - 1), true)}
                      className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center border border-slate-200 rounded-xl text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      title="Sura iliyopita"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={handleTogglePlayPause}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0"
                    >
                      {playbackStatus === 'loading' ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Inaandaa...
                        </>
                      ) : playbackStatus === 'playing' || playbackStatus === 'pausing' ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          Simamisha Muda
                        </>
                      ) : playbackStatus === 'paused' ? (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          Endelea
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5" />
                          Sikiliza Sura Hii
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={selectedIndex >= chapters.length - 1}
                      onClick={() =>
                        playChapterAtIndex(Math.min(chapters.length - 1, selectedIndex + 1), true)
                      }
                      className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center border border-slate-200 rounded-xl text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      title="Sura ijayo"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>

                    {(playbackStatus !== 'idle' || checkpointPhase !== 'none') && (
                      <button
                        type="button"
                        onClick={handleStopAudio}
                        className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center border border-slate-200 rounded-xl text-slate-600 hover:text-red-700 hover:bg-red-50"
                        title="Zima sauti"
                      >
                        <Square className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Voice & Calm Speed Selector */}
                  <div className="flex items-center gap-1.5">
                    <select
                      value={voicePersona}
                      onChange={(e) => {
                        const nextVoice = e.target.value as VoicePersona;
                        setVoicePersona(nextVoice);
                        voiceRef.current = nextVoice;
                        if (isBusySpeaking || playbackStatus === 'paused' || checkpointPhase !== 'none') {
                          if (speakingCustomAnswer && lastAnswerAudio) {
                            playAnswerAudioSegments(
                              lastAnswerAudio.questionLabel,
                              lastAnswerAudio.segments,
                            );
                          } else if (
                            checkpointPhase === 'escalating_to_admin' ||
                            checkpointPhase === 'escalated_to_sec_gen'
                          ) {
                            playEscalationToSecGen();
                          } else if (
                            checkpointPhase === 'asking_question' ||
                            checkpointPhase === 'awaiting_reply'
                          ) {
                            playCheckpointQuestionForCurrent();
                          } else {
                            playChapterAtIndex(selectedIndex, false);
                          }
                        }
                      }}
                      aria-label="Chagua sauti"
                      className="px-2.5 py-2 min-h-[40px] text-xs border border-slate-200 rounded-xl bg-white text-slate-800"
                    >
                      <option value="Charon">Sauti ya Kiume (Nzito &amp; Tulivu)</option>
                      <option value="Kore">Sauti ya Kike (Nyororo &amp; Wazi)</option>
                    </select>
                    <select
                      value={String(playbackRate)}
                      onChange={(e) => {
                        const rate = Number(e.target.value) || 0.95;
                        setPlaybackRate(rate);
                        rateRef.current = rate;
                        playerRef.current?.setPlaybackRate(rate);
                      }}
                      aria-label="Kasi ya mazungumzo"
                      className="px-2 py-2 min-h-[40px] text-xs font-mono-tabular border border-slate-200 rounded-xl bg-white text-slate-800"
                    >
                      <option value="0.85">Polepole</option>
                      <option value="0.95">Kawaida</option>
                      <option value="1.05">Haraka Kiasi</option>
                    </select>
                  </div>
                </div>

                {/* Preferences */}
                <div className="space-y-1.5 pt-1 text-xs text-slate-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={askCheckpoints}
                      onChange={(e) => setAskCheckpoints(e.target.checked)}
                      className="accent-[#1D4ED8]"
                    />
                    <span>Uliza kama nimeelewa kabla ya kuendelea sura ijayo</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={continuousTour}
                      onChange={(e) => setContinuousTour(e.target.checked)}
                      className="accent-[#1D4ED8]"
                    />
                    <span>Endelea sura inayofuata moja kwa moja</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={syncTabsWithAudio}
                      onChange={(e) => setSyncTabsWithAudio(e.target.checked)}
                      className="accent-[#1D4ED8]"
                    />
                    <span>Fungua sehemu husika kwenye skrini</span>
                  </label>
                </div>
              </section>

              {/* Audio-Only Studio Stage (NO spoken script text visible!) */}
              <section className="border border-blue-900/50 rounded-2xl p-4 space-y-3 bg-gradient-to-br from-[#0B1F3A] to-[#122D54] text-white shadow-sm">
                <div className="flex items-center justify-between gap-2 text-xs text-blue-200/85 font-mono-tabular">
                  <span>
                    Sura {currentChapter.orderLabel} / {String(chapters.length).padStart(2, '0')}
                    {segmentProgress.total > 0
                      ? ` · Kipande ${segmentProgress.current}/${segmentProgress.total}`
                      : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(currentChapter.navTab)}
                    className="font-sans font-semibold text-amber-300 hover:underline whitespace-nowrap shrink-0"
                  >
                    Fungua Ukurasa Huu
                  </button>
                </div>

                <h3 className="text-sm font-display font-bold text-white">
                  {currentChapter.orderLabel}. {currentChapter.title}
                </h3>

                {/* Live Audio Wave Indicator */}
                <div className="flex items-center gap-3 bg-white/[0.07] border border-white/10 rounded-xl px-3.5 py-2.5">
                  <div className="flex items-end gap-1 h-4 shrink-0" aria-hidden="true">
                    <span
                      className={`w-1 rounded-full transition-all ${
                        playbackStatus === 'playing'
                          ? 'h-4 bg-emerald-400 animate-pulse'
                          : playbackStatus === 'pausing'
                            ? 'h-2 bg-amber-300'
                            : 'h-1.5 bg-slate-400'
                      }`}
                    />
                    <span
                      className={`w-1 rounded-full transition-all ${
                        playbackStatus === 'playing'
                          ? 'h-3 bg-emerald-300 animate-pulse'
                          : playbackStatus === 'pausing'
                            ? 'h-2 bg-amber-300'
                            : 'h-2.5 bg-slate-400'
                      }`}
                    />
                    <span
                      className={`w-1 rounded-full transition-all ${
                        playbackStatus === 'playing'
                          ? 'h-4 bg-emerald-400 animate-pulse'
                          : playbackStatus === 'pausing'
                            ? 'h-2 bg-amber-300'
                            : 'h-1 bg-slate-400'
                      }`}
                    />
                  </div>
                  <p className="text-xs text-slate-100 font-medium">{statusHeadline}</p>
                </div>

                {statusError && (
                  <div className="bg-rose-950/70 border border-rose-500/40 rounded-xl px-3 py-2 text-xs text-rose-200 flex items-center justify-between gap-2">
                    <span>{statusError}</span>
                    <button
                      type="button"
                      onClick={() => playChapterAtIndex(selectedIndex, false)}
                      className="px-2.5 py-1 text-[11px] font-bold bg-amber-400 text-slate-950 rounded-lg shrink-0"
                    >
                      Jaribu Tena
                    </button>
                  </div>
                )}

                {/* Interactive Comprehension Checkpoint Card */}
                {checkpointPhase === 'awaiting_reply' && (
                  <div className="bg-blue-900/60 border border-blue-400/40 rounded-xl p-3.5 space-y-3">
                    <div className="flex items-start gap-2">
                      <HelpCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-bold text-white">
                          Je, kipengele hiki kimeeleweka?
                          {clarifyAttempts > 0 ? ` (Jaribio ${clarifyAttempts}/3)` : ''}
                        </p>
                        <p className="text-[11px] text-blue-100">
                          {currentChapter.checkpoint.topicLabel}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleCheckpointYes}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-xl"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Ndiyo, Nimeelewa
                      </button>

                      <button
                        type="button"
                        onClick={handleCheckpointExplainMore}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-bold text-white bg-white/15 hover:bg-white/25 border border-white/25 rounded-xl"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
                        Bado, Fafanua Zaidi
                      </button>
                    </div>
                  </div>
                )}

                {/* 3-Attempt Escalation Card to Katibu Mkuu Mtendaji */}
                {checkpointPhase === 'escalated_to_sec_gen' && (
                  <div className="bg-amber-400/15 border border-amber-300/45 rounded-xl p-4 space-y-3">
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-amber-300">
                        Msaada wa Ziada · Katibu Mkuu Mtendaji
                      </p>
                      <p className="text-xs text-white leading-relaxed">
                        {isAdmin
                          ? 'Umekamilisha majaribio 3 ya ufafanuzi kwenye sura hii. Unaweza kufungua ukurasa husika au kuendelea na sura nyingine.'
                          : 'Baada ya majaribio 3 ya ufafanuzi, tafadhali wasiliana moja kwa moja na Mheshimiwa Katibu Mkuu Mtendaji (0774 303 194) akuelekeze hatua kwa hatua.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {!isAdmin && (
                        <a
                          href={secGenWhatsAppUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Mtafute Katibu Mkuu (WhatsApp)
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => playChapterAtIndex(selectedIndex, false)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/25 rounded-xl"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Sikiliza Tena Sura Hii
                      </button>

                      {selectedIndex + 1 < chapters.length && (
                        <button
                          type="button"
                          onClick={() => playChapterAtIndex(selectedIndex + 1, true)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-xl"
                        >
                          Endelea Sura Ijayo
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* Interactive Audio-Only Question & Answer */}
              <section className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3 shadow-[0_1px_3px_rgba(11,31,58,0.04)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    Uliza Swali (Utajibiwa Kwa Sauti Pekee)
                  </span>
                  <button
                    type="button"
                    disabled={askingBot}
                    onClick={() => void handleToggleVoiceRecord()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl min-h-[36px] ${
                      recordingQuestion
                        ? 'bg-rose-600 text-white'
                        : 'bg-blue-50 text-[#1D4ED8] border border-blue-200 hover:bg-blue-100'
                    } disabled:opacity-50`}
                  >
                    {recordingQuestion ? (
                      <>
                        <MicOff className="w-3.5 h-3.5" />
                        Maliza &amp; Tuma Sauti
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5" />
                        Ongea Swali
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={askingBot || recordingQuestion}
                      onClick={() => void handleAskQuestion(q)}
                      className="text-left px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-[#1D4ED8] hover:border-blue-200 rounded-xl border border-slate-200 transition-colors disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAskQuestion();
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={questionInput}
                    onChange={(e) => setQuestionInput(e.target.value)}
                    placeholder="Andika swali lako hapa kwa Kiswahili..."
                    className="flex-1 px-3 py-2 min-h-[40px] text-xs border border-slate-300 rounded-xl"
                  />
                  <button
                    type="submit"
                    disabled={askingBot || recordingQuestion || questionInput.trim().length < 2}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-xl disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {askingBot ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Uliza
                  </button>
                </form>

                {qaError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {qaError}
                  </p>
                )}

                {/* Audio-ONLY Q&A Answer Control (NO answer text rendered!) */}
                {lastAnswerAudio && (
                  <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex items-center gap-2">
                      <Volume2
                        className={`w-4 h-4 shrink-0 ${
                          speakingCustomAnswer && isBusySpeaking
                            ? 'text-emerald-700'
                            : 'text-[#1D4ED8]'
                        }`}
                      />
                      <span className="font-semibold text-slate-800 truncate">
                        Jibu la Sauti: {lastAnswerAudio.questionLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        playAnswerAudioSegments(
                          lastAnswerAudio.questionLabel,
                          lastAnswerAudio.segments,
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Rudia Jibu
                    </button>
                  </div>
                )}
              </section>

              {/* Full Chapter Menu (Titles Only — NO Scripts Visible!) */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-slate-700">
                  Orodha ya Sura za Mwongozo ({chapters.length})
                </h3>
                <div className="divide-y divide-slate-200/80 border border-slate-200/90 rounded-2xl overflow-hidden bg-white shadow-[0_1px_3px_rgba(11,31,58,0.04)]">
                  {chapters.map((ch, idx) => {
                    const isSelected = idx === selectedIndex && !speakingCustomAnswer;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => playChapterAtIndex(idx, true)}
                        className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                          isSelected
                            ? 'bg-blue-50 text-[#1D4ED8]'
                            : 'hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <p className="text-xs font-semibold truncate">
                          {ch.orderLabel}. {ch.title}
                        </p>
                        <Volume2
                          className={`w-4 h-4 shrink-0 ${
                            isSelected && isBusySpeaking ? 'text-[#1D4ED8]' : 'text-slate-400'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
