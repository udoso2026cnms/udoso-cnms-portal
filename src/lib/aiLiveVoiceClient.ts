import type { AiLanguageMode, UdosoAiAction } from '../data/udosoAiKnowledge';
import { resolveVoiceWsUrl, type VoicePersona } from './voiceGuideClient';

export type LiveCallStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'error';

export type LiveStartResult =
  | 'ok'
  | 'permission_denied'
  | 'no_mic'
  | 'server_error';

export interface LiveVoiceCallOptions {
  apiBaseUrl?: string;
  voiceName: VoicePersona;
  language: AiLanguageMode;
  leaderName: string;
  leaderTitle: string;
  officeName: string;
  activeTab: string;
  adminRules?: string;
  onStatusChange: (status: LiveCallStatus, detail?: string) => void;
  onMicLevel?: (level: number) => void;
  onInputTranscript?: (text: string) => void;
  onOutputTranscript?: (text: string) => void;
  onTurnComplete?: () => void;
  onAction?: (action: UdosoAiAction) => void;
}

const TARGET_INPUT_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

export function diagnoseMicError(
  err: unknown,
  language: AiLanguageMode = 'auto',
): { kind: 'permission_denied' | 'no_mic'; message: string } {
  const isEn = language === 'en';
  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const msg =
    err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || msg.includes('not found')) {
    return {
      kind: 'no_mic',
      message: isEn
        ? 'No microphone was detected on this device. Connect a headset or microphone and try again.'
        : 'Hakuna kipaza sauti (maiki) kilichopatikana kwenye kifaa hiki. Unganisha maiki au spika za kichwani kisha jaribu tena.',
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      kind: 'no_mic',
      message: isEn
        ? 'Your microphone is busy in another app. Close other voice apps and tap Retry.'
        : 'Maiki yako inatumika na programu nyingine. Funga programu hiyo kisha jaribu tena.',
    };
  }

  if (name === 'SecurityError' || msg.includes('policy') || msg.includes('iframe')) {
    return {
      kind: 'permission_denied',
      message: isEn
        ? 'Microphone access is blocked by this window. Open the portal directly in Chrome/Safari or refresh and allow Microphone.'
        : 'Dirisha hili limezuia maiki. Onyesha upya ukurasa na ubonyeze "Ruhusu / Allow" au fungua mfumo moja kwa moja kwenye Chrome/Safari.',
    };
  }

  return {
    kind: 'permission_denied',
    message: isEn
      ? 'Microphone permission was blocked. Tap the lock icon in your browser address bar, set Microphone to Allow, then reload.'
      : 'Ruhusa ya maiki imezuiwa. Bonyeza alama ya kufuli juu kwenye kivinjari chako, chagua Microphone → Allow/Ruhusu, kisha bonyeza Jaribu Tena.',
  };
}

function downsampleFloat32ToInt16Base64(
  input: Float32Array,
  inputSampleRate: number,
  targetRate = TARGET_INPUT_RATE,
): string {
  const ratio = inputSampleRate / targetRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const pcm16 = new Int16Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const start = i * ratio;
    const idx = Math.floor(start);
    const frac = start - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    pcm16[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }

  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return window.btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = window.atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  for (let i = 0; i < sampleCount; i += 1) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // skip invalid probe
    }
  }
  return '';
}

/**
 * Reliable cross-browser audio recorder (Android, iOS Safari, Chrome, Firefox, Edge)
 * with live volume meter and 250ms chunking so mobile browsers never emit empty blobs.
 */
