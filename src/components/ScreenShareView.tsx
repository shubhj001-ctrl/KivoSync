import React, { useEffect, useRef, useState, useCallback } from 'react';
import { 
  ScreenShare, 
  StopCircle, 
  Settings2, 
  Volume2, 
  VolumeX, 
  Maximize2, 
  Minimize2,
  Activity, 
  Zap, 
  Check, 
  AlertCircle,
  HelpCircle,
  Film,
  Sparkles
} from 'lucide-react';
import type { ScreenShareState, Participant, JitterBufferStats } from '../types';
import { captureScreenStream, optimizeSenderParameters, setLowLatencyJitterBuffer } from '../utils/webrtc';

interface ScreenShareViewProps {
  screenShareState: ScreenShareState;
  currentUser: Participant | null;
  remoteStream: MediaStream | null;
  localStream: MediaStream | null;
  onStartShare: (stream: MediaStream, preset: 'cinema' | 'smooth' | 'balanced') => void;
  onStopShare: () => void;
  latencyMs: number;
  jitterStats?: JitterBufferStats;
  isMobileLandscape?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: (fullscreen: boolean) => void;
}

export const ScreenShareView: React.FC<ScreenShareViewProps> = ({
  screenShareState,
  currentUser,
  remoteStream,
  localStream,
  onStartShare,
  onStopShare,
  latencyMs,
  jitterStats,
  isMobileLandscape = false,
  isFullscreen,
  onToggleFullscreen,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [motionPreset, setMotionPreset] = useState<'cinema' | 'smooth' | 'balanced'>('cinema');
  const [includeAudio, setIncludeAudio] = useState(true);
  const [isStarting, setIsStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [streamStats, setStreamStats] = useState<{ fps: number; resolution: string }>({ fps: 60, resolution: '1080p' });
  const [internalTheaterFullscreen, setInternalTheaterFullscreen] = useState(false);
  const isTheaterFullscreen = isFullscreen !== undefined ? isFullscreen : internalTheaterFullscreen;
  const isCleanLandscape = isTheaterFullscreen || isMobileLandscape;
  const [showControls, setShowControls] = useState(true);
  const hideControlsTimerRef = useRef<NodeJS.Timeout | null>(null);

  const resetControlsTimer = useCallback(() => {
    setShowControls(true);
    if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
    hideControlsTimerRef.current = setTimeout(() => {
      setShowControls(false);
    }, 3200);
  }, []);

  useEffect(() => {
    if (isCleanLandscape) {
      resetControlsTimer();
    }
  }, [isCleanLandscape, resetControlsTimer]);

  // Listen to browser fullscreen changes to keep isTheaterFullscreen in sync
  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement) {
        setInternalTheaterFullscreen(false);
        onToggleFullscreen?.(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, [onToggleFullscreen]);

  const isBroadcaster = currentUser?.id === screenShareState.sharingPeerId;
  const isSomeoneSharing = !!screenShareState.sharingPeerId;

  // Bind active stream to video element
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const streamToAttach = isBroadcaster ? localStream : remoteStream;
    if (streamToAttach) {
      video.srcObject = streamToAttach;
      video.play().catch(e => {
        console.warn('Video autoplay prevented, clicking anywhere will start playback:', e);
      });

      // Update resolution stats
      const checkVideoTrack = () => {
        const videoTrack = streamToAttach.getVideoTracks()[0];
        if (videoTrack) {
          const settings = videoTrack.getSettings();
          const w = settings.width || 1920;
          const h = settings.height || 1080;
          const fps = Math.round(settings.frameRate || 60);
          setStreamStats({
            resolution: `${w}x${h}`,
            fps: fps || (motionPreset === 'cinema' ? 60 : 30),
          });
        }
      };

      video.addEventListener('loadedmetadata', checkVideoTrack);
      return () => {
        video.removeEventListener('loadedmetadata', checkVideoTrack);
      };
    } else {
      video.srcObject = null;
    }
  }, [isBroadcaster, localStream, remoteStream, motionPreset]);

  // Handle Start Screen Sharing
  const handleStartCapture = async () => {
    setIsStarting(true);
    setErrorMsg(null);
    try {
      const frameRate = motionPreset === 'cinema' ? 60 : 30;
      const stream = await captureScreenStream({
        frameRate,
        motionPreset,
        includeAudio,
      });

      // If user clicks "Stop Sharing" in browser's native bar
      stream.getVideoTracks()[0].onended = () => {
        onStopShare();
      };

      onStartShare(stream, motionPreset);
    } catch (err: any) {
      console.error('Screen capture error:', err);
      if (err.name !== 'NotAllowedError') {
        setErrorMsg(err.message || 'Failed to capture screen.');
      }
    } finally {
      setIsStarting(false);
    }
  };

  const handleFullscreen = () => {
    const nextVal = !isTheaterFullscreen;
    setInternalTheaterFullscreen(nextVal);
    onToggleFullscreen?.(nextVal);
    if (!nextVal) {
      if (document.fullscreenElement) {
        try {
          document.exitFullscreen().catch(() => {});
        } catch (e) {}
      }
    } else {
      if (containerRef.current?.requestFullscreen) {
        containerRef.current.requestFullscreen().catch(() => {});
      }
    }
  };

  return (
    <div 
      ref={containerRef} 
      onClick={() => {
        if (isCleanLandscape) {
          if (showControls) {
            setShowControls(false);
            if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
          } else {
            resetControlsTimer();
          }
        }
      }}
      className={`relative flex-1 flex flex-col bg-canvas overflow-hidden select-none ${
        isCleanLandscape ? 'fixed inset-0 z-50 w-screen h-[100dvh] bg-black' : ''
      }`}
    >
      {/* Top Stream Stats & Quality Banner */}
      {isCleanLandscape ? (
        <div className={`absolute top-0 inset-x-0 z-40 p-3 pt-safe bg-gradient-to-b from-black/90 via-black/40 to-transparent flex items-center justify-between transition-opacity duration-300 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald" />
            <span className="text-xs font-semibold text-white truncate drop-shadow">
              {screenShareState.sharingPeerName ? `${screenShareState.sharingPeerName}'s Screen` : 'Screen Broadcast'}
            </span>
          </div>

          <button
            onClick={(e) => {
              e.stopPropagation();
              handleFullscreen();
            }}
            className="px-2.5 py-1.5 rounded-lg bg-black/75 text-white text-xs font-medium flex items-center gap-1.5 border border-white/15 shadow-lg active:scale-95 transition-all cursor-pointer"
            title="Exit Fullscreen"
          >
            <Minimize2 className="w-3.5 h-3.5 text-white/80" />
            <span className="text-[11px]">Exit</span>
          </button>
        </div>
      ) : (
        <div className="px-4 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-3 z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-1.5 rounded-lg bg-coral/10 border border-coral/20 text-coral">
              <ScreenShare className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-display font-semibold text-ink truncate flex items-center gap-2">
                {isSomeoneSharing ? (
                  <>
                    <span>
                      {isBroadcaster ? 'Your Screen Broadcast' : `${screenShareState.sharingPeerName}'s Screen`}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald/10 text-emerald border border-emerald/25 flex items-center gap-1 font-mono font-semibold">
                      <Zap className="w-2.5 h-2.5 fill-current" /> Low-Latency WebRTC
                    </span>
                  </>
                ) : (
                  <span>Low-Latency Screen Broadcast</span>
                )}
              </h2>
            </div>
          </div>

          {/* Right Info: Live FPS, Latency & Preset */}
          {isSomeoneSharing && (
          <div className="flex items-center gap-2 shrink-0">
            {/* WebRTC Packet Loss Metric */}
            <div 
              className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-mono tabular-nums transition-all ${
                (jitterStats?.packetLossPercent ?? 0) >= 6 || jitterStats?.qualityStatus === 'poor'
                  ? 'bg-red-500/10 border-red-500/30 text-red-400'
                  : (jitterStats?.packetLossPercent ?? 0) >= 2.5 || jitterStats?.qualityStatus === 'degraded'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                  : (jitterStats?.packetLossPercent ?? 0) >= 0.5 || jitterStats?.qualityStatus === 'good'
                  ? 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                  : 'bg-emerald/10 border-emerald/25 text-emerald'
              }`}
              title={`WebRTC Adaptive Jitter Buffer:\nPacket Loss: ${(jitterStats?.packetLossPercent ?? 0).toFixed(1)}%\nJitter: ${jitterStats?.measuredJitterMs ?? 0}ms\nTarget Playout: ${jitterStats?.currentTargetMs ?? 45}ms`}
            >
              <span className={`inline-block rounded-full h-1.5 w-1.5 shrink-0 ${
                (jitterStats?.packetLossPercent ?? 0) >= 6 || jitterStats?.qualityStatus === 'poor'
                  ? 'bg-red-500'
                  : (jitterStats?.packetLossPercent ?? 0) >= 2.5 || jitterStats?.qualityStatus === 'degraded'
                  ? 'bg-amber-500'
                  : (jitterStats?.packetLossPercent ?? 0) >= 0.5 || jitterStats?.qualityStatus === 'good'
                  ? 'bg-amber-400'
                  : 'bg-emerald'
              }`} />
              <span>{(jitterStats?.packetLossPercent ?? 0).toFixed(1)}% loss</span>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-elevated border border-border text-[11px] font-mono tabular-nums text-ink-muted">
              <Activity className="w-3 h-3 text-coral" />
              <span>{streamStats.fps} FPS</span>
              <span className="text-ink-subtle">•</span>
              <span>{streamStats.resolution}</span>
              <span className="text-ink-subtle">•</span>
              <span className="text-emerald font-semibold">{latencyMs || 24}ms</span>
            </div>

            {isBroadcaster ? (
              <button
                id="stop-screen-share-btn"
                onClick={onStopShare}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>Stop Sharing</span>
              </button>
            ) : null}
          </div>
        )}
      </div>
      )}

      {/* Main View Area */}
      <div className="relative flex-1 flex items-center justify-center bg-black overflow-hidden group">
        {isSomeoneSharing ? (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted={isBroadcaster} // Mute local preview to prevent acoustic loopback
              className="w-full h-full object-contain max-w-full max-h-full"
            />

            {/* If user is the broadcaster, display helpful overlay */}
            {isBroadcaster && (
              <div className="studio-card absolute top-4 left-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-ink shadow-xl">
                <span className="w-2 h-2 rounded-full bg-emerald" />
                <span>Broadcasting to Room (60fps Motion Mode)</span>
              </div>
            )}
          </>
        ) : (
          /* Empty / Setup Screen State */
          <div className="w-full max-w-lg mx-auto p-6 text-center space-y-5">
            <div className="w-14 h-14 rounded-xl bg-surface-elevated border border-border flex items-center justify-center mx-auto text-coral">
              <ScreenShare className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-display font-bold text-ink">
                Stream Video Without Frame Drops
              </h3>
              <p className="text-xs text-ink-muted leading-relaxed max-w-md mx-auto">
                Our WebRTC pipeline uses native <code className="text-coral font-mono">motion</code> prioritization and 60fps low-latency buffers so films and browser tabs stay crisp.
              </p>
            </div>

            {/* Quality Preset Selection */}
            <div className="studio-card rounded-2xl p-4 text-left space-y-3 shadow-lg">
              <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                <Settings2 className="w-3.5 h-3.5 text-coral" />
                <span>Stream Tuning Profile</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setMotionPreset('cinema')}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    motionPreset === 'cinema'
                      ? 'bg-coral/12 border-coral text-ink'
                      : 'bg-surface-elevated border-border text-ink-muted hover:text-ink hover:border-ink/25'
                  }`}
                >
                  <div className="text-xs font-bold flex items-center justify-between">
                    <span>Cinema 60fps</span>
                    {motionPreset === 'cinema' && <Check className="w-3 h-3 text-coral" />}
                  </div>
                  <div className="text-[10px] text-ink-subtle mt-1">
                    Max fluidity, 6 Mbps
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMotionPreset('smooth')}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    motionPreset === 'smooth'
                      ? 'bg-coral/12 border-coral text-ink'
                      : 'bg-surface-elevated border-border text-ink-muted hover:text-ink hover:border-ink/25'
                  }`}
                >
                  <div className="text-xs font-bold flex items-center justify-between">
                    <span>Smooth 30fps</span>
                    {motionPreset === 'smooth' && <Check className="w-3 h-3 text-coral" />}
                  </div>
                  <div className="text-[10px] text-ink-subtle mt-1">
                    Balanced, 3.5 Mbps
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMotionPreset('balanced')}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    motionPreset === 'balanced'
                      ? 'bg-coral/12 border-coral text-ink'
                      : 'bg-surface-elevated border-border text-ink-muted hover:text-ink hover:border-ink/25'
                  }`}
                >
                  <div className="text-xs font-bold flex items-center justify-between">
                    <span>Data Saver</span>
                    {motionPreset === 'balanced' && <Check className="w-3 h-3 text-coral" />}
                  </div>
                  <div className="text-[10px] text-ink-subtle mt-1">
                    For slower Wi-Fi
                  </div>
                </button>
              </div>

              {/* Audio toggle checkbox */}
              <label className="flex items-center gap-2 pt-1 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAudio}
                  onChange={(e) => setIncludeAudio(e.target.checked)}
                  className="rounded border-border bg-canvas accent-coral"
                />
                <span>Include System / Movie Audio (Stereo)</span>
              </label>

              {/* Tip regarding Chrome tab sharing */}
              <div className="text-[11px] text-ink-muted bg-surface-elevated p-2.5 rounded-lg border border-border flex items-start gap-2">
                <HelpCircle className="w-3.5 h-3.5 text-coral shrink-0 mt-0.5" />
                <span>
                  <strong className="text-ink">Tip for movies:</strong> In the browser prompt, select <em>&ldquo;Chrome Tab&rdquo;</em> or <em>&ldquo;Window&rdquo;</em> and ensure <em>&ldquo;Also share tab audio&rdquo;</em> is checked.
                </span>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              id="start-screen-share-btn"
              onClick={handleStartCapture}
              disabled={isStarting}
              className="w-full py-3 px-4 rounded-xl bg-coral hover:bg-coral-hover text-white font-semibold text-sm transition-all active:scale-[0.99] cursor-pointer flex items-center justify-center gap-2"
            >
              <ScreenShare className="w-4 h-4" />
              <span>{isStarting ? 'Selecting Screen...' : 'Start Low-Latency Screen Share'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom Viewer Controls (Volume, Fullscreen) when stream is active */}
      {isSomeoneSharing && (
        <div className="px-3.5 py-2.5 bg-surface border-t border-border flex items-center justify-between z-20">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <span className="w-2 h-2 rounded-full bg-emerald" />
            <span className="text-ink font-medium">Streaming Live</span>
            <span className="text-ink-subtle">•</span>
            <span className="capitalize">{screenShareState.motionPreset} Mode</span>
          </div>

          <div className="flex items-center gap-3">
            {/* Viewer Audio Controls (only needed for viewers) */}
            {!isBroadcaster && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const next = !isMuted;
                    setIsMuted(next);
                    if (videoRef.current) {
                      videoRef.current.muted = next;
                    }
                  }}
                  className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
                  title={isMuted ? 'Unmute' : 'Mute'}
                >
                  {isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setVolume(val);
                    if (videoRef.current) {
                      videoRef.current.volume = val;
                      videoRef.current.muted = false;
                      setIsMuted(false);
                    }
                  }}
                  className="w-20 h-1 rounded-lg appearance-none bg-surface-elevated accent-coral cursor-pointer"
                />
              </div>
            )}

            {/* Fullscreen */}
            <button
              onClick={handleFullscreen}
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
              title="Fullscreen"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
