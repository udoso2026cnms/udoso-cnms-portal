export type VoicePersona = 'Charon' | 'Kore';
export type VoicePlaybackEngine = 'studio' | 'browser';
export type VoicePlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export interface VoiceGuidePlayOptions {
  text: string;
  voiceName: VoicePersona;
  playbackRate?: number;
  onStatusChange?: (status: VoicePlaybackStatus) => void;
  onEngineResolved?: (engine: VoicePlaybackEngine, note?: string) => void;
  onEnded?: () => void;
}

const audioBlobUrlCache = new Map<string, string>();

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

function splitTextForSpeechSynthesis(text: string): string[] {
  const sentences = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';
  for (const s of sentences) {
    if ((current + ' ' + s).trim().length > 210 && current.length > 0) {
      chunks.push(current.trim());
      current = s;
    } else {
      current = current ? `${current} ${s}` : s;
    }
  }
  if (current.trim()) {
    chunks.push(current.trim());
  }
  return chunks.length > 0 ? chunks : [text];
}

function pickSwahiliBrowserVoice(voiceName: VoicePersona): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const swVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('sw'));
  if (swVoices.length > 0) {
    if (voiceName === 'Kore') {
      const female = swVoices.find((v) => /female|kike|zuri|rehema|amina/i.test(v.name));
      if (female) return female;
    } else {
      const male = swVoices.find((v) => /male|kiume|daudi|rafiki/i.test(v.name));
      if (male) return male;
    }
    return swVoices[0];
  }

  return voices.find((v) => v.default) || voices[0] || null;
}

export class SwahiliVoicePlayer {
  private audioEl: HTMLAudioElement | null = null;
  private activeToken = 0;
  private usingBrowserSpeech = false;
  private currentOptions: VoiceGuidePlayOptions | null = null;
  private currentPlaybackRate = 1;

  public async play(options: VoiceGuidePlayOptions): Promise<void> {
    this.stop(true);
    const token = ++this.activeToken;
    this.currentOptions = options;
    this.currentPlaybackRate = options.playbackRate ?? 1;

    const cleanText = options.text.trim();
    if (!cleanText) return;

    // Pre-allocate HTMLAudioElement synchronously within user click turn for iOS/mobile playback
    const preparedAudio = typeof Audio !== 'undefined' ? new Audio() : null;
    if (preparedAudio) {
      preparedAudio.preload = 'auto';
      this.audioEl = preparedAudio;
    }

    options.onStatusChange?.('loading');

    const cacheKey = `${options.voiceName}::${cleanText}`;
    let blobUrl = audioBlobUrlCache.get(cacheKey);

    if (!blobUrl) {
      try {
        const res = await fetch('/api/voice-guide/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: cleanText,
            voiceName: options.voiceName,
          }),
        });

        if (token !== this.activeToken) return;

