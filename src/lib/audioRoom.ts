import {
  arrayUnion,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { AudioPeerDoc, OfficeId } from '../types/udoso';
import { db } from './firebase';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  iceCandidatePoolSize: 4,
};

const TARGET_SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 1024;
const SENDER_KIND_PRESENTER = 1;
const SENDER_KIND_SPEAKER = 2;

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return ctor || null;
}

function downsampleToInt16(
  input: Float32Array,
  inputRate: number,
  outputRate: number,
): Int16Array {
  if (inputRate <= outputRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }

  const ratio = inputRate / outputRate;
  const newLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(newLen);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < newLen) {
    const nextOffsetBuffer = Math.min(
      input.length,
      Math.round((offsetResult + 1) * ratio),
    );
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i += 1) {
      accum += input[i];
      count += 1;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return out;
}

function buildWsUrl(params: Record<string, string>): string | null {
  if (typeof window === 'undefined' || !window.location) return null;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
    return null;
  }
  const search = new URLSearchParams(params);
  return `${proto}//${window.location.host}/ws/live-audio?${search.toString()}`;
}

function connectAudioWebSocket(
  url: string,
  timeoutMs = 1800,
): Promise<WebSocket | null> {
  return new Promise((resolve) => {
    let settled = false;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
    } catch {
      resolve(null);
      return;
    }

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve(null);
    }, timeoutMs);

    ws.onopen = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(ws);
    };

    ws.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve(null);
    };

    ws.onclose = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(null);
    };
  });
}

class PcmStreamPlayer {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private nextStartTime = 0;
  private muted = false;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 1;
    this.masterGain.connect(ctx.destination);
  }

  public async resume(): Promise<void> {
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.masterGain.gain.value = muted ? 0 : 1;
    if (!muted) {
      void this.resume();
    }
  }

  public enqueueFrame(buf: ArrayBuffer): void {
    if (this.muted || buf.byteLength < 4) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const view = new DataView(buf);
    const sampleCount = Math.floor((buf.byteLength - 2) / 2);
    if (sampleCount <= 0) return;

    const floatSamples = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i += 1) {
      const s = view.getInt16(2 + i * 2, true);
      floatSamples[i] = s / 32768;
    }

    const audioBuffer = this.ctx.createBuffer(1, sampleCount, TARGET_SAMPLE_RATE);
    audioBuffer.copyToChannel(floatSamples, 0);

    const now = this.ctx.currentTime;
    if (this.nextStartTime < now + 0.015) {
      this.nextStartTime = now + 0.045;
    } else if (this.nextStartTime - now > 0.35) {
      // Cap runaway jitter latency
      this.nextStartTime = now + 0.06;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(this.masterGain);
    src.start(this.nextStartTime);
    this.nextStartTime += audioBuffer.duration;
  }

  public dispose(): void {
    try {
      this.masterGain.disconnect();
    } catch {
      // ignore
    }
  }
}

class MicPcmStreamer {
  private ctx: AudioContext;
  private senderKind: number;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private active = false;
  private pending = new Int16Array(0);
  private getSocket: () => WebSocket | null;

  constructor(
    ctx: AudioContext,
    senderKind: number,
    getSocket: () => WebSocket | null,
  ) {
    this.ctx = ctx;
    this.senderKind = senderKind;
    this.getSocket = getSocket;
  }

  public async start(): Promise<void> {
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Kivinjari hiki hakiauni kipaza sauti (getUserMedia).');
    }
    if (!this.stream) {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    }

