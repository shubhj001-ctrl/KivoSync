import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Volume2,
  Volume1,
  VolumeX,
  Search,
  ListMusic,
  Disc3,
  Plus,
  Check,
  X,
  ChevronRight,
  Loader2,
  MessageSquare,
  Music2,
  RefreshCw,
  AlertCircle,
  Users,
  Crown,
  ShieldCheck,
  UserX,
  Vibrate,
} from 'lucide-react';
import { AvatarIcon } from '../utils/icons';
import type {
  YouTubeState,
  MusicTrack,
  MusicHistoryItem,
  SuggestedMusicTrack,
  JitterBufferStats,
  ChatMessage,
  ChatReplyRef,
  ChatAttachment,
  Participant,
  JoinRequest,
  RoomPoll,
  RoomMoodId,
  TypingUser,
} from '../types';
import { ChatSidebar } from './ChatSidebar';
import { unlockSoundEffects } from '../utils/audio';

interface MusicLoungeViewProps {
  youtubeState: YouTubeState;
  musicQueue?: MusicTrack[];
  musicHistory?: MusicHistoryItem[];
  isHost: boolean;
  hostName: string;
  jitterStats?: JitterBufferStats;
  isMobileLandscape?: boolean;
  isFullscreen?: boolean;
  onControl: (control: any) => void;
  onPlayTrack: (track: MusicTrack) => void;
  onAddToQueue: (track: MusicTrack) => void;
  onRemoveFromQueue: (index: number) => void;
  messages?: ChatMessage[];
  participants?: Participant[];
  currentUser?: Participant | null;
  onSendMessage?: (
    content: string,
    replyTo?: ChatReplyRef,
    attachment?: ChatAttachment
  ) => void;
  onSendReaction?: (emoji: string, silent?: boolean) => void;
  typingUsers?: TypingUser[];
  onTypingChange?: (isTyping: boolean) => void;
  polls?: RoomPoll[];
  onCreatePoll?: (question: string, options: string[]) => void;
  onVotePoll?: (pollId: string, optionId: string) => void;
  onClosePoll?: (pollId: string) => void;
  moodTheme?: RoomMoodId;
  onChangeMood?: (mood: RoomMoodId) => void;
  onKickParticipant?: (userId: string, userName: string, reason: string) => void;
  onSetAdminAccess?: (targetUserId: string, isAdmin: boolean) => void;
  onSetSpeakingAccess?: (targetUserId: string, canSpeak: boolean) => void;
  onSetMicMute?: (targetUserId: string, isMuted: boolean) => void;
  onBuzzUser?: (targetUserId: string) => void;
  onSetAllowBuzz?: (allowBuzz: boolean) => void;
  unreadCount?: number;
  onClearUnread?: () => void;
  pendingRequests?: JoinRequest[];
  onRespondJoinRequest?: (requestId: string, approved: boolean) => void;
}

type MobileTab = 'player' | 'search' | 'queue' | 'chat' | 'users';

const GENRE_FILTERS = ['All', 'Lo-Fi', 'Synthwave', 'Pop', 'Hip-Hop', 'Acoustic', 'EDM'];

/**
 * Tiny 3-bar minimal playing indicator (no boxed container, inline with track artist).
 */
const PlayingBarsIndicator: React.FC = () => (
  <span className="inline-flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
    <span className="w-[2px] bg-coral rounded-full eq-bar" style={{ animationDelay: '0ms' }} />
    <span className="w-[2px] bg-coral rounded-full eq-bar" style={{ animationDelay: '220ms' }} />
    <span className="w-[2px] bg-coral rounded-full eq-bar" style={{ animationDelay: '440ms' }} />
  </span>
);

/**
 * Clean square artwork component with subtle vinyl/music fallback.
 */
const TrackArtwork: React.FC<{
  src?: string;
  alt: string;
  className?: string;
  iconSize?: string;
  isLarge?: boolean;
}> = ({ src, alt, className = '', iconSize = 'w-6 h-6', isLarge = false }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`relative overflow-hidden flex items-center justify-center bg-surface-elevated ${className}`}
        aria-label={alt}
      >
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ background: 'var(--palette-artwork-fallback)' }}
        />
        {isLarge ? (
          <Disc3 className="relative z-10 w-12 h-12 text-ink-subtle/70" strokeWidth={1.35} />
        ) : (
          <Music2 className={`relative z-10 text-ink-subtle ${iconSize}`} />
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-surface-elevated ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover select-none pointer-events-none"
        loading="lazy"
      />
    </div>
  );
};

/**
 * Sleek hairline scrubber / volume slider.
 */
