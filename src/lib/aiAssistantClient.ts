import { doc, getDoc } from 'firebase/firestore';
import type { NavTab } from '../components/OverviewDashboard';
import {
  answerSystemQuestionLocally,
  buildLocalAnnouncementDraft,
  buildLocalReportDraft,
} from './aiLocalFallback';
import {
  buildCompactAiRulesSummary,
  type AiTrainingFields,
} from './aiTrainingStore';
import { db } from './firebase';
import {
  clearVoiceBackendUnreachable,
  isVoiceBackendInCooldown,
  markVoiceBackendUnreachable,
  resolveVoiceApiBaseUrl,
  SwahiliVoicePlayer,
  type VoicePersona,
  type VoicePlaybackStatus,
} from './voiceGuideClient';

import type { AiLanguageMode, UdosoAiAction } from '../data/udosoAiKnowledge';

export type VoiceGender = 'female' | 'male';

const VOICE_GENDER_KEY_PREFIX = 'udoso_ai_voice_gender_v1_';
const AI_LANG_KEY_PREFIX = 'udoso_ai_lang_v1_';

export function getSavedAiLanguage(leaderId?: string): AiLanguageMode {
  if (typeof window === 'undefined' || !leaderId) return 'auto';
  try {
    const val = window.localStorage.getItem(`${AI_LANG_KEY_PREFIX}${leaderId}`);
    if (val === 'auto' || val === 'sw' || val === 'en') return val;
  } catch {
    // ignore
  }
  return 'auto';
}

export function saveAiLanguagePreference(leaderId: string | undefined, lang: AiLanguageMode): void {
  if (typeof window === 'undefined' || !leaderId) return;
  try {
    window.localStorage.setItem(`${AI_LANG_KEY_PREFIX}${leaderId}`, lang);
  } catch {
    // ignore
  }
}

const KNOWN_FEMALE_LEADER_IDS = new Set([
  'judemarry_methodius',
  'neema_katoto',
  'isabela_kalalika',
  'muzna_shomary',
]);

const KNOWN_FEMALE_FIRST_NAMES = new Set([
  'neema',
  'isabela',
  'isabella',
  'muzna',
  'asha',
  'amina',
  'fatuma',
  'fatma',
  'grace',
  'mary',
  'maria',
  'esther',
  'ruth',
  'sarah',
  'sara',
  'rehema',
  'halima',
  'zainabu',
  'zainab',
  'joyce',
  'beatrice',
  'mercy',
  'happy',
  'irene',
  'janet',
  'lucy',
  'upendo',
  'faraja',
  'zawadi',
  'salma',
  'hadija',
  'khadija',
  'rose',
  'anna',
  'agnes',
  'dorcas',
  'deborah',
  'judith',
  'lillian',
  'elizabeth',
  'veronica',
  'magreth',
  'margaret',
  'winfrida',
  'gloria',
  'hilda',
  'monica',
  'jackline',
  'jacqueline',
  'diana',
  'brenda',
  'alice',
  'anita',
]);

export function inferDefaultVoiceGender(leaderId?: string, fullName?: string): VoiceGender {
  const id = (leaderId || '').trim().toLowerCase();
  if (KNOWN_FEMALE_LEADER_IDS.has(id)) return 'female';
  const first = (fullName || '').trim().toLowerCase().split(/\s+/)[0] || '';
  if (KNOWN_FEMALE_FIRST_NAMES.has(first)) return 'female';
  return 'male';
}