export class SimpleAudioRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private meterCtx: AudioContext | null = null;
  private meterTimer: number | null = null;
  private onStopped: ((blob: Blob) => void) | null = null;
  private maxTimer: number | null = null;

  public async start(opts: {
    maxDurationMs?: number;
    onLevel?: (level: number) => void;
    onStop: (blob: Blob) => void;
  }): Promise<{ ok: true } | { ok: false; kind: 'permission_denied' | 'no_mic' | 'unsupported'; error: unknown }> {
    this.cancel();

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return { ok: false, kind: 'unsupported', error: new Error('getUserMedia unavailable') };
    }
    if (typeof MediaRecorder === 'undefined') {
      return { ok: false, kind: 'unsupported', error: new Error('MediaRecorder unavailable') };
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      const diagnosed = diagnoseMicError(err);
      return { ok: false, kind: diagnosed.kind, error: err };
    }

    this.stream = stream;
    this.chunks = [];
    this.onStopped = opts.onStop;

    // Live audio level meter (best effort, never blocks recording)
    if (opts.onLevel) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          this.meterCtx = ctx;
          this.meterTimer = window.setInterval(() => {
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) {
              const v = (data[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            opts.onLevel?.(Math.min(1, rms * 4.5));
          }, 80);
        }
      } catch {
        // meter optional
      }
    }

    const mimeType = pickSupportedAudioMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    recorder.onstop = () => {
      const finalType = recorder.mimeType || mimeType || 'audio/webm';
      const blob = new Blob(this.chunks, { type: finalType });
      const cb = this.onStopped;
      this.cleanup();
      cb?.(blob);
    };

    this.recorder = recorder;
    // 250ms timeslice guarantees chunks flush reliably on Android/iOS browsers
    try {
      recorder.start(250);
    } catch {
      recorder.start();
    }

    const limit = opts.maxDurationMs ?? 25000;
    this.maxTimer = window.setTimeout(() => {
      this.stop();
    }, limit);

    return { ok: true };
  }

  public stop(): void {
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.requestData();
      } catch {
        // ignore
      }
      try {
        this.recorder.stop();
      } catch {
        this.cleanup();
      }
    } else {
      this.cleanup();
    }
  }

  public cancel(): void {
    this.onStopped = null;
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.onstop = null;
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
    this.cleanup();
  }

  private cleanup(): void {
    if (this.maxTimer !== null) {
      window.clearTimeout(this.maxTimer);
      this.maxTimer = null;
    }
    if (this.meterTimer !== null) {
      window.clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    if (this.meterCtx && this.meterCtx.state !== 'closed') {
      void this.meterCtx.close().catch(() => {});
      this.meterCtx = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      this.stream = null;
    }
    this.recorder = null;
    this.onStopped = null;
  }
}

export class UdosoLiveVoiceSession {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private muteGainNode: GainNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private isMuted = false;
  private disposed = false;
  private isModelSpeaking = false;
  private pingTimer: number | null = null;
  private onStatusChange: ((status: LiveCallStatus, detail?: string) => void) | null = null;
  private onMicLevel: ((level: number) => void) | null = null;

  public async start(opts: LiveVoiceCallOptions): Promise<LiveStartResult> {
    this.stop();
    this.disposed = false;
    this.isMuted = false;
    this.onStatusChange = opts.onStatusChange;
    this.onMicLevel = opts.onMicLevel || null;

    opts.onStatusChange('connecting');

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      opts.onStatusChange(
        'error',
        opts.language === 'en'
          ? 'This browser does not support microphone access.'
          : 'Kivinjari hiki hakiruhusu matumizi ya maiki.',
      );
      return 'no_mic';
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      opts.onStatusChange(
        'error',
        opts.language === 'en'
          ? 'Web Audio is not supported on this device.'
          : 'Mfumo wa sauti wa kifaa hiki haujawezeshwa.',
      );
      return 'no_mic';
    }

    // Request mic permission first inside the user click gesture
    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch (err) {
      const diagnosed = diagnoseMicError(err, opts.language);
      opts.onStatusChange('error', diagnosed.message);
      return diagnosed.kind;
    }

    if (this.disposed) {
      this.cleanupMedia();
      return 'server_error';
    }