    if (!this.source) {
      this.source = this.ctx.createMediaStreamSource(this.stream);
      this.processor = this.ctx.createScriptProcessor(2048, 1, 1);
      this.silentGain = this.ctx.createGain();
      // Tiny inaudible gain (-86dB) prevents browsers from culling the audio node graph
      this.silentGain.gain.value = 0.00005;

      this.processor.onaudioprocess = (evt) => {
        if (!this.active) return;
        const ws = this.getSocket();
        if (!ws || ws.readyState !== WebSocket.OPEN) return;

        const input = evt.inputBuffer.getChannelData(0);
        const downsampled = downsampleToInt16(
          input,
          this.ctx.sampleRate,
          TARGET_SAMPLE_RATE,
        );

        const merged = new Int16Array(this.pending.length + downsampled.length);
        merged.set(this.pending, 0);
        merged.set(downsampled, this.pending.length);

        let offset = 0;
        while (offset + CHUNK_SAMPLES <= merged.length) {
          const packet = new ArrayBuffer(2 + CHUNK_SAMPLES * 2);
          const bytes = new Uint8Array(packet);
          bytes[0] = this.senderKind;
          bytes[1] = 0;
          const view = new DataView(packet);
          for (let i = 0; i < CHUNK_SAMPLES; i += 1) {
            view.setInt16(2 + i * 2, merged[offset + i], true);
          }
          try {
            ws.send(packet);
          } catch {
            // ignore transient send error
          }
          offset += CHUNK_SAMPLES;
        }
        this.pending = merged.slice(offset);
      };

      this.source.connect(this.processor);
      this.processor.connect(this.silentGain);
      this.silentGain.connect(this.ctx.destination);
    }

    this.active = true;
    this.stream.getAudioTracks().forEach((t) => {
      t.enabled = true;
    });
  }

  public setMuted(muted: boolean): void {
    this.active = !muted;
    this.pending = new Int16Array(0);
    if (this.stream) {
      this.stream.getAudioTracks().forEach((t) => {
        t.enabled = !muted;
      });
    }
  }

  public stop(): void {
    this.active = false;
    this.pending = new Int16Array(0);
    try {
      this.processor?.disconnect();
      this.source?.disconnect();
      this.silentGain?.disconnect();
    } catch {
      // ignore
    }
    this.processor = null;
    this.source = null;
    this.silentGain = null;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }
}

function gatherInitialIceCandidates(
  pc: RTCPeerConnection,
  timeoutMs = 2000,
): Promise<string[]> {
  return new Promise((resolve) => {
    const candidates: string[] = [];
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', onStateChange);
      pc.removeEventListener('icecandidate', onCandidate);
      resolve(candidates.slice(0, 22));
    };

    const onCandidate = (event: RTCPeerConnectionIceEvent) => {
      if (event.candidate) {
        if (candidates.length < 22) {
          candidates.push(JSON.stringify(event.candidate.toJSON()));
        }
      } else {
        finish();
      }
    };

    const onStateChange = () => {
      if (pc.iceGatheringState === 'complete') {
        finish();
      }
    };

    pc.addEventListener('icecandidate', onCandidate);
    pc.addEventListener('icegatheringstatechange', onStateChange);
    window.setTimeout(finish, timeoutMs);
  });
}

interface ManagedPresenterPeer {
  peerId: string;
  viewerId: string;
  pc: RTCPeerConnection;
  sender: RTCRtpSender | null;
  remoteAudioEl: HTMLAudioElement | null;
  remoteTrack: MediaStreamTrack | null;
  appliedOfferCount: number;
  unsubDoc?: () => void;
}

export class PresenterAudioBroadcaster {
  private audioCtx: AudioContext | null = null;
  private transport: 'ws' | 'webrtc' = 'webrtc';
  private ws: WebSocket | null = null;
  private wsReconnectTimer: number | null = null;
  private wsKeepAliveTimer: number | null = null;
  private player: PcmStreamPlayer | null = null;
  private micStreamer: MicPcmStreamer | null = null;

  // WebRTC fallback resources
  private keepAliveOsc: OscillatorNode | null = null;
  private keepAliveGain: GainNode | null = null;
  private silentDest: MediaStreamAudioDestinationNode | null = null;
  private presenterMicStream: MediaStream | null = null;
  private peers = new Map<string, ManagedPresenterPeer>();
  private processedPeerIds = new Set<string>();
  private hiddenAudioContainer: HTMLDivElement | null = null;

  private meetingId = '';
  private approvedSpeakerId = '';
  private sessionEpoch = 1;
  private micOn = false;
  private stopped = true;
  private onStatsChange?: (connectedCount: number) => void;

  constructor(onStatsChange?: (connectedCount: number) => void) {
    this.onStatsChange = onStatsChange;
  }

  public getTransport(): 'ws' | 'webrtc' {
    return this.transport;
  }

