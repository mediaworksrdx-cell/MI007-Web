'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LoginModal } from './LoginModal';
import { getUserAccount, onAuthChange } from '@/lib/auth/userAccount';

const DISMISS_KEY = 'mi007_ny2027_offer_dismissed_at';
const DISMISS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SHOW_DELAY_MS = 1_200; // 1.2s after opening site so it displays cleanly on arrival

const GATED_PREFIXES = ['/terminal', '/chart', '/dashboard', '/account'];

interface GuestTrialPromptProps {
  isSignedIn?: boolean;
  onAuthSuccess?: () => void;
}

const GOLD_TEXT_STYLE: React.CSSProperties = {
  background: 'linear-gradient(180deg, #FFF7CC 0%, #F5D061 32%, #D49B2A 62%, #FFF0A6 84%, #A87414 100%)',
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  filter: 'drop-shadow(0 2px 10px rgba(245, 200, 80, 0.35))',
};

const GOLD_2027_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-cinzel), Georgia, serif',
  background: 'linear-gradient(180deg, #FFFBE0 0%, #FDE073 25%, #D99B26 52%, #FFF2A8 74%, #9E690E 100%)',
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  filter: 'drop-shadow(0 4px 18px rgba(234, 179, 8, 0.55))',
};

export function GuestTrialPrompt({ isSignedIn = false, onAuthSuccess }: GuestTrialPromptProps) {
  const pathname = usePathname() || '/';
  const isGatedRoute = GATED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  const [visible, setVisible] = useState(false);
  const [localSignedIn, setLocalSignedIn] = useState(isSignedIn);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginMode, setLoginMode] = useState<'signin' | 'signup'>('signup');

  useEffect(() => {
    setLocalSignedIn(isSignedIn || Boolean(getUserAccount()));
    const unsub = onAuthChange((acc) => {
      if (acc) {
        setLocalSignedIn(true);
        setVisible(false);
      } else {
        setLocalSignedIn(false);
      }
    });
    return () => unsub();
  }, [isSignedIn]);

  useEffect(() => {
    if (localSignedIn || isGatedRoute) {
      setVisible(false);
      return;
    }
    try {
      const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (dismissedAt && Date.now() - dismissedAt < DISMISS_TTL_MS) {
        return;
      }
    } catch {
      // Ignore storage errors
    }

    const timer = window.setTimeout(() => {
      if (!getUserAccount()) {
        setVisible(true);
      }
    }, SHOW_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [localSignedIn, isGatedRoute, pathname]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Ignore quota errors
    }
  };

  if (localSignedIn && !loginOpen) return null;

  return (
    <>
      {visible && !localSignedIn && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Happy New Year 2027 Offer — 15 Days Free Trial"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) handleDismiss();
          }}
          className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="relative w-full max-w-[440px] rounded-2xl overflow-hidden border border-[#D4AF37]/55 shadow-[0_0_60px_rgba(212,175,55,0.28)]"
            style={{
              background:
                'radial-gradient(ellipse at 50% 18%, rgba(212, 175, 55, 0.22) 0%, rgba(16, 12, 5, 0.98) 48%, #040405 100%)',
            }}
          >
            {/* Subtle Gold Firework Starbursts & Sparkles */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute -top-6 -left-6 w-36 h-36 opacity-55"
              viewBox="0 0 120 120"
            >
              <g stroke="#F5D061" strokeWidth="1" strokeLinecap="round">
                <line x1="60" y1="60" x2="60" y2="8" />
                <line x1="60" y1="60" x2="60" y2="112" />
                <line x1="60" y1="60" x2="8" y2="60" />
                <line x1="60" y1="60" x2="112" y2="60" />
                <line x1="60" y1="60" x2="22" y2="22" />
                <line x1="60" y1="60" x2="98" y2="98" />
                <line x1="60" y1="60" x2="98" y2="22" />
                <line x1="60" y1="60" x2="22" y2="98" />
                <line x1="60" y1="60" x2="36" y2="14" strokeOpacity="0.6" />
                <line x1="60" y1="60" x2="84" y2="106" strokeOpacity="0.6" />
                <line x1="60" y1="60" x2="106" y2="36" strokeOpacity="0.6" />
                <line x1="60" y1="60" x2="14" y2="84" strokeOpacity="0.6" />
              </g>
              <circle cx="60" cy="60" r="4" fill="#FFF7CC" />
            </svg>
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute -top-4 -right-6 w-40 h-40 opacity-60"
              viewBox="0 0 120 120"
            >
              <g stroke="#F5D061" strokeWidth="1" strokeLinecap="round">
                <line x1="60" y1="60" x2="60" y2="6" />
                <line x1="60" y1="60" x2="60" y2="114" />
                <line x1="60" y1="60" x2="6" y2="60" />
                <line x1="60" y1="60" x2="114" y2="60" />
                <line x1="60" y1="60" x2="20" y2="20" />
                <line x1="60" y1="60" x2="100" y2="100" />
                <line x1="60" y1="60" x2="100" y2="20" />
                <line x1="60" y1="60" x2="20" y2="100" />
                <line x1="60" y1="60" x2="40" y2="12" strokeOpacity="0.65" />
                <line x1="60" y1="60" x2="80" y2="108" strokeOpacity="0.65" />
                <line x1="60" y1="60" x2="108" y2="40" strokeOpacity="0.65" />
                <line x1="60" y1="60" x2="12" y2="80" strokeOpacity="0.65" />
              </g>
              <circle cx="60" cy="60" r="4.5" fill="#FFF7CC" />
            </svg>

            {/* Close button */}
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close New Year Offer"
              className="absolute top-3 right-3 z-10 w-8 h-8 flex items-center justify-center rounded-full border border-[#D4AF37]/40 bg-black/60 text-[#F5D061] hover:bg-[#D4AF37]/20 hover:text-[#FFF7CC] text-xs font-bold transition cursor-pointer"
            >
              ✕
            </button>

            <div className="relative px-6 pt-6 pb-5 text-center">
              {/* Brand micro-tag */}
              <div
                className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full border border-[#D4AF37]/45 bg-[#D4AF37]/10 text-[10px] font-bold tracking-[0.22em] uppercase text-[#F5D061]"
                style={{ fontFamily: 'var(--font-cinzel), Georgia, serif' }}
              >
                ✦ Market Intelligence - 007 ✦
              </div>

              {/* "Happy" in luxury gold serif */}
              <div
                className="mt-3 text-2xl sm:text-[28px] font-semibold tracking-[0.14em]"
                style={{ ...GOLD_TEXT_STYLE, fontFamily: 'var(--font-cinzel), Georgia, serif' }}
              >
                Happy
              </div>

              {/* "New Year" in flowing gold cursive */}
              <div
                className="-mt-2 text-5xl sm:text-[58px] leading-[1.08] font-normal"
                style={{ ...GOLD_TEXT_STYLE, fontFamily: 'var(--font-great-vibes), cursive' }}
              >
                New Year
              </div>

              {/* Ornamental Gold Flourish Divider */}
              <div className="flex items-center justify-center gap-2 my-1">
                <span className="h-px w-16 bg-gradient-to-r from-transparent via-[#D4AF37] to-[#FFF2B2]" />
                <span className="text-[#F5D061] text-xs">❖</span>
                <span className="h-px w-16 bg-gradient-to-l from-transparent via-[#D4AF37] to-[#FFF2B2]" />
              </div>

              {/* Gleaming Metallic Gold "2027" */}
              <div
                className="text-6xl sm:text-[74px] font-black tracking-[0.06em] leading-none my-1"
                style={GOLD_2027_STYLE}
              >
                2027
              </div>

              {/* Offer Headline */}
              <div className="mt-3 rounded-xl border border-[#D4AF37]/40 bg-gradient-to-b from-[#D4AF37]/15 to-black/60 px-4 py-3">
                <div
                  className="text-[11px] font-bold tracking-[0.2em] uppercase text-[#F5D061]"
                  style={{ fontFamily: 'var(--font-cinzel), Georgia, serif' }}
                >
                  New Year Special Offer
                </div>
                <div
                  className="mt-1 text-xl sm:text-2xl font-extrabold tracking-wide"
                  style={{ ...GOLD_TEXT_STYLE, fontFamily: 'var(--font-cinzel), Georgia, serif' }}
                >
                  15 DAYS FREE TRIAL
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#E7D8B1]/90">
                  Start 2027 with institutional SMC, Volume Profile, F&amp;O Analytics &amp; Live WhatsApp Alerts — <strong className="text-[#FFF3B8]">No Card Required</strong>.
                </p>
              </div>

              {/* CTA Buttons */}
              <div className="mt-4 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('signup');
                    setLoginOpen(true);
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 px-4 text-xs sm:text-[13px] font-extrabold tracking-wide text-[#0A0804] shadow-[0_4px_20px_rgba(212,175,55,0.4)] hover:brightness-110 transition cursor-pointer"
                  style={{
                    background: 'linear-gradient(90deg, #C8921F 0%, #F7DA73 48%, #D49B2A 100%)',
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#0A0804" d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.92 2.29-1.97 3l3.18 2.47c1.86-1.71 2.93-4.23 2.93-7.21 0-.4-.04-.79-.23-1.18z" />
                    <path fill="#0A0804" d="M12.17 22c2.65 0 4.88-.88 6.51-2.38l-3.18-2.47c-.88.59-2.01.94-3.33.94-2.56 0-4.73-1.73-5.51-4.05H3.38v2.55A9.83 9.83 0 0 0 12.17 22z" />
                    <path fill="#0A0804" d="M6.66 14.04a5.9 5.9 0 0 1 0-4.08V7.41H3.38a9.83 9.83 0 0 0 0 9.18l3.28-2.55z" />
                    <path fill="#0A0804" d="M12.17 5.91c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.04 2.97 14.82 2 12.17 2a9.83 9.83 0 0 0-8.79 5.41l3.28 2.55c.78-2.32 2.95-4.05 5.51-4.05z" />
                  </svg>
                  <span>Claim 15-Day Free Trial (Google)</span>
                </button>

                <div className="flex items-center justify-between text-[11px] px-1">
                  <button
                    type="button"
                    onClick={() => {
                      setLoginMode('signin');
                      setLoginOpen(true);
                    }}
                    className="text-[#F5D061] hover:text-[#FFF7CC] font-semibold cursor-pointer"
                  >
                    Sign in with Email
                  </button>
                  <button
                    type="button"
                    onClick={handleDismiss}
                    className="text-[#B5A47A] hover:text-[#FFF7CC] cursor-pointer"
                  >
                    Continue to Site →
                  </button>
                </div>
              </div>

              <div
                className="mt-3 pt-2.5 border-t border-[#D4AF37]/20 text-[9.5px] tracking-[0.18em] uppercase text-[#C9B37E]/80"
                style={{ fontFamily: 'var(--font-cinzel), Georgia, serif' }}
              >
                Wishing You a Prosperous &amp; Profitable 2027
              </div>
            </div>
          </div>
        </div>
      )}

      <LoginModal
        isOpen={loginOpen}
        onClose={() => setLoginOpen(false)}
        initialMode={loginMode}
        onLoginSuccess={() => {
          setLoginOpen(false);
          setVisible(false);
          setLocalSignedIn(true);
          onAuthSuccess?.();
        }}
      />
    </>
  );
}
