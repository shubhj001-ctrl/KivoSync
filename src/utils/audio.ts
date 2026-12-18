const CHAT_MESSAGE_SOUND_URL =
  '/assets/aistudio/universfield-new-notification-012-363675_f0d9e1db.mp3';

const LOBBY_REQUEST_SOUND_URL =
  '/assets/aistudio/universfield-new-notification-051-494246_b1559967.mp3';

const ROOM_WELCOME_SOUND_URL =
  '/assets/aistudio/universfield-new-notification-036-485897_1431ec6e.mp3';

const ROOM_REACTION_SOUND_URL =
  '/assets/aistudio/soundreality-pop-423717_6ee902ee.mp3';

const ALL_SOUND_URLS = [
  CHAT_MESSAGE_SOUND_URL,
  LOBBY_REQUEST_SOUND_URL,
  ROOM_WELCOME_SOUND_URL,
  ROOM_REACTION_SOUND_URL,
] as const;

let lastLobbySoundAt = 0;
let lastWelcomeSoundAt = 0;
let lastReactionSoundAt = 0;
let lastMessageSoundAt = 0;
let lastBuzzSoundAt = 0;

let sharedAudioCtx: AudioContext | null = null;
const rawBufferCache = new Map<string, ArrayBuffer>();
const rawFetchInFlight = new Map<string, Promise<ArrayBuffer | null>>();
const blobUrlCache = new Map<string, string>();
const decodedBufferCache = new Map<string, AudioBuffer>();
const decodeInFlight = new Map<string, Promise<AudioBuffer | null>>();

const audioPool = new Map<string, HTMLAudioElement[]>();
const audioPoolIndex = new Map<string, number>();
const unlockedAudioEls = new WeakSet<HTMLAudioElement>();
const primingAudioEls = new WeakSet<HTMLAudioElement>();
const activePlayingEls = new WeakSet<HTMLAudioElement>();

let listenersInstalled = false;
let silentBufferUnlocked = false;
let pendingBlockedSound: { url: string; volume: number; queuedAt: number } | null = null;

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

function configureAudioSession(): void {
  if (typeof navigator === 'undefined') return;
  try {
    const navAny = navigator as unknown as { audioSession?: { type?: string } };
    if (navAny.audioSession && navAny.audioSession.type !== 'playback') {
      navAny.audioSession.type = 'playback';
    }
  } catch {}
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

function getPreferredMediaSrc(url: string): string {
  return blobUrlCache.get(url) || url;
}

function ensureAudioPoolForUrl(url: string): HTMLAudioElement[] {
  let pool = audioPool.get(url);
  if (pool) return pool;

  if (typeof Audio === 'undefined') return [];

  const src = getPreferredMediaSrc(url);
  pool = [0, 1].map(() => {
    const el = new Audio(src);
    el.preload = 'auto';
    el.setAttribute('playsinline', 'true');
    el.setAttribute('webkit-playsinline', 'true');
    return el;
  });
  audioPool.set(url, pool);
  audioPoolIndex.set(url, 0);
  return pool;
}

function upgradePoolToBlobUrl(url: string, blobUrl: string): void {
  const pool = audioPool.get(url);
  if (!pool) return;
  pool.forEach((el) => {
    if (activePlayingEls.has(el) || primingAudioEls.has(el)) return;
    if (el.src !== blobUrl) {
      el.src = blobUrl;
      try {
        el.load();
      } catch {}
    }
  });
}

function fetchRawAudio(url: string): Promise<ArrayBuffer | null> {
  const cached = rawBufferCache.get(url);
  if (cached) return Promise.resolve(cached);

  const existing = rawFetchInFlight.get(url);
  if (existing) return existing;

  if (typeof fetch === 'undefined') return Promise.resolve(null);

  const promise = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then((buf) => {
      rawBufferCache.set(url, buf);
      if (typeof URL !== 'undefined' && typeof Blob !== 'undefined' && !blobUrlCache.has(url)) {
        try {
          const blobUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));
          blobUrlCache.set(url, blobUrl);
          upgradePoolToBlobUrl(url, blobUrl);
        } catch {}
      }
      return buf;
    })
    .catch((err) => {
      console.debug('[Audio] Failed to prefetch sound asset:', url, err);
      return null;
    })
    .finally(() => {
      rawFetchInFlight.delete(url);
    });

  rawFetchInFlight.set(url, promise);
  return promise;
}

