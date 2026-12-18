import React, { useState, useEffect, useRef } from 'react';
import {
  Globe,
  RotateCw,
  ExternalLink,
  Lock,
  ShieldCheck,
  Bookmark,
  Star,
  ArrowRight,
  Maximize2,
  Minimize2,
  AlertCircle,
  X,
  Plus,
  Check,
  Volume2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  WebBrowseState,
  WebBookmark,
  WebInteractionAction,
  WebInteractionPacket,
} from '../types';
import { BOOKMARK_ICON_OPTIONS, BookmarkIcon } from '../utils/icons';

interface WebCoBrowseViewProps {
  webBrowseState: WebBrowseState;
  isHost: boolean;
  hostName: string;
  currentUserId?: string;
  latestInteraction?: WebInteractionPacket | null;
  isMobileLandscape?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: (val: boolean) => void;
  onNavigate: (url: string, title?: string, useProxy?: boolean, action?: 'navigate' | 'reload') => void;
  onInteraction?: (action: WebInteractionAction) => void;
  onAddBookmark: (name: string, url: string, icon?: string) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
}

export const WebCoBrowseView: React.FC<WebCoBrowseViewProps> = ({
  webBrowseState,
  isHost,
  hostName,
  currentUserId,
  latestInteraction,
  isFullscreen = false,
  onToggleFullscreen,
  onNavigate,
  onInteraction,
  onAddBookmark,
  onDeleteBookmark,
}) => {
  const [inputUrl, setInputUrl] = useState(
    webBrowseState.url || 'https://www.bing.com/?setlang=en'
  );
  const [isLoading, setIsLoading] = useState(false);
  const [showBookmarksBar, setShowBookmarksBar] = useState(false);
  const [showAddBookmarkModal, setShowAddBookmarkModal] = useState(false);
  const [bookmarkName, setBookmarkName] = useState('');
  const [selectedIcon, setSelectedIcon] = useState<string>('⭐');
  const [hasIframeError, setHasIframeError] = useState(false);
  const [justSavedToast, setJustSavedToast] = useState<string | null>(null);
  const [needsGuestUnmute, setNeedsGuestUnmute] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const bookmarksScrollRef = useRef<HTMLDivElement>(null);
  const lastProxyNavUrlRef = useRef<string | null>(null);
  const lastAppliedSrcRef = useRef<string>('');
  const lastReloadCounterRef = useRef<number>(webBrowseState.reloadCounter);
  const lastAppliedInteractionIdRef = useRef<string | null>(null);

  const roomBookmarks = webBrowseState.bookmarks || [];

  const normalizeUrl = (u: string) => u.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
  const existingBookmark = roomBookmarks.find(
    (b) => normalizeUrl(b.url) === normalizeUrl(webBrowseState.url)
  );
  const isCurrentBookmarked = !!existingBookmark;

  const effectiveIframeSrc = React.useMemo(() => {
    if (!webBrowseState.url) return 'about:blank';
    if (webBrowseState.useProxy) {
      return `/api/web-proxy?url=${encodeURIComponent(webBrowseState.url)}`;
    }
    return webBrowseState.url;
  }, [webBrowseState.url, webBrowseState.useProxy]);

  useEffect(() => {
    if (webBrowseState.url) {
      setInputUrl(webBrowseState.url);
      setHasIframeError(false);
      setNeedsGuestUnmute(false);

      try {
        const parsed = new URL(webBrowseState.url);
        const host = parsed.hostname.replace('www.', '');
        const path = parsed.pathname.length > 1 ? parsed.pathname.split('/').filter(Boolean).pop() : '';
        const defaultName = path ? `${host} - ${decodeURIComponent(path).substring(0, 20)}` : host;
        setBookmarkName(webBrowseState.title || defaultName);
      } catch {
        setBookmarkName(webBrowseState.title || 'Saved Site');
      }
    }
  }, [webBrowseState.url, webBrowseState.lastUpdated, webBrowseState.reloadCounter]);

  useEffect(() => {
    const el = iframeRef.current;
    if (!el) return;

    const reloadRequested = webBrowseState.reloadCounter !== lastReloadCounterRef.current;
    lastReloadCounterRef.current = webBrowseState.reloadCounter;

    // Avoid canceling an in-flight navigation when the iframe itself initiated this proxy URL
    if (!reloadRequested && lastProxyNavUrlRef.current === webBrowseState.url && webBrowseState.useProxy) {
      lastProxyNavUrlRef.current = null;
      lastAppliedSrcRef.current = effectiveIframeSrc;
      return;
    }

    if (reloadRequested || lastAppliedSrcRef.current !== effectiveIframeSrc) {
      lastAppliedSrcRef.current = effectiveIframeSrc;
      setIsLoading(true);
      el.src = effectiveIframeSrc;
    }
  }, [effectiveIframeSrc, webBrowseState.url, webBrowseState.useProxy, webBrowseState.reloadCounter]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'kivo_proxy_navigate' && typeof data.url === 'string' && data.url.startsWith('http')) {
        setInputUrl(data.url);
        if (!data.spaOnly) {
          setIsLoading(true);
          setNeedsGuestUnmute(false);
        }
        lastProxyNavUrlRef.current = data.url;
        if (isHost) {
          let title = data.url;
          try {
            title = new URL(data.url).hostname.replace('www.', '');
          } catch {}
          onNavigate(data.url, title, true, 'navigate');
        }
        return;
      }

      if (data.type === 'kivo_proxy_action' && data.action && typeof data.action === 'object') {
        if (isHost && webBrowseState.useProxy) {
          onInteraction?.(data.action as WebInteractionAction);
        }
        return;
      }

      if (data.type === 'kivo_media_autoplay_muted') {
        if (!isHost) {
          setNeedsGuestUnmute(true);
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isHost, webBrowseState.useProxy, onNavigate, onInteraction]);

  useEffect(() => {
    if (!latestInteraction || !webBrowseState.useProxy) return;
    if (currentUserId && latestInteraction.fromUserId === currentUserId) return;
    if (lastAppliedInteractionIdRef.current === latestInteraction.id) return;
    lastAppliedInteractionIdRef.current = latestInteraction.id;

    const targetWin = iframeRef.current?.contentWindow;
    if (!targetWin) return;
    targetWin.postMessage(
      { type: 'kivo_apply_action', action: latestInteraction.action },
      window.location.origin
    );
  }, [latestInteraction, currentUserId, webBrowseState.useProxy]);

  const handleUnmuteSyncedMedia = () => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'kivo_unmute_media' },
      window.location.origin
    );
    setNeedsGuestUnmute(false);
  };

  const handleSubmitUrl = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!isHost) return;

    const raw = inputUrl.trim();
    if (!raw) return;

    let target = raw;
    const looksLikeSearch =
      !/^https?:\/\//i.test(raw) &&
      (/\s/.test(raw) || (!raw.includes('.') && !raw.startsWith('localhost')));

    if (looksLikeSearch) {
      target = `https://www.bing.com/search?q=${encodeURIComponent(raw)}`;
    } else if (!target.startsWith('http://') && !target.startsWith('https://')) {
      target = `https://${target}`;
    }

    let title = target;
    try {
      title = new URL(target).hostname.replace('www.', '');
    } catch {}

    lastProxyNavUrlRef.current = null;
    onNavigate(target, title, webBrowseState.useProxy, 'navigate');
  };

  const handleReload = () => {
    if (!isHost) {
      if (iframeRef.current) {
        setIsLoading(true);
        iframeRef.current.src = effectiveIframeSrc;
      }
      return;
    }
    lastProxyNavUrlRef.current = null;
    onNavigate(webBrowseState.url, webBrowseState.title, webBrowseState.useProxy, 'reload');
  };

  const handleToggleProxy = () => {
    if (!isHost) return;
    const nextProxy = !webBrowseState.useProxy;
    lastProxyNavUrlRef.current = null;
    onNavigate(webBrowseState.url, webBrowseState.title, nextProxy, 'navigate');
  };

  const handleSelectBookmark = (bm: WebBookmark) => {
    if (!isHost) return;
    setInputUrl(bm.url);
    lastProxyNavUrlRef.current = null;
    onNavigate(bm.url, bm.name, webBrowseState.useProxy, 'navigate');
  };

  const handleOpenSaveModal = () => {
    if (!isHost) return;
    try {
      const parsed = new URL(webBrowseState.url);
      const host = parsed.hostname.replace('www.', '');
      setBookmarkName(webBrowseState.title || host);
    } catch {
      setBookmarkName('Saved Site');
    }
    setShowAddBookmarkModal(true);
  };

  const handleConfirmSaveBookmark = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!isHost) return;
    const name = bookmarkName.trim() || 'Saved Site';
    onAddBookmark(name, webBrowseState.url, selectedIcon);
    setShowAddBookmarkModal(false);
    setJustSavedToast(`Saved "${name}" to room bookmarks`);
    setTimeout(() => setJustSavedToast(null), 3000);
  };

  const handleDeleteBookmarkClick = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!isHost) return;
    onDeleteBookmark(id);
  };

  return (
    <div className="flex-1 w-full h-full flex flex-col bg-canvas overflow-hidden relative select-none">
      {/* Top Browser Command Bar */}
      <div className="bg-surface/95 backdrop-blur-md border-b border-border px-2 sm:px-3 py-2 flex items-center justify-between gap-1.5 sm:gap-2 z-20">
        {/* Navigation & Bookmarks Toggle */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={handleReload}
            className={`p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer ${
              isLoading ? 'animate-spin text-coral' : ''
            }`}
            title="Reload website"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          <button
            onClick={() => setShowBookmarksBar(!showBookmarksBar)}
            className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-medium border ${
              showBookmarksBar
                ? 'bg-coral text-white border-coral'
                : 'border-transparent text-ink-muted hover:text-ink hover:bg-surface-elevated'
            }`}
            title="Toggle Room Bookmarks Bar"
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span className="hidden sm:inline text-[11px] tabular-nums">Saved ({roomBookmarks.length})</span>
          </button>
        </div>

        {/* URL Address Bar */}
        <div className="flex-1 max-w-2xl min-w-0">
          <form onSubmit={handleSubmitUrl} className="relative flex items-center">
            <div className="absolute left-2.5 flex items-center text-ink-subtle pointer-events-none">
              <Lock className="w-3.5 h-3.5" />
            </div>

            <input
              type="text"
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
              disabled={!isHost}
              placeholder={
                isHost ? 'Enter website URL (e.g. wikipedia.org)...' : `Synchronized with ${hostName}...`
              }
              className={`w-full py-1.5 pl-8 pr-20 sm:pr-24 rounded-lg text-xs sm:text-sm font-mono transition-colors border outline-none ${
                isHost
                  ? 'bg-surface-elevated text-ink border-border focus:border-ink/40'
                  : 'bg-surface-elevated/70 text-ink-muted border-border cursor-default'
              }`}
            />

            <div className="absolute right-1.5 flex items-center gap-1">
              {isHost ? (
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-md bg-coral hover:bg-coral-hover text-white text-[11px] font-semibold transition-all active:scale-95 cursor-pointer flex items-center gap-0.5"
                >
                  <span>Go</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              ) : (
                <span className="px-2 py-0.5 rounded bg-surface border border-border text-ink-muted text-[10px] font-mono font-medium">
                  SYNCED
                </span>
              )}
            </div>
          </form>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {onToggleFullscreen && (
            <button
              onClick={() => onToggleFullscreen(!isFullscreen)}
              className="p-2 rounded-lg bg-surface-elevated hover:border-ink/30 border border-border text-ink-muted hover:text-ink transition-colors cursor-pointer"
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Room Bookmarks Strip */}
      {showBookmarksBar && (
        <div className="bg-surface/95 border-b border-border px-3 py-1.5 flex items-center justify-between gap-2 z-20">
          <div ref={bookmarksScrollRef} className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {roomBookmarks.map((bm) => {
              const isActive = normalizeUrl(bm.url) === normalizeUrl(webBrowseState.url);
              return (
                <div
                  key={bm.id}
                  onClick={() => handleSelectBookmark(bm)}
                  className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 border transition-colors ${
                    isHost ? 'cursor-pointer' : 'cursor-default opacity-80'
                  } ${
                    isActive
                      ? 'bg-coral/12 border-coral/40 text-ink'
                      : 'bg-surface-elevated hover:border-ink/25 border-border text-ink-muted hover:text-ink'
                  }`}
                >
                  <BookmarkIcon name={bm.icon || '⭐'} className="text-xs" />
                  <span className="max-w-[120px] truncate">{bm.name}</span>
                  {isHost && roomBookmarks.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => handleDeleteBookmarkClick(e, bm.id)}
                      className="opacity-60 hover:opacity-100 hover:text-coral transition-opacity cursor-pointer"
                      aria-label={`Remove ${bm.name}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {isHost && (
            <button
              type="button"
              onClick={handleOpenSaveModal}
              disabled={isCurrentBookmarked}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 flex items-center gap-1 border transition-colors ${
                isCurrentBookmarked
                  ? 'bg-surface-elevated border-border text-ink-muted cursor-default'
                  : 'bg-coral/12 hover:bg-coral/20 border-coral/35 text-ink cursor-pointer'
              }`}
            >
              {isCurrentBookmarked ? <Check className="w-3 h-3 text-coral" /> : <Plus className="w-3 h-3 text-coral" />}
              <span>{isCurrentBookmarked ? 'Saved' : 'Save Page'}</span>
            </button>
          )}
        </div>
      )}

      {/* Loading Progress Bar */}
      {isLoading && (
        <div className="w-full h-0.5 bg-surface-elevated overflow-hidden absolute top-[45px] left-0 right-0 z-30">
          <div className="h-full bg-coral w-full opacity-90" />
        </div>
      )}

      {/* Main Co-Browsing Viewport */}
      <div className="flex-1 w-full h-full relative bg-canvas">
        <iframe
          ref={iframeRef}
          title="Co-Browsing View"
          className="w-full h-full border-0 bg-white"
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media; accelerometer; gyroscope; clipboard-write"
          allowFullScreen
          referrerPolicy="no-referrer-when-downgrade"
          onLoad={() => setIsLoading(false)}
          onError={() => {
            setIsLoading(false);
            setHasIframeError(true);
          }}
        />

        {hasIframeError && (
          <div className="studio-card absolute inset-x-4 top-4 p-4 rounded-xl shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-3 z-30 animate-toast-in">
            <div className="flex items-center gap-2.5 text-left">
              <AlertCircle className="w-5 h-5 text-coral shrink-0" />
              <div>
                <p className="text-xs font-semibold text-ink">
                  Website preview blocked by site security policy
                </p>
                <p className="text-[11px] text-ink-muted">
                  Switch to Proxy Mode or open in a new tab together.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isHost && !webBrowseState.useProxy && (
                <button
                  onClick={handleToggleProxy}
                  className="px-3 py-1.5 rounded-lg bg-coral hover:bg-coral-hover text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  Enable Proxy Mode
                </button>
              )}
              <a
                href={webBrowseState.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-surface-elevated hover:border-ink/30 border border-border text-ink text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <span>Open in Tab</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}

        <AnimatePresence>
          {needsGuestUnmute && !isHost && (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.94 }}
              onClick={handleUnmuteSyncedMedia}
              className="absolute bottom-4 left-4 z-30 px-3.5 py-2 rounded-lg bg-coral hover:bg-coral-hover text-white text-xs font-semibold shadow-xl flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>Tap to Unmute Synced Video</span>
            </motion.button>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {justSavedToast && (
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className="studio-card absolute bottom-4 right-4 z-30 px-3.5 py-2 rounded-lg text-ink text-xs font-semibold shadow-xl flex items-center gap-2"
            >
              <Check className="w-4 h-4 text-emerald shrink-0" />
              <span>{justSavedToast}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Save Bookmark Modal (Real Native Emoji Picker) */}
      <AnimatePresence>
        {showAddBookmarkModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 backdrop-blur-sm bg-black/75 flex items-center justify-center p-4"
            onClick={() => setShowAddBookmarkModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="studio-card w-full max-w-sm rounded-2xl shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-surface-elevated border border-border flex items-center justify-center">
                    <BookmarkIcon name={selectedIcon} className="text-lg" />
                  </div>
                  <h3 className="text-sm font-display font-bold text-ink">Save Room Bookmark</h3>
                </div>
                <button
                  onClick={() => setShowAddBookmarkModal(false)}
                  className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmSaveBookmark} className="space-y-3.5">
                <div>
                  <label className="text-[11px] font-semibold text-ink-muted block mb-1.5">
                    Bookmark Title
                  </label>
                  <input
                    type="text"
                    value={bookmarkName}
                    onChange={(e) => setBookmarkName(e.target.value)}
                    placeholder="e.g. Wikipedia Random"
                    className="w-full px-3 py-2 rounded-lg bg-canvas border border-border text-ink text-xs focus:border-coral focus:outline-none transition-colors"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-ink-muted block mb-1.5">
                    Choose Emoji
                  </label>
                  <div className="grid grid-cols-6 gap-1.5">
                    {BOOKMARK_ICON_OPTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => setSelectedIcon(emoji)}
                        className={`h-9 rounded-lg flex items-center justify-center transition-all cursor-pointer border active:scale-95 ${
                          selectedIcon === emoji
                            ? 'bg-coral/15 border-coral'
                            : 'bg-surface-elevated border-border hover:border-ink/25'
                        }`}
                      >
                        <BookmarkIcon name={emoji} className="text-lg" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="text-[11px] text-ink-muted font-mono truncate bg-surface-elevated p-2.5 rounded-lg border border-border">
                  {webBrowseState.url}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAddBookmarkModal(false)}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-coral hover:bg-coral-hover text-white text-xs font-semibold transition-all active:scale-95 cursor-pointer"
                  >
                    Save Bookmark
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Status Bar */}
      <div className="bg-surface border-t border-border px-3 py-1.5 flex items-center justify-between text-[11px] text-ink-muted z-10">
        <div className="flex items-center gap-2 truncate">
          <Globe className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
          <span className="truncate">
            Co-Browsing:{' '}
            <strong className="text-ink font-semibold">{webBrowseState.title || webBrowseState.url}</strong>
          </span>
          {webBrowseState.useProxy ? (
            <span className="px-1.5 py-0.5 rounded bg-emerald/10 text-emerald font-mono text-[9px] font-semibold border border-emerald/25 shrink-0">
              PROXY • ACTION SYNC
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded bg-surface-elevated text-ink-muted font-mono text-[9px] border border-border shrink-0">
              DIRECT (URL ONLY)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span>{isHost ? 'Host control active' : `Guided by ${hostName}`}</span>
        </div>
      </div>
    </div>
  );
};
