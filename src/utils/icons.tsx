import React from 'react';

export const AVATAR_OPTIONS = [
  '🎧',
  '🎬',
  '🎵',
  '😎',
  '🦊',
  '🐼',
  '🦋',
  '🌟',
  '🚀',
  '☕',
  '🎮',
  '🌈',
] as const;

export type AvatarKey = (typeof AVATAR_OPTIONS)[number];

const LEGACY_AVATAR_MAP: Record<string, string> = {
  headphones: '🎧',
  film: '🎬',
  disc: '🎵',
  compass: '🧭',
  radio: '📻',
  tv: '📺',
  music: '🎵',
  globe: '🌍',
  star: '🌟',
  sparkles: '✨',
  gamepad: '🎮',
  coffee: '☕',
};

export function resolveAvatarEmoji(name?: string): string {
  if (!name) return '🎧';
  if (LEGACY_AVATAR_MAP[name]) return LEGACY_AVATAR_MAP[name];
  return name;
}

export const AvatarIcon: React.FC<{ name?: string; className?: string }> = ({
  name,
  className = '',
}) => {
  const emoji = resolveAvatarEmoji(name);
  return (
    <span
      role="img"
      aria-label="avatar"
      className={`inline-flex items-center justify-center leading-none select-none ${
        className.includes('text-') ? '' : 'text-base'
      } ${className}`}
    >
      {emoji}
    </span>
  );
};

export const BOOKMARK_ICON_OPTIONS = [
  '⭐',
  '📚',
  '🧭',
  '📰',
  '🎮',
  '🗺️',
  '💻',
  '🌐',
  '🎬',
  '🎵',
  '✨',
  '🔖',
] as const;

export type BookmarkIconKey = (typeof BOOKMARK_ICON_OPTIONS)[number];

const LEGACY_BOOKMARK_MAP: Record<string, string> = {
  star: '⭐',
  book: '📚',
  compass: '🧭',
  newspaper: '📰',
  gamepad: '🎮',
  map: '🗺️',
  'file-code': '💻',
  globe: '🌐',
  film: '🎬',
  music: '🎵',
  sparkles: '✨',
  bookmark: '🔖',
};

export const BookmarkIcon: React.FC<{ name?: string; className?: string }> = ({
  name,
  className = '',
}) => {
  const emoji = (name && LEGACY_BOOKMARK_MAP[name]) || name || '🔖';
  return (
    <span
      role="img"
      aria-label="bookmark"
      className={`inline-flex items-center justify-center leading-none select-none ${
        className.includes('text-') ? '' : 'text-sm'
      } ${className}`}
    >
      {emoji}
    </span>
  );
};

export const REACTION_OPTIONS = [
  { key: '❤️', label: 'Love' },
  { key: '🔥', label: 'Fire' },
  { key: '😂', label: 'Laugh' },
  { key: '👏', label: 'Clap' },
  { key: '🎉', label: 'Party' },
  { key: '🎵', label: 'Music' },
  { key: '😮', label: 'Wow' },
  { key: '✨', label: 'Sparkle' },
] as const;

export type ReactionKey = (typeof REACTION_OPTIONS)[number]['key'];

const LEGACY_REACTION_MAP: Record<string, string> = {
  heart: '❤️',
  'thumbs-up': '👍',
  flame: '🔥',
  sparkles: '✨',
  music: '🎵',
  film: '🎬',
  smile: '😂',
  zap: '⚡',
};

export const ReactionIcon: React.FC<{ name?: string; className?: string }> = ({
  name,
  className = '',
}) => {
  const emoji = (name && LEGACY_REACTION_MAP[name]) || name || '❤️';
  return (
    <span
      role="img"
      aria-label="reaction"
      className={`inline-flex items-center justify-center leading-none select-none ${
        className.includes('text-') ? '' : 'text-lg'
      } ${className}`}
    >
      {emoji}
    </span>
  );
};
