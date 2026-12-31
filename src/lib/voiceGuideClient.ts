import type { SpeechSegment } from '../data/voiceGuideScripts';
import { matchStaticSwahiliQaTopic } from '../data/voiceQaKnowledge';

export type VoicePersona = 'Charon' | 'Kore' | 'Puck' | 'Zephyr';
export type VoicePlaybackStatus = 'idle' | 'loading' | 'playing' | 'pausing' | 'paused' | 'error';

export interface VoiceSequencePlayOptions {
  segments: SpeechSegment[];
  voiceName: VoicePersona;
  playbackRate?: number;
  voiceApiBaseUrl?: string;
  onStatusChange?: (status: VoicePlaybackStatus, detail?: string) => void;
  onSegmentChange?: (segmentIndex: number, totalSegments: number) => void;
  onEnded?: () => void;
}

interface CachedAudioSamples {
  samples: Float32Array;
  sampleRate: number;
}

const STREAM_PCM_SAMPLE_RATE = 24000;
const MAX_CLIENT_CACHE = 96;
const clientAudioCache = new Map<string, CachedAudioSamples>();

const STATIC_HOST_RE = /\.(github\.io|gitlab\.io|netlify\.app|pages\.dev)$/i;
export const DEFAULT_LIVE_AI_BACKEND_URL =
  'https://ais-pre-xdxuiduw6wwkialdfxbnyn-231362587335.europe-west2.run.app';

let lastBackendFailAtMs = 0;
let lastBackendFailUrl = '';
const BACKEND_COOLDOWN_MS = 45000;

export function markVoiceBackendUnreachable(baseUrl: string): void {
  if (!baseUrl) return;
  lastBackendFailUrl = baseUrl;
  lastBackendFailAtMs = Date.now();
}

export function clearVoiceBackendUnreachable(): void {
  lastBackendFailUrl = '';
  lastBackendFailAtMs = 0;
}

export function isVoiceBackendInCooldown(baseUrl: string | null): boolean {
  if (!baseUrl || lastBackendFailUrl !== baseUrl) return false;
  return Date.now() - lastBackendFailAtMs < BACKEND_COOLDOWN_MS;
}

export function normalizeVoiceApiBaseUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const basePath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${basePath}`;
  } catch {
    return null;
  }
}

export function resolveVoiceApiBaseUrl(configuredApiBaseUrl?: string): string | null {
  const fromBranding = normalizeVoiceApiBaseUrl(configuredApiBaseUrl);
  if (fromBranding) return fromBranding;

  const envObj =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      : undefined;
  const fromEnv = normalizeVoiceApiBaseUrl(envObj?.VITE_VOICE_API_URL);
  if (fromEnv) return fromEnv;

  if (typeof window !== 'undefined' && window.location) {
    if (window.location.protocol === 'file:' || STATIC_HOST_RE.test(window.location.hostname)) {
      return DEFAULT_LIVE_AI_BACKEND_URL;
    }
    return '';
  }

  return '';
}

export function resolveVoiceWsUrl(configuredApiBaseUrl: string | undefined, wsPath: string): string {
  const apiBase = resolveVoiceApiBaseUrl(configuredApiBaseUrl);
  const cleanPath = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  if (apiBase && /^https?:\/\//i.test(apiBase)) {
    const url = new URL(apiBase);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.pathname = `${url.pathname.replace(/\/+$/, '')}${cleanPath}`;
    return url.toString();
  }
  if (typeof window !== 'undefined' && window.location) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}${cleanPath}`;
  }
  return `ws://localhost:3000${cleanPath}`;
}

