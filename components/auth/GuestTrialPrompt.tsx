'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LoginModal } from './LoginModal';
import { getUserAccount, onAuthChange } from '@/lib/auth/userAccount';

const SHOW_DELAY_MS = 600; // Show immediately on opening the site
const AUTO_CLOSE_SECONDS = 30; // Stays visible with live fireworks for 30 seconds

const GATED_PREFIXES = ['/terminal', '/chart', '/dashboard', '/account'];

interface GuestTrialPromptProps {
  isSignedIn?: boolean;
  onAuthSuccess?: () => void;
}

const GOLD_TEXT_STYLE: React.CSSProperties = {
  background: 'linear-gradient(180deg, #FFF7CC 0%, #F5D061 32%, #D49B2A 62%, #FFF0A6 84%, #A87414 100%)',
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  filter: 'drop-shadow(0 2px 10px rgba(245, 200, 80, 0.38))',
};

const GOLD_2027_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-cinzel), Georgia, serif',
  background: 'linear-gradient(180deg, #FFFBE0 0%, #FDE073 25%, #D99B26 52%, #FFF2A8 74%, #9E690E 100%)',
  WebkitBackgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  filter: 'drop-shadow(0 4px 18px rgba(234, 179, 8, 0.58))',
};

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  decay: number;
  size: number;
  color: string;
}

const GOLD_PALETTE = ['#FFFBE0', '#FFF0A6', '#F7DA73', '#E5B84B', '#D49B2A', '#FFDF80'];

