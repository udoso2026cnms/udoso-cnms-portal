import {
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
  ],
  iceCandidatePoolSize: 2,
};

function gatherIceCandidates(
  pc: RTCPeerConnection,
  timeoutMs = 1300,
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
  remoteSource: MediaStreamAudioSourceNode | null;
  remoteGain: GainNode | null;
}

export class PresenterAudioBroadcaster {
  private audioCtx: AudioContext | null = null;
  private keepAliveOsc: OscillatorNode | null = null;
  private keepAliveGain: GainNode | null = null;
  private presenterMicStream: MediaStream | null = null;
  private presenterMicSource: MediaStreamAudioSourceNode | null = null;
  private presenterMicGain: GainNode | null = null;
  private everyoneDest: MediaStreamAudioDestinationNode | null = null;
  private presenterOnlyDest: MediaStreamAudioDestinationNode | null = null;
  private peers = new Map<string, ManagedPresenterPeer>();
  private processedPeerIds = new Set<string>();
  private approvedSpeakerId = '';
  private sessionEpoch = 1;
  private micOn = false;
  private onStatsChange?: (connectedCount: number) => void;

  constructor(onStatsChange?: (connectedCount: number) => void) {
    this.onStatsChange = onStatsChange;
  }

  public async start(sessionEpoch: number, initialMicOn: boolean): Promise<void> {
    this.stop();
    this.sessionEpoch = sessionEpoch;
    this.micOn = initialMicOn;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Kivinjari hiki hakiauni sauti ya mtandaoni (AudioContext).');
    }
    this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    this.everyoneDest = this.audioCtx.createMediaStreamDestination();
    this.presenterOnlyDest = this.audioCtx.createMediaStreamDestination();

    // Silent keep-alive oscillator so outgoing tracks stay active even while presenter is muted
    this.keepAliveOsc = this.audioCtx.createOscillator();
    this.keepAliveGain = this.audioCtx.createGain();
    this.keepAliveGain.gain.value = 0;
    this.keepAliveOsc.connect(this.keepAliveGain);
    this.keepAliveGain.connect(this.everyoneDest);
    this.keepAliveGain.connect(this.presenterOnlyDest);
    this.keepAliveOsc.start();

    this.presenterMicGain = this.audioCtx.createGain();
    this.presenterMicGain.gain.value = initialMicOn ? 1 : 0;
    this.presenterMicGain.connect(this.everyoneDest);
    this.presenterMicGain.connect(this.presenterOnlyDest);

