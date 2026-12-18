import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Send,
  Users,
  MessageSquare,
  Crown,
  ScreenShare,
  X,
  UserCheck,
  UserX,
  ShieldCheck,
  ShieldPlus,
  ShieldOff,
  Lock,
  Mic,
  MicOff,
  Vibrate,
  CornerUpLeft,
  SmilePlus,
  BarChart3,
  Palette,
  Plus,
  Check,
  Sparkles,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatReplyRef,
  ChatAttachment,
  Participant,
  JoinRequest,
  RoomPoll,
  RoomMoodId,
  TypingUser,
} from '../types';
import { AvatarIcon, REACTION_OPTIONS, ReactionIcon } from '../utils/icons';
import {
  CHAT_STICKER_PACK,
  CHAT_GIF_CARDS,
  ROOM_MOOD_THEMES,
} from '../data/roomMoodThemes';

interface ChatSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  participants: Participant[];
  currentUser: Participant | null;
  onSendMessage: (
    content: string,
    replyTo?: ChatReplyRef,
    attachment?: ChatAttachment
  ) => void;
  onSendReaction: (reactionKey: string, silent?: boolean) => void;
  typingUsers?: TypingUser[];
  onTypingChange?: (isTyping: boolean) => void;
  polls?: RoomPoll[];
  onCreatePoll?: (question: string, options: string[]) => void;
  onVotePoll?: (pollId: string, optionId: string) => void;
  onClosePoll?: (pollId: string) => void;
  moodTheme?: RoomMoodId;
  onChangeMood?: (mood: RoomMoodId) => void;
  isMobileLayout?: boolean;
  onKickParticipant?: (userId: string, userName: string, reason: string) => void;
  onSetAdminAccess?: (targetUserId: string, isAdmin: boolean) => void;
  onSetSpeakingAccess?: (targetUserId: string, canSpeak: boolean) => void;
  onSetMicMute?: (targetUserId: string, isMuted: boolean) => void;
  onBuzzUser?: (targetUserId: string) => void;
  onSetAllowBuzz?: (allowBuzz: boolean) => void;
  pendingRequests?: JoinRequest[];
  onRespondJoinRequest?: (requestId: string, approved: boolean) => void;
}

