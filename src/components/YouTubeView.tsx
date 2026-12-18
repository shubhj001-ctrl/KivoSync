import React, { useEffect, useRef, useState, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  RotateCw, 
  Volume2, 
  VolumeX, 
  Maximize2, 
  Minimize2,
  X,
  Film, 
  Radio, 
  Lock, 
  CheckCircle,
  Activity,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  Search
} from 'lucide-react';
import type { YouTubeState, JitterBufferStats } from '../types';
import { formatTime } from '../utils/youtube';
import { unlockSoundEffects } from '../utils/audio';
import { YouTubeSearchLibrary } from './YouTubeSearchLibrary';

interface YouTubeViewProps {
  youtubeState: YouTubeState;
  isHost: boolean;
  currentUserId?: string;
  hostName: string;
  jitterStats?: JitterBufferStats;
  latencyMs?: number;
  isMobileLandscape?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: (fullscreen: boolean) => void;
  isWatchSearchOpen?: boolean;
  onToggleWatchSearch?: () => void;
  onResyncNotice?: (notice: string | null) => void;
  onControl: (control: {
    action: 'play' | 'pause' | 'seek' | 'change_video' | 'rate' | 'heartbeat';
    time?: number;
    videoId?: string;
    title?: string;
    author?: string;
    playbackRate?: number;
  }) => void;
}