export function getSavedVoiceGender(leaderId?: string): VoiceGender | null {
  if (typeof window === 'undefined' || !leaderId) return null;
  try {
    const val = window.localStorage.getItem(`${VOICE_GENDER_KEY_PREFIX}${leaderId}`);
    if (val === 'female' || val === 'male') return val;
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveVoiceGenderPreference(leaderId: string | undefined, gender: VoiceGender): void {
  if (typeof window === 'undefined' || !leaderId) return;
  try {
    window.localStorage.setItem(`${VOICE_GENDER_KEY_PREFIX}${leaderId}`, gender);
  } catch {
    // ignore storage errors
  }
}

export async function resolveLeaderVoiceGender(params: {
  leaderId?: string;
  fullName?: string;
}): Promise<VoiceGender> {
  const saved = getSavedVoiceGender(params.leaderId);
  if (saved) return saved;

  if (params.leaderId) {
    try {
      const snap = await getDoc(doc(db, 'publicLeaderPlaques', params.leaderId));
      if (snap.exists()) {
        const g = (snap.data() as { gender?: unknown }).gender;
        if (g === 'female' || g === 'male') {
          return g;
        }
      }
    } catch {
      // fall through to default inference
    }
  }

  return inferDefaultVoiceGender(params.leaderId, params.fullName);
}

export function voicePersonaForGender(gender: VoiceGender): VoicePersona {
  return gender === 'female' ? 'Kore' : 'Charon';
}

export interface AiQaTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiQaResult {
  answer: string;
  steps: string[];
  suggestedTab?: NavTab;
  suggestedTabLabel?: string;
  action?: UdosoAiAction;
  needsClarification?: boolean;
  clarificationQuestion?: string;
  usedLocalFallback?: boolean;
}

export interface AiReportDraftResult {
  tukio: string;
  utekelezaji: string;
  hatuaStatus: string;
  hatua: string;
  clarificationQuestion?: string;
  usedLocalFallback?: boolean;
}

export interface AiAnnouncementDraftResult {
  title: string;
  paragraphs: string[];
  clarificationQuestion?: string;
  usedLocalFallback?: boolean;
}

export interface AiQuickAnnouncementDraftResult {
  title: string;
  paragraphs: string[];
  instructionsAndDeadlines: string;
  clarificationQuestion?: string;
  usedLocalFallback?: boolean;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  body: Record<string, unknown>,
  timeoutMs = 15000,
): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function askUdosoAiQa(params: {
  question: string;
  history?: AiQaTurn[];
  voiceGender: VoiceGender;
  language?: AiLanguageMode;
  leaderName: string;
  leaderTitle: string;
  officeName: string;
  activeTab: string;
  training: AiTrainingFields;
  apiBaseUrl?: string;
}): Promise<AiQaResult> {
  const apiBase = resolveVoiceApiBaseUrl(params.apiBaseUrl);
  const language: AiLanguageMode = params.language || 'auto';
  if (apiBase !== null && !isVoiceBackendInCooldown(apiBase)) {
    const remote = await fetchJsonWithTimeout<AiQaResult>(
      `${apiBase}/api/ai/assistant`,
      {
        mode: 'qa',
        prompt: params.question.slice(0, 700),
        history: (params.history || []).slice(-6),
        voiceGender: params.voiceGender,
        language,
        leaderName: params.leaderName,
        leaderTitle: params.leaderTitle,
        officeName: params.officeName,
        activeTab: params.activeTab,
        adminRules: buildCompactAiRulesSummary(params.training, 'qa'),
      },
      7500,
    );
    if (remote?.answer) {
      clearVoiceBackendUnreachable();
      return {
        answer: remote.answer,
        steps: Array.isArray(remote.steps) ? remote.steps : [],
        suggestedTab: remote.suggestedTab,
        suggestedTabLabel: remote.suggestedTabLabel,
        action: remote.action,
        needsClarification: Boolean(remote.needsClarification),
        clarificationQuestion:
          typeof remote.clarificationQuestion === 'string' && remote.clarificationQuestion.trim()
            ? remote.clarificationQuestion.trim()
            : undefined,
        usedLocalFallback: false,
      };
    }
    if (apiBase) {
      markVoiceBackendUnreachable(apiBase);
    }
  }
  const local = answerSystemQuestionLocally(
    params.question,
    language,
    params.leaderName,
    params.officeName,
  );
  return { ...local, usedLocalFallback: true };
}

export async function draftReportWithUdosoAi(params: {
  description: string;
  dateLabel: string;
  leaderName: string;
  leaderTitle: string;
  officeName: string;
  training: AiTrainingFields;
  apiBaseUrl?: string;
}): Promise<AiReportDraftResult> {
  const apiBase = resolveVoiceApiBaseUrl(params.apiBaseUrl);
  if (apiBase !== null) {
    const remote = await fetchJsonWithTimeout<AiReportDraftResult>(
      `${apiBase}/api/ai/assistant`,
      {
        mode: 'report',
        prompt: params.description.slice(0, 2200),
        dateLabel: params.dateLabel,
        leaderName: params.leaderName,
        leaderTitle: params.leaderTitle,
        officeName: params.officeName,
        adminRules: buildCompactAiRulesSummary(params.training, 'report'),
      },
      18000,
    );
    if (remote?.tukio && remote?.utekelezaji) {
      return { ...remote, usedLocalFallback: false };
    }
  }
  return {
    ...buildLocalReportDraft(params.description, params.officeName),
    usedLocalFallback: true,
  };
}

export async function draftAnnouncementWithUdosoAi(params: {
  instruction: string;
  docType: 'tangazo' | 'barua';
  leaderName: string;
  leaderTitle: string;
  officeName: string;
  training: AiTrainingFields;
  apiBaseUrl?: string;
}): Promise<AiAnnouncementDraftResult> {
  const apiBase = resolveVoiceApiBaseUrl(params.apiBaseUrl);
  if (apiBase !== null) {
    const remote = await fetchJsonWithTimeout<AiAnnouncementDraftResult>(
      `${apiBase}/api/ai/assistant`,
      {
        mode: 'announcement',
        docType: params.docType,
        prompt: params.instruction.slice(0, 2200),
        leaderName: params.leaderName,
        leaderTitle: params.leaderTitle,
        officeName: params.officeName,
        adminRules: buildCompactAiRulesSummary(params.training, 'announcement'),
      },
      18000,
    );
    if (remote?.title && Array.isArray(remote.paragraphs) && remote.paragraphs.length > 0) {
      return { ...remote, usedLocalFallback: false };
    }
  }
  return {
    ...buildLocalAnnouncementDraft({
      instruction: params.instruction,
      docType: params.docType,
      officeName: params.officeName,
    }),
    usedLocalFallback: true,
  };
}

export async function draftQuickAnnouncementWithUdosoAi(params: {
  instruction: string;
  officeLabel: string;
  dateFormatted: string;
  leaderName: string;
  leaderTitle: string;
  training: AiTrainingFields;
  apiBaseUrl?: string;
}): Promise<AiQuickAnnouncementDraftResult> {
  const apiBase = resolveVoiceApiBaseUrl(params.apiBaseUrl);
  if (apiBase !== null) {
    const remote = await fetchJsonWithTimeout<AiQuickAnnouncementDraftResult>(
      `${apiBase}/api/ai/assistant`,
      {
        mode: 'quick_announcement',
        prompt: params.instruction.slice(0, 2400),
        dateLabel: params.dateFormatted,
        leaderName: params.leaderName,
        leaderTitle: params.leaderTitle,
        officeName: params.officeLabel,
        adminRules: buildCompactAiRulesSummary(params.training, 'announcement'),
      },
      15000,
    );
    if (remote?.title && Array.isArray(remote.paragraphs) && remote.paragraphs.length > 0) {
      return {
        title: remote.title,
        paragraphs: remote.paragraphs,
        instructionsAndDeadlines: remote.instructionsAndDeadlines || '',
        clarificationQuestion: remote.clarificationQuestion,
        usedLocalFallback: false,
      };
    }
  }
  const local = buildLocalAnnouncementDraft({
    instruction: params.instruction,
    docType: 'tangazo',
    officeName: params.officeLabel,
  });
  return {
    title: local.title,
    paragraphs: local.paragraphs,
    instructionsAndDeadlines: '',
    usedLocalFallback: true,
  };
}

export async function transcribeShortAudio(params: {
  audioBlob: Blob;
  language?: AiLanguageMode;
  apiBaseUrl?: string;
}): Promise<string | null> {
  const apiBase = resolveVoiceApiBaseUrl(params.apiBaseUrl);
  if (apiBase === null) return null;
  try {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = typeof reader.result === 'string' ? reader.result : '';
        const idx = str.indexOf(',');
        resolve(idx >= 0 ? str.slice(idx + 1) : str);
      };
      reader.onerror = () => reject(new Error('read_error'));
      reader.readAsDataURL(params.audioBlob);
    });
    const res = await fetchJsonWithTimeout<{ text?: string }>(
      `${apiBase}/api/ai/transcribe`,
      {
        audioBase64: base64,
        mimeType: params.audioBlob.type || 'audio/webm',
        language: params.language || 'auto',
      },
      10000,
    );
    return res?.text?.trim() || null;
  } catch {
    return null;
  }
}