    // Initialize separate native input context (we downsample cleanly to 16kHz) & 24kHz output context
    try {
      this.inputCtx = new AudioCtx();
      this.outputCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
    } catch {
      this.inputCtx = this.inputCtx || new AudioCtx();
      this.outputCtx = new AudioCtx();
    }

    await Promise.all([
      this.inputCtx.state === 'suspended' ? this.inputCtx.resume().catch(() => {}) : Promise.resolve(),
      this.outputCtx.state === 'suspended' ? this.outputCtx.resume().catch(() => {}) : Promise.resolve(),
    ]);

    const baseWs = resolveVoiceWsUrl(opts.apiBaseUrl, '/ws/ai-live');
    const url = new URL(baseWs);
    url.searchParams.set('voice', opts.voiceName);
    url.searchParams.set('lang', opts.language);
    url.searchParams.set('leaderName', opts.leaderName);
    url.searchParams.set('leaderTitle', opts.leaderTitle);
    url.searchParams.set('officeName', opts.officeName);
    url.searchParams.set('activeTab', opts.activeTab);

    return new Promise<LiveStartResult>((resolve) => {
      let resolved = false;
      const done = (result: LiveStartResult) => {
        if (!resolved) {
          resolved = true;
          resolve(result);
        }
      };

      const connectTimer = window.setTimeout(() => {
        if (!resolved) {
          this.stop(true);
          opts.onStatusChange(
            'error',
            opts.language === 'en'
              ? 'Live voice server took too long to respond.'
              : 'Seva ya mazungumzo ya live imechukua muda mrefu kuunganishwa.',
          );
          done('server_error');
        }
      }, 9000);

      let ws: WebSocket;
      try {
        ws = new WebSocket(url.toString());
        this.ws = ws;
      } catch {
        window.clearTimeout(connectTimer);
        this.stop(true);
        opts.onStatusChange(
          'error',
          opts.language === 'en'
            ? 'Could not open live voice connection.'
            : 'Imeshindwa kufungua muunganisho wa mazungumzo ya live.',
        );
        done('server_error');
        return;
      }

      ws.onmessage = (event) => {
        if (this.disposed) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
            action?: UdosoAiAction;
          };

          if (msg.type === 'ready') {
            window.clearTimeout(connectTimer);
            if (!resolved) {
              if (opts.adminRules?.trim()) {
                this.sendContextUpdate({
                  adminRules: opts.adminRules,
                  activeTab: opts.activeTab,
                });
              }
              this.attachMicPipeline();
              opts.onStatusChange('listening');
              this.pingTimer = window.setInterval(() => {
                if (this.ws?.readyState === WebSocket.OPEN) {
                  this.ws.send(JSON.stringify({ type: 'ping' }));
                }
              }, 20000);
              done('ok');
            }
          } else if (msg.type === 'action' && msg.action) {
            opts.onAction?.(msg.action);
          } else if (msg.type === 'audio' && msg.data) {
            this.playPcmChunk(msg.data);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            opts.onInputTranscript?.(msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            opts.onOutputTranscript?.(msg.text);
          } else if (msg.type === 'interrupted') {
            this.clearOutputAudio();
            this.isModelSpeaking = false;
            opts.onStatusChange('listening');
          } else if (msg.type === 'turnComplete') {
            opts.onTurnComplete?.();
            if (this.activeSources.size === 0) {
              this.isModelSpeaking = false;
              opts.onStatusChange('listening');
            }
          } else if (msg.type === 'error') {
            window.clearTimeout(connectTimer);
            opts.onStatusChange(
              'error',
              msg.message ||
                (opts.language === 'en'
                  ? 'Live voice connection error.'
                  : 'Hitilafu kwenye mazungumzo ya live.'),
            );
            this.stop(true);
            done('server_error');
          } else if (msg.type === 'closed') {
            if (!this.disposed) {
              this.stop();
            }
          }
        } catch {
          // ignore malformed frame
        }
      };

      ws.onerror = () => {
        window.clearTimeout(connectTimer);
        if (!this.disposed) {
          opts.onStatusChange(
            'error',
            opts.language === 'en'
              ? 'Could not reach the live AI server.'
              : 'Haikuweza kuunganishwa na seva ya AI ya moja kwa moja.',
          );
          this.stop(true);
        }
        done('server_error');
      };

      ws.onclose = () => {
        window.clearTimeout(connectTimer);
        if (!resolved) {
          this.stop(true);
          done('server_error');
        } else if (!this.disposed) {
          this.stop();
        }
      };
    });
  }

  private attachMicPipeline(): void {
    if (!this.inputCtx || !this.micStream) return;
    const source = this.inputCtx.createMediaStreamSource(this.micStream);
    const processor = this.inputCtx.createScriptProcessor(4096, 1, 1);
    const muteGain = this.inputCtx.createGain();
    muteGain.gain.value = 0;

    source.connect(processor);
    processor.connect(muteGain);
    muteGain.connect(this.inputCtx.destination);

    this.sourceNode = source;
    this.processorNode = processor;
    this.muteGainNode = muteGain;

    processor.onaudioprocess = (ev) => {
      if (this.disposed || this.isMuted || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.onMicLevel?.(0);
        return;
      }
      const inputData = ev.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < inputData.length; i += 4) {
        sum += inputData[i] * inputData[i];
      }
      const rms = Math.sqrt(sum / Math.max(1, Math.floor(inputData.length / 4)));
      const level = Math.min(1, rms * 5.5);
      this.onMicLevel?.(level);

      const base64 = downsampleFloat32ToInt16Base64(inputData, ev.inputBuffer.sampleRate);
      try {
        this.ws.send(JSON.stringify({ type: 'audio', audio: base64 }));
      } catch {
        // ignore transient send error
      }
    };
  }

  private playPcmChunk(base64: string): void {
    if (!this.outputCtx || this.disposed) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }
    const samples = base64Pcm16ToFloat32(base64);
    if (samples.length === 0) return;

    const buffer = this.outputCtx.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(new Float32Array(samples), 0);

    const src = this.outputCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    if (this.nextStartTime < now + 0.02) {
      this.nextStartTime = now + 0.04;
    }

    src.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;
    this.activeSources.add(src);

    if (!this.isModelSpeaking) {
      this.isModelSpeaking = true;
      this.onStatusChange?.('speaking');
    }

    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0 && !this.disposed) {
        this.isModelSpeaking = false;
        this.onStatusChange?.('listening');
      }
    };
  }

  private clearOutputAudio(): void {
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
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    }
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (muted) {
      this.onMicLevel?.(0);
    }
  }

  public sendText(text: string): void {
    if (this.ws?.readyState === WebSocket.OPEN && text.trim()) {
      this.ws.send(JSON.stringify({ type: 'text', text: text.trim() }));
    }
  }

  public sendContextUpdate(payload: { adminRules?: string; activeTab?: string }): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'context', ...payload }));
    }
  }

  public interrupt(): void {
    this.clearOutputAudio();
    this.isModelSpeaking = false;
    this.onStatusChange?.('listening');
  }

  private cleanupMedia(): void {
    this.clearOutputAudio();
    if (this.processorNode) {
      try {
        this.processorNode.onaudioprocess = null;
        this.processorNode.disconnect();
      } catch {
        // ignore
      }
      this.processorNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
    if (this.muteGainNode) {
      try {
        this.muteGainNode.disconnect();
      } catch {
        // ignore
      }
      this.muteGainNode = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      this.micStream = null;
    }
    if (this.inputCtx && this.inputCtx.state !== 'closed') {
      void this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }
    if (this.outputCtx && this.outputCtx.state !== 'closed') {
      void this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }
  }

  public stop(keepStatus = false): void {
    this.disposed = true;
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.cleanupMedia();
    this.isModelSpeaking = false;
    this.onMicLevel?.(0);
    if (!keepStatus) {
      this.onStatusChange?.('idle');
    }
  }
}