export const ChatSidebar: React.FC<ChatSidebarProps> = ({
  isOpen,
  onClose,
  messages,
  participants,
  currentUser,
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
  isMobileLayout = false,
  onKickParticipant,
  onSetAdminAccess,
  onSetSpeakingAccess,
  onSetMicMute,
  onBuzzUser,
  onSetAllowBuzz,
  pendingRequests = [],
  onRespondJoinRequest,
}) => {
  const [activeTab, setActiveTab] = useState<'chat' | 'users'>('chat');
  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatReplyRef | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  // Ephemeral media drawers: Stickers / GIFs, Quick Poll creator, and Room Mood Theme picker
  const [showMediaDrawer, setShowMediaDrawer] = useState(false);
  const [mediaDrawerTab, setMediaDrawerTab] = useState<'stickers' | 'gifs'>('stickers');
  const [showPollCreator, setShowPollCreator] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [showMoodPopover, setShowMoodPopover] = useState(false);

  const [holdingKey, setHoldingKey] = useState<string | null>(null);
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [buzzedUserIds, setBuzzedUserIds] = useState<Record<string, boolean>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const msgNodeRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const holdIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef<number>(0);

  // Typing indicator debounce refs
  const isLocallyTypingRef = useRef(false);
  const lastTypingSentAtRef = useRef(0);
  const typingStopTimerRef = useRef<NodeJS.Timeout | null>(null);

  const HOLD_DURATION_MS = 1200; // 1.2 seconds for burst charge
  const isPressedRef = useRef<boolean>(false);
  const isHoldingActiveRef = useRef<boolean>(false);
  const holdStartTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastTriggerTimeRef = useRef<number>(0);

  const emitTypingStop = () => {
    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    if (isLocallyTypingRef.current) {
      isLocallyTypingRef.current = false;
      onTypingChange?.(false);
    }
  };

  useEffect(() => {
    return () => {
      emitTypingStop();
    };
  }, []);

  const handleInputTextChange = (val: string) => {
    setInputText(val);
    if (!onTypingChange) return;

    const trimmed = val.trim();
    if (!trimmed) {
      emitTypingStop();
      return;
    }

    const now = Date.now();
    if (!isLocallyTypingRef.current || now - lastTypingSentAtRef.current > 1800) {
      isLocallyTypingRef.current = true;
      lastTypingSentAtRef.current = now;
      onTypingChange(true);
    }

    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = setTimeout(() => {
      emitTypingStop();
    }, 2500);
  };

  const handlePointerDown = (key: string, e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    isPressedRef.current = true;
    startTimeRef.current = Date.now();
    isHoldingActiveRef.current = false;

    if (holdStartTimeoutRef.current) clearTimeout(holdStartTimeoutRef.current);

    holdStartTimeoutRef.current = setTimeout(() => {
      if (isPressedRef.current) {
        isHoldingActiveRef.current = true;
        setHoldingKey(key);
        setHoldProgress(0);

        if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);
        holdIntervalRef.current = setInterval(() => {
          const elapsed = Date.now() - startTimeRef.current;
          const progress = Math.min(1, elapsed / HOLD_DURATION_MS);
          setHoldProgress(progress);
        }, 30);
      }
    }, 250);
  };

  const handlePointerUp = (key: string) => {
    if (!isPressedRef.current) return;
    isPressedRef.current = false;

    if (holdStartTimeoutRef.current) clearTimeout(holdStartTimeoutRef.current);
    if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);

    const wasHolding = isHoldingActiveRef.current;
    isHoldingActiveRef.current = false;
    setHoldingKey(null);
    setHoldProgress(0);

    const elapsed = Date.now() - startTimeRef.current;
    const now = Date.now();
    if (now - lastTriggerTimeRef.current < 300) return;
    lastTriggerTimeRef.current = now;

    if (wasHolding) {
      if (elapsed >= HOLD_DURATION_MS) {
        for (let i = 0; i < 8; i++) {
          setTimeout(() => {
            onSendReaction(key, i > 0);
          }, i * 50);
        }
      }
    } else {
      onSendReaction(key, false);
    }
  };

  const handlePointerLeave = (key: string) => {
    if (!isPressedRef.current) return;
    handlePointerUp(key);
  };

  const isCurrentUserAdmin = Boolean(
    currentUser?.isCreator || currentUser?.isAdmin || currentUser?.isHost
  );
  const activePendingRequests = isCurrentUserAdmin ? pendingRequests : [];
  const hasPendingRequests = activePendingRequests.length > 0;

  useEffect(() => {
    if (activeTab === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, activeTab]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    emitTypingStop();
    onSendMessage(inputText, replyingTo || undefined);
    setInputText('');
    setReplyingTo(null);
  };

  const handleSendAttachment = (attachment: ChatAttachment) => {
    emitTypingStop();
    onSendMessage('', replyingTo || undefined, attachment);
    setReplyingTo(null);
    setShowMediaDrawer(false);
  };

  const handleStartReply = (msg: ChatMessage) => {
    const previewText = msg.content?.trim()
      ? msg.content.trim()
      : msg.attachment
      ? `[${msg.attachment.kind === 'gif' ? 'GIF' : 'Sticker'}] ${msg.attachment.label}`
      : 'Message';
    setReplyingTo({
      id: msg.id,
      senderName: msg.senderName,
      content: previewText.slice(0, 100),
    });
    setShowMediaDrawer(false);
    setShowPollCreator(false);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleJumpToMessage = (messageId: string) => {
    const node = msgNodeRefs.current[messageId];
    if (!node) return;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(messageId);
    setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === messageId ? null : prev));
    }, 1500);
  };

  const handleSubmitPoll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreatePoll) return;
    const cleanQ = pollQuestion.trim();
    const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!cleanQ || cleanOpts.length < 2) return;
    onCreatePoll(cleanQ, cleanOpts);
    setPollQuestion('');
    setPollOptions(['', '']);
    setShowPollCreator(false);
  };

  const activeTyping = typingUsers.filter(
    (u) => u.userId !== currentUser?.id && u.expiresAt > Date.now()
  );

  const activeMoodObj =
    ROOM_MOOD_THEMES.find((m) => m.id === moodTheme) || ROOM_MOOD_THEMES[0];

  if (!isOpen) return null;

  return (
    <aside
      id="chat-panel"
      className={`bg-surface flex flex-col z-20 transition-all relative ${
        isMobileLayout
          ? 'flex-1 w-full border-t border-border min-h-0'
          : 'w-80 md:w-88 h-full border-l border-border shrink-0'
      }`}
    >
      {/* Top Tabs + Room Mood Picker */}
      <div className="px-3 py-2 border-b border-border flex items-center justify-between bg-surface shrink-0 gap-2">
        <div className="flex items-center gap-0.5 bg-canvas p-0.5 rounded-lg border border-border text-xs">
          <button
            id="chat-tab-messages"
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all duration-150 cursor-pointer ${
              activeTab === 'chat'
                ? 'bg-surface-elevated text-ink shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <MessageSquare className={`w-3.5 h-3.5 ${activeTab === 'chat' ? 'text-coral' : 'text-ink-subtle'}`} />
            <span>Chat</span>
          </button>

          <button
            id="chat-tab-users"
            type="button"
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all duration-150 cursor-pointer relative ${
              activeTab === 'users'
                ? 'bg-surface-elevated text-ink shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Users className={`w-3.5 h-3.5 ${activeTab === 'users' ? 'text-coral' : 'text-ink-subtle'}`} />
            <span>Users</span>
            <span className="text-[10px] font-mono tabular-nums text-ink-subtle">
              {participants.length}
            </span>
            {hasPendingRequests && (
              <span className="ml-0.5 min-w-[16px] h-4 px-1 rounded bg-coral text-[9px] font-mono font-bold text-white flex items-center justify-center tabular-nums">
                {activePendingRequests.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1">
          {onChangeMood && (
            <div className="relative">
              <button
                id="chat-mood-theme-btn"
                type="button"
                onClick={() => setShowMoodPopover((p) => !p)}
                className={`p-1.5 rounded-lg border flex items-center gap-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  showMoodPopover
                    ? 'bg-coral/12 border-coral text-ink'
                    : 'bg-surface-elevated hover:border-ink/25 border-border text-ink-muted hover:text-ink'
                }`}
                title={`Room Mood: ${activeMoodObj.name}`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${activeMoodObj.swatchClass} shrink-0`} />
                <Palette className="w-3.5 h-3.5" />
              </button>

              <AnimatePresence>
                {showMoodPopover && (
                  <>
                    <div
                      onClick={() => setShowMoodPopover(false)}
                      className="fixed inset-0 z-30"
                      aria-hidden="true"
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="studio-card absolute right-0 top-10 w-64 rounded-xl shadow-2xl p-2 z-40 space-y-1"
                    >
                      <div className="px-2 pb-1.5 pt-0.5 border-b border-border flex items-center justify-between">
                        <span className="text-[11px] font-display font-bold text-ink">Room Mood</span>
                        {!isCurrentUserAdmin && (
                          <span className="text-[10px] text-ink-muted flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" /> Host only
                          </span>
                        )}
                      </div>

                      {ROOM_MOOD_THEMES.map((mood) => {
                        const selected = mood.id === moodTheme;
                        return (
                          <button
                            key={mood.id}
                            type="button"
                            disabled={!isCurrentUserAdmin}
                            onClick={() => {
                              if (!isCurrentUserAdmin) return;
                              onChangeMood(mood.id);
                              setShowMoodPopover(false);
                            }}
                            className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left transition-all border ${
                              selected
                                ? 'bg-coral/12 border-coral/50 text-ink'
                                : 'bg-surface-elevated/60 border-transparent text-ink-muted hover:text-ink hover:bg-surface-elevated'
                            } ${isCurrentUserAdmin ? 'cursor-pointer' : 'opacity-75 cursor-default'}`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-4 h-4 rounded-full shrink-0 ${mood.swatchClass} ring-1 ring-white/20`}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-ink truncate">
                                  {mood.name}
                                </div>
                                <div className="text-[10px] text-ink-subtle truncate">
                                  {mood.tagline}
                                </div>
                              </div>
                            </div>
                            {selected && <Check className="w-3.5 h-3.5 text-coral shrink-0" />}
                          </button>
                        );
                      })}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          )}

          {!isMobileLayout && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
              title="Close Sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        {activeTab === 'chat' ? (
          <motion.div
            key="chat-pane"
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 flex flex-col min-h-0 bg-canvas relative"
          >
            {/* Scrollable Messages Stream */}
            <div className="flex-1 p-3 overflow-y-auto space-y-2.5 text-xs">
              {messages.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-center text-ink-muted py-6">
                  <MessageSquare className="w-6 h-6 text-ink-subtle mb-2" />
                  <p className="text-xs font-display font-semibold text-ink">No messages yet</p>
                  <p className="text-[11px] text-ink-subtle mt-0.5">
                    Say hello, send a sticker, or start a quick poll below.
                  </p>
                </div>
              )}

              {messages.map((msg) => {
                if (msg.type === 'system' || msg.type === 'action') {
                  return (
                    <div
                      key={msg.id}
                      className="py-1.5 px-2.5 rounded-lg bg-surface-elevated/70 border border-border text-ink-muted text-[11px] text-center animate-view-enter"
                    >
                      {msg.content}
                    </div>
                  );
                }

                if (msg.type === 'poll' && msg.pollId) {
                  const poll = polls.find((p) => p.id === msg.pollId);
                  if (!poll) return null;
                  const totalVotes = poll.options.reduce(
                    (sum, opt) => sum + opt.voterIds.length,
                    0
                  );
                  const canClose =
                    !poll.isClosed &&
                    (poll.createdBy === currentUser?.id || isCurrentUserAdmin);

                  return (
                    <div
                      key={msg.id}
                      ref={(el) => {
                        msgNodeRefs.current[msg.id] = el;
                      }}
                      className="studio-card p-3 rounded-xl space-y-2.5 animate-view-enter"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="p-1.5 rounded-lg bg-coral/12 border border-coral/20 text-coral shrink-0">
                            <BarChart3 className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[10px] font-medium text-ink-subtle">
                              {poll.createdByName} started a poll
                            </div>
                            <h4 className="text-xs font-display font-bold text-ink leading-snug">
                              {poll.question}
                            </h4>
                          </div>
                        </div>

                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase shrink-0 ${
                            poll.isClosed
                              ? 'bg-surface-elevated text-ink-muted border border-border'
                              : 'bg-coral/12 text-coral border border-coral/25'
                          }`}
                        >
                          {poll.isClosed ? 'Closed' : 'Live'}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {poll.options.map((opt) => {
                          const count = opt.voterIds.length;
                          const pct =
                            totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                          const voted = Boolean(
                            currentUser?.id && opt.voterIds.includes(currentUser.id)
                          );

                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={poll.isClosed}
                              onClick={() => onVotePoll?.(poll.id, opt.id)}
                              className={`relative w-full overflow-hidden rounded-lg border px-3 py-2 text-left transition-all flex items-center justify-between gap-2 ${
                                voted
                                  ? 'border-coral bg-coral/10 text-ink font-semibold'
                                  : 'border-border bg-canvas text-ink hover:border-coral/40'
                              } ${poll.isClosed ? 'cursor-default' : 'cursor-pointer active:scale-[0.99]'}`}
                            >
                              <svg
                                viewBox="0 0 100 10"
                                preserveAspectRatio="none"
                                aria-hidden="true"
                                className="absolute inset-0 w-full h-full pointer-events-none"
                              >
                                <rect
                                  x="0"
                                  y="0"
                                  width={pct}
                                  height="10"
                                  className={`transition-all duration-300 ${
                                    voted ? 'fill-coral/20' : 'fill-ink/5'
                                  }`}
                                />
                              </svg>
                              <span className="relative z-10 text-xs flex items-center gap-1.5 truncate">
                                {voted && <Check className="w-3.5 h-3.5 text-coral shrink-0" />}
                                <span className="truncate">{opt.text}</span>
                              </span>
                              <span className="relative z-10 text-[11px] font-mono tabular-nums text-ink-muted shrink-0">
                                {count} ({pct}%)
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-ink-subtle pt-0.5 font-mono tabular-nums">
                        <span>
                          {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
                        </span>
                        {canClose && onClosePoll && (
                          <button
                            type="button"
                            onClick={() => onClosePoll(poll.id)}
                            className="font-sans text-coral hover:underline font-semibold cursor-pointer"
                          >
                            Close Poll
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                const isMe = msg.senderId === currentUser?.id;
                const isHighlighted = highlightedMsgId === msg.id;
                const stickerDef =
                  msg.attachment?.kind === 'sticker'
                    ? CHAT_STICKER_PACK.find((s) => s.id === msg.attachment?.id)
                    : undefined;
                const gifDef =
                  msg.attachment?.kind === 'gif'
                    ? CHAT_GIF_CARDS.find((g) => g.id === msg.attachment?.id)
                    : undefined;

                return (
                  <div
                    key={msg.id}
                    ref={(el) => {
                      msgNodeRefs.current[msg.id] = el;
                    }}
                    className={`flex flex-col animate-view-enter rounded-xl transition-colors duration-300 ${
                      isMe ? 'items-end' : 'items-start'
                    } ${isHighlighted ? 'bg-coral/12 p-1' : ''}`}
                  >
                    <div className="flex items-center gap-1.5 mb-0.5 px-1">
                      <span className="font-semibold text-[11px] text-ink-muted">
                        {msg.senderName}
                      </span>
                      <span className="text-[10px] font-mono text-ink-subtle tabular-nums">
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStartReply(msg)}
                        className="p-1 rounded text-ink-subtle hover:text-coral hover:bg-surface-elevated transition-colors cursor-pointer"
                        title={`Reply to ${msg.senderName}`}
                        aria-label={`Reply to ${msg.senderName}`}
                      >
                        <CornerUpLeft className="w-3 h-3" />
                      </button>
                    </div>

                    <div className={`max-w-[88%] flex flex-col gap-1 ${isMe ? 'items-end' : 'items-start'}`}>
                      {/* Quoted Parent Reply Reference */}
                      {msg.replyTo && (
                        <button
                          type="button"
                          onClick={() => handleJumpToMessage(msg.replyTo!.id)}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg bg-surface-elevated border border-border border-l-2 border-l-coral text-[11px] hover:border-ink/25 transition-colors cursor-pointer"
                        >
                          <span className="font-bold text-coral block text-[10px]">
                            Replying to {msg.replyTo.senderName}
                          </span>
                          <span className="text-ink-muted line-clamp-1">
                            {msg.replyTo.content}
                          </span>
                        </button>
                      )}

                      {/* Sticker Attachment Card */}
                      {stickerDef && (
                        <motion.div
                          initial={{ scale: 0.78, rotate: -4, opacity: 0 }}
                          animate={{ scale: 1, rotate: 0, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                          className={`px-4 py-3 rounded-xl ${stickerDef.bgClass} border flex flex-col items-center justify-center gap-1 shadow-sm min-w-[116px]`}
                        >
                          <span className={`text-4xl leading-none select-none ${stickerDef.animClass}`}>
                            {stickerDef.emoji}
                          </span>
                          <span className="text-[10px] font-semibold text-ink tracking-wide">
                            {stickerDef.label}
                          </span>
                        </motion.div>
                      )}

                      {/* Animated GIF Vibe Card */}
                      {gifDef && (
                        <motion.div
                          initial={{ scale: 0.9, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 380, damping: 20 }}
                          className={`w-48 p-3 rounded-xl ${gifDef.gradientClass} text-white shadow-lg relative overflow-hidden`}
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-mono font-bold tracking-wider">
                              {gifDef.badge}
                            </span>
                            <span className="text-xl animate-bounce leading-none">
                              {gifDef.accentEmoji}
                            </span>
                          </div>
                          <div className="font-display font-bold text-sm tracking-tight leading-tight">
                            {gifDef.label}
                          </div>
                          <div className="text-[10px] text-white/80 mt-0.5">
                            {gifDef.subtitle}
                          </div>
                        </motion.div>
                      )}

                      {/* Text Content Bubble */}
                      {msg.content && (
                        <div
                          className={`px-3 py-2 rounded-xl break-words leading-relaxed text-xs ${
                            isMe
                              ? 'bg-coral text-white rounded-tr-xs'
                              : 'bg-surface border border-border text-ink rounded-tl-xs'
                          }`}
                        >
                          {msg.content}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Ephemeral Typing Indicator Banner */}
            <AnimatePresence>
              {activeTyping.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  className="px-3 py-1 bg-surface border-t border-border text-[11px] text-ink-muted flex items-center gap-2 shrink-0"
                >
                  <span className="inline-flex items-center gap-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-coral animate-bounce" />
                    <span className="w-1.5 h-1.5 rounded-full bg-coral animate-bounce [animation-delay:150ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-coral animate-bounce [animation-delay:300ms]" />
                  </span>
                  <span className="truncate font-medium">
                    {activeTyping.length === 1
                      ? `${activeTyping[0].userName} is typing...`
                      : activeTyping.length === 2
                      ? `${activeTyping[0].userName} and ${activeTyping[1].userName} are typing...`
                      : `${activeTyping[0].userName} and ${activeTyping.length - 1} others are typing...`}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Quick Poll Composer Popover */}
            <AnimatePresence>
              {showPollCreator && onCreatePoll && (
                <motion.form
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  onSubmit={handleSubmitPoll}
                  className="p-3 border-t border-coral/35 bg-surface space-y-2 z-20 shrink-0 shadow-lg"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-display font-bold text-ink flex items-center gap-1.5">
                      <BarChart3 className="w-3.5 h-3.5 text-coral" />
                      Start Quick Poll
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPollCreator(false)}
                      className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <input
                    type="text"
                    value={pollQuestion}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    placeholder="Ask a question..."
                    maxLength={140}
                    className="w-full px-3 py-1.5 rounded-lg bg-canvas border border-border focus:border-coral text-xs text-ink placeholder:text-ink-subtle focus:outline-none"
                    autoFocus
                  />

                  <div className="space-y-1.5">
                    {pollOptions.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) => {
                            const next = [...pollOptions];
                            next[idx] = e.target.value;
                            setPollOptions(next);
                          }}
                          placeholder={`Option ${idx + 1}`}
                          maxLength={60}
                          className="flex-1 px-3 py-1.5 rounded-lg bg-canvas border border-border focus:border-coral text-xs text-ink placeholder:text-ink-subtle focus:outline-none"
                        />
                        {pollOptions.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 rounded-lg text-ink-muted hover:text-coral cursor-pointer"
                            aria-label="Remove option"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    {pollOptions.length < 4 ? (
                      <button
                        type="button"
                        onClick={() => setPollOptions((prev) => [...prev, ''])}
                        className="text-[11px] font-semibold text-coral hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Add Option
                      </button>
                    ) : (
                      <span className="text-[10px] text-ink-subtle">Max 4 options</span>
                    )}

                    <button
                      type="submit"
                      disabled={
                        !pollQuestion.trim() ||
                        pollOptions.filter((o) => o.trim()).length < 2
                      }
                      className="px-3.5 py-1.5 rounded-lg bg-coral hover:bg-coral-hover disabled:opacity-45 text-white text-xs font-semibold cursor-pointer active:scale-95 transition-all"
                    >
                      Launch Poll
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Stickers & Vibe GIFs Drawer */}
            <AnimatePresence>
              {showMediaDrawer && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="p-2.5 border-t border-border bg-surface space-y-2 z-20 shrink-0 shadow-lg"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-0.5 bg-canvas p-0.5 rounded-lg border border-border text-[11px]">
                      <button
                        type="button"
                        onClick={() => setMediaDrawerTab('stickers')}
                        className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                          mediaDrawerTab === 'stickers'
                            ? 'bg-surface-elevated text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        Stickers
                      </button>
                      <button
                        type="button"
                        onClick={() => setMediaDrawerTab('gifs')}
                        className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors flex items-center gap-1 ${
                          mediaDrawerTab === 'gifs'
                            ? 'bg-surface-elevated text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Sparkles className="w-3 h-3 text-coral" />
                        Vibe GIFs
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowMediaDrawer(false)}
                      className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {mediaDrawerTab === 'stickers' ? (
                    <div className="grid grid-cols-4 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
                      {CHAT_STICKER_PACK.map((stk) => (
                        <button
                          key={stk.id}
                          type="button"
                          onClick={() =>
                            handleSendAttachment({
                              kind: 'sticker',
                              id: stk.id,
                              label: stk.label,
                            })
                          }
                          className={`p-2 rounded-xl ${stk.bgClass} border flex flex-col items-center justify-center gap-1 hover:border-coral/50 active:scale-95 transition-all cursor-pointer`}
                        >
                          <span className="text-2xl leading-none">{stk.emoji}</span>
                          <span className="text-[9px] font-semibold text-ink truncate w-full text-center">
                            {stk.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
                      {CHAT_GIF_CARDS.map((gif) => (
                        <button
                          key={gif.id}
                          type="button"
                          onClick={() =>
                            handleSendAttachment({
                              kind: 'gif',
                              id: gif.id,
                              label: gif.label,
                              subtitle: gif.subtitle,
                            })
                          }
                          className={`p-2.5 rounded-xl ${gif.gradientClass} text-white text-left hover:scale-[1.02] active:scale-95 transition-transform cursor-pointer`}
                        >
                          <div className="flex items-center justify-between text-[10px] font-mono font-bold opacity-90">
                            <span>{gif.badge}</span>
                            <span>{gif.accentEmoji}</span>
                          </div>
                          <div className="font-display font-bold text-xs mt-0.5 truncate">
                            {gif.label}
                          </div>
                          <div className="text-[9px] text-white/75 truncate">
                            {gif.subtitle}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Emoji Reaction Bar with Hold-to-Charge Accent Ring */}
            <div className="px-2 py-1.5 border-t border-border bg-surface flex items-center justify-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              {REACTION_OPTIONS.map((item) => {
                const isHolding = holdingKey === item.key;
                return (
                  <motion.button
                    key={item.key}
                    type="button"
                    onPointerDown={(e) => handlePointerDown(item.key, e)}
                    onPointerUp={() => handlePointerUp(item.key)}
                    onPointerLeave={() => handlePointerLeave(item.key)}
                    onPointerCancel={() => handlePointerLeave(item.key)}
                    animate={{
                      scale: isHolding ? 1.22 + holdProgress * 0.14 : 1,
                      y: isHolding ? -3 : 0,
                    }}
                    transition={{ type: 'spring', stiffness: 450, damping: 22 }}
                    className={`relative w-9 h-9 flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 select-none ${
                      isHolding ? 'bg-surface-elevated border border-coral/40 shadow-md' : 'hover:bg-surface-elevated border border-transparent'
                    }`}
                    title={`Tap to send, or hold to charge burst: ${item.label}`}
                  >
                    {isHolding && (
                      <div className="absolute inset-0 -m-0.5 flex items-center justify-center pointer-events-none z-0">
                        <svg className="w-10 h-10 -rotate-90" viewBox="0 0 36 36">
                          <path
                            className="text-border"
                            strokeWidth="3"
                            stroke="currentColor"
                            fill="none"
                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                          />
                          <path
                            className="text-coral transition-all duration-75"
                            strokeDasharray={`${holdProgress * 100}, 100`}
                            strokeWidth="3.5"
                            strokeLinecap="round"
                            stroke="currentColor"
                            fill="none"
                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                          />
                        </svg>
                      </div>
                    )}
                    <ReactionIcon name={item.key} className="text-lg relative z-10" />
                  </motion.button>
                );
              })}
            </div>

            {/* Active Reply Preview Bar */}
            <AnimatePresence>
              {replyingTo && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="px-3 py-1.5 bg-surface-elevated border-t border-coral/35 flex items-center justify-between gap-2 text-[11px] shrink-0"
                >
                  <div className="min-w-0 flex-1 border-l-2 border-coral pl-2">
                    <span className="font-bold text-coral block text-[10px]">
                      Replying to {replyingTo.senderName}
                    </span>
                    <span className="text-ink-muted truncate block">
                      {replyingTo.content}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    className="p-1 rounded-lg text-ink-muted hover:text-ink cursor-pointer shrink-0"
                    aria-label="Cancel reply"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Message Input Box + Stickers/GIFs + Quick Poll + Mic */}
            <form
              onSubmit={handleSend}
              className="p-2 sm:p-2.5 border-t border-border bg-surface flex items-center gap-1.5 shrink-0 pb-safe"
            >
              <button
                id="chat-stickers-btn"
                type="button"
                onClick={() => {
                  setShowPollCreator(false);
                  setShowMediaDrawer((prev) => !prev);
                }}
                className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-all cursor-pointer shrink-0 active:scale-95 ${
                  showMediaDrawer
                    ? 'bg-coral/12 border-coral text-coral'
                    : 'bg-canvas border-border text-ink-muted hover:text-ink hover:bg-surface-elevated'
                }`}
                title="Stickers & Vibe GIFs"
              >
                <SmilePlus className="w-4 h-4" />
              </button>

              {onCreatePoll && (
                <button
                  id="chat-poll-btn"
                  type="button"
                  onClick={() => {
                    setShowMediaDrawer(false);
                    setShowPollCreator((prev) => !prev);
                  }}
                  className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-all cursor-pointer shrink-0 active:scale-95 ${
                    showPollCreator
                      ? 'bg-coral/12 border-coral text-coral'
                      : 'bg-canvas border-border text-ink-muted hover:text-ink hover:bg-surface-elevated'
                  }`}
                  title="Start a Quick Poll"
                >
                  <BarChart3 className="w-4 h-4" />
                </button>
              )}

              <input
                ref={inputRef}
                id="chat-message-input"
                type="text"
                placeholder={replyingTo ? `Reply to ${replyingTo.senderName}...` : 'Write a message...'}
                value={inputText}
                onChange={(e) => handleInputTextChange(e.target.value)}
                onBlur={() => emitTypingStop()}
                autoComplete="off"
                className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-canvas border border-border focus:border-coral text-xs text-ink placeholder:text-ink-subtle focus:outline-none transition-all"
              />

              {/* Self Mic Mute / Unmute Button */}
              {currentUser && (
                <button
                  id="self-mic-toggle-btn"
                  type="button"
                  onClick={() => {
                    if (!currentUser.canSpeak && !currentUser.isHost && !currentUser.isCreator) {
                      return;
                    }
                    const nextMuted = !currentUser.isMicMuted;
                    onSetMicMute?.(currentUser.id, nextMuted);
                  }}
                  disabled={!currentUser.canSpeak && !currentUser.isHost && !currentUser.isCreator}
                  className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-all cursor-pointer shrink-0 active:scale-95 ${
                    !currentUser.canSpeak && !currentUser.isHost && !currentUser.isCreator
                      ? 'bg-surface-elevated border-border text-ink-subtle opacity-45 cursor-not-allowed'
                      : currentUser.isMicMuted
                      ? 'bg-surface-elevated border-border text-ink-muted hover:text-ink'
                      : 'bg-coral/12 border-coral text-coral hover:bg-coral/20'
                  }`}
                  title={
                    !currentUser.canSpeak && !currentUser.isHost && !currentUser.isCreator
                      ? 'Speaking access required from room creator/admin'
                      : currentUser.isMicMuted
                      ? 'Unmute your microphone'
                      : 'Mute your microphone'
                  }
                >
                  {currentUser.isMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
              )}

              <button
                id="chat-message-send-btn"
                type="submit"
                disabled={!inputText.trim()}
                className="w-9 h-9 rounded-lg bg-coral hover:bg-coral-hover disabled:bg-surface-elevated disabled:text-ink-subtle text-white transition-all cursor-pointer flex items-center justify-center shrink-0 active:scale-95"
                title="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        ) : (
          <motion.div
            key="users-pane"
            initial={{ opacity: 0, x: 6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 p-3 overflow-y-auto space-y-2.5 text-xs bg-canvas"
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-display font-bold text-ink-muted uppercase tracking-wider">
                Room Lobby ({participants.length})
              </span>
              {hasPendingRequests && (
                <span className="text-[10px] font-mono font-semibold text-coral flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-coral" />
                  {activePendingRequests.length} waiting
                </span>
              )}
            </div>

            {/* Personal Buzz Preference Toggle (ON by default) */}
            {currentUser && onSetAllowBuzz && (
              <div className="p-2.5 rounded-xl bg-surface border border-border flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                      currentUser.allowBuzz !== false
                        ? 'bg-coral/12 border-coral/30 text-coral'
                        : 'bg-surface-elevated border-border text-ink-muted'
                    }`}
                  >
                    <Vibrate className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-ink truncate">
                      Allow Buzzes
                    </div>
                    <div className="text-[10px] text-ink-subtle truncate">
                      {currentUser.allowBuzz !== false
                        ? 'Others can buzz & vibrate your phone'
                        : 'Buzz notifications disabled for you'}
                    </div>
                  </div>
                </div>

                <button
                  id="toggle-allow-buzz-btn"
                  type="button"
                  role="switch"
                  aria-checked={currentUser.allowBuzz !== false}
                  onClick={() => onSetAllowBuzz(currentUser.allowBuzz === false)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 ${
                    currentUser.allowBuzz !== false
                      ? 'bg-coral border-coral'
                      : 'bg-surface-elevated border-border'
                  }`}
                  title={
                    currentUser.allowBuzz !== false
                      ? 'Disable buzz notifications from other users'
                      : 'Allow other users to buzz you'
                  }
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      currentUser.allowBuzz !== false ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Pending Join Requests */}
            <AnimatePresence initial={false}>
              {hasPendingRequests && onRespondJoinRequest && (
                <motion.div
                  key="lobby-pending-requests"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-2"
                >
                  {activePendingRequests.map((req) => (
                    <motion.div
                      key={req.id}
                      layout
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="studio-card p-2.5 rounded-xl border-coral/40 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-surface-elevated border border-coral/30 flex items-center justify-center shrink-0">
                            <AvatarIcon name={req.avatar} className="text-lg" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-ink truncate">
                              {req.name}
                            </div>
                            <div className="text-[10px] text-coral font-medium">
                              Requesting to join room
                            </div>
                          </div>
                        </div>

                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-coral/12 text-coral shrink-0">
                          Waiting
                        </span>
                      </div>

                      <div className="pt-2 border-t border-border flex items-center gap-2">
                        <button
                          id={`approve-request-${req.id}`}
                          type="button"
                          onClick={() => onRespondJoinRequest(req.id, true)}
                          className="flex-1 py-1.5 px-3 rounded-lg bg-coral hover:bg-coral-hover active:scale-95 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                          title={`Allow ${req.name} to join`}
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Allow User</span>
                        </button>

                        <button
                          id={`decline-request-${req.id}`}
                          type="button"
                          onClick={() => onRespondJoinRequest(req.id, false)}
                          className="py-1.5 px-3 rounded-lg bg-surface-elevated hover:border-ink/25 border border-border text-ink-muted hover:text-ink text-[11px] font-semibold flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer"
                          title={`Decline ${req.name}`}
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>Decline</span>
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            {isCurrentUserAdmin && (
              <div className="p-2.5 rounded-xl bg-surface-elevated/70 border border-border text-[11px] text-ink-muted leading-relaxed">
                Assign or revoke admin access for members in the lobby. The room creator&apos;s rights are permanently locked.
              </div>
            )}

            {participants.map((p) => {
              const isMe = p.id === currentUser?.id;
              const isCreator = Boolean(p.isCreator);
              const isAdmin = Boolean(p.isAdmin || p.isHost);

              return (
                <div
                  key={p.id}
                  className="p-2.5 rounded-xl bg-surface border border-border space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-surface-elevated border border-border flex items-center justify-center shrink-0">
                        <AvatarIcon name={p.avatar} className="text-lg" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-ink flex items-center gap-1.5 truncate">
                          <span className="truncate">{p.name}</span>
                          {isMe && (
                            <span className="text-[10px] text-ink-subtle font-normal">(You)</span>
                          )}
                        </div>
                        <div className="text-[10px] text-ink-muted flex items-center gap-2 mt-0.5 flex-wrap">
                          {isCreator ? (
                            <span className="text-ink bg-surface-elevated border border-border px-1.5 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                              <Crown className="w-2.5 h-2.5 text-coral" /> Creator
                            </span>
                          ) : isAdmin ? (
                            <span className="text-white bg-coral px-1.5 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                              <ShieldCheck className="w-2.5 h-2.5" /> Admin
                            </span>
                          ) : (
                            <span className="text-ink-subtle">Member</span>
                          )}
                          {p.isScreenSharing && (
                            <span className="text-coral font-medium flex items-center gap-1">
                              <ScreenShare className="w-3 h-3" /> Sharing
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-elevated border border-border text-ink-muted shrink-0 tabular-nums">
                      {p.latencyMs ? `${p.latencyMs}ms` : 'active'}
                    </span>
                  </div>

                  {/* Speaking status indicator badge */}
                  <div className="flex items-center gap-1.5 pt-0.5 text-[11px] text-ink-muted">
                    {p.canSpeak ? (
                      <span className="text-emerald font-semibold inline-flex items-center gap-1">
                        <Mic className="w-3 h-3" /> {p.isMicMuted ? 'Mic Muted' : 'Speaking Active'}
                      </span>
                    ) : (
                      <span className="text-ink-subtle inline-flex items-center gap-1">
                        <MicOff className="w-3 h-3" /> Muted / No Mic Access
                      </span>
                    )}
                  </div>

                  {/* Participant Controls: Speaking, Mute, Admin, Buzz, Kick */}
                  {!isMe && (isCurrentUserAdmin || onBuzzUser) && (
                    <div className="pt-2 border-t border-border space-y-2">
                      {isCurrentUserAdmin && (
                        <div className="flex items-center gap-2">
                          {onSetSpeakingAccess && (
                            <button
                              type="button"
                              onClick={() => onSetSpeakingAccess(p.id, !p.canSpeak)}
                              className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer border ${
                                p.canSpeak
                                  ? 'bg-surface-elevated hover:border-coral/40 border-border text-ink'
                                  : 'bg-canvas hover:bg-surface-elevated border-border text-ink-muted hover:text-ink'
                              }`}
                              title={p.canSpeak ? 'Revoke speaking access' : 'Allow speaking in room'}
                            >
                              <Mic className={`w-3.5 h-3.5 ${p.canSpeak ? 'text-coral' : 'text-ink-subtle'}`} />
                              <span>{p.canSpeak ? 'Speaking Allowed' : 'Allow Speaking'}</span>
                            </button>
                          )}

                          {onSetMicMute && (currentUser?.isCreator || (!isAdmin && !isCreator)) && (
                            <button
                              type="button"
                              disabled={Boolean(p.isMicMuted)}
                              onClick={() => {
                                if (!p.isMicMuted) {
                                  onSetMicMute(p.id, true);
                                }
                              }}
                              className={`py-1.5 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-all border ${
                                p.isMicMuted
                                  ? 'bg-surface-elevated border-border text-ink-subtle opacity-60 cursor-not-allowed'
                                  : 'bg-coral/12 border-coral text-coral hover:bg-coral/20 active:scale-95 cursor-pointer'
                              }`}
                              title={p.isMicMuted ? 'Participant mic is muted (only they can unmute)' : 'Mute participant mic'}
                            >
                              {p.isMicMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                              <span>{p.isMicMuted ? 'Muted' : 'Mute'}</span>
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        {isCurrentUserAdmin && !isCreator && onSetAdminAccess && (
                          <button
                            id={`lobby-toggle-admin-${p.id}`}
                            onClick={() => onSetAdminAccess(p.id, !isAdmin)}
                            className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                              isAdmin
                                ? 'bg-surface-elevated hover:border-ink/25 border border-border text-ink'
                                : 'bg-coral hover:bg-coral-hover text-white'
                            }`}
                          >
                            {isAdmin ? (
                              <>
                                <ShieldOff className="w-3.5 h-3.5" />
                                <span>Revoke Admin</span>
                              </>
                            ) : (
                              <>
                                <ShieldPlus className="w-3.5 h-3.5" />
                                <span>Assign Admin</span>
                              </>
                            )}
                          </button>
                        )}

                        {onBuzzUser && (
                          <button
                            id={`lobby-buzz-user-${p.id}`}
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
                            className={`py-1.5 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all border ${
                              !(isCurrentUserAdmin && !isCreator) ? 'flex-1' : ''
                            } ${
                              p.allowBuzz === false
                                ? 'bg-surface-elevated border-border text-ink-subtle opacity-55 cursor-not-allowed'
                                : buzzedUserIds[p.id]
                                ? 'bg-coral text-white border-coral'
                                : 'bg-canvas hover:bg-coral/12 border-border hover:border-coral/40 text-ink hover:text-coral active:scale-95 cursor-pointer'
                            }`}
                            title={
                              p.allowBuzz === false
                                ? `${p.name} turned off buzz notifications`
                                : `Buzz ${p.name}`
                            }
                          >
                            <Vibrate className={`w-3.5 h-3.5 ${buzzedUserIds[p.id] ? 'animate-bounce' : ''}`} />
                            <span>
                              {p.allowBuzz === false
                                ? 'Buzz Off'
                                : buzzedUserIds[p.id]
                                ? 'Buzzed!'
                                : 'Buzz'}
                            </span>
                          </button>
                        )}

                        {isCurrentUserAdmin && !isCreator && onKickParticipant && (
                          <button
                            onClick={() =>
                              onKickParticipant(p.id, p.name, `Removed by room admin`)
                            }
                            className="p-1.5 rounded-lg bg-canvas hover:bg-surface-elevated border border-border text-ink-muted hover:text-coral transition-colors cursor-pointer"
                            title={`Remove ${p.name} from room`}
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {isCurrentUserAdmin && isCreator && (
                        <div
                          className="flex items-center gap-1.5 text-[10px] text-ink-subtle font-medium pt-0.5"
                          title="Only the room creator holds permanent admin protection"
                        >
                          <Lock className="w-3 h-3" />
                          <span>Creator admin access is protected</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
};
