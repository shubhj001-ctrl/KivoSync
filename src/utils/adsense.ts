declare global {
  interface Window {
    adsbygoogle?: Record<string, unknown>[];
  }
}

const ADSENSE_CLIENT_PATTERN = /^ca-pub-\d{10,20}$/;
const ADSENSE_SLOT_PATTERN = /^\d{6,20}$/;

export function getAdSenseClientId(): string {
  const raw = (import.meta.env.VITE_ADSENSE_CLIENT_ID || '').trim();
  return ADSENSE_CLIENT_PATTERN.test(raw) ? raw : '';
}

export function isValidAdSlotId(slotId?: string): boolean {
  if (!slotId) return false;
  return ADSENSE_SLOT_PATTERN.test(slotId.trim());
}

export function ensureAdSenseScript(clientId?: string): boolean {
  if (typeof document === 'undefined') return false;
  const resolvedClient = (clientId || getAdSenseClientId()).trim();
  if (!ADSENSE_CLIENT_PATTERN.test(resolvedClient)) return false;

  if (!document.querySelector('meta[name="google-adsense-account"]')) {
    const meta = document.createElement('meta');
    meta.name = 'google-adsense-account';
    meta.content = resolvedClient;
    document.head.appendChild(meta);
  }

  const existingScript = document.querySelector<HTMLScriptElement>(
    'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'
  );
  if (!existingScript) {
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
      resolvedClient
    )}`;
    document.head.appendChild(script);
  }

  return true;
}

export function getPublicContactEmail(): string {
  const configured = (import.meta.env.VITE_CONTACT_EMAIL || '').trim();
  if (configured && configured.includes('@')) {
    return configured;
  }
  return 'support@kivosync.app';
}