    if (initialMicOn) {
      await this.ensureMicStream();
    }
  }

  private async ensureMicStream(): Promise<void> {
    if (!this.audioCtx || !this.presenterMicGain) return;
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
      this.presenterMicSource = this.audioCtx.createMediaStreamSource(this.presenterMicStream);
      this.presenterMicSource.connect(this.presenterMicGain);
    }
    this.presenterMicStream.getAudioTracks().forEach((t) => {
      t.enabled = this.micOn;
    });
  }

  public async setPresenterMic(enabled: boolean): Promise<void> {
    this.micOn = enabled;
    if (this.audioCtx?.state === 'suspended') {
      await this.audioCtx.resume();
    }
    if (enabled) {
      await this.ensureMicStream();
    }
    if (this.presenterMicGain) {
      this.presenterMicGain.gain.value = enabled ? 1 : 0;
    }
    if (this.presenterMicStream) {
      this.presenterMicStream.getAudioTracks().forEach((t) => {
        t.enabled = enabled;
      });
    }
  }

  public setApprovedSpeaker(viewerId: string): void {
    this.approvedSpeakerId = viewerId;
    const everyoneTrack = this.everyoneDest?.stream.getAudioTracks()[0] || null;
    const presenterOnlyTrack = this.presenterOnlyDest?.stream.getAudioTracks()[0] || null;

    this.peers.forEach((entry) => {
      const isApproved = Boolean(viewerId && entry.viewerId === viewerId);
      if (entry.remoteGain) {
        entry.remoteGain.gain.value = isApproved ? 1 : 0;
      }
      if (entry.remoteAudioEl) {
        entry.remoteAudioEl.muted = !isApproved;
        if (isApproved) {
          void entry.remoteAudioEl.play().catch(() => {});
        }
      }
      if (entry.sender) {
        const nextTrack = isApproved ? presenterOnlyTrack : everyoneTrack;
        if (nextTrack) {
          void entry.sender.replaceTrack(nextTrack).catch(() => {});
        }
      }
    });
  }

  private emitConnectedCount(): void {
    if (!this.onStatsChange) return;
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
    if (!this.audioCtx || !this.everyoneDest || !this.presenterOnlyDest) return;
    if (peerDoc.sessionEpoch !== this.sessionEpoch) return;
    if (peerDoc.status !== 'offering') return;
    if (this.processedPeerIds.has(peerDoc.id)) return;
    this.processedPeerIds.add(peerDoc.id);

    // Close any previous peer connection for the same viewerId
    this.peers.forEach((existing, key) => {
      if (existing.viewerId === peerDoc.viewerId && key !== peerDoc.id) {
        this.closePeerEntry(key);
      }
    });

    try {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const isApproved = Boolean(
        this.approvedSpeakerId && peerDoc.viewerId === this.approvedSpeakerId,
      );
      const outTrack = isApproved
        ? this.presenterOnlyDest.stream.getAudioTracks()[0]
        : this.everyoneDest.stream.getAudioTracks()[0];
      const outStream = isApproved ? this.presenterOnlyDest.stream : this.everyoneDest.stream;

      const sender = outTrack ? pc.addTrack(outTrack, outStream) : null;

      const managed: ManagedPresenterPeer = {
        peerId: peerDoc.id,
        viewerId: peerDoc.viewerId,
        pc,
        sender,
        remoteAudioEl: null,
        remoteSource: null,
        remoteGain: null,
      };
      this.peers.set(peerDoc.id, managed);

      pc.onconnectionstatechange = () => {
        this.emitConnectedCount();
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          this.closePeerEntry(peerDoc.id);
        }
      };

      pc.ontrack = (event) => {
        if (!this.audioCtx || !this.everyoneDest) return;
        const remoteStream = event.streams[0] || new MediaStream([event.track]);
        const currentlyApproved = Boolean(
          this.approvedSpeakerId && peerDoc.viewerId === this.approvedSpeakerId,
        );

        // Attach to audio element so Chromium decodes WebRTC stream into WebAudio reliably
        const audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.setAttribute('playsinline', 'true');
        audioEl.srcObject = remoteStream;
        audioEl.muted = !currentlyApproved;
        void audioEl.play().catch(() => {});

        const source = this.audioCtx.createMediaStreamSource(remoteStream);
        const gain = this.audioCtx.createGain();
        gain.gain.value = currentlyApproved ? 1 : 0;
        source.connect(gain);
        gain.connect(this.everyoneDest);

        managed.remoteAudioEl = audioEl;
        managed.remoteSource = source;
        managed.remoteGain = gain;
      };

      await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: peerDoc.offerSdp }));

      for (const rawCand of peerDoc.offerCandidates || []) {
        try {
          const parsed = JSON.parse(rawCand) as RTCIceCandidateInit;
          await pc.addIceCandidate(new RTCIceCandidate(parsed));
        } catch {
          // ignore malformed ICE candidate
        }
      }

      const answerPromise = gatherIceCandidates(pc, 1300);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const answerCandidates = await answerPromise;

      if (!pc.localDescription?.sdp) return;

      await updateDoc(doc(db, 'meetings', meetingId, 'audioPeers', peerDoc.id), {
        answerSdp: pc.localDescription.sdp.slice(0, 15900),
        answerCandidates,
        status: 'answered',
        updatedAt: serverTimestamp(),
      });
      this.emitConnectedCount();
    } catch (err) {
      console.warn('Audio presenter answer failed:', err);
      this.closePeerEntry(peerDoc.id);
    }
  }

  private closePeerEntry(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    try {
      entry.remoteSource?.disconnect();
    } catch {
      // ignore
    }
    try {
      entry.remoteGain?.disconnect();
    } catch {
      // ignore
    }
    if (entry.remoteAudioEl) {
      entry.remoteAudioEl.pause();
      entry.remoteAudioEl.srcObject = null;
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
    Array.from(this.peers.keys()).forEach((k) => this.closePeerEntry(k));
    this.peers.clear();
    this.processedPeerIds.clear();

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
    this.presenterMicSource = null;
    this.presenterMicGain = null;
    this.everyoneDest = null;
    this.presenterOnlyDest = null;

    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.emitConnectedCount();
  }
}

