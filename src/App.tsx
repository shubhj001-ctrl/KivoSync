import React, { useEffect, useState, useRef, useCallback } from 'react';
import type { 
  RoomState, 
  Participant, 
  ChatMessage, 
  FloatingReaction, 
  RoomMode, 
  RoomPurpose,
  MusicTrack,
  MusicHistoryItem,
  YouTubeState,
  HealthCongestionAlert,
  JitterBufferStats,
  WebInteractionAction,
  WebInteractionPacket,
  ChatReplyRef,
  ChatAttachment,
  RoomMoodId,
  TypingUser,
} from './types';
import { Header } from './components/Header';
import { YouTubeView } from './components/YouTubeView';
import { MusicLoungeView } from './components/MusicLoungeView';
import { WebCoBrowseView } from './components/WebCoBrowseView';
import { ChatSidebar } from './components/ChatSidebar';
import { MobileWatchlistTab } from './components/MobileWatchlistTab';
import { FloatingReactionsOverlay } from './components/FloatingReactionsOverlay';
import { RoomJoinModal } from './components/RoomJoinModal';
import { HealthMonitorAlertBanner } from './components/HealthMonitorAlertBanner';
import { RoomHealthModal } from './components/RoomHealthModal';
import { KickedNotificationModal } from './components/KickedNotificationModal';
import { 
  ICE_SERVERS, 
  optimizeSenderParameters, 
  setLowLatencyJitterBuffer,
  createAdaptiveJitterBuffer,
  AdaptiveJitterBufferController 
} from './utils/webrtc';
import {
  saveActiveRoomSession,
  updateActiveRoomSession,
  clearActiveRoomSession,
} from './services/roomSession';
import type { JoinRequest, ConnectionStatus } from './types';
import { AlertTriangle, Vibrate, Volume2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  playMessageNotificationSound,
  playLobbyApprovalSound,
  playRoomWelcomeSound,
  playReactionPopSound,
  playMobileBuzzTone,
  unlockSoundEffects,
} from './utils/audio';
import { AvatarIcon } from './utils/icons';
import { useTheme } from './hooks/useTheme';
import { useVoiceChat } from './hooks/useVoiceChat';
import { LegalPages, type PublicPagePath } from './components/LegalPages';
import { ensureAdSenseScript } from './utils/adsense';
import { KivoRefreshSplash } from './components/KivoMonogram';

function resolvePublicPagePath(pathname: string): PublicPagePath {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/about' || clean === '/privacy' || clean === '/terms' || clean === '/contact') {
    return clean;
  }
  return '/';
}

const PUBLIC_PAGE_TITLES: Record<PublicPagePath, string> = {
  '/': 'Kivo Sync - Synchronized Video & Music Rooms',
  '/about': 'About Kivo Sync - Synchronized Video & Music Rooms',
  '/privacy': 'Privacy Policy - Kivo Sync',
  '/terms': 'Terms of Service - Kivo Sync',
  '/contact': 'Contact Support - Kivo Sync',
};

