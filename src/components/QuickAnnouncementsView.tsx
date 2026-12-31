import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Loader2,
  Mic,
  MicOff,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { INITIAL_LEADERS } from '../data/cnmsConstants';
import { getTanzaniaTimeContext } from '../data/udosoAiKnowledge';
import {
  draftQuickAnnouncementWithUdosoAi,
  transcribeShortAudio,
} from '../lib/aiAssistantClient';
import { diagnoseMicError, SimpleAudioRecorder } from '../lib/aiLiveVoiceClient';
import { DEFAULT_AI_TRAINING, loadAiTrainingConfig, type AiTrainingFields } from '../lib/aiTrainingStore';
import { db } from '../lib/firebase';
import {
  QUICK_ANNOUNCEMENT_OFFICES,
  formatQuickAnnouncementFooter,
  formatQuickAnnouncementHeader,
  formatQuickAnnouncementText,
  getOfficialOfficeHeaderLabel,
  validateQuickAnnouncementCompliance,
  type QuickAnnouncementAuthor,
  type QuickAnnouncementAuthorMode,
  type QuickAnnouncementData,
} from '../lib/quickAnnouncementFormat';
import { buildWhatsAppSendTextUrl, copyTextWithFallback } from '../lib/whatsappDispatch';
import type { OfficeId } from '../types/udoso';

export interface AiQuickAnnouncementPrefillPayload {
  id: number;
  title: string;
  paragraphs: string[];
  instructionsAndDeadlines?: string;
}

export interface QuickAnnouncementsViewProps {
  aiPrefill?: AiQuickAnnouncementPrefillPayload | null;
  onConsumeAiPrefill?: () => void;
}

interface SavedQuickAnnouncement {
  id: string;
  savedAtIso: string;
  data: QuickAnnouncementData;
}

const SAVED_STORAGE_KEY = 'udoso_quick_announcements_v1';

const DEFAULT_PHONE_MAP: Record<string, string> = INITIAL_LEADERS.reduce<Record<string, string>>(
  (acc, item) => {
    if (item.defaultPhone) acc[item.id] = item.defaultPhone;
    return acc;
  },
  {},
);

function loadSavedItems(): SavedQuickAnnouncement[] {
  try {
    const raw = window.localStorage.getItem(SAVED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

function saveItemsToLocal(items: SavedQuickAnnouncement[]): void {
  try {
    window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // ignore storage errors
  }
}

/**
 * Renders WhatsApp *bold* markup cleanly in the preview bubble so leaders see
 * exactly how the message will appear after pasting into WhatsApp.
 */
function renderWhatsAppRichPreview(text: string): React.ReactNode {
  return text.split('\n').map((line, lineIdx) => {
    const parts = line.split(/(\*[^*\n]+\*)/g);
    return (
      <React.Fragment key={lineIdx}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return (
              <strong key={pIdx} className="font-extrabold text-[#0B1F3A]">
                {part.slice(1, -1)}
              </strong>
            );
          }
          return <React.Fragment key={pIdx}>{part}</React.Fragment>;
        })}
        {lineIdx < text.split('\n').length - 1 && '\n'}
      </React.Fragment>
    );
  });
}

