import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  Play,
  X,
  Loader2,
  Film,
  Lock,
  Check,
  RefreshCw,
  AlertCircle,
  Tv,
} from 'lucide-react';
import { extractYouTubeId } from '../utils/youtube';

export interface YouTubeSearchItem {
  id: string;
  title: string;
  channel: string;
  duration: string;
  views?: string;
  published?: string;
  thumbnail: string;
  category?: string;
}

const VIDEO_CATEGORIES = [
  'Trending',
  'Movies',
  'Gaming',
  'Music',
  'Comedy',
  'Tech',
  'Documentary',
  'Sports',
] as const;

interface YouTubeSearchLibraryProps {
  isHost: boolean;
  currentVideoId: string;
  onSelectVideo: (videoId: string, title?: string, author?: string) => void;
  variant?: 'panel' | 'modal';
  autoFocus?: boolean;
}

const VideoThumbnail: React.FC<{
  src?: string;
  alt: string;
  duration?: string;
  isPlaying?: boolean;
  className?: string;
}> = ({ src, alt, duration, isPlaying, className = '' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div
      className={`relative overflow-hidden bg-surface-elevated flex items-center justify-center ${className}`}
    >
      {!src || failed ? (
        <div
          className="absolute inset-0 flex items-center justify-center text-coral"
          style={{ background: 'var(--palette-artwork-fallback)' }}
        >
          <Tv className="w-6 h-6 opacity-80" />
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover select-none"
        />
      )}

      {duration && !isPlaying && (
        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md bg-black/80 text-white text-[10px] font-mono tabular-nums font-semibold leading-none">
          {duration}
        </span>
      )}

      {isPlaying && (
        <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-coral text-white text-[10px] font-bold">
            <Check className="w-3 h-3" />
            Playing
          </span>
        </div>
      )}
    </div>
  );
};

