export interface ActiveRoomSession {
  roomId: string;
  userName: string;
  userId: string;
  avatar: string;
  isHost: boolean;
  joinedAt: number;
  lastActiveAt: number;
  sessionExpiresAt: number;
  googleEmail?: string;
  googlePicture?: string;
}

const ROOM_SESSION_KEY = 'watchparty_active_room_session_v1';
export const THREE_HOURS_MS = 3 * 60 * 60 * 1000; // 3 Hours (10,800,000 ms)

/**
 * Persist the user's active room session with a 3-hour expiration window.
 */
export function saveActiveRoomSession(data: {
  roomId: string;
  userName: string;
  userId: string;
  avatar: string;
  isHost: boolean;
  googleEmail?: string;
  googlePicture?: string;
  joinedAt?: number;
  sessionExpiresAt?: number;
}): ActiveRoomSession {
  const now = Date.now();
  const session: ActiveRoomSession = {
    roomId: data.roomId,
    userName: data.userName,
    userId: data.userId,
    avatar: data.avatar,
    isHost: data.isHost,
    googleEmail: data.googleEmail,
    googlePicture: data.googlePicture,
    joinedAt: data.joinedAt || now,
    lastActiveAt: now,
    sessionExpiresAt: data.sessionExpiresAt || (now + THREE_HOURS_MS),
  };

  try {
    localStorage.setItem(ROOM_SESSION_KEY, JSON.stringify(session));
  } catch (err) {
    console.error('Failed to save room session to localStorage:', err);
  }

  return session;
}

/**
 * Retrieve the active room session from localStorage if within the 3-hour window.
 */
export function getActiveRoomSession(): ActiveRoomSession | null {
  try {
    const raw = localStorage.getItem(ROOM_SESSION_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as ActiveRoomSession;
    if (!parsed || !parsed.roomId || !parsed.userId) {
      clearActiveRoomSession();
      return null;
    }

    const now = Date.now();
    // Validate that the session is still within the 3-hour lifetime
    if (parsed.sessionExpiresAt && now > parsed.sessionExpiresAt) {
      console.log('[RoomSession] Stored 3-hour room session expired, clearing...');
      clearActiveRoomSession();
      return null;
    }

    return parsed;
  } catch (err) {
    console.error('Failed to read active room session:', err);
    clearActiveRoomSession();
    return null;
  }
}

/**
 * Update the activity timestamp to keep the session alive.
 */
export function touchActiveRoomSession(): void {
  try {
    const session = getActiveRoomSession();
    if (session) {
      session.lastActiveAt = Date.now();
      localStorage.setItem(ROOM_SESSION_KEY, JSON.stringify(session));
    }
  } catch (e) {}
}

/**
 * Update partial room session fields (e.g. if host changes or avatar changes).
 */
export function updateActiveRoomSession(partial: Partial<ActiveRoomSession>): void {
  try {
    const current = getActiveRoomSession();
    if (current) {
      const updated = {
        ...current,
        ...partial,
        lastActiveAt: Date.now(),
      };
      localStorage.setItem(ROOM_SESSION_KEY, JSON.stringify(updated));
    }
  } catch (e) {}
}

/**
 * Clear the stored room session (e.g. when user deliberately leaves the room or signs out).
 */
export function clearActiveRoomSession(): void {
  try {
    localStorage.removeItem(ROOM_SESSION_KEY);
  } catch (e) {}
}

/**
 * Calculate remaining session time in minutes.
 */
export function getRemainingSessionMinutes(): number {
  const session = getActiveRoomSession();
  if (!session) return 0;
  const remaining = session.sessionExpiresAt - Date.now();
  return Math.max(0, Math.floor(remaining / 60000));
}
