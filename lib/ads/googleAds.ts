// ─── Google AdSense & Google Ads (gtag.js) Configuration & Helpers ───────────
// Configure IDs in .env.local (never hardcode production IDs in source):
//   NEXT_PUBLIC_ADSENSE_CLIENT_ID=ca-pub-XXXXXXXXXXXXXXXX
//   NEXT_PUBLIC_ADSENSE_FOOTER_SLOT=1234567890
//   NEXT_PUBLIC_GOOGLE_ADS_ID=AW-XXXXXXXXXX
//   NEXT_PUBLIC_GOOGLE_ADS_SIGNUP_LABEL=AbCdEfGhIjKlMnOpQrSt

import type { SubscriptionTier } from '@/lib/auth/subscriptionAccess';

export const ADSENSE_CLIENT_ID = (process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID || '').trim();
export const ADSENSE_FOOTER_SLOT = (process.env.NEXT_PUBLIC_ADSENSE_FOOTER_SLOT || '').trim();
export const GOOGLE_ADS_ID = (process.env.NEXT_PUBLIC_GOOGLE_ADS_ID || '').trim();
export const GOOGLE_ADS_SIGNUP_LABEL = (process.env.NEXT_PUBLIC_GOOGLE_ADS_SIGNUP_LABEL || '').trim();

/**
 * Ad-free policy: Hide all Google AdSense ads for Pro & Master Pro subscribers.
 * Free, Guest, and 15-Day Trial users see ads cleanly.
 */
export function isAdFreeTier(tier?: SubscriptionTier | null): boolean {
  return tier === 'PRO' || tier === 'MASTER_PRO';
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    adsbygoogle?: unknown[];
  }
}

/**
 * Fire a Google Ads conversion event (e.g. new user signup / trial activation).
 * Safely no-ops if NEXT_PUBLIC_GOOGLE_ADS_ID is not configured.
 */
export function trackGoogleAdsConversion(
  kind: 'signup' | 'trial_start' | 'purchase',
  params?: { value?: number; currency?: string; transactionId?: string }
): void {
  if (typeof window === 'undefined' || !GOOGLE_ADS_ID || typeof window.gtag !== 'function') {
    return;
  }
  try {
    if (kind === 'signup' && GOOGLE_ADS_SIGNUP_LABEL) {
      window.gtag('event', 'conversion', {
        send_to: `${GOOGLE_ADS_ID}/${GOOGLE_ADS_SIGNUP_LABEL}`,
        value: params?.value ?? 1.0,
        currency: params?.currency ?? 'USD',
      });
      return;
    }
    window.gtag('event', kind, {
      send_to: GOOGLE_ADS_ID,
      value: params?.value,
      currency: params?.currency,
      transaction_id: params?.transactionId,
    });
  } catch {
    // Ignore ad-blocker errors
  }
}