function decodeAudioUrl(url: string): Promise<AudioBuffer | null> {
  const cached = decodedBufferCache.get(url);
  if (cached) return Promise.resolve(cached);

  const existing = decodeInFlight.get(url);
  if (existing) return existing;

  const ctx = getOrCreateAudioContext();
  if (!ctx) return Promise.resolve(null);

  const promise = fetchRawAudio(url)
    .then((raw) => {
      if (!raw) return null;
      const copy = raw.slice(0);
      return new Promise<AudioBuffer | null>((resolve) => {
        try {
          const maybePromise = ctx.decodeAudioData(
            copy,
            (decoded) => resolve(decoded),
            () => resolve(null)
          );
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then((decoded) => resolve(decoded)).catch(() => resolve(null));
          }
        } catch {
          resolve(null);
        }
      });
    })
    .then((decoded) => {
      if (decoded) {
        decodedBufferCache.set(url, decoded);
      }
      return decoded;
    })
    .finally(() => {
      decodeInFlight.delete(url);
    });

  decodeInFlight.set(url, promise);
  return promise;
}

export function preloadAllRoomSounds(): void {
  if (typeof window === 'undefined') return;
  ALL_SOUND_URLS.forEach((url) => {
    ensureAudioPoolForUrl(url);
    void fetchRawAudio(url).then(() => {
      if (sharedAudioCtx) {
        void decodeAudioUrl(url);
      }
    });
  });
}

function playDecodedBuffer(ctx: AudioContext, buffer: AudioBuffer, volume: number): boolean {
  try {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(0);
    return true;
  } catch (err) {
    console.debug('[Audio] Web Audio playback failed:', err);
    return false;
  }
}

function playViaHtmlAudioPool(url: string, volume: number): Promise<boolean> {
  const pool = ensureAudioPoolForUrl(url);
  if (pool.length === 0) return Promise.resolve(false);

  const idx = audioPoolIndex.get(url) || 0;
  audioPoolIndex.set(url, (idx + 1) % pool.length);
  const el = pool[idx];

  try {
    const preferredSrc = getPreferredMediaSrc(url);
    if (blobUrlCache.has(url) && el.src !== preferredSrc) {
      el.src = preferredSrc;
    }

    activePlayingEls.add(el);
    el.muted = false;
    el.volume = Math.max(0, Math.min(1, volume));
    try {
      el.currentTime = 0;
    } catch {}

    const cleanup = () => {
      activePlayingEls.delete(el);
    };
    el.onended = cleanup;

    const p = el.play();
    if (p && typeof p.then === 'function') {
      return p
        .then(() => {
          unlockedAudioEls.add(el);
          return true;
        })
        .catch((err) => {
          activePlayingEls.delete(el);
          console.debug('[Audio] HTMLAudio playback prevented/failed:', err);
          return false;
        });
    }
    return Promise.resolve(true);
  } catch (err) {
    activePlayingEls.delete(el);
    console.debug('[Audio] HTMLAudio error:', err);
    return Promise.resolve(false);
  }
}

function flushPendingBlockedSound(): void {
  if (!pendingBlockedSound) return;
  const queued = pendingBlockedSound;
  pendingBlockedSound = null;

  // Replay only if queued recently (within 15 seconds)
  if (Date.now() - queued.queuedAt > 15000) return;

  void playSoundEffect(queued.url, queued.volume, false);
}

/**
 * Unlocks Web Audio & pre-warms HTMLAudio elements synchronously inside a user gesture.
 * Safe to call repeatedly across clicks, taps, and room join actions.
 */
export function unlockSoundEffects(): void {
  if (typeof window === 'undefined') return;

  configureAudioSession();

  const ctx = getOrCreateAudioContext();
  if (ctx) {
    const needsResume = (ctx.state as string) !== 'running';
    if (needsResume) {
      try {
        void ctx
          .resume()
          .then(() => {
            if ((ctx.state as string) === 'running') {
              flushPendingBlockedSound();
            }
          })
          .catch(() => {});
      } catch {}
    }

    // Play a 1-sample silent buffer synchronously to permanently unlock iOS/Safari AudioContext
    if (needsResume || !silentBufferUnlocked) {
      try {
        const silentBuffer = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuffer;
        src.connect(ctx.destination);
        src.start(0);
        if ((ctx.state as string) === 'running') {
          silentBufferUnlocked = true;
        }
      } catch {}
    }
  }

  // Decode pre-fetched buffers once AudioContext exists
  ALL_SOUND_URLS.forEach((url) => {
    void decodeAudioUrl(url);

    // Pre-unlock persistent HTMLAudio fallback elements while inside user gesture
    const pool = ensureAudioPoolForUrl(url);
    pool.forEach((el) => {
      if (unlockedAudioEls.has(el) || primingAudioEls.has(el) || activePlayingEls.has(el)) {
        return;
      }
      primingAudioEls.add(el);
      try {
        el.muted = true;
        const playPromise = el.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              if (!activePlayingEls.has(el)) {
                el.pause();
                try {
                  el.currentTime = 0;
                } catch {}
                el.muted = false;
              }
              unlockedAudioEls.add(el);
            })
            .catch(() => {
              if (!activePlayingEls.has(el)) {
                el.muted = false;
              }
            })
            .finally(() => {
              primingAudioEls.delete(el);
            });
        } else {
          primingAudioEls.delete(el);
          unlockedAudioEls.add(el);
        }
      } catch {
        el.muted = false;
        primingAudioEls.delete(el);
      }
    });
  });

  if (ctx && (ctx.state as string) === 'running') {
    flushPendingBlockedSound();
  }
}