        if (res.ok) {
          const data = (await res.json()) as {
            audioBase64?: string;
            mimeType?: string;
          };
          if (data.audioBase64) {
            blobUrl = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
            audioBlobUrlCache.set(cacheKey, blobUrl);
          }
        } else {
          const errPayload = (await res.json().catch(() => null)) as {
            error?: string;
            code?: string;
          } | null;
          if (token !== this.activeToken) return;
          this.playViaBrowserSpeech(
            token,
            options,
            errPayload?.code === 'KEY_NOT_CONFIGURED'
              ? 'Sauti ya Kivinjari inatumika sasa.'
              : 'Sauti ya Studio haikujibu kwa sasa — inatumia Sauti ya Kivinjari.',
          );
          return;
        }
      } catch {
        if (token !== this.activeToken) return;
        this.playViaBrowserSpeech(
          token,
          options,
          'Inatumia Sauti ya Kivinjari kwa sababu seva ya sauti haikuweza kufikiwa.',
        );
        return;
      }
    }

    if (token !== this.activeToken) return;

    if (blobUrl && preparedAudio) {
      this.usingBrowserSpeech = false;
      const audio = preparedAudio;
      audio.src = blobUrl;
      audio.playbackRate = this.currentPlaybackRate;

      audio.onended = () => {
        if (token !== this.activeToken) return;
        options.onStatusChange?.('idle');
        options.onEnded?.();
      };

      audio.onerror = () => {
        if (token !== this.activeToken) return;
        this.playViaBrowserSpeech(
          token,
          options,
          'Faili la sauti limeshindwa kucheza — inatumia Sauti ya Kivinjari.',
        );
      };

      try {
        options.onEngineResolved?.('studio');
        await audio.play();
        if (token !== this.activeToken) {
          audio.pause();
          return;
        }
        options.onStatusChange?.('playing');
        return;
      } catch {
        if (token !== this.activeToken) return;
        this.playViaBrowserSpeech(
          token,
          options,
          'Imeshindwa kuanzisha sauti ya Studio — inatumia Sauti ya Kivinjari.',
        );
        return;
      }
    }

    this.playViaBrowserSpeech(token, options, 'Sauti ya Kivinjari inatumika.');
  }

  private playViaBrowserSpeech(
    token: number,
    options: VoiceGuidePlayOptions,
    notice: string,
  ): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      options.onEngineResolved?.('browser', 'Kivinjari hiki hakiauni sauti ya moja kwa moja.');
      options.onStatusChange?.('error');
      return;
    }

    this.usingBrowserSpeech = true;
    options.onEngineResolved?.('browser', notice);
    window.speechSynthesis.cancel();

    const chunks = splitTextForSpeechSynthesis(options.text);
    const chosenVoice = pickSwahiliBrowserVoice(options.voiceName);
    let idx = 0;

    const speakNextChunk = () => {
      if (token !== this.activeToken) return;
      if (idx >= chunks.length) {
        options.onStatusChange?.('idle');
        options.onEnded?.();
        return;
      }

      const utter = new SpeechSynthesisUtterance(chunks[idx]);
      utter.lang = chosenVoice?.lang || 'sw-TZ';
      if (chosenVoice) utter.voice = chosenVoice;
      utter.rate = Math.max(0.75, Math.min(1.25, this.currentPlaybackRate * 0.96));
      utter.pitch = options.voiceName === 'Kore' ? 1.06 : 0.95;

      utter.onstart = () => {
        if (token === this.activeToken) {
          options.onStatusChange?.('playing');
        }
      };
      utter.onend = () => {
        if (token !== this.activeToken) return;
        idx += 1;
        speakNextChunk();
      };
      utter.onerror = () => {
        if (token !== this.activeToken) return;
        options.onStatusChange?.('error');
      };

      window.speechSynthesis.speak(utter);
    };

    speakNextChunk();
  }

  public pause(): void {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
      this.currentOptions?.onStatusChange?.('paused');
      return;
    }
    if (this.usingBrowserSpeech && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.pause();
      this.currentOptions?.onStatusChange?.('paused');
    }
  }

  public resume(): void {
    if (this.audioEl && this.audioEl.paused) {
      void this.audioEl.play().catch(() => {});
      this.currentOptions?.onStatusChange?.('playing');
      return;
    }
    if (this.usingBrowserSpeech && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.resume();
      this.currentOptions?.onStatusChange?.('playing');
    }
  }

  public setPlaybackRate(rate: number): void {
    this.currentPlaybackRate = rate;
    if (this.audioEl) {
      this.audioEl.playbackRate = rate;
    }
  }

  public stop(silent = false): void {
    this.activeToken += 1;
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.onended = null;
      this.audioEl.onerror = null;
      this.audioEl = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.usingBrowserSpeech = false;
    if (!silent) {
      this.currentOptions?.onStatusChange?.('idle');
    }
  }
}

export async function askSwahiliGuideBot(params: {
  question: string;
  leaderName: string;
  leaderTitle: string;
  officeName: string;
  currentSection: string;
}): Promise<{ answer?: string; error?: string }> {
  try {
    const res = await fetch('/api/voice-guide/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => null)) as {
      answer?: string;
      error?: string;
    } | null;

    if (!res.ok || !data?.answer) {
      return {
        error:
          data?.error ||
          'Msaidizi wa maswali hapatikani kwa sasa. Tumia sura za maelekezo ya sauti hapo juu.',
      };
    }
    return { answer: data.answer };
  } catch {
    return {
      error: 'Mtandao haujaweza kuwasiliana na seva ya msaidizi kwa sasa.',
    };
  }
}
