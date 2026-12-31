import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bot,
  FileText,
  Hand,
  Loader2,
  Maximize2,
  Megaphone,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  getTanzaniaTimeContext,
  type AiLanguageMode,
  type UdosoAiAction,
} from '../data/udosoAiKnowledge';
import type { AiPosterPrefillPayload } from './CongratsPosterStudio';
import {
  askUdosoAiQa,
  draftAnnouncementWithUdosoAi,
  draftReportWithUdosoAi,
  getSavedAiLanguage,
  inferDefaultVoiceGender,
  resolveLeaderVoiceGender,
  saveAiLanguagePreference,
  saveVoiceGenderPreference,
  speakWithStudioAiVoice,
  stopStudioAiVoice,
  transcribeShortAudio,
  voicePersonaForGender,
  type AiAnnouncementDraftResult,
  type AiQaResult,
  type AiQaTurn,
  type AiReportDraftResult,
  type VoiceGender,
} from '../lib/aiAssistantClient';
import {
  diagnoseMicError,
  getMicPermissionState,
  SimpleAudioRecorder,
  UdosoLiveVoiceSession,
  type LiveCallStatus,
} from '../lib/aiLiveVoiceClient';
import {
  buildCompactAiRulesSummary,
  DEFAULT_AI_TRAINING,
  loadAiTrainingConfig,
  type AiTrainingFields,
} from '../lib/aiTrainingStore';
import { getBrowserSpeechRecognitionCtor } from '../lib/voiceGuideClient';
import type { NavTab } from './OverviewDashboard';

export interface AiReportPrefillPayload {
  id: number;
  tukio: string;
  utekelezaji: string;
  hatua: string;
  rawDescription: string;
}

export interface UdosoAiAssistantProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  onApplyReportDraft: (draft: AiReportPrefillPayload) => void;
  onApplyAnnouncementDraft: (draft: {
    title: string;
    paragraphs: string[];
    docType: 'tangazo' | 'barua';
  }) => void;
  onApplyQuickAnnouncementDraft: (draft: {
    title: string;
    paragraphs: string[];
    instructionsAndDeadlines?: string;
  }) => void;
  onApplyPosterDraft: (draft: AiPosterPrefillPayload) => void;
  onOpenProfile: () => void;
}

type AssistantMode = 'live' | 'qa' | 'report' | 'announcement';

interface QaMessage {
  role: 'user' | 'ai';
  text: string;
  steps?: string[];
  suggestedTab?: NavTab;
  suggestedTabLabel?: string;
  actionBadge?: string;
  clarificationQuestion?: string;
  usedLocalFallback?: boolean;
}

interface LiveTranscriptItem {
  id: number;
  role: 'user' | 'ai';
  text: string;
}