  public async unlockPlayback(): Promise<void> {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }
    await this.player?.resume();
    this.peers.forEach((entry) => {
      if (entry.remoteAudioEl && entry.viewerId === this.approvedSpeakerId) {
        void entry.remoteAudioEl.play().catch(() => {});
      }
    });
  }

  public async start(
    sessionEpoch: number,
    initialMicOn: boolean,
    meetingId = '',
    approvedSpeakerId = '',
  ): Promise<{ micActive: boolean; transport: 'ws' | 'webrtc'; micError?: string }> {
    this.stop();
    this.stopped = false;
    this.sessionEpoch = sessionEpoch;
    this.micOn = initialMicOn;
    this.meetingId = meetingId;
    this.approvedSpeakerId = approvedSpeakerId;

    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) {
      throw new Error('Kivinjari hiki hakiauni sauti ya mtandaoni (AudioContext).');
    }
    this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }

    // Try fast HTTPS/WSS WebSocket Audio Relay first (works behind all NATs/firewalls)
    if (meetingId) {
      const wsUrl = buildWsUrl({
        meetingId,
        role: 'presenter',
        epoch: String(sessionEpoch),
      });
      if (wsUrl) {
        const ws = await connectAudioWebSocket(wsUrl, 1800);
        if (ws && !this.stopped) {
          this.transport = 'ws';
          this.attachPresenterSocket(ws);
          this.player = new PcmStreamPlayer(this.audioCtx);
          let micActive = false;
          let micError: string | undefined;
          if (initialMicOn) {
            try {
              this.micStreamer = new MicPcmStreamer(
                this.audioCtx,
                SENDER_KIND_PRESENTER,
                () => this.ws,
              );
              await this.micStreamer.start();
              micActive = true;
            } catch (err) {
              micActive = false;
              this.micOn = false;
              micError =
                err instanceof Error
                  ? err.message
                  : 'Ruhusu matumizi ya kipaza sauti (Microphone) kwenye kivinjari.';
            }
          }
          this.sendPresenterControl();
          return { micActive, transport: 'ws', micError };
        }
      }
    }

    // Fallback to Repaired Trickle-ICE WebRTC P2P when running on static hosting
    this.transport = 'webrtc';
    this.silentDest = this.audioCtx.createMediaStreamDestination();
    this.keepAliveOsc = this.audioCtx.createOscillator();
    this.keepAliveGain = this.audioCtx.createGain();
    this.keepAliveGain.gain.value = 0;
    this.keepAliveOsc.connect(this.keepAliveGain);
    this.keepAliveGain.connect(this.silentDest);
    this.keepAliveOsc.start();

    if (!this.hiddenAudioContainer && typeof document !== 'undefined') {
      const box = document.createElement('div');
      box.className = 'sr-only';
      box.setAttribute('aria-hidden', 'true');
      document.body.appendChild(box);
      this.hiddenAudioContainer = box;
    }

    let micActive = false;
    let micError: string | undefined;
    if (initialMicOn) {
      try {
        await this.ensureWebRtcMicStream();
        micActive = true;
      } catch (err) {
        micActive = false;
        this.micOn = false;
        micError =
          err instanceof Error
            ? err.message
            : 'Ruhusu matumizi ya kipaza sauti (Microphone) kwenye kivinjari.';
      }
    }
    return { micActive, transport: 'webrtc', micError };
  }

  private attachPresenterSocket(ws: WebSocket): void {
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    if (this.wsKeepAliveTimer) {
      window.clearInterval(this.wsKeepAliveTimer);
    }
    this.wsKeepAliveTimer = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'ping' }));
        } catch {
          // ignore
        }
      }
    }, 20000);

    ws.onmessage = (evt) => {
      if (typeof evt.data === 'string') {
        try {
          const parsed = JSON.parse(evt.data) as {
            type?: string;
            connectedCount?: number;
          };
          if (parsed.type === 'room_stats' && typeof parsed.connectedCount === 'number') {
            this.onStatsChange?.(parsed.connectedCount);
          }
        } catch {
          // ignore
        }
        return;
      }
      if (evt.data instanceof ArrayBuffer && evt.data.byteLength >= 4) {
        const bytes = new Uint8Array(evt.data);
        if (bytes[0] === SENDER_KIND_SPEAKER) {
          this.player?.enqueueFrame(evt.data);
        }
      }
    };

    ws.onclose = () => {
      if (this.wsKeepAliveTimer) {
        window.clearInterval(this.wsKeepAliveTimer);
        this.wsKeepAliveTimer = null;
      }
      if (this.ws === ws) {
        this.ws = null;
      }
      if (!this.stopped && this.transport === 'ws' && this.meetingId) {
        if (this.wsReconnectTimer) window.clearTimeout(this.wsReconnectTimer);
        this.wsReconnectTimer = window.setTimeout(async () => {
          if (this.stopped || this.transport !== 'ws') return;
          const wsUrl = buildWsUrl({
            meetingId: this.meetingId,
            role: 'presenter',
            epoch: String(this.sessionEpoch),
          });
          if (!wsUrl) return;
          const nextWs = await connectAudioWebSocket(wsUrl, 2500);
          if (nextWs && !this.stopped) {
            this.attachPresenterSocket(nextWs);
            this.sendPresenterControl();
          }
        }, 1200);
      }
    };
  }

  private sendPresenterControl(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(
          JSON.stringify({
            type: 'presenter_state',
            micOn: this.micOn,
            approvedSpeakerId: this.approvedSpeakerId,
            epoch: this.sessionEpoch,
          }),
        );
      } catch {
        // ignore
      }
    }
  }

  private async ensureWebRtcMicStream(): Promise<MediaStreamTrack | null> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Kifaa hiki hakina ruhusa au kipaza sauti cha kivinjari (getUserMedia).');
    }
    if (!this.presenterMicStream) {
      this.presenterMicStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    }
    const track = this.presenterMicStream.getAudioTracks()[0] || null;
    if (track) {
      track.enabled = this.micOn;
    }
    return track;
  }

  private getCurrentWebRtcOutgoingTrackFor(viewerId: string): MediaStreamTrack | null {
    const silentTrack = this.silentDest?.stream.getAudioTracks()[0] || null;
    const micTrack = this.presenterMicStream?.getAudioTracks()[0] || null;

    if (this.approvedSpeakerId) {
      // Do NOT echo the approved speaker's own voice back to them
      if (viewerId === this.approvedSpeakerId) {
        return this.micOn && micTrack ? micTrack : silentTrack;
      }
      // Forward the approved speaker's live audio track to everyone else!
      let approvedEntry: ManagedPresenterPeer | undefined;
      this.peers.forEach((p) => {
        if (p.viewerId === this.approvedSpeakerId && p.remoteTrack) {
          approvedEntry = p;
        }
      });
      if (approvedEntry?.remoteTrack) {
        return approvedEntry.remoteTrack;
      }
    }

    if (this.micOn && micTrack) {
      return micTrack;
    }
    return silentTrack;
  }

  private syncWebRtcOutgoingTracks(): void {
    this.peers.forEach((entry) => {
      if (!entry.sender) return;
      const nextTrack = this.getCurrentWebRtcOutgoingTrackFor(entry.viewerId);
      if (nextTrack && entry.sender.track !== nextTrack) {
        void entry.sender.replaceTrack(nextTrack).catch(() => {});
      }
    });
  }

  public async setPresenterMic(enabled: boolean): Promise<void> {
    this.micOn = enabled;
    if (this.audioCtx?.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }

    if (this.transport === 'ws') {
      if (enabled) {
        if (!this.micStreamer && this.audioCtx) {
          this.micStreamer = new MicPcmStreamer(
            this.audioCtx,
            SENDER_KIND_PRESENTER,
            () => this.ws,
          );
        }
        await this.micStreamer?.start();
      } else {
        this.micStreamer?.setMuted(true);
      }
      this.sendPresenterControl();
      return;
    }

    if (enabled) {
      await this.ensureWebRtcMicStream();
    }
    if (this.presenterMicStream) {
      this.presenterMicStream.getAudioTracks().forEach((t) => {
        t.enabled = enabled;
      });
    }
    this.syncWebRtcOutgoingTracks();
  }

  public setApprovedSpeaker(viewerId: string): void {
    this.approvedSpeakerId = viewerId;
    if (this.transport === 'ws') {
      this.sendPresenterControl();
      return;
    }

    this.peers.forEach((entry) => {
      const isApproved = Boolean(viewerId && entry.viewerId === viewerId);
      if (entry.remoteAudioEl) {
        // Keep muted = false so Chromium keeps decoding; adjust volume cleanly!
        entry.remoteAudioEl.muted = false;
        entry.remoteAudioEl.volume = isApproved ? 1 : 0;
        if (isApproved) {
          void entry.remoteAudioEl.play().catch(() => {});
        }
      }
    });
    this.syncWebRtcOutgoingTracks();
  }

  private emitConnectedCount(): void {
    if (!this.onStatsChange) return;
    if (this.transport === 'ws') return;
    let count = 0;
    this.peers.forEach((entry) => {
      if (
        entry.pc.connectionState === 'connected' ||
        entry.pc.connectionState === 'connecting' ||
        entry.pc.iceConnectionState === 'connected' ||
        entry.pc.iceConnectionState === 'completed'
      ) {
        count += 1;
      }
    });
    this.onStatsChange(count);
  }

  public async handleOfferDoc(meetingId: string, peerDoc: AudioPeerDoc): Promise<void> {
    if (this.stopped || this.transport !== 'webrtc') return;
    if (!this.audioCtx || !this.silentDest) return;
    if (peerDoc.sessionEpoch !== this.sessionEpoch) return;
    if (peerDoc.status !== 'offering') return;
    if (this.processedPeerIds.has(peerDoc.id)) return;
    this.processedPeerIds.add(peerDoc.id);

    this.peers.forEach((existing, key) => {
      if (existing.viewerId === peerDoc.viewerId && key !== peerDoc.id) {
        this.closePeerEntry(key);
      }
    });

    try {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const managed: ManagedPresenterPeer = {
        peerId: peerDoc.id,
        viewerId: peerDoc.viewerId,
        pc,
        sender: null,
        remoteAudioEl: null,
        remoteTrack: null,
        appliedOfferCount: 0,
      };
      this.peers.set(peerDoc.id, managed);

      pc.onconnectionstatechange = () => {
        this.emitConnectedCount();
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          this.closePeerEntry(peerDoc.id);
        }
      };

      pc.oniceconnectionstatechange = () => {
        this.emitConnectedCount();
      };

      pc.ontrack = (event) => {
        const remoteStream = event.streams[0] || new MediaStream([event.track]);
        const currentlyApproved = Boolean(
          this.approvedSpeakerId && peerDoc.viewerId === this.approvedSpeakerId,
        );

        const audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.setAttribute('playsinline', 'true');
        audioEl.srcObject = remoteStream;
        audioEl.muted = false;
        audioEl.volume = currentlyApproved ? 1 : 0;
        if (this.hiddenAudioContainer) {
          this.hiddenAudioContainer.appendChild(audioEl);
        }
        void audioEl.play().catch(() => {});

        managed.remoteAudioEl = audioEl;
        managed.remoteTrack = event.track;
        if (currentlyApproved) {
          this.syncWebRtcOutgoingTracks();
        }
      };

      // CRITICAL: Apply remote offer FIRST so Unified Plan matches mid="0" sendrecv transceiver cleanly!
      await pc.setRemoteDescription(
        new RTCSessionDescription({ type: 'offer', sdp: peerDoc.offerSdp }),
      );

      const transceiver = pc.getTransceivers()[0];
      const outTrack = this.getCurrentWebRtcOutgoingTrackFor(peerDoc.viewerId);
      if (transceiver) {
        transceiver.direction = 'sendrecv';
        if (outTrack) {
          await transceiver.sender.replaceTrack(outTrack);
        }
        managed.sender = transceiver.sender;
      } else if (outTrack) {
        managed.sender = pc.addTrack(outTrack);
      }

      const initialOfferCands = peerDoc.offerCandidates || [];
      for (const rawCand of initialOfferCands) {
        try {
          await pc.addIceCandidate(
            new RTCIceCandidate(JSON.parse(rawCand) as RTCIceCandidateInit),
          );
        } catch {
          // ignore
        }
      }
      managed.appliedOfferCount = initialOfferCands.length;

      // Subscribe to late trickle ICE candidates from offerer
      const peerRef = doc(db, 'meetings', meetingId, 'audioPeers', peerDoc.id);
      managed.unsubDoc = onSnapshot(peerRef, async (snap) => {
        if (!snap.exists()) return;
        const latest = snap.data() as AudioPeerDoc;
        const cands = latest.offerCandidates || [];
        for (let i = managed.appliedOfferCount; i < cands.length; i += 1) {
          managed.appliedOfferCount = i + 1;
          try {
            await pc.addIceCandidate(
              new RTCIceCandidate(JSON.parse(cands[i]) as RTCIceCandidateInit),
            );
          } catch {
            // ignore
          }
        }
      });

      const answerPromise = gatherInitialIceCandidates(pc, 1800);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const answerCandidates = await answerPromise;

      if (!pc.localDescription?.sdp) return;

      await updateDoc(peerRef, {
        answerSdp: pc.localDescription.sdp.slice(0, 15900),
        answerCandidates,
        status: 'answered',
        updatedAt: serverTimestamp(),
      });

      // Continue trickling any late answer ICE candidates
      pc.onicecandidate = (ev) => {
        if (ev.candidate && pc.connectionState !== 'closed') {
          void updateDoc(peerRef, {
            answerCandidates: arrayUnion(JSON.stringify(ev.candidate.toJSON())),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      };

      this.emitConnectedCount();
    } catch (err) {
      console.warn('Audio presenter answer failed:', err);
      this.closePeerEntry(peerDoc.id);
    }
  }

  private closePeerEntry(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    entry.unsubDoc?.();
    if (entry.remoteAudioEl) {
      entry.remoteAudioEl.pause();
      entry.remoteAudioEl.srcObject = null;
      entry.remoteAudioEl.remove();
    }
    try {
      entry.pc.close();
    } catch {
      // ignore
    }
    this.peers.delete(peerId);
    this.emitConnectedCount();
  }

  public stop(): void {
    this.stopped = true;
    if (this.wsReconnectTimer) {
      window.clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
    if (this.wsKeepAliveTimer) {
      window.clearInterval(this.wsKeepAliveTimer);
      this.wsKeepAliveTimer = null;
    }
    this.micStreamer?.stop();
    this.micStreamer = null;
    this.player?.dispose();
    this.player = null;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    Array.from(this.peers.keys()).forEach((k) => this.closePeerEntry(k));
    this.peers.clear();
    this.processedPeerIds.clear();

    if (this.hiddenAudioContainer) {
      this.hiddenAudioContainer.remove();
      this.hiddenAudioContainer = null;
    }
    if (this.presenterMicStream) {
      this.presenterMicStream.getTracks().forEach((t) => t.stop());
      this.presenterMicStream = null;
    }
    try {
      this.keepAliveOsc?.stop();
    } catch {
      // ignore
    }
    this.keepAliveOsc = null;
    this.keepAliveGain = null;
    this.silentDest = null;

    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.emitConnectedCount();
  }
}

export class AudienceAudioListener {
  private audioCtx: AudioContext | null = null;
  private transport: 'ws' | 'webrtc' = 'webrtc';
  private ws: WebSocket | null = null;
  private wsReconnectTimer: number | null = null;
  private wsKeepAliveTimer: number | null = null;
  private player: PcmStreamPlayer | null = null;
  private micStreamer: MicPcmStreamer | null = null;

  // WebRTC fallback resources
  private pc: RTCPeerConnection | null = null;
  private transceiver: RTCRtpTransceiver | null = null;
  private silentOsc: OscillatorNode | null = null;
  private silentGain: GainNode | null = null;
  private silentDest: MediaStreamAudioDestinationNode | null = null;
  private micStream: MediaStream | null = null;
  private unsubPeer: (() => void) | null = null;
  private remoteAudioEl: HTMLAudioElement | null = null;

  private mutedByListener = false;
  private attempt = 0;
  private stopped = true;
  private lastJoinParams: {
    meetingId: string;
    officeId: OfficeId;
    viewerId: string;
    sessionEpoch: number;
    audioElement: HTMLAudioElement;
    onConnectionState: (state: 'connecting' | 'connected' | 'failed' | 'idle') => void;
  } | null = null;

  public async join(params: {
    meetingId: string;
    officeId: OfficeId;
    viewerId: string;
    sessionEpoch: number;
    audioElement: HTMLAudioElement;
    onConnectionState: (state: 'connecting' | 'connected' | 'failed' | 'idle') => void;
  }): Promise<boolean> {
    this.leave();
    this.stopped = false;
    this.attempt += 1;
    this.lastJoinParams = params;
    const { meetingId, officeId, viewerId, sessionEpoch, audioElement, onConnectionState } =
      params;
    this.remoteAudioEl = audioElement;
    onConnectionState('connecting');

    // Unlock audio synchronously within user click gesture
    const AudioCtx = getAudioContextCtor();
    if (AudioCtx) {
      this.audioCtx = new AudioCtx();
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
    }
    audioElement.muted = this.mutedByListener;
    void audioElement.play().catch(() => {});

    // Primary Path: Low-latency WSS Relay on server.ts (100% firewall/NAT proof)
    const wsUrl = buildWsUrl({
      meetingId,
      role: 'audience',
      viewerId,
      epoch: String(sessionEpoch),
    });

    if (wsUrl && this.audioCtx) {
      const ws = await connectAudioWebSocket(wsUrl, 1800);
      if (ws && !this.stopped) {
        this.transport = 'ws';
        this.player = new PcmStreamPlayer(this.audioCtx);
        this.player.setMuted(this.mutedByListener);
        this.attachAudienceSocket(ws);
        onConnectionState('connected');
        return true;
      }
    }

    // Fallback Path: Repaired Trickle-ICE WebRTC P2P (for static GitHub Pages/Vercel)
    this.transport = 'webrtc';
    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.pc = pc;

    // Attach silent track BEFORE createOffer so active SSRC is always negotiated for future replaceTrack()
    if (this.audioCtx) {
      this.silentDest = this.audioCtx.createMediaStreamDestination();
      this.silentOsc = this.audioCtx.createOscillator();
      this.silentGain = this.audioCtx.createGain();
      this.silentGain.gain.value = 0;
      this.silentOsc.connect(this.silentGain);
      this.silentGain.connect(this.silentDest);
      this.silentOsc.start();
      const dummyTrack = this.silentDest.stream.getAudioTracks()[0];
      this.transceiver = pc.addTransceiver(dummyTrack || 'audio', {
        direction: 'sendrecv',
        streams: dummyTrack ? [this.silentDest.stream] : undefined,
      });
    } else {
      this.transceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });
    }

    pc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      if (this.remoteAudioEl) {
        this.remoteAudioEl.srcObject = stream;
        this.remoteAudioEl.muted = this.mutedByListener;
        void this.remoteAudioEl.play().catch(() => {});
      }
      onConnectionState('connected');
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        onConnectionState('connected');
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        onConnectionState('failed');
      }
    };

    const peerId = `ep${sessionEpoch}_${viewerId}_${this.attempt}`.slice(0, 105);
    const peerRef = doc(db, 'meetings', meetingId, 'audioPeers', peerId);
    const gatherPromise = gatherInitialIceCandidates(pc, 1800);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const offerCandidates = await gatherPromise;

    if (!pc.localDescription?.sdp) {
      onConnectionState('failed');
      return false;
    }

    await setDoc(peerRef, {
      id: peerId,
      meetingId,
      officeId,
      viewerId,
      sessionEpoch,
      offerSdp: pc.localDescription.sdp.slice(0, 15900),
      offerCandidates,
      answerSdp: '',
      answerCandidates: [],
      status: 'offering',
      updatedAt: serverTimestamp(),
    });

    pc.onicecandidate = (ev) => {
      if (ev.candidate && pc.connectionState !== 'closed') {
        void updateDoc(peerRef, {
          offerCandidates: arrayUnion(JSON.stringify(ev.candidate.toJSON())),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    };

    let appliedAnswer = false;
    let appliedAnswerCandCount = 0;
    this.unsubPeer = onSnapshot(
      peerRef,
      async (snap) => {
        if (!snap.exists() || !this.pc) return;
        const data = snap.data() as AudioPeerDoc;
        if (data.status === 'answered' && data.answerSdp) {
          if (!appliedAnswer) {
            appliedAnswer = true;
            try {
              await this.pc.setRemoteDescription(
                new RTCSessionDescription({ type: 'answer', sdp: data.answerSdp }),
              );
            } catch (err) {
              console.warn('Audience setRemoteDescription warning:', err);
              onConnectionState('failed');
              return;
            }
          }
          const cands = data.answerCandidates || [];
          for (let i = appliedAnswerCandCount; i < cands.length; i += 1) {
            appliedAnswerCandCount = i + 1;
            try {
              await this.pc.addIceCandidate(
                new RTCIceCandidate(JSON.parse(cands[i]) as RTCIceCandidateInit),
              );
            } catch {
              // ignore
            }
          }
        }
      },
      () => {
        onConnectionState('failed');
      },
    );
    return true;
  }

  private attachAudienceSocket(ws: WebSocket): void {
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    if (this.wsKeepAliveTimer) {
      window.clearInterval(this.wsKeepAliveTimer);
    }
    this.wsKeepAliveTimer = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'ping' }));
        } catch {
          // ignore
        }
      }
    }, 20000);

    ws.onmessage = (evt) => {
      if (typeof evt.data === 'string') return;
      if (evt.data instanceof ArrayBuffer && evt.data.byteLength >= 4) {
        this.player?.enqueueFrame(evt.data);
      }
    };

    ws.onclose = () => {
      if (this.wsKeepAliveTimer) {
        window.clearInterval(this.wsKeepAliveTimer);
        this.wsKeepAliveTimer = null;
      }
      if (this.ws === ws) {
        this.ws = null;
      }
      if (!this.stopped && this.transport === 'ws' && this.lastJoinParams) {
        const lp = this.lastJoinParams;
        if (this.wsReconnectTimer) window.clearTimeout(this.wsReconnectTimer);
        this.wsReconnectTimer = window.setTimeout(async () => {
          if (this.stopped || this.transport !== 'ws') return;
          const url = buildWsUrl({
            meetingId: lp.meetingId,
            role: 'audience',
            viewerId: lp.viewerId,
            epoch: String(lp.sessionEpoch),
          });
          if (!url) return;
          const nextWs = await connectAudioWebSocket(url, 2500);
          if (nextWs && !this.stopped) {
            this.attachAudienceSocket(nextWs);
            lp.onConnectionState('connected');
          } else if (!this.stopped) {
            lp.onConnectionState('failed');
          }
        }, 1200);
      }
    };
  }

  public setMutedOutput(muted: boolean): void {
    this.mutedByListener = muted;
    this.player?.setMuted(muted);
    if (this.remoteAudioEl) {
      this.remoteAudioEl.muted = muted;
      if (!muted) {
        void this.remoteAudioEl.play().catch(() => {});
      }
    }
  }

  public async setSpeakerMic(enable: boolean): Promise<void> {
    if (this.audioCtx?.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }

    if (this.transport === 'ws') {
      if (enable) {
        if (!this.micStreamer && this.audioCtx) {
          this.micStreamer = new MicPcmStreamer(
            this.audioCtx,
            SENDER_KIND_SPEAKER,
            () => this.ws,
          );
        }
        await this.micStreamer?.start();
      } else {
        this.micStreamer?.setMuted(true);
      }
      return;
    }

    if (!this.transceiver) return;
    if (enable) {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Kifaa chako hakiauni kipaza sauti kwenye kivinjari.');
      }
      if (!this.micStream) {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
      }
      const track = this.micStream.getAudioTracks()[0];
      if (track) {
        track.enabled = true;
        await this.transceiver.sender.replaceTrack(track);
      }
    } else {
      const fallbackSilent = this.silentDest?.stream.getAudioTracks()[0] || null;
      await this.transceiver.sender.replaceTrack(fallbackSilent).catch(() => {});
      if (this.micStream) {
        this.micStream.getTracks().forEach((t) => t.stop());
        this.micStream = null;
      }
    }
  }

  public leave(): void {
    this.stopped = true;
    if (this.wsReconnectTimer) {
      window.clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
    if (this.wsKeepAliveTimer) {
      window.clearInterval(this.wsKeepAliveTimer);
      this.wsKeepAliveTimer = null;
    }
    this.micStreamer?.stop();
    this.micStreamer = null;
    this.player?.dispose();
    this.player = null;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    if (this.unsubPeer) {
      this.unsubPeer();
      this.unsubPeer = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    this.transceiver = null;
    try {
      this.silentOsc?.stop();
    } catch {
      // ignore
    }
    this.silentOsc = null;
    this.silentGain = null;
    this.silentDest = null;

    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.remoteAudioEl) {
      this.remoteAudioEl.pause();
      this.remoteAudioEl.srcObject = null;
    }
  }
}
