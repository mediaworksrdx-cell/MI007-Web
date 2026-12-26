'use client';

import { useEffect, useState } from 'react';
import Script from 'next/script';
import { ADSENSE_CLIENT_ID, GOOGLE_ADS_ID, isAdFreeTier } from '@/lib/ads/googleAds';
import { evaluateSubscriptionAccess } from '@/lib/auth/subscriptionAccess';
import { onAuthChange } from '@/lib/auth/userAccount';

/**
 * Loads Google Ads conversion tracking (gtag.js / AW-...) for all visitors,
 * and loads Google AdSense (adsbygoogle.js) ONLY for non-Pro / non-Master Pro users.
 */
export function GoogleAdsScripts() {
  const [adFree, setAdFree] = useState(false);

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

  return (
    <>
      {/* 1. Google Ads Conversion Tracking (gtag.js) */}
      {GOOGLE_ADS_ID && (
        <>
          <Script
            id="google-ads-gtag-src"
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GOOGLE_ADS_ID)}`}
            strategy="afterInteractive"
          />
          <Script id="google-ads-gtag-init" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              window.gtag = gtag;
              gtag('js', new Date());
              gtag('config', '${GOOGLE_ADS_ID}');
            `}
          </Script>
        </>
      )}

      {/* 2. Google AdSense Auto-Ads & Display Units (Hidden for Pro / Master Pro) */}
      {ADSENSE_CLIENT_ID && !adFree && (
        <Script
          id="google-adsense-script"
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADSENSE_CLIENT_ID)}`}
          crossOrigin="anonymous"
          strategy="afterInteractive"
        />
      )}
    </>
  );
}