export const UdosoAiAssistant: React.FC<UdosoAiAssistantProps> = ({
  isOpen,
  onClose,
  activeTab,
  onNavigate,
  onApplyReportDraft,
  onApplyAnnouncementDraft,
  onApplyQuickAnnouncementDraft,
  onApplyPosterDraft,
  onOpenProfile,
}) => {
  const { userAccount, offices, effectiveOfficeId, branding } = useAuth();
  const currentOffice = offices.find((o) => o.id === effectiveOfficeId) || offices[0];
  const leaderFirstName =
    (userAccount?.fullName || '').trim().split(/\s+/).filter(Boolean)[0] || 'Kiongozi';

  const [mode, setMode] = useState<AssistantMode>('live');
  const [isMinimized, setIsMinimized] = useState(false);
  const [lastActionBanner, setLastActionBanner] = useState<string | null>(null);
  const [tzNow, setTzNow] = useState(() => getTanzaniaTimeContext());
  const [training, setTraining] = useState<AiTrainingFields>(DEFAULT_AI_TRAINING);
  const [inputText, setInputText] = useState('');
  const [docType, setDocType] = useState<'tangazo' | 'barua'>('tangazo');
  const [loading, setLoading] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [voiceGender, setVoiceGender] = useState<VoiceGender>(() =>
    inferDefaultVoiceGender(userAccount?.leaderId, userAccount?.fullName),
  );
  const [language, setLanguage] = useState<AiLanguageMode>(() =>
    getSavedAiLanguage(userAccount?.leaderId),
  );
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle');
  const [speakingMessageIdx, setSpeakingMessageIdx] = useState<number | null>(null);

  // Live voice call state
  const [liveStatus, setLiveStatus] = useState<LiveCallStatus>('idle');
  const [liveMuted, setLiveMuted] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveMicLevel, setLiveMicLevel] = useState(0);
  const [liveVoiceActive, setLiveVoiceActive] = useState(false);
  const [micPermissionState, setMicPermissionState] = useState<'granted' | 'denied' | 'prompt' | 'unknown'>('unknown');
  const [liveTranscripts, setLiveTranscripts] = useState<LiveTranscriptItem[]>([]);
  const [liveUsingFallback, setLiveUsingFallback] = useState(false);

  // Dictation mic state (Uliza / Ripoti / Tangazo)
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [dictMicLevel, setDictMicLevel] = useState(0);
  const [micNote, setMicNote] = useState<string | null>(null);

  const [qaHistory, setQaHistory] = useState<QaMessage[]>(() => {
    const tz = getTanzaniaTimeContext();
    return [
      {
        role: 'ai',
        text:
          language === 'en'
            ? `${tz.greetingEn} ${leaderFirstName}! It is ${tz.time24} in Tanzania. How may I assist you today, or what would you like me to guide you through?`
            : `${tz.greetingSw} ${leaderFirstName}! Sasa ni ${tz.spokenTimeSw} kwa muda wa Tanzania. Karibu — ungependa nikusaidie nini leo au nikuelekeze kuhusu kitu gani?`,
      },
    ];
  });
  const [reportDraft, setReportDraft] = useState<AiReportDraftResult | null>(null);
  const [announcementDraft, setAnnouncementDraft] = useState<AiAnnouncementDraftResult | null>(
    null,
  );

  const liveSessionRef = useRef<UdosoLiveVoiceSession | null>(null);
  const liveFallbackRecRef = useRef<{ stop: () => void } | null>(null);
  const liveFallbackActiveRef = useRef(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const recorderRef = useRef<SimpleAudioRecorder | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const liveUserBufRef = useRef('');
  const liveAiBufRef = useRef('');

  const stopDictation = useCallback((cancel = false) => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    if (recorderRef.current) {
      if (cancel) recorderRef.current.cancel();
      else recorderRef.current.stop();
    }
    setDictMicLevel(0);
    setIsRecording(false);
  }, []);

  const stopLiveCall = useCallback(() => {
    liveFallbackActiveRef.current = false;
    try {
      liveFallbackRecRef.current?.stop();
    } catch {
      // ignore
    }
    liveFallbackRecRef.current = null;
    liveSessionRef.current?.stop();
    liveSessionRef.current = null;
    stopStudioAiVoice();
    setLiveStatus('idle');
    setLiveMuted(false);
    setLiveMicLevel(0);
    setLiveUsingFallback(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopLiveCall();
      stopStudioAiVoice();
      setVoiceStatus('idle');
      setSpeakingMessageIdx(null);
      setIsMinimized(false);
      setLastActionBanner(null);
      stopDictation(true);
      return;
    }
    setTzNow(getTanzaniaTimeContext());
    const tick = window.setInterval(() => setTzNow(getTanzaniaTimeContext()), 30000);
    let cancelled = false;
    loadAiTrainingConfig()
      .then((cfg) => {
        if (!cancelled) setTraining(cfg);
      })
      .catch(() => {});
    resolveLeaderVoiceGender({
      leaderId: userAccount?.leaderId,
      fullName: userAccount?.fullName,
    })
      .then((resolved) => {
        if (!cancelled) setVoiceGender(resolved);
      })
      .catch(() => {});
    setLanguage(getSavedAiLanguage(userAccount?.leaderId));
    getMicPermissionState()
      .then((st) => {
        if (!cancelled) setMicPermissionState(st);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      window.clearInterval(tick);
    };
  }, [isOpen, userAccount?.leaderId, userAccount?.fullName, stopDictation, stopLiveCall]);

  // Keep live voice session aware of the exact active page whenever the user or AI navigates
  useEffect(() => {
    if (liveSessionRef.current && (liveStatus === 'listening' || liveStatus === 'speaking')) {
      liveSessionRef.current.sendContextUpdate({ activeTab });
    }
  }, [activeTab, liveStatus]);

  const executeAiAction = useCallback(
    (action: UdosoAiAction): string | undefined => {
      if (action.type === 'create_poster') {
        const posterMode = action.posterMode === 'holiday' ? 'holiday' : 'congrats';
        onApplyPosterDraft({
          id: Date.now(),
          posterMode,
          occasionType: action.occasionType,
          recipientName: action.recipientName,
          recipientRole: action.recipientRole,
          headline: action.headline,
          message: action.message,
          holidayThemeId: action.holidayThemeId,
        });
        onNavigate('congrats');
        const label =
          posterMode === 'holiday'
            ? 'Poster ya Sikukuu imewekwa kwenye Studio!'
            : 'Bango limeandaliwa na kufunguliwa kwenye Studio!';
        setLastActionBanner(label);
        setIsMinimized(true);
        return label;
      }

      if (action.type === 'create_quick_announcement' && action.title && action.paragraphs?.length) {
        onApplyQuickAnnouncementDraft({
          title: action.title,
          paragraphs: action.paragraphs,
          instructionsAndDeadlines: action.instructionsAndDeadlines,
        });
        onNavigate('quick_announcements');
        const label = 'Tangazo la Haraka (WhatsApp) limewekwa tayari!';
        setLastActionBanner(label);
        setIsMinimized(true);
        return label;
      }

      if (action.type === 'create_announcement' && action.title && action.paragraphs?.length) {
        const dType = action.docType === 'barua' ? 'barua' : 'tangazo';
        onApplyAnnouncementDraft({
          title: action.title,
          paragraphs: action.paragraphs,
          docType: dType,
        });
        onNavigate('announcement_studio');
        const label =
          dType === 'barua'
            ? 'Barua rasmi imewekwa kwenye Studio!'
            : 'Tangazo rasmi limewekwa kwenye Studio!';
        setLastActionBanner(label);
        setIsMinimized(true);
        return label;
      }

      if (action.type === 'create_report' && action.tukio && action.utekelezaji) {
        onApplyReportDraft({
          id: Date.now(),
          tukio: action.tukio,
          utekelezaji: action.utekelezaji,
          hatua: action.hatua || 'Kwa Taarifa.',
          rawDescription: action.rawDescription || '',
        });
        onNavigate('reports');
        const label = 'Rasimu ya ripoti imejazwa kwenye fomu!';
        setLastActionBanner(label);
        setIsMinimized(true);
        return label;
      }

      if (action.type === 'open_profile') {
        onOpenProfile();
        const label = 'Profaili yako imefunguliwa!';
        setLastActionBanner(label);
        setIsMinimized(true);
        return label;
      }

      if (action.type === 'navigate' && action.tab) {
        onNavigate(action.tab as NavTab);
        const tabNames: Partial<Record<NavTab, string>> = {
          overview: 'Dashibodi Kuu',
          reports: 'Ripoti za Kila Siku',
          quick_announcements: 'Matangazo ya Haraka',
          announcement_studio: 'Studio ya Tangazo',
          congrats: 'Poster & Pongezi',
          meetings: 'Vikao & Agenda',
          directives: 'Matangazo & CRs',
          performance: 'Tathmini ya Utendaji',
          door_plaque: 'Bango la Chumba (QR)',
          feedback: 'Maoni ya Wanafunzi',
          student_lists: 'Orodha ya Wanafunzi',
          watumishi_kit: 'Mwongozo wa Kikao',
          research: 'Utafiti & KoboToolbox',
          ai_training: 'Mafunzo ya AI',
          admin: 'Admin & Nembo Kuu',
        };
        const label = `Imefungua: ${action.label || tabNames[action.tab as NavTab] || action.tab}`;
        setLastActionBanner(label);
        setIsMinimized(true);
        return label;
      }

      return undefined;
    },
    [
      onApplyAnnouncementDraft,
      onApplyPosterDraft,
      onApplyQuickAnnouncementDraft,
      onApplyReportDraft,
      onNavigate,
      onOpenProfile,
    ],
  );

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [qaHistory, liveTranscripts, mode, loading, liveStatus]);

  useEffect(() => {
    return () => {
      stopLiveCall();
      stopDictation();
      stopStudioAiVoice();
    };
  }, [stopDictation, stopLiveCall]);

  const appendLiveTranscript = useCallback((role: 'user' | 'ai', chunk: string) => {
    const clean = chunk.replace(/\s+/g, ' ');
    if (!clean.trim()) return;
    if (role === 'user') {
      liveUserBufRef.current += clean;
      const snapshot = liveUserBufRef.current.trim();
      setLiveTranscripts((prev) => {
        if (prev.length > 0 && prev[prev.length - 1].role === 'user') {
          const copy = [...prev];
          copy[copy.length - 1] = { ...copy[copy.length - 1], text: snapshot };
          return copy.slice(-24);
        }
        return [...prev, { id: Date.now(), role: 'user' as const, text: snapshot }].slice(-24);
      });
    } else {
      liveAiBufRef.current += clean;
      const snapshot = liveAiBufRef.current.trim();
      setLiveTranscripts((prev) => {
        if (prev.length > 0 && prev[prev.length - 1].role === 'ai') {
          const copy = [...prev];
          copy[copy.length - 1] = { ...copy[copy.length - 1], text: snapshot };
          return copy.slice(-24);
        }
        return [...prev, { id: Date.now() + 1, role: 'ai' as const, text: snapshot }].slice(-24);
      });
    }
  }, []);

  const startHandsFreeFallbackLoop = useCallback(
    async (opts?: { langOverride?: AiLanguageMode; genderOverride?: VoiceGender }) => {
      const lang = opts?.langOverride ?? language;
      const gender = opts?.genderOverride ?? voiceGender;
      const SpeechRecCtor = getBrowserSpeechRecognitionCtor();
      if (!SpeechRecCtor) {
        setLiveStatus('error');
        setLiveError(
          lang === 'en'
            ? 'Live voice requires microphone & server connection. Please try the "Uliza" tab or allow microphone access.'
            : 'Mazungumzo ya live yanahitaji ruhusa ya maiki na seva. Jaribu kichupo cha "Uliza" au ruhusu maiki.',
        );
        return;
      }

      liveFallbackActiveRef.current = true;
      setLiveUsingFallback(true);
      setLiveError(null);
      setLiveStatus('listening');

      const listenOnce = () => {
        if (!liveFallbackActiveRef.current) return;
        try {
          const rec = new SpeechRecCtor();
          rec.lang = lang === 'en' ? 'en-US' : 'sw-TZ';
          rec.interimResults = false;
          rec.maxAlternatives = 1;
          liveFallbackRecRef.current = rec;
          setLiveStatus('listening');

          rec.onresult = async (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
            const heard = ev.results?.[0]?.[0]?.transcript?.trim() || '';
            if (!heard || !liveFallbackActiveRef.current) return;
            liveUserBufRef.current = '';
            appendLiveTranscript('user', heard);
            setLiveStatus('connecting');
            const res = await askUdosoAiQa({
              question: heard,
              voiceGender: gender,
              language: lang,
              leaderName: userAccount?.fullName || 'Kiongozi',
              leaderTitle: userAccount?.title || 'Leader',
              officeName: currentOffice?.name || 'UDOSO-CNMS',
              activeTab,
              training,
              apiBaseUrl: branding.voiceApiBaseUrl,
            });
            if (!liveFallbackActiveRef.current) return;
            liveAiBufRef.current = '';
            appendLiveTranscript('ai', res.answer);
            setLiveStatus('speaking');
            await speakWithStudioAiVoice({
              text: res.answer,
              gender,
              apiBaseUrl: branding.voiceApiBaseUrl,
              onStatusChange: (st) => {
                if ((st === 'idle' || st === 'error') && liveFallbackActiveRef.current) {
                  window.setTimeout(listenOnce, 250);
                }
              },
            });
          };

          rec.onerror = () => {
            if (liveFallbackActiveRef.current) {
              window.setTimeout(listenOnce, 600);
            }
          };

          rec.onend = () => {
            if (liveFallbackActiveRef.current && liveStatus === 'listening') {
              // stay ready cleanly
            }
          };

          rec.start();
        } catch {
          setLiveStatus('error');
          setLiveError(
            lang === 'en'
              ? 'Microphone access failed. Check browser permissions.'
              : 'Imeshindwa kufungua maiki. Hakikisha umeruhusu maiki kwenye kivinjari.',
          );
          liveFallbackActiveRef.current = false;
        }
      };

      const welcome =
        lang === 'en'
          ? `Hey ${leaderFirstName}, I am listening! Ask me anything.`
          : `Habari ${leaderFirstName}, nakusikiliza! Niulize chochote.`;
      liveAiBufRef.current = '';
      appendLiveTranscript('ai', welcome);
      setLiveStatus('speaking');
      await speakWithStudioAiVoice({
        text: welcome,
        gender,
        apiBaseUrl: branding.voiceApiBaseUrl,
        onStatusChange: (st) => {
          if ((st === 'idle' || st === 'error') && liveFallbackActiveRef.current) {
            setLiveStatus('listening');
            window.setTimeout(listenOnce, 180);
          }
        },
      });
    },
    [
      activeTab,
      appendLiveTranscript,
      branding.voiceApiBaseUrl,
      currentOffice?.name,
      language,
      leaderFirstName,
      liveStatus,
      training,
      userAccount?.fullName,
      userAccount?.title,
      voiceGender,
    ],
  );

  const startLiveCall = async (opts?: {
    genderOverride?: VoiceGender;
    langOverride?: AiLanguageMode;
    preserveTranscript?: boolean;
  }) => {
    stopDictation(true);
    stopStudioAiVoice();
    const recentSummary = opts?.preserveTranscript
      ? liveTranscripts
          .slice(-4)
          .map((t) => `${t.role === 'user' ? leaderFirstName : 'AI'}: ${t.text}`)
          .join('\n')
      : '';
    stopLiveCall();
    setLiveError(null);
    if (!opts?.preserveTranscript) {
      setLiveTranscripts([]);
    }
    setLiveVoiceActive(false);
    liveUserBufRef.current = '';
    liveAiBufRef.current = '';

    const chosenGender = opts?.genderOverride ?? voiceGender;
    const chosenLang = opts?.langOverride ?? language;
    const session = new UdosoLiveVoiceSession();
    liveSessionRef.current = session;

    const startResult = await session.start({
      apiBaseUrl: branding.voiceApiBaseUrl,
      voiceName: voicePersonaForGender(chosenGender),
      language: chosenLang,
      leaderName: userAccount?.fullName || 'Kiongozi',
      leaderTitle: userAccount?.title || 'Leader',
      officeName: currentOffice?.name || 'UDOSO-CNMS',
      activeTab,
      adminRules: buildCompactAiRulesSummary(training, 'qa'),
      recentContext: recentSummary || undefined,
      onStatusChange: (status, detail) => {
        setLiveStatus(status);
        if (status === 'listening' || status === 'speaking') {
          setMicPermissionState('granted');
        }
        if (status === 'error' && detail) {
          setLiveError(detail);
        }
      },
      onMicLevel: (lvl) => setLiveMicLevel(lvl),
      onVoiceGateChange: (active) => setLiveVoiceActive(active),
      onInputTranscript: (txt) => {
        liveAiBufRef.current = '';
        appendLiveTranscript('user', txt);
      },
      onOutputTranscript: (txt) => {
        liveUserBufRef.current = '';
        appendLiveTranscript('ai', txt);
      },
      onTurnComplete: () => {
        liveUserBufRef.current = '';
        liveAiBufRef.current = '';
      },
      onAction: (action) => {
        executeAiAction(action);
      },
    });

    if (startResult !== 'ok') {
      liveSessionRef.current = null;
      // Only try browser fallback when the server was unreachable — NEVER hide real mic permission errors!
      if (startResult === 'server_error') {
        await startHandsFreeFallbackLoop({
          genderOverride: chosenGender,
          langOverride: chosenLang,
        });
      }
    }
  };

  // Reliable cross-browser microphone using SimpleAudioRecorder + Gemini 3.5 Transcribe
  const startMediaRecorderTranscription = async (): Promise<boolean> => {
    if (!recorderRef.current) {
      recorderRef.current = new SimpleAudioRecorder();
    }
    const currentModeAtStart = mode;
    const currentLangAtStart = language;

    const res = await recorderRef.current.start({
      maxDurationMs: 25000,
      onLevel: (lvl) => setDictMicLevel(lvl),
      onStop: async (blob) => {
        setIsRecording(false);
        setDictMicLevel(0);
        if (blob.size < 400) {
          setMicNote(
            currentLangAtStart === 'en'
              ? 'No clear audio captured. Speak closer to the mic and try again.'
              : 'Hakuna sauti iliyosikika vizuri. Sema karibu na maiki kisha jaribu tena.',
          );
          return;
        }
        setIsTranscribing(true);
        setMicNote(
          currentLangAtStart === 'en' ? 'Understanding your voice...' : 'Inatafsiri sauti yako...',
        );
        const text = await transcribeShortAudio({
          audioBlob: blob,
          language: currentLangAtStart,
          apiBaseUrl: branding.voiceApiBaseUrl,
        });
        setIsTranscribing(false);
        if (text) {
          setMicNote(null);
          if (currentModeAtStart === 'qa') {
            void handleSubmit(text);
          } else {
            setInputText((prev) => (prev ? `${prev} ${text}` : text));
          }
        } else {
          setMicNote(
            currentLangAtStart === 'en'
              ? 'Could not transcribe right now. Check your internet connection or try again.'
              : 'Imeshindwa kutafsiri sauti kwa sasa. Hakikisha mtandao upo kisha jaribu tena.',
          );
        }
      },
    });

    if (res.ok) {
      setIsRecording(true);
      setMicNote(
        language === 'en'
          ? 'Listening... tap mic again when finished speaking.'
          : 'Nakusikiliza sasa... bonyeza maiki tena ukimaliza kuongea.',
      );
      return true;
    }

    if (res.kind !== 'unsupported') {
      const diagnosed = diagnoseMicError(res.error, language);
      setMicNote(diagnosed.message);
      setIsRecording(false);
      return true; // Do not overwrite this exact diagnostic with SpeechRecognition fallback
    }

    return false;
  };

  const toggleVoiceInput = async () => {
    setMicNote(null);
    if (isRecording) {
      stopDictation();
      return;
    }
    if (isTranscribing) return;

    // Prefer MediaRecorder + Gemini 3.5 Transcribe so BOTH Kiswahili & English work accurately on every phone & GitHub Pages!
    const startedRecorder = await startMediaRecorderTranscription();
    if (startedRecorder) return;

    // Browser SpeechRecognition fallback if MediaRecorder unavailable
    const SpeechRecCtor = getBrowserSpeechRecognitionCtor();
    if (SpeechRecCtor) {
      try {
        const rec = new SpeechRecCtor();
        rec.lang = language === 'en' ? 'en-US' : 'sw-TZ';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
          const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
          if (transcript) {
            setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
          }
          setIsRecording(false);
          setMicNote(null);
        };
        rec.onerror = () => {
          setMicNote(
            language === 'en'
              ? 'Voice not clear. Please type or try again.'
              : 'Sauti haikusikika vizuri. Andika au jaribu tena.',
          );
          setIsRecording(false);
        };
        rec.onend = () => {
          setIsRecording(false);
        };
        recognitionRef.current = rec;
        setIsRecording(true);
        rec.start();
      } catch {
        setMicNote(
          language === 'en'
            ? 'Microphone not supported in this browser.'
            : 'Kivinjari hiki hakiauni maiki.',
        );
        setIsRecording(false);
      }
    }
  };

  const speakNow = (
    text: string,
    options?: { force?: boolean; messageIdx?: number | null; genderOverride?: VoiceGender },
  ) => {
    if ((!options?.force && !autoSpeak) || !text.trim()) return;
    setSpeakingMessageIdx(options?.messageIdx ?? null);
    void speakWithStudioAiVoice({
      text,
      gender: options?.genderOverride ?? voiceGender,
      apiBaseUrl: branding.voiceApiBaseUrl,
      onStatusChange: (status) => {
        setVoiceStatus(status);
        if (status === 'idle' || status === 'error') {
          setSpeakingMessageIdx(null);
        }
      },
    });
  };

  const handleStopVoice = () => {
    stopStudioAiVoice();
    setVoiceStatus('idle');
    setSpeakingMessageIdx(null);
  };

  const handleSelectVoiceGender = (nextGender: VoiceGender) => {
    setVoiceGender(nextGender);
    saveVoiceGenderPreference(userAccount?.leaderId, nextGender);
    if (mode === 'live' && (liveStatus === 'listening' || liveStatus === 'speaking')) {
      void startLiveCall({ genderOverride: nextGender, preserveTranscript: true });
      return;
    }
    const intro =
      language === 'en'
        ? nextGender === 'female'
          ? `Hey ${leaderFirstName}, female voice is on. Ready whenever you are!`
          : `Hey ${leaderFirstName}, male voice is on. Ready whenever you are!`
        : nextGender === 'female'
          ? `Habari ${leaderFirstName}, sauti ya kike imewashwa. Niko tayari tuongee!`
          : `Habari ${leaderFirstName}, sauti ya kiume imewashwa. Niko tayari tuongee!`;
    if (autoSpeak) {
      speakNow(intro, { force: true, genderOverride: nextGender, messageIdx: null });
    }
  };

  const handleSelectLanguage = (nextLang: AiLanguageMode) => {
    setLanguage(nextLang);
    saveAiLanguagePreference(userAccount?.leaderId, nextLang);
    if (mode === 'live' && (liveStatus === 'listening' || liveStatus === 'speaking')) {
      void startLiveCall({ langOverride: nextLang, preserveTranscript: true });
    }
  };

  const handleSubmit = async (overrideText?: string) => {
    const prompt = (overrideText ?? inputText).trim();
    if (!prompt || loading) return;

    // If user types while in Live Talk call, send directly into the live conversation!
    if (mode === 'live') {
      if (liveSessionRef.current && (liveStatus === 'listening' || liveStatus === 'speaking')) {
        liveUserBufRef.current = '';
        appendLiveTranscript('user', prompt);
        liveSessionRef.current.sendText(prompt);
        setInputText('');
        return;
      }
      setMode('qa');
    }

    setLoading(true);
    setMicNote(null);
    handleStopVoice();

    const leaderName = userAccount?.fullName || 'Kiongozi';
    const leaderTitle = userAccount?.title || 'Kiongozi wa UDOSO-CNMS';
    const officeName = currentOffice?.name || 'UDOSO-CNMS';

    try {
      if (mode === 'qa' || mode === 'live') {
        const recentHistory: AiQaTurn[] = qaHistory.slice(-6).map((m) => ({
          role: m.role === 'user' ? 'user' : 'assistant',
          text: m.text,
        }));
        setQaHistory((prev) => [...prev, { role: 'user', text: prompt }]);
        setInputText('');
        const res: AiQaResult = await askUdosoAiQa({
          question: prompt,
          history: recentHistory,
          voiceGender,
          language,
          leaderName,
          leaderTitle,
          officeName,
          activeTab,
          training,
          apiBaseUrl: branding.voiceApiBaseUrl,
        });
        const nextMsgIdx = qaHistory.length + 1;
        const needsClarification = Boolean(res.needsClarification && res.clarificationQuestion);
        let actionBadge: string | undefined;
        if (!needsClarification) {
          if (res.action) {
            actionBadge = executeAiAction(res.action);
          } else if (res.suggestedTab && res.suggestedTab !== activeTab) {
            actionBadge = executeAiAction({
              type: 'navigate',
              tab: res.suggestedTab,
              label: res.suggestedTabLabel,
            });
          }
        }
        setQaHistory((prev) => [
          ...prev,
          {
            role: 'ai',
            text: res.answer,
            steps: res.steps,
            suggestedTab: needsClarification ? undefined : res.suggestedTab,
            suggestedTabLabel: needsClarification ? undefined : res.suggestedTabLabel,
            actionBadge,
            clarificationQuestion: res.clarificationQuestion,
            usedLocalFallback: res.usedLocalFallback,
          },
        ]);
        const spokenParts = needsClarification && res.clarificationQuestion
          ? [res.answer, res.clarificationQuestion]
          : [res.answer, ...(res.steps || []).slice(0, 2)];
        speakNow(spokenParts.filter(Boolean).join(' '), {
          messageIdx: nextMsgIdx,
        });
      } else if (mode === 'report') {
        const res = await draftReportWithUdosoAi({
          description: prompt,
          dateLabel: new Date().toLocaleDateString('sw-TZ'),
          leaderName,
          leaderTitle,
          officeName,
          training,
          apiBaseUrl: branding.voiceApiBaseUrl,
        });
        setReportDraft(res);
        speakNow(
          res.clarificationQuestion
            ? `Rasimu ya ripoti ipo tayari. Naomba ufafanuzi kidogo: ${res.clarificationQuestion}`
            : `Rasimu ya ripoti ipo tayari. Tukio: ${res.tukio}. Hatua: ${res.hatua}.`,
        );
      } else {
        const res = await draftAnnouncementWithUdosoAi({
          instruction: prompt,
          docType,
          leaderName,
          leaderTitle,
          officeName,
          training,
          apiBaseUrl: branding.voiceApiBaseUrl,
        });
        setAnnouncementDraft(res);
        speakNow(
          res.clarificationQuestion
            ? `Rasimu ya ${docType === 'barua' ? 'barua' : 'tangazo'} ipo tayari. Naomba ufafanuzi kidogo: ${res.clarificationQuestion}`
            : `Rasimu ya ${docType === 'barua' ? 'barua' : 'tangazo'} ipo tayari: ${res.title}.`,
        );
      }
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const isLiveActive =
    liveStatus === 'connecting' || liveStatus === 'listening' || liveStatus === 'speaking';

  // Minimized floating bar lets the leader SEE the opened page & created poster/document live!
  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-50 w-[min(92vw,360px)] bg-[#0B1F3A] text-white rounded-2xl shadow-2xl border border-amber-400/50 p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                liveStatus === 'speaking' || voiceStatus === 'playing'
                  ? 'bg-amber-400 text-[#0B1F3A]'
                  : liveStatus === 'listening'
                    ? 'bg-emerald-500 text-white'
                    : 'bg-blue-600 text-white'
              }`}
            >
              {liveStatus === 'speaking' || voiceStatus === 'playing' ? (
                <Volume2 className="w-4 h-4 animate-pulse" />
              ) : isLiveActive ? (
                <Mic className="w-4 h-4 animate-pulse" />
              ) : (
                <Bot className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold truncate">
                {lastActionBanner || `Msaidizi wa AI · ${tzNow.time24} EAT`}
              </p>
              <p className="text-[10px] text-amber-300 truncate">
                {liveStatus === 'speaking' || voiceStatus === 'playing'
                  ? language === 'en'
                    ? 'Speaking & guiding you...'
                    : 'Anakuelekeza live...'
                  : liveStatus === 'listening'
                    ? language === 'en'
                      ? 'Listening live...'
                      : 'Nakusikiliza live...'
                    : `${tzNow.greetingSw} ${leaderFirstName}`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isLiveActive && (
              <button
                type="button"
                onClick={() => {
                  const next = !liveMuted;
                  setLiveMuted(next);
                  liveSessionRef.current?.setMuted(next);
                }}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  liveMuted ? 'bg-amber-400 text-[#0B1F3A]' : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
                title={liveMuted ? 'Washa maiki' : 'Zima maiki'}
              >
                {liveMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsMinimized(false)}
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
              title="Panua Msaidizi wa AI"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                stopLiveCall();
                handleStopVoice();
                onClose();
              }}
              className="p-1.5 rounded-lg bg-red-600/85 hover:bg-red-600 text-white transition cursor-pointer"
              title="Funga"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const quickQuestions =
    language === 'en'
      ? [
          'Create a Christmas poster',
          'Draft a student announcement',
          'What time is it in Tanzania?',
          'Take me to Daily Reports',
        ]
      : [
          'Niandalie bango la pongezi',
          'Andaa tangazo la kikao',
          'Ni saa ngapi Tanzania sasa?',
          'Nipeleke kwenye Ripoti',
        ];

  const orbScale =
    liveStatus === 'listening' && !liveMuted
      ? 1 + liveMicLevel * 0.28
      : liveStatus === 'speaking'
        ? 1.08
        : 1;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]">
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
        {/* Header */}
        <div className="bg-[#0B1F3A] text-white px-4 py-3.5 shrink-0 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-400 text-[#0B1F3A] flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold leading-tight truncate">
                  Msaidizi wa AI · Live
                </h2>
                <p className="text-[11px] text-slate-300 flex items-center gap-1.5">
                  {liveStatus === 'speaking' || voiceStatus === 'playing' ? (
                    <>
                      <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
                        <span className="w-[2.5px] h-1.5 bg-amber-300 rounded-full animate-pulse" />
                        <span className="w-[2.5px] h-3 bg-amber-300 rounded-full animate-pulse [animation-delay:100ms]" />
                        <span className="w-[2.5px] h-2 bg-amber-300 rounded-full animate-pulse [animation-delay:200ms]" />
                        <span className="w-[2.5px] h-2.5 bg-amber-300 rounded-full animate-pulse [animation-delay:300ms]" />
                      </span>
                      <span className="text-amber-300 font-semibold">
                        {language === 'en' ? 'Speaking...' : 'Inazungumza...'}
                      </span>
                    </>
                  ) : liveStatus === 'listening' ? (
                    <span className="text-emerald-300 font-semibold">
                      {liveMuted
                        ? language === 'en'
                          ? 'Mic muted'
                          : 'Maiki imezimwa'
                        : language === 'en'
                          ? 'Listening live...'
                          : 'Nakusikiliza live...'}
                    </span>
                  ) : (
                    <span>
                      TZ {tzNow.time24} · {voiceGender === 'female' ? 'Kike' : 'Kiume'}
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsMinimized(true)}
                title={language === 'en' ? 'Minimize to view portal' : 'Punguza uone ukurasa'}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (autoSpeak) handleStopVoice();
                  setAutoSpeak((v) => !v);
                }}
                title={autoSpeak ? 'Zima sauti' : 'Washa sauti'}
                className={`p-2 rounded-lg transition cursor-pointer ${
                  autoSpeak
                    ? 'bg-amber-400/20 text-amber-300 hover:bg-amber-400/30'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20'
                }`}
              >
                {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopLiveCall();
                  onClose();
                }}
                aria-label="Funga Msaidizi wa AI"
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Voice Gender + Strictly Bilingual Toggle */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div
              className="inline-flex rounded-lg bg-white/10 p-0.5 border border-white/15"
              role="group"
              aria-label="Chagua sauti"
            >
              {(['female', 'male'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => handleSelectVoiceGender(g)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    voiceGender === g
                      ? 'bg-amber-400 text-[#0B1F3A] shadow-xs'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {g === 'female' ? 'Kike' : 'Kiume'}
                </button>
              ))}
            </div>

            <div
              className="inline-flex rounded-lg bg-white/10 p-0.5 border border-white/15"
              role="group"
              aria-label="Language"
            >
              {(
                [
                  { id: 'auto', label: 'SW/EN' },
                  { id: 'sw', label: 'SW' },
                  { id: 'en', label: 'EN' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectLanguage(item.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    language === item.id
                      ? 'bg-blue-500 text-white shadow-xs'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4-Mode Switcher */}
        <div className="grid grid-cols-4 gap-1 p-2 bg-slate-100 border-b border-slate-200 shrink-0">
          {[
            { id: 'live' as const, label: 'Live', icon: Phone },
            { id: 'qa' as const, label: 'Uliza', icon: MessageSquare },
            { id: 'report' as const, label: 'Ripoti', icon: FileText },
            { id: 'announcement' as const, label: 'Tangazo', icon: Megaphone },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (mode === 'live' && tab.id !== 'live') {
                    stopLiveCall();
                  }
                  setMode(tab.id);
                  setMicNote(null);
                }}
                className={`flex items-center justify-center gap-1 py-2 px-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  active
                    ? 'bg-white text-[#0B1F3A] shadow-xs ring-1 ring-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70">
          {mode === 'live' && (
            <div className="flex flex-col items-center justify-start space-y-4 pt-2">
              {/* Friendly Live Voice Orb */}
              <div className="relative flex items-center justify-center w-40 h-40">
                {isLiveActive && (
                  <div
                    className={`absolute inset-0 rounded-full transition-transform duration-100 ${
                      liveStatus === 'speaking'
                        ? 'bg-amber-400/25 animate-pulse'
                        : liveStatus === 'listening' && !liveMuted
                          ? 'bg-emerald-400/25'
                          : 'bg-blue-400/15'
                    }`}
                    style={{ transform: `scale(${orbScale})` }}
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (isLiveActive) stopLiveCall();
                    else void startLiveCall();
                  }}
                  className={`relative w-28 h-28 rounded-full shadow-lg flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    liveStatus === 'speaking'
                      ? 'bg-gradient-to-br from-amber-400 to-amber-500 text-[#0B1F3A]'
                      : liveStatus === 'listening'
                        ? liveMuted
                          ? 'bg-slate-600 text-white'
                          : 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white'
                        : liveStatus === 'connecting'
                          ? 'bg-[#1D4ED8] text-white'
                          : 'bg-gradient-to-br from-[#0B1F3A] to-[#1D4ED8] text-white hover:scale-105'
                  }`}
                >
                  {liveStatus === 'connecting' ? (
                    <Loader2 className="w-8 h-8 animate-spin" />
                  ) : isLiveActive ? (
                    liveStatus === 'speaking' ? (
                      <Volume2 className="w-8 h-8" />
                    ) : (
                      <Mic className="w-8 h-8" />
                    )
                  ) : (
                    <Phone className="w-8 h-8" />
                  )}
                  <span className="text-[11px] font-extrabold tracking-wide">
                    {liveStatus === 'connecting'
                      ? language === 'en'
                        ? 'Connecting'
                        : 'Inaunganisha'
                      : liveStatus === 'speaking'
                        ? language === 'en'
                          ? 'Speaking'
                          : 'Anasema'
                        : liveStatus === 'listening'
                          ? language === 'en'
                            ? 'Listening'
                            : 'Sikiliza'
                          : language === 'en'
                            ? 'Start Live'
                            : 'Anza Live'}
                  </span>
                </button>
              </div>

              <div className="text-center space-y-1 max-w-xs">
                <p className="text-sm font-extrabold text-slate-900">
                  {isLiveActive
                    ? language === 'en'
                      ? `Live with your ${voiceGender === 'female' ? 'Female' : 'Male'} AI Friend`
                      : `Uko Live na AI (${voiceGender === 'female' ? 'Sauti ya Kike' : 'Sauti ya Kiume'})`
                    : language === 'en'
                      ? 'Talk live like close friends'
                      : 'Ongea Live kama marafiki!'}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isLiveActive
                    ? language === 'en'
                      ? 'Smart noise filtering is active — speak naturally and AI replies as soon as you pause.'
                      : 'Uchujaji wa makelele umewashwa — ongea kwa utulivu, AI itakujibu mara tu utakapomaliza.'
                    : micPermissionState === 'granted'
                      ? language === 'en'
                        ? 'Microphone ready (already approved). Tap above to start talking.'
                        : 'Maiki ipo tayari (imesharuhusiwa). Bonyeza duara hilo juu kuanza.'
                      : language === 'en'
                        ? 'Tap above once to allow your mic and start a real-time voice call.'
                        : 'Bonyeza duara hilo juu mara moja kuruhusu maiki na kuanza mazungumzo ya live.'}
                </p>
                {isLiveActive && (
                  <p
                    className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full ${
                      liveVoiceActive
                        ? 'bg-emerald-100 text-emerald-800'
                        : liveStatus === 'speaking'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        liveVoiceActive
                          ? 'bg-emerald-600 animate-pulse'
                          : liveStatus === 'speaking'
                            ? 'bg-amber-600 animate-pulse'
                            : 'bg-slate-500'
                      }`}
                    />
                    {liveStatus === 'speaking'
                      ? language === 'en'
                        ? `Speaking (${voiceGender === 'female' ? 'Female' : 'Male'} voice only)`
                        : `Inajibu (${voiceGender === 'female' ? 'Sauti ya kike pekee' : 'Sauti ya kiume pekee'})`
                      : liveVoiceActive
                        ? language === 'en'
                          ? 'Capturing your voice clearly'
                          : 'Inasikia sauti yako vizuri'
                        : language === 'en'
                          ? 'Filtering background noise...'
                          : 'Inachuja makelele ya pembeni...'}
                  </p>
                )}
              </div>

              {/* Call controls */}
              {isLiveActive && (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !liveMuted;
                      setLiveMuted(next);
                      liveSessionRef.current?.setMuted(next);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      liveMuted
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {liveMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    {liveMuted
                      ? language === 'en'
                        ? 'Unmute'
                        : 'Washa Maiki'
                      : language === 'en'
                        ? 'Mute'
                        : 'Zima Maiki'}
                  </button>

                  {liveStatus === 'speaking' && (
                    <button
                      type="button"
                      onClick={() => {
                        liveSessionRef.current?.interrupt();
                        stopStudioAiVoice();
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-50 border border-blue-200 text-[#1D4ED8] hover:bg-blue-100 transition cursor-pointer"
                    >
                      <Hand className="w-3.5 h-3.5" />
                      {language === 'en' ? 'Interrupt' : 'Katisha'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={stopLiveCall}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white transition cursor-pointer"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    {language === 'en' ? 'End' : 'Kata'}
                  </button>
                </div>
              )}

              {liveUsingFallback && isLiveActive && (
                <div className="text-[11px] leading-relaxed text-amber-950 bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-2.5 text-center space-y-1">
                  <p className="font-bold">
                    {language === 'en'
                      ? 'Live AI voice server is not connected yet (404 / offline).'
                      : 'Seva ya Sauti ya AI bado haijaunganishwa au haijachapishwa hewani (404).'}
                  </p>
                  <p className="text-[10.5px] text-amber-900">
                    {language === 'en'
                      ? 'Deploy your GitHub backend (e.g., Render free plan with GEMINI_API_KEY), then paste its URL in Admin → Anuani ya Seva ya Sauti ya AI.'
                      : 'Washa seva yako moja kwa moja kutoka GitHub (mf. Render bure ukiweka GEMINI_API_KEY), kisha bandika link yake kwenye Admin & Nembo Kuu → Anuani ya Seva ya Sauti ya AI.'}
                  </p>
                </div>
              )}

              {liveError && (
                <div className="w-full bg-red-50 border border-red-200 text-red-800 rounded-xl p-3 text-xs leading-relaxed space-y-2">
                  <p>{liveError}</p>
                  <button
                    type="button"
                    onClick={() => void startLiveCall()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold transition cursor-pointer"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    {language === 'en' ? 'Try Mic Again' : 'Jaribu Maiki Tena'}
                  </button>
                </div>
              )}

              {/* Live Transcript Feed */}
              {liveTranscripts.length > 0 && (
                <div className="w-full space-y-2 pt-1">
                  {liveTranscripts.map((t) => (
                    <div
                      key={t.id}
                      className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        t.role === 'user'
                          ? 'bg-[#1D4ED8] text-white ml-8'
                          : 'bg-white border border-slate-200 text-slate-800 mr-4 shadow-xs'
                      }`}
                    >
                      <span className="block text-[10px] font-bold opacity-70 mb-0.5">
                        {t.role === 'user' ? leaderFirstName : 'AI'}
                      </span>
                      {t.text}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {mode === 'qa' && (
            <>
              {qaHistory.map((msg, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl p-3.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#1D4ED8] text-white ml-8'
                      : 'bg-white border border-slate-200 text-slate-800 mr-4 shadow-xs'
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.text}</p>
                  {msg.actionBadge && (
                    <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                      <Sparkles className="w-3 h-3" />
                      {msg.actionBadge}
                    </div>
                  )}
                  {msg.clarificationQuestion && (
                    <div className="mt-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                      <strong>Ufafanuzi:</strong> {msg.clarificationQuestion}
                    </div>
                  )}
                  {msg.steps && msg.steps.length > 0 && (
                    <ol className="mt-2.5 space-y-1.5 text-xs text-slate-700 list-decimal pl-4">
                      {msg.steps.map((s, si) => (
                        <li key={si}>{s}</li>
                      ))}
                    </ol>
                  )}
                  {msg.suggestedTab && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(msg.suggestedTab!);
                        setIsMinimized(true);
                      }}
                      className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#1D4ED8] text-white text-xs font-bold transition cursor-pointer"
                    >
                      <span>{msg.suggestedTabLabel || 'Fungua Sehemu Hii'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {msg.role === 'ai' && (
                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            speakingMessageIdx === idx &&
                            (voiceStatus === 'playing' || voiceStatus === 'loading')
                          ) {
                            handleStopVoice();
                          } else {
                            speakNow(
                              [msg.text, ...(msg.steps || []).slice(0, 2)].join(' '),
                              { force: true, messageIdx: idx },
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1D4ED8] hover:text-[#0B1F3A] transition cursor-pointer"
                      >
                        {speakingMessageIdx === idx && voiceStatus === 'loading' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : speakingMessageIdx === idx && voiceStatus === 'playing' ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {speakingMessageIdx === idx && voiceStatus === 'playing'
                            ? language === 'en'
                              ? 'Stop'
                              : 'Simamisha'
                            : language === 'en'
                              ? 'Listen'
                              : 'Sikiliza Jibu'}
                        </span>
                      </button>
                      {msg.usedLocalFallback && (
                        <span className="text-[10px] text-slate-400">
                          {language === 'en' ? 'Instant local answer' : 'Jibu la haraka la ndani'}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}

              <div className="pt-1 flex flex-wrap gap-1.5">
                {quickQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void handleSubmit(q)}
                    disabled={loading}
                    className="text-[11px] font-semibold bg-white hover:bg-blue-50 text-[#1D4ED8] border border-blue-200 rounded-full px-3 py-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </>
          )}

          {mode === 'report' && (
            <div className="space-y-3">
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-900 leading-relaxed">
                <strong>{language === 'en' ? 'Speak or type briefly' : 'Sema au andika kifupi'}</strong>{' '}
                {language === 'en'
                  ? 'what you did today in English or Kiswahili — AI prepares formal TUKIO, UTEKELEZAJI and HATUA instantly!'
                  : 'tukio ulilofanya leo — AI itakuandalia TUKIO, UTEKELEZAJI na HATUA papo hapo!'}
              </div>

              {reportDraft && (
                <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-xs space-y-2.5">
                  <div className="flex items-center gap-1.5 text-emerald-700 text-xs font-extrabold">
                    <Sparkles className="w-3.5 h-3.5" />
                    Rasimu ya Ripoti Ipo Tayari
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Tukio</div>
                    <div className="text-sm font-bold text-slate-900">{reportDraft.tukio}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Utekelezaji</div>
                    <div className="text-xs text-slate-700 leading-relaxed">
                      {reportDraft.utekelezaji}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase">Hatua</div>
                    <div className="text-xs font-bold text-[#1D4ED8]">{reportDraft.hatua}</div>
                  </div>
                  {reportDraft.clarificationQuestion && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                      Ufafanuzi: {reportDraft.clarificationQuestion}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onApplyReportDraft({
                        id: Date.now(),
                        tukio: reportDraft.tukio,
                        utekelezaji: reportDraft.utekelezaji,
                        hatua: reportDraft.hatua,
                        rawDescription: inputText.trim(),
                      });
                      onNavigate('reports');
                      onClose();
                    }}
                    className="w-full mt-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition cursor-pointer"
                  >
                    Weka Kwenye Fomu ya Ripoti
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          )}

          {mode === 'announcement' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDocType('tangazo')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    docType === 'tangazo'
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Tangazo Rasmi
                </button>
                <button
                  type="button"
                  onClick={() => setDocType('barua')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    docType === 'barua'
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Barua Rasmi
                </button>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 leading-relaxed">
                <strong>Sema au andika</strong> unachotaka kutangaza au kuomba kwenye barua (siku,
                muda, ukumbi na walengwa). AI itaandaa kwa kufuata muundo wa ofisi.
              </div>

              {announcementDraft && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[#1D4ED8] text-xs font-extrabold">
                    <Sparkles className="w-3.5 h-3.5" />
                    Rasimu Ipo Tayari
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {announcementDraft.title}
                  </div>
                  <div className="space-y-2 text-xs text-slate-700 leading-relaxed max-h-60 overflow-y-auto pr-1">
                    {announcementDraft.paragraphs.map((p, i) => (
                      <p key={i}>{p}</p>
                    ))}
                  </div>
                  {announcementDraft.clarificationQuestion && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                      Ufafanuzi: {announcementDraft.clarificationQuestion}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onApplyAnnouncementDraft({
                        title: announcementDraft.title,
                        paragraphs: announcementDraft.paragraphs,
                        docType,
                      });
                      onNavigate('announcement_studio');
                      onClose();
                    }}
                    className="w-full mt-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#1D4ED8] text-white text-xs font-extrabold transition cursor-pointer"
                  >
                    Fungua Kwenye Studio Rasmi
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Input Area */}
        <div className="p-3 bg-white border-t border-slate-200 space-y-2 shrink-0">
          {isRecording && (
            <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
              <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse shrink-0" />
              <div className="flex-1 h-2 bg-emerald-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full transition-all duration-75"
                  style={{ width: `${Math.max(8, Math.round(dictMicLevel * 100))}%` }}
                />
              </div>
              <span className="text-[11px] font-bold text-emerald-800 shrink-0">
                {language === 'en' ? 'Recording' : 'Inarekodi'}
              </span>
            </div>
          )}
          {micNote && (
            <div className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              {micNote}
            </div>
          )}
          {(voiceStatus === 'playing' || voiceStatus === 'loading') && (
            <button
              type="button"
              onClick={handleStopVoice}
              className="text-[11px] font-bold text-[#1D4ED8] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" />
              {voiceStatus === 'loading'
                ? language === 'en'
                  ? 'Cancel voice loading'
                  : 'Ghairi sauti inayotayarishwa'
                : language === 'en'
                  ? 'Stop AI voice'
                  : 'Simamisha sauti ya AI'}
            </button>
          )}
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => {
                if (mode === 'live') {
                  if (isLiveActive) stopLiveCall();
                  else void startLiveCall();
                } else {
                  void toggleVoiceInput();
                }
              }}
              disabled={isTranscribing}
              title={
                mode === 'live'
                  ? isLiveActive
                    ? 'Stop live call'
                    : 'Start live call'
                  : isRecording
                    ? 'Stop & transcribe'
                    : 'Speak Kiswahili or English'
              }
              className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-60 ${
                mode === 'live'
                  ? isLiveActive
                    ? 'bg-emerald-600 text-white animate-pulse'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  : isRecording
                    ? 'bg-red-600 text-white animate-pulse'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              {isTranscribing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (mode === 'live' && isLiveActive) || isRecording ? (
                <MicOff className="w-5 h-5" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              rows={2}
              placeholder={
                mode === 'live'
                  ? language === 'en'
                    ? 'Speak live or type a quick note...'
                    : 'Ongea live au andika ujumbe mfupi...'
                  : mode === 'qa'
                    ? language === 'en'
                      ? 'Ask anything in English or Kiswahili...'
                      : 'Uliza chochote kwa Kiswahili au Kiingereza...'
                    : mode === 'report'
                      ? 'Eleza tukio ulilofanya leo (SW/EN)...'
                      : `Eleza ${docType === 'barua' ? 'barua' : 'tangazo'} unalohitaji...`
              }
              className="flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
            />
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={loading || !inputText.trim()}
              className="h-11 w-11 rounded-xl bg-[#0B1F3A] hover:bg-[#1D4ED8] text-white flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-40"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
            <span>
              {mode === 'live'
                ? language === 'en'
                  ? 'Hands-free Live Voice (SW / EN only)'
                  : 'Mazungumzo ya Live (Kiswahili / Kiingereza)'
                : isRecording
                  ? language === 'en'
                    ? 'Recording... tap mic to send.'
                    : 'Inarekodi... bonyeza maiki kutuma.'
                  : language === 'en'
                    ? 'Supports English & Kiswahili only.'
                    : 'Lugha: Kiswahili & Kiingereza pekee.'}
            </span>
            <span className="font-semibold text-[#0B1F3A] shrink-0">
              {voiceGender === 'female' ? 'Kike' : 'Kiume'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
