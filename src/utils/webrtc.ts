/**
 * WebRTC configuration and helpers optimized for low-latency, 
 * high-framerate motion screen sharing (movie watching).
 */

export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
  { urls: 'stun:stun4.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export interface ScreenCaptureOptions {
  frameRate: number;
  motionPreset: 'cinema' | 'smooth' | 'balanced';
  includeAudio: boolean;
}

/**
 * Capture user display with low-latency cinema settings.
 * Specifically disables echo cancellation and noise suppression
 * so system/movie audio isn't ducked or filtered like speech.
 */
export async function captureScreenStream(options: ScreenCaptureOptions): Promise<MediaStream> {
  const { frameRate, includeAudio } = options;

  const displayMediaOptions: DisplayMediaStreamOptions = {
    video: {
      frameRate: { ideal: frameRate, max: 60 },
      width: { ideal: 1920, max: 2560 },
      height: { ideal: 1080, max: 1440 },
      displaySurface: 'browser',
    },
    audio: includeAudio ? {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 2, // Stereo audio for movies
    } : false,
  };

  const stream = await navigator.mediaDevices.getDisplayMedia(displayMediaOptions);

  // Set contentHint to 'motion' on video tracks:
  // This is the secret to avoiding jitter on WebRTC! It instructs browsers
  // (Chrome/Edge/Firefox) to prioritize 60fps frame rate over static text sharpness.
  stream.getVideoTracks().forEach(track => {
    if ('contentHint' in track) {
      (track as any).contentHint = 'motion';
    }
  });

  return stream;
}

/**
 * Tune RTCRtpSender parameters for high bitrate and low-latency movie streaming.
 */
export async function optimizeSenderParameters(sender: RTCRtpSender, preset: 'cinema' | 'smooth' | 'balanced') {
  try {
    if (!sender.track || sender.track.kind !== 'video') return;

    const parameters = sender.getParameters();
    if (!parameters.encodings || parameters.encodings.length === 0) {
      parameters.encodings = [{}];
    }

    // Bitrate targets in bps
    const bitrateMap = {
      cinema: 6000000,  // 6 Mbps for high fidelity 1080p60
      smooth: 3500000,  // 3.5 Mbps for stable 1080p30
      balanced: 2000000, // 2 Mbps for low bandwidth
    };

    parameters.encodings[0].maxBitrate = bitrateMap[preset] || 4000000;
    parameters.encodings[0].networkPriority = 'high';
    parameters.encodings[0].priority = 'high';

    await sender.setParameters(parameters);
  } catch (err) {
    console.warn('Could not optimize sender parameters:', err);
  }
}

import type { JitterBufferStats } from '../types';

/**
 * Set low-latency jitter buffer target on the receiver to minimize delay.
 */
export function setLowLatencyJitterBuffer(receiver: RTCRtpReceiver, targetSeconds: number = 0.05) {
  try {
    if ('jitterBufferTarget' in receiver) {
      // W3C spec: jitterBufferTarget is in milliseconds (or DOMHighResTimeStamp)
      (receiver as any).jitterBufferTarget = Math.round(targetSeconds * 1000);
    }
  } catch (err) {
    // Graceful fallback if unsupported
  }
}

/**
 * Adaptive Jitter Buffer Controller
 * Dynamically adjusts the WebRTC playout buffer based on real-time network jitter
 * and packet loss metrics to achieve minimal latency while preventing packet drops and freezing.
 */
export class AdaptiveJitterBufferController {
  private receiver: RTCRtpReceiver;
  private intervalId: NodeJS.Timeout | null = null;
  private onStats?: (stats: JitterBufferStats) => void;
  private mode: 'adaptive' | 'ultra-low' | 'stable' = 'adaptive';

  // Statistics tracking
  private lastPacketsLost = 0;
  private lastPacketsReceived = 0;
  private currentTargetMs = 45; // Start at low-latency 45ms
  private measuredJitterMs = 0;
  private packetLossPercent = 0;
  private qualityStatus: 'optimal' | 'good' | 'degraded' | 'poor' = 'optimal';

  constructor(
    receiver: RTCRtpReceiver, 
    onStats?: (stats: JitterBufferStats) => void,
    initialMode: 'adaptive' | 'ultra-low' | 'stable' = 'adaptive'
  ) {
    this.receiver = receiver;
    this.onStats = onStats;
    this.mode = initialMode;

    // Apply initial buffer target
    this.applyTarget(this.currentTargetMs);
    this.startMonitoring();
  }

  private applyTarget(targetMs: number) {
    this.currentTargetMs = targetMs;
    setLowLatencyJitterBuffer(this.receiver, targetMs / 1000);
  }

