import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { KivoMonogram } from './KivoMonogram';
import {
  Tv,
  Globe,
  Headphones,
  Copy,
  Check,
  Users,
  MessageSquare,
  ChevronDown,
  Activity,
  AlertTriangle,
  UserCheck,
  UserX,
  LogOut,
  RefreshCw,
  DoorOpen,
  Radio,
  Crown,
  ShieldCheck,
  ShieldPlus,
  ShieldOff,
  Lock,
  Sun,
  Moon,
  LayoutGrid,
  X,
  Vibrate,
} from 'lucide-react';
import type { RoomMode, RoomPurpose, Participant, ConnectionStatus, JoinRequest } from '../types';
import type { ThemeMode } from '../hooks/useTheme';
import { AvatarIcon } from '../utils/icons';

interface HeaderProps {
  roomId: string;
  mode: RoomMode;
  purpose?: RoomPurpose;
  onModeChange: (newMode: RoomMode) => void;
  participants: Participant[];
  currentUser: Participant | null;
  latencyMs: number;
  isChatOpen: boolean;
  onToggleChat: () => void;
  unreadCount: number;
  onOpenHealthMonitor?: () => void;
  congestedCount?: number;
  onKickParticipant?: (userId: string, userName: string, reason: string) => void;
  onSetAdminAccess?: (targetUserId: string, isAdmin: boolean) => void;
  onBuzzUser?: (targetUserId: string) => void;
  onSetAllowBuzz?: (allowBuzz: boolean) => void;
  connectionStatus?: ConnectionStatus;
  onLeaveRoom?: () => void;
  pendingRequests?: JoinRequest[];
  onRespondJoinRequest?: (requestId: string, approved: boolean) => void;
  resyncNotice?: string | null;
  webBrowseState?: { useProxy: boolean };
  onToggleProxy?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

interface MobileBubbleItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  accent?: 'coral' | 'amber' | 'default';
  onClick: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  roomId,
  mode,
  purpose,
  onModeChange,
  participants,
  currentUser,
  latencyMs,
  isChatOpen,
  onToggleChat,
  unreadCount,
  onOpenHealthMonitor,
  congestedCount = 0,
  onKickParticipant,
  onSetAdminAccess,
  onBuzzUser,
  onSetAllowBuzz,
  connectionStatus = 'connected',
  onLeaveRoom,
  pendingRequests = [],
  onRespondJoinRequest,
  resyncNotice = null,
  webBrowseState,
  onToggleProxy,
  theme = 'dark',
  onToggleTheme,
}) => {
  const [copied, setCopied] = useState(false);
  const [showUsersDropdown, setShowUsersDropdown] = useState(false);
  const [showMobileBubbleMenu, setShowMobileBubbleMenu] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [buzzedUserIds, setBuzzedUserIds] = useState<Record<string, boolean>>({});
  const mobileMenuBtnRef = useRef<HTMLButtonElement>(null);
  const [menuAnchor, setMenuAnchor] = useState<{ top: number; right: number }>({ top: 6, right: 12 });

  // Measure trigger button position whenever mobile menu opens so the portaled close bubble aligns pixel-perfectly
  useEffect(() => {
    if (!showMobileBubbleMenu) return;
    const updateAnchor = () => {
      const rect = mobileMenuBtnRef.current?.getBoundingClientRect();
      if (rect) {
        setMenuAnchor({
          top: rect.top,
          right: Math.max(8, window.innerWidth - rect.right),
        });
      }
    };
    updateAnchor();
    window.addEventListener('resize', updateAnchor);
    return () => window.removeEventListener('resize', updateAnchor);
  }, [showMobileBubbleMenu]);

  const handleCopyLink = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    navigator.clipboard.writeText(url.toString());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isCurrentUserAdmin = Boolean(currentUser?.isAdmin || currentUser?.isHost);
  const activePendingCount = isCurrentUserAdmin ? pendingRequests.length : 0;

  // Mobile vertical bubble menu items (Invite Link, Mode Switch, Leave Room — Lobby lives beside Chat)
  const mobileBubbleItems: MobileBubbleItem[] = [
    {
      id: 'mobile-bubble-copy',
      label: copied ? 'Invite Copied' : 'Copy Invite Link',
      icon: copied ? <Check className="w-4 h-4 text-coral" /> : <Copy className="w-4 h-4" />,
      active: copied,
      onClick: () => {
        handleCopyLink();
      },
    },
    ...(purpose !== 'music'
      ? [
          {
            id: 'mobile-bubble-watch',
            label: 'Watch Party',
            icon: <Tv className="w-4 h-4" />,
            active: mode === 'youtube',
            accent: mode === 'youtube' ? ('coral' as const) : ('default' as const),
            onClick: () => {
              onModeChange('youtube');
              setShowMobileBubbleMenu(false);
            },
          },
          {
            id: 'mobile-bubble-web',
            label: 'Web Browser',
            icon: <Globe className="w-4 h-4" />,
            active: mode === 'web',
            accent: mode === 'web' ? ('coral' as const) : ('default' as const),
            onClick: () => {
              onModeChange('web');
              setShowMobileBubbleMenu(false);
            },
          },
        ]
      : []),
    ...(mode === 'web' && onToggleProxy
      ? [
          {
            id: 'mobile-bubble-proxy',
            label: webBrowseState?.useProxy ? 'Proxy Mode: ON' : 'Proxy Mode: OFF',
            icon: <ShieldCheck className={`w-4 h-4 ${webBrowseState?.useProxy ? 'text-coral' : ''}`} />,
            active: webBrowseState?.useProxy,
            accent: webBrowseState?.useProxy ? ('coral' as const) : ('default' as const),
            onClick: () => {
              onToggleProxy();
            },
          },
        ]
      : []),
    ...(onLeaveRoom
      ? [
          {
            id: 'mobile-bubble-leave',
            label: 'Leave Room',
            icon: <LogOut className="w-4 h-4 text-coral" />,
            onClick: () => {
              setShowMobileBubbleMenu(false);
              setShowLeaveConfirm(true);
            },
          },
        ]
      : []),
  ];

  return (
    <>
      <header className="h-14 border-b border-border bg-surface/92 backdrop-blur-xl px-3 sm:px-4 flex items-center justify-between z-40 flex-shrink-0 select-none transition-colors duration-200 relative">
        {/* Left: Brand Monogram & Room Code (+ Desktop Invite Link) */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border flex items-center justify-center text-ink shrink-0">
            <KivoMonogram className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <span className="font-display text-xs sm:text-sm font-bold tracking-tight text-ink truncate block leading-tight">
              Kivo Sync
            </span>
            <p className="text-[10px] sm:text-[11px] text-ink-muted font-mono tabular-nums truncate">
              Room #{roomId}
            </p>
          </div>

          {/* Desktop Share Button */}
          <button
            id="copy-room-link-btn"
            onClick={handleCopyLink}
            className="hidden md:flex ml-1.5 px-2.5 py-1.5 rounded-lg bg-surface-elevated hover:bg-muted-surface text-ink border border-border transition-colors active:scale-95 cursor-pointer items-center gap-1.5 text-xs whitespace-nowrap shrink-0"
            title="Copy invite link"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-coral" />
                <span className="text-ink font-semibold text-[11px]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-ink-muted" />
                <span className="text-[11px] font-medium">Invite Link</span>
              </>
            )}
          </button>
        </div>

        {/* Mobile Center Slot: Silent Resync Notice */}
        <div className="flex md:hidden flex-1 items-center justify-center px-2 min-w-0">
          <AnimatePresence>
            {resyncNotice && (
              <motion.div
                key="mobile-header-resync-notice"
                initial={{ opacity: 0, y: -6, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.94 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="max-w-full px-2.5 py-1 rounded-md bg-surface-elevated border border-coral/40 text-ink text-[11px] font-mono tabular-nums font-medium flex items-center gap-1.5"
                role="status"
                aria-live="polite"
              >
                <RefreshCw className="w-3 h-3 text-coral shrink-0" />
                <span className="truncate">{resyncNotice}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Middle: Mode Switcher + Desktop Silent Resync Notice */}
        <div className="hidden md:flex items-center gap-2">
          {purpose === 'music' ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-elevated border border-border text-ink">
              <Headphones className="w-3.5 h-3.5 text-coral" />
              <span className="text-xs font-semibold tracking-tight whitespace-nowrap">Music Lounge</span>
            </div>
          ) : (
            <div className="flex items-center bg-canvas p-0.5 rounded-lg border border-border">
              <button
                id="mode-switch-youtube"
                onClick={() => onModeChange('youtube')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                  mode === 'youtube'
                    ? 'bg-surface-elevated text-ink border border-border shadow-xs'
                    : 'text-ink-muted hover:text-ink border border-transparent'
                }`}
              >
                <Tv className={`w-3.5 h-3.5 ${mode === 'youtube' ? 'text-coral' : ''}`} />
                <span className="text-xs">Watch Party</span>
              </button>

              <button
                id="mode-switch-web"
                onClick={() => onModeChange('web')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                  mode === 'web'
                    ? 'bg-surface-elevated text-ink border border-border shadow-xs'
                    : 'text-ink-muted hover:text-ink border border-transparent'
                }`}
                title="Co-Browsing Web Viewer"
              >
                <Globe className={`w-3.5 h-3.5 ${mode === 'web' ? 'text-coral' : ''}`} />
                <span className="text-xs">Web Browser</span>
              </button>
            </div>
          )}

          <AnimatePresence>
            {resyncNotice && (
              <motion.div
                key="desktop-header-resync-notice"
                initial={{ opacity: 0, x: -6, scale: 0.94 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -6, scale: 0.94 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="px-2.5 py-1 rounded-md bg-surface-elevated border border-coral/40 text-ink text-[11px] font-mono tabular-nums font-medium flex items-center gap-1.5 whitespace-nowrap"
                role="status"
                aria-live="polite"
              >
                <RefreshCw className="w-3 h-3 text-coral shrink-0" />
                <span>{resyncNotice}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right: Mobile Vertical Bubble Dropdown (< md) + Desktop Controls (md+) */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {mode === 'web' && onToggleProxy && (
            <button
              id="desktop-header-proxy-toggle"
              type="button"
              onClick={onToggleProxy}
              className={`hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer active:scale-95 shrink-0 ${
                webBrowseState?.useProxy
                  ? 'bg-coral border-coral text-white'
                  : 'bg-surface-elevated hover:bg-muted-surface border-border text-ink-muted hover:text-ink'
              }`}
              title="Proxy Mode strips framing headers to allow embedding protected websites"
            >
              <ShieldCheck className={`w-3.5 h-3.5 ${webBrowseState?.useProxy ? 'text-white' : 'text-ink-muted'}`} />
              <span>{webBrowseState?.useProxy ? 'Proxy: ON' : 'Proxy: OFF'}</span>
            </button>
          )}

          {/* Mobile Vertical Bubble Trigger (< 768px) */}
          <div className="relative md:hidden">
            <motion.button
              ref={mobileMenuBtnRef}
              id="mobile-bubble-menu-btn"
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => {
                setShowUsersDropdown(false);
                setShowMobileBubbleMenu((prev) => !prev);
              }}
              aria-label={showMobileBubbleMenu ? 'Close room options' : 'Open room options'}
              aria-expanded={showMobileBubbleMenu}
              className={`relative w-9 h-9 rounded-full flex items-center justify-center border transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral ${
                showMobileBubbleMenu
                  ? 'opacity-0 pointer-events-none'
                  : 'bg-surface-elevated border-border text-ink hover:bg-muted-surface'
              }`}
            >
              <LayoutGrid className="w-4 h-4 text-coral" />
            </motion.button>
          </div>

          {/* Health Monitor trigger (Desktop) */}
          <button
            id="header-health-monitor-btn"
            onClick={onOpenHealthMonitor}
            className={`hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors active:scale-95 ${
              connectionStatus === 'reconnecting' || connectionStatus === 'disconnected' || congestedCount > 0
                ? 'bg-coral/12 border-coral/45 text-coral'
                : 'bg-surface-elevated hover:bg-muted-surface border-border text-ink-muted hover:text-ink'
            }`}
            title="Open Room Health & Latency Monitor"
          >
            {connectionStatus === 'reconnecting' ? (
              <>
                <RefreshCw className="w-3 h-3 text-coral animate-spin" />
                <span className="font-mono text-[11px] font-medium">Syncing</span>
              </>
            ) : connectionStatus === 'disconnected' ? (
              <>
                <AlertTriangle className="w-3 h-3 text-coral" />
                <span className="font-mono text-[11px] font-medium">Offline</span>
              </>
            ) : congestedCount > 0 ? (
              <>
                <AlertTriangle className="w-3 h-3 text-coral" />
                <span className="font-mono text-[11px] font-semibold tabular-nums">
                  {latencyMs > 0 ? `${latencyMs}ms` : 'Alert'}
                </span>
              </>
            ) : (
              <>
                <Activity className="w-3 h-3 text-emerald" />
                <span className="font-mono text-[11px] font-medium text-ink tabular-nums">
                  {latencyMs > 0 ? `${latencyMs}ms` : 'Live'}
                </span>
              </>
            )}
          </button>

          {/* Room Lobby / Participants dropdown (Desktop trigger) */}
          <div className="relative">
            <button
              id="participants-toggle-btn"
              onClick={() => setShowUsersDropdown(!showUsersDropdown)}
              className={`hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors active:scale-95 relative ${
                activePendingCount > 0
                  ? 'bg-coral/12 border-coral text-ink animate-lobby-glow'
                  : 'bg-surface-elevated hover:bg-muted-surface border-border text-ink'
              }`}
              title={
                activePendingCount > 0
                  ? `${activePendingCount} user(s) waiting to join — click to allow`
                  : 'Room Lobby & Admin Access'
              }
            >
              <Users className={`w-3.5 h-3.5 ${activePendingCount > 0 ? 'text-coral' : 'text-ink-muted'}`} />
              <span className="font-mono font-semibold text-[11px] tabular-nums">{participants.length}</span>
              {activePendingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-coral text-white text-[10px] font-bold font-mono leading-none">
                  +{activePendingCount}
                </span>
              )}
              <ChevronDown
                className={`w-3 h-3 text-ink-muted transition-transform duration-150 ${
                  showUsersDropdown ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {showUsersDropdown && (
                <>
                  <div
                    onClick={() => setShowUsersDropdown(false)}
                    className="fixed inset-0 z-40"
                    aria-hidden="true"
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="fixed md:absolute right-3 md:right-0 top-14 md:top-auto md:mt-2 w-[calc(100vw-1.5rem)] max-w-xs sm:w-80 bg-surface border border-border rounded-2xl shadow-2xl p-2.5 z-50"
                  >
                    <div className="flex items-center justify-between px-2 py-1.5 border-b border-border">
                      <span className="text-[11px] font-mono uppercase tracking-wider font-semibold text-ink-muted">
                        Lobby · {participants.length}
                      </span>
                      <div className="flex items-center gap-2">
                        {onToggleTheme && (
                          <button
                            type="button"
                            onClick={onToggleTheme}
                            className="p-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
                            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                          >
                            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                          </button>
                        )}
                        {onOpenHealthMonitor && (
                          <button
                            onClick={() => {
                              setShowUsersDropdown(false);
                              onOpenHealthMonitor();
                            }}
                            className="text-[11px] text-ink-muted hover:text-coral cursor-pointer flex items-center gap-1 font-medium transition-colors"
                          >
                            <Activity className="w-3 h-3" /> Monitor
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Pending Join Requests inside Desktop Room Lobby */}
                    {isCurrentUserAdmin && pendingRequests.length > 0 && onRespondJoinRequest && (
                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center justify-between px-1">
                          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-coral">
                            Waiting to Join ({pendingRequests.length})
                          </span>
                        </div>
                        {pendingRequests.map((req) => (
                          <div
                            key={req.id}
                            className="p-2.5 rounded-xl bg-coral/10 border border-coral/35 space-y-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-surface border border-border flex items-center justify-center shrink-0">
                                <AvatarIcon name={req.avatar} className="text-base" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-ink truncate">{req.name}</div>
                                <div className="text-[10px] text-ink-muted">Asking to join room</div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                id={`header-approve-request-${req.id}`}
                                type="button"
                                onClick={() => onRespondJoinRequest(req.id, true)}
                                className="flex-1 py-1.5 px-2.5 rounded-lg bg-coral hover:bg-coral-hover text-white text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer active:scale-95 transition-colors"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Allow</span>
                              </button>
                              <button
                                id={`header-decline-request-${req.id}`}
                                type="button"
                                onClick={() => onRespondJoinRequest(req.id, false)}
                                className="py-1.5 px-2.5 rounded-lg bg-surface hover:bg-muted-surface border border-border text-ink-muted hover:text-ink text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer active:scale-95 transition-colors"
                              >
                                <UserX className="w-3.5 h-3.5" />
                                <span>Decline</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {currentUser && onSetAllowBuzz && (
                      <div className="mt-2 px-2.5 py-2 rounded-xl bg-surface-elevated border border-border flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Vibrate className={`w-3.5 h-3.5 shrink-0 ${currentUser.allowBuzz !== false ? 'text-coral' : 'text-ink-muted'}`} />
                          <span className="text-[11px] font-medium text-ink truncate">
                            Allow Buzzes
                          </span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={currentUser.allowBuzz !== false}
                          onClick={() => onSetAllowBuzz(currentUser.allowBuzz === false)}
                          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                            currentUser.allowBuzz !== false
                              ? 'bg-coral border-coral'
                              : 'bg-surface border-border'
                          }`}
                          title={currentUser.allowBuzz !== false ? 'Disable buzzes' : 'Enable buzzes'}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                              currentUser.allowBuzz !== false ? 'translate-x-4' : 'translate-x-0.5'
                            }`}
                          />
                        </button>
                      </div>
                    )}

                    {isCurrentUserAdmin && (
                      <div className="mt-2 px-2.5 py-2 rounded-xl bg-surface-elevated border border-border text-[11px] text-ink-muted leading-snug">
                        Manage co-admins below. The creator remains locked as host.
                      </div>
                    )}

                    <div className="space-y-1.5 mt-2 max-h-64 overflow-y-auto">
                      {participants.map((p) => {
                        const isMe = p.id === currentUser?.id;
                        const isCreator = Boolean(p.isCreator);
                        const isAdmin = Boolean(p.isAdmin || p.isHost);

                        return (
                          <div
                            key={p.id}
                            className="flex items-center justify-between px-2.5 py-2 rounded-xl bg-surface-elevated text-xs gap-2 border border-border"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <div className="w-8 h-8 rounded-lg bg-surface border border-border flex items-center justify-center shrink-0">
                                <AvatarIcon name={p.avatar} className="text-base" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-ink truncate font-semibold text-xs leading-tight">
                                  {p.name} {isMe ? '(You)' : ''}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-ink-muted">
                                  {isCreator ? (
                                    <span className="inline-flex items-center gap-1 font-semibold text-coral">
                                      <Crown className="w-3 h-3" />
                                      Creator
                                    </span>
                                  ) : isAdmin ? (
                                    <span className="inline-flex items-center gap-1 font-semibold text-ink">
                                      <ShieldCheck className="w-3 h-3 text-coral" />
                                      Admin
                                    </span>
                                  ) : (
                                    <span>Member</span>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {p.latencyMs ? `${p.latencyMs}ms` : 'live'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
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
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors border ${
                                    p.allowBuzz === false
                                      ? 'bg-surface border-border text-ink-subtle opacity-55 cursor-not-allowed'
                                      : buzzedUserIds[p.id]
                                      ? 'bg-coral text-white border-coral'
                                      : 'bg-surface hover:bg-coral/12 border-border text-ink hover:text-coral active:scale-95 cursor-pointer'
                                  }`}
                                  title={p.allowBuzz === false ? `${p.name} disabled buzzes` : `Buzz ${p.name}`}
                                >
                                  <Vibrate className="w-3 h-3" />
                                  <span>{p.allowBuzz === false ? 'Off' : buzzedUserIds[p.id] ? 'Buzzed' : 'Buzz'}</span>
                                </button>
                              )}

                              {isCurrentUserAdmin && !isMe && isCreator && (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-surface border border-border text-[10px] font-medium text-ink-muted"
                                  title="Room creator cannot be unassigned from admin access"
                                >
                                  <Lock className="w-3 h-3" />
                                  Host
                                </span>
                              )}

                              {isCurrentUserAdmin && !isMe && !isCreator && onSetAdminAccess && (
                                <button
                                  id={`header-toggle-admin-${p.id}`}
                                  onClick={() => onSetAdminAccess(p.id, !isAdmin)}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors active:scale-95 cursor-pointer ${
                                    isAdmin
                                      ? 'bg-surface hover:bg-muted-surface border border-border text-ink'
                                      : 'bg-coral hover:bg-coral-hover text-white'
                                  }`}
                                  title={
                                    isAdmin
                                      ? `Revoke admin access from ${p.name}`
                                      : `Grant admin access to ${p.name}`
                                  }
                                >
                                  {isAdmin ? (
                                    <>
                                      <ShieldOff className="w-3 h-3" />
                                      <span>Revoke</span>
                                    </>
                                  ) : (
                                    <>
                                      <ShieldPlus className="w-3 h-3" />
                                      <span>Make Admin</span>
                                    </>
                                  )}
                                </button>
                              )}

                              {isCurrentUserAdmin && !isMe && !isCreator && onKickParticipant && (
                                <button
                                  onClick={() =>
                                    onKickParticipant(p.id, p.name, `Removed by room admin`)
                                  }
                                  className="p-1.5 rounded-lg text-ink-muted hover:text-coral hover:bg-surface transition-colors cursor-pointer"
                                  title={`Remove ${p.name}`}
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {onLeaveRoom && (
                      <div className="pt-2 mt-2 border-t border-border">
                        <button
                          id="dropdown-leave-room-btn"
                          onClick={() => {
                            setShowUsersDropdown(false);
                            setShowLeaveConfirm(true);
                          }}
                          className="w-full py-2 px-3 rounded-xl bg-surface-elevated hover:bg-muted-surface text-ink border border-border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <LogOut className="w-3.5 h-3.5 text-coral" />
                          <span>Leave Room</span>
                        </button>
                      </div>
                    )}
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          {/* Current User Identity Chip */}
          {currentUser && (
            <div className="hidden md:flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-surface-elevated border border-border text-xs text-ink">
              <AvatarIcon name={currentUser.avatar} className="text-sm" />
              <span className="font-medium truncate max-w-[96px]">{currentUser.name}</span>
              {currentUser.isCreator ? (
                <Crown className="w-3.5 h-3.5 text-coral" />
              ) : isCurrentUserAdmin ? (
                <ShieldCheck className="w-3.5 h-3.5 text-coral" />
              ) : null}
            </div>
          )}

          {/* Theme Toggle (Desktop) */}
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-label="Toggle color theme"
              className="hidden md:flex p-2 rounded-lg bg-surface-elevated hover:bg-muted-surface border border-border text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}

          {/* Chat Toggle Button */}
          <button
            id="toggle-chat-btn"
            onClick={onToggleChat}
            className={`${
              purpose === 'music' ? 'hidden lg:flex' : 'hidden md:flex'
            } relative p-2 rounded-lg border transition-colors active:scale-95 cursor-pointer ${
              !isChatOpen && activePendingCount > 0
                ? 'bg-coral/12 border-coral text-coral animate-lobby-glow'
                : isChatOpen
                ? 'bg-coral border-coral text-white'
                : 'bg-surface-elevated border-border text-ink-muted hover:text-ink hover:bg-muted-surface'
            }`}
            title={
              !isChatOpen && activePendingCount > 0
                ? `${activePendingCount} pending join request(s) in Lobby`
                : 'Toggle chat'
            }
          >
            <MessageSquare className="w-4 h-4" />
            {!isChatOpen && (unreadCount > 0 || activePendingCount > 0) && (
              <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 bg-coral text-white rounded-full text-[10px] font-bold font-mono flex items-center justify-center">
                {activePendingCount > 0
                  ? `+${activePendingCount}`
                  : unreadCount > 9
                  ? '9+'
                  : unreadCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Portaled Full-Viewport Blurred Backdrop & Vertical Bubble Menu (< md)
          Portaling to document.body escapes <header>'s backdrop-filter containing block
          so the subtle background blur covers the entire app cleanly. */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showMobileBubbleMenu && (
              <div className="md:hidden fixed inset-0 z-[70] select-none">
                {/* Full-screen subtle glass blur backdrop */}
                <motion.div
                  key="mobile-bubble-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  onClick={() => setShowMobileBubbleMenu(false)}
                  className="fixed inset-0 bg-ink/18 dark:bg-black/45 backdrop-blur-[5px]"
                  aria-hidden="true"
                />

                {/* Anchored Floating Close Bubble + Vertical Options Column */}
                <div
                  className="fixed z-[80] flex flex-col items-end"
                  style={{ top: `${menuAnchor.top}px`, right: `${menuAnchor.right}px` }}
                >
                  {/* Closing X Bubble aligned directly over trigger button */}
                  <motion.button
                    id="mobile-bubble-close-btn"
                    type="button"
                    initial={{ rotate: -90, scale: 0.85, opacity: 0.7 }}
                    animate={{ rotate: 0, scale: 1, opacity: 1 }}
                    exit={{ rotate: 90, scale: 0.8, opacity: 0 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    whileTap={{ scale: 0.9 }}
                    onClick={() => setShowMobileBubbleMenu(false)}
                    aria-label="Close room options"
                    className="w-10 h-10 rounded-full bg-coral border border-coral text-white shadow-lg shadow-coral/35 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
                  >
                    <X className="w-4 h-4" />
                  </motion.button>

                  {/* Vertical Bubble Stack */}
                  <motion.div
                    key="mobile-bubble-stack"
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="flex flex-col items-end gap-2.5 pt-2.5"
                    role="menu"
                    aria-label="Room controls"
                  >
                    {mobileBubbleItems.map((item, idx) => {
                      const reverseDelay = (mobileBubbleItems.length - 1 - idx) * 0.025;
                      return (
                        <motion.button
                          key={item.id}
                          id={item.id}
                          type="button"
                          role="menuitem"
                          onClick={item.onClick}
                          initial={{ opacity: 0, y: -20 - idx * 8, scale: 0.55 }}
                          animate={{
                            opacity: 1,
                            y: 0,
                            scale: 1,
                            transition: {
                              type: 'spring',
                              stiffness: 460,
                              damping: 26,
                              delay: idx * 0.035,
                            },
                          }}
                          exit={{
                            opacity: 0,
                            y: -22 - idx * 10,
                            scale: 0.45,
                            transition: {
                              duration: 0.15,
                              delay: reverseDelay,
                              ease: [0.4, 0, 1, 1],
                            },
                          }}
                          whileTap={{ scale: 0.94 }}
                          className="group flex items-center gap-2.5 cursor-pointer focus-visible:outline-none"
                        >
                          {/* Floating label bubble */}
                          <span
                            className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border shadow-md backdrop-blur-xl transition-colors ${
                              item.accent === 'coral'
                                ? 'bg-coral text-white border-coral'
                                : 'bg-surface/95 text-ink border-border'
                            }`}
                          >
                            {item.label}
                          </span>

                          {/* Circular tactile icon bubble */}
                          <span
                            className={`relative w-11 h-11 rounded-full flex items-center justify-center border shadow-lg transition-colors shrink-0 ${
                              item.accent === 'coral'
                                ? 'bg-coral border-coral text-white'
                                : item.active
                                ? 'bg-surface-elevated border-coral/60 text-ink'
                                : 'bg-surface border-border text-ink group-hover:bg-muted-surface'
                            }`}
                          >
                            {item.icon}
                          </span>
                        </motion.button>
                      );
                    })}
                  </motion.div>
                </div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Leave Room Confirmation Modal */}
      <AnimatePresence>
        {showLeaveConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 backdrop-blur-xs flex items-center justify-center p-4 select-none"
            style={{ backgroundColor: 'var(--palette-backdrop)' }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-sm studio-card rounded-2xl p-6 text-center space-y-4"
            >
              <div className="w-11 h-11 rounded-xl bg-surface-elevated text-coral flex items-center justify-center mx-auto border border-border">
                <DoorOpen className="w-5 h-5" />
              </div>

              <div className="space-y-1">
                <h3 className="font-display text-base font-bold text-ink">Leave Session?</h3>
                <p className="text-xs text-ink-muted leading-relaxed">
                  You will be disconnected from Room{' '}
                  <strong className="font-mono text-ink">#{roomId}</strong> and returned to the landing page.
                </p>
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowLeaveConfirm(false)}
                  className="flex-1 h-10 rounded-xl bg-surface-elevated hover:bg-muted-surface border border-border text-ink text-xs font-semibold transition-colors active:scale-95 cursor-pointer"
                >
                  Stay
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowLeaveConfirm(false);
                    onLeaveRoom?.();
                  }}
                  className="flex-1 h-10 rounded-xl bg-coral hover:bg-coral-hover text-white text-xs font-semibold transition-colors active:scale-95 cursor-pointer"
                >
                  Leave Room
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
