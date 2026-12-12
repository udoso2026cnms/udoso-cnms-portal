import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Compass,
  Headphones,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  Send,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { buildPersonalizedVoiceGuideChapters } from '../data/voiceGuideScripts';
import {
  askSwahiliGuideBot,
  SwahiliVoicePlayer,
  type VoicePersona,
  type VoicePlaybackEngine,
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
}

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
  const [syncTabsWithAudio, setSyncTabsWithAudio] = useState(true);
  const [voicePersona, setVoicePersona] = useState<VoicePersona>('Charon');
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [playbackStatus, setPlaybackStatus] = useState<VoicePlaybackStatus>('idle');
  const [activeEngine, setActiveEngine] = useState<VoicePlaybackEngine | null>(null);
  const [engineNote, setEngineNote] = useState<string | null>(null);
  const [speakingCustomAnswer, setSpeakingCustomAnswer] = useState(false);

  const [questionInput, setQuestionInput] = useState('');
  const [askingBot, setAskingBot] = useState(false);
  const [qaReply, setQaReply] = useState<{ question: string; answer: string } | null>(null);
  const [qaError, setQaError] = useState<string | null>(null);

  const continuousRef = useRef(continuousTour);
  const syncTabsRef = useRef(syncTabsWithAudio);
  const voiceRef = useRef(voicePersona);
  const rateRef = useRef(playbackRate);
  const chaptersRef = useRef(chapters);

  continuousRef.current = continuousTour;
  syncTabsRef.current = syncTabsWithAudio;
  voiceRef.current = voicePersona;
  rateRef.current = playbackRate;
  chaptersRef.current = chapters;

  const currentChapter = chapters[selectedIndex] || chapters[0];

  const playChapterAtIndex = useCallback(
    (idx: number, navigateNow = true) => {
      const list = chaptersRef.current;
      const target = list[idx];
      if (!target || !playerRef.current) return;

      setSelectedIndex(idx);
      setSpeakingCustomAnswer(false);
      setEngineNote(null);

      if (navigateNow && syncTabsRef.current) {
        onNavigate(target.navTab);
      }

      void playerRef.current.play({
        text: target.spokenText,
        voiceName: voiceRef.current,
        playbackRate: rateRef.current,
        onStatusChange: (st) => setPlaybackStatus(st),
        onEngineResolved: (eng, note) => {
          setActiveEngine(eng);
          setEngineNote(note || null);
        },
        onEnded: () => {
          if (continuousRef.current && idx + 1 < list.length) {
            playChapterAtIndex(idx + 1, true);
          }
        },
      });
    },
    [onNavigate],
  );

  // When triggered from dashboard "Sikiliza Maelekezo" CTA button, start immediately inside click turn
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
      player?.stop(true);
    };
  }, []);

  const handleStopAudio = () => {
    playerRef.current?.stop();
    setPlaybackStatus('idle');
    setSpeakingCustomAnswer(false);
  };

  const handleTogglePlayPause = () => {
    if (playbackStatus === 'playing') {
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

  const handleAskQuestion = async (rawQuestion?: string) => {
    const q = (rawQuestion ?? questionInput).trim();
    if (!q || askingBot) return;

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
    });

    setAskingBot(false);

    if (result.error || !result.answer) {
      setQaError(result.error || 'Imeshindwa kupata jibu.');
      return;
    }

    setQaReply({ question: q, answer: result.answer });
    setSpeakingCustomAnswer(true);
    setContinuousTour(false);

    void playerRef.current?.play({
      text: result.answer,
      voiceName: voiceRef.current,
      playbackRate: rateRef.current,
      onStatusChange: (st) => {
        setPlaybackStatus(st);
        if (st === 'idle') setSpeakingCustomAnswer(false);
      },
      onEngineResolved: (eng, note) => {
        setActiveEngine(eng);
        setEngineNote(note || null);
      },
    });
  };

  const isBusySpeaking = playbackStatus === 'playing' || playbackStatus === 'loading';

  return (
    <>
      {/* Persistent Bottom-Right Compact Launcher */}
      {!open && (
        <div className="fixed bottom-4 right-4 z-40 print:hidden">
          <button
            type="button"
            onClick={() => onOpenChange(true)}
            className="inline-flex items-center gap-2.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg shadow-lg border border-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Headphones className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {isBusySpeaking
                ? `Inasoma (${currentChapter.orderLabel}/${String(chapters.length).padStart(2, '0')})`
                : 'Msaidizi wa Sauti'}
            </span>
          </button>
        </div>
      )}

      {/* Slide-Over Voice Guide Drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end print:hidden">
          <div
            className="fixed inset-0 bg-slate-900/45"
            onClick={() => onOpenChange(false)}
          />

          <aside
            aria-label="Msaidizi wa Sauti wa UDOSO-CNMS"
            className="relative z-10 w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-semibold text-blue-900">
                  Msaidizi wa Sauti · Kwa Niaba ya Katibu Mkuu Mtendaji
                </p>
                <h2 className="text-base font-bold text-slate-900 truncate">
                  Mheshimiwa {fullName}
                </h2>
                <p className="text-xs text-slate-600 truncate">
                  {title} · {officeName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg shrink-0"
                aria-label="Funga Msaidizi wa Sauti"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Primary Audio Player & Controls */}
              <section className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setContinuousTour(true);
                      playChapterAtIndex(0, true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Sikiliza Mwongozo Wote
                  </button>

                  <button
                    type="button"
                    onClick={handleExplainCurrentTab}
                    className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Compass className="w-3.5 h-3.5 text-blue-900" />
                    Eleza Sehemu Hii
                  </button>
                </div>

                {/* Playback Transport Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={selectedIndex === 0}
                      onClick={() => playChapterAtIndex(Math.max(0, selectedIndex - 1), true)}
                      className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      title="Sura iliyopita"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={handleTogglePlayPause}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-900 bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap shrink-0"
                    >
                      {playbackStatus === 'loading' ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Inaandaa Sauti...
                        </>
                      ) : playbackStatus === 'playing' ? (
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
                          Soma Sura Hii
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={selectedIndex >= chapters.length - 1}
                      onClick={() =>
                        playChapterAtIndex(Math.min(chapters.length - 1, selectedIndex + 1), true)
                      }
                      className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      title="Sura ijayo"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>

                    {playbackStatus !== 'idle' && (
                      <button
                        type="button"
                        onClick={handleStopAudio}
                        className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center border border-slate-200 rounded-lg text-slate-600 hover:text-red-700 hover:bg-red-50"
                        title="Zima sauti"
                      >
                        <Square className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Voice & Speed Selector */}
                  <div className="flex items-center gap-1.5">
                    <select
                      value={voicePersona}
                      onChange={(e) => setVoicePersona(e.target.value as VoicePersona)}
                      aria-label="Chagua aina ya sauti"
                      className="px-2.5 py-2 min-h-[40px] text-xs border border-slate-200 rounded-lg bg-white text-slate-800"
                    >
                      <option value="Charon">Sauti ya Kiume</option>
                      <option value="Kore">Sauti ya Kike</option>
                    </select>
                    <select
                      value={String(playbackRate)}
                      onChange={(e) => {
                        const rate = Number(e.target.value) || 1;
                        setPlaybackRate(rate);
                        playerRef.current?.setPlaybackRate(rate);
                      }}
                      aria-label="Kasi ya sauti"
                      className="px-2 py-2 min-h-[40px] text-xs font-mono-tabular border border-slate-200 rounded-lg bg-white text-slate-800"
                    >
                      <option value="0.9">0.9x</option>
                      <option value="1">1.0x</option>
                      <option value="1.1">1.1x</option>
                    </select>
                  </div>
                </div>

                {/* Preferences */}
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={continuousTour}
                      onChange={(e) => setContinuousTour(e.target.checked)}
                    />
                    <span>Endelea sura inayofuata moja kwa moja</span>
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={syncTabsWithAudio}
                      onChange={(e) => setSyncTabsWithAudio(e.target.checked)}
                    />
                    <span>Fungua sehemu husika kwenye skrini</span>
                  </label>
                </div>

                {(activeEngine || engineNote) && (
                  <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                    {activeEngine === 'studio'
                      ? 'Sauti Rasmi ya Kiswahili iko hewani.'
                      : engineNote || 'Sauti ya Kivinjari iko hewani.'}
                  </div>
                )}
              </section>

              {/* Current Chapter Script & Mistake Guard */}
              <section className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/70">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 font-mono-tabular">
                  <span>
                    Sura {currentChapter.orderLabel} / {String(chapters.length).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(currentChapter.navTab)}
                    className="font-sans font-semibold text-blue-900 hover:underline whitespace-nowrap shrink-0"
                  >
                    Nenda Kwenye Sehemu Hii
                  </button>
                </div>

                <h3 className="text-sm font-bold text-slate-900">
                  {currentChapter.orderLabel}. {currentChapter.title}
                </h3>

                <p className="text-xs text-slate-600 leading-relaxed">
                  {currentChapter.shortPurpose}
                </p>

                <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs text-slate-800 leading-relaxed">
                  {currentChapter.spokenText}
                </div>

                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2 text-xs text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Epuka Kosa Hili: </span>
                    {currentChapter.keyMistakeToAvoid}
                  </div>
                </div>
              </section>

              {/* Full Chapter Menu */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-slate-700">
                  Orodha ya Mafunzo ya Mfumo Mzima ({chapters.length})
                </h3>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                  {chapters.map((ch, idx) => {
                    const isSelected = idx === selectedIndex && !speakingCustomAnswer;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => playChapterAtIndex(idx, true)}
                        className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                          isSelected
                            ? 'bg-blue-50 text-blue-950'
                            : 'hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">
                            {ch.orderLabel}. {ch.title}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{ch.shortPurpose}</p>
                        </div>
                        <Volume2
                          className={`w-4 h-4 shrink-0 ${
                            isSelected && isBusySpeaking ? 'text-blue-900' : 'text-slate-400'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Interactive Ask-the-Bot Voice Section */}
              <section className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <MessageSquare className="w-4 h-4 text-blue-900" />
                  <span>Uliza Swali Lolote Kuhusu Mfumo (Litajibiwa Kwa Sauti)</span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={askingBot}
                      onClick={() => void handleAskQuestion(q)}
                      className="text-left px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-200 disabled:opacity-50"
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
                    className="flex-1 px-3 py-2 min-h-[40px] text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={askingBot || questionInput.trim().length < 2}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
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
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {qaError}
                  </p>
                )}

                {qaReply && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700">
                        Swali: {qaReply.question}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSpeakingCustomAnswer(true);
                          void playerRef.current?.play({
                            text: qaReply.answer,
                            voiceName: voiceRef.current,
                            playbackRate: rateRef.current,
                            onStatusChange: (st) => {
                              setPlaybackStatus(st);
                              if (st === 'idle') setSpeakingCustomAnswer(false);
                            },
                            onEngineResolved: (eng, note) => {
                              setActiveEngine(eng);
                              setEngineNote(note || null);
                            },
                          });
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-900 hover:underline whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Rudia Sauti
                      </button>
                    </div>
                    <p className="text-slate-900 leading-relaxed">{qaReply.answer}</p>
                  </div>
                )}
              </section>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
