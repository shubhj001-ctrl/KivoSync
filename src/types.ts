export type RoomMode = 'youtube' | 'music' | 'web';

export type RoomPurpose = 'music' | 'video';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

export type VideoPlayerState = 'unstarted' | 'playing' | 'paused' | 'buffering' | 'ended';

export interface MusicTrack {
  id: string; // YouTube videoId
  title: string;
  artist: string;
  thumbnail: string;
  duration?: string;
  genre?: string;
}

export interface MusicHistoryItem extends MusicTrack {
  playedAt: number;
  playedBy?: string;
}

export interface SuggestedMusicTrack extends MusicTrack {
  reason: string;
}

export interface Participant {
  id: string;
  name: string;
  avatar: string;
  color: string;
  isHost: boolean;
  isAdmin?: boolean;
  isCreator?: boolean;
  isScreenSharing?: boolean;
  isAudioMuted: boolean;
  canSpeak?: boolean;
  isMicMuted?: boolean;
  allowBuzz?: boolean;
  joinedAt: number;
  latencyMs: number;
  googleEmail?: string;
  googlePicture?: string;
  tokenExpiresAt?: number;
  lastActiveAt?: number;
}

export interface GoogleUser {
  id: string;
  name: string;
  email: string;
  picture?: string;
  token: string;
  tokenExpiresAt: number;
  refreshToken: string;
  lastRefreshedAt: number;
}

export interface YouTubeState {
  videoId: string;
  videoTitle: string;
  videoAuthor?: string;
  state: VideoPlayerState;
  currentTime: number; // in seconds
  lastUpdated: number; // timestamp in ms (normalized to local clock on clients)
  playbackRate: number;
  syncVersion?: number;
  updatedBy?: string;
  lastAction?: 'play' | 'pause' | 'seek' | 'change_video' | 'rate' | 'heartbeat';
  activeControllerId?: string;
}

export interface WebBookmark {
  id: string;
  name: string;
  url: string;
  addedAt: number;
  addedBy: string;
  icon?: string;
}

export interface WebBrowseState {
  url: string;
  title?: string;
  useProxy: boolean;
  lastUpdated: number;
  updatedBy?: string;
  reloadCounter?: number;
  bookmarks?: WebBookmark[];
}

export interface WebInteractionAction {
  kind: 'click' | 'input' | 'scroll' | 'keydown' | 'media';
  selector?: string;
  pathSelector?: string;
  tagName?: string;
  textHint?: string;
  relViewportX?: number;
  relViewportY?: number;
  value?: string;
  checked?: boolean;
  scrollX?: number;
  scrollY?: number;
  key?: string;
  code?: string;
  mediaIndex?: number;
  paused?: boolean;
  currentTime?: number;
  playbackRate?: number;
}

export interface WebInteractionPacket {
  id: string;
  fromUserId: string;
  action: WebInteractionAction;
  timestamp: number;
}

export interface ScreenShareState {
  sharingPeerId: string | null;
  sharingPeerName: string | null;
  hasAudio: boolean;
  motionPreset: 'cinema' | 'smooth' | 'balanced';
  startedAt?: number;
}

export type RoomMoodId =
  | 'kivo-neon'
  | 'midnight-cinema'
  | 'sunset-chill'
  | 'aurora-mint'
  | 'cherry-pop';

export interface ChatReplyRef {
  id: string;
  senderName: string;
  content: string;
}

export interface ChatAttachment {
  kind: 'sticker' | 'gif';
  id: string;
  label: string;
  subtitle?: string;
}

export interface PollOption {
  id: string;
  text: string;
  voterIds: string[];
}

export interface RoomPoll {
  id: string;
  question: string;
  options: PollOption[];
  createdBy: string;
  createdByName: string;
  createdAt: number;
  isClosed: boolean;
}

export interface TypingUser {
  userId: string;
  userName: string;
  expiresAt: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  content: string;
  timestamp: number;
  type: 'chat' | 'system' | 'action' | 'poll';
  replyTo?: ChatReplyRef;
  attachment?: ChatAttachment;
  pollId?: string;
}

export interface RoomState {
  roomId: string;
  mode: RoomMode;
  purpose: RoomPurpose;
  moodTheme?: RoomMoodId;
  hostId: string;
  creatorId?: string;
  adminIds?: string[];
  participants: Participant[];
  youtube: YouTubeState;
  webBrowse?: WebBrowseState;
  musicQueue?: MusicTrack[];
  musicHistory?: MusicHistoryItem[];
  screenShare?: ScreenShareState;
  polls?: RoomPoll[];
  createdAt: number;
  lastActiveAt?: number;
  expiresAt?: number;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
  x: number; // percentage
}

export interface HealthCongestionAlert {
  id: string;
  participantId: string;
  participantName: string;
  participantAvatar: string;
  latencyMs: number;
  thresholdMs: number;
  detectedAt: number;
}

export interface JitterBufferStats {
  currentTargetMs: number;
  measuredJitterMs: number;
  packetLossPercent: number;
  mode: 'adaptive' | 'ultra-low' | 'stable';
  qualityStatus: 'optimal' | 'good' | 'degraded' | 'poor';
}

export interface JoinRequest {
  id: string;
  name: string;
  avatar: string;
  requestedAt: number;
}

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
    google?: any;
  }
}