function installAutoUnlockListeners(): void {
  if (typeof window === 'undefined' || listenersInstalled) return;
  listenersInstalled = true;

  preloadAllRoomSounds();

  const handleGesture = () => {
    unlockSoundEffects();
  };

  window.addEventListener('pointerdown', handleGesture, { capture: true, passive: true });
  window.addEventListener('pointerup', handleGesture, { capture: true, passive: true });
  window.addEventListener('touchend', handleGesture, { capture: true, passive: true });
  window.addEventListener('click', handleGesture, { capture: true, passive: true });
  window.addEventListener('keydown', handleGesture, { capture: true, passive: true });
}

if (typeof window !== 'undefined') {
  installAutoUnlockListeners();
}

async function playSoundEffect(
  url: string,
  volume: number,
  queueIfBlocked: boolean = false
): Promise<void> {
  if (typeof window === 'undefined') return;

  configureAudioSession();
  const ctx = getOrCreateAudioContext();

  // Never await ctx.resume() outside a user gesture (it can hang indefinitely on mobile Safari).
  // Attempt a non-blocking resume and check state synchronously.
  if (ctx && (ctx.state as string) !== 'running') {
    try {
      void ctx.resume().catch(() => {});
    } catch {}
  }

  // On iOS, HTMLAudioElement bypasses the hardware Silent/Ringer switch even on older iOS versions.
  if (isIOSDevice()) {
    const playedHtmlFirst = await playViaHtmlAudioPool(url, volume);
    if (playedHtmlFirst) return;
  }

  if (ctx && (ctx.state as string) === 'running') {
    const buffer = decodedBufferCache.get(url) || (await decodeAudioUrl(url));
    if (buffer && (ctx.state as string) === 'running') {
      if (playDecodedBuffer(ctx, buffer, volume)) {
        return;
      }
    }
  } else if (ctx) {
    void decodeAudioUrl(url);
  }

  const playedViaHtml = await playViaHtmlAudioPool(url, volume);
  if (!playedViaHtml && queueIfBlocked) {
    pendingBlockedSound = { url, volume, queuedAt: Date.now() };
  }
}

export function playMessageNotificationSound() {
  try {
    const now = Date.now();
    if (now - lastMessageSoundAt < 120) return;
    lastMessageSoundAt = now;
    void playSoundEffect(CHAT_MESSAGE_SOUND_URL, 0.85, false);
  } catch (err) {
    console.debug('Notification sound suppressed:', err);
  }
}

export function playLobbyApprovalSound() {
  try {
    const now = Date.now();
    if (now - lastLobbySoundAt < 350) return;
    lastLobbySoundAt = now;
    void playSoundEffect(LOBBY_REQUEST_SOUND_URL, 0.9, true);
  } catch (err) {
    console.debug('Lobby approval audio error:', err);
  }
}

export function playRoomWelcomeSound() {
  try {
    const now = Date.now();
    if (now - lastWelcomeSoundAt < 350) return;
    lastWelcomeSoundAt = now;
    void playSoundEffect(ROOM_WELCOME_SOUND_URL, 0.9, true);
  } catch (err) {
    console.debug('Room welcome audio error:', err);
  }
}

export function playReactionPopSound() {
  try {
    const now = Date.now();
    if (now - lastReactionSoundAt < 120) return;
    lastReactionSoundAt = now;
    void playSoundEffect(ROOM_REACTION_SOUND_URL, 0.85, false);
  } catch (err) {
    console.debug('Reaction pop audio error:', err);
  }
}

/**
 * Plays a short 2-pulse buzz chime via Web Audio ONLY as a mobile fallback
 * when hardware vibration is unavailable (such as iOS Safari) or blocked.
 */
export function playMobileBuzzTone() {
  try {
    const now = Date.now();
    if (now - lastBuzzSoundAt < 400) return;
    lastBuzzSoundAt = now;

    configureAudioSession();
    const ctx = getOrCreateAudioContext();
    if (!ctx || (ctx.state as string) !== 'running') {
      void playSoundEffect(CHAT_MESSAGE_SOUND_URL, 0.65, false);
      return;
    }

    const start = ctx.currentTime;
    [0, 0.24].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, start + offset);
      osc.frequency.exponentialRampToValueAtTime(660, start + offset + 0.08);
      gain.gain.setValueAtTime(0.001, start + offset);
      gain.gain.linearRampToValueAtTime(0.22, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + offset + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start + offset);
      osc.stop(start + offset + 0.15);
    });
  } catch (err) {
    console.debug('Mobile buzz tone failed:', err);
  }
}
