'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ADSENSE_CLIENT_ID, isAdFreeTier } from '@/lib/ads/googleAds';
import { evaluateSubscriptionAccess } from '@/lib/auth/subscriptionAccess';
import { onAuthChange } from '@/lib/auth/userAccount';

interface GoogleAdUnitProps {
  /** AdSense ad unit slot ID (e.g. "1234567890") */
  slot: string;
  format?: 'auto' | 'horizontal' | 'rectangle' | 'fluid';
  className?: string;
}

/**
 * Responsive Google AdSense display unit.
 * - Automatically hidden (renders null) for Pro & Master Pro subscribers.
 * - Gracefully renders null if NEXT_PUBLIC_ADSENSE_CLIENT_ID or slot is not configured.
 */
export function GoogleAdUnit({ slot, format = 'auto', className = '' }: GoogleAdUnitProps) {
  const [adFree, setAdFree] = useState(true); // Start hidden until client tier check runs to prevent flash for paid users
  const pushedRef = useRef(false);

  useEffect(() => {
    const sync = () => {
      try {
        const state = evaluateSubscriptionAccess();
        setAdFree(isAdFreeTier(state?.tier));
      } catch {
        setAdFree(false);
      }
    };
    sync();
    const unsub = onAuthChange(sync);
    window.addEventListener('mi007-user-updated', sync);
    return () => {
      unsub();
      window.removeEventListener('mi007-user-updated', sync);
    };
  }, []);

  useEffect(() => {
    if (adFree || !ADSENSE_CLIENT_ID || !slot || pushedRef.current) return;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
      pushedRef.current = true;
    } catch {
      // Ignore if script is still loading or blocked by an ad blocker
    }
  }, [adFree, slot]);

  if (adFree || !ADSENSE_CLIENT_ID || !slot) {
    return null;
  }

  return (
    <div
      className={`w-full overflow-hidden flex flex-col items-center justify-center ${className}`}
      aria-label="Sponsored Advertisement"
    >
      <span className="text-[9px] font-mono uppercase tracking-widest opacity-45 mb-1">
        Advertisement
      </span>
      <ins
        className="adsbygoogle block w-full max-w-[970px] min-h-[90px]"
        style={{ display: 'block' }}
        data-ad-client={ADSENSE_CLIENT_ID}
        data-ad-slot={slot}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </div>
  );
}