export const QuickAnnouncementsView: React.FC<QuickAnnouncementsViewProps> = ({
  aiPrefill,
  onConsumeAiPrefill,
}) => {
  const { userAccount, offices, leaders, effectiveOfficeId, branding } = useAuth();
  const tz = useMemo(() => getTanzaniaTimeContext(), []);

  const activeLeaders = useMemo(
    () => leaders.filter((l) => l.active).sort((a, b) => a.order - b.order),
    [leaders],
  );

  // Pull exact official uppercase office name directly from the portal database (with fallback)
  const officeOptions = useMemo(
    () =>
      QUICK_ANNOUNCEMENT_OFFICES.map((entry) => {
        const liveOffice = offices.find((o) => o.id === entry.officeId);
        return {
          officeId: entry.officeId,
          label: (liveOffice?.name || entry.pdfLabel).trim().toUpperCase(),
        };
      }),
    [offices],
  );

  const getExactOfficeLabel = (id: OfficeId): string =>
    officeOptions.find((o) => o.officeId === id)?.label || getOfficialOfficeHeaderLabel(id);

  // Verified leader phone directory loaded from Firestore publicLeaderPlaques + portal constants
  const [phoneDirectory, setPhoneDirectory] = useState<Record<string, string>>(DEFAULT_PHONE_MAP);
  const [training, setTraining] = useState<AiTrainingFields>(DEFAULT_AI_TRAINING);

  const [composerMode, setComposerMode] = useState<'paste' | 'ai'>('paste');
  const [officeId, setOfficeId] = useState<OfficeId>(effectiveOfficeId);
  const [dateFormatted, setDateFormatted] = useState<string>(tz.dateFormatted);
  const [title, setTitle] = useState<string>('');
  const [bodyText, setBodyText] = useState<string>('');
  const [instructions, setInstructions] = useState<string>('');
  const [authorMode, setAuthorMode] = useState<QuickAnnouncementAuthorMode>('office_all');

  const makeAuthorFromLeader = (leaderId: string, overridePhone?: string): QuickAnnouncementAuthor => {
    const found = activeLeaders.find((l) => l.id === leaderId);
    if (!found) {
      return {
        leaderId: '',
        fullName: '',
        designation: '',
        officeLabel: getExactOfficeLabel(officeId),
        phone: overridePhone ?? '',
      };
    }
    return {
      leaderId: found.id,
      fullName: found.fullName,
      designation: found.title,
      officeLabel: getExactOfficeLabel(found.officeId),
      phone: overridePhone ?? phoneDirectory[found.id] ?? '',
    };
  };

  const [author1, setAuthor1] = useState<QuickAnnouncementAuthor>(() => {
    const selfId = userAccount?.leaderId || activeLeaders[0]?.id || '';
    const found = activeLeaders.find((l) => l.id === selfId);
    return {
      leaderId: found?.id || selfId,
      fullName: found?.fullName || userAccount?.fullName || '',
      designation: found?.title || userAccount?.title || '',
      officeLabel: getOfficialOfficeHeaderLabel(found?.officeId || effectiveOfficeId),
      phone: DEFAULT_PHONE_MAP[found?.id || selfId] || '',
    };
  });

  const [author2, setAuthor2] = useState<QuickAnnouncementAuthor>(() => {
    const fallback = activeLeaders.find(
      (l) => l.officeId === effectiveOfficeId && l.id !== (userAccount?.leaderId || ''),
    );
    const chosen = fallback || activeLeaders.find((l) => l.id !== (userAccount?.leaderId || ''));
    return {
      leaderId: chosen?.id || '',
      fullName: chosen?.fullName || '',
      designation: chosen?.title || '',
      officeLabel: getOfficialOfficeHeaderLabel(chosen?.officeId || effectiveOfficeId),
      phone: chosen ? DEFAULT_PHONE_MAP[chosen.id] || '' : '',
    };
  });

  // Sync office when admin previews another office
  useEffect(() => {
    setOfficeId(effectiveOfficeId);
  }, [effectiveOfficeId]);

  // Fetch verified leader phone numbers from publicLeaderPlaques + AI training rules
  useEffect(() => {
    let active = true;
    loadAiTrainingConfig()
      .then((cfg) => {
        if (active) setTraining(cfg);
      })
      .catch(() => {});

    Promise.all(
      activeLeaders.map(async (leader) => {
        try {
          const snap = await getDoc(doc(db, 'publicLeaderPlaques', leader.id));
          if (snap.exists()) {
            const p = String((snap.data() as { phone?: unknown }).phone || '').trim();
            if (p) return [leader.id, p] as const;
          }
        } catch {
          // ignore read error
        }
        return null;
      }),
    )
      .then((pairs) => {
        if (!active) return;
        setPhoneDirectory((prev) => {
          const next = { ...prev };
          for (const pair of pairs) {
            if (pair) next[pair[0]] = pair[1];
          }
          return next;
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [activeLeaders]);

  // Auto-populate phone once directory updates if author phone is empty
  useEffect(() => {
    if (author1.leaderId && !author1.phone && phoneDirectory[author1.leaderId]) {
      setAuthor1((prev) => ({ ...prev, phone: phoneDirectory[prev.leaderId] || '' }));
    }
    if (author2.leaderId && !author2.phone && phoneDirectory[author2.leaderId]) {
      setAuthor2((prev) => ({ ...prev, phone: phoneDirectory[prev.leaderId] || '' }));
    }
  }, [phoneDirectory, author1.leaderId, author1.phone, author2.leaderId, author2.phone]);

  // Apply AI prefill when triggered from UdosoAiAssistant
  useEffect(() => {
    if (!aiPrefill) return;
    setTitle(aiPrefill.title || '');
    setBodyText((aiPrefill.paragraphs || []).join('\n\n'));
    setInstructions(aiPrefill.instructionsAndDeadlines || '');
    setStatusMsg('Tangazo la WhatsApp limeandaliwa na AI. Kagua kichwa, bold na mawasiliano hapa kulia.');
    onConsumeAiPrefill?.();
  }, [aiPrefill, onConsumeAiPrefill]);

  // AI Draft Assistant state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiClarification, setAiClarification] = useState<string | null>(null);
  const [whatsappBold, setWhatsappBold] = useState(true);
  const [showRawMarkup, setShowRawMarkup] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedItems, setSavedItems] = useState<SavedQuickAnnouncement[]>(loadSavedItems);

  // Mic dictation state
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const recorderRef = useRef<SimpleAudioRecorder | null>(null);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
    };
  }, []);

  const issuingOfficeLabel = getExactOfficeLabel(officeId);

  // Compute resolved author list according to selected contact mode
  const resolvedAuthors: QuickAnnouncementAuthor[] = useMemo(() => {
    if (authorMode === 'office_all') {
      const officeLeaders = activeLeaders.filter((l) => l.officeId === officeId);
      const list = officeLeaders.length > 0 ? officeLeaders : [activeLeaders[0]].filter(Boolean);
      return list.map((l) => ({
        leaderId: l.id,
        fullName: l.fullName,
        designation: l.title,
        officeLabel: getExactOfficeLabel(l.officeId),
        phone: phoneDirectory[l.id] || '',
      }));
    }
    if (authorMode === 'all_leaders') {
      return activeLeaders.map((l) => ({
        leaderId: l.id,
        fullName: l.fullName,
        designation: l.title,
        officeLabel: getExactOfficeLabel(l.officeId),
        phone: phoneDirectory[l.id] || '',
      }));
    }
    if (authorMode === 'two') {
      return [author1, author2];
    }
    return [author1];
  }, [authorMode, activeLeaders, officeId, phoneDirectory, author1, author2]);

  const announcementData: QuickAnnouncementData = useMemo(
    () => ({
      officeId,
      issuingOfficeLabel,
      dateFormatted: dateFormatted.trim(),
      title: title.trim(),
      paragraphs: bodyText
        .split(/\n{2,}|\r\n\r\n/)
        .map((p) => p.trim())
        .filter(Boolean),
      instructionsAndDeadlines: instructions.trim(),
      authorCount: authorMode === 'two' ? 2 : 1,
      authorMode,
      authors: resolvedAuthors,
    }),
    [
      officeId,
      issuingOfficeLabel,
      dateFormatted,
      title,
      bodyText,
      instructions,
      authorMode,
      resolvedAuthors,
    ],
  );

  const lockedHeaderLines = useMemo(
    () =>
      formatQuickAnnouncementHeader(officeId, issuingOfficeLabel, dateFormatted, {
        whatsappBold: false,
      }),
    [officeId, issuingOfficeLabel, dateFormatted],
  );
  const lockedFooterLines = useMemo(
    () =>
      formatQuickAnnouncementFooter(resolvedAuthors, issuingOfficeLabel, {
        whatsappBold: false,
      }),
    [resolvedAuthors, issuingOfficeLabel],
  );

  const renderedPlain = useMemo(
    () => formatQuickAnnouncementText(announcementData, { whatsappBold: false }),
    [announcementData],
  );
  const renderedWhatsapp = useMemo(
    () => formatQuickAnnouncementText(announcementData, { whatsappBold }),
    [announcementData, whatsappBold],
  );
  const audit = useMemo(
    () => validateQuickAnnouncementCompliance(announcementData, renderedPlain),
    [announcementData, renderedPlain],
  );

  const handleToggleMic = async () => {
    setErrorMsg(null);
    if (isRecording) {
      recorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    if (!recorderRef.current) {
      recorderRef.current = new SimpleAudioRecorder();
    }
    const res = await recorderRef.current.start({
      maxDurationMs: 30000,
      onStop: async (blob: Blob) => {
        setIsRecording(false);
        if (blob.size < 400) {
          setErrorMsg('Hakuna sauti iliyosikika vizuri. Tafadhali jaribu tena.');
          return;
        }
        setIsTranscribing(true);
        const text = await transcribeShortAudio({
          audioBlob: blob,
          language: 'auto',
          apiBaseUrl: branding.voiceApiBaseUrl,
        });
        setIsTranscribing(false);
        if (text) {
          setAiPrompt((prev) => (prev ? `${prev} ${text}` : text));
        } else {
          setErrorMsg('Imeshindwa kutafsiri sauti kwa sasa. Jaribu tena au andika kifupi.');
        }
      },
    });
    if (res.ok) {
      setIsRecording(true);
    } else {
      setErrorMsg(diagnoseMicError(res.error, 'sw').message);
    }
  };

  const handleGenerateWithAi = async () => {
    const clean = aiPrompt.trim();
    if (!clean || aiLoading) return;
    setAiLoading(true);
    setErrorMsg(null);
    setAiClarification(null);
    setStatusMsg(null);
    try {
      const res = await draftQuickAnnouncementWithUdosoAi({
        instruction: clean,
        officeLabel: issuingOfficeLabel,
        dateFormatted,
        leaderName: userAccount?.fullName || 'Kiongozi',
        leaderTitle: userAccount?.title || 'Kiongozi wa UDOSO-CNMS',
        training,
        apiBaseUrl: branding.voiceApiBaseUrl,
      });
      setTitle(res.title);
      setBodyText(res.paragraphs.join('\n\n'));
      setInstructions(res.instructionsAndDeadlines || '');
      if (res.clarificationQuestion) {
        setAiClarification(res.clarificationQuestion);
      }
      setStatusMsg(
        res.usedLocalFallback
          ? 'Rasimu imeandaliwa haraka (mtandao hafifu). Hakiki na kamilisha maelezo.'
          : 'AI imeandaa ujumbe wa WhatsApp kwa Kiswahili rasmi na muundo thabiti. Nakili au tuma moja kwa moja!',
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handlePasteFromClipboard = async () => {
    setErrorMsg(null);
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        setBodyText(text.trim());
        setStatusMsg('Ujumbe umebandikwa katikati! Kichwa cha juu na mawasiliano ya chini vimewekwa rasmi.');
      } else {
        setErrorMsg('Hakuna maandishi yaliyonakiliwa kwenye ubao wa kunakili (clipboard).');
      }
    } catch {
      setErrorMsg('Bonyeza ndani ya kisanduku cha ujumbe kisha tumia Paste (Ctrl+V au bonyeza kwa muda mrefu).');
    }
  };

  const handleCopy = () => {
    copyTextWithFallback(renderedWhatsapp);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  const handleSaveDraft = () => {
    const entry: SavedQuickAnnouncement = {
      id: `qa_${Date.now()}`,
      savedAtIso: new Date().toISOString(),
      data: announcementData,
    };
    const next = [entry, ...savedItems].slice(0, 20);
    setSavedItems(next);
    saveItemsToLocal(next);
    setStatusMsg('Ujumbe wa tangazo umehifadhiwa kwenye rasimu za kifaa hiki.');
  };

  const handleDeleteSaved = (id: string) => {
    const next = savedItems.filter((item) => item.id !== id);
    setSavedItems(next);
    saveItemsToLocal(next);
  };

  return (
    <div className="space-y-5">
      {/* Header Banner — Strictly WhatsApp Official Message (NOT PDF) */}
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border border-slate-800">
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold tracking-wider uppercase text-amber-300">
            Ujumbe Rasmi wa WhatsApp · Bila Muhuri · Si PDF
          </p>
          <h1 className="text-lg sm:text-xl font-extrabold leading-tight">
            Matangazo ya Haraka (Tayari Kutuma WhatsApp)
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            Bandika ujumbe wako katikati au mwambie AI auandae — kichwa cha juu (
            <span className="font-mono text-amber-300">TZTZTZTZTZ</span> + jina kamili la ofisi) na
            mawasiliano ya viongozi chini vinabaki rasmi na vilivyokolezwa (<strong className="text-white">Bold</strong>) kwa ajili ya WhatsApp.
          </p>
        </div>
        <div
          className={`shrink-0 px-4 py-2.5 rounded-xl border text-center ${
            audit.passed
              ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
              : 'bg-amber-400/15 border-amber-300/40 text-amber-200'
          }`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wider">Ubora</p>
          <p className="text-lg font-extrabold leading-tight">
            {audit.score}/{audit.total}
          </p>
          <p className="text-[10px]">{audit.passed ? 'Tayari Kutuma!' : 'Kamilisha'}</p>
        </div>
      </div>

      {statusMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-2.5 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-900 rounded-xl px-4 py-2.5 text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Locked Header + Paste OR AI Middle + Contacts */}
        <div className="xl:col-span-7 space-y-4">
          {/* Office & Date Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Ofisi / Sekretarieti Inayotuma Tangazo
                </label>
                <select
                  value={officeId}
                  onChange={(e) => setOfficeId(e.target.value as OfficeId)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-900 bg-white"
                >
                  {officeOptions.map((o) => (
                    <option key={o.officeId} value={o.officeId}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Tarehe (DD/MM/YYYY)
                </label>
                <input
                  type="text"
                  value={dateFormatted}
                  onChange={(e) => setDateFormatted(e.target.value)}
                  placeholder="31/12/2026"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-900"
                />
              </div>
            </div>

            {/* Locked Top Header Visual Box */}
            <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#0B1F3A]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Kichwa cha Juu (Hakibadiliki — Kinawekwa Otomatiki)
              </p>
              {lockedHeaderLines.map((line, i) => (
                <p key={i} className={i === 0 ? 'font-mono font-bold text-slate-600' : 'font-extrabold'}>
                  {line}
                </p>
              ))}
            </div>
          </div>

          {/* Mode Switch: Paste Ready vs Draft with AI */}
          <div className="bg-white border border-blue-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setComposerMode('paste')}
                  className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    composerMode === 'paste'
                      ? 'bg-[#0B1F3A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Bandika Ujumbe Wako
                </button>
                <button
                  type="button"
                  onClick={() => setComposerMode('ai')}
                  className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    composerMode === 'ai'
                      ? 'bg-amber-400 text-[#0B1F3A] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Andaa na AI
                </button>
              </div>
              {composerMode === 'paste' && (
                <button
                  type="button"
                  onClick={() => void handlePasteFromClipboard()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] text-xs font-bold border border-blue-200 cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Bandika Kutoka Clipboard
                </button>
              )}
            </div>

            {composerMode === 'ai' && (
              <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#0B1F3A]">
                    Toa maelezo ya msingi tu (nini, kwa nani, lini, saa ngapi, wapi) — AI itapangilia ujumbe wote!
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleToggleMic()}
                    disabled={isTranscribing}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer shrink-0 ${
                      isRecording
                        ? 'bg-red-600 text-white animate-pulse'
                        : 'bg-white hover:bg-slate-100 text-slate-800 border border-slate-300'
                    }`}
                  >
                    {isTranscribing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : isRecording ? (
                      <MicOff className="w-3.5 h-3.5" />
                    ) : (
                      <Mic className="w-3.5 h-3.5" />
                    )}
                    <span>{isRecording ? 'Maliza' : isTranscribing ? 'Inatafsiri' : 'Ongea'}</span>
                  </button>
                </div>
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  rows={2}
                  placeholder="Mfano: Tangazo kwa viongozi na wanafunzi wa CNMS kuhusu kikao cha uratibu Ijumaa 02/01/2027 saa 10:00 asubuhi Lecture Theater 2."
                  className="w-full rounded-xl border border-blue-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30"
                />
                {aiClarification && (
                  <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2 text-xs">
                    <strong>AI Inaomba Ufafanuzi:</strong> {aiClarification}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void handleGenerateWithAi()}
                  disabled={aiLoading || !aiPrompt.trim()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#1D4ED8] text-white text-xs font-extrabold transition cursor-pointer disabled:opacity-45"
                >
                  {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {aiLoading ? 'AI Inaandaa Ujumbe...' : 'Andaa Ujumbe wa WhatsApp'}
                </button>
              </div>
            )}

            {/* Prominent Middle Content: Headline + Body + Instructions */}
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-extrabold text-[#0B1F3A] mb-1 uppercase tracking-wide">
                  Kichwa cha Habari (Kitaonekana Bold &amp; Wazi Juu ya Ujumbe)
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Mfano: TAARIFA YA KIKAO CHA VIONGOZI WA CNMS"
                  className="w-full rounded-xl border-2 border-[#0B1F3A]/25 focus:border-[#1D4ED8] px-3.5 py-2.5 text-sm font-extrabold text-[#0B1F3A] uppercase placeholder:normal-case placeholder:font-normal"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Ujumbe wa Katikati (Bandika au Andika Ujumbe Wako Hapa)
                </label>
                <textarea
                  value={bodyText}
                  onChange={(e) => setBodyText(e.target.value)}
                  rows={6}
                  placeholder="Bandika hapa ujumbe uliouandaa pembeni au andika maudhui rasmi ya tangazo kwa Kiswahili fasaha..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Kidokezo: Maneno kama <code className="bg-slate-100 px-1 rounded">Tarehe:</code>,{' '}
                  <code className="bg-slate-100 px-1 rounded">Muda:</code>,{' '}
                  <code className="bg-slate-100 px-1 rounded">Mahali:</code>,{' '}
                  <code className="bg-slate-100 px-1 rounded">Mwisho:</code>,{' '}
                  <code className="bg-slate-100 px-1 rounded">ZINGATIA:</code> huwekwa <strong>bold</strong> moja kwa moja kwenye WhatsApp!
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Maelekezo Muhimu, Muda, Ukumbi na Tarehe ya Mwisho (Hiari)
                </label>
                <textarea
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  rows={2}
                  placeholder="Mfano: Tarehe: 02/01/2027 | Muda: Saa 10:00 asubuhi | Ukumbi: Lecture Theater 2"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 leading-relaxed"
                />
              </div>
            </div>
          </div>

          {/* Author / Contacts Management: Single, Two, All Office Leaders, or All CNMS Leaders */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
            <div className="space-y-2 border-b border-slate-100 pb-3">
              <h2 className="text-sm font-extrabold text-slate-900">
                Mawasiliano ya Chini ("Imetolewa na:") — Kutoka Kwenye Mfumo
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    ['office_all', 'Ofisi Hii Wote', Building2],
                    ['all_leaders', `Wote (${activeLeaders.length})`, Users],
                    ['single', 'Mwandishi 1', User],
                    ['two', 'Waandishi 2', Users],
                  ] as const
                ).map(([key, label, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAuthorMode(key)}
                    className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                      authorMode === key
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {(authorMode === 'single' || authorMode === 'two') &&
              ([1, 2] as const).map((slot) => {
                if (slot === 2 && authorMode !== 'two') return null;
                const current = slot === 1 ? author1 : author2;
                const setter = slot === 1 ? setAuthor1 : setAuthor2;
                return (
                  <div
                    key={slot}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
                  >
                    <p className="text-[11px] font-extrabold text-[#1D4ED8] uppercase tracking-wide">
                      Mwandishi wa {slot}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">
                          Chagua Kiongozi
                        </label>
                        <select
                          value={current.leaderId}
                          onChange={(e) => setter(makeAuthorFromLeader(e.target.value))}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-semibold bg-white text-slate-900"
                        >
                          <option value="">-- Chagua Kiongozi --</option>
                          {activeLeaders.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.fullName} — {l.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">
                          Namba ya Simu Iliyothibitishwa
                        </label>
                        <input
                          type="text"
                          value={current.phone}
                          onChange={(e) => setter((prev) => ({ ...prev, phone: e.target.value }))}
                          placeholder="Mfano: 0774303194"
                          className={`w-full rounded-lg border px-2.5 py-2 text-xs font-semibold bg-white text-slate-900 ${
                            current.phone.trim() ? 'border-slate-300' : 'border-amber-400'
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

            {(authorMode === 'office_all' || authorMode === 'all_leaders') && (
              <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-3.5 text-[11px] text-slate-700 space-y-1 max-h-48 overflow-y-auto">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Orodha ya Mawasiliano Inayoambatanishwa Otomatiki ({resolvedAuthors.length})
                </p>
                {lockedFooterLines.map((line, idx) => (
                  <p key={idx} className={line === '' ? 'h-1.5' : 'leading-snug'}>
                    {line}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: WhatsApp-Style Live Preview + Copy/Send + 11-Point Audit */}
        <div className="xl:col-span-5 space-y-4">
          <div className="bg-white border border-emerald-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                Muonekano Kwenye WhatsApp
              </h2>
              <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={whatsappBold}
                    onChange={(e) => setWhatsappBold(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Bold
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showRawMarkup}
                    onChange={(e) => setShowRawMarkup(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Alama za *
                </label>
              </div>
            </div>

            {/* Authentic WhatsApp message bubble preview */}
            <div className="rounded-xl bg-[#EFEAE2] p-3 border border-slate-200">
              <div className="bg-[#D9FDD3] rounded-xl rounded-tr-sm px-3.5 py-3 shadow-xs text-[12px] leading-relaxed text-slate-900 whitespace-pre-wrap break-words font-sans max-h-[460px] overflow-y-auto">
                {showRawMarkup ? renderedWhatsapp : renderWhatsAppRichPreview(renderedWhatsapp)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#1D4ED8] text-white text-xs font-extrabold transition cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Imenakiliwa!' : 'Nakili Kwa WhatsApp'}
              </button>
              <a
                href={buildWhatsAppSendTextUrl(renderedWhatsapp)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition"
              >
                <Send className="w-4 h-4" />
                Tuma WhatsApp
              </a>
              <button
                type="button"
                onClick={handleSaveDraft}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold transition cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Hifadhi Kwenye Rasimu Zangu
              </button>
            </div>
          </div>

          {/* Live 11-point QC Validator */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <ShieldCheck className={`w-4 h-4 ${audit.passed ? 'text-emerald-600' : 'text-amber-600'}`} />
              <span>Ukaguzi wa Muundo Rasmi ({audit.score}/{audit.total})</span>
            </div>
            <ul className="space-y-1.5">
              {audit.checks.map((chk) => (
                <li
                  key={chk.id}
                  className={`flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-[11px] ${
                    chk.ok ? 'bg-emerald-50/70 text-emerald-900' : 'bg-amber-50 text-amber-900'
                  }`}
                >
                  {chk.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <span className="font-bold block leading-tight">{chk.label}</span>
                    <span className="opacity-80 leading-snug">{chk.note}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {savedItems.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2">
              <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                Rasimu Zilizohifadhiwa ({savedItems.length})
              </h3>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {savedItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOfficeId(item.data.officeId);
                        setDateFormatted(item.data.dateFormatted);
                        setTitle(item.data.title);
                        setBodyText(item.data.paragraphs.join('\n\n'));
                        setInstructions(item.data.instructionsAndDeadlines);
                        setAuthorMode(item.data.authorMode ?? (item.data.authorCount === 2 ? 'two' : 'single'));
                        if (item.data.authors[0]) setAuthor1(item.data.authors[0]);
                        if (item.data.authors[1]) setAuthor2(item.data.authors[1]);
                      }}
                      className="text-left min-w-0 flex-1 hover:text-[#1D4ED8] cursor-pointer"
                    >
                      <span className="font-bold block truncate">
                        {item.data.title || 'Tangazo Bila Kichwa'}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {item.data.dateFormatted} ·{' '}
                        {item.data.authorMode === 'all_leaders'
                          ? 'Viongozi Wote'
                          : item.data.authorMode === 'office_all'
                            ? 'Ofisi Hii Wote'
                            : item.data.authorCount === 2
                              ? 'Waandishi 2'
                              : 'Mwandishi 1'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSaved(item.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      title="Futa"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