export const YouTubeSearchLibrary: React.FC<YouTubeSearchLibraryProps> = ({
  isHost,
  currentVideoId,
  onSelectVideo,
  variant = 'panel',
  autoFocus = false,
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Trending');
  const [results, setResults] = useState<YouTubeSearchItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingVideoId, setLoadingVideoId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const runSearch = useCallback(async (q: string, category: string) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (category) params.set('category', category);

      const res = await fetch(`/api/youtube-search?${params.toString()}`, {
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error('Could not reach YouTube search');
      }
      const data = await res.json();
      setResults(Array.isArray(data.results) ? data.results : []);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setError('Unable to load YouTube search results right now.');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  // Load initial category feed and update on category switch
  useEffect(() => {
    runSearch(query, selectedCategory);
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [selectedCategory, runSearch]);

  useEffect(() => {
    if (autoFocus) {
      const t = setTimeout(() => searchInputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [autoFocus]);

  const handleQueryChange = (value: string) => {
    setQuery(value);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      runSearch(value, selectedCategory);
    }, 360);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

    const trimmed = query.trim();
    // If host pasted a direct YouTube URL/ID and pressed Enter, play immediately
    const directId = extractYouTubeId(trimmed);
    if (directId && isHost) {
      setLoadingVideoId(directId);
      try {
        const res = await fetch(`/api/youtube-meta?id=${encodeURIComponent(directId)}`);
        const data = await res.json();
        onSelectVideo(directId, data.title || `YouTube Video (${directId})`, data.author || 'YouTube');
      } catch {
        onSelectVideo(directId, `YouTube Video (${directId})`, 'YouTube');
      } finally {
        setLoadingVideoId(null);
      }
      return;
    }

    runSearch(trimmed, selectedCategory);
  };

  const handlePlayItem = (item: YouTubeSearchItem) => {
    if (!isHost) return;
    setLoadingVideoId(item.id);
    onSelectVideo(item.id, item.title, item.channel);
    setTimeout(() => setLoadingVideoId(null), 400);
  };

  const isModal = variant === 'modal';

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-canvas">
      {/* Sticky Search + Categories Header */}
      <div
        className={`${
          isModal ? 'pb-3' : 'px-3 pt-2.5 pb-2.5 bg-surface/95 backdrop-blur-md'
        } border-b border-border space-y-2.5 shrink-0`}
      >
        {!isHost && (
          <div className="px-3 py-2 rounded-xl bg-surface-elevated border border-border text-ink flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-ink-muted shrink-0" />
            <p className="text-[11px] leading-snug text-ink-muted">
              Only room admins can load a new video. You can still browse live YouTube titles here.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="relative flex items-center">
          {isLoading ? (
            <Loader2 className="w-4 h-4 text-coral animate-spin absolute left-3.5 pointer-events-none" />
          ) : (
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 pointer-events-none" />
          )}

          <input
            ref={searchInputRef}
            id={isModal ? 'youtube-url-modal-search' : 'youtube-live-search-input'}
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="Search YouTube or paste a video link..."
            className="w-full h-11 pl-10 pr-24 rounded-xl bg-surface-elevated border border-border focus:border-ink/40 text-xs sm:text-sm text-ink placeholder:text-ink-subtle focus:outline-none transition-colors"
          />

          <div className="absolute right-1.5 flex items-center gap-1">
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  runSearch('', selectedCategory);
                  searchInputRef.current?.focus();
                }}
                className="w-8 h-8 rounded-lg text-ink-muted hover:text-ink hover:bg-muted-surface flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              className="h-8 px-3 rounded-lg bg-coral hover:bg-coral-hover active:scale-95 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Search
            </button>
          </div>
        </form>

        {/* Interactive Category Filters */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {VIDEO_CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  active
                    ? 'bg-ink text-canvas border-ink'
                    : 'bg-surface-elevated border-border text-ink-muted hover:text-ink'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Results Feed */}
      <div
        className={`flex-1 overflow-y-auto ${
          isModal ? 'pt-3 pr-1 max-h-[54vh]' : 'p-3 pb-6'
        }`}
      >
        <div className="flex items-center justify-between text-[11px] text-ink-muted mb-2.5 px-0.5">
          <span className="flex items-center gap-1.5 font-semibold text-ink truncate">
            <Film className="w-3.5 h-3.5 text-coral shrink-0" />
            <span className="truncate">
              {query.trim() ? `Results for "${query.trim()}"` : `${selectedCategory} on YouTube`}
            </span>
          </span>
          <span className="font-mono tabular-nums shrink-0 ml-2">
            {isLoading ? 'Searching...' : `${results.length} videos`}
          </span>
        </div>

        {isLoading ? (
          <div className={isModal ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : 'space-y-2.5'}>
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className={`flex ${
                  isModal ? 'flex-col' : 'items-center'
                } gap-2.5 p-2 rounded-xl bg-surface border border-border animate-pulse`}
              >
                <div
                  className={
                    isModal
                      ? 'w-full aspect-video rounded-lg bg-surface-elevated'
                      : 'w-28 aspect-video rounded-lg bg-surface-elevated shrink-0'
                  }
                />
                <div className="flex-1 space-y-2 w-full">
                  <div className="h-3.5 w-4/5 rounded bg-surface-elevated" />
                  <div className="h-2.5 w-1/2 rounded bg-surface-elevated" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl bg-coral/10 border border-coral/35 flex items-start gap-3">
            <AlertCircle className="w-4 h-4 text-coral shrink-0 mt-0.5" />
            <div className="flex-1 space-y-2">
              <p className="text-xs text-ink">{error}</p>
              <button
                type="button"
                onClick={() => runSearch(query, selectedCategory)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-coral hover:bg-coral-hover text-white text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Try Again</span>
              </button>
            </div>
          </div>
        ) : results.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Search className="w-8 h-8 text-ink-subtle mx-auto" />
            <p className="text-sm font-semibold text-ink">No YouTube videos found</p>
            <p className="text-xs text-ink-muted">
              Try a different keyword or paste any YouTube video URL.
            </p>
          </div>
        ) : (
          <div className={isModal ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : 'space-y-2'}>
            {results.map((video) => {
              const isCurrent = video.id === currentVideoId;
              const isBusy = loadingVideoId === video.id;

              return (
                <button
                  key={video.id}
                  type="button"
                  disabled={!isHost}
                  onClick={() => handlePlayItem(video)}
                  className={`w-full text-left flex ${
                    isModal ? 'flex-col' : 'items-center'
                  } gap-2.5 p-2 rounded-xl border transition-colors duration-150 group ${
                    isCurrent
                      ? 'bg-coral/10 border-coral/50'
                      : isHost
                      ? 'bg-surface hover:bg-surface-elevated border-border active:scale-[0.99] cursor-pointer'
                      : 'bg-surface/80 border-border cursor-default'
                  }`}
                >
                  <VideoThumbnail
                    src={video.thumbnail}
                    alt={video.title}
                    duration={video.duration}
                    isPlaying={isCurrent}
                    className={
                      isModal
                        ? 'w-full aspect-video rounded-lg'
                        : 'w-28 sm:w-32 aspect-video rounded-lg shrink-0'
                    }
                  />

                  <div className="min-w-0 flex-1 space-y-1 px-0.5">
                    <h4
                      className={`text-xs font-semibold leading-snug line-clamp-2 ${
                        isCurrent ? 'text-coral' : 'text-ink group-hover:text-coral transition-colors'
                      }`}
                    >
                      {video.title}
                    </h4>

                    <div className="flex items-center gap-1 text-[11px] text-ink-muted truncate">
                      <span className="truncate font-medium">{video.channel}</span>
                      {video.views && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0 tabular-nums">{video.views}</span>
                        </>
                      )}
                      {video.published && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0">{video.published}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {!isModal && isHost && (
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        isCurrent
                          ? 'bg-coral/15 text-coral'
                          : 'bg-surface-elevated text-ink group-hover:bg-coral group-hover:text-white'
                      }`}
                    >
                      {isBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isCurrent ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