export const YouTubeView: React.FC<YouTubeViewProps> = ({
  youtubeState,
  isHost,
  currentUserId,
  hostName,
  jitterStats,
  latencyMs = 0,
  isMobileLandscape = false,
  isFullscreen,
  onToggleFullscreen,
  isWatchSearchOpen = false,
  onToggleWatchSearch,
  onResyncNotice,
  onControl,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const [isPlayerReady, setIsPlayerReady] = useState(false);
  const [currentLocalTime, setCurrentLocalTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(90);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [isControlsCollapsed, setIsControlsCollapsed] = useState(false);
  const [driftOffset, setDriftOffset] = useState<number | null>(null);
  const [resyncStatus, setResyncStatus] = useState<'idle' | 'resyncing' | 'synced'>('synced');
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [isBufferingLong, setIsBufferingLong] = useState(false);
  const errorRetryCountRef = useRef<number>(0);
  const bufferingNoticeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastForcedSeekTimeRef = useRef<number>(0);
  const lastBufferingAtRef = useRef<number>(0);
  const lastHeartbeatTimeRef = useRef<number>(0);
  const lastAppliedSyncVersionRef = useRef<number>(-1);
  const selfTriggeredTimerRef = useRef<NodeJS.Timeout | null>(null);
  const resyncNoticeTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Multi-tap seek accumulator (+10s / -10s rapid taps stack before committing a single video load)
  const [pendingSeekDelta, setPendingSeekDelta] = useState<number>(0);
  const [pendingSeekTarget, setPendingSeekTarget] = useState<number | null>(null);
  const pendingSeekTargetRef = useRef<number | null>(null);
  const pendingSeekDeltaRef = useRef<number>(0);
  const seekCommitTimerRef = useRef<NodeJS.Timeout | null>(null);
  const onResyncNoticeRef = useRef(onResyncNotice);
  onResyncNoticeRef.current = onResyncNotice;
  const latencyMsRef = useRef(latencyMs);
  latencyMsRef.current = latencyMs;
  const jitterStatsRef = useRef(jitterStats);
  jitterStatsRef.current = jitterStats;

  const showHeaderResyncNotice = useCallback((notice: string, durationMs = 2800) => {
    if (resyncNoticeTimerRef.current) clearTimeout(resyncNoticeTimerRef.current);
    onResyncNoticeRef.current?.(notice);
    resyncNoticeTimerRef.current = setTimeout(() => {
      onResyncNoticeRef.current?.(null);
      resyncNoticeTimerRef.current = null;
    }, durationMs);
  }, []);

  const clearPendingSeek = useCallback(() => {
    if (seekCommitTimerRef.current) {
      clearTimeout(seekCommitTimerRef.current);
      seekCommitTimerRef.current = null;
    }
    pendingSeekTargetRef.current = null;
    pendingSeekDeltaRef.current = 0;
    setPendingSeekTarget(null);
    setPendingSeekDelta(0);
  }, []);

  useEffect(() => {
    return () => {
      if (seekCommitTimerRef.current) clearTimeout(seekCommitTimerRef.current);
      if (resyncNoticeTimerRef.current) clearTimeout(resyncNoticeTimerRef.current);
      onResyncNoticeRef.current?.(null);
    };
  }, []);

  // Fullscreen and Theater mode state (specifically optimized for mobile browsers)
  const [internalTheaterFullscreen, setInternalTheaterFullscreen] = useState(false);
  const isTheaterFullscreen = isFullscreen !== undefined ? isFullscreen : internalTheaterFullscreen;
  const isCleanLandscape = isTheaterFullscreen || isMobileLandscape;
  const [showFullscreenControls, setShowFullscreenControls] = useState(true);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Mobile Audio / Autoplay Unlock state (only activated if browser actually blocks unmuted autoplay)
  const [requiresUserInteraction, setRequiresUserInteraction] = useState(false);
  const [showGuestLockedNotice, setShowGuestLockedNotice] = useState(false);

  // Avoid echo loops & stale closures inside YouTube iframe event callbacks
  const isSelfTriggered = useRef(false);
  const lastStateAction = useRef<string | null>(null);
  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;
  const currentUserIdRef = useRef(currentUserId);
  currentUserIdRef.current = currentUserId;
  const youtubeStateRef = useRef(youtubeState);
  youtubeStateRef.current = youtubeState;
  const onControlRef = useRef(onControl);
  onControlRef.current = onControl;

  // Only ONE admin (the active controller who last operated playback) emits gentle drift heartbeats.
  // All other admins and regular users continuously sync to the server's authoritative playhead!
  const isActiveController = Boolean(
    isHost &&
      (!youtubeState.activeControllerId ||
        (currentUserId && youtubeState.activeControllerId === currentUserId))
  );

  const markSelfTriggered = useCallback((durationMs = 600) => {
    isSelfTriggered.current = true;
    if (selfTriggeredTimerRef.current) clearTimeout(selfTriggeredTimerRef.current);
    selfTriggeredTimerRef.current = setTimeout(() => {
      isSelfTriggered.current = false;
    }, durationMs);
  }, []);

  // Auto-hide controls overlay in fullscreen mode
  const resetFullscreenControlsTimer = useCallback(() => {
    setShowFullscreenControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    controlsTimeoutRef.current = setTimeout(() => {
      setShowFullscreenControls(false);
    }, 3200);
  }, []);

  // When entering clean landscape mode or fullscreen, flash controls briefly then auto-hide
  useEffect(() => {
    if (isCleanLandscape) {
      resetFullscreenControlsTimer();
    }
  }, [isCleanLandscape, resetFullscreenControlsTimer]);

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

  // Toggle fullscreen mode (Universal for iOS Safari, Android Chrome, and Desktop)
  const handleToggleFullscreen = () => {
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
      resetFullscreenControlsTimer();
      // Try native fullscreen API if available (Android & Desktop)
      if (containerRef.current && containerRef.current.requestFullscreen) {
        containerRef.current.requestFullscreen().catch(() => {
          // Fallback seamlessly to in-app mobile fixed overlay (perfect for iOS Safari)
        });
      }
    }
  };

  // Initialize YouTube Player with iOS/Android mobile compatibility
  useEffect(() => {
    let checkInterval: NodeJS.Timeout | null = null;

    const initPlayer = () => {
      if (!window.YT || !window.YT.Player) {
        return false;
      }

      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch (e) {}
      }

      try {
        playerRef.current = new window.YT.Player('yt-player-iframe', {
          videoId: youtubeState.videoId,
          playerVars: {
            autoplay: 1, // Attempt autoplay
            controls: 0, // Hide YouTube native controls to guarantee synchronized room controls
            disablekb: 1,
            enablejsapi: 1,
            fs: 0,
            iv_load_policy: 3, // Disable annotations, popups, and cards
            modestbranding: 1,
            rel: 0,
            playsinline: 1, // CRITICAL for iOS Safari and Android Chrome! Prevents native fullscreen takeover
            origin: window.location.origin,
            widget_referrer: window.location.origin,
          },
          events: {
            onReady: (event: any) => {
              setIsPlayerReady(true);
              setDuration(event.target.getDuration() || 0);

              // Mobile browsers require muted autoplay or user touch
              event.target.setVolume(volume);

              const latestYt = youtubeStateRef.current;
              let initialTime = latestYt.currentTime || 0;
              if (latestYt.state === 'playing') {
                const elapsed = Math.max(0, (Date.now() - latestYt.lastUpdated) / 1000);
                initialTime += elapsed * (latestYt.playbackRate || 1);
              }

              // Sync initial position
              if (initialTime > 0) {
                markSelfTriggered(600);
                event.target.seekTo(initialTime, true);
              }

              if (latestYt.state === 'playing') {
                lastStateAction.current = 'play';
                event.target.playVideo();
                // Probe if mobile browser blocked unmuted autoplay; fallback to muted playback so video stays synced
                setTimeout(() => {
                  try {
                    const st = event.target.getPlayerState();
                    if (st !== 1 && st !== 3) {
                      if (typeof event.target.mute === 'function') event.target.mute();
                      setIsMuted(true);
                      event.target.playVideo();
                      setRequiresUserInteraction(true);
                    } else {
                      setRequiresUserInteraction(false);
                    }
                  } catch {}
                }, 650);
              } else {
                lastStateAction.current = 'pause';
                event.target.pauseVideo();
                setRequiresUserInteraction(false);
              }
            },
            onStateChange: (event: any) => {
              // 1 = playing, 2 = paused, 0 = ended, 3 = buffering
              if (event.data === 3) {
                lastBufferingAtRef.current = performance.now();
                if (bufferingNoticeTimerRef.current) clearTimeout(bufferingNoticeTimerRef.current);
                bufferingNoticeTimerRef.current = setTimeout(() => {
                  setIsBufferingLong(true);
                }, 2200);
              } else {
                if (bufferingNoticeTimerRef.current) {
                  clearTimeout(bufferingNoticeTimerRef.current);
                  bufferingNoticeTimerRef.current = null;
                }
                setIsBufferingLong(false);
                if (event.data === 1) {
                  setPlaybackError(null);
                  errorRetryCountRef.current = 0;
                }
              }
              const latestYt = youtubeStateRef.current;
              const currentIsHost = isHostRef.current;

              // STRICT RULE: ONLY ROOM ADMINS CAN EMIT STATE CHANGES
              if (!currentIsHost) {
                // If room is paused and guest player starts playing, immediately freeze guest player
                if (latestYt.state === 'paused' && event.data === 1 && !isSelfTriggered.current) {
                  try {
                    event.target.pauseVideo();
                  } catch (e) {}
                }
                return;
              }

              if (isSelfTriggered.current) {
                return;
              }

              // Do not re-broadcast state changes that merely match the server's current state
              const time = event.target.getCurrentTime();
              if (event.data === 1 && latestYt.state !== 'playing' && lastStateAction.current !== 'play') {
                lastStateAction.current = 'play';
                onControlRef.current({ action: 'play', time });
              } else if (event.data === 2 && latestYt.state !== 'paused' && lastStateAction.current !== 'pause') {
                lastStateAction.current = 'pause';
                onControlRef.current({ action: 'pause', time });
              }
            },
            onError: (err: any) => {
              const code = Number(err?.data || 0);
              console.warn('YouTube Player error:', code);
              const nonEmbeddable = code === 101 || code === 150 || code === 100;
              if (!nonEmbeddable && errorRetryCountRef.current < 1) {
                errorRetryCountRef.current += 1;
                setTimeout(() => {
                  try {
                    const p = playerRef.current;
                    const yt = youtubeStateRef.current;
                    if (p && typeof p.loadVideoById === 'function' && yt.videoId) {
                      p.loadVideoById({ videoId: yt.videoId, startSeconds: yt.currentTime || 0 });
                    }
                  } catch {}
                }, 1400);
                return;
              }
              setPlaybackError(
                nonEmbeddable
                  ? 'The video creator disabled embedded playback. Pick another video to continue.'
                  : 'Playback interrupted on this connection. Tap retry to reconnect.'
              );
            },
          },
        });
        return true;
      } catch (err) {
        console.error('Error initializing YouTube player:', err);
        return false;
      }
    };

    setPlaybackError(null);
    setIsBufferingLong(false);
    errorRetryCountRef.current = 0;

    if (!initPlayer()) {
      checkInterval = setInterval(() => {
        if (initPlayer() && checkInterval) {
          clearInterval(checkInterval);
        }
      }, 250);
    }

    return () => {
      clearPendingSeek();
      if (checkInterval) clearInterval(checkInterval);
      if (bufferingNoticeTimerRef.current) {
        clearTimeout(bufferingNoticeTimerRef.current);
        bufferingNoticeTimerRef.current = null;
      }
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch (e) {}
        playerRef.current = null;
      }
      setIsPlayerReady(false);
    };
  }, [youtubeState.videoId, clearPendingSeek]);

  // Immediate remote command sync for ALL participants (INCLUDING co-admins!)
  // Whenever another admin forwards/seeks, plays, pauses, or changes playback rate,
  // every other admin and viewer immediately snaps to the exact same playhead.
  useEffect(() => {
    if (!isPlayerReady || !playerRef.current) return;
    const version = youtubeState.syncVersion ?? 0;
    if (version <= 0 || version === lastAppliedSyncVersionRef.current) return;

    lastAppliedSyncVersionRef.current = version;

    // Skip if WE ourselves triggered this explicit control action (already applied optimistically)
    if (currentUserId && youtubeState.updatedBy === currentUserId) {
      lastStateAction.current = youtubeState.state;
      return;
    }

    try {
      const player = playerRef.current;
      let targetTime = youtubeState.currentTime;
      if (youtubeState.state === 'playing') {
        const elapsed = Math.max(0, (Date.now() - youtubeState.lastUpdated) / 1000);
        targetTime += elapsed * (youtubeState.playbackRate || 1);
      }

      const currentClientTime = typeof player.getCurrentTime === 'function' ? (player.getCurrentTime() || 0) : 0;
      const offset = Math.abs(currentClientTime - targetTime);

      markSelfTriggered(700);
      lastForcedSeekTimeRef.current = performance.now();
      lastHeartbeatTimeRef.current = performance.now();
      lastStateAction.current = youtubeState.state;

      setCurrentLocalTime(targetTime);
      setDriftOffset(0);

      // Only flush the YouTube buffer with seekTo if playhead actually needs to jump (> 0.85s)
      if (offset > 0.85 && typeof player.seekTo === 'function') {
        player.seekTo(targetTime, true);
      }
      if (youtubeState.playbackRate && typeof player.setPlaybackRate === 'function') {
        player.setPlaybackRate(youtubeState.playbackRate);
        setPlaybackRate(youtubeState.playbackRate);
      }
      if (youtubeState.state === 'playing' && typeof player.playVideo === 'function') {
        player.playVideo();
      } else if (youtubeState.state === 'paused' && typeof player.pauseVideo === 'function') {
        player.pauseVideo();
      }
    } catch (e) {
      console.warn('[YouTube Sync] Error applying remote admin sync:', e);
    }
  }, [
    isPlayerReady,
    youtubeState.syncVersion,
    youtubeState.updatedBy,
    youtubeState.currentTime,
    youtubeState.lastUpdated,
    youtubeState.state,
    youtubeState.playbackRate,
    currentUserId,
    markSelfTriggered,
  ]);

  // Execute immediate silent resync to authoritative playhead (works for guests AND co-admins)
  const executeResync = useCallback((forcedHostTime?: number, isManual = false) => {
    if (!isPlayerReady || !playerRef.current) return;
    if (isActiveController && forcedHostTime === undefined) return;

    try {
      const player = playerRef.current;
      let targetTime = forcedHostTime;
      if (targetTime === undefined) {
        targetTime = youtubeState.currentTime;
        if (youtubeState.state === 'playing') {
          const elapsed = Math.max(0, (Date.now() - youtubeState.lastUpdated) / 1000);
          targetTime += elapsed * (youtubeState.playbackRate || 1);
        }
      }

      const clientTime = player.getCurrentTime() || 0;
      const deviation = Math.abs(clientTime - targetTime);

      // For automatic visibility-return resyncs, avoid flushing buffer if already within comfortable sync
      if (!isManual && forcedHostTime === undefined && deviation < 2.2) {
        return;
      }

      markSelfTriggered(700);
      setResyncStatus('resyncing');
      lastStateAction.current = youtubeState.state;
      player.seekTo(targetTime, true);
      setCurrentLocalTime(targetTime);

      if (youtubeState.state === 'playing') {
        player.playVideo();
      } else if (youtubeState.state === 'paused') {
        player.pauseVideo();
      }

      lastForcedSeekTimeRef.current = performance.now();
      const deltaLabel = deviation >= 1 ? `${deviation.toFixed(1)}s` : `${Math.round(deviation * 1000)}ms`;
      showHeaderResyncNotice(`Silent Resync (${deltaLabel})`);
      setDriftOffset(0);

      setTimeout(() => {
        setResyncStatus('synced');
      }, 350);
    } catch (e) {
      console.warn('[YouTube Resync] Error executing resync:', e);
    }
  }, [isActiveController, isPlayerReady, youtubeState, markSelfTriggered, showHeaderResyncNotice]);

  // SINGLE ACTIVE CONTROLLER PLAYBACK HEARTBEAT SYNC:
  // Only the single active controller emits periodic gentle drift heartbeats while playing.
  // This guarantees multiple admins never fight or overwrite each other's seeks.
  useEffect(() => {
    if (!isActiveController || !isPlayerReady) return;

    let rafId: number | null = null;
    let isLoopRunning = true;
    const HEARTBEAT_INTERVAL_MS = 2500;

    const checkHostSyncAndHeartbeat = () => {
      if (!isLoopRunning) return;

      if (document.hidden || document.visibilityState !== 'visible') {
        rafId = requestAnimationFrame(checkHostSyncAndHeartbeat);
        return;
      }

      if (playerRef.current) {
        try {
          const player = playerRef.current;
          const time = player.getCurrentTime() || 0;
          // Do not snap scrubber back while admin is rapidly stacking +10s/-10s skips
          if (pendingSeekTargetRef.current === null) {
            setCurrentLocalTime(time);
          }
          const dur = player.getDuration() || 0;
          if (dur > 0 && dur !== duration) setDuration(dur);

          if (youtubeState.state === 'playing' && !isSelfTriggered.current && pendingSeekTargetRef.current === null) {
            const playerState = player.getPlayerState?.();
            const now = performance.now();

            if (playerState === 1 && now - lastHeartbeatTimeRef.current >= HEARTBEAT_INTERVAL_MS) {
              lastHeartbeatTimeRef.current = now;
              onControlRef.current({
                action: 'heartbeat',
                time,
              });
            }
          }
        } catch (err) {
          // Player not accessible or unmounted
        }
      }

      rafId = requestAnimationFrame(checkHostSyncAndHeartbeat);
    };

    rafId = requestAnimationFrame(checkHostSyncAndHeartbeat);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && playerRef.current && youtubeState.state === 'playing' && pendingSeekTargetRef.current === null) {
        try {
          const time = playerRef.current.getCurrentTime() || 0;
          lastHeartbeatTimeRef.current = performance.now();
          onControlRef.current({ action: 'heartbeat', time });
        } catch (e) {}
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isLoopRunning = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isActiveController, isPlayerReady, youtubeState.state, duration]);

  // ADAPTIVE FOLLOWER PLAYHEAD SYNC PROTOCOL (Applies to guests AND non-controlling co-admins):
  // Prioritizes smooth real-time sync (1.8s deadband on strong connections), while gracefully
  // tolerating up to a 5.0s delay on weak or recently-buffering connections to prevent endless reload loops.
  useEffect(() => {
    if (isActiveController || !isPlayerReady) return;

    let rafId: number | null = null;
    let isLoopRunning = true;
    let lastCheckTime = 0;
    const CHECK_INTERVAL_MS = 500;

    const checkFollowerPlayheadSync = () => {
      if (!isLoopRunning) return;

      if (document.hidden || document.visibilityState !== 'visible') {
        rafId = requestAnimationFrame(checkFollowerPlayheadSync);
        return;
      }

      if (playerRef.current) {
        try {
          const player = playerRef.current;
          const clientTime = player.getCurrentTime() || 0;
          if (pendingSeekTargetRef.current === null) {
            setCurrentLocalTime(clientTime);
          }
          const dur = player.getDuration() || 0;
          if (dur > 0 && dur !== duration) setDuration(dur);

          // Skip follower reconciliation while a co-admin is stacking multi-tap skips
          if (pendingSeekTargetRef.current !== null) {
            rafId = requestAnimationFrame(checkFollowerPlayheadSync);
            return;
          }

          const now = performance.now();
          if (now - lastCheckTime >= CHECK_INTERVAL_MS) {
            lastCheckTime = now;

            const playerState = player.getPlayerState?.();
            // Never interrupt active YouTube buffering with another seek!
            if (playerState === 3) {
              lastBufferingAtRef.current = now;
              rafId = requestAnimationFrame(checkFollowerPlayheadSync);
              return;
            }

            // Calculate authoritative room playhead at this exact moment
            let authoritativePlayhead = youtubeState.currentTime;
            if (youtubeState.state === 'playing') {
              const elapsed = Math.max(0, (Date.now() - youtubeState.lastUpdated) / 1000);
              authoritativePlayhead += elapsed * (youtubeState.playbackRate || 1);
            }

            const deviation = Math.abs(clientTime - authoritativePlayhead);
            setDriftOffset(deviation);

            // Adaptive tolerance: prioritize real-time (1.8s) on healthy links,
            // allow up to 5.0s delay on weak or recently-buffering connections.
            const currentLatency = latencyMsRef.current;
            const currentJitter = jitterStatsRef.current;
            const recentlyBuffered = now - lastBufferingAtRef.current < 20000;
            const isWeakConnection =
              recentlyBuffered ||
              currentLatency >= 160 ||
              (currentJitter?.packetLossPercent ?? 0) >= 1.0 ||
              currentJitter?.qualityStatus === 'degraded' ||
              currentJitter?.qualityStatus === 'poor';

            const DEVIATION_THRESHOLD = isWeakConnection ? 5.0 : 1.8;
            const RESYNC_COOLDOWN_MS = isWeakConnection ? 12000 : 8000;

            if (youtubeState.state === 'playing') {
              if (playerState !== 1 && playerState !== 3) {
                // Player stalled or paused unexpectedly — resume cleanly without flushing buffer unless far off
                if (now - lastForcedSeekTimeRef.current > 3000) {
                  lastForcedSeekTimeRef.current = now;
                  markSelfTriggered(700);
                  lastStateAction.current = 'play';
                  if (deviation > DEVIATION_THRESHOLD) {
                    player.seekTo(authoritativePlayhead, true);
                  }
                  player.playVideo();
                }
              } else if (deviation > DEVIATION_THRESHOLD) {
                if (now - lastForcedSeekTimeRef.current > RESYNC_COOLDOWN_MS) {
                  lastForcedSeekTimeRef.current = now;
                  markSelfTriggered(800);
                  setResyncStatus('resyncing');
                  player.seekTo(authoritativePlayhead, true);

                  const deltaLabel = deviation >= 1 ? `${deviation.toFixed(1)}s` : `${Math.round(deviation * 1000)}ms`;
                  showHeaderResyncNotice(`Silent Resync (${deltaLabel})`);

                  setTimeout(() => {
                    setResyncStatus('synced');
                  }, 350);
                }
              }
            } else if (youtubeState.state === 'paused') {
              if (playerState !== 2 && playerState !== -1) {
                try {
                  markSelfTriggered(550);
                  lastStateAction.current = 'pause';
                  player.pauseVideo();
                } catch (e) {}
              }
              if (deviation > 1.0 && now - lastForcedSeekTimeRef.current > 2000) {
                lastForcedSeekTimeRef.current = now;
                markSelfTriggered(550);
                player.seekTo(authoritativePlayhead, true);
              }
            }

            // Sync playback rate if changed
            if (youtubeState.playbackRate && player.getPlaybackRate?.() !== youtubeState.playbackRate) {
              player.setPlaybackRate(youtubeState.playbackRate);
              setPlaybackRate(youtubeState.playbackRate);
            }
          }
        } catch (err) {
          // Non-critical playback reconciliation frame catch
        }
      }

      rafId = requestAnimationFrame(checkFollowerPlayheadSync);
    };

    rafId = requestAnimationFrame(checkFollowerPlayheadSync);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        executeResync(undefined, false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isLoopRunning = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isActiveController, isPlayerReady, youtubeState, duration, executeResync, markSelfTriggered, showHeaderResyncNotice]);

  // Adaptive Jitter Buffer WebRTC Packet Loss Metric Theme
  const lossPercent = jitterStats?.packetLossPercent ?? 0;
  const measuredJitter = jitterStats?.measuredJitterMs ?? 0;
  const targetBuffer = jitterStats?.currentTargetMs ?? 45;
  const quality = jitterStats?.qualityStatus ?? 'optimal';

  const packetLossTheme = React.useMemo(() => {
    if (lossPercent >= 6.0 || quality === 'poor') {
      return {
        dotColor: 'bg-coral',
        pulseColor: 'bg-coral',
        textColor: 'text-coral',
        borderColor: 'border-coral/40',
        badgeBg: 'bg-coral/12',
        label: 'Poor',
      };
    }
    if (lossPercent >= 2.5 || quality === 'degraded') {
      return {
        dotColor: 'bg-amber-400',
        pulseColor: 'bg-amber-400',
        textColor: 'text-ink',
        borderColor: 'border-amber-400/35',
        badgeBg: 'bg-amber-500/12',
        label: 'Degraded',
      };
    }
    if (lossPercent >= 0.5 || quality === 'good') {
      return {
        dotColor: 'bg-emerald',
        pulseColor: 'bg-emerald',
        textColor: 'text-ink',
        borderColor: 'border-border',
        badgeBg: 'bg-surface-elevated',
        label: 'Good',
      };
    }
    return {
      dotColor: 'bg-emerald',
      pulseColor: 'bg-emerald',
      textColor: 'text-ink',
      borderColor: 'border-border',
      badgeBg: 'bg-surface-elevated',
      label: 'Optimal',
    };
  }, [lossPercent, quality]);

  // Safe helpers to manipulate YouTube audio avoiding "unMute is not a function" crashes
  const safeUnMute = (player: any) => {
    if (!player) return;
    try {
      if (typeof player.unMute === 'function') {
        player.unMute();
      }
      if (typeof player.setVolume === 'function') {
        player.setVolume(volume > 0 ? volume : 90);
      }
    } catch (e) {
      console.warn('Could not unMute YouTube player:', e);
    }
  };

  const safeMute = (player: any) => {
    if (!player) return;
    try {
      if (typeof player.mute === 'function') {
        player.mute();
      }
    } catch (e) {
      console.warn('Could not mute YouTube player:', e);
    }
  };

  const safeSetVolume = (player: any, vol: number) => {
    if (!player) return;
    try {
      if (typeof player.setVolume === 'function') {
        player.setVolume(vol);
      }
    } catch (e) {
      console.warn('Could not set volume on YouTube player:', e);
    }
  };

  // Mobile Audio Unlock / Tap to sync
  const handleUserTapToSync = () => {
    unlockSoundEffects();
    setRequiresUserInteraction(false);
    const player = playerRef.current;
    if (player) {
      safeUnMute(player);
      safeSetVolume(player, volume);
      setIsMuted(false);

      if (youtubeState.state === 'playing') {
        try {
          const elapsed = (Date.now() - youtubeState.lastUpdated) / 1000;
          const targetTime = youtubeState.currentTime + elapsed * (youtubeState.playbackRate || 1);
          if (typeof player.seekTo === 'function') {
            player.seekTo(targetTime, true);
          }
          if (typeof player.playVideo === 'function') {
            player.playVideo();
          }
        } catch (e) {
          console.warn('Error syncing playback on tap:', e);
        }
      }
    }
  };

  // ADMIN PLAYBACK ACTIONS (Instant local execution + simultaneous authoritative room sync)
  const handleTogglePlay = () => {
    if (!isHost) return;
    const player = playerRef.current;
    // If a multi-tap seek was pending, commit its target timestamp cleanly
    const pendingTarget = pendingSeekTargetRef.current;
    clearPendingSeek();
    const time =
      pendingTarget !== null
        ? pendingTarget
        : player && typeof player.getCurrentTime === 'function'
        ? (player.getCurrentTime() || currentLocalTime)
        : currentLocalTime;

    if (pendingTarget !== null && player && typeof player.seekTo === 'function') {
      try {
        player.seekTo(pendingTarget, true);
      } catch {}
    }

    if (youtubeState.state === 'playing') {
      if (player) {
        markSelfTriggered(650);
        try {
          if (typeof player.pauseVideo === 'function') player.pauseVideo();
        } catch (e) {}
      }
      lastStateAction.current = 'pause';
      lastHeartbeatTimeRef.current = performance.now();
      onControl({ action: 'pause', time });
    } else {
      if (player) {
        markSelfTriggered(650);
        try {
          if (typeof player.playVideo === 'function') player.playVideo();
        } catch (e) {}
      }
      lastStateAction.current = 'play';
      lastHeartbeatTimeRef.current = performance.now();
      onControl({ action: 'play', time });
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isHost) return;
    clearPendingSeek();
    const target = parseFloat(e.target.value);
    setCurrentLocalTime(target);
    lastHeartbeatTimeRef.current = performance.now();

    if (playerRef.current) {
      markSelfTriggered(700);
      try {
        if (typeof playerRef.current.seekTo === 'function') {
          playerRef.current.seekTo(target, true);
        }
      } catch (err) {}
    }
    onControl({ action: 'seek', time: target });
  };

  // MULTI-TAP SEEK ACCUMULATOR:
  // Pressing +10s or -10s multiple times stacks the offset (+10s -> +20s -> +30s...)
  // without forcing intermediate video loads, then jumps once and syncs everyone cleanly.
  const handleSkip = (seconds: number) => {
    if (!isHost) return;
    const player = playerRef.current;
    const maxDur = duration > 0 ? duration : 999999;

    const baseTime =
      pendingSeekTargetRef.current !== null
        ? pendingSeekTargetRef.current
        : player && typeof player.getCurrentTime === 'function'
        ? (player.getCurrentTime() || currentLocalTime)
        : currentLocalTime;

    const nextTarget = Math.max(0, Math.min(maxDur, baseTime + seconds));
    const nextDelta = pendingSeekDeltaRef.current + seconds;

    pendingSeekTargetRef.current = nextTarget;
    pendingSeekDeltaRef.current = nextDelta;
    setPendingSeekTarget(nextTarget);
    setPendingSeekDelta(nextDelta);
    setCurrentLocalTime(nextTarget);

    markSelfTriggered(1200);
    lastHeartbeatTimeRef.current = performance.now();

    if (seekCommitTimerRef.current) {
      clearTimeout(seekCommitTimerRef.current);
    }

    seekCommitTimerRef.current = setTimeout(() => {
      const finalTarget = pendingSeekTargetRef.current;
      seekCommitTimerRef.current = null;
      pendingSeekTargetRef.current = null;
      pendingSeekDeltaRef.current = 0;
      setPendingSeekTarget(null);
      setPendingSeekDelta(0);

      if (finalTarget === null) return;

      lastHeartbeatTimeRef.current = performance.now();
      markSelfTriggered(800);

      if (playerRef.current) {
        try {
          if (typeof playerRef.current.seekTo === 'function') {
            playerRef.current.seekTo(finalTarget, true);
          }
        } catch (err) {}
      }
      onControlRef.current({ action: 'seek', time: finalTarget });
    }, 550);
  };

  const handleRateChange = (rate: number) => {
    if (!isHost) return;
    setPlaybackRate(rate);
    onControl({ action: 'rate', playbackRate: rate });
  };

  // Local audio volume (independent per phone/device)
  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    const player = playerRef.current;
    if (player) {
      safeSetVolume(player, newVol);
      if (newVol > 0 && isMuted) {
        safeUnMute(player);
        setIsMuted(false);
      }
    }
  };

  const handleToggleMute = () => {
    const player = playerRef.current;
    if (player) {
      if (isMuted) {
        safeUnMute(player);
        setIsMuted(false);
      } else {
        safeMute(player);
        setIsMuted(true);
      }
    }
  };

  const handleFullscreen = () => {
    handleToggleFullscreen();
  };

  // Video selection handler from active YouTube Search Library
  const handleSelectVideoFromLibrary = (videoId: string, title?: string, author?: string) => {
    if (!isHost) return;
    onControl({
      action: 'change_video',
      videoId,
      title: title || `YouTube Video (${videoId})`,
      author: author || 'YouTube',
    });
    setShowVideoModal(false);
  };

  // Click handler for What to Watch button inside player controls
  const handleWhatToWatchClick = () => {
    if (onToggleWatchSearch) {
      onToggleWatchSearch();
    } else if (isHost) {
      setShowVideoModal(true);
    }
  };

  // Handle guest touching video screen
  const handleGuestScreenTouch = (e: React.MouseEvent | React.TouchEvent) => {
    if (isCleanLandscape) {
      e.stopPropagation();
      if (showFullscreenControls) {
        setShowFullscreenControls(false);
        if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
      } else {
        resetFullscreenControlsTimer();
      }
      return;
    }
    setShowGuestLockedNotice(true);
    setTimeout(() => setShowGuestLockedNotice(false), 2500);
  };

  return (
    <div 
      ref={containerRef} 
      onClick={() => {
        if (isCleanLandscape) {
          if (showFullscreenControls) {
            setShowFullscreenControls(false);
            if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
          } else {
            resetFullscreenControlsTimer();
          }
        }
      }}
      className={`relative flex flex-col w-full bg-canvas overflow-hidden select-none ${
        isCleanLandscape 
          ? 'fixed inset-0 z-50 w-screen h-[100dvh] bg-black flex flex-col justify-between' 
          : ''
      }`}
    >
      {/* Clean Fullscreen / Landscape Top Bar */}
      {isCleanLandscape && (
        <div className={`absolute top-0 inset-x-0 z-40 p-3 pt-safe bg-gradient-to-b from-black/85 via-black/45 to-transparent flex items-center justify-between transition-opacity duration-200 ${
          showFullscreenControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}>
          <div className="flex items-center gap-2 max-w-[70%]">
            <Radio className="w-3.5 h-3.5 text-coral flex-shrink-0" />
            <span className="text-xs font-medium text-white truncate">
              {youtubeState.videoTitle}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleToggleMute();
                resetFullscreenControlsTimer();
              }}
              className="p-1.5 rounded-lg bg-black/70 hover:bg-black/85 text-white border border-white/15 transition-colors cursor-pointer"
              title={isMuted || volume === 0 ? 'Unmute audio' : 'Mute audio'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-white/60" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            <button
              onClick={(e) => {
                e.stopPropagation();
                handleToggleFullscreen();
              }}
              className="px-2.5 py-1.5 rounded-lg bg-black/70 hover:bg-black/85 text-white text-xs font-medium flex items-center gap-1.5 border border-white/15 transition-colors cursor-pointer"
              title="Exit Fullscreen"
            >
              <Minimize2 className="w-3.5 h-3.5 text-coral" />
              <span className="text-[11px]">Exit</span>
            </button>
          </div>
        </div>
      )}

      {/* Video Container (Responsive 16:9 or Fullscreen theater) */}
      <div 
        onClick={() => {
          if (isCleanLandscape) {
            if (showFullscreenControls) {
              setShowFullscreenControls(false);
              if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
            } else {
              resetFullscreenControlsTimer();
            }
          }
        }}
        className={`relative w-full bg-black flex items-center justify-center overflow-hidden ${
          isCleanLandscape 
            ? 'flex-1 h-full w-full' 
            : 'aspect-video max-h-[50vh] sm:max-h-[60vh] md:max-h-[70vh]'
        }`}
      >
        {/* Scaled & Cropped YouTube Player: Eliminates top title/author bar and bottom share/cards/logo */}
        <div className="relative w-full h-full overflow-hidden flex items-center justify-center bg-black">
          <div 
            id="yt-player-iframe" 
            className="w-full h-full pointer-events-none scale-[1.18] sm:scale-[1.14] origin-center" 
          />
        </div>

        {/* Global Click & Touch Interceptor: Prevents all native YouTube touch/hover overlays from ever appearing */}
        <div 
          onClick={(e) => {
            if (isCleanLandscape) {
              e.stopPropagation();
              if (showFullscreenControls) {
                setShowFullscreenControls(false);
                if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
              } else {
                resetFullscreenControlsTimer();
              }
              return;
            }
            if (isHost) {
              handleTogglePlay();
            } else {
              handleGuestScreenTouch(e);
            }
          }}
          className="absolute inset-0 z-10 cursor-pointer"
          title={isHost ? (youtubeState.state === 'playing' ? "Click to Pause" : "Click to Play") : `Controlled by Room Owner (${hostName})`}
        />

        {/* Clean Center Controls in Fullscreen/Landscape (Auto-Hiding) */}
        {isCleanLandscape && showFullscreenControls && (
          <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
            {isHost ? (
              <div className="flex items-center gap-5 sm:gap-7 pointer-events-auto animate-modal-pop">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSkip(-10);
                    resetFullscreenControlsTimer();
                  }}
                  className="w-11 h-11 sm:w-13 sm:h-13 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-md border border-white/20 active:scale-90 transition-all cursor-pointer shadow-xl"
                  title="Rewind 10s"
                >
                  <RotateCcw className="w-5 h-5" />
                </button>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTogglePlay();
                    resetFullscreenControlsTimer();
                  }}
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-coral hover:bg-coral-hover text-white flex items-center justify-center shadow-2xl active:scale-95 transition-all cursor-pointer"
                  title={youtubeState.state === 'playing' ? 'Pause' : 'Play'}
                >
                  {youtubeState.state === 'playing' ? (
                    <Pause className="w-6 h-6 sm:w-7 sm:h-7 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 sm:w-7 sm:h-7 fill-current ml-1" />
                  )}
                </button>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSkip(10);
                    resetFullscreenControlsTimer();
                  }}
                  className="w-11 h-11 sm:w-13 sm:h-13 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-md border border-white/15 active:scale-90 transition-all cursor-pointer shadow-xl"
                  title="Forward 10s"
                >
                  <RotateCw className="w-5 h-5" />
                </button>
              </div>
            ) : (
              youtubeState.state === 'paused' && (
                <div className="px-4 py-2 rounded-xl bg-black/80 border border-white/15 text-white text-xs flex items-center gap-2 shadow-2xl pointer-events-auto">
                  <Pause className="w-3.5 h-3.5 text-coral fill-current" />
                  <span>Paused by Room Owner ({hostName})</span>
                </div>
              )
            )}
          </div>
        )}

        {/* NON-OWNER TOUCH BARRIER */}
        {!isHost && (
          <div 
            onClick={handleGuestScreenTouch}
            onTouchStart={handleGuestScreenTouch}
            className="absolute inset-0 z-10 cursor-pointer pointer-events-auto"
            title={isCleanLandscape ? "Tap to toggle controls" : "Controlled by Room Owner"}
          />
        )}

        {/* Mobile Autoplay Muted Pill (non-blocking — lets video stay visible while prompting 1-tap unmute) */}
        <AnimatePresence>
          {requiresUserInteraction && youtubeState.state === 'playing' && !playbackError && (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.94 }}
              onClick={(e) => {
                e.stopPropagation();
                handleUserTapToSync();
              }}
              className="absolute bottom-3 left-3 z-30 px-3.5 py-2 rounded-lg bg-coral hover:bg-coral-hover text-white font-semibold text-xs shadow-xl flex items-center gap-2 active:scale-95 transition-all cursor-pointer"
            >
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>Tap to Unmute Audio</span>
            </motion.button>
          )}
        </AnimatePresence>

        {/* Long-Buffering Indicator */}
        {isBufferingLong && !playbackError && (
          <div className="absolute bottom-3 right-3 z-20 px-2.5 py-1 rounded-xl bg-black/75 backdrop-blur-md border border-white/15 text-white text-[11px] font-medium flex items-center gap-1.5 pointer-events-none">
            <RefreshCw className="w-3 h-3 text-coral animate-spin" />
            <span>Buffering stream...</span>
          </div>
        )}

        {/* Playback Error Recovery Overlay */}
        {playbackError && (
          <div className="absolute inset-0 z-30 bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center gap-3">
            <p className="text-xs sm:text-sm font-semibold text-white max-w-sm leading-relaxed">
              {playbackError}
            </p>
            <div className="flex items-center gap-2 flex-wrap justify-center">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPlaybackError(null);
                  const p = playerRef.current;
                  if (p && typeof p.loadVideoById === 'function' && youtubeState.videoId) {
                    const elapsed = youtubeState.state === 'playing' ? Math.max(0, (Date.now() - youtubeState.lastUpdated) / 1000) : 0;
                    p.loadVideoById({
                      videoId: youtubeState.videoId,
                      startSeconds: (youtubeState.currentTime || 0) + elapsed,
                    });
                  }
                }}
                className="px-3.5 py-2 rounded-xl bg-coral hover:bg-coral-hover text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Playback</span>
              </button>
              {isHost && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleWhatToWatchClick();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                >
                  <Film className="w-3.5 h-3.5 text-coral" />
                  <span>Pick Another Video</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Locked notification when guest touches the video */}
        {showGuestLockedNotice && (
          <div className="absolute top-3 inset-x-4 z-30 flex items-center justify-center pointer-events-none animate-toast-in">
            <div className="px-3.5 py-1.5 rounded-xl bg-surface/95 border border-border text-ink text-xs font-medium shadow-xl flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-coral" />
              <span>Controlled by Room Owner ({hostName})</span>
            </div>
          </div>
        )}

        {/* Multi-tap Seek Accumulator Badge (+10s / +20s / +30s...) */}
        <AnimatePresence>
          {pendingSeekDelta !== 0 && pendingSeekTarget !== null && (
            <motion.div
              key="seek-accumulator-pill"
              initial={{ opacity: 0, scale: 0.9, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: -4 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none"
            >
              <div className="px-4 py-2 rounded-xl bg-black/82 backdrop-blur-md border border-white/15 text-white shadow-2xl flex items-center gap-2.5">
                {pendingSeekDelta > 0 ? (
                  <RotateCw className="w-4 h-4 text-coral" />
                ) : (
                  <RotateCcw className="w-4 h-4 text-coral" />
                )}
                <span className="text-sm font-bold font-mono tabular-nums text-white">
                  {pendingSeekDelta > 0 ? `+${pendingSeekDelta}s` : `${pendingSeekDelta}s`}
                </span>
                <span className="text-xs font-mono tabular-nums text-white/75">
                  → {formatTime(pendingSeekTarget)}
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Top Info Overlay (Desktop) */}
        {!isTheaterFullscreen && (
          <div className="hidden md:flex absolute top-2.5 left-2.5 right-2.5 z-20 items-center justify-between gap-2 pointer-events-none">
            <div className="bg-black/75 backdrop-blur-md px-3 py-1 rounded-lg border border-white/12 max-w-[55%] sm:max-w-[65%] truncate pointer-events-auto">
              <span className="text-[11px] font-medium text-white truncate block">
                {youtubeState.videoTitle}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pointer-events-auto">
              <div 
                className="flex items-center gap-1.5 backdrop-blur-md px-2.5 py-1 rounded-lg border border-white/12 bg-black/75 text-white text-[10px] font-mono tabular-nums cursor-help"
                title={`Adaptive Jitter Buffer Status: ${packetLossTheme.label} | Packet Loss: ${lossPercent.toFixed(1)}% | Jitter: ${measuredJitter}ms | Target: ${targetBuffer}ms`}
              >
                <Activity className="w-3 h-3 text-emerald" />
                <span className="font-medium">
                  {lossPercent > 0 ? `${lossPercent.toFixed(1)}% loss` : '0% loss'}
                </span>
              </div>

              <div 
                onClick={() => executeResync(undefined, true)}
                className="flex items-center gap-1.5 backdrop-blur-md px-2.5 py-1 rounded-lg border border-white/12 bg-black/75 text-white text-[10px] font-mono tabular-nums cursor-pointer hover:border-white/30 transition-colors"
                title={isHost ? "Host Authoritative Playhead" : "Click to execute immediate silent resync"}
              >
                <Radio className="w-2.5 h-2.5 text-coral" />
                <span>{driftOffset !== null ? `±${driftOffset.toFixed(1)}s` : 'Synced'}</span>
                {!isHost && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/12 text-white font-sans flex items-center gap-0.5">
                    <RefreshCw className={`w-2.5 h-2.5 ${resyncStatus === 'resyncing' ? 'animate-spin' : ''}`} />
                    Resync
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Control Area */}
      {isCleanLandscape ? (
        <div className={`absolute bottom-0 inset-x-0 pb-safe bg-gradient-to-t from-black/85 via-black/50 to-transparent p-3 sm:p-4 z-40 transition-opacity duration-200 ${
          showFullscreenControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}>
          <div className="flex items-center gap-3 max-w-4xl mx-auto">
            <span className="text-[11px] font-mono tabular-nums text-white w-11 text-right shrink-0">
              {formatTime(currentLocalTime)}
            </span>

            <input
              id="youtube-fullscreen-seeker"
              type="range"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentLocalTime}
              onChange={handleSeek}
              disabled={!isHost}
              className={`w-full h-1.5 rounded-lg appearance-none bg-white/25 accent-coral ${
                isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
              }`}
            />

            <span className="text-[11px] font-mono tabular-nums text-white/75 w-11 shrink-0">
              {formatTime(duration)}
            </span>

            <button
              onClick={(e) => {
                e.stopPropagation();
                handleToggleFullscreen();
              }}
              className="p-1.5 rounded-lg text-white/80 hover:text-white transition-colors cursor-pointer shrink-0"
              title="Exit Fullscreen"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        /* Regular Portrait / Desktop Collapsible Control Area */
        <div className="bg-surface border-b border-border z-20 relative overflow-hidden">
          {/* Thin progress accent visible when controls are collapsed */}
          {isControlsCollapsed && (
            <div className="w-full h-0.5 bg-surface-elevated">
              <div
                className="h-full bg-coral transition-[width] duration-200"
                style={{
                  width: `${duration > 0 ? Math.min(100, (currentLocalTime / duration) * 100) : 0}%`,
                }}
              />
            </div>
          )}

          <AnimatePresence initial={false} mode="wait">
            {isControlsCollapsed ? (
              /* Compact Collapsed Bar */
              <motion.div
                key="controls-collapsed"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                className="px-3 py-1.5 flex items-center justify-between gap-2 min-h-[38px]"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="text-[11px] font-mono tabular-nums text-ink-muted shrink-0">
                    {formatTime(currentLocalTime)} / {formatTime(duration)}
                  </span>
                  <span className="text-[11px] text-ink-subtle truncate">
                    {youtubeState.videoTitle}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isHost && (
                    <button
                      id="collapsed-what-to-watch-btn"
                      type="button"
                      onClick={handleWhatToWatchClick}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors active:scale-95 cursor-pointer border whitespace-nowrap ${
                        isWatchSearchOpen
                          ? 'bg-coral border-coral text-white'
                          : 'bg-surface-elevated hover:bg-muted-surface border-border text-ink'
                      }`}
                      title={
                        isWatchSearchOpen
                          ? 'Close What to Watch and return to Live Chat'
                          : 'Open live YouTube search'
                      }
                    >
                      <Film className={`w-3 h-3 ${isWatchSearchOpen ? 'text-white' : 'text-coral'}`} />
                      <span>What to Watch</span>
                    </button>
                  )}

                  <button
                    id="toggle-player-controls-btn"
                    type="button"
                    onClick={() => setIsControlsCollapsed(false)}
                    aria-expanded={false}
                    aria-label="Expand player controls"
                    title="Expand player controls"
                    className="px-2.5 py-1 rounded-lg bg-surface-elevated hover:bg-muted-surface border border-border text-ink text-[11px] font-medium flex items-center gap-1 transition-colors active:scale-95 cursor-pointer whitespace-nowrap"
                  >
                    <span>Controls</span>
                    <ChevronDown className="w-3.5 h-3.5 text-ink-muted" />
                  </button>
                </div>
              </motion.div>
            ) : (
              /* Full Expanded Player Control Area */
              <motion.div
                key="controls-expanded"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="p-2.5 sm:p-3 flex flex-col gap-2"
              >
                {/* Scrubber / Progress Bar */}
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-ink-muted w-10 text-right tabular-nums shrink-0">
                    {formatTime(currentLocalTime)}
                  </span>

                  <div className="relative flex-1 flex items-center">
                    <input
                      id="youtube-mobile-seeker"
                      type="range"
                      min={0}
                      max={duration || 100}
                      step={0.1}
                      value={currentLocalTime}
                      onChange={handleSeek}
                      disabled={!isHost}
                      className={`w-full h-1.5 rounded-lg appearance-none bg-surface-elevated accent-coral ${
                        isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                      }`}
                    />
                  </div>

                  <span className="text-[11px] font-mono text-ink-muted w-10 tabular-nums shrink-0">
                    {formatTime(duration)}
                  </span>
                </div>

                {/* Controls Row */}
                <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                  <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                    {isHost ? (
                      <>
                        <button
                          id="owner-play-pause-btn"
                          type="button"
                          onClick={handleTogglePlay}
                          className="w-10 h-10 rounded-xl bg-coral hover:bg-coral-hover active:scale-95 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title={youtubeState.state === 'playing' ? 'Pause for everyone' : 'Play for everyone'}
                        >
                          {youtubeState.state === 'playing' ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSkip(-10)}
                          className="w-9 h-9 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated active:scale-95 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title="Rewind 10 seconds"
                          aria-label="Rewind 10 seconds"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSkip(10)}
                          className="w-9 h-9 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated active:scale-95 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title="Fast-forward 10 seconds"
                          aria-label="Fast-forward 10 seconds"
                        >
                          <RotateCw className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const rates = [1, 1.25, 1.5, 0.75];
                            const idx = rates.indexOf(playbackRate);
                            const nextRate = rates[(idx + 1) % rates.length];
                            handleRateChange(nextRate);
                          }}
                          className="h-9 px-2.5 rounded-lg bg-surface-elevated hover:bg-muted-surface border border-border text-[11px] font-mono tabular-nums font-semibold text-ink active:scale-95 transition-colors cursor-pointer shrink-0"
                          title="Cycle synced playback speed"
                        >
                          {playbackRate}x
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-elevated border border-border text-xs text-ink-muted min-w-0">
                          <Lock className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
                          <span className="text-[11px] truncate">
                            <strong className="text-ink">{hostName}</strong> controls
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => executeResync(undefined, true)}
                          className="lg:hidden h-9 px-2.5 rounded-lg border border-border bg-surface-elevated text-ink hover:bg-muted-surface text-[11px] font-mono font-medium flex items-center gap-1 active:scale-95 transition-colors cursor-pointer shrink-0"
                          title="Resync to host playhead"
                        >
                          <RefreshCw className={`w-3 h-3 text-coral ${resyncStatus === 'resyncing' ? 'animate-spin' : ''}`} />
                          <span>Resync</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Center: Connection quality & Resync (Desktop lg+) */}
                  <div className="hidden lg:flex items-center gap-2">
                    <div 
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-surface-elevated text-[11px] font-mono tabular-nums cursor-help text-ink-muted"
                      title={`Adaptive Jitter Buffer: ${packetLossTheme.label} | Loss: ${lossPercent.toFixed(1)}% | Jitter: ${measuredJitter}ms`}
                    >
                      <Activity className="w-3 h-3 text-emerald" />
                      <span className="font-medium text-ink">
                        {lossPercent > 0 ? `${lossPercent.toFixed(1)}% Loss` : 'Optimal'}
                      </span>
                    </div>

                    {!isHost && (
                      <button
                        type="button"
                        onClick={() => executeResync(undefined, true)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-surface-elevated text-ink hover:bg-muted-surface text-[11px] font-mono transition-colors cursor-pointer"
                        title="Force immediate silent seek to host's current time"
                      >
                        <RefreshCw className={`w-3 h-3 text-coral ${resyncStatus === 'resyncing' ? 'animate-spin' : ''}`} />
                        <span>{resyncStatus === 'resyncing' ? 'Resyncing...' : 'Resync'}</span>
                      </button>
                    )}
                  </div>

                  {/* Right: What to Watch, Fullscreen & Collapse */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isHost && (
                      <button
                        id="owner-load-video-btn"
                        type="button"
                        onClick={handleWhatToWatchClick}
                        aria-pressed={onToggleWatchSearch ? isWatchSearchOpen : showVideoModal}
                        className={`h-9 px-2.5 sm:px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors active:scale-95 cursor-pointer whitespace-nowrap border ${
                          isWatchSearchOpen
                            ? 'bg-coral border-coral text-white'
                            : 'bg-surface-elevated hover:bg-muted-surface border-border text-ink'
                        }`}
                        title={
                          isWatchSearchOpen
                            ? 'Return to Live Chat'
                            : 'Search YouTube for What to Watch'
                        }
                      >
                        {isWatchSearchOpen ? (
                          <Search className="w-3.5 h-3.5 text-white shrink-0" />
                        ) : (
                          <Film className="w-3.5 h-3.5 text-coral shrink-0" />
                        )}
                        <span className="text-[11px] sm:text-xs">What to Watch</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleToggleFullscreen}
                      className="h-9 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors active:scale-95 text-ink bg-surface-elevated hover:bg-muted-surface border border-border shrink-0"
                      title={isTheaterFullscreen ? "Exit Fullscreen" : "Fullscreen Mode"}
                      aria-label={isTheaterFullscreen ? "Exit Fullscreen" : "Fullscreen Mode"}
                    >
                      {isTheaterFullscreen ? (
                        <>
                          <Minimize2 className="w-4 h-4 text-ink-muted" />
                          <span className="hidden sm:inline">Exit</span>
                        </>
                      ) : (
                        <>
                          <Maximize2 className="w-4 h-4 text-ink-muted" />
                          <span className="hidden sm:inline text-[11px]">Fullscreen</span>
                        </>
                      )}
                    </button>

                    <button
                      id="toggle-player-controls-btn"
                      type="button"
                      onClick={() => setIsControlsCollapsed(true)}
                      aria-expanded={true}
                      aria-label="Collapse player controls"
                      title="Collapse controls for more chat space"
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink bg-surface-elevated hover:bg-muted-surface border border-border transition-colors active:scale-95 cursor-pointer shrink-0"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Desktop Active YouTube Search Library Modal (Host / Admins Only) */}
      <AnimatePresence>
        {showVideoModal && isHost && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            style={{ backgroundColor: 'var(--palette-backdrop)' }}
            onClick={() => setShowVideoModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 10 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-2xl studio-card rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 flex flex-col max-h-[86vh] overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-border pb-3 mb-3 shrink-0">
                <div className="flex items-center gap-2.5">
                  <span className="p-2 rounded-lg bg-surface-elevated border border-border text-coral">
                    <Film className="w-4 h-4" />
                  </span>
                  <div>
                    <h3 className="font-display text-sm sm:text-base font-bold text-ink">
                      What to Watch — YouTube Library
                    </h3>
                    <p className="text-[11px] text-ink-muted">
                      Search YouTube or paste a video link to queue in sync
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowVideoModal(false)}
                  className="w-8 h-8 rounded-lg bg-surface-elevated text-ink-muted hover:text-ink border border-border flex items-center justify-center cursor-pointer transition-colors"
                  title="Close"
                  aria-label="Close What to Watch"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <YouTubeSearchLibrary
                isHost={isHost}
                currentVideoId={youtubeState.videoId}
                onSelectVideo={handleSelectVideoFromLibrary}
                variant="modal"
                autoFocus={true}
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
