import type { RoomMoodId } from '../types';

export interface RoomMoodOption {
  id: RoomMoodId;
  name: string;
  tagline: string;
  swatchClass: string;
  ringClass: string;
}

export const ROOM_MOOD_THEMES: RoomMoodOption[] = [
  {
    id: 'kivo-neon',
    name: 'Studio Noir',
    tagline: 'Obsidian carbon & vermilion signal',
    swatchClass: 'bg-[#FF5533]',
    ringClass: 'ring-[#FF5533]',
  },
  {
    id: 'midnight-cinema',
    name: 'Cinema Slate',
    tagline: 'Theater slate & crisp azure',
    swatchClass: 'bg-[#38BDF8]',
    ringClass: 'ring-[#38BDF8]',
  },
  {
    id: 'sunset-chill',
    name: 'Warm Analog',
    tagline: 'Studio amber & toasted copper',
    swatchClass: 'bg-[#F59E0B]',
    ringClass: 'ring-[#F59E0B]',
  },
  {
    id: 'aurora-mint',
    name: 'Jade Console',
    tagline: 'Mastering emerald & smoked teal',
    swatchClass: 'bg-[#10B981]',
    ringClass: 'ring-[#10B981]',
  },
  {
    id: 'cherry-pop',
    name: 'Crimson Reel',
    tagline: 'Velvet noir & ruby rose',
    swatchClass: 'bg-[#F43F5E]',
    ringClass: 'ring-[#F43F5E]',
  },
];

export interface StickerItem {
  id: string;
  label: string;
  emoji: string;
  bgClass: string;
  animClass: string;
}

export const CHAT_STICKER_PACK: StickerItem[] = [
  {
    id: 'stk-popcorn',
    label: 'Popcorn Ready',
    emoji: '🍿',
    bgClass: 'bg-surface-elevated border-border',
    animClass: 'animate-bounce',
  },
  {
    id: 'stk-hype',
    label: 'Pure Hype',
    emoji: '🔥',
    bgClass: 'bg-surface-elevated border-border',
    animClass: 'animate-pulse',
  },
  {
    id: 'stk-heart-eyes',
    label: 'Love This',
    emoji: '😍',
    bgClass: 'bg-surface-elevated border-border',
    animClass: 'animate-bounce',
  },
  {
    id: 'stk-mindblown',
    label: 'Mind Blown',
    emoji: '🤯',
    bgClass: 'bg-surface-elevated border-border',
    animClass: 'animate-pulse',
  },
  {
    id: 'stk-laugh',
    label: 'Dying Laughing',
    emoji: '🤣',
    bgClass: 'bg-surface-elevated border-border',
    animClass: 'animate-bounce',
  },
  {
    id: 'stk-vibe',
    label: 'Music Vibe',
    emoji: '🎧',
    bgClass: 'bg-surface-elevated border-border',
    animClass: 'animate-pulse',
  },
  {
    id: 'stk-cheers',
    label: 'Cheers!',
    emoji: '🥂',
    bgClass: 'bg-surface-elevated border-border',
    animClass: 'animate-bounce',
  },
  {
    id: 'stk-hug',
    label: 'Group Hug',
    emoji: '🫂',
    bgClass: 'bg-surface-elevated border-border',
    animClass: 'animate-pulse',
  },
];

export interface AnimatedGifCardItem {
  id: string;
  label: string;
  subtitle: string;
  badge: string;
  gradientClass: string;
  accentEmoji: string;
}

export const CHAT_GIF_CARDS: AnimatedGifCardItem[] = [
  {
    id: 'gif-plot-twist',
    label: 'PLOT TWIST!',
    subtitle: 'Did not see that coming',
    badge: 'GIF',
    gradientClass: 'bg-[#18181D] border border-coral/35',
    accentEmoji: '😱',
  },
  {
    id: 'gif-banger',
    label: 'CERTIFIED BANGER',
    subtitle: 'Turn the volume up',
    badge: 'GIF',
    gradientClass: 'bg-[#121822] border border-sky-400/35',
    accentEmoji: '🔊',
  },
  {
    id: 'gif-no-spoilers',
    label: 'NO SPOILERS!',
    subtitle: 'Eyes on screen',
    badge: 'GIF',
    gradientClass: 'bg-[#1D1216] border border-rose-400/35',
    accentEmoji: '🤫',
  },
  {
    id: 'gif-chefs-kiss',
    label: "CHEF'S KISS",
    subtitle: '10/10 perfection',
    badge: 'GIF',
    gradientClass: 'bg-[#1B160F] border border-amber-400/35',
    accentEmoji: '🤌',
  },
  {
    id: 'gif-cozy-vibes',
    label: 'COZY NIGHT IN',
    subtitle: 'Best watch party crew',
    badge: 'GIF',
    gradientClass: 'bg-[#0F1A16] border border-emerald-400/35',
    accentEmoji: '✨',
  },
  {
    id: 'gif-replay',
    label: 'RUN IT BACK!',
    subtitle: 'Watch that moment again',
    badge: 'GIF',
    gradientClass: 'bg-[#17161E] border border-white/15',
    accentEmoji: '⏪',
  },
];