export default function App() {
  // Always land cleanly on the main web URL on refresh with no pre-filled room code.
  // Only honor ?room=... on fresh direct invite navigation (non-reload).
  const initialLandingRef = useRef<{ hasSharedLink: boolean; initialRoomFromUrl: string | null } | null>(null);
  if (initialLandingRef.current === null) {
    let sharedLink = false;
    let roomFromUrl: string | null = null;

    if (typeof window !== 'undefined') {
      clearActiveRoomSession();

      const navEntry =
        typeof performance !== 'undefined'
          ? (performance.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined)
          : undefined;
      const isPageReload = navEntry?.type === 'reload';

      const url = new URL(window.location.href);
      const urlRoom = url.searchParams.get('room');

      if (urlRoom && !isPageReload) {
        sharedLink = true;
        roomFromUrl = urlRoom;
      } else if (url.searchParams.has('room')) {
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    }
    initialLandingRef.current = {
      hasSharedLink: sharedLink,
      initialRoomFromUrl: roomFromUrl,
    };
  }

  const [hasSharedLink, setHasSharedLink] = useState(initialLandingRef.current.hasSharedLink);
  const [showRefreshSplash, setShowRefreshSplash] = useState(() => !initialLandingRef.current?.hasSharedLink);
  const { theme, toggleTheme } = useTheme();
  const [activePage, setActivePage] = useState<PublicPagePath>(() =>
    typeof window !== 'undefined' ? resolvePublicPagePath(window.location.pathname) : '/'
  );

  const handleNavigatePage = useCallback((nextPage: PublicPagePath) => {
    setActivePage(nextPage);
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== nextPage) {
        window.history.pushState({}, '', nextPage);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      document.title = PUBLIC_PAGE_TITLES[nextPage];
    }
  }, []);

  useEffect(() => {
    if (!showRefreshSplash) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      setShowRefreshSplash(false);
    }, prefersReduced ? 280 : 1150);
    return () => window.clearTimeout(timer);
  }, [showRefreshSplash]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    document.title = PUBLIC_PAGE_TITLES[activePage];
    const handlePopState = () => {
      const resolved = resolvePublicPagePath(window.location.pathname);
      setActivePage(resolved);
      document.title = PUBLIC_PAGE_TITLES[resolved];
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activePage]);

  // Connection and Session state
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [userName, setUserName] = useState<string>(() => {
    try {
      return localStorage.getItem('syncstream_username') || '';
    } catch {
      return '';
    }
  });
  const [roomId, setRoomId] = useState<string>(initialLandingRef.current.initialRoomFromUrl || '');
  const [hasJoined, setHasJoined] = useState(false);

  useEffect(() => {
    if (!hasJoined) {
      ensureAdSenseScript();
    }
  }, [hasJoined]);
  const [isPendingApproval, setIsPendingApproval] = useState(false);
  const [isDeclined, setIsDeclined] = useState(false);
  const [declinedMessage, setDeclinedMessage] = useState('');
  const [pendingApprovalRequests, setPendingApprovalRequests] = useState<JoinRequest[]>([]);
  const [buzzAlert, setBuzzAlert] = useState<{
    id: string;
    fromUserId: string;
    fromUserName: string;
    fromUserAvatar: string;
    timestamp: number;
    shouldVibrate?: boolean;
  } | null>(null);
  const buzzAlertTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pendingMobileBuzzVibrateUntilRef = useRef<number>(0);

  // Mutable refs to eliminate all stale closure bugs across reconnects
  const userNameRef = useRef<string>('');
  userNameRef.current = userName;
  const hasJoinedRef = useRef(hasJoined);
  hasJoinedRef.current = hasJoined;
  const isKickedRef = useRef(false);
  const roomIdRef = useRef(roomId);
  roomIdRef.current = roomId;
  const isChatOpenRef = useRef(true);
  const isMobileScreenRef = useRef(false);

  // Connection vitality, heartbeat watchdog, and outbox buffer
  const pendingOutboxRef = useRef<any[]>([]);
  const lastPongReceivedAt = useRef<number>(Date.now());
  const watchdogIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const pingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isConnectingRef = useRef<boolean>(false);

  const [currentUser, setCurrentUser] = useState<Participant | null>(null);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [latestWebInteraction, setLatestWebInteraction] = useState<WebInteractionPacket | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [latencyMs, setLatencyMs] = useState(0);

  // Automated Health Monitor & Connection Congestion state
  const [isHealthModalOpen, setIsHealthModalOpen] = useState(false);
  const [latencyThresholdMs, setLatencyThresholdMs] = useState(250);
  const [isAutoMonitorEnabled, setIsAutoMonitorEnabled] = useState(true);
  const [congestionAlerts, setCongestionAlerts] = useState<HealthCongestionAlert[]>([]);
  const dismissedAlertsRef = useRef<Map<string, number>>(new Map());

  // Kicked Notification state
  const [isKicked, setIsKicked] = useState(false);
  const [kickReason, setKickReason] = useState('');
  const [serverNotice, setServerNotice] = useState<string | null>(null);
  const serverNoticeTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Adaptive Jitter Buffer state
  const [jitterStats, setJitterStats] = useState<JitterBufferStats>({
    currentTargetMs: 45,
    measuredJitterMs: 0,
    packetLossPercent: 0,
    mode: 'adaptive',
    qualityStatus: 'optimal',
  });
  const jitterModeRef = useRef<'adaptive' | 'ultra-low' | 'stable'>('adaptive');
  const adaptiveJitterControllers = useRef<Map<string, AdaptiveJitterBufferController>>(new Map());

  // Mobile layout state: default to 'chat'
  const [mobileTab, setMobileTab] = useState<'chat' | 'watchlist'>('chat');
  const [resyncNotice, setResyncNotice] = useState<string | null>(null);
  const mobileTabRef = useRef<'chat' | 'watchlist'>('chat');
  mobileTabRef.current = mobileTab;
  const [isMobileScreen, setIsMobileScreen] = useState(() => {
    return typeof window !== 'undefined' ? (window.innerWidth < 768 || (window.innerWidth > window.innerHeight && window.innerHeight <= 520)) : false;
  });
  isMobileScreenRef.current = isMobileScreen;

  // Toggle between Live Chat and active YouTube Search Library ("What to Watch") on mobile
  const handleToggleMobileWatchSearch = useCallback(() => {
    setMobileTab((prev) => {
      if (prev === 'watchlist') {
        setUnreadCount(0);
        return 'chat';
      }
      return 'watchlist';
    });
  }, []);

  // Return to Live Chat if room mode switches away from YouTube Watch Party
  useEffect(() => {
    if (roomState?.mode && roomState.mode !== 'youtube' && mobileTab === 'watchlist') {
      setMobileTab('chat');
      setUnreadCount(0);
    }
  }, [roomState?.mode, mobileTab]);

  // Track fullscreen and phone landscape orientation
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMobileLandscape, setIsMobileLandscape] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (window.innerWidth > window.innerHeight && window.innerHeight <= 520);
  });

  // Track resize and orientation for mobile vs desktop and landscape detection
  useEffect(() => {
    const handleResize = () => {
      const isLandscape = window.innerWidth > window.innerHeight && window.innerHeight <= 520;
      setIsMobileLandscape(isLandscape);
      setIsMobileScreen(window.innerWidth < 768 || isLandscape);
      if (!document.fullscreenElement && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    document.addEventListener('fullscreenchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      document.removeEventListener('fullscreenchange', handleResize);
    };
  }, [isFullscreen]);

  // If a mobile buzz arrived before first touch (e.g., right after page refresh), vibrate on next touch
  useEffect(() => {
    const flushPendingVibration = () => {
      if (Date.now() < pendingMobileBuzzVibrateUntilRef.current) {
        pendingMobileBuzzVibrateUntilRef.current = 0;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate([200, 100, 200]);
          } catch {}
        }
      }
    };
    window.addEventListener('pointerdown', flushPendingVibration, { passive: true });
    window.addEventListener('touchend', flushPendingVibration, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', flushPendingVibration);
      window.removeEventListener('touchend', flushPendingVibration);
    };
  }, []);

  // WebRTC state
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const peerConnections = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const motionPresetRef = useRef<'cinema' | 'smooth' | 'balanced'>('cinema');

  // Track active renegotiation and re-offer attempts per peer
  const reOfferAttemptsRef = useRef<Map<string, { attempts: number; timer?: NodeJS.Timeout }>>(new Map());
  const playedMessageIdsRef = useRef<Set<string>>(new Set());
  const currentUserRef = useRef<Participant | null>(null);
  const roomStateRef = useRef<RoomState | null>(null);
  const initiateCallToPeerRef = useRef<((targetPeerId: string, stream: MediaStream) => Promise<void>) | null>(null);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    roomStateRef.current = roomState;
  }, [roomState]);

  // Keep localStreamRef in sync with state
  useEffect(() => {
    localStreamRef.current = localStream;
  }, [localStream]);

  // Clean up WebRTC peer connection for a specific peer with aggressive host re-offer mechanism
  const cleanupPeer = useCallback(async (peerId: string, force: boolean = false) => {
    const isHost = currentUserRef.current?.isHost || (roomStateRef.current?.hostId === currentUserRef.current?.id);
    const hasLocalBroadcast = !!localStreamRef.current;
    const previousAttempt = reOfferAttemptsRef.current.get(peerId);

    // If connection interrupted, host should attempt a SINGLE silent WebRTC renegotiation before flagging peer as disconnected
    if (!force && isHost && hasLocalBroadcast && (!previousAttempt || previousAttempt.attempts === 0)) {
      console.log(`[WebRTC Host Re-Offer] Interrupted connection detected with peer ${peerId}. Attempting single silent WebRTC renegotiation...`);

      // Set fallback timer: if silent renegotiation does not restore connectivity within 4s, proceed to final cleanup
      const fallbackTimer = setTimeout(() => {
        console.warn(`[WebRTC Host Re-Offer] Silent renegotiation with peer ${peerId} timed out. Flagging peer as disconnected.`);
        cleanupPeer(peerId, true);
      }, 4000);

      reOfferAttemptsRef.current.set(peerId, {
        attempts: 1,
        timer: fallbackTimer,
      });

      try {
        const pc = peerConnections.current.get(peerId);
        if (pc && pc.signalingState !== 'closed') {
          // Verify tracks are properly attached
          if (localStreamRef.current) {
            const senders = pc.getSenders();
            localStreamRef.current.getTracks().forEach((track) => {
              const existingSender = senders.find((s) => s.track?.kind === track.kind);
              if (existingSender) {
                existingSender.replaceTrack(track).catch(() => {});
                optimizeSenderParameters(existingSender, motionPresetRef.current);
              } else {
                const newSender = pc.addTrack(track, localStreamRef.current!);
                optimizeSenderParameters(newSender, motionPresetRef.current);
              }
            });
          }

          // Trigger silent ICE restart re-offer
          const reOffer = await pc.createOffer({
            iceRestart: true,
            offerToReceiveAudio: false,
            offerToReceiveVideo: false,
          });

          await pc.setLocalDescription(reOffer);

          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({
              type: 'webrtc_signal',
              targetPeerId: peerId,
              signal: reOffer,
              isReOffer: true,
            }));
            console.log(`[WebRTC Host Re-Offer] Dispatched aggressive silent re-offer to peer ${peerId}`);
          }
          return;
        } else if (localStreamRef.current && initiateCallToPeerRef.current) {
          // If PC was prematurely closed, silently re-initiate
          initiateCallToPeerRef.current(peerId, localStreamRef.current);
          return;
        }
      } catch (err) {
        console.error(`[WebRTC Host Re-Offer] Silent renegotiation failed for peer ${peerId}:`, err);
      }
    }

    // Clear any pending re-offer timer
    const existing = reOfferAttemptsRef.current.get(peerId);
    if (existing?.timer) {
      clearTimeout(existing.timer);
    }
    reOfferAttemptsRef.current.delete(peerId);

    // Flag peer as disconnected and release all WebRTC resources
    const pc = peerConnections.current.get(peerId);
    if (pc) {
      try {
        pc.close();
      } catch (e) {}
      peerConnections.current.delete(peerId);
    }
    const controller = adaptiveJitterControllers.current.get(peerId);
    if (controller) {
      controller.destroy();
      adaptiveJitterControllers.current.delete(peerId);
    }
    console.log(`[WebRTC] Peer ${peerId} flagged as disconnected.`);
  }, []);

  // Clean up all WebRTC peers
  const cleanupAllPeers = useCallback(() => {
    reOfferAttemptsRef.current.forEach((rec) => {
      if (rec.timer) clearTimeout(rec.timer);
    });
    reOfferAttemptsRef.current.clear();
    peerConnections.current.forEach((pc) => pc.close());
    peerConnections.current.clear();
    adaptiveJitterControllers.current.forEach((c) => c.destroy());
    adaptiveJitterControllers.current.clear();
  }, []);

  // Create or get RTCPeerConnection
  const getOrCreatePeerConnection = useCallback((peerId: string, isInitiator: boolean) => {
    let pc = peerConnections.current.get(peerId);
    if (pc) return pc;

    const newPc = new RTCPeerConnection({
      iceServers: ICE_SERVERS,
      bundlePolicy: 'max-bundle',
    });

    newPc.onicecandidate = (event) => {
      if (event.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'webrtc_signal',
          targetPeerId: peerId,
          signal: { candidate: event.candidate },
        }));
      }
    };

    newPc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      setRemoteStream(stream);

      if (event.receiver) {
        // Clean up any existing controller
        const existing = adaptiveJitterControllers.current.get(peerId);
        if (existing) existing.destroy();

        // Initialize Adaptive Jitter Buffer Controller
        const controller = createAdaptiveJitterBuffer(
          event.receiver,
          (stats) => {
            setJitterStats(stats);
          },
          jitterModeRef.current
        );
        adaptiveJitterControllers.current.set(peerId, controller);
      }
    };

    newPc.onconnectionstatechange = () => {
      console.log(`[WebRTC] Peer ${peerId} connection state: ${newPc.connectionState}`);
      if (newPc.connectionState === 'connected') {
        // Interruption cleared / re-negotiation succeeded!
        const rec = reOfferAttemptsRef.current.get(peerId);
        if (rec?.timer) clearTimeout(rec.timer);
        reOfferAttemptsRef.current.delete(peerId);
      } else if (newPc.connectionState === 'disconnected' || newPc.connectionState === 'failed') {
        cleanupPeer(peerId, false);
      }
    };

    newPc.oniceconnectionstatechange = () => {
      if (newPc.iceConnectionState === 'connected' || newPc.iceConnectionState === 'completed') {
        const rec = reOfferAttemptsRef.current.get(peerId);
        if (rec?.timer) clearTimeout(rec.timer);
        reOfferAttemptsRef.current.delete(peerId);
      } else if (newPc.iceConnectionState === 'disconnected' || newPc.iceConnectionState === 'failed') {
        cleanupPeer(peerId, false);
      }
    };

    peerConnections.current.set(peerId, newPc);
    return newPc;
  }, [cleanupPeer]);

  // Start WebRTC Call to a specific peer (used when sharing screen or voice)
  const initiateCallToPeer = useCallback(async (targetPeerId: string, stream: MediaStream) => {
    try {
      const pc = getOrCreatePeerConnection(targetPeerId, true);

      // Add tracks
      stream.getTracks().forEach((track) => {
        const sender = pc.addTrack(track, stream);
        if (track.kind === 'video') {
          optimizeSenderParameters(sender, motionPresetRef.current);
        }
      });

      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      });

      await pc.setLocalDescription(offer);

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'webrtc_signal',
          targetPeerId,
          signal: offer,
        }));
      }
    } catch (err) {
      console.error('Error initiating WebRTC call to peer:', targetPeerId, err);
    }
  }, [getOrCreatePeerConnection]);

  useEffect(() => {
    initiateCallToPeerRef.current = initiateCallToPeer;
  }, [initiateCallToPeer]);

  // Outbox buffer & resilient safe send mechanism
  const flushOutbox = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || pendingOutboxRef.current.length === 0) return;
    const queued = [...pendingOutboxRef.current];
    pendingOutboxRef.current = [];
    queued.forEach((msg) => {
      try {
        ws.send(JSON.stringify(msg));
      } catch (e) {
        pendingOutboxRef.current.push(msg);
      }
    });
  }, []);

  const connectWebSocketRef = useRef<
    ((
      targetUserName: string,
      targetRoomId: string,
      isCreation?: boolean,
      isReconnect?: boolean,
      purpose?: RoomPurpose,
      avatar?: string
    ) => void) | null
  >(null);

  const normalizeYouTubeState = useCallback((yt: YouTubeState, serverTime?: number): YouTubeState => {
    const ageMs = typeof serverTime === 'number' ? Math.max(0, serverTime - yt.lastUpdated) : 0;
    return {
      ...yt,
      lastUpdated: Date.now() - ageMs,
    };
  }, []);

  const scheduleReconnect = useCallback((delayMs = 1200) => {
    if (isKickedRef.current || !hasJoinedRef.current) return;
    if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);

    setConnectionStatus('reconnecting');
    reconnectTimeoutRef.current = setTimeout(() => {
      if (hasJoinedRef.current && !isKickedRef.current) {
        console.log('[SyncStream] Executing auto-reconnect...');
        connectWebSocketRef.current?.(
          userNameRef.current || 'Viewer',
          roomIdRef.current || 'main-room',
          false,
          true
        );
      }
    }, delayMs);
  }, []);

  const safeSend = useCallback((message: any) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(message));
        return true;
      } catch (err) {
        console.warn('[SyncStream] Failed to send over open socket, buffering:', err);
      }
    }
    // Never buffer ephemeral real-time voice packets or WebRTC ICE/SDP candidates
    if (message?.type === 'voice_audio_chunk' || message?.type === 'webrtc_signal') {
      return false;
    }
    console.log('[SyncStream] Queued message in outbox:', message.type);
    pendingOutboxRef.current.push(message);

    if (hasJoinedRef.current && !isKickedRef.current && (!ws || ws.readyState === WebSocket.CLOSED)) {
      scheduleReconnect(0);
    }
    return false;
  }, [scheduleReconnect]);

  const showServerNotice = useCallback((message: string) => {
    setServerNotice(message);
    if (serverNoticeTimerRef.current) clearTimeout(serverNoticeTimerRef.current);
    serverNoticeTimerRef.current = setTimeout(() => {
      setServerNotice(null);
    }, 4500);
  }, []);

  const voiceChat = useVoiceChat({
    currentUser,
    participants: roomState?.participants || [],
    safeSend,
    onNotice: showServerNotice,
  });

  const voiceChatRef = useRef(voiceChat);
  useEffect(() => {
    voiceChatRef.current = voiceChat;
  }, [voiceChat]);

  // Initialize WebSocket Connection & Signaling with aggressive resilience
  const connectWebSocket = useCallback((
    targetUserName: string, 
    targetRoomId: string, 
    isCreation?: boolean, 
    isReconnect?: boolean,
    purpose: RoomPurpose = 'video',
    avatar?: string
  ) => {
    if (isKickedRef.current) return;
    if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);

    setUserName(targetUserName);
    userNameRef.current = targetUserName;
    setRoomId(targetRoomId);
    roomIdRef.current = targetRoomId;

    // Avoid duplicate connections to the same room if already open and healthy
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && !isReconnect) {
      return;
    }

    // Safely cleanup old socket without re-entrant trigger
    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch (e) {}
      wsRef.current = null;
    }

    isConnectingRef.current = true;
    setConnectionStatus('reconnecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    let storedUserId = '';
    try {
      storedUserId = localStorage.getItem('syncstream_userid') || '';
      if (!storedUserId) {
        storedUserId = `user_${Math.random().toString(36).substring(2, 9)}`;
        localStorage.setItem('syncstream_userid', storedUserId);
      }
    } catch {
      storedUserId = `user_${Math.random().toString(36).substring(2, 9)}`;
    }

    ws.onopen = () => {
      isConnectingRef.current = false;
      setConnectionStatus('connected');
      lastPongReceivedAt.current = Date.now();

      // Send join / request_join message
      ws.send(JSON.stringify({
        type: 'request_join',
        roomId: targetRoomId,
        name: targetUserName,
        userId: storedUserId,
        isCreation: !!isCreation,
        isReconnect: !!isReconnect,
        purpose,
        avatar,
      }));

      // Start ping loop every 2.5s
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: 'ping',
            clientSendTime: Date.now(),
          }));
        }
      }, 2500);

      flushOutbox();
    };

    ws.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data);

        switch (data.type) {
          case 'token_refresh_ack': {
            console.log('[SyncStream] Room retention session verified until:', new Date(data.roomExpiresAt).toLocaleTimeString());
            break;
          }

          case 'pong': {
            lastPongReceivedAt.current = Date.now();
            setConnectionStatus('connected');

            // Self-healing check: if server says this socket is not actively in the room while UI thinks it is, re-join immediately
            if (data.inRoom === false && hasJoinedRef.current && !isKickedRef.current && ws.readyState === WebSocket.OPEN) {
              console.warn('[SyncStream] Server reported missing room membership on pong. Re-synchronizing membership...');
              ws.send(JSON.stringify({
                type: 'request_join',
                roomId: roomIdRef.current || targetRoomId,
                name: userNameRef.current || targetUserName,
                userId: storedUserId,
                isCreation: false,
                isReconnect: true,
              }));
              break;
            }

            if (data.clientSendTime) {
              const rtt = Date.now() - data.clientSendTime;
              const latency = Math.round(rtt / 2);
              setLatencyMs(latency);

              // Report latency to server
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({
                  type: 'latency_report',
                  latencyMs: latency,
                }));
              }
            }
            flushOutbox();
            break;
          }

          case 'server_heartbeat':
          case 'heartbeat_pong': {
            lastPongReceivedAt.current = Date.now();
            setConnectionStatus('connected');
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: 'client_heartbeat',
                timestamp: Date.now(),
              }));
            }
            flushOutbox();
            break;
          }

          case 'join_pending': {
            setIsPendingApproval(true);
            setIsDeclined(false);
            break;
          }

          case 'room_not_found': {
            setIsPendingApproval(false);
            setIsDeclined(true);
            setDeclinedMessage(data.message || 'Room does not exist.');
            break;
          }

          case 'join_declined': {
            setIsPendingApproval(false);
            setIsDeclined(true);
            setDeclinedMessage(data.message || 'The room owner declined your request to join.');
            break;
          }

          case 'join_request_received': {
            const u = currentUserRef.current;
            const isCreatorOrAdmin = Boolean(u?.isCreator || u?.isAdmin || u?.isHost);
            const incomingReq = data.request;
            if (isCreatorOrAdmin && incomingReq?.id) {
              playLobbyApprovalSound();
            }
            setPendingApprovalRequests((prev) => {
              if (prev.some((r) => r.id === incomingReq.id)) return prev;
              return [...prev, incomingReq];
            });
            break;
          }

          case 'pending_requests_updated': {
            setPendingApprovalRequests(data.requests || []);
            break;
          }

          case 'init': {
            setIsPendingApproval(false);
            setIsDeclined(false);
            setHasJoined(true);
            hasJoinedRef.current = true;
            const normalizedRoomState: RoomState = {
              ...data.roomState,
              youtube: data.roomState?.youtube
                ? normalizeYouTubeState(data.roomState.youtube, data.serverTime)
                : data.roomState.youtube,
            };
            setRoomState(normalizedRoomState);
            setConnectionStatus('connected');
            lastPongReceivedAt.current = Date.now();

            const me = normalizedRoomState.participants.find((p: Participant) => p.id === data.yourId);
            if (me) {
              setCurrentUser(me);
              currentUserRef.current = me;
            }
            if (data.messages) setMessages(data.messages);
            setTypingUsers([]);

            // In Music Lounge, always land on the music player first instead of opening chat
            if (normalizedRoomState?.purpose === 'music') {
              setIsChatOpen(false);
              isChatOpenRef.current = false;
            }

            // Track active room session while connected
            saveActiveRoomSession({
              roomId: normalizedRoomState.roomId,
              userName: me?.name || targetUserName,
              userId: data.yourId,
              avatar: me?.avatar || '🎧',
              isHost: me?.isHost || false,
            });

            // Play welcome sound for the user who just joined (skip on silent socket reconnects)
            if (!data.isReconnect && !isReconnect) {
              playRoomWelcomeSound();
            }

            flushOutbox();
            break;
          }

          case 'full_sync': {
            if (data.roomState) {
              const normalizedRoomState: RoomState = {
                ...data.roomState,
                youtube: data.roomState?.youtube
                  ? normalizeYouTubeState(data.roomState.youtube, data.serverTime)
                  : data.roomState.youtube,
              };
              setRoomState(normalizedRoomState);
              setCurrentUser((prev) => {
                if (!prev) return null;
                const updatedMe = normalizedRoomState.participants.find((p: Participant) => p.id === prev.id);
                if (updatedMe) {
                  currentUserRef.current = updatedMe;
                  return updatedMe;
                }
                return prev;
              });
            }
            break;
          }

          case 'participant_joined':
          case 'participant_reconnected': {
            setRoomState((prev) => prev ? {
              ...prev,
              participants: data.participants,
            } : null);

            // Play welcome sound for everyone already in the room when a new user joins
            if (data.type === 'participant_joined') {
              playRoomWelcomeSound();
            }

            // If this user is currently broadcasting screen share, send WebRTC offer to peer
            if (localStreamRef.current && data.participant?.id) {
              initiateCallToPeer(data.participant.id, localStreamRef.current);
            }

            // If this user has an active microphone, establish/refresh voice WebRTC connection with the peer
            if (data.participant?.id) {
              void voiceChatRef.current.connectVoiceToPeer(
                data.participant.id,
                data.type === 'participant_reconnected'
              );
            }
            break;
          }

          case 'participant_left': {
            setRoomState((prev) => prev ? {
              ...prev,
              hostId: data.newHostId || prev.hostId,
              creatorId: data.creatorId ?? prev.creatorId,
              adminIds: data.adminIds ?? prev.adminIds,
              participants: data.participants,
              screenShare: data.screenShare || prev.screenShare,
            } : null);

            cleanupPeer(data.participantId, true);
            voiceChatRef.current.cleanupVoicePeer(data.participantId);
            setTypingUsers((prev) => prev.filter((u) => u.userId !== data.participantId));

            setCurrentUser((prev) => {
              if (!prev) return null;
              const updatedMe = (data.participants || []).find((p: Participant) => p.id === prev.id);
              if (updatedMe) {
                updateActiveRoomSession({ isHost: updatedMe.isHost });
                currentUserRef.current = updatedMe;
                return updatedMe;
              }
              return prev;
            });
            break;
          }

          case 'mode_updated': {
            setRoomState((prev) => prev ? { ...prev, mode: data.mode } : null);
            break;
          }

          case 'web_updated': {
            setRoomState((prev) => prev ? {
              ...prev,
              webBrowse: data.webBrowse,
            } : null);
            break;
          }

          case 'web_interaction': {
            if (data.action) {
              setLatestWebInteraction({
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                fromUserId: data.fromUserId || '',
                action: data.action,
                timestamp: data.timestamp || Date.now(),
              });
            }
            break;
          }

          case 'music_queue_updated': {
            setRoomState((prev) => prev ? {
              ...prev,
              musicQueue: data.musicQueue,
            } : null);
            break;
          }

          case 'music_history_updated': {
            setRoomState((prev) => prev ? {
              ...prev,
              musicHistory: data.musicHistory,
            } : null);
            break;
          }

          case 'purpose_updated': {
            setRoomState((prev) => prev ? {
              ...prev,
              purpose: data.purpose,
              mode: data.mode,
            } : null);
            break;
          }

          case 'typing_status': {
            const uid = data.userId;
            if (!uid || uid === currentUserRef.current?.id) break;
            if (data.isTyping) {
              setTypingUsers((prev) => {
                const others = prev.filter((u) => u.userId !== uid);
                return [
                  ...others,
                  {
                    userId: uid,
                    userName: data.userName || 'Someone',
                    expiresAt: Date.now() + 3400,
                  },
                ];
              });
            } else {
              setTypingUsers((prev) => prev.filter((u) => u.userId !== uid));
            }
            break;
          }

          case 'mood_updated': {
            if (data.moodTheme) {
              setRoomState((prev) => prev ? {
                ...prev,
                moodTheme: data.moodTheme,
              } : null);
            }
            break;
          }

          case 'polls_updated': {
            setRoomState((prev) => prev ? {
              ...prev,
              polls: Array.isArray(data.polls) ? data.polls : [],
            } : null);
            break;
          }

          case 'admin_roles_updated':
          case 'host_changed':
          case 'speaking_access_updated':
          case 'mic_mute_updated':
          case 'buzz_preference_updated': {
            setRoomState((prev) => prev ? {
              ...prev,
              hostId: data.hostId || data.newHostId || prev.hostId,
              creatorId: data.creatorId ?? prev.creatorId,
              adminIds: data.adminIds ?? prev.adminIds,
              participants: data.participants || prev.participants,
            } : null);

            setCurrentUser((prev) => {
              if (!prev) return null;
              const updatedMe = (data.participants || []).find((p: Participant) => p.id === prev.id);
              if (updatedMe) {
                updateActiveRoomSession({ isHost: updatedMe.isHost });
                currentUserRef.current = updatedMe;
                return updatedMe;
              }
              return prev;
            });
            break;
          }

          case 'buzzed': {
            const inMobileViewport =
              typeof window !== 'undefined' &&
              (isMobileScreenRef.current ||
                window.innerWidth < 768 ||
                (window.innerWidth > window.innerHeight && window.innerHeight <= 540));
            const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '';
            const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);
            const hasCoarsePointer =
              typeof window !== 'undefined' &&
              typeof window.matchMedia === 'function' &&
              window.matchMedia('(pointer: coarse)').matches;
            const hasTouchPoints = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
            const shouldVibrateMobile = Boolean(
              inMobileViewport && (isMobileUA || hasCoarsePointer || hasTouchPoints)
            );

            let didVibrate = false;
            if (shouldVibrateMobile) {
              if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                try {
                  // Short 2-pulse vibration exclusively on mobile view + mobile devices
                  didVibrate = Boolean(navigator.vibrate([240, 110, 240]));
                  if (!didVibrate) {
                    pendingMobileBuzzVibrateUntilRef.current = Date.now() + 4500;
                  }
                } catch {}
              }
              if (!didVibrate) {
                playMobileBuzzTone();
              }
            }

            setBuzzAlert({
              id: data.id || `buzz-${Date.now()}`,
              fromUserId: data.fromUserId,
              fromUserName: data.fromUserName || 'Someone',
              fromUserAvatar: data.fromUserAvatar || '🎧',
              timestamp: data.timestamp || Date.now(),
              shouldVibrate: shouldVibrateMobile,
            });
            if (buzzAlertTimerRef.current) clearTimeout(buzzAlertTimerRef.current);
            buzzAlertTimerRef.current = setTimeout(() => {
              setBuzzAlert(null);
            }, 4500);
            break;
          }

          case 'youtube_sync':
          case 'youtube_heartbeat_sync': {
            const normalizedYt = normalizeYouTubeState(data.youtube, data.serverTime);
            setRoomState((prev) => prev ? {
              ...prev,
              youtube: normalizedYt,
            } : null);
            break;
          }

          case 'screen_share_updated': {
            setRoomState((prev) => prev ? {
              ...prev,
              screenShare: data.screenShare,
              participants: data.participants || prev.participants,
            } : null);

            // If screen sharing stopped remotely, clear remote stream
            if (!data.screenShare.sharingPeerId) {
              setRemoteStream(null);
              cleanupAllPeers();
            }
            break;
          }

          case 'health_stats_sync': {
            if (data.participants) {
              setRoomState((prev) => prev ? {
                ...prev,
                participants: data.participants,
              } : null);
            }
            break;
          }

          case 'error': {
            if (data.message) {
              setServerNotice(data.message);
              if (serverNoticeTimerRef.current) clearTimeout(serverNoticeTimerRef.current);
              serverNoticeTimerRef.current = setTimeout(() => {
                setServerNotice(null);
              }, 4500);
            }
            break;
          }

          case 'kicked': {
            setIsKicked(true);
            isKickedRef.current = true;
            setKickReason(data.reason || 'Removed by a room admin to resolve connection congestion.');
            cleanupAllPeers();
            voiceChatRef.current.cleanupAllVoice();
            clearActiveRoomSession();
            setConnectionStatus('disconnected');
            if (ws.readyState === WebSocket.OPEN) {
              try {
                ws.close(4001, 'Kicked by admin');
              } catch (e) {}
            }
            break;
          }

          case 'participant_kicked': {
            setRoomState((prev) => prev ? {
              ...prev,
              creatorId: data.creatorId ?? prev.creatorId,
              adminIds: data.adminIds ?? prev.adminIds,
              participants: data.participants,
              screenShare: data.screenShare || prev.screenShare,
            } : null);

            cleanupPeer(data.kickedUserId, true);
            voiceChatRef.current.cleanupVoicePeer(data.kickedUserId);
            setTypingUsers((prev) => prev.filter((u) => u.userId !== data.kickedUserId));
            // Dismiss congestion alert for the kicked user
            setCongestionAlerts((prev) => prev.filter((a) => a.participantId !== data.kickedUserId));
            break;
          }

          case 'webrtc_signal': {
            const { fromPeerId, signal, channel } = data;
            if (channel === 'voice') {
              await voiceChatRef.current.handleVoiceSignal(fromPeerId, signal);
              break;
            }
            const pc = getOrCreatePeerConnection(fromPeerId, false);

            if (signal.type === 'offer') {
              if (pc.signalingState !== 'stable') {
                await Promise.all([
                  pc.setLocalDescription({ type: 'rollback' } as any).catch(() => {}),
                  pc.setRemoteDescription(new RTCSessionDescription(signal)),
                ]);
              } else {
                await pc.setRemoteDescription(new RTCSessionDescription(signal));
              }
              const answer = await pc.createAnswer({
                offerToReceiveAudio: true,
                offerToReceiveVideo: true,
              });
              await pc.setLocalDescription(answer);

              safeSend({
                type: 'webrtc_signal',
                targetPeerId: fromPeerId,
                signal: answer,
              });
            } else if (signal.type === 'answer') {
              if (pc.signalingState === 'have-local-offer') {
                await pc.setRemoteDescription(new RTCSessionDescription(signal));
                console.log(`[WebRTC Host Re-Offer] Applied renegotiation answer from peer ${fromPeerId}`);
                const rec = reOfferAttemptsRef.current.get(fromPeerId);
                if (rec?.timer) clearTimeout(rec.timer);
                reOfferAttemptsRef.current.delete(fromPeerId);
              }
            } else if (signal.candidate) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
              } catch (e) {
                console.warn('Error adding ICE candidate:', e);
              }
            }
            break;
          }

          case 'voice_audio_chunk': {
            voiceChatRef.current.handleVoiceAudioChunk(data.fromPeerId, data.pcm, data.sampleRate);
            break;
          }

          case 'chat_message': {
            setMessages((prev) => {
              if (data.message?.id && prev.some((m) => m.id === data.message.id)) {
                return prev;
              }
              return [...prev, data.message];
            });

            if (data.message?.senderId) {
              setTypingUsers((prev) => prev.filter((u) => u.userId !== data.message.senderId));
            }

            // Play message notification sound for both the sender and all receivers
            if (data.message && (data.message.type === 'chat' || data.message.type === 'poll')) {
              const msgId = data.message.id;
              if (!msgId || !playedMessageIdsRef.current.has(msgId)) {
                if (msgId) {
                  playedMessageIdsRef.current.add(msgId);
                  if (playedMessageIdsRef.current.size > 300) {
                    const first = playedMessageIdsRef.current.values().next().value;
                    if (first) playedMessageIdsRef.current.delete(first);
                  }
                }
                playMessageNotificationSound();
              }
            }

            if (!isChatOpenRef.current && !isMobileScreenRef.current) {
              setUnreadCount((c) => c + 1);
            }
            if (isMobileScreenRef.current && mobileTabRef.current !== 'chat') {
              setUnreadCount((c) => c + 1);
            }
            break;
          }

          case 'reaction': {
            if (!data.silent) {
              playReactionPopSound();
            }
            const newReaction: FloatingReaction = {
              id: data.id,
              emoji: data.emoji,
              senderName: data.senderName,
              x: 15 + Math.random() * 70, // random percentage across screen width
            };
            setFloatingReactions((prev) => [...prev, newReaction]);

            setTimeout(() => {
              setFloatingReactions((prev) => prev.filter((r) => r.id !== newReaction.id));
            }, 3200);
            break;
          }
        }
      } catch (err) {
        console.error('Error handling WebSocket message:', err);
      }
    };

    ws.onclose = (event) => {
      // Ignore close events from superseded/stale sockets
      if (wsRef.current && wsRef.current !== ws) {
        return;
      }
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      isConnectingRef.current = false;
      if (event.code === 4001 || isKickedRef.current) {
        setConnectionStatus('disconnected');
        return;
      }
      setConnectionStatus('reconnecting');
      scheduleReconnect(1000);
    };

    ws.onerror = (err) => {
      if (wsRef.current && wsRef.current !== ws) return;
      console.warn('[SyncStream] WebSocket encountered error:', err);
      setConnectionStatus('reconnecting');
    };

    return () => {
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      ws.close();
    };
  }, [cleanupPeer, cleanupAllPeers, getOrCreatePeerConnection, initiateCallToPeer, flushOutbox, safeSend, scheduleReconnect, normalizeYouTubeState]);

  useEffect(() => {
    connectWebSocketRef.current = connectWebSocket;
  }, [connectWebSocket]);

  // Automated Health Monitor scan for the room owner:
  // Detects if any participant's latency exceeds the threshold and triggers alert
  useEffect(() => {
    if (!roomState?.participants || !currentUser?.isHost || !isAutoMonitorEnabled) {
      if (!isAutoMonitorEnabled && congestionAlerts.length > 0) {
        setCongestionAlerts([]);
      }
      return;
    }

    const now = Date.now();
    setCongestionAlerts((prevAlerts) => {
      const updatedAlerts = [...prevAlerts];

      roomState.participants.forEach((p) => {
        // Room creator & admins are exempt from congestion kick alerts
        if (p.isCreator || p.isAdmin || p.isHost) return;

        const lat = p.latencyMs || 0;
        const isCongested = lat > latencyThresholdMs;
        const existingIdx = updatedAlerts.findIndex((a) => a.participantId === p.id);

        if (isCongested) {
          if (existingIdx >= 0) {
            updatedAlerts[existingIdx] = {
              ...updatedAlerts[existingIdx],
              latencyMs: lat,
              thresholdMs: latencyThresholdMs,
            };
          } else {
            const dismissedUntil = dismissedAlertsRef.current.get(p.id) || 0;
            if (now > dismissedUntil) {
              updatedAlerts.push({
                id: `alert-${p.id}-${now}`,
                participantId: p.id,
                participantName: p.name,
                participantAvatar: p.avatar,
                latencyMs: lat,
                thresholdMs: latencyThresholdMs,
                detectedAt: now,
              });
            }
          }
        } else if (existingIdx >= 0) {
          // Latency returned to healthy levels!
          updatedAlerts.splice(existingIdx, 1);
        }
      });

      // Remove alerts for participants who left
      const currentIds = new Set(roomState.participants.map((p) => p.id));
      return updatedAlerts.filter((a) => currentIds.has(a.participantId));
    });
  }, [roomState?.participants, currentUser?.isHost, currentUser?.isAdmin, latencyThresholdMs, isAutoMonitorEnabled]);

  // Kick participant from room (Admins only; creator is server-protected)
  const handleKickParticipant = useCallback((targetUserId: string, targetUserName: string, reason: string) => {
    safeSend({
      type: 'kick_participant',
      targetUserId,
      reason,
    });

    // Optimistically remove congestion alert
    setCongestionAlerts((prev) => prev.filter((a) => a.participantId !== targetUserId));
  }, [safeSend]);

  // Grant or revoke admin access for another participant (Admins only; creator is permanently protected)
  const handleSetAdminAccess = useCallback((targetUserId: string, isAdmin: boolean) => {
    safeSend({
      type: 'set_admin_access',
      targetUserId,
      isAdmin,
    });
  }, [safeSend]);

  const handleSetSpeakingAccess = useCallback((targetUserId: string, canSpeak: boolean) => {
    safeSend({
      type: 'set_speaking_access',
      targetUserId,
      canSpeak,
    });
  }, [safeSend]);

  const handleSetMicMute = useCallback(async (targetUserId: string, isMuted: boolean) => {
    if (targetUserId === currentUserRef.current?.id) {
      const ok = await voiceChatRef.current.setSelfMicMuted(isMuted);
      if (!ok) return;
    }

    safeSend({
      type: 'set_mic_mute',
      targetUserId,
      isMuted,
    });
  }, [safeSend]);

  const handleBuzzUser = useCallback((targetUserId: string) => {
    unlockSoundEffects();
    safeSend({
      type: 'buzz_user',
      targetUserId,
    });
  }, [safeSend]);

  const handleSetAllowBuzz = useCallback((allowBuzz: boolean) => {
    safeSend({
      type: 'set_allow_buzz',
      allowBuzz,
    });
  }, [safeSend]);

  // Dismiss / snooze alert for participant
  const handleDismissAlert = useCallback((alertId: string) => {
    setCongestionAlerts((prev) => {
      const alert = prev.find((a) => a.id === alertId);
      if (alert) {
        dismissedAlertsRef.current.set(alert.participantId, Date.now() + 60000); // Snooze for 60s
      }
      return prev.filter((a) => a.id !== alertId);
    });
  }, []);

  // Set adaptive jitter buffer mode
  const handleSetJitterMode = useCallback((mode: 'adaptive' | 'ultra-low' | 'stable') => {
    jitterModeRef.current = mode;
    setJitterStats((prev) => ({ ...prev, mode }));
    adaptiveJitterControllers.current.forEach((controller) => {
      controller.setMode(mode);
    });
  }, []);

  const handleRequestJoin = (
    targetUserName: string,
    targetRoomId: string,
    isCreation: boolean,
    purpose: RoomPurpose = 'video',
    avatar?: string
  ) => {
    unlockSoundEffects();
    setRoomId(targetRoomId);
    roomIdRef.current = targetRoomId;
    setUserName(targetUserName);
    userNameRef.current = targetUserName;

    // Keep the browser on the main web URL so any page refresh lands cleanly at the root
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
    setHasSharedLink(false);

    connectWebSocket(targetUserName, targetRoomId, isCreation, false, purpose, avatar);
  };

  const handleRespondJoinRequest = (requestId: string, approved: boolean) => {
    unlockSoundEffects();
    safeSend({
      type: 'respond_join_request',
      requestId,
      approved,
    });
    setPendingApprovalRequests((prev) => prev.filter((r) => r.id !== requestId));
  };

  const handleCancelPending = () => {
    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch (e) {}
      wsRef.current = null;
    }
    clearActiveRoomSession();
    setIsPendingApproval(false);
    setIsDeclined(false);
    setHasSharedLink(false);
    setRoomId('');
    roomIdRef.current = '';
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  };

  // Leave room and return to lobby
  const handleLeaveRoom = useCallback(() => {
    clearActiveRoomSession();
    setHasJoined(false);
    hasJoinedRef.current = false;
    setHasSharedLink(false);
    setRoomId('');
    roomIdRef.current = '';
    setRoomState(null);
    setTypingUsers([]);
    setLatestWebInteraction(null);
    setCurrentUser(null);
    currentUserRef.current = null;
    setCongestionAlerts([]);
    if (buzzAlertTimerRef.current) clearTimeout(buzzAlertTimerRef.current);
    setBuzzAlert(null);
    cleanupAllPeers();
    voiceChatRef.current.cleanupAllVoice();
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'leave_room' }));
        }
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch (e) {}
      wsRef.current = null;
    }
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
    setConnectionStatus('disconnected');
  }, [cleanupAllPeers]);

  // Switch between YouTube and Web Browser (disabled in Music Lounge)
  const handleModeChange = (newMode: RoomMode) => {
    if (roomState?.purpose === 'music') return;
    safeSend({
      type: 'mode_change',
      mode: newMode,
    });
  };

  // Co-Browsing navigation handler
  const handleWebNavigate = (url: string, title?: string, useProxy?: boolean, action: 'navigate' | 'reload' = 'navigate') => {
    safeSend({
      type: 'web_navigate',
      url,
      title,
      useProxy,
      action,
    });
  };

  const handleWebAddBookmark = (name: string, url: string, icon?: string) => {
    safeSend({
      type: 'web_add_bookmark',
      name,
      url,
      icon,
    });
  };

  const handleWebDeleteBookmark = (bookmarkId: string) => {
    safeSend({
      type: 'web_delete_bookmark',
      bookmarkId,
    });
  };

  const handleWebInteraction = useCallback((action: WebInteractionAction) => {
    safeSend({
      type: 'web_interaction',
      action,
    });
  }, [safeSend]);

  // Music Lounge Handlers
  const handlePlayMusicTrack = (track: MusicTrack) => {
    safeSend({
      type: 'music_play_track',
      track,
    });
  };

  const handleAddMusicToQueue = (track: MusicTrack) => {
    safeSend({
      type: 'music_queue_add',
      track,
    });
  };

  const handleRemoveMusicFromQueue = (index: number) => {
    safeSend({
      type: 'music_queue_remove',
      index,
    });
  };

  // Admin playback control for YouTube (supports creator + assigned co-admins)
  const handleYouTubeControl = useCallback((control: any) => {
    const u = currentUserRef.current;
    if (!u?.isAdmin && !u?.isHost) return;
    safeSend({
      type: 'youtube_control',
      ...control,
    });
  }, [safeSend]);

  // Screen share handlers
  const handleStartScreenShare = (stream: MediaStream, preset: 'cinema' | 'smooth' | 'balanced') => {
    setLocalStream(stream);
    motionPresetRef.current = preset;

    safeSend({
      type: 'screen_share_status',
      isSharing: true,
      motionPreset: preset,
      hasAudio: stream.getAudioTracks().length > 0,
    });

    // Call all existing peers in room
    if (roomState) {
      roomState.participants.forEach((p) => {
        if (p.id !== currentUser?.id) {
          initiateCallToPeer(p.id, stream);
        }
      });
    }
  };

  const handleStopScreenShare = () => {
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
      setLocalStream(null);
    }

    cleanupAllPeers();

    safeSend({
      type: 'screen_share_status',
      isSharing: false,
    });
  };

  // Chat and Reactions
  const handleSendMessage = useCallback((
    content: string,
    replyTo?: ChatReplyRef,
    attachment?: ChatAttachment
  ) => {
    unlockSoundEffects();
    safeSend({
      type: 'chat_message',
      content,
      replyTo,
      attachment,
    });
  }, [safeSend]);

  const handleTypingChange = useCallback((isTyping: boolean) => {
    safeSend({
      type: 'typing_status',
      isTyping,
    });
  }, [safeSend]);

  const handleMoodChange = useCallback((moodTheme: RoomMoodId) => {
    safeSend({
      type: 'mood_change',
      moodTheme,
    });
  }, [safeSend]);

  const handleCreatePoll = useCallback((question: string, options: string[]) => {
    unlockSoundEffects();
    safeSend({
      type: 'create_poll',
      question,
      options,
    });
  }, [safeSend]);

  const handleVotePoll = useCallback((pollId: string, optionId: string) => {
    unlockSoundEffects();
    safeSend({
      type: 'vote_poll',
      pollId,
      optionId,
    });
  }, [safeSend]);

  const handleClosePoll = useCallback((pollId: string) => {
    safeSend({
      type: 'close_poll',
      pollId,
    });
  }, [safeSend]);

  // Prune expired typing indicator entries every second
  useEffect(() => {
    if (typingUsers.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setTypingUsers((prev) => {
        const next = prev.filter((u) => u.expiresAt > now);
        return next.length === prev.length ? prev : next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [typingUsers.length]);

  const handleSendReaction = (emoji: string, silent: boolean = false) => {
    unlockSoundEffects();
    safeSend({
      type: 'reaction',
      emoji,
      silent,
    });
  };

  const handleToggleChat = () => {
    setIsChatOpen((prev) => {
      if (!prev) setUnreadCount(0);
      return !prev;
    });
  };

  // Intentionally do NOT auto-rejoin saved rooms on mount so loading or refreshing
  // the app always starts on the main landing page.

  // Connection Watchdog, Online/Offline, and Visibility Change Listeners
  useEffect(() => {
    watchdogIntervalRef.current = setInterval(() => {
      if (!hasJoinedRef.current || isKickedRef.current) return;

      const ws = wsRef.current;
      const timeSincePong = Date.now() - lastPongReceivedAt.current;

      if (ws) {
        if (ws.readyState === WebSocket.OPEN) {
          // Only declare zombie socket when tab is visible and 15s have elapsed without any heartbeat/pong
          // (prevents mobile/background timer throttling from needlessly tearing down healthy sockets)
          if (document.visibilityState === 'visible' && timeSincePong > 15000) {
            console.warn(`[SyncStream Watchdog] Zombie socket detected (${timeSincePong}ms without pong). Reconnecting...`);
            setConnectionStatus('reconnecting');
            try {
              ws.onclose = null;
              ws.onerror = null;
              ws.close();
            } catch (e) {}
            wsRef.current = null;
            scheduleReconnect(100);
          }
        } else if (ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
          setConnectionStatus('reconnecting');
          scheduleReconnect(400);
        }
      } else if (!isConnectingRef.current) {
        setConnectionStatus('reconnecting');
        scheduleReconnect(400);
      }
    }, 2500);

    const handleOnline = () => {
      console.log('[SyncStream] Browser reports online. Re-establishing socket...');
      if (hasJoinedRef.current && !isKickedRef.current) {
        scheduleReconnect(0);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && hasJoinedRef.current && !isKickedRef.current) {
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          scheduleReconnect(50);
          return;
        }
        // Immediately ping to verify vitality & membership without blindly tearing down a healthy socket
        const prevPong = lastPongReceivedAt.current;
        try {
          ws.send(JSON.stringify({ type: 'ping', clientSendTime: Date.now() }));
        } catch {
          scheduleReconnect(50);
          return;
        }
        setTimeout(() => {
          if (
            document.visibilityState === 'visible' &&
            hasJoinedRef.current &&
            !isKickedRef.current &&
            lastPongReceivedAt.current === prevPong
          ) {
            console.log('[SyncStream] No pong after returning to tab. Reconnecting...');
            scheduleReconnect(50);
          }
        }, 3000);
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (watchdogIntervalRef.current) clearInterval(watchdogIntervalRef.current);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [scheduleReconnect]);

  if (!hasJoined) {
    return (
      <>
        <AnimatePresence>
          {showRefreshSplash && (
            <KivoRefreshSplash onComplete={() => setShowRefreshSplash(false)} />
          )}
        </AnimatePresence>

        {!hasSharedLink && activePage !== '/' ? (
          <LegalPages
            page={activePage}
            onNavigate={handleNavigatePage}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        ) : (
          <RoomJoinModal
            initialRoomId={roomId}
            hasSharedLink={hasSharedLink}
            isPendingApproval={isPendingApproval}
            isDeclined={isDeclined}
            declinedMessage={declinedMessage}
            onRequestJoin={handleRequestJoin}
            onCancelPending={handleCancelPending}
            theme={theme}
            onToggleTheme={toggleTheme}
            onNavigatePage={handleNavigatePage}
          />
        )}
      </>
    );
  }

  const isCurrentUserHost = Boolean(currentUser?.isCreator || currentUser?.isAdmin || currentUser?.isHost);
  const hostParticipant =
    roomState?.participants.find((p) => p.isCreator) ||
    roomState?.participants.find((p) => p.isAdmin || p.isHost);
  const currentMode = roomState?.purpose === 'music' ? 'music' : (roomState?.mode || 'youtube');

  return (
    <div
      data-mood={roomState?.moodTheme || 'kivo-neon'}
      className="h-[100dvh] w-screen flex flex-col bg-canvas text-ink overflow-hidden font-sans select-none transition-colors duration-300"
    >
      {/* Voice Speaker Autoplay Unlock Prompt (only shown if browser blocks incoming voice audio) */}
      {voiceChat.needsAudioUnlock && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[65] max-w-md w-[calc(100%-2rem)] animate-toast-in">
          <button
            type="button"
            onClick={() => {
              unlockSoundEffects();
              void voiceChat.unlockVoiceAudio();
            }}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-coral hover:bg-coral-hover text-white font-semibold text-xs shadow-xl transition-all cursor-pointer active:scale-95"
          >
            <Volume2 className="w-4 h-4 shrink-0" />
            <span>Voice chat is live — Tap to unmute room speakers</span>
          </button>
        </div>
      )}

      {/* Targeted Buzz Notification Banner (visible only to the buzzed user) */}
      <AnimatePresence>
        {buzzAlert && (
          <motion.div
            key={buzzAlert.id}
            initial={{ opacity: 0, y: -18, scale: 0.94 }}
            animate={
              buzzAlert.shouldVibrate
                ? {
                    opacity: 1,
                    y: 0,
                    scale: 1,
                    x: [0, -6, 6, -4, 4, 0],
                  }
                : {
                    opacity: 1,
                    y: 0,
                    scale: 1,
                  }
            }
            exit={{ opacity: 0, y: -14, scale: 0.95 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="fixed top-16 left-1/2 -translate-x-1/2 z-[70] max-w-sm w-[calc(100%-2rem)]"
          >
            <div className="studio-card flex items-center justify-between gap-3 px-4 py-3 rounded-xl border-coral/60 shadow-2xl text-xs text-ink">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-coral/12 border border-coral/35 flex items-center justify-center shrink-0 relative">
                  <AvatarIcon name={buzzAlert.fromUserAvatar} className="text-lg" />
                  <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-coral text-white flex items-center justify-center shadow-xs">
                    <Vibrate className="w-2.5 h-2.5" />
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="font-display font-bold text-ink truncate">
                    {buzzAlert.fromUserName} buzzed you!
                  </div>
                  <div className="text-[11px] text-ink-muted truncate">
                    Hey, check the room
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (buzzAlertTimerRef.current) clearTimeout(buzzAlertTimerRef.current);
                  setBuzzAlert(null);
                }}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer shrink-0"
                aria-label="Dismiss buzz"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Server Action Feedback Toast */}
      {serverNotice && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] max-w-md w-[calc(100%-2rem)] animate-toast-in">
          <div className="studio-card flex items-center justify-between gap-3 px-4 py-3 rounded-xl border-coral/35 shadow-xl text-xs text-ink">
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-coral shrink-0" />
              <span className="font-medium leading-snug">{serverNotice}</span>
            </div>
            <button
              onClick={() => setServerNotice(null)}
              className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer shrink-0"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Top App Header (Hidden in Fullscreen and Mobile Landscape mode to keep the view clean) */}
      {!isFullscreen && !isMobileLandscape && (
        <Header
          roomId={roomId}
          mode={currentMode}
          purpose={roomState?.purpose || 'video'}
          onModeChange={handleModeChange}
          participants={roomState?.participants || []}
          currentUser={currentUser}
          latencyMs={latencyMs}
          isChatOpen={isChatOpen}
          onToggleChat={handleToggleChat}
          unreadCount={unreadCount}
          onOpenHealthMonitor={() => setIsHealthModalOpen(true)}
          congestedCount={congestionAlerts.length}
          onKickParticipant={handleKickParticipant}
          onSetAdminAccess={handleSetAdminAccess}
          onBuzzUser={handleBuzzUser}
          onSetAllowBuzz={handleSetAllowBuzz}
          connectionStatus={connectionStatus}
          onLeaveRoom={handleLeaveRoom}
          pendingRequests={isCurrentUserHost ? pendingApprovalRequests : []}
          onRespondJoinRequest={handleRespondJoinRequest}
          resyncNotice={resyncNotice}
          webBrowseState={roomState?.webBrowse}
          onToggleProxy={() => {
            const currentProxy = roomState?.webBrowse?.useProxy ?? true;
            handleWebNavigate(
              roomState?.webBrowse?.url || 'https://www.bing.com/?setlang=en',
              roomState?.webBrowse?.title || 'Bing Search',
              !currentProxy,
              'navigate'
            );
          }}
        />
      )}

      {/* Automated Health Monitor Alert Banner for Room Admins (Hidden in Fullscreen / Landscape) */}
      {isCurrentUserHost && !isFullscreen && !isMobileLandscape && (
        <HealthMonitorAlertBanner
          alerts={congestionAlerts}
          onKickParticipant={handleKickParticipant}
          onDismissAlert={handleDismissAlert}
          onOpenHealthMonitor={() => setIsHealthModalOpen(true)}
        />
      )}

      {/* Main Stage & Sidebar Layout (Mobile-first responsive layout, Fullscreen/Landscape edge-to-edge) */}
      <main className={`flex-1 flex flex-col md:flex-row overflow-hidden relative min-h-0 ${
        isMobileLandscape || isFullscreen ? 'fixed inset-0 z-50 w-screen h-[100dvh] bg-black' : ''
      }`}>
        {/* Floating live emoji reactions over video player */}
        <FloatingReactionsOverlay reactions={floatingReactions} />

        {/* Video / Music / Browser Section */}
        <div className={`w-full flex flex-col bg-canvas overflow-hidden relative min-h-0 ${
          isMobileLandscape || isFullscreen || currentMode === 'music' ? 'flex-1 h-full w-full' : 'md:flex-1 flex-shrink-0 md:flex-shrink'
        }`}>
          {currentMode === 'youtube' ? (
            <YouTubeView
              youtubeState={roomState?.youtube || {
                videoId: 'dQw4w9WgXcQ',
                videoTitle: 'Never Gonna Give You Up',
                state: 'paused',
                currentTime: 0,
                lastUpdated: Date.now(),
                playbackRate: 1,
              }}
              isHost={isCurrentUserHost}
              currentUserId={currentUser?.id}
              hostName={hostParticipant?.name || 'Host'}
              jitterStats={jitterStats}
              latencyMs={latencyMs}
              isMobileLandscape={isMobileLandscape}
              isFullscreen={isFullscreen}
              onToggleFullscreen={(val) => setIsFullscreen(val)}
              isWatchSearchOpen={isMobileScreen && mobileTab === 'watchlist'}
              onToggleWatchSearch={isMobileScreen ? handleToggleMobileWatchSearch : undefined}
              onResyncNotice={setResyncNotice}
              onControl={handleYouTubeControl}
            />
          ) : currentMode === 'music' ? (
            <MusicLoungeView
              youtubeState={roomState?.youtube || {
                videoId: '',
                videoTitle: '',
                videoAuthor: '',
                state: 'paused',
                currentTime: 0,
                lastUpdated: Date.now(),
                playbackRate: 1,
              }}
              musicQueue={roomState?.musicQueue || []}
              musicHistory={roomState?.musicHistory || []}
              isHost={isCurrentUserHost}
              hostName={hostParticipant?.name || 'Host'}
              jitterStats={jitterStats}
              isMobileLandscape={isMobileLandscape}
              isFullscreen={isFullscreen}
              onControl={handleYouTubeControl}
              onPlayTrack={handlePlayMusicTrack}
              onAddToQueue={handleAddMusicToQueue}
              onRemoveFromQueue={handleRemoveMusicFromQueue}
              messages={messages}
              participants={roomState?.participants || []}
              currentUser={currentUser}
              onSendMessage={handleSendMessage}
              onSendReaction={handleSendReaction}
              typingUsers={typingUsers}
              onTypingChange={handleTypingChange}
              polls={roomState?.polls || []}
              onCreatePoll={handleCreatePoll}
              onVotePoll={handleVotePoll}
              onClosePoll={handleClosePoll}
              moodTheme={roomState?.moodTheme || 'kivo-neon'}
              onChangeMood={handleMoodChange}
              onKickParticipant={handleKickParticipant}
              onSetAdminAccess={handleSetAdminAccess}
              onSetSpeakingAccess={handleSetSpeakingAccess}
              onSetMicMute={handleSetMicMute}
              onBuzzUser={handleBuzzUser}
              onSetAllowBuzz={handleSetAllowBuzz}
              unreadCount={unreadCount}
              onClearUnread={() => setUnreadCount(0)}
              pendingRequests={isCurrentUserHost ? pendingApprovalRequests : []}
              onRespondJoinRequest={handleRespondJoinRequest}
            />
          ) : (
            <WebCoBrowseView
              webBrowseState={roomState?.webBrowse || {
                url: 'https://www.bing.com/?setlang=en',
                title: 'Bing Search',
                useProxy: true,
                lastUpdated: Date.now(),
                reloadCounter: 0,
                bookmarks: [],
              }}
              isHost={isCurrentUserHost}
              hostName={hostParticipant?.name || 'Host'}
              isMobileLandscape={isMobileLandscape}
              isFullscreen={isFullscreen}
              currentUserId={currentUser?.id}
              latestInteraction={latestWebInteraction}
              onToggleFullscreen={(val) => setIsFullscreen(val)}
              onNavigate={handleWebNavigate}
              onInteraction={handleWebInteraction}
              onAddBookmark={handleWebAddBookmark}
              onDeleteBookmark={handleWebDeleteBookmark}
            />
          )}
        </div>

        {/* Mobile View Lower Section (< 768px screens for Video & Web modes; Music lounge has integrated native mobile layout) */}
        {isMobileScreen && !isMobileLandscape && !isFullscreen && currentMode !== 'music' ? (
          <div className="flex-1 flex flex-col bg-canvas overflow-hidden min-h-0">
            {/* Content area: Clicking "What to Watch" in player controls swaps Chat out for live YouTube search */}
            <AnimatePresence mode="wait" initial={false}>
              {isCurrentUserHost && currentMode === 'youtube' && mobileTab === 'watchlist' ? (
                <motion.div
                  key="mobile-youtube-search"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="flex-1 flex flex-col overflow-hidden min-h-0"
                >
                  <MobileWatchlistTab
                    isHost={isCurrentUserHost}
                    currentVideoId={roomState?.youtube.videoId || ''}
                    onSelectVideo={(videoId, title, author) => {
                      handleYouTubeControl({
                        action: 'change_video',
                        videoId,
                        title,
                        author,
                      });
                      setMobileTab('chat');
                      setUnreadCount(0);
                    }}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="mobile-live-chat"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="flex-1 flex flex-col overflow-hidden min-h-0"
                >
                  <ChatSidebar
                    isOpen={true}
                    onClose={() => {}}
                    messages={messages}
                    participants={roomState?.participants || []}
                    currentUser={currentUser}
                    onSendMessage={handleSendMessage}
                    onSendReaction={handleSendReaction}
                    typingUsers={typingUsers}
                    onTypingChange={handleTypingChange}
                    polls={roomState?.polls || []}
                    onCreatePoll={handleCreatePoll}
                    onVotePoll={handleVotePoll}
                    onClosePoll={handleClosePoll}
                    moodTheme={roomState?.moodTheme || 'kivo-neon'}
                    onChangeMood={handleMoodChange}
                    isMobileLayout={true}
                    onKickParticipant={handleKickParticipant}
                    onSetAdminAccess={handleSetAdminAccess}
                    onSetSpeakingAccess={handleSetSpeakingAccess}
                    onSetMicMute={handleSetMicMute}
                    onBuzzUser={handleBuzzUser}
                    onSetAllowBuzz={handleSetAllowBuzz}
                    pendingRequests={isCurrentUserHost ? pendingApprovalRequests : []}
                    onRespondJoinRequest={handleRespondJoinRequest}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : !isMobileLandscape && !isFullscreen ? (
          /* Desktop Layout: Right-side Chat Panel (in Music mode, only show on lg+ because <1024px has native Chat tab) */
          <div className={currentMode === 'music' ? 'hidden lg:flex h-full' : 'flex h-full'}>
            <ChatSidebar
              isOpen={isChatOpen}
              onClose={() => setIsChatOpen(false)}
              messages={messages}
              participants={roomState?.participants || []}
              currentUser={currentUser}
              onSendMessage={handleSendMessage}
              onSendReaction={handleSendReaction}
              typingUsers={typingUsers}
              onTypingChange={handleTypingChange}
              polls={roomState?.polls || []}
              onCreatePoll={handleCreatePoll}
              onVotePoll={handleVotePoll}
              onClosePoll={handleClosePoll}
              moodTheme={roomState?.moodTheme || 'kivo-neon'}
              onChangeMood={handleMoodChange}
              isMobileLayout={false}
              onKickParticipant={handleKickParticipant}
              onSetAdminAccess={handleSetAdminAccess}
              onSetSpeakingAccess={handleSetSpeakingAccess}
              onSetMicMute={handleSetMicMute}
              onBuzzUser={handleBuzzUser}
              onSetAllowBuzz={handleSetAllowBuzz}
              pendingRequests={isCurrentUserHost ? pendingApprovalRequests : []}
              onRespondJoinRequest={handleRespondJoinRequest}
            />
          </div>
        ) : null}
      </main>

      {/* Room Health & Adaptive Jitter Buffer Modal */}
      <RoomHealthModal
        isOpen={isHealthModalOpen}
        onClose={() => setIsHealthModalOpen(false)}
        participants={roomState?.participants || []}
        currentUser={currentUser}
        latencyThresholdMs={latencyThresholdMs}
        onUpdateThreshold={setLatencyThresholdMs}
        isAutoMonitorEnabled={isAutoMonitorEnabled}
        onToggleAutoMonitor={setIsAutoMonitorEnabled}
        jitterStats={jitterStats}
        onSetJitterMode={handleSetJitterMode}
        onKickParticipant={handleKickParticipant}
        onSetAdminAccess={handleSetAdminAccess}
      />

      {/* Kicked Notification Modal */}
      <KickedNotificationModal
        isOpen={isKicked}
        reason={kickReason}
        onReturnToLobby={() => {
          clearActiveRoomSession();
          setIsKicked(false);
          setHasJoined(false);
          setHasSharedLink(false);
          setRoomId('');
          roomIdRef.current = '';
          setCurrentUser(null);
          setRoomState(null);
          const url = new URL(window.location.href);
          url.searchParams.delete('room');
          window.location.href = url.pathname;
        }}
      />
    </div>
  );
}
