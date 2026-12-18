import React, { useEffect, useRef } from 'react';
import { ensureAdSenseScript, getAdSenseClientId, isValidAdSlotId } from '../utils/adsense';

interface AdSenseSlotProps {
  slotId?: string;
  format?: 'auto' | 'horizontal' | 'rectangle';
  className?: string;
}

/**
 * Policy-safe Google AdSense container for editorial/publisher pages.
 * Renders null unless both VITE_ADSENSE_CLIENT_ID and slotId are configured,
 * ensuring clean preview environments without broken ad boxes or mock placeholders.
 */
export const AdSenseSlot: React.FC<AdSenseSlotProps> = ({
  slotId,
  format = 'auto',
  className = '',
}) => {
  const clientId = getAdSenseClientId();
  const cleanSlotId = (slotId || '').trim();
  const isConfigured = Boolean(clientId) && isValidAdSlotId(cleanSlotId);
  const pushedRef = useRef(false);

  useEffect(() => {
    if (!isConfigured || pushedRef.current) return;
    if (!ensureAdSenseScript(clientId)) return;

    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
      pushedRef.current = true;
    } catch {
      // Ignore AdSense push failures when blocked by user privacy extensions
    }
  }, [clientId, cleanSlotId, isConfigured]);

  if (!isConfigured) {
    return null;
  }

  return (
    <aside
      aria-label="Sponsored advertisement"
      className={`w-full rounded-xl border border-border bg-surface/60 px-4 py-3 text-center overflow-hidden ${className}`}
    >
      <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-subtle">
        Advertisement
      </div>
      <ins
        className="adsbygoogle block w-full min-h-[90px]"
        style={{ display: 'block' }}
        data-ad-client={clientId}
        data-ad-slot={cleanSlotId}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </aside>
  );
};
