import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Clock,
  XCircle,
  RefreshCw,
  LogIn,
  Headphones,
  Sun,
  Moon,
  DoorOpen,
  Youtube,
  Music,
  Play,
  Pause,
  AlertCircle,
  Gauge,
  Disc3,
  X,
  Mic,
  Sparkles,
  Tv,
  ChevronDown,
} from 'lucide-react';
import type { RoomPurpose } from '../types';
import type { ThemeMode } from '../hooks/useTheme';
import { AVATAR_OPTIONS, AvatarIcon, resolveAvatarEmoji } from '../utils/icons';
import { WaterDropletCodeInput } from './WaterDropletCodeInput';
import { AdSenseSlot } from './AdSenseSlot';
import type { PublicPagePath } from './LegalPages';
import { KivoMonogram } from './KivoMonogram';

interface RoomJoinModalProps {
  initialRoomId: string | null;
  hasSharedLink: boolean;
  isPendingApproval: boolean;
  isDeclined: boolean;
  declinedMessage?: string;
  onRequestJoin: (
    name: string,
    roomId: string,
    isCreation: boolean,
    purpose: RoomPurpose,
    avatar?: string
  ) => void;
  onCancelPending: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  onNavigatePage?: (page: PublicPagePath) => void;
}

export const RoomJoinModal: React.FC<RoomJoinModalProps> = ({
  initialRoomId,
  hasSharedLink,
  isPendingApproval,
  isDeclined,
  declinedMessage,
  onRequestJoin,
  onCancelPending,
  theme = 'dark',
  onToggleTheme,
  onNavigatePage,
}) => {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const handlePageLink = (e: React.MouseEvent<HTMLAnchorElement>, page: PublicPagePath) => {
    if (!onNavigatePage) return;
    e.preventDefault();
    onNavigatePage(page);
  };

  const [userName, setUserName] = useState(() => {
    try {
      return localStorage.getItem('syncstream_username') || '';
    } catch {
      return '';
    }
  });

  const [selectedAvatar, setSelectedAvatar] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('syncstream_avatar');
      if (saved) {
        const resolved = resolveAvatarEmoji(saved);
        if ((AVATAR_OPTIONS as readonly string[]).includes(resolved)) {
          return resolved;
        }
      }
    } catch {}
    return AVATAR_OPTIONS[0];
  });

  const [activeHeroForm, setActiveHeroForm] = useState<'create' | 'join'>('create');
  const [burstId, setBurstId] = useState(0);
  const prefersReducedMotion = useReducedMotion();

  const [heroSelectedActivity, setHeroSelectedActivity] = useState<RoomPurpose | null>(null);
  const [heroActivityError, setHeroActivityError] = useState(false);
  const [userNameError, setUserNameError] = useState(false);
  const [joinUserNameError, setJoinUserNameError] = useState(false);
  const [quickCodeError, setQuickCodeError] = useState(false);
  const [quickCode, setQuickCode] = useState(
    hasSharedLink && initialRoomId ? initialRoomId.toUpperCase() : ''
  );
  const [sharedUserName, setSharedUserName] = useState(userName);
  const [sharedUserNameError, setSharedUserNameError] = useState(false);

  // Modal flow state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalInitialMode, setModalInitialMode] = useState<'create' | 'join'>('create');
  const [modalPurpose, setModalPurpose] = useState<RoomPurpose | null>(null);
  const [modalJoinCodeBoxes, setModalJoinCodeBoxes] = useState<string[]>(
    hasSharedLink && initialRoomId
      ? initialRoomId.toUpperCase().padEnd(4, ' ').slice(0, 4).split('')
      : ['', '', '', '']
  );
  const [modalError, setModalError] = useState('');
  const [showValidationError, setShowValidationError] = useState(false);

  // Clear any leftover code if returning to lobby or without an active invite link
  useEffect(() => {
    if (!hasSharedLink || !initialRoomId) {
      setQuickCode('');
      setModalJoinCodeBoxes(['', '', '', '']);
    }
  }, [hasSharedLink, initialRoomId]);

  // Showcase state
  const [showcaseMode, setShowcaseMode] = useState<'video' | 'music'>('video');
  const [showcasePlaying, setShowcasePlaying] = useState(true);
  const [showcaseChat, setShowcaseChat] = useState([
    { sender: 'Aarav', text: 'Ready for the premiere? Queued our track for after.' },
    { sender: 'Priya', text: 'Audio and playback are locked frame-for-frame.' },
  ]);
  const [showcaseReactions, setShowcaseReactions] = useState<{ id: number; emoji: string; left: number }[]>([]);

  // Generated code for creation
  const [generatedCode, setGeneratedCode] = useState(() => String(Math.floor(1000 + Math.random() * 9000)));
  const autoJoinTimerRef = useRef<number | null>(null);

  const clearAutoJoinTimer = () => {
    if (autoJoinTimerRef.current !== null) {
      clearTimeout(autoJoinTimerRef.current);
      autoJoinTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearAutoJoinTimer();
    };
  }, []);

  const handleCycleAvatar = () => {
    const idx = AVATAR_OPTIONS.indexOf(selectedAvatar as any);
    const next = AVATAR_OPTIONS[(idx + 1) % AVATAR_OPTIONS.length];
    setSelectedAvatar(next);
    try {
      localStorage.setItem('syncstream_avatar', next);
    } catch {}
  };

  const handleHeroCreateClick = () => {
    if (!userName.trim()) {
      setUserNameError(true);
      return;
    }
    setUserNameError(false);

    if (!heroSelectedActivity) {
      setHeroActivityError(true);
      return;
    }
    setHeroActivityError(false);

    const cleanName = userName.trim();
    try {
      localStorage.setItem('syncstream_username', cleanName);
      localStorage.setItem('syncstream_avatar', selectedAvatar);
    } catch {}
    onRequestJoin(cleanName, generatedCode, true, heroSelectedActivity, selectedAvatar);
  };

  const handleQuickJoin = (codeToJoin?: string) => {
    clearAutoJoinTimer();
    const code = (codeToJoin || quickCode).replace(/\s+/g, '').toUpperCase();
    let hasError = false;
    if (!userName.trim()) {
      setJoinUserNameError(true);
      hasError = true;
    } else {
      setJoinUserNameError(false);
    }

    if (!code || code.length < 4) {
      setQuickCodeError(true);
      hasError = true;
    } else {
      setQuickCodeError(false);
    }

    if (hasError) {
      if (!userName.trim()) {
        requestAnimationFrame(() => {
          document.getElementById('join-card-username')?.focus();
        });
      }
      return;
    }

    const cleanName = userName.trim();
    try {
      localStorage.setItem('syncstream_username', cleanName);
      localStorage.setItem('syncstream_avatar', selectedAvatar);
    } catch {}
    onRequestJoin(cleanName, code, false, 'video', selectedAvatar);
  };

  const handleWaterCodeComplete = (completedCode: string) => {
    clearAutoJoinTimer();
    autoJoinTimerRef.current = window.setTimeout(() => {
      autoJoinTimerRef.current = null;
      handleQuickJoin(completedCode);
    }, prefersReducedMotion ? 120 : 450);
  };

  const handleSwitchHeroForm = (target: 'create' | 'join') => {
    if (target === activeHeroForm) return;
    clearAutoJoinTimer();
    setUserNameError(false);
    setHeroActivityError(false);
    setJoinUserNameError(false);
    setQuickCodeError(false);
    setBurstId((prev) => prev + 1);
    setActiveHeroForm(target);
  };

  const triggerShowcaseReaction = (emoji: string, sender: string) => {
    const id = Date.now() + Math.random();
    const left = Math.floor(15 + Math.random() * 70);
    setShowcaseReactions((prev) => [...prev, { id, emoji, left }]);
    setTimeout(() => {
      setShowcaseReactions((prev) => prev.filter((r) => r.id !== id));
    }, 1500);

    setShowcaseChat((prev) => [
      ...prev.slice(-3),
      { sender, text: `reacted ${emoji}` },
    ]);
  };

  // State 1: WAITING FOR HOST APPROVAL
  if (isPendingApproval) {
    return (
      <div className="fixed inset-0 z-50 bg-canvas text-ink flex items-center justify-center p-4 select-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md studio-card rounded-2xl p-6 sm:p-8 text-center space-y-6"
        >
          <div className="py-2 flex justify-center">
            <div aria-label="Orange and tan hamster running in a metal wheel" role="img" className="wheel-and-hamster">
              <div className="wheel"></div>
              <div className="hamster">
                <div className="hamster__body">
                  <div className="hamster__head">
                    <div className="hamster__ear"></div>
                    <div className="hamster__eye"></div>
                    <div className="hamster__nose"></div>
                  </div>
                  <div className="hamster__limb hamster__limb--fr"></div>
                  <div className="hamster__limb hamster__limb--fl"></div>
                  <div className="hamster__limb hamster__limb--br"></div>
                  <div className="hamster__limb hamster__limb--bl"></div>
                  <div className="hamster__tail"></div>
                </div>
              </div>
              <div className="spoke"></div>
            </div>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold text-ink tracking-tight">
              Waiting for Host Approval
            </h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              Your knock was sent to the Room Owner. You will enter automatically once approved.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-surface-elevated border border-border flex items-center justify-between text-left">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-surface border border-border flex items-center justify-center">
                <AvatarIcon name={selectedAvatar} className="text-lg" />
              </div>
              <div>
                <span className="text-xs font-semibold text-ink block">{userName || 'Guest'}</span>
                <span className="text-[11px] text-ink-muted">In waiting lobby</span>
              </div>
            </div>
            <span className="text-[11px] font-mono font-semibold text-coral">Pending</span>
          </div>

          <button
            type="button"
            onClick={onCancelPending}
            className="w-full h-11 rounded-xl bg-surface-elevated hover:bg-muted-surface border border-border text-ink text-xs font-semibold transition-all active:scale-[0.98] cursor-pointer"
          >
            Cancel Request
          </button>
        </motion.div>
      </div>
    );
  }

  // State 2: REQUEST DECLINED
  if (isDeclined) {
    return (
      <div className="fixed inset-0 z-50 bg-canvas text-ink flex items-center justify-center p-4 select-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md studio-card rounded-2xl p-6 sm:p-8 text-center space-y-6"
        >
          <div className="mx-auto w-12 h-12 rounded-xl bg-coral/12 border border-coral/35 flex items-center justify-center text-coral">
            <XCircle className="w-6 h-6" />
          </div>

          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold text-ink">Entry Declined</h2>
            <p className="text-xs text-ink-muted">
              {declinedMessage || 'The host declined your join request for this session.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onCancelPending}
            className="w-full h-11 rounded-xl bg-coral hover:bg-coral-hover text-white text-xs font-semibold transition-all active:scale-[0.98] cursor-pointer"
          >
            Back to Lobby
          </button>
        </motion.div>
      </div>
    );
  }

  // State 3: SHARED ROOM INVITE VIEW (when opening a unique room link)
  if (hasSharedLink && initialRoomId) {
    const handleSharedJoin = () => {
      if (!sharedUserName.trim()) {
        setSharedUserNameError(true);
        return;
      }
      setSharedUserNameError(false);
      const cleanName = sharedUserName.trim();
      try {
        localStorage.setItem('syncstream_username', cleanName);
        localStorage.setItem('syncstream_avatar', selectedAvatar);
      } catch {}
      onRequestJoin(cleanName, initialRoomId, false, 'video', selectedAvatar);
    };

    return (
      <div className="relative min-h-[100dvh] w-screen bg-canvas text-ink flex flex-col justify-between select-none overflow-x-hidden">
        <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
          <div className="absolute inset-0 studio-hairline-grid" />
        </div>

        {/* Studio Minimal Header */}
        <header className="sticky top-0 z-40 w-full border-b border-border bg-canvas/85 backdrop-blur-xl">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
            <a href="#" className="flex items-center gap-2.5 text-ink focus:outline-none">
              <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border flex items-center justify-center">
                <KivoMonogram className="w-5 h-5" />
              </div>
              <span className="font-display font-bold text-base tracking-tight">Kivo Sync</span>
            </a>
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                title="Switch theme"
                className="w-9 h-9 rounded-lg bg-surface hover:bg-surface-elevated border border-border text-ink-muted hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
          </div>
        </header>

        {/* Main Invite Card Container */}
        <main className="relative z-10 w-full flex-1 flex items-center justify-center px-4 py-12">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md studio-card rounded-2xl p-6 sm:p-8 text-left"
          >
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.14em] text-ink-muted mb-5">
              <span>Private Room Invite</span>
              <span className="text-emerald font-semibold">Live Ready</span>
            </div>

            <h1 className="font-display font-bold text-2xl sm:text-[28px] tracking-tight text-ink leading-tight">
              Join Sync Session
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-ink-muted">
              Enter your display name below to knock on the host&apos;s room lobby.
            </p>

            <div className="mt-6 px-4 py-3.5 rounded-xl bg-surface-elevated border border-border flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-ink-subtle block">
                  Room Code
                </span>
                <span className="font-mono font-bold text-2xl text-ink tracking-[0.18em]">
                  #{initialRoomId.toUpperCase()}
                </span>
              </div>
              <DoorOpen className="w-5 h-5 text-coral" />
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="shared-username"
                  className="block text-[11px] font-mono uppercase tracking-wider text-ink-muted mb-1.5"
                >
                  Display Name
                </label>
                <div
                  className={`flex items-center gap-2.5 p-1.5 rounded-xl bg-surface-elevated border transition-colors ${
                    sharedUserNameError ? 'border-coral' : 'border-border focus-within:border-ink/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={handleCycleAvatar}
                    title="Cycle avatar"
                    className="w-9 h-9 rounded-lg bg-surface hover:bg-muted-surface border border-border flex items-center justify-center text-lg transition cursor-pointer shrink-0"
                  >
                    <AvatarIcon name={selectedAvatar} />
                  </button>
                  <input
                    id="shared-username"
                    type="text"
                    value={sharedUserName}
                    onChange={(e) => {
                      setSharedUserName(e.target.value);
                      if (sharedUserNameError) setSharedUserNameError(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSharedJoin();
                    }}
                    placeholder="Enter your name..."
                    maxLength={20}
                    className="w-full bg-transparent text-sm font-medium text-ink placeholder:text-ink-subtle focus:outline-none pr-2"
                  />
                </div>
                {sharedUserNameError && (
                  <p className="text-[11px] text-coral font-medium mt-1.5">
                    Please enter a display name to continue.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={handleSharedJoin}
                className="w-full h-12 rounded-xl bg-coral hover:bg-coral-hover font-display font-semibold text-sm text-white flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-[0.99]"
              >
                <span>Join Room &amp; Request Access</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </main>

        <footer className="w-full border-t border-border py-6 px-4 text-center relative z-10">
          <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-ink-subtle">Kivo Sync · Frame-locked media rooms</p>
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-ink-muted">
              <a href="/about" onClick={(e) => handlePageLink(e, '/about')} className="hover:text-ink transition-colors">
                About
              </a>
              <a href="/privacy" onClick={(e) => handlePageLink(e, '/privacy')} className="hover:text-ink transition-colors">
                Privacy Policy
              </a>
              <a href="/terms" onClick={(e) => handlePageLink(e, '/terms')} className="hover:text-ink transition-colors">
                Terms
              </a>
              <a href="/contact" onClick={(e) => handlePageLink(e, '/contact')} className="hover:text-ink transition-colors">
                Contact
              </a>
            </div>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className="relative min-h-[100dvh] w-screen bg-canvas text-ink flex flex-col justify-between select-none overflow-x-hidden selection:bg-coral selection:text-white">
      {/* Hairline Architectural Backdrop (Zero floating bloat orbs) */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute inset-0 studio-hairline-grid" />
        <div
          aria-hidden="true"
          className="absolute -top-48 left-1/2 -translate-x-1/2 w-[720px] h-[360px] rounded-full opacity-25 blur-[130px]"
          style={{ background: 'radial-gradient(circle, var(--palette-coral), transparent 72%)' }}
        />
      </div>

      {/* 1. Studio Minimal Top Bar (56px, hairline bottom border) */}
      <header className="sticky top-0 z-40 w-full border-b border-border bg-canvas/85 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <a href="#" className="flex items-center gap-2.5 text-ink focus:outline-none group">
            <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border flex items-center justify-center transition-colors group-hover:border-ink/25">
              <KivoMonogram className="w-5 h-5" />
            </div>
            <span className="font-display font-bold text-[17px] tracking-tight text-ink">
              Kivo <span className="studio-accent-text">Sync</span>
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium text-ink-muted">
            <a href="#live-showcase" className="hover:text-ink transition-colors">
              Preview
            </a>
            <a href="#how-it-works" className="hover:text-ink transition-colors">
              Workflow
            </a>
            <a href="#features" className="hover:text-ink transition-colors">
              Capabilities
            </a>
            <a href="#faq" className="hover:text-ink transition-colors">
              FAQ
            </a>
            <a
              href="/about"
              onClick={(e) => handlePageLink(e, '/about')}
              className="hover:text-ink transition-colors"
            >
              About
            </a>
          </nav>

          <div className="flex items-center gap-2">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Toggle color theme"
                title={theme === 'dark' ? 'Switch to Gallery Light mode' : 'Switch to Obsidian Dark mode'}
                className="w-9 h-9 rounded-lg bg-surface hover:bg-surface-elevated border border-border text-ink-muted hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 w-full flex-1 px-4 sm:px-6">
        {/* Hero Section & Bubbly Morphing Launcher */}
        <section className="pt-12 pb-16 sm:pt-20 sm:pb-24 max-w-6xl mx-auto">
          <div className="text-center max-w-3xl mx-auto">
            {/* Unboxed Eyebrow — Smooth Pop-Art Spring Entrance on Every Load */}
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.2 }
                  : { type: 'spring', stiffness: 430, damping: 16, mass: 0.8, delay: 0.04 }
              }
              className="inline-block mb-4"
            >
              <span className="font-mono text-[11px] sm:text-xs font-medium tracking-[0.18em] uppercase text-ink-muted">
                REAL-TIME VIDEO &amp; AUDIO ROOMS
              </span>
            </motion.div>

            {/* Headline — Smooth Bubbly Pop-Art Entrance */}
            <motion.h1
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.84, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.22 }
                  : { type: 'spring', stiffness: 360, damping: 17, mass: 0.9, delay: 0.12 }
              }
              className="font-display font-bold text-4xl sm:text-5xl lg:text-[62px] tracking-[-0.03em] text-ink leading-[1.05]"
            >
              Watch &amp; Listen{' '}
              <motion.span
                initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.62, y: 10, rotate: -3 }}
                animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0.16 }
                    : { type: 'spring', stiffness: 480, damping: 13, mass: 0.72, delay: 0.22 }
                }
                className="inline-block studio-accent-text"
              >
                Together
              </motion.span>
              , Miles Apart.
            </motion.h1>

            {/* Subtitle — Smooth Bubbly Pop-Art Entrance */}
            <motion.p
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.2 }
                  : { type: 'spring', stiffness: 350, damping: 19, mass: 0.85, delay: 0.24 }
              }
              className="mt-4 text-sm sm:text-lg text-ink-muted max-w-xl mx-auto leading-relaxed"
            >
              Open an ephemeral room in seconds to stream YouTube, browse the web, or cue music queues in sub-frame lockstep.
            </motion.p>
          </div>

          {/* PRIMARY FORM STAGE (Create first, with floating aside "Have an invite?" bubble) */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={
              prefersReducedMotion
                ? { duration: 0.2 }
                : { type: 'spring', stiffness: 340, damping: 20, mass: 0.88, delay: 0.32 }
            }
            className="mt-10 sm:mt-12 mx-auto flex flex-col md:flex-row items-center justify-center gap-6 md:gap-5 lg:block lg:relative lg:w-[490px]"
          >
            {/* Centered Form Slot */}
            <div className="relative w-full max-w-[460px] lg:max-w-none">
              {/* Pop-Art Burst Layer when toggling Create <-> Join */}
              {!prefersReducedMotion && burstId > 0 && (
                <div
                  key={`burst-${burstId}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-visible"
                >
                  <motion.div
                    initial={{ scale: 0.55, opacity: 0.7 }}
                    animate={{ scale: 1.24, opacity: 0 }}
                    transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                    className="w-72 h-72 sm:w-80 sm:h-80 rounded-full border border-coral/70"
                  />
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((idx) => {
                    const angle = (idx / 10) * Math.PI * 2;
                    const distance = idx % 2 === 0 ? 170 : 135;
                    const dx = Math.round(Math.cos(angle) * distance);
                    const dy = Math.round(Math.sin(angle) * distance);
                    const dotColor =
                      idx % 3 === 0
                        ? 'bg-coral'
                        : idx % 3 === 1
                          ? 'bg-sky-400'
                          : 'bg-ink/65';
                    return (
                      <motion.span
                        key={idx}
                        initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
                        animate={{ x: dx, y: dy, scale: [0.6, 1.15, 0], opacity: [1, 0.9, 0] }}
                        transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                        className={`absolute w-2.5 h-2.5 rounded-full ${dotColor}`}
                      />
                    );
                  })}
                </div>
              )}

              <AnimatePresence mode="wait" initial={false}>
                {activeHeroForm === 'create' ? (
                  /* FORM 1: CREATE A ROOM */
                  <motion.div
                    key="create-form"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.76, y: 16 }}
                    animate={{
                      opacity: 1,
                      scale: 1,
                      y: 0,
                      transition: prefersReducedMotion
                        ? { duration: 0.18 }
                        : { type: 'spring', stiffness: 450, damping: 19, mass: 0.78 },
                    }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0, transition: { duration: 0.15 } }
                        : {
                            opacity: 0,
                            scale: 1.1,
                            filter: 'blur(6px)',
                            transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
                          }
                    }
                    className="w-full"
                  >
                    <div className="studio-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between text-left">
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.14em] text-ink-muted mb-4">
                          <span>New Session</span>
                          <span>Room #{generatedCode}</span>
                        </div>

                        <h2 className="font-display font-bold text-2xl sm:text-[26px] tracking-tight text-ink">
                          Create a Room
                        </h2>
                        <p className="mt-1.5 text-xs sm:text-sm text-ink-muted leading-relaxed">
                          Pick your room format and enter your name to launch an instant sync session.
                        </p>

                        {/* Segmented Activity Mode Picker */}
                        <div className="mt-5">
                          <span className="block text-[11px] font-mono uppercase tracking-wider text-ink-muted mb-2">
                            Session Format
                          </span>
                          <div className="grid grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                setHeroSelectedActivity('video');
                                setHeroActivityError(false);
                              }}
                              className={`flex items-center gap-2.5 px-3.5 py-3 rounded-xl border text-left transition-all cursor-pointer ${
                                heroSelectedActivity === 'video'
                                  ? 'bg-coral/12 border-coral text-ink'
                                  : 'bg-surface-elevated hover:bg-muted-surface border-border text-ink-muted hover:text-ink'
                              }`}
                            >
                              <Youtube
                                className={`w-4 h-4 shrink-0 ${
                                  heroSelectedActivity === 'video' ? 'text-coral' : 'text-ink-muted'
                                }`}
                              />
                              <div>
                                <div className="text-xs sm:text-sm font-semibold text-ink leading-tight">
                                  Watch Videos
                                </div>
                                <div className="text-[10px] text-ink-subtle mt-0.5">YouTube &amp; Web</div>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setHeroSelectedActivity('music');
                                setHeroActivityError(false);
                              }}
                              className={`flex items-center gap-2.5 px-3.5 py-3 rounded-xl border text-left transition-all cursor-pointer ${
                                heroSelectedActivity === 'music'
                                  ? 'bg-coral/12 border-coral text-ink'
                                  : 'bg-surface-elevated hover:bg-muted-surface border-border text-ink-muted hover:text-ink'
                              }`}
                            >
                              <Headphones
                                className={`w-4 h-4 shrink-0 ${
                                  heroSelectedActivity === 'music' ? 'text-coral' : 'text-ink-muted'
                                }`}
                              />
                              <div>
                                <div className="text-xs sm:text-sm font-semibold text-ink leading-tight">
                                  Listen to Music
                                </div>
                                <div className="text-[10px] text-ink-subtle mt-0.5">Shared Queue</div>
                              </div>
                            </button>
                          </div>

                          {heroActivityError && (
                            <div className="mt-2.5 px-3 py-2 rounded-lg bg-coral/10 border border-coral/35 text-xs font-medium text-coral flex items-center gap-2">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>Choose Watch Videos or Listen to Music to continue.</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Display Name & Action */}
                      <div className="mt-5 space-y-4">
                        <div>
                          <label
                            htmlFor="card-username"
                            className="block text-[11px] font-mono uppercase tracking-wider text-ink-muted mb-1.5"
                          >
                            Display Name
                          </label>
                          <div
                            className={`flex items-center gap-2.5 p-1.5 rounded-xl bg-surface-elevated border transition-colors ${
                              userNameError ? 'border-coral' : 'border-border focus-within:border-ink/40'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={handleCycleAvatar}
                              title="Click to cycle avatar"
                              className="w-9 h-9 rounded-lg bg-surface hover:bg-muted-surface border border-border flex items-center justify-center text-lg transition cursor-pointer shrink-0"
                            >
                              <AvatarIcon name={selectedAvatar} />
                            </button>
                            <input
                              id="card-username"
                              type="text"
                              value={userName}
                              onChange={(e) => {
                                setUserName(e.target.value);
                                if (userNameError) setUserNameError(false);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleHeroCreateClick();
                              }}
                              placeholder="Enter your nickname..."
                              maxLength={20}
                              className="w-full bg-transparent text-sm font-medium text-ink placeholder:text-ink-subtle focus:outline-none pr-2"
                            />
                          </div>
                          {userNameError && (
                            <p className="text-[11px] text-coral font-medium mt-1.5">
                              Please enter a display name to continue.
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={handleHeroCreateClick}
                          className="w-full h-12 rounded-xl bg-coral hover:bg-coral-hover font-display font-semibold text-sm text-white flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-[0.99]"
                        >
                          <span>Create a Room Now</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  /* FORM 2: JOIN A ROOM (Pops into place when clicking "Have an invite?") */
                  <motion.div
                    key="join-form"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.76, y: 16 }}
                    animate={{
                      opacity: 1,
                      scale: 1,
                      y: 0,
                      transition: prefersReducedMotion
                        ? { duration: 0.18 }
                        : { type: 'spring', stiffness: 460, damping: 18, mass: 0.78 },
                    }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0, transition: { duration: 0.15 } }
                        : {
                            opacity: 0,
                            scale: 1.1,
                            filter: 'blur(6px)',
                            transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
                          }
                    }
                    className="w-full"
                  >
                    <div className="studio-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between text-left">
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.14em] text-ink-muted mb-4">
                          <span>Room Entry</span>
                          <span className="text-sky-400">4-Digit Code</span>
                        </div>

                        <h2 className="font-display font-bold text-2xl sm:text-[26px] tracking-tight text-ink">
                          Join a Room
                        </h2>
                        <p className="mt-1.5 text-xs sm:text-sm text-ink-muted leading-relaxed">
                          Enter your display name and drop the 4-digit room code from your host.
                        </p>

                        <div className="mt-5 space-y-4">
                          <div>
                            <label
                              htmlFor="join-card-username"
                              className="block text-[11px] font-mono uppercase tracking-wider text-ink-muted mb-1.5"
                            >
                              Display Name
                            </label>
                            <div
                              className={`flex items-center gap-2.5 p-1.5 rounded-xl bg-surface-elevated border transition-colors ${
                                joinUserNameError
                                  ? 'border-coral'
                                  : 'border-border focus-within:border-ink/40'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={handleCycleAvatar}
                                title="Click to cycle avatar"
                                className="w-9 h-9 rounded-lg bg-surface hover:bg-muted-surface border border-border flex items-center justify-center text-lg transition cursor-pointer shrink-0"
                              >
                                <AvatarIcon name={selectedAvatar} />
                              </button>
                              <input
                                id="join-card-username"
                                type="text"
                                value={userName}
                                onChange={(e) => {
                                  setUserName(e.target.value);
                                  if (joinUserNameError) setJoinUserNameError(false);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleQuickJoin();
                                }}
                                placeholder="Enter your nickname..."
                                maxLength={20}
                                className="w-full bg-transparent text-sm font-medium text-ink placeholder:text-ink-subtle focus:outline-none pr-2"
                              />
                            </div>
                            {joinUserNameError && (
                              <p className="text-[11px] text-coral font-medium mt-1.5">
                                Please enter a display name to continue.
                              </p>
                            )}
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label
                                id="hero-quick-code-label"
                                className="block text-[11px] font-mono uppercase tracking-wider text-ink-muted"
                              >
                                Room Code
                              </label>
                              <span className="text-[11px] font-mono text-ink-subtle">
                                Drop 4 digits
                              </span>
                            </div>
                            <WaterDropletCodeInput
                              value={quickCode}
                              labelId="hero-quick-code-label"
                              hasError={quickCodeError}
                              onChange={(nextCode) => {
                                clearAutoJoinTimer();
                                setQuickCode(nextCode);
                                if (quickCodeError) setQuickCodeError(false);
                              }}
                              onComplete={handleWaterCodeComplete}
                            />
                            {quickCodeError && (
                              <p className="text-[11px] text-coral font-medium mt-1.5">
                                Please enter all 4 room code digits.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="mt-6">
                        <button
                          type="button"
                          onClick={() => handleQuickJoin()}
                          className="w-full h-12 rounded-xl bg-coral hover:bg-coral-hover font-display font-semibold text-sm text-white flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-[0.99]"
                        >
                          <span>Join the Room</span>
                          <LogIn className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Floating Bubble Below Form on Mobile */}
              <div className="mt-6 flex justify-center md:hidden">
                <motion.button
                  type="button"
                  onClick={() => handleSwitchHeroForm(activeHeroForm === 'create' ? 'join' : 'create')}
                  whileHover={prefersReducedMotion ? undefined : { scale: 1.07, y: -2 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 430, damping: 14, mass: 0.7 }}
                  className="group relative flex items-center gap-3 px-5 py-3 min-h-[48px] rounded-full border border-border bg-surface/90 backdrop-blur-xl shadow-lg hover:border-ink/30 cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-full bg-coral flex items-center justify-center text-white shrink-0">
                    {activeHeroForm === 'create' ? <DoorOpen className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                  </span>
                  <span className="text-left">
                    <span className="block font-display font-bold text-sm text-ink leading-tight">
                      {activeHeroForm === 'create' ? 'Have an invite?' : 'Want to host?'}
                    </span>
                    <span className="block text-[11px] text-ink-muted">
                      {activeHeroForm === 'create' ? 'Tap to join a room' : 'Back to create room'}
                    </span>
                  </span>
                </motion.button>
              </div>
            </div>

            {/* Desktop/Tablet Side Optical Glass Bubble Vertically Centered Aside the Form Container */}
            <div className="hidden md:flex lg:absolute lg:left-[calc(100%+20px)] xl:left-[calc(100%+28px)] lg:top-1/2 lg:-translate-y-1/2 items-center gap-2 shrink-0 z-10">
              {/* Trailing connector beads */}
              <div aria-hidden="true" className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-surface-elevated border border-border" />
                <span className="w-3 h-3 rounded-full bg-surface-elevated border border-border" />
              </div>

              <motion.div
                animate={prefersReducedMotion ? undefined : { y: [0, -5, 0] }}
                transition={
                  prefersReducedMotion
                    ? undefined
                    : { duration: 3.6, repeat: Infinity, ease: 'easeInOut' }
                }
              >
                <motion.button
                  type="button"
                  onClick={() => handleSwitchHeroForm(activeHeroForm === 'create' ? 'join' : 'create')}
                  whileHover={prefersReducedMotion ? undefined : { scale: 1.09, y: -3 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.93 }}
                  transition={{ type: 'spring', stiffness: 430, damping: 14, mass: 0.7 }}
                  className="group relative w-[136px] h-[136px] lg:w-[144px] lg:h-[144px] rounded-full border border-border bg-surface/92 backdrop-blur-xl shadow-[0_18px_40px_-16px_rgba(0,0,0,0.45),inset_0_1px_1px_rgba(255,255,255,0.18)] hover:border-coral/60 flex flex-col items-center justify-center text-center p-4 cursor-pointer transition-colors"
                >
                  {/* Specular Glass Arc */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-3.5 left-6 w-8 h-3 rounded-full bg-ink/10 -rotate-12 group-hover:bg-ink/20 transition-colors"
                  />

                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={activeHeroForm}
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.78 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.78 }}
                      transition={{ duration: 0.16 }}
                      className="relative z-10 flex flex-col items-center gap-1.5"
                    >
                      <span className="w-9 h-9 rounded-full bg-coral flex items-center justify-center text-white group-hover:scale-105 transition-transform">
                        {activeHeroForm === 'create' ? <DoorOpen className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                      </span>
                      <span className="font-display font-bold text-[14px] leading-tight text-ink">
                        {activeHeroForm === 'create' ? 'Have an invite?' : 'Want to host?'}
                      </span>
                      <span className="text-[11px] font-medium text-ink-muted group-hover:text-ink transition-colors flex items-center gap-1">
                        <span>{activeHeroForm === 'create' ? 'Join room' : 'Create room'}</span>
                        <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </motion.span>
                  </AnimatePresence>
                </motion.button>
              </motion.div>
            </div>
          </motion.div>
        </section>

        {/* Live Studio Interactive Showcase */}
        <motion.section
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          id="live-showcase"
          className="py-12 sm:py-20 max-w-5xl mx-auto border-t border-border"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-coral">
                INTERACTIVE PREVIEW
              </span>
              <h2 className="mt-1.5 font-display font-bold text-2xl sm:text-3xl tracking-tight text-ink">
                Frame-locked playback, in real time.
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-ink-muted max-w-sm">
              Toggle between Watch Party and Music Lounge to preview synced transport and reactions.
            </p>
          </div>

          <div className="studio-card rounded-2xl overflow-hidden">
            {/* Showcase Window Chrome */}
            <div className="px-4 sm:px-6 py-3.5 bg-surface-elevated border-b border-border flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex -space-x-2">
                  <span className="w-7 h-7 rounded-full bg-surface border border-border text-[11px] font-bold text-ink flex items-center justify-center">
                    A
                  </span>
                  <span className="w-7 h-7 rounded-full bg-coral border border-surface-elevated text-[11px] font-bold text-white flex items-center justify-center">
                    P
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <span className="font-semibold text-ink">Aarav &amp; Priya</span>
                  <span>·</span>
                  <span className="font-mono text-ink-subtle">#KIVO26</span>
                  <span>·</span>
                  <span className="font-mono text-emerald">0.00s offset</span>
                </div>
              </div>

              <div className="flex items-center bg-surface p-1 rounded-lg border border-border">
                <button
                  type="button"
                  onClick={() => setShowcaseMode('video')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                    showcaseMode === 'video'
                      ? 'bg-coral text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>Watch Party</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowcaseMode('music')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                    showcaseMode === 'music'
                      ? 'bg-coral text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>Music Lounge</span>
                </button>
              </div>
            </div>

            {/* Showcase Split Stage */}
            <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7">
                <div className="relative h-60 sm:h-72 rounded-xl bg-canvas border border-border p-5 flex flex-col justify-between overflow-hidden">
                  <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
                    {showcaseReactions.map((r) => (
                      <div
                        key={r.id}
                        className="reaction-particle absolute bottom-10 text-2xl sm:text-3xl select-none"
                        style={{ left: `${r.left}%` }}
                      >
                        {r.emoji}
                      </div>
                    ))}
                  </div>

                  <div className="relative z-10 flex items-center justify-between text-[11px] font-mono text-ink-muted">
                    <span>
                      {showcaseMode === 'video' ? 'YOUTUBE · 1080P60' : 'AUDIO LOUNGE · LOSSLESS'}
                    </span>
                    <span className={showcasePlaying ? 'text-emerald' : 'text-amber-400'}>
                      {showcasePlaying ? 'Synced' : 'Paused'}
                    </span>
                  </div>

                  <div className="relative z-10 my-auto text-center space-y-2.5 px-2">
                    <button
                      type="button"
                      onClick={() => setShowcasePlaying(!showcasePlaying)}
                      className="w-12 h-12 mx-auto rounded-full bg-coral hover:bg-coral-hover flex items-center justify-center text-white transition-colors cursor-pointer"
                      aria-label={showcasePlaying ? 'Pause preview' : 'Play preview'}
                    >
                      {showcasePlaying ? (
                        <Pause className="w-5 h-5 fill-white" />
                      ) : (
                        <Play className="w-5 h-5 fill-white ml-0.5" />
                      )}
                    </button>
                    <h4 className="font-display font-bold text-sm sm:text-base text-ink">
                      {showcaseMode === 'video'
                        ? 'Midnight Tokyo Rain Walk — 4K Ambient'
                        : 'Starlight Slow Dance — Late Night Lo-Fi'}
                    </h4>
                    <p className="text-xs text-ink-muted">
                      Every transport command syncs cleanly to connected peers
                    </p>
                  </div>

                  <div className="relative z-10 space-y-2">
                    <div className="w-full h-1 bg-surface-elevated rounded-full overflow-hidden">
                      <div className="h-full w-3/5 bg-coral rounded-full transition-all duration-300" />
                    </div>
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setShowcasePlaying(!showcasePlaying)}
                        className="text-xs font-medium text-ink-muted hover:text-ink flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {showcasePlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{showcasePlaying ? 'Pause for Both' : 'Resume'}</span>
                      </button>
                      <span className="text-[11px] font-mono text-ink-subtle tabular-nums">14:22 / 24:00</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 flex flex-col justify-between h-60 sm:h-72 rounded-xl bg-surface-elevated border border-border p-4">
                <div className="flex items-center justify-between pb-2.5 border-b border-border">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                    Room Chat
                  </span>
                  <span className="font-mono text-[11px] text-coral">2 online</span>
                </div>

                <div className="my-2 space-y-2 overflow-y-auto flex-1 pr-1 text-xs">
                  {showcaseChat.map((c, i) => (
                    <div key={i} className="px-3 py-2 rounded-lg bg-surface border border-border text-ink-muted">
                      <span className="font-semibold text-ink mr-1.5">{c.sender}</span>
                      <span>{c.text}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-2.5 border-t border-border">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle mb-2">
                    Quick Reaction
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { emoji: '❤️', sender: 'Priya' },
                      { emoji: '🔥', sender: 'Aarav' },
                      { emoji: '😂', sender: 'Priya' },
                      { emoji: '🎵', sender: 'Aarav' },
                    ].map((btn, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => triggerShowcaseReaction(btn.emoji, btn.sender)}
                        className="py-2 rounded-lg bg-surface hover:bg-muted-surface border border-border text-sm transition active:scale-95 cursor-pointer"
                      >
                        {btn.emoji}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.section>

        {/* 3-Step Workflow Grid (Hairline 3-col structural table) */}
        <section id="how-it-works" className="py-12 sm:py-20 max-w-5xl mx-auto border-t border-border">
          <div className="mb-10">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-coral">
              WORKFLOW
            </span>
            <h2 className="mt-1.5 font-display font-bold text-2xl sm:text-3xl tracking-tight text-ink">
              Together in three direct steps.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 border border-border rounded-2xl overflow-hidden bg-surface divide-y md:divide-y-0 md:divide-x divide-border">
            {[
              {
                step: '01',
                title: 'Create a Room',
                desc: 'Choose Watch Videos or Listen to Music and claim host controls for the session.',
              },
              {
                step: '02',
                title: 'Share Your Code',
                desc: 'Send your 4-digit room code or direct invite URL to friends.',
              },
              {
                step: '03',
                title: 'Stream in Lockstep',
                desc: 'Play, scrub, queue tracks, vote on polls, and react with sub-second alignment.',
              },
            ].map((item) => (
              <div key={item.step} className="p-6 sm:p-7">
                <div className="font-mono text-xs font-semibold text-coral mb-3">{item.step}</div>
                <h3 className="font-display font-bold text-lg text-ink">{item.title}</h3>
                <p className="mt-2 text-xs sm:text-sm text-ink-muted leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Capabilities Grid */}
        <section id="features" className="py-12 sm:py-20 max-w-5xl mx-auto border-t border-border">
          <div className="mb-10">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-coral">
              CAPABILITIES
            </span>
            <h2 className="mt-1.5 font-display font-bold text-2xl sm:text-3xl tracking-tight text-ink">
              Engineered for effortless sync.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                icon: Gauge,
                title: 'Frame-Accurate Sync',
                desc: 'Low-latency drift correction keeps playback aligned across mobile and desktop clients.',
              },
              {
                icon: Mic,
                title: 'WebRTC Voice Rooms',
                desc: 'Crisp live audio with adaptive jitter buffering and role-aware microphone controls.',
              },
              {
                icon: Sparkles,
                title: 'Polls, Stickers & Moods',
                desc: 'Coordinate what plays next with live polls, quoted replies, stickers, and mood themes.',
              },
              {
                icon: DoorOpen,
                title: 'Host Waiting Lobby',
                desc: 'Approve or decline room knocks cleanly before guests enter your active session.',
              },
              {
                icon: Disc3,
                title: 'Watch, Music & Co-Browse',
                desc: 'Switch seamlessly between synced YouTube theater, live web viewer, and music lounge.',
              },
              {
                icon: Clock,
                title: 'Ephemeral Privacy',
                desc: 'No accounts or permanent tracking—sessions spin up cleanly and vanish when finished.',
              },
            ].map((feat, idx) => {
              const Icon = feat.icon;
              return (
                <div
                  key={idx}
                  className="studio-card studio-card-interactive rounded-xl p-5 sm:p-6"
                >
                  <div className="w-9 h-9 rounded-lg bg-surface-elevated border border-border flex items-center justify-center text-coral mb-4">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h4 className="font-display font-bold text-base text-ink">{feat.title}</h4>
                  <p className="mt-1.5 text-xs sm:text-sm text-ink-muted leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>

          <AdSenseSlot
            slotId={import.meta.env.VITE_ADSENSE_LANDING_SLOT}
            format="horizontal"
            className="mt-10"
          />
        </section>

        {/* Publisher FAQ Section */}
        <section id="faq" className="py-12 sm:py-20 max-w-5xl mx-auto border-t border-border">
          <div className="mb-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-coral">
                FREQUENTLY ASKED
              </span>
              <h2 className="mt-1.5 font-display font-bold text-2xl sm:text-3xl tracking-tight text-ink">
                Everything you need to know.
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-ink-muted max-w-sm">
              Clear answers on room synchronization, host permissions, mobile voice, and privacy.
            </p>
          </div>

          <div className="divide-y divide-border border border-border rounded-2xl bg-surface overflow-hidden">
            {[
              {
                q: 'Do my friends or I need to sign up for an account?',
                a: 'No. Kivo Sync is completely ephemeral—pick a display name, launch a room, and share the 4-digit room code or invite link. Sessions spin up instantly with zero registration.',
              },
              {
                q: 'How does playback stay synchronized across phones and laptops?',
                a: 'The host broadcasts play, pause, seek, and queue updates over low-latency WebSockets. Connected peers apply automatic drift correction so everyone watches or listens in lockstep.',
              },
              {
                q: 'Who controls what plays next in a room?',
                a: 'The room creator and promoted co-admins retain sole control over loading videos, scrubbing the timeline, managing the queue, and switching between Watch Party and Web Browser modes.',
              },
              {
                q: 'How does the waiting lobby protect private sessions?',
                a: 'When a guest enters your 4-digit room code or opens an invite link, they knock in a waiting state until the host approves or declines their request.',
              },
              {
                q: 'Is my chat history or voice audio stored permanently?',
                a: 'No. Messages, live polls, stickers, and reactions live only in temporary active room memory and clear after the session ends. Voice chat runs peer-to-peer over WebRTC.',
              },
              {
                q: 'What can we do inside a room besides watching YouTube?',
                a: 'Switch anytime to Music Lounge for shared audio queues, Co-Browsing Web Viewer for synced pages, live voice chat, quoted replies, quick polls, and custom room mood themes.',
              },
            ].map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={idx} className="transition-colors">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full px-5 sm:px-7 py-4 sm:py-5 flex items-center justify-between gap-4 text-left hover:bg-surface-elevated/60 transition-colors cursor-pointer"
                  >
                    <span className="font-display font-semibold text-sm sm:text-base text-ink">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-ink-muted shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-coral' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 sm:px-7 pb-5 text-xs sm:text-sm text-ink-muted leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <AdSenseSlot
            slotId={import.meta.env.VITE_ADSENSE_FAQ_SLOT}
            format="horizontal"
            className="mt-10"
          />
        </section>
      </main>

      {/* Clean Studio Footer */}
      <footer className="w-full border-t border-border bg-canvas py-8 px-4 sm:px-6 relative z-10">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div className="flex items-center gap-2.5 text-ink">
            <div className="w-6 h-6 rounded-md bg-surface-elevated border border-border flex items-center justify-center">
              <KivoMonogram className="w-3.5 h-3.5" />
            </div>
            <span className="font-display font-bold text-sm">Kivo Sync</span>
            <span className="text-ink-subtle font-mono text-xs">· Ephemeral Media Rooms</span>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap items-center justify-center gap-5 text-xs text-ink-muted">
            <a
              href="/about"
              onClick={(e) => handlePageLink(e, '/about')}
              className="hover:text-ink transition-colors"
            >
              About
            </a>
            <a
              href="/privacy"
              onClick={(e) => handlePageLink(e, '/privacy')}
              className="hover:text-ink transition-colors"
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => handlePageLink(e, '/terms')}
              className="hover:text-ink transition-colors"
            >
              Terms
            </a>
            <a
              href="/contact"
              onClick={(e) => handlePageLink(e, '/contact')}
              className="hover:text-ink transition-colors"
            >
              Contact
            </a>
          </nav>
        </div>
      </footer>

      {/* Fallback Create/Join Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md overflow-y-auto"
          style={{ backgroundColor: 'var(--palette-backdrop)' }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="studio-card max-w-lg w-full rounded-2xl p-6 sm:p-7 relative my-auto"
          >
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-lg bg-surface-elevated hover:bg-muted-surface text-ink-muted hover:text-ink transition cursor-pointer"
              aria-label="Close Modal"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Modal Tabs */}
            <div className="flex items-center gap-1.5 mb-5 border-b border-border pb-4">
              <button
                type="button"
                onClick={() => setModalInitialMode('create')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  modalInitialMode === 'create'
                    ? 'bg-coral text-white'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Host Room
              </button>
              <button
                type="button"
                onClick={() => setModalInitialMode('join')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  modalInitialMode === 'join'
                    ? 'bg-coral text-white'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Join with Code
              </button>
            </div>

            {modalInitialMode === 'create' ? (
              <div className="space-y-4">
                <div>
                  <h3 className="font-display font-bold text-xl text-ink">Create Private Room</h3>
                  <p className="text-xs text-ink-muted mt-1">
                    Select Watch Party or Music Lounge to begin.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setModalPurpose('video');
                      setShowValidationError(false);
                    }}
                    className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                      modalPurpose === 'video'
                        ? 'bg-coral/12 border-coral'
                        : 'bg-surface-elevated border-border hover:bg-muted-surface'
                    }`}
                  >
                    <Youtube className="w-4 h-4 text-coral mb-1.5" />
                    <div className="font-semibold text-sm text-ink">Watch Party</div>
                    <div className="text-[11px] text-ink-muted">YouTube &amp; Web</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setModalPurpose('music');
                      setShowValidationError(false);
                    }}
                    className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                      modalPurpose === 'music'
                        ? 'bg-coral/12 border-coral'
                        : 'bg-surface-elevated border-border hover:bg-muted-surface'
                    }`}
                  >
                    <Headphones className="w-4 h-4 text-coral mb-1.5" />
                    <div className="font-semibold text-sm text-ink">Music Lounge</div>
                    <div className="text-[11px] text-ink-muted">Shared audio queue</div>
                  </button>
                </div>

                {showValidationError && (
                  <div className="p-3 rounded-lg bg-coral/10 border border-coral/35 text-xs font-medium text-coral flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Please select Watch Party or Music Lounge to continue.</span>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!modalPurpose) {
                      setShowValidationError(true);
                      return;
                    }
                    if (!userName.trim()) {
                      setModalError('Please enter your nickname first.');
                      return;
                    }
                    const cleanName = userName.trim();
                    try {
                      localStorage.setItem('syncstream_username', cleanName);
                      localStorage.setItem('syncstream_avatar', selectedAvatar);
                    } catch {}
                    onRequestJoin(cleanName, generatedCode, true, modalPurpose, selectedAvatar);
                  }}
                  className="space-y-4"
                >
                  <div>
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-ink-muted mb-1.5">
                      Display Name
                    </label>
                    <input
                      type="text"
                      required
                      value={userName}
                      onChange={(e) => setUserName(e.target.value)}
                      placeholder="e.g. Aarav"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-elevated border border-border focus:border-ink/40 text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
                    />
                  </div>

                  <div className="p-3.5 rounded-xl bg-surface-elevated border border-border flex items-center justify-between">
                    <div>
                      <div className="text-[10px] font-mono uppercase text-ink-muted">Room Code</div>
                      <div className="font-mono font-bold text-lg text-ink">#{generatedCode}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setGeneratedCode(String(Math.floor(1000 + Math.random() * 9000)))}
                      className="px-3 py-1.5 rounded-lg bg-surface hover:bg-muted-surface border border-border text-xs font-medium text-ink transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Shuffle</span>
                    </button>
                  </div>

                  {modalError && <p className="text-xs text-coral">{modalError}</p>}

                  <button
                    type="submit"
                    className="w-full h-11 rounded-xl bg-coral hover:bg-coral-hover font-display font-semibold text-sm text-white flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <span>Launch Room</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const code = modalJoinCodeBoxes.join('').replace(/\s+/g, '').toUpperCase();
                  if (code.length < 4) {
                    setModalError('Please enter a valid room code.');
                    return;
                  }
                  if (!userName.trim()) {
                    setModalError('Please enter your nickname first.');
                    return;
                  }
                  const cleanName = userName.trim();
                  try {
                    localStorage.setItem('syncstream_username', cleanName);
                    localStorage.setItem('syncstream_avatar', selectedAvatar);
                  } catch {}
                  onRequestJoin(cleanName, code, false, 'video', selectedAvatar);
                }}
                className="space-y-4"
              >
                <div>
                  <h3 className="font-display font-bold text-xl text-ink">Join Room with Code</h3>
                  <p className="text-xs text-ink-muted mt-1">
                    Enter the 4-digit code provided by your host.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    id="modal-water-code-label"
                    className="block text-[11px] font-mono uppercase tracking-wider text-ink-muted"
                  >
                    Room Code
                  </label>
                  <WaterDropletCodeInput
                    value={modalJoinCodeBoxes.map((c) => c || ' ').join('').replace(/\s+$/, '')}
                    labelId="modal-water-code-label"
                    hasError={Boolean(modalError && modalJoinCodeBoxes.join('').replace(/\s+/g, '').length < 4)}
                    onChange={(nextCode) => {
                      clearAutoJoinTimer();
                      const padded = nextCode
                        .padEnd(4, ' ')
                        .slice(0, 4)
                        .split('')
                        .map((c) => (c === ' ' ? '' : c));
                      setModalJoinCodeBoxes(padded);
                      if (modalError) setModalError('');
                    }}
                    onComplete={(completedCode) => {
                      clearAutoJoinTimer();
                      autoJoinTimerRef.current = window.setTimeout(() => {
                        autoJoinTimerRef.current = null;
                        if (!userName.trim()) {
                          setModalError('Please enter your nickname first.');
                          return;
                        }
                        const cleanName = userName.trim();
                        try {
                          localStorage.setItem('syncstream_username', cleanName);
                          localStorage.setItem('syncstream_avatar', selectedAvatar);
                        } catch {}
                        onRequestJoin(cleanName, completedCode, false, 'video', selectedAvatar);
                      }, prefersReducedMotion ? 120 : 450);
                    }}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-ink-muted mb-1.5">
                    Display Name
                  </label>
                  <input
                    type="text"
                    required
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="e.g. Priya"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-elevated border border-border focus:border-ink/40 text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
                  />
                </div>

                {modalError && <p className="text-xs text-coral">{modalError}</p>}

                <button
                  type="submit"
                  className="w-full h-11 rounded-xl bg-coral hover:bg-coral-hover font-display font-semibold text-sm text-white flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span>Enter Room</span>
                  <LogIn className="w-4 h-4" />
                </button>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </div>
  );
};