export function GuestTrialPrompt({ isSignedIn = false, onAuthSuccess }: GuestTrialPromptProps) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const isGatedRoute = GATED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  const [visible, setVisible] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(AUTO_CLOSE_SECONDS);
  const [localSignedIn, setLocalSignedIn] = useState(isSignedIn);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginMode, setLoginMode] = useState<'signin' | 'signup'>('signup');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shownForVisitRef = useRef(false);

  useEffect(() => {
    setLocalSignedIn(isSignedIn || Boolean(getUserAccount()));
    const unsub = onAuthChange((acc) => {
      setLocalSignedIn(Boolean(acc));
    });
    return () => unsub();
  }, [isSignedIn]);

  // Show on EVERY visit for ALL users (guests + signed-in) on public pages
  useEffect(() => {
    if (isGatedRoute) {
      setVisible(false);
      return;
    }
    if (shownForVisitRef.current) return;

    const timer = window.setTimeout(() => {
      shownForVisitRef.current = true;
      setSecondsLeft(AUTO_CLOSE_SECONDS);
      setVisible(true);
    }, SHOW_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [isGatedRoute, pathname]);

  const handleDismiss = () => {
    setVisible(false);
  };

  // 30-second countdown auto-dismiss (pauses if user clicks into LoginModal)
  useEffect(() => {
    if (!visible || loginOpen) return;
    if (secondsLeft <= 0) {
      handleDismiss();
      return;
    }
    const id = window.setTimeout(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [visible, loginOpen, secondsLeft]);

  // Escape key closes popup
  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  // Live 60fps luxury gold fireworks & shimmering particles animation for the full 30 seconds
  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles: SparkParticle[] = [];

    const spawnBurst = (cx?: number, cy?: number) => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width || 420;
      const h = rect.height || 540;
      const x = cx ?? w * (0.14 + Math.random() * 0.72);
      const y = cy ?? h * (0.10 + Math.random() * 0.42);
      const count = 28 + Math.floor(Math.random() * 20);
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const speed = 0.8 + Math.random() * 2.6;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          decay: 0.011 + Math.random() * 0.012,
          size: 1.2 + Math.random() * 2.0,
          color: GOLD_PALETTE[Math.floor(Math.random() * GOLD_PALETTE.length)],
        });
      }
    };

    // Immediate opening celebratory bursts on top-left and top-right
    const initRect = canvas.getBoundingClientRect();
    spawnBurst((initRect.width || 420) * 0.2, (initRect.height || 540) * 0.16);
    spawnBurst((initRect.width || 420) * 0.82, (initRect.height || 540) * 0.18);

    let lastBurstAt = performance.now();

    const tick = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width || 420;
      const h = rect.height || 540;

      // Translucent trail fade for smooth glowing firework streaks
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';

      if (now - lastBurstAt > 850 + Math.random() * 650) {
        spawnBurst();
        lastBurstAt = now;
      }

      // Ambient drifting gold dust sparkles
      if (Math.random() < 0.35) {
        particles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.25,
          vy: -0.15 - Math.random() * 0.3,
          alpha: 0.75,
          decay: 0.014,
          size: 1 + Math.random() * 1.4,
          color: '#FFF4C2',
        });
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.028; // gentle gravity
        p.alpha -= p.decay;

        if (p.alpha <= 0.02) {
          particles.splice(i, 1);
          continue;
        }

        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [visible]);

  const progressPct = Math.max(0, Math.min(100, (secondsLeft / AUTO_CLOSE_SECONDS) * 100));

  return (
    <>
      {visible && (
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
            className="relative w-full max-w-[440px] rounded-2xl overflow-hidden border border-[#D4AF37]/60 shadow-[0_0_65px_rgba(212,175,55,0.32)]"
            style={{
              background:
                'radial-gradient(ellipse at 50% 18%, rgba(212, 175, 55, 0.22) 0%, rgba(16, 12, 5, 0.98) 48%, #040405 100%)',
            }}
          >
            {/* Live 60fps Gold Fireworks Animation Canvas */}
            <canvas
              ref={canvasRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full"
            />

            {/* Close button */}
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close New Year Offer"
              className="absolute top-3 right-3 z-20 w-8 h-8 flex items-center justify-center rounded-full border border-[#D4AF37]/45 bg-black/65 text-[#F5D061] hover:bg-[#D4AF37]/20 hover:text-[#FFF7CC] text-xs font-bold transition cursor-pointer"
            >
              ✕
            </button>

            <div className="relative z-10 px-6 pt-6 pb-5 text-center">
              {/* Brand micro-tag */}
              <div
                className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full border border-[#D4AF37]/45 bg-black/45 text-[10px] font-bold tracking-[0.22em] uppercase text-[#F5D061]"
                style={{ fontFamily: 'var(--font-cinzel), Georgia, serif' }}
              >
                ✦ Market Intelligence - 007 ✦
              </div>

              {/* "Happy" in luxury gold serif */}
              <div
                className="mt-3 px-4 py-0.5 text-2xl sm:text-[28px] font-semibold tracking-[0.16em] leading-tight"
                style={{ ...GOLD_TEXT_STYLE, fontFamily: 'var(--font-cinzel), Georgia, serif' }}
              >
                Happy
              </div>

              {/* "New Year" in flowing gold cursive — generous padding prevents background-clip:text from clipping flourishes */}
              <div
                className="mt-0.5 px-6 py-2 text-5xl sm:text-[60px] leading-[1.32] font-normal overflow-visible"
                style={{ ...GOLD_TEXT_STYLE, fontFamily: 'var(--font-great-vibes), cursive' }}
              >
                New Year
              </div>

              {/* Ornamental Gold Flourish Divider */}
              <div className="flex items-center justify-center gap-2 -mt-1 mb-1">
                <span className="h-px w-16 bg-gradient-to-r from-transparent via-[#D4AF37] to-[#FFF2B2]" />
                <span className="text-[#F5D061] text-xs">❖</span>
                <span className="h-px w-16 bg-gradient-to-l from-transparent via-[#D4AF37] to-[#FFF2B2]" />
              </div>

              {/* Gleaming Metallic Gold "2027" */}
              <div
                className="px-4 py-1 text-6xl sm:text-[74px] font-black tracking-[0.06em] leading-[1.1]"
                style={GOLD_2027_STYLE}
              >
                2027
              </div>

              {/* Offer Headline */}
              <div className="mt-3 rounded-xl border border-[#D4AF37]/45 bg-black/65 backdrop-blur-xs px-4 py-3">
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
                <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-amber-400/55 bg-amber-500/15 text-[10px] font-extrabold tracking-[0.14em] uppercase text-[#FFE58F]">
                  <span>⏳</span>
                  <span>Limited Offer · Valid Till Jan 15, 2027</span>
                </div>

                {/* Global Markets Coverage Strip */}
                <div className="mt-2.5 pt-2 border-t border-[#D4AF37]/25">
                  <div
                    className="text-[9.5px] font-bold tracking-[0.2em] uppercase text-[#E5C158] mb-1.5"
                    style={{ fontFamily: 'var(--font-cinzel), Georgia, serif' }}
                  >
                    Global Markets Coverage
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {['INDIA', 'USA', 'UAE', 'COMMODITIES', 'CRYPTO'].map((mkt) => (
                      <span
                        key={mkt}
                        className="px-2 py-0.5 rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/12 text-[9.5px] font-bold tracking-wider text-[#FFF0A6]"
                      >
                        {mkt}
                      </span>
                    ))}
                  </div>
                </div>

                <p className="mt-2 text-[11px] leading-relaxed text-[#E7D8B1]/90">
                  Institutional SMC, Volume Profile, F&amp;O Analytics &amp; Live WhatsApp Alerts — <strong className="text-[#FFF3B8]">No Card Required</strong>.
                </p>
              </div>

              {/* CTA Buttons */}
              <div className="mt-4 flex flex-col gap-2.5">
                {localSignedIn ? (
                  <button
                    type="button"
                    onClick={() => {
                      handleDismiss();
                      router.push('/terminal');
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 px-4 text-xs sm:text-[13px] font-extrabold tracking-wide text-[#0A0804] shadow-[0_4px_20px_rgba(212,175,55,0.45)] hover:brightness-110 transition cursor-pointer"
                    style={{
                      background: 'linear-gradient(90deg, #C8921F 0%, #F7DA73 48%, #D49B2A 100%)',
                    }}
                  >
                    <span>Launch Live Terminal →</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setLoginMode('signup');
                      setLoginOpen(true);
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 px-4 text-xs sm:text-[13px] font-extrabold tracking-wide text-[#0A0804] shadow-[0_4px_20px_rgba(212,175,55,0.45)] hover:brightness-110 transition cursor-pointer"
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
                )}

                <div className="flex items-center justify-between text-[11px] px-1">
                  {!localSignedIn ? (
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
                  ) : (
                    <span className="text-[#F5D061]/80 font-semibold">Happy 2027, Trader!</span>
                  )}
                  <button
                    type="button"
                    onClick={handleDismiss}
                    className="text-[#B5A47A] hover:text-[#FFF7CC] cursor-pointer"
                  >
                    Continue to Site ({secondsLeft}s) →
                  </button>
                </div>
              </div>

              {/* 30-second Gold Countdown Progress Bar */}
              <div className="mt-3 h-1 w-full rounded-full bg-[#D4AF37]/20 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-1000 ease-linear"
                  style={{
                    width: `${progressPct}%`,
                    background: 'linear-gradient(90deg, #B8860B 0%, #FFF0A6 100%)',
                  }}
                />
              </div>

              <div
                className="mt-2 text-[9.5px] tracking-[0.18em] uppercase text-[#C9B37E]/85"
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
