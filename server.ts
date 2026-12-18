import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import type { 
  RoomState, 
  Participant, 
  YouTubeState, 
  WebBrowseState,
  ScreenShareState, 
  ChatMessage, 
  RoomMode,
  RoomPurpose,
  MusicTrack,
  MusicHistoryItem,
  RoomMoodId,
  RoomPoll,
  ChatReplyRef,
  ChatAttachment
} from './src/types.js';
import { searchMusicCatalog, CURATED_MUSIC_CATALOG } from './src/data/musicDatabase.js';
import { searchGlobalYouTube, searchYouTubeVideos } from './src/services/youtubeSearch.js';
import { getSimilarSongSuggestions, GeminiSuggestionError } from './src/services/geminiMusicSuggestions.js';

interface PendingJoinRequest {
  id: string;
  name: string;
  avatar: string;
  ws: WebSocket;
  requestedAt: number;
  googleEmail?: string;
  googlePicture?: string;
  tokenExpiresAt?: number;
}

interface AuthorizedMember {
  userId: string;
  name: string;
  avatar: string;
  isHost: boolean;
  isAdmin: boolean;
  isCreator: boolean;
  googleEmail?: string;
  googlePicture?: string;
  joinedAt: number;
  lastSeenAt: number;
}

interface Room {
  roomId: string;
  mode: RoomMode;
  purpose: RoomPurpose;
  moodTheme: RoomMoodId;
  hostId: string;
  creatorId: string;
  adminIds: Set<string>;
  participants: Map<string, { ws: WebSocket; participant: Participant }>;
  authorizedMembers: Map<string, AuthorizedMember>;
  pendingRequests: Map<string, PendingJoinRequest>;
  disconnectTimers: Map<string, NodeJS.Timeout>;
  youtube: YouTubeState;
  webBrowse: WebBrowseState;
  musicQueue: MusicTrack[];
  musicHistory: MusicHistoryItem[];
  screenShare: ScreenShareState;
  polls: RoomPoll[];
  messages: ChatMessage[];
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
  lastControllerId: string;
  lastControlActionAt: number;
  syncInterval?: NodeJS.Timeout;
}

interface UserSession {
  id: string;
  name: string;
  email: string;
  picture?: string;
  token: string;
  refreshToken: string;
  tokenExpiresAt: number;
  createdAt: number;
  lastRefreshedAt: number;
}

const userSessions = new Map<string, UserSession>();
const THREE_HOURS_MS = 3 * 60 * 60 * 1000; // 3 hours in milliseconds (10,800,000 ms)
const rooms = new Map<string, Room>();

const AVATARS = ['🎧', '🎬', '🎵', '😎', '🦊', '🐼', '🦋', '🌟', '🚀', '☕', '🎮', '🌈'];
const COLORS = [
  '#F37330', '#5E82A6', '#4E9A87', '#D96024',
  '#6F8EAE', '#5A9E8D', '#E07A3F', '#4B6B8A'
];

function getAuthoritativeYouTubeTime(yt: YouTubeState): number {
  if (yt.state !== 'playing') {
    return yt.currentTime;
  }
  const elapsedSec = (Date.now() - yt.lastUpdated) / 1000;
  return Math.max(0, yt.currentTime + elapsedSec * yt.playbackRate);
}

function broadcastToRoom(room: Room, message: any, excludeWs?: WebSocket) {
  const payload = JSON.stringify(message);
  for (const client of room.participants.values()) {
    if (client.ws.readyState === WebSocket.OPEN && client.ws !== excludeWs) {
      try {
        client.ws.send(payload);
      } catch (err) {
        console.error('Error sending message to client:', err);
      }
    }
  }
}

function isUserAdmin(room: Room, userId: string | null | undefined): boolean {
  if (!userId) return false;
  return room.creatorId === userId || room.adminIds.has(userId) || room.hostId === userId;
}

function hasActiveAdmin(room: Room): boolean {
  for (const client of room.participants.values()) {
    if (isUserAdmin(room, client.participant.id)) {
      return true;
    }
  }
  return false;
}

function syncParticipantRoles(room: Room) {
  if (room.creatorId) {
    room.adminIds.add(room.creatorId);
  }
  for (const client of room.participants.values()) {
    const uid = client.participant.id;
    const creator = Boolean(room.creatorId && uid === room.creatorId);
    const admin = creator || room.adminIds.has(uid);
    client.participant.isCreator = creator;
    client.participant.isAdmin = admin;
    client.participant.isHost = admin;

    const authRec = room.authorizedMembers.get(uid);
    if (authRec) {
      authRec.isCreator = creator;
      authRec.isAdmin = admin;
      authRec.isHost = admin;
    }
  }
  if (room.creatorId && room.participants.has(room.creatorId)) {
    room.hostId = room.creatorId;
  } else if (!room.hostId || !isUserAdmin(room, room.hostId) || !room.participants.has(room.hostId)) {
    const activeAdmin = Array.from(room.participants.values()).find(c => isUserAdmin(room, c.participant.id));
    if (activeAdmin) {
      room.hostId = activeAdmin.participant.id;
    }
  }
}

function notifyAllAdmins(room: Room, message: any) {
  const payload = JSON.stringify(message);
  for (const client of room.participants.values()) {
    if (isUserAdmin(room, client.participant.id) && client.ws.readyState === WebSocket.OPEN) {
      try {
        client.ws.send(payload);
      } catch (err) {
        console.error('Error sending message to admin:', err);
      }
    }
  }
}

function getPendingRequestsPayload(room: Room) {
  return Array.from(room.pendingRequests.values()).map(r => ({
    id: r.id,
    name: r.name,
    avatar: r.avatar,
    requestedAt: r.requestedAt,
  }));
}

function getActiveControllerId(room: Room): string {
  if (
    room.lastControllerId &&
    room.participants.has(room.lastControllerId) &&
    isUserAdmin(room, room.lastControllerId)
  ) {
    return room.lastControllerId;
  }
  return room.hostId;
}

function getRoomSnapshot(room: Room): RoomState {
  const now = Date.now();
  if (room.youtube.state === 'playing') {
    room.youtube.currentTime = getAuthoritativeYouTubeTime(room.youtube);
    room.youtube.lastUpdated = now;
  }
  syncParticipantRoles(room);
  room.youtube.activeControllerId = getActiveControllerId(room);
  return {
    roomId: room.roomId,
    mode: room.mode,
    purpose: room.purpose,
    moodTheme: room.moodTheme,
    hostId: room.hostId,
    creatorId: room.creatorId,
    adminIds: Array.from(room.adminIds),
    participants: Array.from(room.participants.values()).map(p => p.participant),
    youtube: {
      ...room.youtube,
    },
    webBrowse: room.webBrowse,
    musicQueue: room.musicQueue,
    musicHistory: room.musicHistory,
    screenShare: room.screenShare,
    polls: room.polls,
    createdAt: room.createdAt,
    lastActiveAt: room.lastActiveAt,
    expiresAt: room.expiresAt,
  };
}

