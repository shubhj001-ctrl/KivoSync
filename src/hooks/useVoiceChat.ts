import { useCallback, useEffect, useRef, useState } from 'react';
import type { Participant } from '../types';
import { ICE_SERVERS } from '../utils/webrtc';

interface VoicePeerEntry {
  peerId: string;
  pc: RTCPeerConnection;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  audioEl: HTMLAudioElement | null;
  webrtcConnected: boolean;
  hasRemoteAudioTrack: boolean;
  createdAt: number;
  iceRestartTimer: ReturnType<typeof setTimeout> | null;
}

interface UseVoiceChatOptions {
  currentUser: Participant | null;
  participants: Participant[];
  safeSend: (payload: object) => void;
  onNotice?: (message: string) => void;
}

const TARGET_SAMPLE_RATE = 16000;
const WEBRTC_FALLBACK_GRACE_MS = 2500;

function downsampleToInt16(input: Float32Array, inputSampleRate: number, outputSampleRate: number): Int16Array {
  if (inputSampleRate === outputSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / outputSampleRate;
  const outputLength = Math.floor(input.length / ratio);
  const out = new Int16Array(outputLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < outputLength) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i++) {
      accum += input[i];
      count++;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }

  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export function useVoiceChat({
  currentUser,
  participants,
  safeSend,
  onNotice,
}: UseVoiceChatOptions) {
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);

  const currentUserRef = useRef<Participant | null>(currentUser);
  const participantsRef = useRef<Participant[]>(participants);
  const safeSendRef = useRef(safeSend);
  const onNoticeRef = useRef(onNotice);

  const micStreamRef = useRef<MediaStream | null>(null);
  const micEnabledAtRef = useRef<number>(0);
  const isSelfMicLiveRef = useRef<boolean>(false);
  const micToggleInFlightRef = useRef<boolean>(false);

  const voicePeersRef = useRef<Map<string, VoicePeerEntry>>(new Map());

  // Fallback PCM capture & playback nodes
  const captureCtxRef = useRef<AudioContext | null>(null);
  const captureSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const captureProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const captureMuteGainRef = useRef<GainNode | null>(null);

  const playbackCtxRef = useRef<AudioContext | null>(null);
  const peerNextPlayTimeRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    participantsRef.current = participants;
  }, [participants]);

  useEffect(() => {
    safeSendRef.current = safeSend;
  }, [safeSend]);

  useEffect(() => {
    onNoticeRef.current = onNotice;
  }, [onNotice]);

  const sendVoiceSignal = useCallback((targetPeerId: string, signal: unknown) => {
    safeSendRef.current({
      type: 'webrtc_signal',
      channel: 'voice',
      targetPeerId,
      signal,
    });
  }, []);

  const tryPlayAudioElement = useCallback((audioEl: HTMLAudioElement) => {
    audioEl.muted = false;
    audioEl.volume = 1.0;
    const playPromise = audioEl.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          // Successfully playing
        })
        .catch((err) => {
          console.warn('[VoiceRTC] Speaker playback blocked by browser autoplay policy:', err);
          setNeedsAudioUnlock(true);
        });
    }
  }, []);

  const unlockVoiceAudio = useCallback(async () => {
    let anyStillBlocked = false;

    const audioEls: HTMLAudioElement[] = [];
    voicePeersRef.current.forEach((entry) => {
      if (entry.audioEl) audioEls.push(entry.audioEl);
    });

    for (const el of audioEls) {
      try {
        el.muted = false;
        el.volume = 1.0;
        await el.play();
      } catch {
        anyStillBlocked = true;
      }
    }

    if (playbackCtxRef.current && playbackCtxRef.current.state === 'suspended') {
      try {
        await playbackCtxRef.current.resume();
      } catch {
        anyStillBlocked = true;
      }
    }

    if (!anyStillBlocked) {
      setNeedsAudioUnlock(false);
    }
  }, []);

  // Automatically unlock audio on any user interaction (both pre-warming playback and resolving autoplay blocks)
  useEffect(() => {
    const handleGesture = () => {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx && (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed')) {
        try {
          playbackCtxRef.current = new AudioCtx();
        } catch {}
      }
      if (playbackCtxRef.current && playbackCtxRef.current.state === 'suspended') {
        void playbackCtxRef.current.resume().catch(() => {});
      }
      if (needsAudioUnlock) {
        void unlockVoiceAudio();
      }
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('touchstart', handleGesture, { passive: true });
    window.addEventListener('click', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('touchstart', handleGesture);
      window.removeEventListener('click', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, [needsAudioUnlock, unlockVoiceAudio]);

  const stopFallbackCapture = useCallback(() => {
    try {
      captureProcessorRef.current?.disconnect();
    } catch {}
    try {
      captureSourceRef.current?.disconnect();
    } catch {}
    try {
      captureMuteGainRef.current?.disconnect();
    } catch {}
    captureProcessorRef.current = null;
    captureSourceRef.current = null;
    captureMuteGainRef.current = null;

    if (captureCtxRef.current) {
      try {
        void captureCtxRef.current.close();
      } catch {}
      captureCtxRef.current = null;
    }
  }, []);

  const startFallbackCapture = useCallback((stream: MediaStream, prewarmedCtx?: AudioContext | null) => {
    stopFallbackCapture();

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = prewarmedCtx && prewarmedCtx.state !== 'closed' ? prewarmedCtx : new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      processor.onaudioprocess = (event) => {
        if (!isSelfMicLiveRef.current) return;
        const me = currentUserRef.current;
        if (!me) return;

        const now = Date.now();
        // Give WebRTC P2P a brief head-start before falling back to WS relay
        if (now - micEnabledAtRef.current < WEBRTC_FALLBACK_GRACE_MS) return;

        const fallbackPeerIds: string[] = [];
        for (const p of participantsRef.current) {
          if (p.id === me.id) continue;
          const entry = voicePeersRef.current.get(p.id);
          if (!entry || !entry.webrtcConnected) {
            // Only relay to peers whose PC has been trying for at least the grace window or doesn't exist yet
            if (!entry || now - entry.createdAt >= WEBRTC_FALLBACK_GRACE_MS) {
              fallbackPeerIds.push(p.id);
            }
          }
        }

        if (fallbackPeerIds.length === 0) return;

        const inputData = event.inputBuffer.getChannelData(0);
        // Simple silence gate to avoid wasting bandwidth on pure digital zero
        let energy = 0;
        for (let i = 0; i < inputData.length; i += 8) {
          energy += Math.abs(inputData[i]);
        }
        if (energy < 0.0005) return;

        const pcm16 = downsampleToInt16(inputData, ctx.sampleRate, TARGET_SAMPLE_RATE);
        const pcmBase64 = int16ToBase64(pcm16);

        safeSendRef.current({
          type: 'voice_audio_chunk',
          pcm: pcmBase64,
          sampleRate: TARGET_SAMPLE_RATE,
          targetPeerIds: fallbackPeerIds,
        });
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      captureCtxRef.current = ctx;
      captureSourceRef.current = source;
      captureProcessorRef.current = processor;
      captureMuteGainRef.current = silentGain;
    } catch (err) {
      console.warn('[VoiceRTC] Could not initialize fallback audio capture:', err);
    }
  }, [stopFallbackCapture]);

  const cleanupVoicePeer = useCallback((peerId: string) => {
    const entry = voicePeersRef.current.get(peerId);
    if (!entry) return;

    if (entry.iceRestartTimer) {
      clearTimeout(entry.iceRestartTimer);
      entry.iceRestartTimer = null;
    }

    if (entry.audioEl) {
      try {
        entry.audioEl.pause();
        entry.audioEl.srcObject = null;
        entry.audioEl.remove();
      } catch {}
      entry.audioEl = null;
    }

    try {
      entry.pc.onnegotiationneeded = null;
      entry.pc.onicecandidate = null;
      entry.pc.ontrack = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.oniceconnectionstatechange = null;
      entry.pc.close();
    } catch {}

    voicePeersRef.current.delete(peerId);
    peerNextPlayTimeRef.current.delete(peerId);
  }, []);

  const negotiatePeer = useCallback(async (entry: VoicePeerEntry, iceRestart: boolean = false) => {
    const { pc, peerId } = entry;
    if (pc.signalingState === 'closed') return;
    if (entry.makingOffer) return;
    if (!iceRestart && pc.signalingState !== 'stable') return;

    try {
      entry.makingOffer = true;
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: false,
        iceRestart,
      });
      if (pc.signalingState !== 'stable' && !iceRestart) return;
      await pc.setLocalDescription(offer);
      if (pc.localDescription) {
        sendVoiceSignal(peerId, pc.localDescription);
      }
    } catch (err) {
      console.warn(`[VoiceRTC] Offer negotiation failed for peer ${peerId}:`, err);
    } finally {
      entry.makingOffer = false;
    }
  }, [sendVoiceSignal]);

  const getOrCreateVoicePeer = useCallback((peerId: string): VoicePeerEntry => {
    const existing = voicePeersRef.current.get(peerId);
    if (existing && existing.pc.signalingState !== 'closed' && existing.pc.connectionState !== 'failed') {
      return existing;
    }
    if (existing) {
      cleanupVoicePeer(peerId);
    }

    const pc = new RTCPeerConnection({
      iceServers: ICE_SERVERS,
      bundlePolicy: 'max-bundle',
      iceCandidatePoolSize: 4,
    });

    const entry: VoicePeerEntry = {
      peerId,
      pc,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      pendingCandidates: [],
      audioEl: null,
      webrtcConnected: false,
      hasRemoteAudioTrack: false,
      createdAt: Date.now(),
      iceRestartTimer: null,
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendVoiceSignal(peerId, { candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate });
      }
    };

    pc.onnegotiationneeded = () => {
      if (pc.signalingState === 'stable') {
        void negotiatePeer(entry, false);
      }
    };

    pc.ontrack = (event) => {
      if (event.track.kind !== 'audio') return;
      entry.hasRemoteAudioTrack = true;

      const remoteAudioStream = new MediaStream([event.track]);

      if (!entry.audioEl) {
        const audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.muted = false;
        audioEl.volume = 1.0;
        audioEl.setAttribute('playsinline', 'true');
        audioEl.setAttribute('webkit-playsinline', 'true');
        audioEl.style.display = 'none';
        audioEl.dataset.voicePeer = peerId;
        document.body.appendChild(audioEl);
        entry.audioEl = audioEl;
      }

      entry.audioEl.srcObject = remoteAudioStream;
      tryPlayAudioElement(entry.audioEl);

      event.track.onunmute = () => {
        if (entry.audioEl) {
          tryPlayAudioElement(entry.audioEl);
        }
      };
    };

    const updateConnectionState = () => {
      const conn = pc.connectionState;
      const ice = pc.iceConnectionState;

      if (conn === 'connected' || ice === 'connected' || ice === 'completed') {
        entry.webrtcConnected = true;
        if (entry.iceRestartTimer) {
          clearTimeout(entry.iceRestartTimer);
          entry.iceRestartTimer = null;
        }
        // Retry playing remote audio once ICE connects
        if (entry.audioEl && entry.audioEl.paused && entry.hasRemoteAudioTrack) {
          tryPlayAudioElement(entry.audioEl);
        }
      } else if (conn === 'failed' || ice === 'failed') {
        entry.webrtcConnected = false;
        // Attempt an ICE restart if we are actively speaking
        if (isSelfMicLiveRef.current && !entry.iceRestartTimer) {
          entry.iceRestartTimer = setTimeout(() => {
            entry.iceRestartTimer = null;
            if (voicePeersRef.current.get(peerId) === entry && pc.signalingState !== 'closed') {
              void negotiatePeer(entry, true);
            }
          }, 1200);
        }
      } else if (conn === 'disconnected' || ice === 'disconnected') {
        entry.webrtcConnected = false;
      } else if (conn === 'closed') {
        entry.webrtcConnected = false;
      }
    };

    pc.onconnectionstatechange = updateConnectionState;
    pc.oniceconnectionstatechange = updateConnectionState;

    voicePeersRef.current.set(peerId, entry);
    return entry;
  }, [cleanupVoicePeer, negotiatePeer, sendVoiceSignal, tryPlayAudioElement]);

  const attachLocalMicToPeer = useCallback(async (entry: VoicePeerEntry, shouldNegotiate: boolean) => {
    const stream = micStreamRef.current;
    if (!stream) return;

    const audioTrack = stream.getAudioTracks().find((t) => t.readyState === 'live');
    if (!audioTrack) return;

    const { pc } = entry;
    if (pc.signalingState === 'closed') return;

    const existingSender = pc.getSenders().find((s) => s.track?.kind === 'audio');
    if (existingSender) {
      if (existingSender.track !== audioTrack) {
        try {
          await existingSender.replaceTrack(audioTrack);
        } catch (err) {
          console.warn('[VoiceRTC] replaceTrack failed:', err);
        }
      }
      return;
    }

    // Reuse an existing audio transceiver if one was created from a remote offer
    const audioTransceiver = pc.getTransceivers().find(
      (t) =>
        t.receiver.track?.kind === 'audio' ||
        t.sender.track?.kind === 'audio'
    );

    if (audioTransceiver) {
      try {
        await audioTransceiver.sender.replaceTrack(audioTrack);
        audioTransceiver.direction = 'sendrecv';
        if (shouldNegotiate && pc.signalingState === 'stable') {
          await negotiatePeer(entry, false);
        }
        return;
      } catch (err) {
        console.warn('[VoiceRTC] Reusing audio transceiver failed, falling back to addTrack:', err);
      }
    }

    pc.addTrack(audioTrack, stream);
    if (shouldNegotiate && pc.signalingState === 'stable') {
      await negotiatePeer(entry, false);
    }
  }, [negotiatePeer]);

  const connectVoiceToAllPeers = useCallback(async () => {
    const me = currentUserRef.current;
    if (!me || !micStreamRef.current) return;

    const others = participantsRef.current.filter((p) => p.id !== me.id);
    for (const peer of others) {
      const entry = getOrCreateVoicePeer(peer.id);
      await attachLocalMicToPeer(entry, true);
    }
  }, [attachLocalMicToPeer, getOrCreateVoicePeer]);

  const connectVoiceToPeer = useCallback(async (peerId: string, resetExisting: boolean = false) => {
    const me = currentUserRef.current;
    if (!me || peerId === me.id) return;
    if (!isSelfMicLiveRef.current || !micStreamRef.current) return;

    if (resetExisting) {
      cleanupVoicePeer(peerId);
    }

    const entry = getOrCreateVoicePeer(peerId);
    await attachLocalMicToPeer(entry, true);
  }, [attachLocalMicToPeer, cleanupVoicePeer, getOrCreateVoicePeer]);

  const flushPendingCandidates = useCallback(async (entry: VoicePeerEntry) => {
    if (!entry.pc.remoteDescription || !entry.pc.remoteDescription.type) return;
    const queued = [...entry.pendingCandidates];
    entry.pendingCandidates = [];
    for (const candidate of queued) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn('[VoiceRTC] Failed to add queued ICE candidate:', err);
      }
    }
  }, []);

  const handleVoiceSignal = useCallback(async (fromPeerId: string, signal: any) => {
    if (!fromPeerId || !signal) return;
    const me = currentUserRef.current;
    if (!me || fromPeerId === me.id) return;

    const entry = getOrCreateVoicePeer(fromPeerId);
    const { pc } = entry;
    const polite = me.id < fromPeerId;

    try {
      if (signal.type === 'offer' || signal.type === 'answer') {
        const isOffer = signal.type === 'offer';
        const readyForOffer =
          !entry.makingOffer &&
          (pc.signalingState === 'stable' || entry.isSettingRemoteAnswerPending);
        const offerCollision = isOffer && !readyForOffer;

        entry.ignoreOffer = !polite && offerCollision;
        if (entry.ignoreOffer) {
          return;
        }

        entry.isSettingRemoteAnswerPending = signal.type === 'answer';

        if (offerCollision) {
          await pc.setLocalDescription({ type: 'rollback' } as RTCSessionDescriptionInit).catch(() => {});
        }

        await pc.setRemoteDescription(new RTCSessionDescription(signal));
        entry.isSettingRemoteAnswerPending = false;

        await flushPendingCandidates(entry);

        if (isOffer) {
          // If our own mic is active, attach our track before answering so audio is bidirectional immediately
          if (isSelfMicLiveRef.current && micStreamRef.current) {
            await attachLocalMicToPeer(entry, false);
          }

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (pc.localDescription) {
            sendVoiceSignal(fromPeerId, pc.localDescription);
          }
        }
      } else if (signal.candidate) {
        if (!pc.remoteDescription || !pc.remoteDescription.type) {
          entry.pendingCandidates.push(signal.candidate);
        } else {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } catch (err) {
            if (!entry.ignoreOffer) {
              console.warn('[VoiceRTC] Error adding ICE candidate:', err);
            }
          }
        }
      }
    } catch (err) {
      entry.isSettingRemoteAnswerPending = false;
      console.warn(`[VoiceRTC] Signaling error with peer ${fromPeerId}:`, err);
    }
  }, [attachLocalMicToPeer, flushPendingCandidates, getOrCreateVoicePeer, sendVoiceSignal]);

  const handleVoiceAudioChunk = useCallback((fromPeerId: string, pcmBase64: string, sampleRate: number = TARGET_SAMPLE_RATE) => {
    if (!fromPeerId || !pcmBase64) return;
    if (fromPeerId === currentUserRef.current?.id) return;

    // If WebRTC P2P audio is already connected and delivering an unmuted track, skip WS fallback to prevent echo/doubling
    const entry = voicePeersRef.current.get(fromPeerId);
    if (entry && entry.webrtcConnected && entry.hasRemoteAudioTrack) {
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
        playbackCtxRef.current = new AudioCtx();
      }
      const ctx = playbackCtxRef.current;

      if (ctx.state === 'suspended') {
        void ctx.resume().then(() => {
          if (ctx.state === 'suspended') {
            setNeedsAudioUnlock(true);
          }
        }).catch(() => {
          setNeedsAudioUnlock(true);
        });
      }

      const float32 = base64ToFloat32(pcmBase64);
      if (float32.length === 0) return;

      const audioBuffer = ctx.createBuffer(1, float32.length, sampleRate);
      audioBuffer.getChannelData(0).set(float32);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      let nextTime = peerNextPlayTimeRef.current.get(fromPeerId) ?? now + 0.06;
      if (nextTime < now - 0.05 || nextTime > now + 0.45) {
        nextTime = now + 0.06;
      }

      source.start(nextTime);
      peerNextPlayTimeRef.current.set(fromPeerId, nextTime + audioBuffer.duration);
    } catch (err) {
      console.warn('[VoiceRTC] Failed to play fallback voice chunk:', err);
    }
  }, []);

  const stopLocalMicStream = useCallback(() => {
    isSelfMicLiveRef.current = false;
    stopFallbackCapture();
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      micStreamRef.current = null;
    }
  }, [stopFallbackCapture]);

  const setSelfMicMuted = useCallback(async (isMuted: boolean): Promise<boolean> => {
    if (micToggleInFlightRef.current) return false;
    micToggleInFlightRef.current = true;

    try {
      // Unlock speaker playback on this user gesture too
      void unlockVoiceAudio();

      if (!isMuted) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          onNoticeRef.current?.('Your browser does not support microphone capture.');
          return false;
        }

        // Pre-create & resume capture AudioContext synchronously inside click gesture (critical for iOS Safari)
        let prewarmedCaptureCtx: AudioContext | null = null;
        try {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            prewarmedCaptureCtx = new AudioCtx();
            if (prewarmedCaptureCtx.state === 'suspended') {
              void prewarmedCaptureCtx.resume().catch(() => {});
            }
          }
        } catch {}

        // Acquire a fresh mic stream if none exists or all tracks have ended
        const hasLiveTrack = Boolean(
          micStreamRef.current?.getAudioTracks().some((t) => t.readyState === 'live')
        );

        if (!hasLiveTrack) {
          stopLocalMicStream();
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          micStreamRef.current = stream;
        }

        micStreamRef.current?.getAudioTracks().forEach((t) => {
          t.enabled = true;
        });

        isSelfMicLiveRef.current = true;
        micEnabledAtRef.current = Date.now();

        // Establish WebRTC voice connections with all participants in the room
        await connectVoiceToAllPeers();

        // Start automatic WS PCM fallback capture (only transmits if a peer fails WebRTC ICE)
        if (micStreamRef.current) {
          startFallbackCapture(micStreamRef.current, prewarmedCaptureCtx);
        } else if (prewarmedCaptureCtx) {
          try {
            void prewarmedCaptureCtx.close();
          } catch {}
        }

        return true;
      } else {
        isSelfMicLiveRef.current = false;
        if (micStreamRef.current) {
          micStreamRef.current.getAudioTracks().forEach((t) => {
            t.enabled = false;
          });
        }
        stopFallbackCapture();
        return true;
      }
    } catch (err) {
      console.error('[VoiceRTC] Failed to enable microphone:', err);
      onNoticeRef.current?.('Microphone permission denied or unavailable.');
      return false;
    } finally {
      micToggleInFlightRef.current = false;
    }
  }, [connectVoiceToAllPeers, startFallbackCapture, stopFallbackCapture, stopLocalMicStream, unlockVoiceAudio]);

  // Keep local mic hardware state strictly synchronized with server-authoritative permissions & mute state
  useEffect(() => {
    if (!currentUser) return;
    const allowedToSpeak = Boolean(currentUser.canSpeak || currentUser.isHost || currentUser.isCreator);

    if (!allowedToSpeak) {
      if (micStreamRef.current) {
        stopLocalMicStream();
      }
      return;
    }

    if (currentUser.isMicMuted) {
      isSelfMicLiveRef.current = false;
      if (micStreamRef.current) {
        micStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });
      }
      stopFallbackCapture();
    }
  }, [currentUser?.canSpeak, currentUser?.isHost, currentUser?.isCreator, currentUser?.isMicMuted, stopFallbackCapture, stopLocalMicStream]);

  // Whenever participants change and our mic is actively unmuted, ensure every peer has our voice track
  useEffect(() => {
    if (!currentUser || !isSelfMicLiveRef.current || !micStreamRef.current) return;
    void connectVoiceToAllPeers();
  }, [participants, currentUser?.id, connectVoiceToAllPeers]);

  const cleanupAllVoice = useCallback(() => {
    stopLocalMicStream();
    const peerIds = Array.from(voicePeersRef.current.keys());
    peerIds.forEach((id) => cleanupVoicePeer(id));
    voicePeersRef.current.clear();
    peerNextPlayTimeRef.current.clear();

    if (playbackCtxRef.current) {
      try {
        void playbackCtxRef.current.close();
      } catch {}
      playbackCtxRef.current = null;
    }
    setNeedsAudioUnlock(false);
  }, [cleanupVoicePeer, stopLocalMicStream]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      cleanupAllVoice();
    };
  }, [cleanupAllVoice]);

  return {
    needsAudioUnlock,
    unlockVoiceAudio,
    setSelfMicMuted,
    handleVoiceSignal,
    handleVoiceAudioChunk,
    connectVoiceToPeer,
    cleanupVoicePeer,
    cleanupAllVoice,
  };
}