const studioAiVoicePlayer = new SwahiliVoicePlayer();

function splitTextForFastVoiceStreaming(text: string): string[] {
  const clean = text.replace(/[*#`_~]/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?]+[.!?]*/g) || [clean];
  const chunks: string[] = [];
  let buf = '';
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    if (buf && buf.length + s.length + 1 > 340) {
      chunks.push(buf);
      buf = s;
    } else {
      buf = buf ? `${buf} ${s}` : s;
    }
  }
  if (buf) chunks.push(buf);
  return chunks.slice(0, 6);
}

export async function speakWithStudioAiVoice(params: {
  text: string;
  gender: VoiceGender;
  apiBaseUrl?: string;
  onStatusChange?: (status: 'idle' | 'loading' | 'playing' | 'error') => void;
}): Promise<void> {
  stopStudioAiVoice();
  const cleanText = params.text.replace(/[*#`_~]/g, '').trim();
  if (!cleanText) {
    params.onStatusChange?.('idle');
    return;
  }

  const voiceName = voicePersonaForGender(params.gender);
  const styleHint =
    params.gender === 'female'
      ? 'Maintain one exact steady, clear, medium-pitch professional Tanzanian female executive voice — no pitch drift, no breathiness, consistent volume and calm even pace.'
      : 'Maintain one exact steady, clear, medium-pitch professional Tanzanian male executive voice — never heavy booming bass, no pitch drift, consistent volume and calm even pace.';

  const apiBase = resolveVoiceApiBaseUrl(params.apiBaseUrl);
  if (apiBase !== null) {
    const parts = splitTextForFastVoiceStreaming(cleanText);
    const segments = parts.map((text, idx) => ({
      id: `ai_live_${Date.now()}_${idx}`,
      text,
      styleHint,
      pauseAfterMs: idx < parts.length - 1 ? 140 : 0,
    }));

    let fellBack = false;
    await studioAiVoicePlayer.playSequence({
      segments,
      voiceName,
      playbackRate: 1,
      voiceApiBaseUrl: params.apiBaseUrl,
      onStatusChange: (status: VoicePlaybackStatus) => {
        if (status === 'loading') {
          params.onStatusChange?.('loading');
        } else if (status === 'playing') {
          params.onStatusChange?.('playing');
        } else if (status === 'idle') {
          params.onStatusChange?.('idle');
        } else if (status === 'error' && !fellBack) {
          fellBack = true;
          const ok = speakBrowserFallbackSwahili(cleanText, params.gender, () => {
            params.onStatusChange?.('idle');
          });
          params.onStatusChange?.(ok ? 'playing' : 'error');
        }
      },
      onEnded: () => {
        if (!fellBack) params.onStatusChange?.('idle');
      },
    });
    return;
  }

  const ok = speakBrowserFallbackSwahili(cleanText, params.gender, () => {
    params.onStatusChange?.('idle');
  });
  params.onStatusChange?.(ok ? 'playing' : 'error');
}

export function stopStudioAiVoice(): void {
  try {
    studioAiVoicePlayer.stop(true);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function speakBrowserFallbackSwahili(
  text: string,
  gender: VoiceGender,
  onDone?: () => void,
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    const voices = window.speechSynthesis.getVoices();
    const swVoice = voices.find((v) => {
      const lang = v.lang.toLowerCase();
      return lang === 'sw-tz' || lang === 'sw-ke' || lang.startsWith('sw');
    });
    // CRITICAL: NEVER let an English (en-US / en-GB) browser voice read Kiswahili aloud!
    // That produces broken "Kiswahili cha Mwingereza". Only speak locally if a real Swahili voice exists.
    if (!swVoice) {
      return false;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = swVoice.lang || 'sw-TZ';
    utter.voice = swVoice;
    utter.rate = 0.98;
    utter.pitch = gender === 'female' ? 1.02 : 0.96;
    utter.onend = () => onDone?.();
    utter.onerror = () => onDone?.();
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}