const CustomSlider: React.FC<{
  value: number;
  min?: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  fillColor?: string;
  ariaLabel: string;
}> = ({
  value,
  min = 0,
  max,
  step = 1,
  disabled = false,
  onChange,
  fillColor = 'var(--palette-coral)',
  ariaLabel,
}) => {
  const safeMax = max > min ? max : min + 1;
  const clamped = Math.min(safeMax, Math.max(min, value));
  const percent = ((clamped - min) / (safeMax - min)) * 100;

  return (
    <div
      className={`relative flex-1 h-6 flex items-center select-none group ${
        disabled ? 'opacity-40 cursor-default' : 'cursor-pointer'
      }`}
    >
      <div className="w-full h-1 rounded-full bg-surface-elevated overflow-hidden">
        <div
          className="h-full rounded-full transition-[width] duration-100"
          style={{ width: `${percent}%`, backgroundColor: fillColor }}
        />
      </div>
      <div
        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-ink shadow-sm pointer-events-none transition-transform duration-150 ${
          disabled ? 'opacity-0' : 'opacity-90 group-hover:scale-125 group-active:scale-135'
        }`}
        style={{ left: `${percent}%` }}
      />
      <input
        type="range"
        min={min}
        max={safeMax}
        step={step}
        value={clamped}
        disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        aria-label={ariaLabel}
        className={`absolute inset-0 w-full h-full opacity-0 m-0 ${
          disabled ? 'cursor-default' : 'cursor-pointer'
        }`}
      />
    </div>
  );
};

export const MusicLoungeView: React.FC<MusicLoungeViewProps> = ({
  youtubeState,
  musicQueue = [],
  musicHistory = [],
  isHost,
  hostName,
  onControl,
  onPlayTrack,
  onAddToQueue,
  onRemoveFromQueue,
  messages = [],
  participants = [],
  currentUser = null,
  onSendMessage,
  onSendReaction,
  typingUsers = [],
  onTypingChange,
  polls = [],
  onCreatePoll,
  onVotePoll,
  onClosePoll,
  moodTheme = 'kivo-neon',
  onChangeMood,
  onKickParticipant,
  onSetAdminAccess,
  onSetSpeakingAccess,
  onSetMicMute,
  onBuzzUser,
  onSetAllowBuzz,
  unreadCount = 0,
  onClearUnread,
  pendingRequests = [],
  onRespondJoinRequest,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('All');
  const [volume, setVolume] = useState(90);
  const [isMuted, setIsMuted] = useState(false);
  const [currentLocalTime, setCurrentLocalTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlayerReady, setIsPlayerReady] = useState(false);
  const [requiresUserInteraction, setRequiresUserInteraction] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioRetryCountRef = useRef<number>(0);
  const [localHistory, setLocalHistory] = useState<MusicHistoryItem[]>([]);
  const [addedToast, setAddedToast] = useState<string | null>(null);
  const [buzzedUserIds, setBuzzedUserIds] = useState<Record<string, boolean>>({});

  const isCurrentUserAdmin = Boolean(
    isHost || currentUser?.isAdmin || currentUser?.isHost || currentUser?.isCreator
  );

  const [desktopTab, setDesktopTab] = useState<'gallery' | 'queue' | 'users'>('gallery');
  const [mobileTab, setMobileTab] = useState<MobileTab>('player');

  const [searchResults, setSearchResults] = useState<MusicTrack[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const desktopSearchInputRef = useRef<HTMLInputElement>(null);

  const [suggestedTracks, setSuggestedTracks] = useState<SuggestedMusicTrack[]>([]);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);
  const [suggestionsSeedTitle, setSuggestionsSeedTitle] = useState<string | null>(null);
  const lastSuggestedForIdRef = useRef<string | null>(null);
  const prevQueueLengthRef = useRef<number>(musicQueue.length);
  const suggestionAbortRef = useRef<AbortController | null>(null);

  const playerRef = useRef<any>(null);
  const playerInitializedRef = useRef<boolean>(false);
  const lastForcedSeekRef = useRef<number>(0);

  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;
  const musicQueueRef = useRef(musicQueue);
  musicQueueRef.current = musicQueue;
  const onPlayTrackRef = useRef(onPlayTrack);
  onPlayTrackRef.current = onPlayTrack;
  const onRemoveFromQueueRef = useRef(onRemoveFromQueue);
  onRemoveFromQueueRef.current = onRemoveFromQueue;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const hasTrack = Boolean(youtubeState.videoId && youtubeState.videoId.trim().length > 0);
  const isPlaying = hasTrack && youtubeState.state === 'playing';
  const currentArtworkUrl = hasTrack
    ? `https://img.youtube.com/vi/${youtubeState.videoId}/hqdefault.jpg`
    : '';

  // Load local listening history
  useEffect(() => {
    try {
      const stored = localStorage.getItem('yoyo_music_history');
      if (stored) {
        setLocalHistory(JSON.parse(stored));
      }
    } catch {}
  }, []);

  // Save played tracks to local history
  useEffect(() => {
    if (!hasTrack) return;
    const currentTrack: MusicHistoryItem = {
      id: youtubeState.videoId,
      title: youtubeState.videoTitle || 'Untitled Track',
      artist: youtubeState.videoAuthor || 'YouTube',
      thumbnail: `https://img.youtube.com/vi/${youtubeState.videoId}/hqdefault.jpg`,
      playedAt: Date.now(),
    };

    setLocalHistory((prev) => {
      const filtered = prev.filter((item) => item.id !== currentTrack.id);
      const updated = [currentTrack, ...filtered].slice(0, 20);
      try {
        localStorage.setItem('yoyo_music_history', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, [hasTrack, youtubeState.videoId, youtubeState.videoTitle, youtubeState.videoAuthor]);

  const combinedHistory = useMemo(() => {
    const map = new Map<string, MusicHistoryItem>();
    musicHistory.forEach((item) => map.set(item.id, item));
    localHistory.forEach((item) => {
      if (!map.has(item.id)) map.set(item.id, item);
    });
    return Array.from(map.values()).sort((a, b) => b.playedAt - a.playedAt);
  }, [musicHistory, localHistory]);

  const lastPlayedTrack = useMemo(() => {
    if (hasTrack) {
      return {
        id: youtubeState.videoId,
        title: youtubeState.videoTitle || 'Untitled Track',
        artist: youtubeState.videoAuthor || 'YouTube',
      };
    }
    if (combinedHistory.length > 0) {
      return {
        id: combinedHistory[0].id,
        title: combinedHistory[0].title,
        artist: combinedHistory[0].artist,
      };
    }
    return null;
  }, [hasTrack, youtubeState.videoId, youtubeState.videoTitle, youtubeState.videoAuthor, combinedHistory]);

  const combinedHistoryRef = useRef(combinedHistory);
  combinedHistoryRef.current = combinedHistory;
  const lastPlayedTrackRef = useRef(lastPlayedTrack);
  lastPlayedTrackRef.current = lastPlayedTrack;

  const fetchSimilarSongs = useCallback(
    async (
      seed: { id: string; title: string; artist: string },
      forceRefresh = false
    ) => {
      if (!seed.title) return;

      suggestionAbortRef.current?.abort();
      const controller = new AbortController();
      suggestionAbortRef.current = controller;

      setIsLoadingSuggestions(true);
      setSuggestionsError(null);
      setSuggestionsSeedTitle(seed.title);

      try {
        const recentTitles = combinedHistoryRef.current
          .filter((item) => item.id !== seed.id)
          .slice(0, 6)
          .map((item) => item.title);

        const response = await fetch('/api/music-suggestions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: seed.title,
            artist: seed.artist,
            videoId: seed.id,
            recentTitles,
            forceRefresh,
          }),
          signal: controller.signal,
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data?.error || 'Unable to load similar song suggestions.');
        }

        if (controller.signal.aborted) return;
        setSuggestedTracks(Array.isArray(data.suggestions) ? data.suggestions : []);
        setSuggestionsSeedTitle(data.seedTitle || seed.title);
        lastSuggestedForIdRef.current = seed.id;
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setSuggestedTracks([]);
        setSuggestionsError(err?.message || 'Unable to load similar song suggestions.');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingSuggestions(false);
        }
      }
    },
    []
  );

  const fetchSimilarSongsRef = useRef(fetchSimilarSongs);
  fetchSimilarSongsRef.current = fetchSimilarSongs;

  // Automatically suggest 3 similar songs when the queue becomes empty
  useEffect(() => {
    const wasNonEmpty = prevQueueLengthRef.current > 0;
    prevQueueLengthRef.current = musicQueue.length;

    if (musicQueue.length === 0 && lastPlayedTrack) {
      if (wasNonEmpty || lastSuggestedForIdRef.current !== lastPlayedTrack.id) {
        fetchSimilarSongs(lastPlayedTrack, false);
      }
    }
  }, [
    musicQueue.length,
    lastPlayedTrack?.id,
    lastPlayedTrack?.title,
    lastPlayedTrack?.artist,
    fetchSimilarSongs,
  ]);

  useEffect(() => {
    return () => {
      suggestionAbortRef.current?.abort();
    };
  }, []);

  // Global YouTube Music Search API
  const executeSearch = useCallback(async (query: string, genre: string) => {
    setIsSearching(true);
    try {
      const res = await fetch(
        `/api/music-search?q=${encodeURIComponent(query)}&genre=${encodeURIComponent(genre)}`
      );
      if (res.ok) {
        const data = await res.json();
        setSearchResults(data.results || []);
      }
    } catch (err) {
      console.warn('Search error:', err);
    } finally {
      setIsSearching(false);
    }
  }, []);

  useEffect(() => {
    executeSearch(searchQuery, selectedGenre);
  }, [selectedGenre]);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => {
      executeSearch(value, selectedGenre);
    }, 400);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    executeSearch(searchQuery, selectedGenre);
  };

  // Safe audio unlock on first user gesture
  const unlockAudio = useCallback(() => {
    unlockSoundEffects();
    setRequiresUserInteraction(false);
    const player = playerRef.current;
    if (player && typeof player.unMute === 'function') {
      try {
        if (!isMuted) {
          player.unMute();
          if (typeof player.setVolume === 'function') {
            player.setVolume(volumeRef.current);
          }
        }
        if (youtubeState.state === 'playing' && hasTrack && typeof player.playVideo === 'function') {
          player.playVideo();
        }
      } catch {}
    }
  }, [isMuted, youtubeState.state, hasTrack]);

  useEffect(() => {
    const handleFirstGesture = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };

    window.addEventListener('pointerdown', handleFirstGesture);
    window.addEventListener('keydown', handleFirstGesture);

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, [unlockAudio]);

  // Lazily initialize persistent off-screen YouTube audio engine once a track exists
  useEffect(() => {
    if (!hasTrack || playerInitializedRef.current) return;
    let checkInterval: NodeJS.Timeout | null = null;

    const initPlayer = () => {
      if (!window.YT || !window.YT.Player) return false;
      if (playerInitializedRef.current) return true;

      try {
        playerInitializedRef.current = true;
        playerRef.current = new window.YT.Player('music-yt-player', {
          videoId: youtubeState.videoId,
          playerVars: {
            autoplay: youtubeState.state === 'playing' ? 1 : 0,
            controls: 0,
            disablekb: 1,
            enablejsapi: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
            widget_referrer: window.location.origin,
          },
          events: {
            onReady: (event: any) => {
              setIsPlayerReady(true);
              setDuration(event.target.getDuration?.() || 0);

              try {
                if (typeof event.target.unMute === 'function') event.target.unMute();
                if (typeof event.target.setVolume === 'function') {
                  event.target.setVolume(volumeRef.current);
                }
              } catch {}

              if (youtubeState.currentTime > 0 && typeof event.target.seekTo === 'function') {
                event.target.seekTo(youtubeState.currentTime, true);
              }

              if (youtubeState.state === 'playing' && typeof event.target.playVideo === 'function') {
                event.target.playVideo();
                setTimeout(() => {
                  try {
                    const st = event.target.getPlayerState?.();
                    if (st !== 1 && st !== 3) {
                      try {
                        if (typeof event.target.mute === 'function') event.target.mute();
                        event.target.playVideo();
                      } catch {}
                      setRequiresUserInteraction(true);
                    }
                  } catch {}
                }, 900);
              }
            },
            onStateChange: (event: any) => {
              if (event.data === 1) {
                setAudioError(null);
                audioRetryCountRef.current = 0;
                const d = event.target.getDuration?.() || 0;
                if (d > 0) setDuration(d);
                try {
                  if (!event.target.isMuted?.()) {
                    setRequiresUserInteraction(false);
                  }
                } catch {
                  setRequiresUserInteraction(false);
                }
              }

              if (event.data === 0) {
                const q = musicQueueRef.current;
                if (q.length > 0 && isHostRef.current) {
                  const nextTrack = q[0];
                  onRemoveFromQueueRef.current(0);
                  onPlayTrackRef.current(nextTrack);
                } else if (q.length === 0 && lastPlayedTrackRef.current) {
                  fetchSimilarSongsRef.current(lastPlayedTrackRef.current, false);
                }
              }
            },
            onError: () => {
              if (audioRetryCountRef.current < 1) {
                audioRetryCountRef.current += 1;
                setTimeout(() => {
                  try {
                    playerRef.current?.loadVideoById?.({
                      videoId: youtubeState.videoId,
                      startSeconds: youtubeState.currentTime || 0,
                    });
                  } catch {}
                }, 650);
                return;
              }
              if (isHostRef.current && musicQueueRef.current.length > 0) {
                const nextTrack = musicQueueRef.current[0];
                setAddedToast('Track unavailable — skipping to next');
                setTimeout(() => setAddedToast(null), 2400);
                onRemoveFromQueueRef.current(0);
                onPlayTrackRef.current(nextTrack);
              } else {
                setAudioError('Track audio unavailable');
              }
            },
          },
        });
        return true;
      } catch {
        playerInitializedRef.current = false;
        return false;
      }
    };

    if (!initPlayer()) {
      checkInterval = setInterval(() => {
        if (initPlayer() && checkInterval) {
          clearInterval(checkInterval);
        }
      }, 250);
    }

    return () => {
      if (checkInterval) clearInterval(checkInterval);
    };
  }, [hasTrack, youtubeState.videoId]);

  useEffect(() => {
    return () => {
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {}
        playerRef.current = null;
        playerInitializedRef.current = false;
      }
    };
  }, []);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isPlayerReady || !hasTrack) return;

    try {
      const currentVideoUrl = player.getVideoUrl?.() || '';
      if (!currentVideoUrl.includes(youtubeState.videoId)) {
        setCurrentLocalTime(0);
        setDuration(0);
        setAudioError(null);
        audioRetryCountRef.current = 0;
        if (typeof player.loadVideoById === 'function') {
          player.loadVideoById({
            videoId: youtubeState.videoId,
            startSeconds: youtubeState.currentTime || 0,
          });
        }
        if (!isMuted) {
          if (typeof player.unMute === 'function') player.unMute();
          if (typeof player.setVolume === 'function') player.setVolume(volumeRef.current);
        }
        if (youtubeState.state === 'playing') {
          if (typeof player.playVideo === 'function') player.playVideo();
        } else {
          if (typeof player.pauseVideo === 'function') player.pauseVideo();
        }
      }
    } catch {}
  }, [youtubeState.videoId, isPlayerReady, hasTrack, isMuted]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isPlayerReady || !hasTrack) return;

    try {
      if (youtubeState.state === 'playing') {
        if (!isMuted) {
          if (typeof player.unMute === 'function') player.unMute();
          if (typeof player.setVolume === 'function') player.setVolume(volumeRef.current);
        }
        if (typeof player.playVideo === 'function') player.playVideo();
      } else if (youtubeState.state === 'paused') {
        if (typeof player.pauseVideo === 'function') player.pauseVideo();
      }
    } catch {}
  }, [youtubeState.state, isPlayerReady, hasTrack, isMuted]);

  const lastAppliedSyncVersionRef = useRef<number>(-1);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isPlayerReady || !hasTrack) return;

    try {
      let targetTime = youtubeState.currentTime;
      if (youtubeState.state === 'playing') {
        const elapsed = Math.max(0, (Date.now() - youtubeState.lastUpdated) / 1000);
        targetTime += elapsed * (youtubeState.playbackRate || 1);
      }

      const version = youtubeState.syncVersion ?? 0;
      const isNewExplicitSync = version > 0 && version !== lastAppliedSyncVersionRef.current;
      if (isNewExplicitSync) {
        lastAppliedSyncVersionRef.current = version;
      }

      if (isNewExplicitSync && youtubeState.updatedBy !== currentUser?.id) {
        lastForcedSeekRef.current = Date.now();
        setCurrentLocalTime(targetTime);
        if (typeof player.seekTo === 'function') {
          player.seekTo(targetTime, true);
        }
        return;
      }

      const localTime = player.getCurrentTime?.() || 0;
      setCurrentLocalTime(localTime);
      const delta = Math.abs(localTime - targetTime);

      if (delta > 1.0 && Date.now() - lastForcedSeekRef.current > 1200) {
        lastForcedSeekRef.current = Date.now();
        if (typeof player.seekTo === 'function') {
          player.seekTo(targetTime, true);
        }
      }
    } catch {}
  }, [
    youtubeState.currentTime,
    youtubeState.lastUpdated,
    youtubeState.state,
    youtubeState.playbackRate,
    youtubeState.syncVersion,
    youtubeState.updatedBy,
    currentUser?.id,
    isPlayerReady,
    hasTrack,
  ]);

  useEffect(() => {
    if (!isPlaying) return;

    const interval = setInterval(() => {
      const player = playerRef.current;
      if (player && typeof player.getCurrentTime === 'function') {
        try {
          const t = player.getCurrentTime() || 0;
          setCurrentLocalTime(t);
          const d = player.getDuration?.() || 0;
          if (d > 0 && d !== duration) setDuration(d);
        } catch {}
      }
    }, 500);

    return () => clearInterval(interval);
  }, [isPlaying, duration]);

  const showToast = (msg: string) => {
    setAddedToast(msg);
    setTimeout(() => setAddedToast(null), 2400);
  };

  const handlePlaySong = (track: MusicTrack) => {
    unlockAudio();
    onPlayTrack(track);
    showToast(`Playing "${track.title}"`);
  };

  const handleQueueSong = (track: MusicTrack) => {
    onAddToQueue(track);
    showToast('Added to queue');
  };

  const handleQueueAllSuggestions = () => {
    if (suggestedTracks.length === 0) return;
    suggestedTracks.forEach((track) => {
      onAddToQueue({
        id: track.id,
        title: track.title,
        artist: track.artist,
        thumbnail: track.thumbnail,
        duration: track.duration,
        genre: track.genre,
      });
    });
    showToast(`Added ${suggestedTracks.length} songs to queue`);
  };

  const handleTogglePlay = () => {
    unlockAudio();
    if (!isHost || !hasTrack) return;
    const player = playerRef.current;
    const time =
      player && typeof player.getCurrentTime === 'function'
        ? player.getCurrentTime() || currentLocalTime
        : currentLocalTime;

    if (isPlaying) {
      onControl({ action: 'pause', time });
    } else {
      onControl({ action: 'play', time });
    }
  };

  const handleSkipNext = () => {
    unlockAudio();
    if (!isHost) return;
    if (musicQueue.length > 0) {
      const nextTrack = musicQueue[0];
      onRemoveFromQueue(0);
      onPlayTrack(nextTrack);
    } else {
      showToast('Queue is empty');
    }
  };

  const handleRewind = () => {
    unlockAudio();
    if (!isHost || !hasTrack) return;
    const target = Math.max(0, currentLocalTime - 10);
    setCurrentLocalTime(target);
    const player = playerRef.current;
    if (player && typeof player.seekTo === 'function') {
      try {
        player.seekTo(target, true);
      } catch {}
    }
    onControl({ action: 'seek', time: target });
  };

  const handleToggleMute = () => {
    const player = playerRef.current;
    if (isMuted) {
      setIsMuted(false);
      if (player) {
        try {
          if (typeof player.unMute === 'function') player.unMute();
          if (typeof player.setVolume === 'function') player.setVolume(volume);
        } catch {}
      }
    } else {
      setIsMuted(true);
      if (player) {
        try {
          if (typeof player.mute === 'function') player.mute();
        } catch {}
      }
    }
  };

  const handleVolumeChange = (val: number) => {
    const rounded = Math.round(val);
    setVolume(rounded);
    const player = playerRef.current;
    if (player && typeof player.setVolume === 'function') {
      try {
        player.setVolume(rounded);
        if (rounded > 0 && isMuted && typeof player.unMute === 'function') {
          player.unMute();
          setIsMuted(false);
        }
      } catch {}
    } else if (rounded > 0 && isMuted) {
      setIsMuted(false);
    }
  };

  const handleSeek = (target: number) => {
    if (!isHost || !hasTrack) return;
    setCurrentLocalTime(target);
    const player = playerRef.current;
    if (player && typeof player.seekTo === 'function') {
      try {
        player.seekTo(target, true);
      } catch {}
    }
    onControl({ action: 'seek', time: target });
  };

  const handleResyncAudio = () => {
    unlockAudio();
    setAudioError(null);
    const player = playerRef.current;
    if (!player || !hasTrack) return;
    try {
      let targetTime = youtubeState.currentTime;
      if (youtubeState.state === 'playing') {
        const elapsed = Math.max(0, (Date.now() - youtubeState.lastUpdated) / 1000);
        targetTime += elapsed * (youtubeState.playbackRate || 1);
      }
      lastForcedSeekRef.current = Date.now();
      setCurrentLocalTime(targetTime);
      if (typeof player.seekTo === 'function') {
        player.seekTo(targetTime, true);
      }
      if (youtubeState.state === 'playing' && typeof player.playVideo === 'function') {
        player.playVideo();
      } else if (youtubeState.state === 'paused' && typeof player.pauseVideo === 'function') {
        player.pauseVideo();
      }
      showToast('Synced with room');
    } catch {}
  };

  const handleRetryAudio = () => {
    setAudioError(null);
    audioRetryCountRef.current = 0;
    const player = playerRef.current;
    if (!player || !hasTrack) return;
    try {
      if (typeof player.loadVideoById === 'function') {
        player.loadVideoById({
          videoId: youtubeState.videoId,
          startSeconds: youtubeState.currentTime || 0,
        });
      }
      unlockAudio();
    } catch {}
  };

  const formatTime = (sec: number) => {
    if (!sec || isNaN(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentLocalTime / duration) * 100) : 0;

  return (
    <div className="flex-1 w-full h-full min-h-0 flex flex-col bg-canvas text-ink overflow-hidden relative select-none transition-colors duration-200">
      {/* Off-screen YouTube audio engine */}
      <div
        className="fixed -bottom-12 -right-12 w-1 h-1 opacity-0 pointer-events-none overflow-hidden"
        aria-hidden="true"
      >
        <div id="music-yt-player" className="w-full h-full" />
      </div>

      {/* =====================================================================
          DESKTOP LAYOUT (>= 1024px) — Minimalist Now Playing Deck + Right Library
      ===================================================================== */}
      <div className="hidden lg:flex flex-1 min-h-0 overflow-hidden">
        {/* Left: Calm Minimalist Player */}
        <div className="w-[380px] xl:w-[420px] shrink-0 border-r border-border flex flex-col justify-between p-7 overflow-y-auto bg-surface relative">
          {/* Subtle top role indicator */}
          <div className="flex items-center justify-between text-xs text-ink-muted shrink-0">
            <span className="truncate">
              {isHost ? 'Host Player' : `Synced with ${hostName}`}
            </span>
            {hasTrack && (
              <button
                type="button"
                onClick={handleResyncAudio}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-muted hover:text-ink transition-colors cursor-pointer"
                title="Resync audio with room"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Resync</span>
              </button>
            )}
          </div>

          {/* Center Artwork & Track Info */}
          <div className="my-auto py-6 flex flex-col items-center">
            <div className="relative w-60 h-60 xl:w-68 xl:h-68 flex items-center justify-center">
              <div
                aria-hidden="true"
                className={`absolute inset-2 rounded-3xl blur-2xl pointer-events-none transition-opacity duration-500 ${
                  isPlaying ? 'opacity-40' : 'opacity-15'
                }`}
                style={{
                  background: isPlaying
                    ? 'var(--palette-glow-playing)'
                    : 'var(--palette-glow-idle)',
                }}
              />
              <AnimatePresence mode="wait">
                <motion.div
                  key={youtubeState.videoId || 'empty-art'}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="relative w-full h-full rounded-2xl overflow-hidden border border-border shadow-2xl shadow-black/30 dark:shadow-black/60"
                >
                  <TrackArtwork
                    src={currentArtworkUrl}
                    alt={hasTrack ? youtubeState.videoTitle : 'No track playing'}
                    className="w-full h-full"
                    isLarge
                  />

                  {requiresUserInteraction && hasTrack && (
                    <button
                      type="button"
                      onClick={unlockAudio}
                      className="absolute inset-0 bg-black/65 backdrop-blur-xs flex flex-col items-center justify-center gap-2 cursor-pointer"
                    >
                      <div className="w-11 h-11 rounded-full bg-coral text-white flex items-center justify-center shadow-lg">
                        <Volume2 className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-semibold text-white">Tap for Audio</span>
                    </button>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Track Meta (Left-aligned like Apple Music / Spotify) */}
            <div className="w-full max-w-[272px] mt-6">
              {hasTrack ? (
                <div className="space-y-1 text-left">
                  <h2 className="font-display text-lg font-bold tracking-tight text-ink leading-snug line-clamp-1">
                    {youtubeState.videoTitle || 'Untitled Track'}
                  </h2>
                  <div className="flex items-center gap-2 text-xs text-ink-muted">
                    {isPlaying && <PlayingBarsIndicator />}
                    <span className="truncate">{youtubeState.videoAuthor || 'YouTube Music'}</span>
                  </div>
                  {audioError && (
                    <button
                      type="button"
                      onClick={handleRetryAudio}
                      className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-coral hover:underline cursor-pointer"
                    >
                      <AlertCircle className="w-3 h-3" />
                      <span>{audioError} · Tap to retry</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-bold text-ink">Nothing playing</h2>
                    <p className="text-xs text-ink-muted">Pick a song to begin</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDesktopTab('gallery');
                      setTimeout(() => desktopSearchInputRef.current?.focus(), 60);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-coral hover:bg-coral-hover text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    Browse
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Scrubber, Transport & Volume */}
          <div className="w-full max-w-[300px] mx-auto space-y-4 shrink-0">
            <div className="space-y-0.5">
              <CustomSlider
                value={currentLocalTime}
                max={duration > 0 ? duration : 100}
                step={0.5}
                disabled={!isHost || !hasTrack}
                onChange={handleSeek}
                fillColor="var(--palette-coral)"
                ariaLabel="Track progress"
              />
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-ink-subtle">
                <span>{formatTime(currentLocalTime)}</span>
                <span>{duration > 0 ? formatTime(duration) : hasTrack ? 'LIVE' : '0:00'}</span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-7">
              <button
                type="button"
                onClick={handleRewind}
                disabled={!isHost || !hasTrack}
                className="w-10 h-10 rounded-full flex items-center justify-center text-ink-muted hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                title="Rewind 10 seconds"
              >
                <SkipBack className="w-5 h-5" />
              </button>

              <motion.button
                type="button"
                whileHover={isHost && hasTrack ? { scale: 1.04 } : undefined}
                whileTap={isHost && hasTrack ? { scale: 0.94 } : undefined}
                onClick={handleTogglePlay}
                disabled={!isHost || !hasTrack}
                className="w-13 h-13 rounded-full bg-coral hover:bg-coral-hover text-white flex items-center justify-center shadow-lg shadow-coral/20 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <Pause className="w-5.5 h-5.5 fill-current" />
                ) : (
                  <Play className="w-5.5 h-5.5 fill-current ml-0.5" />
                )}
              </motion.button>

              <button
                type="button"
                onClick={handleSkipNext}
                disabled={!isHost || musicQueue.length === 0}
                className="w-10 h-10 rounded-full flex items-center justify-center text-ink-muted hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                title="Next in queue"
              >
                <SkipForward className="w-5 h-5" />
              </button>
            </div>

            {/* Minimal Volume Row */}
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleToggleMute}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink transition-colors cursor-pointer shrink-0"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : volume < 50 ? (
                  <Volume1 className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
              <CustomSlider
                value={isMuted ? 0 : volume}
                max={100}
                onChange={handleVolumeChange}
                fillColor="var(--palette-ink)"
                ariaLabel="Volume"
              />
            </div>
          </div>
        </div>

        {/* Right: Clean Search, Queue & People */}
        <div className="flex-1 flex flex-col bg-canvas overflow-hidden min-h-0">
          <div className="px-5 py-3 border-b border-border bg-surface/60 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-6 text-xs font-medium">
              <button
                type="button"
                onClick={() => setDesktopTab('gallery')}
                className={`pb-0.5 transition-colors cursor-pointer whitespace-nowrap border-b-2 ${
                  desktopTab === 'gallery'
                    ? 'text-ink border-coral font-semibold'
                    : 'text-ink-muted hover:text-ink border-transparent'
                }`}
              >
                Search
              </button>

              <button
                type="button"
                onClick={() => setDesktopTab('queue')}
                className={`pb-0.5 transition-colors cursor-pointer whitespace-nowrap border-b-2 flex items-center gap-1.5 ${
                  desktopTab === 'queue'
                    ? 'text-ink border-coral font-semibold'
                    : 'text-ink-muted hover:text-ink border-transparent'
                }`}
              >
                <span>Queue</span>
                {musicQueue.length > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-coral">
                    {musicQueue.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setDesktopTab('users')}
                className={`pb-0.5 transition-colors cursor-pointer whitespace-nowrap border-b-2 flex items-center gap-1.5 ${
                  desktopTab === 'users'
                    ? 'text-ink border-coral font-semibold'
                    : 'text-ink-muted hover:text-ink border-transparent'
                }`}
              >
                <span>People</span>
                <span className="text-[11px] font-mono tabular-nums text-ink-subtle">
                  {participants.length}
                </span>
                {pendingRequests && pendingRequests.length > 0 && isHost && (
                  <span className="w-1.5 h-1.5 rounded-full bg-coral" />
                )}
              </button>
            </div>
          </div>

          <AnimatePresence mode="wait">
            {/* Desktop Search */}
            {desktopTab === 'gallery' && (
              <motion.div
                key="desktop-gallery"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="flex-1 flex flex-col min-h-0 overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-border space-y-3 shrink-0">
                  <form onSubmit={handleSearchSubmit} className="relative flex items-center">
                    {isSearching ? (
                      <Loader2 className="w-4 h-4 text-coral animate-spin absolute left-3.5 pointer-events-none" />
                    ) : (
                      <Search className="w-4 h-4 text-ink-subtle absolute left-3.5 pointer-events-none" />
                    )}
                    <input
                      ref={desktopSearchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => handleSearchChange(e.target.value)}
                      placeholder="Search songs, artists, or paste a YouTube link..."
                      className="w-full h-10 pl-10 pr-20 rounded-xl bg-surface border border-border text-ink text-xs sm:text-sm focus:outline-none focus:border-ink/35 transition-colors placeholder:text-ink-subtle"
                    />
                    <div className="absolute right-1.5 flex items-center gap-1">
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            executeSearch('', selectedGenre);
                          }}
                          className="p-1.5 rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                          title="Clear search"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-lg bg-coral hover:bg-coral-hover text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Go
                      </button>
                    </div>
                  </form>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {GENRE_FILTERS.map((genre) => (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => setSelectedGenre(genre)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          selectedGenre === genre
                            ? 'bg-ink text-canvas'
                            : 'text-ink-muted hover:text-ink hover:bg-surface'
                        }`}
                      >
                        {genre}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 px-5 py-3 overflow-y-auto divide-y divide-border/60">
                  {isSearching
                    ? Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="flex items-center gap-3 py-3 animate-pulse">
                          <div className="w-10 h-10 rounded-lg bg-surface" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3.5 w-2/3 rounded bg-surface" />
                            <div className="h-2.5 w-1/3 rounded bg-surface" />
                          </div>
                        </div>
                      ))
                    : searchResults.map((track) => {
                        const isCurrent = hasTrack && youtubeState.videoId === track.id;
                        return (
                          <div
                            key={track.id}
                            className="flex items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-xl hover:bg-surface/70 transition-colors group"
                          >
                            <div
                              onClick={() => {
                                if (isHost) handlePlaySong(track);
                                else handleQueueSong(track);
                              }}
                              className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                            >
                              <TrackArtwork
                                src={track.thumbnail}
                                alt={track.title}
                                className="w-10 h-10 rounded-lg shrink-0"
                                iconSize="w-4 h-4"
                              />
                              <div className="min-w-0">
                                <h4
                                  className={`text-xs sm:text-[13px] font-semibold truncate ${
                                    isCurrent ? 'text-coral' : 'text-ink'
                                  }`}
                                >
                                  {track.title}
                                </h4>
                                <p className="text-[11px] text-ink-muted truncate font-mono tabular-nums">
                                  {track.artist}
                                  {track.duration ? ` · ${track.duration}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {isHost && (
                                <button
                                  type="button"
                                  onClick={() => handlePlaySong(track)}
                                  className="p-2 rounded-lg text-ink-muted hover:text-coral hover:bg-surface-elevated transition-colors cursor-pointer"
                                  title={isCurrent ? 'Playing' : 'Play now'}
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleQueueSong(track)}
                                className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
                                title="Add to queue"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                </div>
              </motion.div>
            )}

            {/* Desktop Queue */}
            {desktopTab === 'queue' && (
              <motion.div
                key="desktop-queue"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="flex-1 px-5 py-4 overflow-y-auto"
              >
                {musicQueue.length === 0 ? (
                  lastPlayedTrack ? (
                    <div className="space-y-5">
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-border">
                        <div className="min-w-0">
                          <h3 className="text-xs font-semibold text-ink truncate">
                            Up Next Suggestions
                          </h3>
                          <p className="text-[11px] text-ink-muted truncate">
                            Based on {suggestionsSeedTitle || lastPlayedTrack.title}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {suggestedTracks.length > 0 && !isLoadingSuggestions && (
                            <button
                              type="button"
                              onClick={handleQueueAllSuggestions}
                              className="px-3 py-1.5 rounded-lg bg-coral hover:bg-coral-hover text-white text-xs font-semibold cursor-pointer transition-colors"
                            >
                              Queue All
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => fetchSimilarSongs(lastPlayedTrack, true)}
                            disabled={isLoadingSuggestions}
                            className="p-1.5 rounded-lg text-ink-muted hover:text-ink disabled:opacity-50 cursor-pointer"
                            title="Refresh suggestions"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${isLoadingSuggestions ? 'animate-spin' : ''}`}
                            />
                          </button>
                        </div>
                      </div>

                      {isLoadingSuggestions ? (
                        <div className="space-y-3">
                          {[0, 1, 2].map((i) => (
                            <div key={i} className="flex items-center gap-3 py-2 animate-pulse">
                              <div className="w-10 h-10 rounded-lg bg-surface shrink-0" />
                              <div className="flex-1 space-y-2">
                                <div className="h-3.5 w-2/3 rounded bg-surface" />
                                <div className="h-2.5 w-1/2 rounded bg-surface" />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : suggestionsError ? (
                        <div className="py-8 text-center space-y-2.5">
                          <p className="text-xs text-ink-muted">{suggestionsError}</p>
                          <button
                            type="button"
                            onClick={() => fetchSimilarSongs(lastPlayedTrack, true)}
                            className="px-3.5 py-1.5 rounded-lg bg-coral text-white text-xs font-semibold cursor-pointer"
                          >
                            Try Again
                          </button>
                        </div>
                      ) : (
                        <div className="divide-y divide-border/60">
                          {suggestedTracks.map((track) => (
                            <div
                              key={track.id}
                              className="flex items-center justify-between gap-3 py-2.5"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <TrackArtwork
                                  src={track.thumbnail}
                                  alt={track.title}
                                  className="w-10 h-10 rounded-lg shrink-0"
                                  iconSize="w-4 h-4"
                                />
                                <div className="min-w-0">
                                  <h4 className="text-xs font-semibold text-ink truncate">
                                    {track.title}
                                  </h4>
                                  <p className="text-[11px] text-ink-muted truncate font-mono tabular-nums">
                                    {track.artist}
                                    {track.duration ? ` · ${track.duration}` : ''}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {isHost && (
                                  <button
                                    type="button"
                                    onClick={() => handlePlaySong(track)}
                                    className="p-2 rounded-lg text-ink-muted hover:text-coral hover:bg-surface transition-colors cursor-pointer"
                                    title="Play now"
                                  >
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleQueueSong(track)}
                                  className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
                                  title="Add to queue"
                                >
                                  <Plus className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2.5">
                      <ListMusic className="w-7 h-7 text-ink-subtle" strokeWidth={1.5} />
                      <p className="text-sm font-semibold text-ink">Queue is empty</p>
                      <p className="text-xs text-ink-muted">
                        Search tracks to line up songs for the room.
                      </p>
                      <button
                        type="button"
                        onClick={() => setDesktopTab('gallery')}
                        className="mt-1 px-4 py-2 rounded-lg bg-coral hover:bg-coral-hover text-white text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Browse Music
                      </button>
                    </div>
                  )
                ) : (
                  <div className="divide-y divide-border/60">
                    {musicQueue.map((track, idx) => (
                      <div
                        key={`${track.id}-${idx}`}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 text-center text-xs font-mono tabular-nums text-ink-subtle">
                            {idx + 1}
                          </span>
                          <TrackArtwork
                            src={track.thumbnail}
                            alt={track.title}
                            className="w-10 h-10 rounded-lg shrink-0"
                            iconSize="w-4 h-4"
                          />
                          <div className="min-w-0">
                            <h4 className="text-xs font-semibold text-ink truncate">
                              {track.title}
                            </h4>
                            <p className="text-[11px] text-ink-muted truncate">{track.artist}</p>
                          </div>
                        </div>
                        {isHost && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onRemoveFromQueue(idx);
                                handlePlaySong(track);
                              }}
                              className="p-2 rounded-lg text-ink-muted hover:text-coral hover:bg-surface transition-colors cursor-pointer"
                              title="Play now"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveFromQueue(idx)}
                              className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
                              title="Remove from queue"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}

            {/* Desktop People */}
            {desktopTab === 'users' && (
              <motion.div
                key="desktop-users"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="flex-1 px-5 py-4 overflow-y-auto space-y-4"
              >
                {pendingRequests && pendingRequests.length > 0 && isHost && (
                  <div className="p-3.5 rounded-xl bg-coral/10 border border-coral/35 space-y-2.5">
                    <div className="text-xs font-semibold text-ink">
                      Waiting to Join ({pendingRequests.length})
                    </div>
                    {pendingRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-surface border border-border"
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border flex items-center justify-center font-bold text-xs">
                            {req.name.charAt(0)}
                          </div>
                          <span className="text-xs font-semibold text-ink">{req.name}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onRespondJoinRequest?.(req.id, true)}
                            className="px-3 py-1 rounded-lg bg-coral hover:bg-coral-hover text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Allow
                          </button>
                          <button
                            type="button"
                            onClick={() => onRespondJoinRequest?.(req.id, false)}
                            className="px-3 py-1 rounded-lg bg-surface-elevated border border-border text-ink text-[11px] font-semibold cursor-pointer"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {currentUser && onSetAllowBuzz && (
                  <div className="flex items-center justify-between gap-3 py-2 border-b border-border">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ink">Allow Buzzes</div>
                      <div className="text-[11px] text-ink-muted truncate">
                        {currentUser.allowBuzz !== false
                          ? 'Others can ping your screen'
                          : 'Buzz alerts disabled'}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={currentUser.allowBuzz !== false}
                      onClick={() => onSetAllowBuzz(currentUser.allowBuzz === false)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                        currentUser.allowBuzz !== false
                          ? 'bg-coral border-coral'
                          : 'bg-surface-elevated border-border'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                          currentUser.allowBuzz !== false ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                )}

                <div className="divide-y divide-border/60">
                  {participants.map((p) => {
                    const isMe = p.id === currentUser?.id;
                    const isCreator = Boolean(p.isCreator);
                    const isAdmin = Boolean(p.isAdmin || p.isHost);
                    return (
                      <div key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-surface border border-border flex items-center justify-center shrink-0">
                            <AvatarIcon name={p.avatar} className="text-lg" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink truncate">
                              {p.name} {isMe ? '(You)' : ''}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5 text-[10px] font-mono tabular-nums text-ink-muted">
                              {isCreator ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-coral">
                                  <Crown className="w-3 h-3" /> Creator
                                </span>
                              ) : isAdmin ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-ink">
                                  <ShieldCheck className="w-3 h-3 text-coral" /> Admin
                                </span>
                              ) : (
                                <span>Member</span>
                              )}
                              <span>· {p.latencyMs ? `${p.latencyMs}ms` : 'live'}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isMe && onBuzzUser && (
                            <button
                              type="button"
                              disabled={p.allowBuzz === false}
                              onClick={() => {
                                if (p.allowBuzz === false) return;
                                onBuzzUser(p.id);
                                setBuzzedUserIds((prev) => ({ ...prev, [p.id]: true }));
                                setTimeout(() => {
                                  setBuzzedUserIds((prev) => ({ ...prev, [p.id]: false }));
                                }, 1200);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition border ${
                                p.allowBuzz === false
                                  ? 'bg-surface border-border text-ink-muted opacity-50 cursor-not-allowed'
                                  : buzzedUserIds[p.id]
                                  ? 'bg-coral text-white border-coral'
                                  : 'bg-surface hover:bg-coral/12 border-border text-ink hover:text-coral cursor-pointer'
                              }`}
                            >
                              <Vibrate className="w-3.5 h-3.5" />
                              <span>
                                {p.allowBuzz === false
                                  ? 'Off'
                                  : buzzedUserIds[p.id]
                                  ? 'Buzzed'
                                  : 'Buzz'}
                              </span>
                            </button>
                          )}
                          {isCurrentUserAdmin && !isMe && !isCreator && onSetAdminAccess && (
                            <button
                              type="button"
                              onClick={() => onSetAdminAccess(p.id, !isAdmin)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                isAdmin
                                  ? 'bg-surface border border-border text-ink'
                                  : 'bg-coral text-white'
                              }`}
                            >
                              {isAdmin ? 'Revoke' : 'Make Admin'}
                            </button>
                          )}
                          {isCurrentUserAdmin && !isMe && !isCreator && onKickParticipant && (
                            <button
                              type="button"
                              onClick={() =>
                                onKickParticipant(p.id, p.name, 'Removed by room admin')
                              }
                              className="p-1.5 rounded-lg text-ink-muted hover:text-coral transition cursor-pointer"
                              title="Remove user"
                            >
                              <UserX className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* =====================================================================
          MOBILE LAYOUT (< 1024px) — Clean, Bounded, Zero-Overlap Music App
      ===================================================================== */}
      <div className="flex lg:hidden flex-1 flex-col min-h-0 overflow-hidden bg-canvas relative">
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
          <AnimatePresence mode="wait">
            {/* TAB 1: MINIMAL PLAYER */}
            {mobileTab === 'player' && (
              <motion.div
                key="mobile-player"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 min-h-0 flex flex-col justify-between px-6 pt-3 pb-4 overflow-hidden bg-canvas"
              >
                {/* Quiet Top Status Bar (never clipped or overlapped) */}
                <div className="flex items-center justify-between gap-2 shrink-0 h-7 relative z-10">
                  <span className="text-[11px] font-medium text-ink-muted truncate">
                    {isHost ? 'Music Lounge' : `Synced with ${hostName}`}
                  </span>
                  {hasTrack && (
                    <button
                      type="button"
                      onClick={handleResyncAudio}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted active:text-ink cursor-pointer shrink-0"
                      title="Resync audio with room"
                    >
                      <RefreshCw className="w-3 h-3 text-coral" />
                      <span>Resync</span>
                    </button>
                  )}
                </div>

                {/* Bounded Center Artwork (scales safely to viewport height & width, zero overlap) */}
                <div className="flex-1 min-h-0 flex items-center justify-center py-2 overflow-hidden">
                  <div className="relative w-[min(58vw,31dvh,232px)] aspect-square shrink-0">
                    <div
                      aria-hidden="true"
                      className={`absolute inset-2 rounded-3xl blur-2xl pointer-events-none transition-opacity duration-500 ${
                        isPlaying ? 'opacity-40' : 'opacity-15'
                      }`}
                      style={{
                        background: isPlaying
                          ? 'var(--palette-glow-playing)'
                          : 'var(--palette-glow-idle)',
                      }}
                    />

                    <div className="relative w-full h-full rounded-2xl overflow-hidden border border-border shadow-2xl shadow-black/30 dark:shadow-black/60">
                      <TrackArtwork
                        src={currentArtworkUrl}
                        alt={hasTrack ? youtubeState.videoTitle : 'No track playing'}
                        className="w-full h-full"
                        isLarge
                      />

                      {requiresUserInteraction && hasTrack && (
                        <button
                          type="button"
                          onClick={unlockAudio}
                          className="absolute inset-0 bg-black/65 backdrop-blur-xs flex flex-col items-center justify-center gap-2 cursor-pointer"
                        >
                          <div className="w-11 h-11 rounded-full bg-coral text-white flex items-center justify-center shadow-lg">
                            <Volume2 className="w-5 h-5" />
                          </div>
                          <span className="text-xs font-semibold text-white">Tap for Audio</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Track Info + Scrubber + Thumb-Zone Transport */}
                <div className="w-full max-w-sm mx-auto space-y-3 shrink-0">
                  {hasTrack ? (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="font-display text-lg font-bold tracking-tight text-ink leading-tight truncate">
                          {youtubeState.videoTitle || 'Untitled Track'}
                        </h2>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-ink-muted">
                          {isPlaying && <PlayingBarsIndicator />}
                          <span className="truncate">
                            {youtubeState.videoAuthor || 'YouTube Music'}
                          </span>
                        </div>
                        {audioError && (
                          <button
                            type="button"
                            onClick={handleRetryAudio}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-coral cursor-pointer"
                          >
                            <AlertCircle className="w-3 h-3" />
                            <span>{audioError} · Tap to retry</span>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setMobileTab('search')}
                        className="w-10 h-10 rounded-full text-ink-muted active:text-ink hover:bg-surface flex items-center justify-center shrink-0 cursor-pointer"
                        aria-label="Search songs"
                      >
                        <Search className="w-4.5 h-4.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="font-display text-base font-bold text-ink">
                          Nothing playing
                        </h2>
                        <p className="text-xs text-ink-muted truncate">
                          Search a song to start listening
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setMobileTab('search')}
                        className="px-4 py-2 rounded-lg bg-coral active:bg-coral-hover text-white text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        Search
                      </button>
                    </div>
                  )}

                  {/* Scrubber */}
                  <div className="space-y-0.5">
                    <CustomSlider
                      value={currentLocalTime}
                      max={duration > 0 ? duration : 100}
                      step={0.5}
                      disabled={!isHost || !hasTrack}
                      onChange={handleSeek}
                      fillColor="var(--palette-coral)"
                      ariaLabel="Track progress"
                    />
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-ink-subtle">
                      <span>{formatTime(currentLocalTime)}</span>
                      <span>
                        {duration > 0 ? formatTime(duration) : hasTrack ? 'LIVE' : '0:00'}
                      </span>
                    </div>
                  </div>

                  {/* Clean Transport Controls */}
                  <div className="flex items-center justify-center gap-8">
                    <button
                      type="button"
                      onClick={handleRewind}
                      disabled={!isHost || !hasTrack}
                      className="w-11 h-11 rounded-full flex items-center justify-center text-ink-muted active:text-ink disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      title="Rewind 10 seconds"
                    >
                      <SkipBack className="w-5 h-5" />
                    </button>

                    <motion.button
                      type="button"
                      whileTap={isHost && hasTrack ? { scale: 0.92 } : undefined}
                      onClick={handleTogglePlay}
                      disabled={!isHost || !hasTrack}
                      className="w-14 h-14 rounded-full bg-coral text-white flex items-center justify-center shadow-lg shadow-coral/25 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      title={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isPlaying ? (
                        <Pause className="w-6 h-6 fill-current" />
                      ) : (
                        <Play className="w-6 h-6 fill-current ml-0.5" />
                      )}
                    </motion.button>

                    <button
                      type="button"
                      onClick={handleSkipNext}
                      disabled={!isHost || musicQueue.length === 0}
                      className="w-11 h-11 rounded-full flex items-center justify-center text-ink-muted active:text-ink disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      title="Next in queue"
                    >
                      <SkipForward className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Subtle Volume Row */}
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleToggleMute}
                      className="w-7 h-7 flex items-center justify-center text-ink-muted active:text-ink shrink-0 cursor-pointer"
                      aria-label={isMuted ? 'Unmute' : 'Mute'}
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-3.5 h-3.5" />
                      ) : volume < 50 ? (
                        <Volume1 className="w-3.5 h-3.5" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <CustomSlider
                      value={isMuted ? 0 : volume}
                      max={100}
                      onChange={handleVolumeChange}
                      fillColor="var(--palette-ink)"
                      ariaLabel="Volume"
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {/* TAB 2: SEARCH */}
            {mobileTab === 'search' && (
              <motion.div
                key="mobile-search"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="flex-1 flex flex-col min-h-0 overflow-hidden bg-canvas"
              >
                <div className="px-4 pt-3 pb-3 border-b border-border space-y-2.5 shrink-0">
                  <form onSubmit={handleSearchSubmit} className="relative flex items-center">
                    {isSearching ? (
                      <Loader2 className="w-4 h-4 text-coral animate-spin absolute left-3.5 pointer-events-none" />
                    ) : (
                      <Search className="w-4 h-4 text-ink-subtle absolute left-3.5 pointer-events-none" />
                    )}
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => handleSearchChange(e.target.value)}
                      placeholder="Search songs, artists, or YouTube link"
                      className="w-full h-10 pl-10 pr-20 rounded-xl bg-surface border border-border text-ink text-sm focus:border-ink/35 focus:outline-none placeholder:text-ink-subtle"
                    />
                    <div className="absolute right-1.5 flex items-center gap-1">
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            executeSearch('', selectedGenre);
                          }}
                          className="p-1.5 rounded-lg text-ink-muted active:text-ink cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="submit"
                        className="px-3 py-1 rounded-lg bg-coral text-white text-xs font-semibold cursor-pointer"
                      >
                        Go
                      </button>
                    </div>
                  </form>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {GENRE_FILTERS.map((genre) => (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => setSelectedGenre(genre)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          selectedGenre === genre
                            ? 'bg-ink text-canvas'
                            : 'text-ink-muted'
                        }`}
                      >
                        {genre}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className={`flex-1 px-4 pt-2 overflow-y-auto divide-y divide-border/60 ${
                    hasTrack ? 'pb-24' : 'pb-6'
                  }`}
                >
                  {isSearching ? (
                    Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="flex items-center gap-3 py-3 animate-pulse">
                        <div className="w-11 h-11 rounded-lg bg-surface" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3.5 w-3/4 rounded bg-surface" />
                          <div className="h-2.5 w-1/2 rounded bg-surface" />
                        </div>
                      </div>
                    ))
                  ) : searchResults.length === 0 ? (
                    <div className="py-12 text-center space-y-2">
                      <Search className="w-7 h-7 text-ink-subtle mx-auto" />
                      <p className="text-sm font-semibold text-ink">No songs found</p>
                      <p className="text-xs text-ink-muted">
                        Try another song title, artist, or YouTube URL.
                      </p>
                    </div>
                  ) : (
                    searchResults.map((track) => {
                      const isCurrent = hasTrack && youtubeState.videoId === track.id;
                      return (
                        <div
                          key={track.id}
                          className="flex items-center justify-between gap-3 py-2.5 min-h-[60px]"
                        >
                          <div
                            onClick={() => {
                              if (isHost) {
                                handlePlaySong(track);
                                setMobileTab('player');
                              } else {
                                handleQueueSong(track);
                              }
                            }}
                            className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                          >
                            <TrackArtwork
                              src={track.thumbnail}
                              alt={track.title}
                              className="w-11 h-11 rounded-lg shrink-0"
                              iconSize="w-4 h-4"
                            />
                            <div className="min-w-0">
                              <h4
                                className={`text-sm font-semibold truncate ${
                                  isCurrent ? 'text-coral' : 'text-ink'
                                }`}
                              >
                                {track.title}
                              </h4>
                              <p className="text-xs text-ink-muted truncate font-mono tabular-nums">
                                {track.artist}
                                {track.duration ? ` · ${track.duration}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {isHost && (
                              <button
                                type="button"
                                onClick={() => {
                                  handlePlaySong(track);
                                  setMobileTab('player');
                                }}
                                className="w-9 h-9 rounded-lg text-ink-muted active:text-coral flex items-center justify-center cursor-pointer"
                                title="Play now"
                              >
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleQueueSong(track)}
                              className="w-9 h-9 rounded-lg text-ink-muted active:text-ink flex items-center justify-center cursor-pointer"
                              title="Add to queue"
                            >
                              <Plus className="w-4.5 h-4.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </motion.div>
            )}

            {/* TAB 3: QUEUE */}
            {mobileTab === 'queue' && (
              <motion.div
                key="mobile-queue"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className={`flex-1 px-4 pt-4 overflow-y-auto space-y-2 ${
                  hasTrack ? 'pb-24' : 'pb-6'
                }`}
              >
                <div className="flex items-center justify-between pb-2.5 border-b border-border">
                  <h2 className="text-sm font-bold text-ink">
                    Up Next {musicQueue.length > 0 ? `(${musicQueue.length})` : ''}
                  </h2>
                  {isHost && musicQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSkipNext}
                      className="text-xs font-semibold text-coral cursor-pointer flex items-center gap-1"
                    >
                      <span>Play Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {musicQueue.length === 0 ? (
                  lastPlayedTrack ? (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-xs font-semibold text-ink truncate">
                            Similar to {suggestionsSeedTitle || lastPlayedTrack.title}
                          </h3>
                          <p className="text-[11px] text-ink-muted">
                            Recommended tracks
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {suggestedTracks.length > 0 && !isLoadingSuggestions && (
                            <button
                              type="button"
                              onClick={handleQueueAllSuggestions}
                              className="px-3 py-1.5 rounded-lg bg-coral active:bg-coral-hover text-white text-xs font-semibold cursor-pointer"
                            >
                              Add All
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => fetchSimilarSongs(lastPlayedTrack, true)}
                            disabled={isLoadingSuggestions}
                            className="w-8 h-8 rounded-lg text-ink-muted flex items-center justify-center disabled:opacity-50 cursor-pointer"
                            aria-label="Refresh similar songs"
                          >
                            <RefreshCw
                              className={`w-4 h-4 ${isLoadingSuggestions ? 'animate-spin' : ''}`}
                            />
                          </button>
                        </div>
                      </div>

                      {isLoadingSuggestions ? (
                        <div className="space-y-2">
                          {[0, 1, 2].map((i) => (
                            <div key={i} className="flex items-center gap-3 py-2 animate-pulse">
                              <div className="w-11 h-11 rounded-lg bg-surface shrink-0" />
                              <div className="flex-1 space-y-2">
                                <div className="h-3.5 w-2/3 rounded bg-surface" />
                                <div className="h-2.5 w-1/2 rounded bg-surface" />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : suggestionsError ? (
                        <div className="py-6 text-center space-y-2.5">
                          <p className="text-xs text-ink-muted">{suggestionsError}</p>
                          <button
                            type="button"
                            onClick={() => fetchSimilarSongs(lastPlayedTrack, true)}
                            className="px-3.5 py-1.5 rounded-lg bg-coral text-white text-xs font-semibold cursor-pointer"
                          >
                            Try Again
                          </button>
                        </div>
                      ) : (
                        <div className="divide-y divide-border/60">
                          {suggestedTracks.map((track) => (
                            <div
                              key={track.id}
                              className="flex items-center justify-between gap-3 py-2.5 min-h-[60px]"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <TrackArtwork
                                  src={track.thumbnail}
                                  alt={track.title}
                                  className="w-11 h-11 rounded-lg shrink-0"
                                  iconSize="w-4 h-4"
                                />
                                <div className="min-w-0">
                                  <h4 className="text-sm font-semibold text-ink truncate">
                                    {track.title}
                                  </h4>
                                  <p className="text-xs text-ink-muted truncate font-mono tabular-nums">
                                    {track.artist}
                                    {track.duration ? ` · ${track.duration}` : ''}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {isHost && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handlePlaySong(track);
                                      setMobileTab('player');
                                    }}
                                    className="w-9 h-9 rounded-lg text-ink-muted active:text-coral flex items-center justify-center cursor-pointer"
                                    title="Play now"
                                  >
                                    <Play className="w-4 h-4 fill-current ml-0.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleQueueSong(track)}
                                  className="w-9 h-9 rounded-lg text-ink-muted active:text-ink flex items-center justify-center cursor-pointer"
                                  title="Add to queue"
                                >
                                  <Plus className="w-4.5 h-4.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="py-16 text-center space-y-2.5">
                      <ListMusic className="w-7 h-7 text-ink-subtle mx-auto" strokeWidth={1.5} />
                      <p className="text-sm font-semibold text-ink">Queue is empty</p>
                      <p className="text-xs text-ink-muted">
                        Add songs from Search to build your playlist.
                      </p>
                      <button
                        type="button"
                        onClick={() => setMobileTab('search')}
                        className="mt-1 px-4 py-2 rounded-lg bg-coral active:bg-coral-hover text-white text-xs font-semibold cursor-pointer"
                      >
                        Browse Music
                      </button>
                    </div>
                  )
                ) : (
                  <div className="divide-y divide-border/60">
                    {musicQueue.map((track, idx) => (
                      <div
                        key={`${track.id}-${idx}`}
                        className="flex items-center justify-between gap-3 py-2.5 min-h-[58px]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 text-center text-xs font-mono tabular-nums text-ink-subtle">
                            {idx + 1}
                          </span>
                          <TrackArtwork
                            src={track.thumbnail}
                            alt={track.title}
                            className="w-10 h-10 rounded-lg shrink-0"
                            iconSize="w-4 h-4"
                          />
                          <div className="min-w-0">
                            <h4 className="text-sm font-semibold text-ink truncate">
                              {track.title}
                            </h4>
                            <p className="text-xs text-ink-muted truncate">{track.artist}</p>
                          </div>
                        </div>

                        {isHost && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onRemoveFromQueue(idx);
                                handlePlaySong(track);
                                setMobileTab('player');
                              }}
                              className="w-9 h-9 rounded-lg text-ink-muted active:text-coral flex items-center justify-center cursor-pointer"
                              title="Play now"
                            >
                              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveFromQueue(idx)}
                              className="w-9 h-9 rounded-lg text-ink-muted active:text-ink flex items-center justify-center cursor-pointer"
                              title="Remove"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}

            {/* TAB 4: CHAT */}
            {mobileTab === 'chat' && (
              <motion.div
                key="mobile-chat"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className={`flex-1 flex flex-col min-h-0 overflow-hidden ${hasTrack ? 'pb-18' : ''}`}
              >
                <ChatSidebar
                  isOpen={true}
                  onClose={() => {}}
                  messages={messages}
                  participants={participants}
                  currentUser={currentUser}
                  onSendMessage={onSendMessage || (() => {})}
                  onSendReaction={onSendReaction || (() => {})}
                  typingUsers={typingUsers}
                  onTypingChange={onTypingChange}
                  polls={polls}
                  onCreatePoll={onCreatePoll}
                  onVotePoll={onVotePoll}
                  onClosePoll={onClosePoll}
                  moodTheme={moodTheme}
                  onChangeMood={onChangeMood}
                  isMobileLayout={true}
                  onKickParticipant={onKickParticipant}
                  onSetAdminAccess={onSetAdminAccess}
                  onSetSpeakingAccess={onSetSpeakingAccess}
                  onSetMicMute={onSetMicMute}
                  onBuzzUser={onBuzzUser}
                  onSetAllowBuzz={onSetAllowBuzz}
                  pendingRequests={pendingRequests}
                  onRespondJoinRequest={onRespondJoinRequest}
                />
              </motion.div>
            )}

            {/* TAB 5: PEOPLE */}
            {mobileTab === 'users' && (
              <motion.div
                key="mobile-users"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className={`flex-1 px-4 pt-4 overflow-y-auto space-y-4 ${
                  hasTrack ? 'pb-24' : 'pb-6'
                }`}
              >
                {pendingRequests && pendingRequests.length > 0 && isHost && (
                  <div className="p-3.5 rounded-xl bg-coral/10 border border-coral/35 space-y-2.5">
                    <div className="text-xs font-semibold text-ink">
                      Waiting to Join ({pendingRequests.length})
                    </div>
                    {pendingRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-surface border border-border"
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border flex items-center justify-center font-bold text-xs">
                            {req.name.charAt(0)}
                          </div>
                          <span className="text-xs font-semibold text-ink">{req.name}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onRespondJoinRequest?.(req.id, true)}
                            className="px-3 py-1 rounded-lg bg-coral hover:bg-coral-hover text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Allow
                          </button>
                          <button
                            type="button"
                            onClick={() => onRespondJoinRequest?.(req.id, false)}
                            className="px-3 py-1 rounded-lg bg-surface-elevated border border-border text-ink text-[11px] font-semibold cursor-pointer"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {currentUser && onSetAllowBuzz && (
                  <div className="flex items-center justify-between gap-3 py-2 border-b border-border">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ink">Allow Buzzes</div>
                      <div className="text-[11px] text-ink-muted truncate">
                        {currentUser.allowBuzz !== false
                          ? 'Others can buzz & vibrate your phone'
                          : 'Buzz alerts disabled'}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={currentUser.allowBuzz !== false}
                      onClick={() => onSetAllowBuzz(currentUser.allowBuzz === false)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                        currentUser.allowBuzz !== false
                          ? 'bg-coral border-coral'
                          : 'bg-surface-elevated border-border'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                          currentUser.allowBuzz !== false ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                )}

                <div className="divide-y divide-border/60">
                  {participants.map((p) => {
                    const isMe = p.id === currentUser?.id;
                    const isCreator = Boolean(p.isCreator);
                    const isAdmin = Boolean(p.isAdmin || p.isHost);
                    return (
                      <div key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-surface border border-border flex items-center justify-center shrink-0">
                            <AvatarIcon name={p.avatar} className="text-lg" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink truncate">
                              {p.name} {isMe ? '(You)' : ''}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5 text-[10px] font-mono tabular-nums text-ink-muted">
                              {isCreator ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-coral">
                                  <Crown className="w-3 h-3" /> Creator
                                </span>
                              ) : isAdmin ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-ink">
                                  <ShieldCheck className="w-3 h-3 text-coral" /> Admin
                                </span>
                              ) : (
                                <span>Member</span>
                              )}
                              <span>· {p.latencyMs ? `${p.latencyMs}ms` : 'live'}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isMe && onBuzzUser && (
                            <button
                              type="button"
                              disabled={p.allowBuzz === false}
                              onClick={() => {
                                if (p.allowBuzz === false) return;
                                onBuzzUser(p.id);
                                setBuzzedUserIds((prev) => ({ ...prev, [p.id]: true }));
                                setTimeout(() => {
                                  setBuzzedUserIds((prev) => ({ ...prev, [p.id]: false }));
                                }, 1200);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition border ${
                                p.allowBuzz === false
                                  ? 'bg-surface border-border text-ink-muted opacity-50 cursor-not-allowed'
                                  : buzzedUserIds[p.id]
                                  ? 'bg-coral text-white border-coral'
                                  : 'bg-surface hover:bg-coral/12 border-border text-ink hover:text-coral cursor-pointer'
                              }`}
                            >
                              <Vibrate className="w-3.5 h-3.5" />
                              <span>
                                {p.allowBuzz === false
                                  ? 'Off'
                                  : buzzedUserIds[p.id]
                                  ? 'Buzzed'
                                  : 'Buzz'}
                              </span>
                            </button>
                          )}
                          {isCurrentUserAdmin && !isMe && !isCreator && onSetAdminAccess && (
                            <button
                              type="button"
                              onClick={() => onSetAdminAccess(p.id, !isAdmin)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                isAdmin
                                  ? 'bg-surface border border-border text-ink'
                                  : 'bg-coral text-white'
                              }`}
                            >
                              {isAdmin ? 'Revoke' : 'Make Admin'}
                            </button>
                          )}
                          {isCurrentUserAdmin && !isMe && !isCreator && onKickParticipant && (
                            <button
                              type="button"
                              onClick={() =>
                                onKickParticipant(p.id, p.name, 'Removed by room admin')
                              }
                              className="p-1.5 rounded-lg text-ink-muted hover:text-coral transition cursor-pointer"
                              title="Remove user"
                            >
                              <UserX className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Floating Compact Mini-Player */}
        <AnimatePresence>
          {mobileTab !== 'player' && hasTrack && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="absolute bottom-18 left-3 right-3 z-30 rounded-xl bg-surface/95 backdrop-blur-xl border border-border shadow-xl shadow-black/25 dark:shadow-black/60 overflow-hidden"
            >
              <div className="px-3 py-2 flex items-center justify-between gap-2.5">
                <div
                  onClick={() => setMobileTab('player')}
                  className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
                >
                  <TrackArtwork
                    src={currentArtworkUrl}
                    alt={youtubeState.videoTitle}
                    className="w-10 h-10 rounded-lg shrink-0"
                    iconSize="w-4 h-4"
                  />
                  <div className="min-w-0">
                    <h4 className="text-xs font-semibold text-ink truncate">
                      {youtubeState.videoTitle || 'Untitled Track'}
                    </h4>
                    <p className="text-[11px] text-ink-muted truncate">
                      {youtubeState.videoAuthor || 'YouTube'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    disabled={!isHost}
                    className="w-9 h-9 rounded-full bg-coral text-white flex items-center justify-center active:scale-95 disabled:opacity-40 cursor-pointer"
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                  {musicQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSkipNext}
                      disabled={!isHost}
                      className="w-9 h-9 rounded-full text-ink flex items-center justify-center active:scale-95 disabled:opacity-35 cursor-pointer"
                      aria-label="Next track"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="w-full h-0.5 bg-surface-elevated">
                <div
                  className="h-full bg-coral transition-[width] duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom Navigation Bar */}
        <nav
          aria-label="Music Lounge navigation"
          className="h-16 bg-surface/95 backdrop-blur-xl border-t border-border grid grid-cols-5 items-center px-1 shrink-0 z-40 pb-safe"
        >
          {(
            [
              { id: 'player', label: 'Player', icon: Disc3 },
              { id: 'search', label: 'Search', icon: Search },
              { id: 'queue', label: 'Queue', icon: ListMusic, badge: musicQueue.length },
              {
                id: 'chat',
                label: 'Chat',
                icon: MessageSquare,
                badge:
                  mobileTab !== 'chat'
                    ? unreadCount + (isHost ? pendingRequests.length : 0)
                    : 0,
              },
              { id: 'users', label: 'People', icon: Users, badge: pendingRequests?.length || 0 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mobileTab === tab.id;
            const badgeCount = 'badge' in tab ? tab.badge : 0;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMobileTab(tab.id);
                  if (tab.id === 'chat') onClearUnread?.();
                }}
                className={`relative h-full min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-ink' : 'text-ink-subtle active:text-ink'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-tab-indicator"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute top-0 w-7 h-0.5 rounded-full bg-coral"
                  />
                )}
                <div className="relative">
                  <Icon className={`w-5 h-5 ${active ? 'text-coral' : ''}`} />
                  {badgeCount > 0 ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-coral text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {badgeCount > 9 ? '9+' : badgeCount}
                    </span>
                  ) : (
                    tab.id === 'queue' &&
                    musicQueue.length === 0 &&
                    suggestedTracks.length > 0 && (
                      <span
                        className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-coral"
                        aria-label="Similar picks ready"
                      />
                    )
                  )}
                </div>
                <span className={`text-[10px] leading-none ${active ? 'font-semibold' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Subtle Floating Toast */}
      <AnimatePresence>
        {addedToast && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 lg:left-auto lg:right-6 lg:translate-x-0 z-50 px-4 py-2.5 rounded-xl bg-ink text-canvas text-xs font-semibold shadow-2xl flex items-center gap-2 whitespace-nowrap"
          >
            <Check className="w-4 h-4 text-coral" />
            <span>{addedToast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
