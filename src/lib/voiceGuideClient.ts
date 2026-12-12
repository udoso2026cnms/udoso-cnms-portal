import type { SpeechSegment } from '../data/voiceGuideScripts';

export type VoicePersona = 'Charon' | 'Kore' | 'Puck' | 'Zephyr';
export type VoicePlaybackStatus = 'idle' | 'loading' | 'playing' | 'pausing' | 'paused' | 'error';

export interface VoiceSequencePlayOptions {
  segments: SpeechSegment[];
  voiceName: VoicePersona;
  playbackRate?: number;
  onStatusChange?: (status: VoicePlaybackStatus, detail?: string) => void;
  onSegmentChange?: (segmentIndex: number, totalSegments: number) => void;
  onEnded?: () => void;
}

const CLIENT_PCM_SAMPLE_RATE = 24000;
const MAX_CLIENT_CACHE = 80;
const clientPcmCache = new Map<string, Float32Array>();

function getCachedFloatPcm(key: string): Float32Array | null {
  const hit = clientPcmCache.get(key);
  if (!hit) return null;
  clientPcmCache.delete(key);
  clientPcmCache.set(key, hit);
  return hit;
}

function setCachedFloatPcm(key: string, samples: Float32Array): void {
  if (samples.length === 0) return;
  if (clientPcmCache.has(key)) {
    clientPcmCache.delete(key);
  } else if (clientPcmCache.size >= MAX_CLIENT_CACHE) {
    const oldest = clientPcmCache.keys().next().value;
    if (oldest) clientPcmCache.delete(oldest);
  }
  clientPcmCache.set(key, samples);
}