  public setMode(mode: 'adaptive' | 'ultra-low' | 'stable') {
    this.mode = mode;
    if (mode === 'ultra-low') {
      this.applyTarget(35);
    } else if (mode === 'stable') {
      this.applyTarget(150);
    } else {
      this.evaluateAdaptive();
    }
    this.emitStats();
  }

  private async evaluateAdaptive() {
    if (this.mode === 'ultra-low') {
      this.applyTarget(35);
      return;
    }
    if (this.mode === 'stable') {
      this.applyTarget(150);
      return;
    }

    // Adaptive Calculation:
    // When network is clean (jitter < 15ms and loss < 1%), keep buffer tight (35-50ms).
    // If jitter spikes (e.g. 40ms) or packet loss increases (> 2%), smoothly increase buffer (80-160ms).
    let targetCandidate = 40;

    if (this.packetLossPercent > 4 || this.measuredJitterMs > 50) {
      // Heavy congestion or packet drops
      targetCandidate = Math.min(180, Math.max(90, this.measuredJitterMs * 2.2 + 40));
    } else if (this.packetLossPercent > 1 || this.measuredJitterMs > 20) {
      // Moderate jitter or minor packet loss
      targetCandidate = Math.min(110, Math.max(55, this.measuredJitterMs * 1.8 + 25));
    } else {
      // Pristine condition: ultra-low latency target!
      targetCandidate = 40;
    }

    // Exponential moving average to avoid abrupt buffer jumps
    const smoothedTarget = Math.round(this.currentTargetMs * 0.4 + targetCandidate * 0.6);
    this.applyTarget(smoothedTarget);
  }

  private startMonitoring() {
    this.intervalId = setInterval(async () => {
      try {
        if (!this.receiver) return;
        const statsReport = await this.receiver.getStats();
        
        let foundInbound = false;
        statsReport.forEach((report) => {
          if (report.type === 'inbound-rtp' && (report.kind === 'video' || report.kind === 'audio')) {
            foundInbound = true;
            
            // Jitter is reported in seconds in standard WebRTC stats
            const jitterSec = report.jitter || 0;
            this.measuredJitterMs = Math.round(jitterSec * 1000);

            // Calculate packet loss over the window
            const packetsLost = report.packetsLost || 0;
            const packetsReceived = report.packetsReceived || 0;

            const deltaLost = Math.max(0, packetsLost - this.lastPacketsLost);
            const deltaReceived = Math.max(0, packetsReceived - this.lastPacketsReceived);
            const totalPackets = deltaLost + deltaReceived;

            if (totalPackets > 0 && this.lastPacketsReceived > 0) {
              this.packetLossPercent = parseFloat(((deltaLost / totalPackets) * 100).toFixed(1));
            } else {
              this.packetLossPercent = 0;
            }

            this.lastPacketsLost = packetsLost;
            this.lastPacketsReceived = packetsReceived;

            // Classify connection quality
            if (this.packetLossPercent < 0.5 && this.measuredJitterMs < 20) {
              this.qualityStatus = 'optimal';
            } else if (this.packetLossPercent < 2.5 && this.measuredJitterMs < 40) {
              this.qualityStatus = 'good';
            } else if (this.packetLossPercent < 6 || this.measuredJitterMs < 80) {
              this.qualityStatus = 'degraded';
            } else {
              this.qualityStatus = 'poor';
            }
          }
        });

        if (foundInbound && this.mode === 'adaptive') {
          this.evaluateAdaptive();
        }

        this.emitStats();
      } catch (e) {
        // Fallback or non-critical stats error
      }
    }, 1800);
  }

  private emitStats() {
    if (this.onStats) {
      this.onStats({
        currentTargetMs: this.currentTargetMs,
        measuredJitterMs: this.measuredJitterMs,
        packetLossPercent: this.packetLossPercent,
        mode: this.mode,
        qualityStatus: this.qualityStatus,
      });
    }
  }

  public getStats(): JitterBufferStats {
    return {
      currentTargetMs: this.currentTargetMs,
      measuredJitterMs: this.measuredJitterMs,
      packetLossPercent: this.packetLossPercent,
      mode: this.mode,
      qualityStatus: this.qualityStatus,
    };
  }

  public destroy() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}

/**
 * Factory helper to attach an Adaptive Jitter Buffer Controller to a receiver.
 */
export function createAdaptiveJitterBuffer(
  receiver: RTCRtpReceiver,
  onStats?: (stats: JitterBufferStats) => void,
  initialMode: 'adaptive' | 'ultra-low' | 'stable' = 'adaptive'
): AdaptiveJitterBufferController {
  return new AdaptiveJitterBufferController(receiver, onStats, initialMode);
}