export class AudienceAudioListener {
  private pc: RTCPeerConnection | null = null;
  private transceiver: RTCRtpTransceiver | null = null;
  private micStream: MediaStream | null = null;
  private unsubPeer: (() => void) | null = null;
  private remoteAudioEl: HTMLAudioElement | null = null;
  private mutedByListener = false;
  private attempt = 0;

  public async join(params: {
    meetingId: string;
    officeId: OfficeId;
    viewerId: string;
    sessionEpoch: number;
    audioElement: HTMLAudioElement;
    onConnectionState: (state: 'connecting' | 'connected' | 'failed' | 'idle') => void;
  }): Promise<void> {
    this.leave();
    this.attempt += 1;
    const { meetingId, officeId, viewerId, sessionEpoch, audioElement, onConnectionState } = params;
    this.remoteAudioEl = audioElement;
    onConnectionState('connecting');

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.pc = pc;
    this.transceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });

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
    const gatherPromise = gatherIceCandidates(pc, 1300);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const offerCandidates = await gatherPromise;

    if (!pc.localDescription?.sdp) {
      onConnectionState('failed');
      return;
    }

    await setDoc(doc(db, 'meetings', meetingId, 'audioPeers', peerId), {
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

    let appliedAnswer = false;
    this.unsubPeer = onSnapshot(
      doc(db, 'meetings', meetingId, 'audioPeers', peerId),
      async (snap) => {
        if (!snap.exists() || appliedAnswer || !this.pc) return;
        const data = snap.data() as AudioPeerDoc;
        if (data.status === 'answered' && data.answerSdp) {
          appliedAnswer = true;
          try {
            await this.pc.setRemoteDescription(
              new RTCSessionDescription({ type: 'answer', sdp: data.answerSdp }),
            );
            for (const rawCand of data.answerCandidates || []) {
              try {
                await this.pc.addIceCandidate(
                  new RTCIceCandidate(JSON.parse(rawCand) as RTCIceCandidateInit),
                );
              } catch {
                // ignore malformed candidate
              }
            }
          } catch (err) {
            console.warn('Audience setRemoteDescription warning:', err);
            onConnectionState('failed');
          }
        }
      },
      () => {
        onConnectionState('failed');
      },
    );
  }

  public setMutedOutput(muted: boolean): void {
    this.mutedByListener = muted;
    if (this.remoteAudioEl) {
      this.remoteAudioEl.muted = muted;
      if (!muted) {
        void this.remoteAudioEl.play().catch(() => {});
      }
    }
  }

  public async setSpeakerMic(enable: boolean): Promise<void> {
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
      await this.transceiver.sender.replaceTrack(null).catch(() => {});
      if (this.micStream) {
        this.micStream.getTracks().forEach((t) => t.stop());
        this.micStream = null;
      }
    }
  }

  public leave(): void {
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
    if (this.remoteAudioEl) {
      this.remoteAudioEl.pause();
      this.remoteAudioEl.srcObject = null;
    }
  }
}