function pcm16BytesToFloat32(bytes: Uint8Array): Float32Array {
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  for (let i = 0; i < sampleCount; i += 1) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

function concatFloat32Arrays(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const merged = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Ctor || null;
}

export class SwahiliVoicePlayer {
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private activeToken = 0;
  private abortController: AbortController | null = null;
  private prefetchControllers = new Set<AbortController>();
  private pauseTimeoutId: number | null = null;

  private isPaused = false;
  private pauseWaiters: Array<() => void> = [];
  private currentOptions: VoiceSequencePlayOptions | null = null;
  private currentPlaybackRate = 0.95;

  public unlockAudioContextSync(): AudioContext | null {
    const Ctor = getAudioContextClass();
    if (!Ctor) return null;
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new Ctor();
      this.masterGain = this.audioCtx.createGain();
      this.masterGain.gain.value = 1;
      this.masterGain.connect(this.audioCtx.destination);
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public async playSequence(options: VoiceSequencePlayOptions): Promise<void> {
    this.stop(true);
    const token = ++this.activeToken;
    this.currentOptions = options;
    this.currentPlaybackRate = options.playbackRate ?? 0.95;
    this.isPaused = false;

    const cleanSegments = options.segments
      .map((s) => ({
        ...s,
        text: s.text.trim(),
      }))
      .filter((s) => s.text.length > 0);

    if (cleanSegments.length === 0) {
      options.onStatusChange?.('idle');
      options.onEnded?.();
      return;
    }

    const ctx = this.unlockAudioContextSync();
    if (!ctx || !this.masterGain) {
      options.onStatusChange?.('error', 'Kivinjari hiki hakiauni mfumo wa sauti wa Web Audio.');
      return;
    }

    for (let idx = 0; idx < cleanSegments.length; idx += 1) {
      if (token !== this.activeToken) return;
      await this.waitIfPaused(token);
      if (token !== this.activeToken) return;

      const seg = cleanSegments[idx];
      options.onSegmentChange?.(idx, cleanSegments.length);

      // Quietly warm up next segment in background so pause between parts stays clean & exact
      const nextSeg = cleanSegments[idx + 1];
      if (nextSeg) {
        void this.prefetchSegment(nextSeg, options.voiceName);
      }

      const playedOk = await this.playSingleSegment(token, ctx, seg, options);
      if (!playedOk || token !== this.activeToken) return;

      if (idx + 1 < cleanSegments.length && seg.pauseAfterMs > 0) {
        options.onStatusChange?.('pausing');
        const completedPause = await this.sleepRespectingPause(token, seg.pauseAfterMs);
        if (!completedPause || token !== this.activeToken) return;
      }
    }

    if (token === this.activeToken) {
      options.onStatusChange?.('idle');
      options.onEnded?.();
    }
  }

  private async prefetchSegment(seg: SpeechSegment, voiceName: VoicePersona): Promise<void> {
    const cacheKey = `${voiceName}::${seg.styleHint || ''}::${seg.text}`;
    if (getCachedFloatPcm(cacheKey)) return;

    const ctrl = new AbortController();
    this.prefetchControllers.add(ctrl);
    try {
      const res = await fetch('/api/voice-guide/speak-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: seg.text,
          voiceName,
          styleHint: seg.styleHint || '',
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) return;
      const arrBuf = await res.arrayBuffer();
      const samples = pcm16BytesToFloat32(new Uint8Array(arrBuf));
      if (samples.length > 0) {
        setCachedFloatPcm(cacheKey, samples);
      }
    } catch {
      // background prefetch best-effort only
    } finally {
      this.prefetchControllers.delete(ctrl);
    }
  }

  private async playSingleSegment(
    token: number,
    ctx: AudioContext,
    seg: SpeechSegment,
    options: VoiceSequencePlayOptions,
  ): Promise<boolean> {
    const cacheKey = `${options.voiceName}::${seg.styleHint || ''}::${seg.text}`;
    const cachedSamples = getCachedFloatPcm(cacheKey);

    if (cachedSamples) {
      options.onStatusChange?.('playing');
      return this.playFloatArrayBuffer(token, ctx, cachedSamples);
    }

    options.onStatusChange?.('loading');
    const ctrl = new AbortController();
    this.abortController = ctrl;

    try {
      const res = await fetch('/api/voice-guide/speak-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: seg.text,
          voiceName: options.voiceName,
          styleHint: seg.styleHint || '',
        }),
        signal: ctrl.signal,
      });

      if (token !== this.activeToken) return false;

      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        options.onStatusChange?.(
          'error',
          errJson?.error || 'Imeshindwa kupakua sauti ya Studio kwa sasa.',
        );
        return false;
      }

      if (!res.body) {
        const arrBuf = await res.arrayBuffer();
        if (token !== this.activeToken) return false;
        const samples = pcm16BytesToFloat32(new Uint8Array(arrBuf));
        if (samples.length === 0) {
          options.onStatusChange?.('error', 'Faili la sauti halina sauti.');
          return false;
        }
        setCachedFloatPcm(cacheKey, samples);
        options.onStatusChange?.('playing');
        return this.playFloatArrayBuffer(token, ctx, samples);
      }

      const reader = res.body.getReader();
      const collectedChunks: Float32Array[] = [];
      let leftoverByte: number | null = null;
      let pendingFloatChunks: Float32Array[] = [];
      let pendingSamplesCount = 0;
      let nextPlayTime = ctx.currentTime + 0.04;
      let startedPlaying = false;
      let lastScheduledSource: AudioBufferSourceNode | null = null;

      const flushPendingToAudio = (force = false) => {
        if (token !== this.activeToken || !this.masterGain) return;
        const minSamples = force ? 1 : 2200; // ~90ms prebuffer for smooth glitch-free stream
        if (pendingSamplesCount < minSamples) return;

        const samples = concatFloat32Arrays(pendingFloatChunks);
        pendingFloatChunks = [];
        pendingSamplesCount = 0;
        if (samples.length === 0) return;

        const audioBuffer = ctx.createBuffer(1, samples.length, CLIENT_PCM_SAMPLE_RATE);
        audioBuffer.copyToChannel(new Float32Array(samples), 0);

        const rate = Math.max(0.75, Math.min(1.25, this.currentPlaybackRate));
        const src = ctx.createBufferSource();
        src.buffer = audioBuffer;
        src.playbackRate.value = rate;
        src.connect(this.masterGain);

        const now = ctx.currentTime;
        if (nextPlayTime < now + 0.02) {
          nextPlayTime = now + 0.03;
        }

        src.start(nextPlayTime);
        nextPlayTime += audioBuffer.duration / rate;
        this.activeSources.add(src);
        lastScheduledSource = src;

        src.onended = () => {
          this.activeSources.delete(src);
        };

        if (!startedPlaying) {
          startedPlaying = true;
          options.onStatusChange?.('playing');
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (token !== this.activeToken) {
          try {
            await reader.cancel();
          } catch {
            // ignore
          }
          return false;
        }

        if (done) break;
        if (!value || value.byteLength === 0) continue;

        let alignedBytes: Uint8Array;
        if (leftoverByte !== null) {
          alignedBytes = new Uint8Array(value.byteLength + 1);
          alignedBytes[0] = leftoverByte;
          alignedBytes.set(value, 1);
          leftoverByte = null;
        } else {
          alignedBytes = value;
        }

        if (alignedBytes.byteLength % 2 === 1) {
          leftoverByte = alignedBytes[alignedBytes.byteLength - 1];
          alignedBytes = alignedBytes.subarray(0, alignedBytes.byteLength - 1);
        }

        if (alignedBytes.byteLength >= 2) {
          const floatChunk = pcm16BytesToFloat32(alignedBytes);
          collectedChunks.push(floatChunk);
          pendingFloatChunks.push(floatChunk);
          pendingSamplesCount += floatChunk.length;
          flushPendingToAudio(false);
        }
      }

      flushPendingToAudio(true);

      const fullPcm = concatFloat32Arrays(collectedChunks);
      if (fullPcm.length > 0) {
        setCachedFloatPcm(cacheKey, fullPcm);
      }

      if (!startedPlaying || !lastScheduledSource) {
        options.onStatusChange?.('error', 'Huduma ya sauti haikurudisha sauti kwa sasa.');
        return false;
      }

      await new Promise<void>((resolve) => {
        const target = lastScheduledSource as AudioBufferSourceNode;
        const prevOnEnded = target.onended;
        target.onended = (ev) => {
          prevOnEnded?.call(target, ev);
          resolve();
        };
        // Safety fallback timeout based on scheduled end time
        const remainMs = Math.max(150, (nextPlayTime - ctx.currentTime) * 1000 + 350);
        window.setTimeout(() => resolve(), remainMs);
      });

      return token === this.activeToken;
    } catch (err: unknown) {
      if (token !== this.activeToken) return false;
      if (err instanceof DOMException && err.name === 'AbortError') return false;
      options.onStatusChange?.(
        'error',
        'Hitilafu ya mtandao wakati wa kupakia sauti. Tafadhali jaribu tena.',
      );
      return false;
    }
  }

  private async playFloatArrayBuffer(
    token: number,
    ctx: AudioContext,
    samples: Float32Array,
  ): Promise<boolean> {
    if (!this.masterGain || token !== this.activeToken) return false;

    const audioBuffer = ctx.createBuffer(1, samples.length, CLIENT_PCM_SAMPLE_RATE);
    audioBuffer.copyToChannel(new Float32Array(samples), 0);

    const rate = Math.max(0.75, Math.min(1.25, this.currentPlaybackRate));
    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.playbackRate.value = rate;
    src.connect(this.masterGain);

    return new Promise<boolean>((resolve) => {
      if (token !== this.activeToken) {
        resolve(false);
        return;
      }
      this.activeSources.add(src);
      src.onended = () => {
        this.activeSources.delete(src);
        resolve(token === this.activeToken);
      };
      src.start(ctx.currentTime + 0.02);
    });
  }

  private waitIfPaused(token: number): Promise<void> {
    if (!this.isPaused || token !== this.activeToken) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.pauseWaiters.push(resolve);
    });
  }

  private sleepRespectingPause(token: number, ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      const start = Date.now();
      let elapsed = 0;

      const step = () => {
        if (token !== this.activeToken) {
          resolve(false);
          return;
        }
        if (this.isPaused) {
          void this.waitIfPaused(token).then(() => {
            if (token !== this.activeToken) {
              resolve(false);
              return;
            }
            const remaining = Math.max(0, ms - elapsed);
            this.pauseTimeoutId = window.setTimeout(() => resolve(token === this.activeToken), remaining);
          });
          return;
        }
        elapsed = Date.now() - start;
        if (elapsed >= ms) {
          resolve(true);
          return;
        }
        this.pauseTimeoutId = window.setTimeout(step, Math.min(180, ms - elapsed));
      };

      step();
    });
  }

  public pause(): void {
    if (this.isPaused) return;
    this.isPaused = true;
    if (this.pauseTimeoutId !== null) {
      window.clearTimeout(this.pauseTimeoutId);
      this.pauseTimeoutId = null;
    }
    if (this.audioCtx && this.audioCtx.state === 'running') {
      void this.audioCtx.suspend().catch(() => {});
    }
    this.currentOptions?.onStatusChange?.('paused');
  }

  public resume(): void {
    if (!this.isPaused) return;
    this.isPaused = false;
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    const waiters = this.pauseWaiters.splice(0, this.pauseWaiters.length);
    waiters.forEach((fn) => fn());
    this.currentOptions?.onStatusChange?.('playing');
  }

  public setPlaybackRate(rate: number): void {
    const safeRate = Math.max(0.75, Math.min(1.25, rate));
    this.currentPlaybackRate = safeRate;
    this.activeSources.forEach((src) => {
      try {
        src.playbackRate.value = safeRate;
      } catch {
        // ignore
      }
    });
  }

  public stop(silent = false): void {
    this.activeToken += 1;
    this.isPaused = false;
    const waiters = this.pauseWaiters.splice(0, this.pauseWaiters.length);
    waiters.forEach((fn) => fn());

    if (this.pauseTimeoutId !== null) {
      window.clearTimeout(this.pauseTimeoutId);
      this.pauseTimeoutId = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.prefetchControllers.forEach((ctrl) => ctrl.abort());
    this.prefetchControllers.clear();

    this.activeSources.forEach((src) => {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    });
    this.activeSources.clear();

    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    if (!silent) {
      this.currentOptions?.onStatusChange?.('idle');
    }
  }

  public dispose(): void {
    this.stop(true);
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.masterGain = null;
    }
  }
}

