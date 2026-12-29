'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LoginModal } from './LoginModal';
import { getUserAccount, onAuthChange } from '@/lib/auth/userAccount';

const DISMISS_KEY = 'mi007_guest_trial_prompt_dismissed_at';
const DISMISS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SHOW_DELAY_MS = 5_000; // 5s after landing on public pages

const GATED_PREFIXES = ['/terminal', '/chart', '/dashboard', '/account'];

interface GuestTrialPromptProps {
  isSignedIn?: boolean;
  onAuthSuccess?: () => void;
}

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
      // Ignore storage access errors
    }

    const timer = window.setTimeout(() => {
      if (!getUserAccount()) {
        setVisible(true);
      }
    }, SHOW_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [localSignedIn, isGatedRoute, pathname]);

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Ignore storage quota errors
    }
  };

  if (localSignedIn && !loginOpen) return null;

  return (
    <>
      {visible && !localSignedIn && (
        <div
          role="dialog"
          aria-label="Start 15-Day Free Trial"
          className="fixed bottom-4 left-4 z-[60] w-[calc(100vw-2rem)] max-w-[360px] rounded-xl border border-slate-700/90 bg-[#0F172A]/95 text-slate-100 shadow-2xl backdrop-blur-md p-4 transition-all"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-extrabold tracking-wide text-emerald-400 uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              15-Day Free Trial · No Card Needed
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss trial prompt"
              className="text-slate-400 hover:text-white text-xs font-bold px-1.5 py-0.5 rounded hover:bg-slate-800 transition cursor-pointer"
            >
              ✕
            </button>
          </div>

          <h3 className="mt-2.5 text-sm font-extrabold tracking-tight text-white">
            Unlock Full MI-007 Pro Access
          </h3>
          <p className="mt-1 text-[11.5px] leading-relaxed text-slate-300">
            Create your free account in 1 click to activate your 15-day institutional trial:
          </p>

          <ul className="mt-2 space-y-1 text-[11px] text-slate-300">
            <li className="flex items-center gap-1.5">
              <span className="text-emerald-400 font-bold">✓</span>
              <span>Cloud-saved watchlists, drawings &amp; chart templates</span>
            </li>
            <li className="flex items-center gap-1.5">
              <span className="text-emerald-400 font-bold">✓</span>
              <span>Live WhatsApp &amp; Browser SMC setup alerts</span>
            </li>
            <li className="flex items-center gap-1.5">
              <span className="text-emerald-400 font-bold">✓</span>
              <span>Full F&amp;O Chain, MI-007 Lab &amp; Broker Position Sizing</span>
            </li>
          </ul>

          <div className="mt-3.5 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setLoginMode('signup');
                setLoginOpen(true);
              }}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-white hover:bg-slate-100 text-slate-950 font-bold text-xs py-2.5 px-3 shadow-sm transition cursor-pointer"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.11A12 12 0 0 0 12 24z" />
                <path fill="#FBBC05" d="M5.27 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.55.37-2.27V6.62H1.26A12 12 0 0 0 0 12c0 1.94.46 3.77 1.26 5.38l4.01-3.11z" />
                <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.62l4.01 3.11C6.22 6.88 8.87 4.77 12 4.77z" />
              </svg>
              <span>Continue with Google — Free 15 Days</span>
            </button>

            <div className="flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setLoginMode('signin');
                  setLoginOpen(true);
                }}
                className="text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
              >
                Already have an account? Sign in
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Maybe later
              </button>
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