function getOrCreateRoom(roomId: string, purpose: RoomPurpose = 'video'): Room {
  let room = rooms.get(roomId);
  const now = Date.now();
  if (!room) {
    const isMusic = purpose === 'music';
    const newRoom: Room = {
      roomId,
      mode: isMusic ? 'music' : 'youtube',
      purpose,
      moodTheme: 'kivo-neon',
      hostId: '',
      creatorId: '',
      adminIds: new Set<string>(),
      participants: new Map(),
      authorizedMembers: new Map(),
      pendingRequests: new Map(),
      disconnectTimers: new Map(),
      youtube: {
        videoId: isMusic ? '' : 'dQw4w9WgXcQ', // music lounge starts clean; video room has default sample
        videoTitle: isMusic ? '' : 'Never Gonna Give You Up',
        videoAuthor: isMusic ? '' : 'Rick Astley',
        state: 'paused',
        currentTime: 0,
        lastUpdated: now,
        playbackRate: 1,
        syncVersion: 0,
        activeControllerId: '',
      },
      musicQueue: [],
      musicHistory: [],
      webBrowse: {
        url: 'https://www.bing.com/?setlang=en',
        title: 'Bing Search',
        useProxy: true,
        lastUpdated: now,
        reloadCounter: 0,
        bookmarks: [
          { id: 'bm-bing', name: 'Bing Search', url: 'https://www.bing.com/?setlang=en', addedAt: now, addedBy: 'System', icon: '🔍' },
          { id: 'bm-wiki', name: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Main_Page', addedAt: now, addedBy: 'System', icon: '📚' },
          { id: 'bm-nasa', name: 'NASA APOD', url: 'https://apod.nasa.gov/apod/astropix.html', addedAt: now, addedBy: 'System', icon: '🧭' },
          { id: 'bm-hn', name: 'Hacker News', url: 'https://news.ycombinator.com', addedAt: now, addedBy: 'System', icon: '📰' },
          { id: 'bm-2048', name: '2048 Game', url: 'https://play2048.co', addedAt: now, addedBy: 'System', icon: '🎮' },
        ],
      },
      screenShare: {
        sharingPeerId: null,
        sharingPeerName: null,
        hasAudio: true,
        motionPreset: 'cinema',
      },
      polls: [],
      messages: [
        {
          id: 'welcome-msg',
          senderId: 'system',
          senderName: 'Room System',
          senderColor: '#F37330',
          content: 'Welcome to the synchronized room. Enjoy low-latency playback together.',
          timestamp: now,
          type: 'system',
        },
      ],
      createdAt: now,
      lastActiveAt: now,
      expiresAt: now + THREE_HOURS_MS,
      lastControllerId: '',
      lastControlActionAt: 0,
    };

    // Heartbeat sync interval to maintain perfect room consistency across devices
    newRoom.syncInterval = setInterval(() => {
      if (newRoom.participants.size === 0) return;
      const now = Date.now();
      
      // Compute authoritative time continuously
      if (newRoom.youtube.state === 'playing') {
        newRoom.youtube.currentTime = getAuthoritativeYouTubeTime(newRoom.youtube);
        newRoom.youtube.lastUpdated = now;
      }
      newRoom.youtube.activeControllerId = getActiveControllerId(newRoom);

      // Always broadcast authoritative YouTube state (playing or paused) so no client ever falls out of sync
      broadcastToRoom(newRoom, {
        type: 'youtube_heartbeat_sync',
        youtube: {
          ...newRoom.youtube,
        },
        serverTime: now,
      });

      // Synchronize participant latency and connection health metrics
      broadcastToRoom(newRoom, {
        type: 'health_stats_sync',
        participants: Array.from(newRoom.participants.values()).map(p => p.participant),
      });
    }, 2500);

    rooms.set(roomId, newRoom);
    return newRoom;
  }
  return room;
}

function admitUserToRoom(
  room: Room,
  userId: string,
  name: string,
  isHost: boolean,
  ws: WebSocket,
  customAvatar?: string,
  googleEmail?: string,
  googlePicture?: string,
  tokenExpiresAt?: number
) {
  const now = Date.now();
  room.lastActiveAt = now;
  room.expiresAt = now + THREE_HOURS_MS;

  // If user was pending disconnect, cancel the timer
  if (room.disconnectTimers.has(userId)) {
    clearTimeout(room.disconnectTimers.get(userId)!);
    room.disconnectTimers.delete(userId);
  }

  // Check stored authorized member info
  const memberRecord = room.authorizedMembers.get(userId);
  const isCreator =
    room.creatorId === userId ||
    Boolean(memberRecord?.isCreator) ||
    (!room.creatorId && (isHost || room.participants.size === 0));

  if (isCreator && !room.creatorId) {
    room.creatorId = userId;
  }

  const effectiveIsAdmin =
    isCreator ||
    isHost ||
    room.adminIds.has(userId) ||
    Boolean(memberRecord?.isAdmin || memberRecord?.isHost) ||
    (!hasActiveAdmin(room) && room.participants.size === 0);

  if (effectiveIsAdmin) {
    room.adminIds.add(userId);
    if (!room.hostId || isCreator) {
      room.hostId = userId;
    }
  }

  const existing = room.participants.get(userId);
  if (existing) {
    // Seamless reconnection of an existing participant: swap active socket BEFORE closing superseded socket
    const previousWs = existing.ws;
    existing.ws = ws;
    if (previousWs && previousWs !== ws) {
      try {
        if (previousWs.readyState === WebSocket.OPEN || previousWs.readyState === WebSocket.CONNECTING) {
          previousWs.close(4002, 'Replaced by newer connection');
        }
      } catch {}
    }

    if (name) existing.participant.name = name.trim().substring(0, 24);
    if (googleEmail) existing.participant.googleEmail = googleEmail;
    if (googlePicture) existing.participant.googlePicture = googlePicture;
    if (tokenExpiresAt) existing.participant.tokenExpiresAt = tokenExpiresAt;
    if (existing.participant.allowBuzz === undefined) existing.participant.allowBuzz = true;
    existing.participant.lastActiveAt = now;

    syncParticipantRoles(room);

    // Refresh authorized member store
    room.authorizedMembers.set(userId, {
      userId,
      name: existing.participant.name,
      avatar: existing.participant.avatar,
      isHost: existing.participant.isHost,
      isAdmin: Boolean(existing.participant.isAdmin),
      isCreator: Boolean(existing.participant.isCreator),
      googleEmail: existing.participant.googleEmail,
      googlePicture: existing.participant.googlePicture,
      joinedAt: memberRecord?.joinedAt || existing.participant.joinedAt,
      lastSeenAt: now,
    });

    ws.send(JSON.stringify({
      type: 'init',
      yourId: userId,
      roomState: getRoomSnapshot(room),
      messages: room.messages.slice(-50),
      isReconnect: true,
      serverTime: Date.now(),
    }));

    if (isUserAdmin(room, userId) && room.pendingRequests.size > 0) {
      ws.send(JSON.stringify({
        type: 'pending_requests_updated',
        requests: getPendingRequestsPayload(room),
      }));
    }

    broadcastToRoom(room, {
      type: 'participant_reconnected',
      participant: existing.participant,
      participants: Array.from(room.participants.values()).map(p => p.participant),
    }, ws);
    return;
  }

  const avatar = customAvatar || memberRecord?.avatar || AVATARS[Math.abs(userId.split('').reduce((a, b) => a + b.charCodeAt(0), 0)) % AVATARS.length];
  const color = COLORS[room.participants.size % COLORS.length];

  const participant: Participant = {
    id: userId,
    name: (name || memberRecord?.name || (effectiveIsAdmin ? 'Room Owner' : 'Viewer')).trim().substring(0, 24),
    avatar,
    color,
    isHost: effectiveIsAdmin,
    isAdmin: effectiveIsAdmin,
    isCreator: room.creatorId === userId,
    isScreenSharing: room.screenShare.sharingPeerId === userId,
    isAudioMuted: false,
    canSpeak: effectiveIsAdmin,
    isMicMuted: true,
    allowBuzz: true,
    joinedAt: memberRecord?.joinedAt || now,
    latencyMs: 0,
    googleEmail: googleEmail || memberRecord?.googleEmail,
    googlePicture: googlePicture || memberRecord?.googlePicture,
    tokenExpiresAt: tokenExpiresAt || (now + 3600000),
    lastActiveAt: now,
  };

  room.participants.set(userId, { ws, participant });
  syncParticipantRoles(room);

  // Store in authorizedMembers to support seamless 3-hour reconnection
  room.authorizedMembers.set(userId, {
    userId,
    name: participant.name,
    avatar: participant.avatar,
    isHost: participant.isHost,
    isAdmin: Boolean(participant.isAdmin),
    isCreator: Boolean(participant.isCreator),
    googleEmail: participant.googleEmail,
    googlePicture: participant.googlePicture,
    joinedAt: participant.joinedAt,
    lastSeenAt: now,
  });

  // Send full room state & chat history to joining participant
  ws.send(JSON.stringify({
    type: 'init',
    yourId: userId,
    roomState: getRoomSnapshot(room),
    messages: room.messages.slice(-50),
    serverTime: Date.now(),
  }));

  if (isUserAdmin(room, userId) && room.pendingRequests.size > 0) {
    ws.send(JSON.stringify({
      type: 'pending_requests_updated',
      requests: getPendingRequestsPayload(room),
    }));
  }

  // Notify others in room
  broadcastToRoom(room, {
    type: 'participant_joined',
    participant,
    participants: Array.from(room.participants.values()).map(p => p.participant),
  }, ws);

  // Add join system message
  const joinMsg: ChatMessage = {
    id: `sys-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    senderId: 'system',
    senderName: 'Room System',
    senderColor: '#B9E4E8',
    content: `${participant.name} joined the room`,
    timestamp: Date.now(),
    type: 'system',
  };
  room.messages.push(joinMsg);
  broadcastToRoom(room, {
    type: 'chat_message',
    message: joinMsg,
  });
}

async function startServer() {
  const app = express();
  const PORT = 3000;
  const server = http.createServer(app);

  app.use(express.json());

  // API Health Check
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      activeRooms: rooms.size,
      totalParticipants: Array.from(rooms.values()).reduce((acc, r) => acc + r.participants.size, 0),
      timestamp: Date.now(),
    });
  });

  // Auth Configuration endpoint: Returns Google Client ID if present
  app.get('/api/auth/config', (req, res) => {
    res.json({
      googleClientId: process.env.GOOGLE_CLIENT_ID || '',
      appUrl: process.env.APP_URL || '',
    });
  });

  // Resolve public base URL for sitemap.xml and robots.txt
  const resolvePublicBaseUrl = (req: express.Request): string => {
    const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (configured && /^https?:\/\//i.test(configured)) {
      return configured;
    }
    const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
    return `${proto}://${host}`;
  };

  // Resolve normalized Google AdSense publisher ID (pub-xxxxxxxxxxxxxxxx)
  const resolveAdSensePublisherId = (): string => {
    const rawPub = (process.env.ADSENSE_PUBLISHER_ID || '').trim();
    if (/^pub-\d{10,20}$/.test(rawPub)) return rawPub;
    const rawClient = (process.env.VITE_ADSENSE_CLIENT_ID || '').trim();
    const match = rawClient.match(/^ca-(pub-\d{10,20})$/);
    if (match) return match[1];
    return '';
  };

  // IAB ads.txt endpoint for Google AdSense verification
  app.get('/ads.txt', (req, res) => {
    const pubId = resolveAdSensePublisherId();
    res.type('text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (pubId) {
      res.send(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`);
      return;
    }
    res.send(
      '# Kivo Sync ads.txt\n# Set ADSENSE_PUBLISHER_ID or VITE_ADSENSE_CLIENT_ID in environment variables to publish your Google AdSense seller line.\n'
    );
  });

  // Crawler directives including AdSense Mediapartners-Google bot
  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.type('text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(
      [
        'User-agent: Mediapartners-Google',
        'Allow: /',
        '',
        'User-agent: *',
        'Allow: /',
        'Allow: /about',
        'Allow: /privacy',
        'Allow: /terms',
        'Allow: /contact',
        'Allow: /ads.txt',
        'Disallow: /api/',
        '',
        `Sitemap: ${baseUrl}/sitemap.xml`,
        '',
      ].join('\n')
    );
  });

  // XML Sitemap for search engines & AdSense content crawlers
  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const today = new Date().toISOString().split('T')[0];
    const routes = [
      { loc: '/', changefreq: 'weekly', priority: '1.0' },
      { loc: '/about', changefreq: 'monthly', priority: '0.8' },
      { loc: '/privacy', changefreq: 'monthly', priority: '0.6' },
      { loc: '/terms', changefreq: 'monthly', priority: '0.6' },
      { loc: '/contact', changefreq: 'monthly', priority: '0.6' },
    ];
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...routes.map(
        (r) =>
          `  <url>\n    <loc>${baseUrl}${r.loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`
      ),
      '</urlset>',
      '',
    ].join('\n');
    res.type('application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  });

function extractNameFromGoogleEmail(email: string): string {
  if (!email) return 'Google User';
  const prefix = email.split('@')[0].trim();
  const noTrailingDigits = prefix.replace(/\d+$/, '');

  if (/^shubhamjaggi$/i.test(noTrailingDigits)) {
    return 'Shubham Jaggi';
  }

  if (/[._\-+]/.test(prefix)) {
    const parts = prefix.split(/[._\-+]/).filter(Boolean);
    const words = parts.map(p => p.replace(/\d+/g, '')).filter(Boolean);
    if (words.length > 0) {
      return words.map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    }
  }

  const camelSplit = noTrailingDigits.replace(/([a-z])([A-Z])/g, '$1 $2');
  if (camelSplit.includes(' ')) {
    return camelSplit.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  const base = noTrailingDigits || prefix;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

// Google Authentication: handles GIS credential token or profile sign-in
  app.post('/api/auth/google', (req, res) => {
    try {
      const { credential, profile } = req.body;
      let userId = '';
      let name = '';
      let email = '';
      let picture = '';

      if (credential && typeof credential === 'string') {
        try {
          const parts = credential.split('.');
          if (parts.length >= 2) {
            const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
            const payload = JSON.parse(payloadJson);
            userId = payload.sub || `g_${Date.now()}`;
            name = payload.name || payload.given_name || '';
            email = payload.email || '';
            picture = payload.picture || '';
          }
        } catch (jwtErr) {
          console.warn('Could not decode Google JWT directly, falling back:', jwtErr);
        }
      }

      if (!userId && profile) {
        userId = profile.id || `g_${(profile.email || 'user').replace(/[^a-zA-Z0-9]/g, '_')}`;
        name = profile.name || '';
        email = profile.email || '';
        picture = profile.picture || '';
      }

      // Automatically fetch and derive user name from Google account if missing or placeholder
      if (!name || name === 'Google User') {
        name = extractNameFromGoogleEmail(email);
      }

      if (!picture && name) {
        picture = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}&backgroundColor=4f46e5,7c3aed,06b6d4&textColor=ffffff`;
      }

      if (!userId) {
        return res.status(400).json({ error: 'Valid Google credential or profile required' });
      }

      // Enforce that only Google accounts can be used to access this portal
      const normalizedEmail = (email || '').trim().toLowerCase();
      const domain = normalizedEmail.split('@')[1];
      const isAllowedGoogleAccount = 
        domain === 'gmail.com' || 
        domain === 'googlemail.com' || 
        domain === 'google.com' ||
        Boolean(credential);

      if (!isAllowedGoogleAccount) {
        return res.status(400).json({ 
          error: 'Access restricted: Only Google accounts (@gmail.com) can be used to access this portal.' 
        });
      }

      const now = Date.now();
      const tokenExpiresAt = now + 60 * 60 * 1000; // 1-hour session token
      const token = `wpt_${Buffer.from(JSON.stringify({ sub: userId, email, exp: tokenExpiresAt })).toString('base64url')}`;
      const refreshToken = `wpr_${Math.random().toString(36).substring(2)}${now}`;

      const session: UserSession = {
        id: userId,
        name,
        email,
        picture,
        token,
        refreshToken,
        tokenExpiresAt,
        createdAt: now,
        lastRefreshedAt: now,
      };
      userSessions.set(userId, session);

      res.json({
        success: true,
        user: {
          id: session.id,
          name: session.name,
          email: session.email,
          picture: session.picture,
          token: session.token,
          tokenExpiresAt: session.tokenExpiresAt,
          refreshToken: session.refreshToken,
          lastRefreshedAt: session.lastRefreshedAt,
        },
      });
    } catch (err: any) {
      console.error('Google auth error:', err);
      res.status(500).json({ error: err.message || 'Authentication failed' });
    }
  });

  // Silent Token Refresh endpoint: Keeps watch party sessions active for 3+ hours
  app.post('/api/auth/refresh', (req, res) => {
    try {
      const { refreshToken, userId, name, email, picture } = req.body;
      if (!userId || !refreshToken) {
        return res.status(400).json({ error: 'userId and refreshToken required' });
      }

      let session = userSessions.get(userId);
      const now = Date.now();

      if (!session || session.refreshToken !== refreshToken) {
        // Re-establish session if user is validly refreshing
        session = {
          id: userId,
          name: name || (session ? session.name : 'Google User'),
          email: email || (session ? session.email : ''),
          picture: picture || (session ? session.picture : ''),
          token: '',
          refreshToken,
          tokenExpiresAt: 0,
          createdAt: now,
          lastRefreshedAt: now,
        };
      }

      const tokenExpiresAt = now + 60 * 60 * 1000; // Refresh for another hour
      const token = `wpt_${Buffer.from(JSON.stringify({ sub: userId, email: session.email, exp: tokenExpiresAt })).toString('base64url')}`;
      session.token = token;
      session.tokenExpiresAt = tokenExpiresAt;
      session.lastRefreshedAt = now;
      userSessions.set(userId, session);

      res.json({
        success: true,
        token,
        tokenExpiresAt,
        refreshToken: session.refreshToken,
        lastRefreshedAt: session.lastRefreshedAt,
      });
    } catch (err: any) {
      console.error('Token refresh error:', err);
      res.status(500).json({ error: err.message || 'Failed to refresh token' });
    }
  });

  // Current session inspection
  app.get('/api/auth/me', (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'No authorization header' });
    }
    const token = authHeader.replace('Bearer ', '').trim();
    for (const session of userSessions.values()) {
      if (session.token === token) {
        return res.json({ success: true, user: session });
      }
    }
    return res.status(401).json({ error: 'Session expired or not found' });
  });

  // YouTube Metadata proxy via oEmbed (No API key required)
  app.get('/api/youtube-meta', async (req, res) => {
    try {
      const videoId = req.query.id as string;
      if (!videoId) {
        return res.status(400).json({ error: 'videoId is required' });
      }
      const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&format=json`;
      const response = await fetch(oembedUrl);
      if (!response.ok) {
        return res.json({
          title: `YouTube Video (${videoId})`,
          author: 'YouTube',
          thumbnail: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
        });
      }
      const data = (await response.json()) as any;
      res.json({
        title: data.title || `YouTube Video (${videoId})`,
        author: data.author_name || 'YouTube',
        thumbnail: data.thumbnail_url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
      });
    } catch (err: any) {
      res.json({
        title: `YouTube Video`,
        author: 'YouTube',
        thumbnail: '',
      });
    }
  });

  // Global YouTube Music search & suggestions
  app.get('/api/music-search', async (req, res) => {
    try {
      const q = (req.query.q as string || '').trim();
      const genre = (req.query.genre as string || '').trim();
      const results = await searchGlobalYouTube(q, genre);
      res.json({ results });
    } catch (err: any) {
      console.error('Error in /api/music-search:', err);
      res.json({ results: [] });
    }
  });

  // Live YouTube Video search library ("What to Watch")
  app.get('/api/youtube-search', async (req, res) => {
    try {
      const q = (req.query.q as string || '').trim();
      const category = (req.query.category as string || 'Trending').trim();
      const results = await searchYouTubeVideos(q, category);
      res.json({ results });
    } catch (err: any) {
      console.error('Error in /api/youtube-search:', err);
      res.json({ results: [] });
    }
  });

  // Gemini-powered similar song suggestions when the music queue becomes empty
  app.post('/api/music-suggestions', async (req, res) => {
    try {
      const body = req.body || {};
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const artist = typeof body.artist === 'string' ? body.artist.trim() : '';
      const videoId = typeof body.videoId === 'string' ? body.videoId.trim() : '';
      const forceRefresh = Boolean(body.forceRefresh);
      const recentTitles = Array.isArray(body.recentTitles)
        ? body.recentTitles.filter((t: unknown): t is string => typeof t === 'string').slice(0, 10)
        : [];

      if (!title) {
        return res.status(400).json({ error: 'Track title is required to suggest similar songs.' });
      }

      const suggestions = await getSimilarSongSuggestions({
        title,
        artist,
        videoId,
        recentTitles,
        forceRefresh,
      });

      res.json({
        seedTitle: title,
        seedArtist: artist,
        suggestions,
      });
    } catch (err: any) {
      console.error('Error in /api/music-suggestions:', err);
      const status = err instanceof GeminiSuggestionError ? err.statusCode : 500;
      const message =
        err instanceof GeminiSuggestionError
          ? err.message
          : 'Failed to generate song suggestions.';
      res.status(status).json({ error: message });
    }
  });

  // Co-Browsing Web Proxy (strips X-Frame-Options & CSP frame-ancestors so any site can be viewed together)
  app.get('/api/web-proxy', async (req, res) => {
    try {
      let targetUrl = String(req.query.url || '').trim();
      if (!targetUrl) {
        return res.status(400).send('Missing url parameter');
      }
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        targetUrl = `https://${targetUrl}`;
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(targetUrl);
      } catch {
        return res.status(400).send('Invalid url parameter');
      }
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        return res.status(400).send('Unsupported protocol');
      }
      const host = parsedUrl.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '0.0.0.0' ||
        host === '::1' ||
        host.startsWith('127.') ||
        host.startsWith('169.254.') ||
        host.startsWith('10.') ||
        host.startsWith('192.168.')
      ) {
        return res.status(403).send('Private network URLs are not allowed');
      }

      const response = await fetch(parsedUrl.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        redirect: 'follow',
      });

      const contentType = response.headers.get('content-type') || 'text/html';
      res.setHeader('Content-Type', contentType);
      res.removeHeader('X-Frame-Options');
      res.removeHeader('Content-Security-Policy');
      res.removeHeader('Content-Security-Policy-Report-Only');

      if (contentType.includes('text/html')) {
        const finalUrl = response.url || parsedUrl.toString();
        let html = await response.text();
        html = html
          .replace(/<meta[^>]*http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '')
          .replace(/<meta[^>]*http-equiv=["']?X-Frame-Options["']?[^>]*>/gi, '');

        const safeBaseHref = finalUrl.replace(/["<>]/g, '');
        const proxyHelperScript = `<script>
(function(){
  var proxyPrefix = '/api/web-proxy?url=';
  var isReplaying = false;
  var ignoreMediaUntil = 0;
  var ignoreScrollUntil = 0;
  var scrollTimer = null;
  var mediaTimer = null;

  function toAbs(raw){
    try { return new URL(raw, document.baseURI).href; } catch(e){ return ''; }
  }
  function escapeCss(s){
    if(window.CSS && CSS.escape) return CSS.escape(s);
    return String(s).replace(/([^a-zA-Z0-9_-])/g, '\\\\$1');
  }
  function getPathSelector(el){
    if(!el || !el.tagName) return '';
    var parts = [];
    var cur = el;
    var depth = 0;
    while(cur && cur.nodeType === 1 && depth < 10){
      var tag = cur.tagName.toLowerCase();
      if(tag === 'html') break;
      if(tag === 'body'){ parts.unshift('body'); break; }
      var parent = cur.parentElement;
      if(!parent){ parts.unshift(tag); break; }
      var idx = 1;
      var sib = cur.previousElementSibling;
      while(sib){
        if(sib.tagName === cur.tagName) idx++;
        sib = sib.previousElementSibling;
      }
      parts.unshift(tag + ':nth-of-type(' + idx + ')');
      cur = parent;
      depth++;
    }
    return parts.join(' > ');
  }
  function getUniqueSelector(el){
    if(!el || !el.tagName) return '';
    if(el.id){
      var idSel = '#' + escapeCss(el.id);
      try {
        if(document.querySelectorAll(idSel).length === 1) return idSel;
      } catch(e){}
    }
    return getPathSelector(el);
  }
  function getTextHint(el){
    if(!el) return '';
    var txt = (el.innerText || el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt')) || '');
    return String(txt).trim().replace(/\\s+/g, ' ').slice(0, 60);
  }
  function emitAction(action){
    if(isReplaying) return;
    try { window.parent.postMessage({ type: 'kivo_proxy_action', action: action }, '*'); } catch(err){}
  }

  // Intercept link clicks: real URL navigations sync via kivo_proxy_navigate; interactive/non-nav clicks sync via kivo_proxy_action
  document.addEventListener('click', function(e){
    if(isReplaying) return;
    var rawEl = e.target && e.target.nodeType === 1 ? e.target : (e.target && e.target.parentElement ? e.target.parentElement : null);
    if(!rawEl) return;

    var linkEl = rawEl.closest ? rawEl.closest('a[href]') : null;
    if(linkEl){
      var href = linkEl.getAttribute('href');
      if(href && href.charAt(0) !== '#' && !/^javascript:|^mailto:|^tel:/i.test(href)){
        var abs = toAbs(href);
        if(abs && /^https?:/i.test(abs)){
          e.preventDefault();
          try { window.parent.postMessage({ type: 'kivo_proxy_navigate', url: abs }, '*'); } catch(err){}
          window.location.href = proxyPrefix + encodeURIComponent(abs);
          return;
        }
      }
    }

    var interactive = rawEl.closest ? (rawEl.closest('button,[role="button"],a,label,summary,input,select,textarea,[tabindex],video,audio') || rawEl) : rawEl;
    if(interactive.tagName && interactive.tagName.toLowerCase() === 'input' && (interactive.type || '').toLowerCase() === 'password') return;

    emitAction({
      kind: 'click',
      selector: getUniqueSelector(interactive),
      pathSelector: getPathSelector(interactive),
      tagName: interactive.tagName ? interactive.tagName.toLowerCase() : '',
      textHint: getTextHint(interactive),
      relViewportX: e.clientX / Math.max(1, window.innerWidth || 1),
      relViewportY: e.clientY / Math.max(1, window.innerHeight || 1)
    });
  }, true);

  // Intercept form GET submissions cleanly through proxy
  document.addEventListener('submit', function(e){
    var form = e.target;
    if(!form || form.tagName !== 'FORM') return;
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    if(method !== 'get') return;
    var action = form.getAttribute('action') || document.baseURI;
    var abs = toAbs(action);
    if(!abs || !/^https?:/i.test(abs)) return;
    e.preventDefault();
    try {
      var u = new URL(abs);
      var fd = new FormData(form);
      fd.forEach(function(v, k){ u.searchParams.set(k, String(v)); });
      var nextUrl = u.toString();
      try { window.parent.postMessage({ type: 'kivo_proxy_navigate', url: nextUrl }, '*'); } catch(err){}
      window.location.href = proxyPrefix + encodeURIComponent(nextUrl);
    } catch(err){}
  }, true);

  // Sync HTML5 video/audio play, pause, seek, and playback rate
  function emitMediaState(mediaEl){
    if(isReplaying || Date.now() < ignoreMediaUntil) return;
    if(!mediaEl || !mediaEl.tagName) return;
    var tag = mediaEl.tagName.toLowerCase();
    if(tag !== 'video' && tag !== 'audio') return;
    if(mediaTimer) clearTimeout(mediaTimer);
    mediaTimer = setTimeout(function(){
      var allMedia = Array.prototype.slice.call(document.querySelectorAll('video, audio'));
      emitAction({
        kind: 'media',
        selector: getUniqueSelector(mediaEl),
        pathSelector: getPathSelector(mediaEl),
        tagName: tag,
        mediaIndex: allMedia.indexOf(mediaEl),
        paused: Boolean(mediaEl.paused),
        currentTime: Number(mediaEl.currentTime || 0),
        playbackRate: Number(mediaEl.playbackRate || 1)
      });
    }, 60);
  }
  ['play', 'pause', 'seeked', 'ratechange'].forEach(function(evtName){
    document.addEventListener(evtName, function(e){
      emitMediaState(e.target);
    }, true);
  });

  // Sync non-password form input/select/checkbox changes
  function onFieldEvent(e){
    if(isReplaying) return;
    var el = e.target;
    if(!el || !el.tagName) return;
    var tag = el.tagName.toLowerCase();
    if(tag !== 'input' && tag !== 'textarea' && tag !== 'select') return;
    if(tag === 'input' && (el.type || '').toLowerCase() === 'password') return;
    emitAction({
      kind: 'input',
      selector: getUniqueSelector(el),
      pathSelector: getPathSelector(el),
      tagName: tag,
      value: el.value,
      checked: Boolean(el.checked)
    });
  }
  document.addEventListener('input', onFieldEvent, true);
  document.addEventListener('change', onFieldEvent, true);

  // Sync keyboard interactions for web games & interactive controls
  document.addEventListener('keydown', function(e){
    if(isReplaying) return;
    var el = e.target && e.target.tagName ? e.target : document.body;
    var tag = el.tagName ? el.tagName.toLowerCase() : '';
    var isTypingField = tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    var isNavKey = e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter';
    if(!isNavKey) return;
    if(isTypingField && e.key !== 'Enter') return;
    emitAction({
      kind: 'keydown',
      key: e.key,
      code: e.code,
      selector: getUniqueSelector(el),
      pathSelector: getPathSelector(el)
    });
  }, true);

  // Sync scroll position (throttled)
  window.addEventListener('scroll', function(){
    if(isReplaying || Date.now() < ignoreScrollUntil) return;
    if(scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function(){
      if(isReplaying || Date.now() < ignoreScrollUntil) return;
      emitAction({
        kind: 'scroll',
        scrollX: Math.round(window.scrollX || 0),
        scrollY: Math.round(window.scrollY || 0)
      });
    }, 110);
  }, true);

  // Hook SPA history changes (pushState / popstate / hashchange)
  function notifySpaUrl(){
    if(isReplaying) return;
    try {
      var cur = window.location.href;
      if(cur.indexOf(proxyPrefix) !== -1) return;
      var abs = toAbs(window.location.pathname + window.location.search + window.location.hash);
      if(abs && /^https?:/i.test(abs)){
        window.parent.postMessage({ type: 'kivo_proxy_navigate', url: abs, spaOnly: true }, '*');
      }
    } catch(e){}
  }
  ['pushState', 'replaceState'].forEach(function(fn){
    var orig = history[fn];
    if(typeof orig === 'function'){
      history[fn] = function(){
        var ret = orig.apply(this, arguments);
        notifySpaUrl();
        return ret;
      };
    }
  });
  window.addEventListener('popstate', notifySpaUrl);
  window.addEventListener('hashchange', notifySpaUrl);

  // Replay incoming synchronized actions from host/admin
  function findElement(action){
    if(!action) return null;
    if(action.selector){
      try {
        var direct = document.querySelector(action.selector);
        if(direct && (!action.tagName || direct.tagName.toLowerCase() === action.tagName)) return direct;
      } catch(e){}
    }
    if(action.pathSelector){
      try {
        var byPath = document.querySelector(action.pathSelector);
        if(byPath) return byPath;
      } catch(e){}
    }
    if(action.textHint){
      try {
        var candidates = document.querySelectorAll(action.tagName || 'button,[role="button"],a,div,span');
        for(var i = 0; i < candidates.length; i++){
          if(getTextHint(candidates[i]) === action.textHint) return candidates[i];
        }
      } catch(e){}
    }
    if(action.kind === 'click' && typeof action.relViewportX === 'number' && typeof action.relViewportY === 'number'){
      try {
        var ptEl = document.elementFromPoint(
          action.relViewportX * Math.max(1, window.innerWidth || 1),
          action.relViewportY * Math.max(1, window.innerHeight || 1)
        );
        if(ptEl) return ptEl;
      } catch(e){}
    }
    return null;
  }

  window.addEventListener('message', function(event){
    var data = event.data;
    if(!data) return;
    if(data.type === 'kivo_unmute_media'){
      var allM = document.querySelectorAll('video, audio');
      for(var i = 0; i < allM.length; i++){
        try { allM[i].muted = false; } catch(e){}
      }
      return;
    }
    if(data.type !== 'kivo_apply_action' || !data.action) return;
    var action = data.action;
    isReplaying = true;
    try {
      if(action.kind === 'click'){
        var target = findElement(action);
        if(target){
          try { target.focus && target.focus({ preventScroll: true }); } catch(e){}
          try { target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window })); } catch(e){}
          try { target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window })); } catch(e){}
          if(typeof target.click === 'function'){
            target.click();
          } else {
            target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
          }
        }
      } else if(action.kind === 'media'){
        ignoreMediaUntil = Date.now() + 500;
        var mediaEl = findElement(action);
        if(!mediaEl && typeof action.mediaIndex === 'number' && action.mediaIndex >= 0){
          mediaEl = document.querySelectorAll('video, audio')[action.mediaIndex] || null;
        }
        if(mediaEl){
          if(typeof action.playbackRate === 'number' && mediaEl.playbackRate !== action.playbackRate){
            mediaEl.playbackRate = action.playbackRate;
          }
          if(typeof action.currentTime === 'number' && Math.abs((mediaEl.currentTime || 0) - action.currentTime) > 0.65){
            mediaEl.currentTime = action.currentTime;
          }
          if(action.paused === false && mediaEl.paused){
            var p = mediaEl.play();
            if(p && typeof p.catch === 'function'){
              p.catch(function(){
                try {
                  mediaEl.muted = true;
                  var p2 = mediaEl.play();
                  if(p2 && typeof p2.catch === 'function') p2.catch(function(){});
                  window.parent.postMessage({ type: 'kivo_media_autoplay_muted' }, '*');
                } catch(e){}
              });
            }
          } else if(action.paused === true && !mediaEl.paused){
            mediaEl.pause();
          }
        }
      } else if(action.kind === 'input'){
        var field = findElement(action);
        if(field){
          var fTag = field.tagName ? field.tagName.toLowerCase() : '';
          if(fTag === 'input' && (field.type === 'checkbox' || field.type === 'radio')){
            field.checked = Boolean(action.checked);
          } else if(typeof action.value === 'string'){
            var proto = fTag === 'textarea' ? HTMLTextAreaElement.prototype : (fTag === 'select' ? HTMLSelectElement.prototype : HTMLInputElement.prototype);
            var desc = Object.getOwnPropertyDescriptor(proto, 'value');
            if(desc && desc.set){ desc.set.call(field, action.value); } else { field.value = action.value; }
          }
          field.dispatchEvent(new Event('input', { bubbles: true }));
          field.dispatchEvent(new Event('change', { bubbles: true }));
        }
      } else if(action.kind === 'scroll'){
        ignoreScrollUntil = Date.now() + 260;
        window.scrollTo({ left: Number(action.scrollX || 0), top: Number(action.scrollY || 0), behavior: 'auto' });
      } else if(action.kind === 'keydown'){
        var keyTarget = findElement(action) || document.activeElement || document.body;
        if(keyTarget && keyTarget.focus) { try { keyTarget.focus({ preventScroll: true }); } catch(e){} }
        keyTarget.dispatchEvent(new KeyboardEvent('keydown', { key: action.key, code: action.code, bubbles: true, cancelable: true }));
        keyTarget.dispatchEvent(new KeyboardEvent('keyup', { key: action.key, code: action.code, bubbles: true, cancelable: true }));
      }
    } finally {
      setTimeout(function(){ isReplaying = false; }, 70);
    }
  });
})();
</script>`;
        const injectHead = `<base href="${safeBaseHref}">${proxyHelperScript}`;
        if (/<head>/i.test(html)) {
          html = html.replace(/<head>/i, `<head>${injectHead}`);
        } else if (/<head\s[^>]*>/i.test(html)) {
          html = html.replace(/<head\s[^>]*>/i, `$&${injectHead}`);
        } else {
          html = `${injectHead}${html}`;
        }
        return res.send(html);
      }

      const arrayBuffer = await response.arrayBuffer();
      res.send(Buffer.from(arrayBuffer));
    } catch (err: any) {
      res.status(500).send(`Unable to proxy website: ${err.message || 'Network error'}`);
    }
  });

  // WebSockets for Signaling, Real-Time Sync, and Chat
  const wss = new WebSocketServer({ server, path: '/ws' });

  // Server-level keepalive heartbeat: generous 20s cadence prevents false disconnects on throttled mobile/background tabs
  const keepAliveInterval = setInterval(() => {
    wss.clients.forEach((client: any) => {
      if (client.isAlive === false) {
        try {
          client.terminate();
        } catch (e) {}
        return;
      }
      client.isAlive = false;
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.ping();
          // Application-level heartbeat frame for browser clients
          client.send(JSON.stringify({ type: 'server_heartbeat', timestamp: Date.now() }));
        } catch (e) {}
      }
    });
  }, 20000);

  wss.on('connection', (ws: WebSocket) => {
    const extWs = ws as any;
    extWs.isAlive = true;
    ws.on('pong', () => { extWs.isAlive = true; });

    let currentRoomId: string | null = null;
    let currentUserId: string | null = null;

    // Self-healing membership check: guarantees an open socket for an authorized member can NEVER become a ghost
    const ensureActiveMembership = (room: Room, userId: string): boolean => {
      const active = room.participants.get(userId);
      if (active) {
        if (active.ws === ws) {
          // Cancel any stale disconnect timer if one existed
          if (room.disconnectTimers.has(userId)) {
            clearTimeout(room.disconnectTimers.get(userId)!);
            room.disconnectTimers.delete(userId);
          }
          active.participant.lastActiveAt = Date.now();
          return true;
        }
        // This socket was superseded by a newer connection for the same user
        try {
          ws.close(4002, 'Replaced by newer connection');
        } catch {}
        return false;
      }

      // User was silently dropped by a timeout while still holding an authorized session (and NOT kicked)
      const authorized = room.authorizedMembers.get(userId);
      if (authorized) {
        admitUserToRoom(
          room,
          userId,
          authorized.name,
          authorized.isAdmin || authorized.isHost,
          ws,
          authorized.avatar,
          authorized.googleEmail,
          authorized.googlePicture
        );
        return true;
      }

      return false;
    };

    const finalizeParticipantLeave = (room: Room, departingUserId: string, preserveAuthorization = false) => {
      if (room.disconnectTimers.has(departingUserId)) {
        clearTimeout(room.disconnectTimers.get(departingUserId)!);
        room.disconnectTimers.delete(departingUserId);
      }

      const departing = room.participants.get(departingUserId);
      if (!departing) return;

      room.participants.delete(departingUserId);
      if (!preserveAuthorization) {
        room.authorizedMembers.delete(departingUserId);
      }

      // If departing user was screen sharing, clean up
      if (room.screenShare.sharingPeerId === departingUserId) {
        room.screenShare = {
          sharingPeerId: null,
          sharingPeerName: null,
          hasAudio: true,
          motionPreset: 'cinema',
        };
      }

      if (departingUserId === room.creatorId) {
        room.creatorId = '';
        room.adminIds.delete(departingUserId);
      }

      // If no active admin remains, grant admin and creator access to the first remaining participant
      let newHostId: string | undefined = room.hostId;
      if (!hasActiveAdmin(room) && room.participants.size > 0) {
        const nextParticipant = room.participants.values().next().value;
        if (nextParticipant) {
          room.adminIds.add(nextParticipant.participant.id);
          room.creatorId = nextParticipant.participant.id;
          room.hostId = nextParticipant.participant.id;
          newHostId = room.hostId;
        }
      }

      syncParticipantRoles(room);
      newHostId = room.hostId;

      if (room.lastControllerId === departingUserId) {
        room.lastControllerId = room.hostId;
        room.youtube.activeControllerId = room.hostId;
      }

      broadcastToRoom(room, {
        type: 'participant_left',
        participantId: departingUserId,
        newHostId,
        creatorId: room.creatorId,
        adminIds: Array.from(room.adminIds),
        participants: Array.from(room.participants.values()).map(p => p.participant),
        screenShare: room.screenShare,
      });

      const leaveMsg: ChatMessage = {
        id: `sys-${Date.now()}`,
        senderId: 'system',
        senderName: 'Room System',
        senderColor: '#B9E4E8',
        content: `${departing.participant.name} left the room`,
        timestamp: Date.now(),
        type: 'system',
      };
      room.messages.push(leaveMsg);
      broadcastToRoom(room, {
        type: 'chat_message',
        message: leaveMsg,
      });

      // Update room activity timestamp to keep room and session active for at least 3 hours
      room.lastActiveAt = Date.now();
      room.expiresAt = Date.now() + THREE_HOURS_MS;
    };

    ws.on('message', (raw) => {
      try {
        extWs.isAlive = true;
        const msg = JSON.parse(raw.toString());

        switch (msg.type) {
          case 'ping': {
            let inRoom = true;
            if (currentRoomId && currentUserId) {
              const room = rooms.get(currentRoomId);
              if (room) {
                inRoom = ensureActiveMembership(room, currentUserId);
              } else {
                inRoom = false;
              }
            }
            ws.send(JSON.stringify({
              type: 'pong',
              clientSendTime: msg.clientSendTime,
              serverTime: Date.now(),
              inRoom,
            }));
            break;
          }

          case 'leave_room': {
            if (currentRoomId && currentUserId) {
              const room = rooms.get(currentRoomId);
              if (room) {
                const pendingReq = room.pendingRequests.get(currentUserId);
                if (pendingReq && pendingReq.ws === ws) {
                  room.pendingRequests.delete(currentUserId);
                  notifyAllAdmins(room, {
                    type: 'pending_requests_updated',
                    requests: getPendingRequestsPayload(room),
                  });
                }
                const activeClient = room.participants.get(currentUserId);
                if (activeClient && activeClient.ws === ws) {
                  finalizeParticipantLeave(room, currentUserId);
                }
              }
            }
            currentRoomId = null;
            currentUserId = null;
            break;
          }

          case 'heartbeat_ping': {
            if (currentRoomId && currentUserId) {
              const room = rooms.get(currentRoomId);
              if (room) ensureActiveMembership(room, currentUserId);
            }
            ws.send(JSON.stringify({
              type: 'heartbeat_pong',
              clientTimestamp: msg.timestamp,
              serverTime: Date.now(),
            }));
            break;
          }

          case 'client_heartbeat': {
            extWs.isAlive = true;
            if (currentRoomId && currentUserId) {
              const room = rooms.get(currentRoomId);
              if (room) ensureActiveMembership(room, currentUserId);
            }
            break;
          }

          case 'join':
          case 'request_join': {
            const { roomId, name, isCreation, purpose: reqPurpose, googleEmail, googlePicture, tokenExpiresAt, avatar: userCustomAvatar } = msg;
            const userId = String(msg.userId || `user_${Math.random().toString(36).substring(2, 9)}`);
            currentRoomId = String(roomId || 'main-room').trim().toUpperCase();
            currentUserId = userId;

            const roomExists = rooms.has(currentRoomId);
            if (!isCreation && !roomExists) {
              ws.send(JSON.stringify({
                type: 'room_not_found',
                message: `Room #${currentRoomId} does not exist. Please check the room code or create a new room.`,
              }));
              return;
            }

            const room = getOrCreateRoom(currentRoomId, reqPurpose || 'video');
            if (isCreation && reqPurpose) {
              room.purpose = reqPurpose;
              if (reqPurpose === 'music' && room.mode === 'youtube') {
                room.mode = 'music';
              }
            }
            const isAdminPresent = hasActiveAdmin(room);

            // If user was ALREADY admitted in this room (or is an authorized member from active session):
            const isKnownMember = room.participants.has(userId) || room.authorizedMembers.has(userId) || msg.isReconnect;
            if (isKnownMember) {
              const memberRecord = room.authorizedMembers.get(userId);
              const wasAdmin =
                isUserAdmin(room, userId) ||
                Boolean(memberRecord?.isAdmin || memberRecord?.isHost) ||
                !isAdminPresent ||
                Boolean(isCreation);
              admitUserToRoom(room, userId, name, wasAdmin, ws, userCustomAvatar, googleEmail, googlePicture, tokenExpiresAt);
              break;
            }

            // If user is explicitly creating the room, or if the room has no active admin:
            if (isCreation || !isAdminPresent) {
              admitUserToRoom(room, userId, name, true, ws, userCustomAvatar, googleEmail, googlePicture, tokenExpiresAt);
            } else {
              // Room exists and has an active admin.
              // Enforce Admin Approval / Knocking Queue feature
              const avatar = userCustomAvatar || AVATARS[Math.abs(userId.split('').reduce((a, b) => a + b.charCodeAt(0), 0)) % AVATARS.length];
              const joinReq: PendingJoinRequest = {
                id: userId,
                name: (name || 'Guest').trim().substring(0, 24),
                avatar,
                ws,
                requestedAt: Date.now(),
                googleEmail,
                googlePicture,
                tokenExpiresAt,
              };

              room.pendingRequests.set(userId, joinReq);

              // Notify the guest that their request is waiting for admin approval
              const hostName = room.participants.get(room.hostId)?.participant.name || 'Room Admin';
              ws.send(JSON.stringify({
                type: 'join_pending',
                roomId: currentRoomId,
                hostName,
              }));

              // Send approval request to all active room admins
              notifyAllAdmins(room, {
                type: 'join_request_received',
                request: {
                  id: userId,
                  name: joinReq.name,
                  avatar: joinReq.avatar,
                  requestedAt: joinReq.requestedAt,
                  googleEmail: joinReq.googleEmail,
                  googlePicture: joinReq.googlePicture,
                },
              });
              notifyAllAdmins(room, {
                type: 'pending_requests_updated',
                requests: getPendingRequestsPayload(room),
              });
            }
            break;
          }

          case 'token_refresh': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            const now = Date.now();
            room.lastActiveAt = now;
            room.expiresAt = now + THREE_HOURS_MS;
            const p = room.participants.get(currentUserId);
            if (p) {
              p.participant.lastActiveAt = now;
              p.participant.tokenExpiresAt = msg.tokenExpiresAt || (now + 3600000);
            }
            ws.send(JSON.stringify({
              type: 'token_refresh_ack',
              success: true,
              serverTime: now,
              expiresAt: now + 3600000,
              roomExpiresAt: room.expiresAt,
            }));
            break;
          }

          case 'respond_join_request': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room || !isUserAdmin(room, currentUserId)) return;

            const { requestId, approved } = msg;
            const pending = room.pendingRequests.get(requestId);
            if (!pending) return;

            room.pendingRequests.delete(requestId);

            if (approved) {
              if (pending.ws.readyState === WebSocket.OPEN) {
                admitUserToRoom(
                  room, 
                  requestId, 
                  pending.name, 
                  false, 
                  pending.ws, 
                  pending.avatar, 
                  pending.googleEmail, 
                  pending.googlePicture, 
                  pending.tokenExpiresAt
                );
              }
            } else {
              if (pending.ws.readyState === WebSocket.OPEN) {
                pending.ws.send(JSON.stringify({
                  type: 'join_declined',
                  message: 'A room admin declined your request to join.',
                }));
              }
            }

            // Sync updated pending requests list to all active admins
            notifyAllAdmins(room, {
              type: 'pending_requests_updated',
              requests: getPendingRequestsPayload(room),
            });
            break;
          }

          case 'latency_report': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            const user = room.participants.get(currentUserId);
            if (user) {
              user.participant.latencyMs = msg.latencyMs || 0;
            }
            break;
          }

          case 'mode_change': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            // Anyone in room or host can switch mode
            room.mode = msg.mode;
            broadcastToRoom(room, {
              type: 'mode_updated',
              mode: room.mode,
            });

            const modeMsg: ChatMessage = {
              id: `sys-${Date.now()}`,
              senderId: 'system',
              senderName: 'Room System',
              senderColor: '#B9E4E8',
              content: `Room mode switched to ${room.mode === 'youtube' ? 'YouTube Synchronized Player' : room.mode === 'music' ? 'Synchronized Music Lounge' : 'Co-Browsing Web Viewer'}`,
              timestamp: Date.now(),
              type: 'system',
            };
            room.messages.push(modeMsg);
            broadcastToRoom(room, {
              type: 'chat_message',
              message: modeMsg,
            });
            break;
          }

          case 'music_play_track': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            const client = room.participants.get(currentUserId);
            const isAuthorizedAdmin = isUserAdmin(room, currentUserId) || !hasActiveAdmin(room);
            if (!isAuthorizedAdmin) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'Only room admins can select songs to play.',
              }));
              return;
            }

            const track = msg.track as MusicTrack;
            if (!track || !track.id) return;

            const now = Date.now();
            room.youtube.videoId = track.id;
            room.youtube.videoTitle = track.title;
            room.youtube.videoAuthor = track.artist || 'Artist';
            room.youtube.state = 'playing';
            room.youtube.currentTime = 0;
            room.youtube.lastUpdated = now;
            room.youtube.syncVersion = (room.youtube.syncVersion || 0) + 1;
            room.youtube.updatedBy = currentUserId;
            room.youtube.lastAction = 'change_video';
            room.youtube.activeControllerId = currentUserId;
            room.lastControllerId = currentUserId;
            room.lastControlActionAt = now;

            const historyItem: MusicHistoryItem = {
              ...track,
              playedAt: now,
              playedBy: client?.participant.name || 'Owner',
            };

            if (!room.musicHistory) room.musicHistory = [];
            room.musicHistory = [historyItem, ...room.musicHistory.filter((h) => h.id !== track.id)].slice(0, 30);

            broadcastToRoom(room, {
              type: 'youtube_sync',
              youtube: {
                ...room.youtube,
              },
              serverTime: now,
              triggeredBy: currentUserId,
              action: 'play',
            });

            broadcastToRoom(room, {
              type: 'music_history_updated',
              musicHistory: room.musicHistory,
            });

            const playMsg: ChatMessage = {
              id: `sys-${Date.now()}`,
              senderId: 'system',
              senderName: 'Room System',
              senderColor: '#B9E4E8',
              content: `Now Playing: "${track.title}" by ${track.artist}`,
              timestamp: Date.now(),
              type: 'system',
            };
            room.messages.push(playMsg);
            broadcastToRoom(room, {
              type: 'chat_message',
              message: playMsg,
            });
            break;
          }

          case 'music_queue_add': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            const client = room.participants.get(currentUserId);
            const track = msg.track as MusicTrack;
            if (!track || !track.id) return;

            if (!room.musicQueue) room.musicQueue = [];
            room.musicQueue.push(track);

            broadcastToRoom(room, {
              type: 'music_queue_updated',
              musicQueue: room.musicQueue,
            });

            const qMsg: ChatMessage = {
              id: `sys-${Date.now()}`,
              senderId: 'system',
              senderName: 'Room System',
              senderColor: '#B9E4E8',
              content: `${client?.participant.name || 'Someone'} added "${track.title}" to the queue`,
              timestamp: Date.now(),
              type: 'system',
            };
            room.messages.push(qMsg);
            broadcastToRoom(room, {
              type: 'chat_message',
              message: qMsg,
            });
            break;
          }

          case 'music_queue_remove': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            if (room.musicQueue && typeof msg.index === 'number') {
              room.musicQueue.splice(msg.index, 1);
              broadcastToRoom(room, {
                type: 'music_queue_updated',
                musicQueue: room.musicQueue,
              });
            }
            break;
          }

          case 'purpose_change': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            room.purpose = msg.purpose;
            if (msg.purpose === 'music') {
              room.mode = 'music';
            } else if (msg.purpose === 'video') {
              room.mode = 'youtube';
            }

            broadcastToRoom(room, {
              type: 'purpose_updated',
              purpose: room.purpose,
              mode: room.mode,
            });
            break;
          }

          case 'web_navigate': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            const client = room.participants.get(currentUserId);
            const isAuthorizedAdmin = isUserAdmin(room, currentUserId) || !hasActiveAdmin(room);

            if (!isAuthorizedAdmin) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'Only room admins can change the co-browsed website.',
              }));
              return;
            }

            let targetUrl = (msg.url || '').trim();
            if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
              targetUrl = `https://${targetUrl}`;
            }

            room.webBrowse = {
              url: targetUrl,
              title: msg.title || targetUrl,
              useProxy: !!msg.useProxy,
              lastUpdated: Date.now(),
              updatedBy: client?.participant.name || 'Owner',
              reloadCounter: (room.webBrowse.reloadCounter || 0) + (msg.action === 'reload' ? 1 : 0),
              bookmarks: room.webBrowse.bookmarks || [],
            };

            broadcastToRoom(room, {
              type: 'web_updated',
              webBrowse: room.webBrowse,
            });

            if (msg.action !== 'reload') {
              const navMsg: ChatMessage = {
                id: `sys-${Date.now()}`,
                senderId: 'system',
                senderName: 'Room System',
                senderColor: '#B9E4E8',
                content: `Navigated to ${targetUrl}`,
                timestamp: Date.now(),
                type: 'system',
              };
              room.messages.push(navMsg);
              broadcastToRoom(room, {
                type: 'chat_message',
                message: navMsg,
              });
            }
            break;
          }

          case 'web_interaction': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            const isAuthorizedAdmin = isUserAdmin(room, currentUserId) || !hasActiveAdmin(room);
            if (!isAuthorizedAdmin) return;

            if (!msg.action || typeof msg.action !== 'object' || typeof msg.action.kind !== 'string') return;
            const serializedSize = JSON.stringify(msg.action).length;
            if (serializedSize > 4096) return;

            room.lastActiveAt = Date.now();
            room.expiresAt = Date.now() + THREE_HOURS_MS;

            broadcastToRoom(room, {
              type: 'web_interaction',
              fromUserId: currentUserId,
              action: msg.action,
              timestamp: Date.now(),
            }, ws);
            break;
          }

          case 'web_add_bookmark': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            const client = room.participants.get(currentUserId);
            const isAuthorizedAdmin = isUserAdmin(room, currentUserId) || !hasActiveAdmin(room);
            if (!isAuthorizedAdmin) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'Only room admins can save room bookmarks.',
              }));
              return;
            }

            const bookmarkUrl = (msg.url || room.webBrowse.url || '').trim();
            if (!bookmarkUrl) return;

            const bookmarkName = (msg.name || room.webBrowse.title || bookmarkUrl).trim();
            const newBookmark = {
              id: `bm-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
              name: bookmarkName,
              url: bookmarkUrl,
              addedAt: Date.now(),
              addedBy: client?.participant.name || 'Owner',
              icon: msg.icon || 'star',
            };

            if (!room.webBrowse.bookmarks) {
              room.webBrowse.bookmarks = [];
            }

            // Replace existing if matching URL, otherwise insert at top
            const existingIdx = room.webBrowse.bookmarks.findIndex((b) => b.url === bookmarkUrl);
            if (existingIdx >= 0) {
              room.webBrowse.bookmarks[existingIdx] = newBookmark;
            } else {
              room.webBrowse.bookmarks.unshift(newBookmark);
            }

            broadcastToRoom(room, {
              type: 'web_updated',
              webBrowse: room.webBrowse,
            });

            const bmMsg: ChatMessage = {
              id: `sys-${Date.now()}`,
              senderId: 'system',
              senderName: 'Room System',
              senderColor: '#B9E4E8',
              content: `Saved "${bookmarkName}" to room bookmarks`,
              timestamp: Date.now(),
              type: 'system',
            };
            room.messages.push(bmMsg);
            broadcastToRoom(room, {
              type: 'chat_message',
              message: bmMsg,
            });
            break;
          }

          case 'web_delete_bookmark': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            const isAuthorizedAdmin = isUserAdmin(room, currentUserId) || !hasActiveAdmin(room);
            if (!isAuthorizedAdmin) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'Only room admins can remove room bookmarks.',
              }));
              return;
            }

            if (room.webBrowse.bookmarks && msg.bookmarkId) {
              room.webBrowse.bookmarks = room.webBrowse.bookmarks.filter((b) => b.id !== msg.bookmarkId);
              broadcastToRoom(room, {
                type: 'web_updated',
                webBrowse: room.webBrowse,
              });
            }
            break;
          }

          case 'youtube_control': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            if (!ensureActiveMembership(room, currentUserId)) return;

            // Authoritative Admin Verification (supports creator + assigned co-admins)
            const member = room.authorizedMembers.get(currentUserId);
            const isAuthorizedAdmin =
              isUserAdmin(room, currentUserId) ||
              Boolean(member?.isAdmin || member?.isHost) ||
              !hasActiveAdmin(room);

            if (!isAuthorizedAdmin) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'Only room admins can control playback and select videos.',
              }));
              return;
            }

            const { action, time, videoId, title, author, playbackRate } = msg;
            const now = Date.now();

            if (action === 'heartbeat') {
              // Single clock leader arbitration: ONLY the active controller can emit drift heartbeats.
              // Prevents competing multi-admin heartbeats from yanking the room back to an old playhead!
              const activeLeaderId = getActiveControllerId(room);
              if (currentUserId !== activeLeaderId) {
                break;
              }
              // Never allow an in-flight heartbeat to overwrite a recent explicit seek/play/pause
              if (now - room.lastControlActionAt < 3500) {
                break;
              }
              if (room.youtube.state !== 'playing') {
                break;
              }
              if (typeof time === 'number') {
                const projected = getAuthoritativeYouTubeTime(room.youtube);
                // Guard against stale/tab-throttled heartbeats jumping more than 4s away from server clock
                if (Math.abs(time - projected) > 4.0) {
                  break;
                }
                room.youtube.currentTime = time;
              }
              room.youtube.lastUpdated = now;
              room.youtube.activeControllerId = activeLeaderId;
              broadcastToRoom(room, {
                type: 'youtube_heartbeat_sync',
                youtube: {
                  ...room.youtube,
                  currentTime: room.youtube.currentTime,
                },
                serverTime: now,
                triggeredBy: currentUserId,
                action: 'heartbeat',
              });
              break;
            }

            // Explicit control action from ANY admin immediately becomes the authoritative room state
            if (action === 'play') {
              room.youtube.state = 'playing';
              if (typeof time === 'number') {
                room.youtube.currentTime = Math.max(0, time);
              }
              room.youtube.lastUpdated = now;
            } else if (action === 'pause') {
              room.youtube.state = 'paused';
              if (typeof time === 'number') {
                room.youtube.currentTime = Math.max(0, time);
              }
              room.youtube.lastUpdated = now;
            } else if (action === 'seek') {
              if (typeof time === 'number') {
                room.youtube.currentTime = Math.max(0, time);
              }
              room.youtube.lastUpdated = now;
            } else if (action === 'change_video') {
              if (videoId) {
                room.youtube.videoId = videoId;
                room.youtube.videoTitle = title || `Video (${videoId})`;
                room.youtube.videoAuthor = author || 'YouTube';
                room.youtube.state = 'playing';
                room.youtube.currentTime = 0;
                room.youtube.lastUpdated = now;

                const videoMsg: ChatMessage = {
                  id: `sys-${now}`,
                  senderId: 'system',
                  senderName: 'Room System',
                  senderColor: '#B9E4E8',
                  content: `Loaded new video: "${room.youtube.videoTitle}"`,
                  timestamp: now,
                  type: 'action',
                };
                room.messages.push(videoMsg);
                broadcastToRoom(room, {
                  type: 'chat_message',
                  message: videoMsg,
                });
              }
            } else if (action === 'rate') {
              if (typeof playbackRate === 'number') {
                room.youtube.playbackRate = playbackRate;
                room.youtube.currentTime = getAuthoritativeYouTubeTime(room.youtube);
                room.youtube.lastUpdated = now;
              }
            } else {
              break;
            }

            room.lastControllerId = currentUserId;
            room.lastControlActionAt = now;
            room.youtube.syncVersion = (room.youtube.syncVersion || 0) + 1;
            room.youtube.updatedBy = currentUserId;
            room.youtube.lastAction = action;
            room.youtube.activeControllerId = currentUserId;

            broadcastToRoom(room, {
              type: 'youtube_sync',
              youtube: {
                ...room.youtube,
                currentTime: room.youtube.currentTime,
              },
              serverTime: now,
              triggeredBy: currentUserId,
              action,
            });
            break;
          }

          case 'screen_share_status': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            const client = room.participants.get(currentUserId);
            if (msg.isSharing) {
              room.screenShare = {
                sharingPeerId: currentUserId,
                sharingPeerName: client?.participant.name || 'Participant',
                hasAudio: !!msg.hasAudio,
                motionPreset: msg.motionPreset || 'cinema',
                startedAt: Date.now(),
              };
              if (client) client.participant.isScreenSharing = true;
            } else {
              if (room.screenShare.sharingPeerId === currentUserId) {
                room.screenShare = {
                  sharingPeerId: null,
                  sharingPeerName: null,
                  hasAudio: true,
                  motionPreset: 'cinema',
                };
              }
              if (client) client.participant.isScreenSharing = false;
            }

            broadcastToRoom(room, {
              type: 'screen_share_updated',
              screenShare: room.screenShare,
              participants: Array.from(room.participants.values()).map(p => p.participant),
            });
            break;
          }

          case 'webrtc_signal': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            const targetPeer = room.participants.get(msg.targetPeerId);
            if (targetPeer && targetPeer.ws.readyState === WebSocket.OPEN) {
              targetPeer.ws.send(JSON.stringify({
                type: 'webrtc_signal',
                fromPeerId: currentUserId,
                signal: msg.signal,
                channel: msg.channel === 'voice' ? 'voice' : 'screen',
              }));
            }
            break;
          }

          case 'voice_audio_chunk': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            const sender = room.participants.get(currentUserId);
            if (!sender) return;

            const canSendAudio =
              (sender.participant.canSpeak || sender.participant.isHost || sender.participant.isCreator) &&
              !sender.participant.isMicMuted;
            if (!canSendAudio) return;

            const pcm = typeof msg.pcm === 'string' ? msg.pcm : '';
            if (!pcm || pcm.length > 65536) return;
            const sampleRate = typeof msg.sampleRate === 'number' ? msg.sampleRate : 16000;
            const targetPeerIds: string[] = Array.isArray(msg.targetPeerIds)
              ? msg.targetPeerIds.filter((id: unknown): id is string => typeof id === 'string' && id !== currentUserId)
              : [];

            const payload = JSON.stringify({
              type: 'voice_audio_chunk',
              fromPeerId: currentUserId,
              pcm,
              sampleRate,
            });

            if (targetPeerIds.length > 0) {
              targetPeerIds.forEach((peerId) => {
                const target = room.participants.get(peerId);
                if (target && target.ws.readyState === WebSocket.OPEN) {
                  try {
                    target.ws.send(payload);
                  } catch {}
                }
              });
            }
            break;
          }

          case 'chat_message': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            if (!ensureActiveMembership(room, currentUserId)) return;

            const client = room.participants.get(currentUserId);
            const content = typeof msg.content === 'string' ? msg.content.trim().substring(0, 500) : '';

            let replyTo: ChatReplyRef | undefined;
            if (msg.replyTo && typeof msg.replyTo === 'object' && typeof msg.replyTo.id === 'string') {
              replyTo = {
                id: String(msg.replyTo.id).slice(0, 64),
                senderName: String(msg.replyTo.senderName || 'Member').slice(0, 32),
                content: String(msg.replyTo.content || '').slice(0, 140),
              };
            }

            let attachment: ChatAttachment | undefined;
            if (
              msg.attachment &&
              typeof msg.attachment === 'object' &&
              (msg.attachment.kind === 'sticker' || msg.attachment.kind === 'gif') &&
              typeof msg.attachment.id === 'string'
            ) {
              attachment = {
                kind: msg.attachment.kind,
                id: String(msg.attachment.id).slice(0, 48),
                label: String(msg.attachment.label || '').slice(0, 64),
                subtitle: typeof msg.attachment.subtitle === 'string' ? msg.attachment.subtitle.slice(0, 80) : undefined,
              };
            }

            if (!content && !attachment) return;

            const chatMsg: ChatMessage = {
              id: `msg-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
              senderId: currentUserId,
              senderName: client?.participant.name || 'Viewer',
              senderColor: client?.participant.color || '#3b82f6',
              content,
              timestamp: Date.now(),
              type: 'chat',
              ...(replyTo ? { replyTo } : {}),
              ...(attachment ? { attachment } : {}),
            };

            room.messages.push(chatMsg);
            if (room.messages.length > 200) {
              room.messages.shift();
            }

            broadcastToRoom(room, {
              type: 'chat_message',
              message: chatMsg,
            });
            break;
          }

          case 'typing_status': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            if (!ensureActiveMembership(room, currentUserId)) return;

            const client = room.participants.get(currentUserId);
            broadcastToRoom(
              room,
              {
                type: 'typing_status',
                userId: currentUserId,
                userName: client?.participant.name || 'Someone',
                isTyping: Boolean(msg.isTyping),
              },
              ws
            );
            break;
          }

          case 'mood_change': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            const isAuthorizedAdmin = isUserAdmin(room, currentUserId) || !hasActiveAdmin(room);
            if (!isAuthorizedAdmin) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'Only room host or co-admins can change the room mood theme.',
              }));
              return;
            }

            const validMoods: RoomMoodId[] = [
              'kivo-neon',
              'midnight-cinema',
              'sunset-chill',
              'aurora-mint',
              'cherry-pop',
            ];
            if (!validMoods.includes(msg.moodTheme)) return;

            room.moodTheme = msg.moodTheme;
            const client = room.participants.get(currentUserId);

            broadcastToRoom(room, {
              type: 'mood_updated',
              moodTheme: room.moodTheme,
              changedBy: client?.participant.name || 'Host',
            });
            break;
          }

          case 'create_poll': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            if (!ensureActiveMembership(room, currentUserId)) return;

            const question = typeof msg.question === 'string' ? msg.question.trim().slice(0, 140) : '';
            const rawOptions = Array.isArray(msg.options) ? msg.options : [];
            const cleanOptions = rawOptions
              .map((opt: any) => (typeof opt === 'string' ? opt.trim().slice(0, 60) : ''))
              .filter(Boolean)
              .slice(0, 4);

            if (!question || cleanOptions.length < 2) return;

            const client = room.participants.get(currentUserId);
            const pollId = `poll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const poll: RoomPoll = {
              id: pollId,
              question,
              options: cleanOptions.map((text: string, i: number) => ({
                id: `${pollId}-opt-${i}`,
                text,
                voterIds: [],
              })),
              createdBy: currentUserId,
              createdByName: client?.participant.name || 'Member',
              createdAt: Date.now(),
              isClosed: false,
            };

            if (!room.polls) room.polls = [];
            room.polls.push(poll);
            if (room.polls.length > 20) {
              room.polls.shift();
            }

            const pollMsg: ChatMessage = {
              id: `msg-${pollId}`,
              senderId: currentUserId,
              senderName: client?.participant.name || 'Member',
              senderColor: client?.participant.color || '#FF3399',
              content: question,
              timestamp: Date.now(),
              type: 'poll',
              pollId,
            };
            room.messages.push(pollMsg);
            if (room.messages.length > 200) room.messages.shift();

            broadcastToRoom(room, {
              type: 'polls_updated',
              polls: room.polls,
            });
            broadcastToRoom(room, {
              type: 'chat_message',
              message: pollMsg,
            });
            break;
          }

          case 'vote_poll': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            if (!ensureActiveMembership(room, currentUserId)) return;

            const poll = room.polls?.find((p) => p.id === msg.pollId);
            if (!poll || poll.isClosed) return;

            const targetOpt = poll.options.find((o) => o.id === msg.optionId);
            if (!targetOpt) return;

            const alreadyVotedThis = targetOpt.voterIds.includes(currentUserId);
            poll.options.forEach((o) => {
              o.voterIds = o.voterIds.filter((id) => id !== currentUserId);
            });
            if (!alreadyVotedThis) {
              targetOpt.voterIds.push(currentUserId);
            }

            broadcastToRoom(room, {
              type: 'polls_updated',
              polls: room.polls,
            });
            break;
          }

          case 'close_poll': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            const poll = room.polls?.find((p) => p.id === msg.pollId);
            if (!poll) return;

            const canClose = poll.createdBy === currentUserId || isUserAdmin(room, currentUserId);
            if (!canClose) return;

            poll.isClosed = true;
            broadcastToRoom(room, {
              type: 'polls_updated',
              polls: room.polls,
            });
            break;
          }

          case 'reaction': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            if (!ensureActiveMembership(room, currentUserId)) return;

            const client = room.participants.get(currentUserId);
            broadcastToRoom(room, {
              type: 'reaction',
              senderName: client?.participant.name || 'Viewer',
              emoji: msg.emoji || '❤️',
              id: `react-${Date.now()}-${Math.random()}`,
              silent: Boolean(msg.silent),
            });
            break;
          }

          case 'set_admin_access': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            // Server-authoritative check: caller must be an active admin in this room
            if (!room.participants.has(currentUserId) || !isUserAdmin(room, currentUserId)) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'Only room admins can assign or revoke admin access.',
              }));
              return;
            }

            const targetUserId = typeof msg.targetUserId === 'string' ? msg.targetUserId.trim() : '';
            const grantAdmin = Boolean(msg.isAdmin);
            if (!targetUserId || typeof msg.isAdmin !== 'boolean') return;

            // Hard immutable rule: no admin (2nd admin or onward) can ever unassign the room creator
            if (targetUserId === room.creatorId && !grantAdmin) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'The creator of the room cannot be unassigned from admin access.',
              }));
              return;
            }

            // Prevent self-unassignment
            if (targetUserId === currentUserId && !grantAdmin) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'You cannot unassign your own admin access.',
              }));
              return;
            }

            const targetClient = room.participants.get(targetUserId);
            if (!targetClient) return;

            const alreadyAdmin = isUserAdmin(room, targetUserId);
            if (alreadyAdmin === grantAdmin) return;

            if (grantAdmin) {
              room.adminIds.add(targetUserId);
            } else {
              room.adminIds.delete(targetUserId);
            }

            syncParticipantRoles(room);

            const actorName = room.participants.get(currentUserId)?.participant.name || 'An admin';
            const targetName = targetClient.participant.name;

            broadcastToRoom(room, {
              type: 'admin_roles_updated',
              creatorId: room.creatorId,
              adminIds: Array.from(room.adminIds),
              hostId: room.hostId,
              participants: Array.from(room.participants.values()).map(p => p.participant),
            });

            // Sync pending join requests queue for newly promoted/demoted user
            if (targetClient.ws.readyState === WebSocket.OPEN) {
              targetClient.ws.send(JSON.stringify({
                type: 'pending_requests_updated',
                requests: grantAdmin ? getPendingRequestsPayload(room) : [],
              }));
            }

            const roleSysMsg: ChatMessage = {
              id: `sys-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
              senderId: 'system',
              senderName: 'Room System',
              senderColor: '#B9E4E8',
              content: grantAdmin
                ? `${actorName} assigned admin access to ${targetName}.`
                : `${actorName} removed admin access from ${targetName}.`,
              timestamp: Date.now(),
              type: 'system',
            };
            room.messages.push(roleSysMsg);
            broadcastToRoom(room, {
              type: 'chat_message',
              message: roleSysMsg,
            });
            break;
          }

          case 'set_speaking_access': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room || !isUserAdmin(room, currentUserId)) {
              ws.send(JSON.stringify({ type: 'error', message: 'Only room admins can grant or revoke speaking access.' }));
              return;
            }

            const targetUserId = typeof msg.targetUserId === 'string' ? msg.targetUserId.trim() : '';
            const canSpeak = Boolean(msg.canSpeak);
            if (!targetUserId) return;

            if (targetUserId === room.creatorId && !canSpeak) {
              ws.send(JSON.stringify({ type: 'error', message: 'The room creator speaking access cannot be revoked.' }));
              return;
            }

            const targetClient = room.participants.get(targetUserId);
            if (targetClient) {
              targetClient.participant.canSpeak = canSpeak;
              targetClient.participant.isMicMuted = true;
            }

            broadcastToRoom(room, {
              type: 'speaking_access_updated',
              targetUserId,
              canSpeak,
              participants: Array.from(room.participants.values()).map(p => p.participant),
            });
            break;
          }

          case 'set_mic_mute': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            const targetUserId = typeof msg.targetUserId === 'string' ? msg.targetUserId.trim() : '';
            const isMuted = Boolean(msg.isMuted);
            const isSelf = targetUserId === currentUserId;

            const callerIsCreator = room.creatorId === currentUserId;
            const callerIsAdmin = isUserAdmin(room, currentUserId);
            const targetIsAdmin = isUserAdmin(room, targetUserId);
            const targetIsCreator = targetUserId === room.creatorId;

            if (!isSelf) {
              if (!isMuted) {
                ws.send(JSON.stringify({ type: 'error', message: 'You cannot unmute another participant\'s microphone.' }));
                return;
              }
              if (!callerIsAdmin) {
                ws.send(JSON.stringify({ type: 'error', message: 'Only room admins can mute other users.' }));
                return;
              }
              if (!callerIsCreator && (targetIsAdmin || targetIsCreator)) {
                ws.send(JSON.stringify({ type: 'error', message: 'Admins cannot mute other admins or the creator.' }));
                return;
              }
            } else {
              const client = room.participants.get(currentUserId);
              if (
                isMuted === false &&
                !client?.participant.isHost &&
                !client?.participant.isCreator &&
                !client?.participant.canSpeak
              ) {
                ws.send(JSON.stringify({ type: 'error', message: 'You do not have speaking permission granted by the room creator or admin.' }));
                return;
              }
            }

            const targetClient = room.participants.get(targetUserId);
            if (targetClient) {
              targetClient.participant.isMicMuted = isMuted;
            }

            broadcastToRoom(room, {
              type: 'mic_mute_updated',
              targetUserId,
              isMuted,
              participants: Array.from(room.participants.values()).map(p => p.participant),
            });
            break;
          }

          case 'set_allow_buzz': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            const client = room.participants.get(currentUserId);
            if (!client) return;

            const allowBuzz = Boolean(msg.allowBuzz);
            client.participant.allowBuzz = allowBuzz;

            broadcastToRoom(room, {
              type: 'buzz_preference_updated',
              targetUserId: currentUserId,
              allowBuzz,
              participants: Array.from(room.participants.values()).map(p => p.participant),
            });
            break;
          }

          case 'buzz_user': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            if (!ensureActiveMembership(room, currentUserId)) return;

            const targetUserId = typeof msg.targetUserId === 'string' ? msg.targetUserId.trim() : '';
            if (!targetUserId || targetUserId === currentUserId) return;

            const senderClient = room.participants.get(currentUserId);
            const targetClient = room.participants.get(targetUserId);
            if (!senderClient || !targetClient) return;

            if (targetClient.participant.allowBuzz === false) {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({
                  type: 'error',
                  message: `${targetClient.participant.name} has disabled buzz notifications.`,
                }));
              }
              return;
            }

            if (targetClient.ws.readyState === WebSocket.OPEN) {
              targetClient.ws.send(JSON.stringify({
                type: 'buzzed',
                id: `buzz-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                fromUserId: currentUserId,
                fromUserName: senderClient.participant.name,
                fromUserAvatar: senderClient.participant.avatar,
                timestamp: Date.now(),
              }));
            }
            break;
          }

          case 'claim_host': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            // Protect creator and active admins
            if (hasActiveAdmin(room) && !isUserAdmin(room, currentUserId)) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'An admin is currently active in the session.',
              }));
              return;
            }

            const targetHostId = typeof msg.targetUserId === 'string' && msg.targetUserId ? msg.targetUserId : currentUserId;
            if (!room.participants.has(targetHostId)) return;

            room.adminIds.add(targetHostId);
            syncParticipantRoles(room);

            broadcastToRoom(room, {
              type: 'admin_roles_updated',
              creatorId: room.creatorId,
              adminIds: Array.from(room.adminIds),
              hostId: room.hostId,
              participants: Array.from(room.participants.values()).map(p => p.participant),
            });
            break;
          }

          case 'kick_participant': {
            if (!currentRoomId || !currentUserId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;

            // Security check: Only active room admins can kick participants
            if (!room.participants.has(currentUserId) || !isUserAdmin(room, currentUserId)) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'Only room admins have permission to remove participants.',
              }));
              return;
            }

            const { targetUserId, reason } = msg;
            if (!targetUserId || targetUserId === currentUserId) return; // Cannot kick oneself

            // Hard immutable rule: nobody can kick the creator of the room
            if (targetUserId === room.creatorId) {
              ws.send(JSON.stringify({
                type: 'error',
                message: 'The creator of the room cannot be removed.',
              }));
              return;
            }

            const targetClient = room.participants.get(targetUserId);
            if (!targetClient) return;

            const targetName = targetClient.participant.name;
            const kickReason = reason || 'Connection congestion / latency exceeded threshold';

            // Direct notification to target user before closing their connection
            if (targetClient.ws.readyState === WebSocket.OPEN) {
              targetClient.ws.send(JSON.stringify({
                type: 'kicked',
                reason: kickReason,
                kickedBy: room.participants.get(currentUserId)?.participant.name || 'Room Admin',
              }));
              try {
                targetClient.ws.close(4001, 'Kicked by admin');
              } catch (e) {}
            }

            // Remove participant and revoke their admin status / authorization
            room.participants.delete(targetUserId);
            room.adminIds.delete(targetUserId);
            room.authorizedMembers.delete(targetUserId);
            if (room.disconnectTimers.has(targetUserId)) {
              clearTimeout(room.disconnectTimers.get(targetUserId)!);
              room.disconnectTimers.delete(targetUserId);
            }

            // If kicked user was sharing screen, reset screen share state
            if (room.screenShare.sharingPeerId === targetUserId) {
              room.screenShare = {
                sharingPeerId: null,
                sharingPeerName: null,
                hasAudio: true,
                motionPreset: 'cinema',
              };
            }

            // System chat notice
            const kickSysMsg: ChatMessage = {
              id: `sys-${Date.now()}`,
              senderId: 'system',
              senderName: 'Room System',
              senderColor: '#B9E4E8',
              content: `${targetName} was removed from the room (${kickReason}).`,
              timestamp: Date.now(),
              type: 'system',
            };
            room.messages.push(kickSysMsg);

            broadcastToRoom(room, {
              type: 'participant_kicked',
              kickedUserId: targetUserId,
              kickedUserName: targetName,
              reason: kickReason,
              creatorId: room.creatorId,
              adminIds: Array.from(room.adminIds),
              participants: Array.from(room.participants.values()).map(p => p.participant),
              screenShare: room.screenShare,
            });

            broadcastToRoom(room, {
              type: 'chat_message',
              message: kickSysMsg,
            });
            break;
          }

          case 'request_full_sync': {
            if (!currentRoomId) return;
            const room = rooms.get(currentRoomId);
            if (!room) return;
            if (currentUserId) ensureActiveMembership(room, currentUserId);
            ws.send(JSON.stringify({
              type: 'full_sync',
              roomState: getRoomSnapshot(room),
              serverTime: Date.now(),
            }));
            break;
          }
        }
      } catch (err) {
        console.error('WebSocket message parsing error:', err);
      }
    });

    ws.on('close', () => {
      if (currentRoomId && currentUserId) {
        const room = rooms.get(currentRoomId);
        if (room) {
          // If the user was in pending requests waiting for approval, only remove if THIS socket matches
          const pendingReq = room.pendingRequests.get(currentUserId);
          if (pendingReq && pendingReq.ws === ws) {
            room.pendingRequests.delete(currentUserId);
            notifyAllAdmins(room, {
              type: 'pending_requests_updated',
              requests: getPendingRequestsPayload(room),
            });
          }

          // CRITICAL: Only schedule a disconnect timer if THIS closing socket is still the user's ACTIVE socket.
          // If the user already reconnected on a newer socket, ignore the stale socket's close event!
          const activeClient = room.participants.get(currentUserId);
          if (activeClient && activeClient.ws === ws) {
            if (room.disconnectTimers.has(currentUserId)) {
              clearTimeout(room.disconnectTimers.get(currentUserId)!);
            }

            const departingUserId = currentUserId;
            const closingWs = ws;
            const timer = setTimeout(() => {
              room.disconnectTimers.delete(departingUserId);
              const departing = room.participants.get(departingUserId);
              // Double-check before removing: abort if user reconnected on a newer or currently open socket
              if (!departing || departing.ws !== closingWs || departing.ws.readyState === WebSocket.OPEN) {
                return;
              }
              finalizeParticipantLeave(room, departingUserId, true);
            }, 25000); // 25s reconnection buffer

            room.disconnectTimers.set(currentUserId, timer);
          }
        }
      }
    });
  });

  // Background room retention cleaner: preserves watch party rooms for at least 3 hours
  setInterval(() => {
    const now = Date.now();
    for (const [roomId, room] of rooms.entries()) {
      if (room.participants.size === 0 && (now - room.lastActiveAt > THREE_HOURS_MS)) {
        if (room.syncInterval) clearInterval(room.syncInterval);
        rooms.delete(roomId);
        console.log(`[SyncStream] Cleaned up inactive room #${roomId} after 3+ hours.`);
      }
    }
  }, 60000);

  // Mount Vite middleware in development or static in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    const distIndexPath = path.join(distPath, 'index.html');
    app.use(express.static(distPath, { index: false }));
    app.get('*', (req, res) => {
      const clientId = (process.env.VITE_ADSENSE_CLIENT_ID || '').trim();
      if (/^ca-pub-\d{10,20}$/.test(clientId) && fs.existsSync(distIndexPath)) {
        try {
          let html = fs.readFileSync(distIndexPath, 'utf-8');
          const adSenseTags = [
            `<meta name="google-adsense-account" content="${clientId}" />`,
            `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${clientId}" crossorigin="anonymous"></script>`,
          ].join('\n    ');
          if (!html.includes('google-adsense-account')) {
            html = html.replace('</head>', `    ${adSenseTags}\n  </head>`);
          }
          res.type('text/html; charset=utf-8').send(html);
          return;
        } catch (err) {
          console.error('[AdSense] Failed to inject head tags into dist/index.html:', err);
        }
      }
      res.sendFile(distIndexPath);
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SyncStream Watch Party server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