export async function askSwahiliGuideBot(params: {
  question: string;
  leaderName: string;
  leaderTitle: string;
  officeName: string;
  currentSection: string;
}): Promise<{ segments?: SpeechSegment[]; error?: string }> {
  try {
    const res = await fetch('/api/voice-guide/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => null)) as {
      segments?: SpeechSegment[];
      error?: string;
    } | null;

    if (!res.ok || !data?.segments || data.segments.length === 0) {
      return {
        error:
          data?.error ||
          'Msaidizi wa maswali hapatikani kwa sasa. Tumia sura za maelekezo ya sauti hapo juu.',
      };
    }
    return { segments: data.segments };
  } catch {
    return {
      error: 'Mtandao haujaweza kuwasiliana na seva ya msaidizi kwa sasa.',
    };
  }
}

export async function askSwahiliGuideBotByVoice(params: {
  audioBase64: string;
  mimeType: string;
  leaderName: string;
  leaderTitle: string;
  officeName: string;
  currentSection: string;
}): Promise<{ segments?: SpeechSegment[]; error?: string }> {
  try {
    const res = await fetch('/api/voice-guide/ask-voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => null)) as {
      segments?: SpeechSegment[];
      error?: string;
    } | null;

    if (!res.ok || !data?.segments || data.segments.length === 0) {
      return {
        error: data?.error || 'Sauti ya swali haikuweza kuchakatwa. Tafadhali jaribu tena.',
      };
    }
    return { segments: data.segments };
  } catch {
    return {
      error: 'Mtandao haujaweza kuwasiliana na seva ya sauti kwa sasa.',
    };
  }
}
