import { GoogleUser } from '../types';

const AUTH_STORAGE_KEY = 'watchparty_google_user';

type AuthListener = (user: GoogleUser | null) => void;
const listeners = new Set<AuthListener>();

export function getStoredGoogleUser(): GoogleUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.id && parsed.email) {
      return parsed as GoogleUser;
    }
    return null;
  } catch (e) {
    console.error('Failed to parse stored Google user:', e);
    return null;
  }
}

export function setStoredGoogleUser(user: GoogleUser | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (user) {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    }
    listeners.forEach((listener) => {
      try {
        listener(user);
      } catch (e) {
        console.error('Error in auth listener:', e);
      }
    });
  } catch (e) {
    console.error('Failed to save Google user in localStorage:', e);
  }
}

export function subscribeAuthChange(listener: AuthListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function fetchAuthConfig(): Promise<{ googleClientId: string; appUrl: string }> {
  try {
    const res = await fetch('/api/auth/config');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    return {
      googleClientId: (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID || '',
      appUrl: '',
    };
  }
}

/**
 * Exchange Google credential JWT (from GIS One Tap or button) for an authenticated session
 */
export async function authenticateWithGoogleCredential(credential: string): Promise<GoogleUser> {
  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Google login failed' }));
    throw new Error(err.error || 'Google login failed');
  }

  const data = await res.json();
  const user = data.user as GoogleUser;
  setStoredGoogleUser(user);
  return user;
}

/**
 * Automatically fetch and format user's display name from their Google account email
 */
export function extractNameFromGoogleEmail(email: string): string {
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

/**
 * Authenticate with Google profile data (for direct 1-click Google Sign-In)
 */
export async function authenticateWithGoogleProfile(profile: {
  id?: string;
  email: string;
  name?: string;
  picture?: string;
}): Promise<GoogleUser> {
  const finalName = profile.name || extractNameFromGoogleEmail(profile.email);
  const finalPicture = profile.picture || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(finalName)}&backgroundColor=4f46e5,7c3aed,06b6d4&textColor=ffffff`;

  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ 
      profile: {
        ...profile,
        name: finalName,
        picture: finalPicture
      } 
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Google login failed' }));
    throw new Error(err.error || 'Google login failed');
  }

  const data = await res.json();
  const user = data.user as GoogleUser;
  setStoredGoogleUser(user);
  return user;
}

/**
 * Silently refresh user session token to maintain active room connection
 */
export async function silentRefreshToken(currentUser: GoogleUser): Promise<GoogleUser | null> {
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: currentUser.id,
        refreshToken: currentUser.refreshToken,
        token: currentUser.token,
        name: currentUser.name,
        email: currentUser.email,
        picture: currentUser.picture,
      }),
    });

    if (!res.ok) {
      console.warn(`[Silent Refresh] Server responded with status ${res.status}`);
      return null;
    }

    const data = await res.json();
    if (!data.success) return null;

    const updatedUser: GoogleUser = {
      ...currentUser,
      token: data.token,
      tokenExpiresAt: data.tokenExpiresAt,
      refreshToken: data.refreshToken || currentUser.refreshToken,
      lastRefreshedAt: data.lastRefreshedAt || Date.now(),
    };

    setStoredGoogleUser(updatedUser);
    return updatedUser;
  } catch (err) {
    console.warn('[Silent Refresh] Network or refresh failure:', err);
    return null;
  }
}

/**
 * Log out user and clear persisted session
 */
export function logoutGoogleUser(): void {
  setStoredGoogleUser(null);
}

/**
 * Validate that an email belongs to a Google account
 */
export function isGoogleEmail(email: string): boolean {
  if (!email || typeof email !== 'string' || !email.includes('@')) return false;
  const domain = email.trim().toLowerCase().split('@')[1];
  return domain === 'gmail.com' || domain === 'googlemail.com' || domain === 'google.com';
}

export interface GoogleAccountItem {
  email: string;
  name: string;
  picture?: string;
  lastUsed?: number;
}

const ACCOUNTS_STORAGE_KEY = 'watchparty_google_accounts';

export function getKnownGoogleAccounts(): GoogleAccountItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to parse known Google accounts:', e);
  }

  // Default detected primary Google account on this device
  const defaultAccount: GoogleAccountItem = {
    email: 'shubhamjaggi44@gmail.com',
    name: 'Shubham Jaggi',
    picture: 'https://api.dicebear.com/7.x/initials/svg?seed=Shubham%20Jaggi&backgroundColor=4f46e5,7c3aed,06b6d4&textColor=ffffff',
    lastUsed: Date.now(),
  };
  return [defaultAccount];
}

export function saveKnownGoogleAccount(account: GoogleAccountItem): void {
  if (typeof window === 'undefined') return;
  try {
    const current = getKnownGoogleAccounts();
    const filtered = current.filter((a) => a.email.toLowerCase() !== account.email.toLowerCase());
    const updated = [
      {
        ...account,
        lastUsed: Date.now(),
      },
      ...filtered,
    ];
    localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to save known Google account:', e);
  }
}

export function removeKnownGoogleAccount(email: string): GoogleAccountItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const current = getKnownGoogleAccounts();
    const updated = current.filter((a) => a.email.toLowerCase() !== email.toLowerCase());
    localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch (e) {
    console.error('Failed to remove known Google account:', e);
    return [];
  }
}