function buildStaticClipUrl(voiceName: VoicePersona, staticAudioKey: string): string {
  const cleanKey = staticAudioKey.replace(/[^a-zA-Z0-9_-]/g, '');
  const relPath = `voice-guide/${voiceName}/${cleanKey}.mp3`;
  if (typeof window !== 'undefined' && window.location) {
    try {
      const origin = window.location.origin;
      let dirPath = window.location.pathname || '/';
      if (!dirPath.endsWith('/')) {
        const lastSeg = dirPath.split('/').pop() || '';
        if (lastSeg.includes('.')) {
          dirPath = dirPath.slice(0, dirPath.lastIndexOf('/') + 1);
        } else {
          dirPath = `${dirPath}/`;
        }
      }
      return `${origin}${dirPath}${relPath}`;
    } catch {
      return `./${relPath}`;
    }
  }
  return `./${relPath}`;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = window.atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

const loadedVoicePackPromises: Partial<Record<'Charon' | 'Kore', Promise<Record<string, string>>>> = {};

function loadBundledVoicePack(voice: 'Charon' | 'Kore'): Promise<Record<string, string>> {
  if (!loadedVoicePackPromises[voice]) {
    loadedVoicePackPromises[voice] =
      voice === 'Kore'
        ? import('../data/voicePackKore').then((m) => m.VOICE_PACK_KORE)
        : import('../data/voicePackCharon').then((m) => m.VOICE_PACK_CHARON);
  }
  return loadedVoicePackPromises[voice] as Promise<Record<string, string>>;
}

function getCachedAudio(key: string): CachedAudioSamples | null {
  const hit = clientAudioCache.get(key);
  if (!hit) return null;
  clientAudioCache.delete(key);
  clientAudioCache.set(key, hit);
  return hit;
}

function setCachedAudio(key: string, entry: CachedAudioSamples): void {
  if (entry.samples.length === 0) return;
  if (clientAudioCache.has(key)) {
    clientAudioCache.delete(key);
  } else if (clientAudioCache.size >= MAX_CLIENT_CACHE) {
    const oldest = clientAudioCache.keys().next().value;
    if (oldest) clientAudioCache.delete(oldest);
  }
  clientAudioCache.set(key, entry);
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
      this.masterGain.gain.value = 1.05;
      // Studio broadcast voice stabilizer to eliminate bass booms and volume drift
      const hp = this.audioCtx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 95;
      hp.Q.value = 0.707;
      const ls = this.audioCtx.createBiquadFilter();
      ls.type = 'lowshelf';
      ls.frequency.value = 220;
      ls.gain.value = -3;
      const eq = this.audioCtx.createBiquadFilter();
      eq.type = 'peaking';
      eq.frequency.value = 2600;
      eq.Q.value = 1.0;
      eq.gain.value = 1.8;
      const comp = this.audioCtx.createDynamicsCompressor();
      comp.threshold.value = -20;
      comp.knee.value = 12;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.12;
      this.masterGain.connect(hp);
      hp.connect(ls);
      ls.connect(eq);
      eq.connect(comp);
      comp.connect(this.audioCtx.destination);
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

    const apiBase = resolveVoiceApiBaseUrl(options.voiceApiBaseUrl);

    for (let idx = 0; idx < cleanSegments.length; idx += 1) {
      if (token !== this.activeToken) return;
      await this.waitIfPaused(token);
      if (token !== this.activeToken) return;

      const seg = cleanSegments[idx];
      options.onSegmentChange?.(idx, cleanSegments.length);

      const nextSeg = cleanSegments[idx + 1];
      if (nextSeg) {
        void this.prefetchSegment(ctx, nextSeg, options.voiceName, apiBase);
      }

      const playedOk = await this.playSingleSegment(token, ctx, seg, options, apiBase);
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

  private buildCacheKey(seg: SpeechSegment, voiceName: VoicePersona): string {
    return `${voiceName}::${seg.staticAudioKey || ''}::${seg.styleHint || ''}::${seg.text}`;
  }

  private async fetchStaticAudioSamples(
    ctx: AudioContext,
    voiceName: VoicePersona,
    staticKey: string,
    signal?: AbortSignal,
  ): Promise<CachedAudioSamples | null> {
    // STRICT gender lock: NEVER fall back from Female (Kore) to Male (Charon) or vice versa!
    const bundledCandidates: Array<'Charon' | 'Kore'> =
      voiceName === 'Kore' || voiceName === 'Zephyr' ? ['Kore'] : ['Charon'];

    for (const packVoice of bundledCandidates) {
      try {
        const pack = await loadBundledVoicePack(packVoice);
        if (signal?.aborted) return null;
        const b64 = pack[staticKey];
        if (!b64) continue;
        const rawBuf = base64ToArrayBuffer(b64);
        if (rawBuf.byteLength < 400) continue;
        const decoded = await ctx.decodeAudioData(rawBuf);
        const channel = decoded.getChannelData(0);
        if (channel.length === 0) continue;
        return {
          samples: new Float32Array(channel),
          sampleRate: decoded.sampleRate,
        };
      } catch {
        // try next voice pack or HTTP fallback
      }
    }

    const candidateVoices: VoicePersona[] =
      voiceName === 'Puck'
        ? ['Puck', 'Charon']
        : voiceName === 'Zephyr'
          ? ['Zephyr', 'Kore']
          : voiceName === 'Kore'
            ? ['Kore']
            : ['Charon'];

    for (const candidate of candidateVoices) {
      try {
        const url = buildStaticClipUrl(candidate, staticKey);
        const res = await fetch(url, { signal });
        if (!res.ok) continue;
        const ctype = res.headers.get('content-type') || '';
        if (ctype.includes('text/html')) continue;
        const buf = await res.arrayBuffer();
        if (buf.byteLength < 400) continue;
        const decoded = await ctx.decodeAudioData(buf.slice(0));
        const channel = decoded.getChannelData(0);
        if (channel.length === 0) continue;
        return {
          samples: new Float32Array(channel),
          sampleRate: decoded.sampleRate,
        };
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return null;
      }
    }
    return null;
  }

  private async prefetchSegment(
    ctx: AudioContext,
    seg: SpeechSegment,
    voiceName: VoicePersona,
    apiBase: string | null,
  ): Promise<void> {
    const cacheKey = this.buildCacheKey(seg, voiceName);
    if (getCachedAudio(cacheKey)) return;

    const ctrl = new AbortController();
    this.prefetchControllers.add(ctrl);
    try {
      if (seg.staticAudioKey) {
        const staticEntry = await this.fetchStaticAudioSamples(
          ctx,
          voiceName,
          seg.staticAudioKey,
          ctrl.signal,
        );
        if (staticEntry) {
          setCachedAudio(cacheKey, staticEntry);
          return;
        }
      }

      if (apiBase !== null) {
        const res = await fetch(`${apiBase}/api/voice-guide/speak-stream`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: seg.text,
            voiceName,
            styleHint: seg.styleHint || '',
          }),
          signal: ctrl.signal,
        });
        if (res.ok) {
          const arrBuf = await res.arrayBuffer();
          const samples = pcm16BytesToFloat32(new Uint8Array(arrBuf));
          if (samples.length > 0) {
            setCachedAudio(cacheKey, { samples, sampleRate: STREAM_PCM_SAMPLE_RATE });
          }
        }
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
    apiBase: string | null,
  ): Promise<boolean> {
    const cacheKey = this.buildCacheKey(seg, options.voiceName);
    const cached = getCachedAudio(cacheKey);

    if (cached) {
      options.onStatusChange?.('playing');
      return this.playFloatArrayBuffer(token, ctx, cached);
    }

    options.onStatusChange?.('loading');
    const ctrl = new AbortController();
    this.abortController = ctrl;

    const tryStaticClip = async (): Promise<boolean | null> => {
      if (!seg.staticAudioKey || token !== this.activeToken) return null;
      const staticEntry = await this.fetchStaticAudioSamples(
        ctx,
        options.voiceName,
        seg.staticAudioKey,
        ctrl.signal,
      );
      if (token !== this.activeToken) return false;
      if (!staticEntry) return null;
      setCachedAudio(cacheKey, staticEntry);
      options.onStatusChange?.('playing');
      return this.playFloatArrayBuffer(token, ctx, staticEntry);
    };

    // Always play pre-verified Studio audio clips first when staticAudioKey exists
    // so Male (Charon) and Female (Kore) stay 100% consistent everywhere.
    if (seg.staticAudioKey) {
      const staticPlayed = await tryStaticClip();
      if (staticPlayed !== null) return staticPlayed;
    }

    if (apiBase === null) {
      options.onStatusChange?.(
        'error',
        'Kipande hiki cha sauti hakikupatikana kwenye kifurushi cha nje ya mtandao.',
      );
      return false;
    }

    const tryStaticFallback = tryStaticClip;

    try {
      const res = await fetch(`${apiBase}/api/voice-guide/speak-stream`, {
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
        const fallbackPlayed = await tryStaticFallback();
        if (fallbackPlayed !== null) return fallbackPlayed;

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
          const fallbackPlayed = await tryStaticFallback();
          if (fallbackPlayed !== null) return fallbackPlayed;
          options.onStatusChange?.('error', 'Faili la sauti halina sauti.');
          return false;
        }
        const entry: CachedAudioSamples = { samples, sampleRate: STREAM_PCM_SAMPLE_RATE };
        setCachedAudio(cacheKey, entry);
        options.onStatusChange?.('playing');
        return this.playFloatArrayBuffer(token, ctx, entry);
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
        const minSamples = force ? 1 : 2200;
        if (pendingSamplesCount < minSamples) return;

        const samples = concatFloat32Arrays(pendingFloatChunks);
        pendingFloatChunks = [];
        pendingSamplesCount = 0;
        if (samples.length === 0) return;

        const audioBuffer = ctx.createBuffer(1, samples.length, STREAM_PCM_SAMPLE_RATE);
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
        setCachedAudio(cacheKey, { samples: fullPcm, sampleRate: STREAM_PCM_SAMPLE_RATE });
      }

      if (!startedPlaying || !lastScheduledSource) {
        const fallbackPlayed = await tryStaticFallback();
        if (fallbackPlayed !== null) return fallbackPlayed;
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
        const remainMs = Math.max(150, (nextPlayTime - ctx.currentTime) * 1000 + 350);
        window.setTimeout(() => resolve(), remainMs);
      });

      return token === this.activeToken;
    } catch (err: unknown) {
      if (token !== this.activeToken) return false;
      if (err instanceof DOMException && err.name === 'AbortError') return false;

      const fallbackPlayed = await tryStaticFallback();
      if (fallbackPlayed !== null) return fallbackPlayed;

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
    entry: CachedAudioSamples,
  ): Promise<boolean> {
    if (!this.masterGain || token !== this.activeToken) return false;

    const audioBuffer = ctx.createBuffer(1, entry.samples.length, entry.sampleRate);
    audioBuffer.copyToChannel(new Float32Array(entry.samples), 0);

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
            this.pauseTimeoutId = window.setTimeout(
              () => resolve(token === this.activeToken),
              remaining,
            );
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
  voiceApiBaseUrl?: string;
}): Promise<{ segments?: SpeechSegment[]; error?: string }> {
  const apiBase = resolveVoiceApiBaseUrl(params.voiceApiBaseUrl);

  if (apiBase !== null) {
    try {
      const res = await fetch(`${apiBase}/api/voice-guide/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: params.question,
          leaderName: params.leaderName,
          leaderTitle: params.leaderTitle,
          officeName: params.officeName,
          currentSection: params.currentSection,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        segments?: SpeechSegment[];
        error?: string;
      } | null;

      if (res.ok && data?.segments && data.segments.length > 0) {
        return { segments: data.segments };
      }
    } catch {
      // Fall through cleanly to offline Swahili Studio knowledge matcher
    }
  }

  const matchedTopic = matchStaticSwahiliQaTopic(params.question, params.currentSection);
  return { segments: matchedTopic.segments };
}

export async function askSwahiliGuideBotByVoice(params: {
  audioBase64: string;
  mimeType: string;
  leaderName: string;
  leaderTitle: string;
  officeName: string;
  currentSection: string;
  voiceApiBaseUrl?: string;
}): Promise<{ segments?: SpeechSegment[]; error?: string }> {
  const apiBase = resolveVoiceApiBaseUrl(params.voiceApiBaseUrl);
  if (apiBase === null) {
    return {
      error:
        'Kivinjari hiki kinatumia toleo la GitHub Pages. Tumia vitufe vya maswali au andika swali hapo chini upate jibu la sauti papo hapo.',
    };
  }

  try {
    const res = await fetch(`${apiBase}/api/voice-guide/ask-voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: params.audioBase64,
        mimeType: params.mimeType,
        leaderName: params.leaderName,
        leaderTitle: params.leaderTitle,
        officeName: params.officeName,
        currentSection: params.currentSection,
      }),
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

export function getBrowserSpeechRecognitionCtor():
  | (new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    })
  | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => never;
    webkitSpeechRecognition?: new () => never;
  };
  return (win.SpeechRecognition || win.webkitSpeechRecognition || null) as never;
}
