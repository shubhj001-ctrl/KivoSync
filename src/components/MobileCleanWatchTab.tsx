import React, { useState } from 'react';
import {
  MessageSquare,
  Film,
  Users,
  Copy,
  Check,
  Crown,
  Activity,
  Sparkles,
} from 'lucide-react';

interface MobileCleanWatchTabProps {
  videoTitle: string;
  isPlaying: boolean;
  isHost: boolean;
  hostName: string;
  onSendReaction: (emoji: string) => void;
  onOpenChat: () => void;
  unreadMessagesCount: number;
  onOpenWatchlist: () => void;
  onOpenWatchers: () => void;
  participantsCount: number;
  roomId: string;
  latencyMs: number;
  onOpenHealthMonitor: () => void;
  mode: 'youtube' | 'screen';
}

const REACTION_EMOJIS = ['❤️', '🔥', '😂', '🍿', '👏', '🎉', '😮', '⚡'];

export const MobileCleanWatchTab: React.FC<MobileCleanWatchTabProps> = ({
  videoTitle,
  isPlaying,
  isHost,
  hostName,
  onSendReaction,
  onOpenChat,
  unreadMessagesCount,
  onOpenWatchlist,
  onOpenWatchers,
  participantsCount,
  roomId,
  latencyMs,
  onOpenHealthMonitor,
  mode,
}) => {
  const [copied, setCopied] = useState(false);
  const [lastClickedEmoji, setLastClickedEmoji] = useState<string | null>(null);

  const handleCopyLink = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    navigator.clipboard.writeText(url.toString());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleEmojiClick = (emoji: string) => {
    onSendReaction(emoji);
    setLastClickedEmoji(emoji);
    setTimeout(() => setLastClickedEmoji(null), 400);
  };

  return (
    <div className="flex-1 p-3.5 overflow-y-auto space-y-3 min-h-0 text-xs text-ink bg-canvas">
      {/* Primary Video / Broadcast Information Card */}
      <div className="p-3.5 rounded-xl bg-surface border border-border space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-block rounded-full h-2 w-2 ${
                isPlaying ? 'bg-emerald' : 'bg-ink-subtle'
              }`}
            />
            <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-ink-muted">
              {isPlaying ? 'Playing in Sync' : 'Playback Paused'}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={onOpenHealthMonitor}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-surface-elevated border border-border text-[10px] font-mono tabular-nums text-ink hover:border-ink/25 transition-colors cursor-pointer"
            >
              <Activity className="w-3 h-3 text-coral" />
              <span>{latencyMs ? `${latencyMs}ms` : 'Sync 0ms'}</span>
            </button>
          </div>
        </div>

        <h3 className="font-display font-semibold text-ink text-sm leading-snug line-clamp-2">
          {videoTitle || (mode === 'youtube' ? 'YouTube Stream' : 'Live Screen Share')}
        </h3>

        <div className="flex items-center justify-between pt-2 border-t border-border text-[11px] text-ink-muted">
          <div className="flex items-center gap-1.5 truncate">
            <Crown className="w-3.5 h-3.5 text-coral shrink-0" />
            <span className="truncate">
              Host: <strong className="text-ink">{hostName}</strong>
            </span>
          </div>

          <span className="text-ink-subtle shrink-0">
            {isHost ? 'You control playback' : 'Synced with host'}
          </span>
        </div>
      </div>

      {/* Quick Tap Reaction Emojis - Real native Unicode emojis */}
      <div className="p-3 rounded-xl bg-surface border border-border space-y-2">
        <div className="flex items-center justify-between text-[11px] px-0.5">
          <span className="font-semibold text-ink flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-coral" />
            <span>Tap to React on Screen</span>
          </span>
          <span className="text-ink-subtle text-[10px]">Floats for everyone</span>
        </div>

        <div className="grid grid-cols-8 gap-1 pt-0.5">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => handleEmojiClick(emoji)}
              className={`h-9 rounded-lg flex items-center justify-center text-lg transition-transform active:scale-125 cursor-pointer bg-canvas hover:bg-surface-elevated border border-border ${
                lastClickedEmoji === emoji ? 'scale-125 border-coral bg-coral/12' : ''
              }`}
              title={`Send ${emoji} reaction`}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Access Action Grid */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={onOpenChat}
          className="p-3 rounded-xl bg-surface hover:bg-surface-elevated border border-border transition-all active:scale-[0.98] text-left flex items-center justify-between cursor-pointer group"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-coral/12 border border-coral/25 text-coral flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div>
              <div className="font-semibold text-ink text-xs">Live Chat</div>
              <div className="text-[10px] text-ink-subtle">Join discussion</div>
            </div>
          </div>
          {unreadMessagesCount > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-coral text-white font-mono font-bold text-[10px] tabular-nums">
              +{unreadMessagesCount}
            </span>
          )}
        </button>

        <button
          onClick={onOpenWatchlist}
          className="p-3 rounded-xl bg-surface hover:bg-surface-elevated border border-border transition-all active:scale-[0.98] text-left flex items-center gap-2.5 cursor-pointer group"
        >
          <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border text-ink-muted flex items-center justify-center shrink-0">
            <Film className="w-4 h-4" />
          </div>
          <div>
            <div className="font-semibold text-ink text-xs">What to Watch</div>
            <div className="text-[10px] text-ink-subtle">Queue next video</div>
          </div>
        </button>

        <button
          onClick={onOpenWatchers}
          className="p-3 rounded-xl bg-surface hover:bg-surface-elevated border border-border transition-all active:scale-[0.98] text-left flex items-center gap-2.5 cursor-pointer group"
        >
          <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border text-ink flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <div className="font-semibold text-ink text-xs">Watchers</div>
            <div className="text-[10px] text-ink-subtle font-mono tabular-nums">{participantsCount} connected</div>
          </div>
        </button>

        <button
          onClick={handleCopyLink}
          className="p-3 rounded-xl bg-surface hover:bg-surface-elevated border border-border transition-all active:scale-[0.98] text-left flex items-center gap-2.5 cursor-pointer group"
        >
          <div className="w-8 h-8 rounded-lg bg-coral/12 border border-coral/25 text-coral flex items-center justify-center shrink-0">
            {copied ? <Check className="w-4 h-4 text-emerald" /> : <Copy className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-ink text-xs truncate font-mono tabular-nums">
              {copied ? 'Copied Link!' : `Invite #${roomId}`}
            </div>
            <div className="text-[10px] text-ink-subtle">Tap to copy link</div>
          </div>
        </button>
      </div>
    </div>
  );
};
