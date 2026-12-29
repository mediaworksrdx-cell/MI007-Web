'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { LoginModal } from './LoginModal';
import { GuestTrialPrompt } from './GuestTrialPrompt';
import {
  claimServerTrial,
  fetchServerSubscriptionStatus,
  SubscriptionAccessState,
} from '@/lib/auth/subscriptionAccess';
import { onAuthChange } from '@/lib/auth/userAccount';

interface TerminalAccessGateProps {
  children: React.ReactNode;
  showStatusBanner?: boolean;
}

const ENFORCE_GATE = process.env.NEXT_PUBLIC_ENFORCE_SUBSCRIPTION_GATE !== 'false';

export function TerminalAccessGate({ children, showStatusBanner = false }: TerminalAccessGateProps) {
  const [access, setAccess] = useState<SubscriptionAccessState | null>(null);
  const [checked, setChecked] = useState(!ENFORCE_GATE);
  const [loginOpen, setLoginOpen] = useState(false);
  const [trialBusy, setTrialBusy] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const syncStatus = useCallback(async () => {
    const serverState = await fetchServerSubscriptionStatus();
    setAccess(serverState);
    setChecked(true);
  }, []);

  useEffect(() => {
    syncStatus();
    const unsubAuth = onAuthChange(() => {
      syncStatus();
    });
    return () => {
      unsubAuth();
    };
  }, [syncStatus]);

  const renderTrialBanner = () => {
    if (!showStatusBanner || bannerDismissed || !access?.isSignedIn) return null;

    if (access.isTrialActive) {
      const urgent = access.daysRemaining <= 3;
      return (
        <div
          className={`fixed top-[57px] sm:top-[61px] left-0 right-0 z-40 shadow-sm flex flex-wrap items-center justify-between gap-2 border-b px-4 py-1.5 text-xs ${
            urgent
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                urgent ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            <span>
              Free 15-Day Trial:{' '}
              <strong>
                {access.daysRemaining} {access.daysRemaining === 1 ? 'day' : 'days'} left
              </strong>
              {urgent ? ' — upgrade now to keep uninterrupted live access.' : ''}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/pricing"
              className={`rounded-md px-2.5 py-0.5 font-semibold text-white ${
                urgent ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              Upgrade Plan
            </Link>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              className="text-slate-500 hover:text-slate-800"
              aria-label="Dismiss trial banner"
            >
              ✕
            </button>
          </div>
        </div>
      );
    }

    if (access.isTrialExpired) {
      return (
        <div className="fixed top-[57px] sm:top-[61px] left-0 right-0 z-40 shadow-sm flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-1.5 text-xs text-rose-900">
          <span className="font-medium">
            Your 15-day free trial has expired. Upgrade to restore live feeds and full terminal access.
          </span>
          <Link
            href="/pricing"
            className="rounded-md bg-rose-600 px-2.5 py-0.5 font-semibold text-white hover:bg-rose-700"
          >
            Choose a Plan
          </Link>
        </div>
      );
    }

    return null;
  };

  if (!ENFORCE_GATE) {
    return (
      <>
        {renderTrialBanner()}
        {children}
      </>
    );
  }

  if (!checked) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">
        Verifying subscription access...
      </div>
    );
  }

  if (!access || access.isLockedOut) {
    const handleTrial = async () => {
      setTrialError(null);
      if (!access?.isSignedIn) {
        setLoginOpen(true);
        return;
      }
      setTrialBusy(true);
      try {
        const res = await claimServerTrial();
        if (!res.ok) {
          setTrialError(res.error || 'Unable to start free trial.');
        } else if (res.access) {
          setAccess(res.access);
        }
      } finally {
        setTrialBusy(false);
      }
    };

    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-slate-50 px-4 py-16">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-600">
            Market Intelligence - 007 Terminal Access
          </div>
          <h2 className="mt-2 text-2xl font-bold text-slate-900">
            {access?.isSignedIn ? 'Active Subscription Required' : 'Sign In to Access Terminal'}
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {access?.isSignedIn
              ? 'Start your 15-day free look-in trial or choose a plan to unlock live charts, SMC overlays, and MI-007 intelligence.'
              : 'Sign in or create an account to activate your 15-day free trial or manage your subscription.'}
          </p>

          {trialError && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {trialError}
            </div>
          )}

          <div className="mt-6 flex flex-col gap-3">
            {!access?.isSignedIn ? (
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Sign In / Create Account
              </button>
            ) : !access.hasClaimedTrial ? (
              <button
                type="button"
                disabled={trialBusy}
                onClick={handleTrial}
                className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {trialBusy ? 'Activating Trial...' : 'Start 15-Day Free Trial'}
              </button>
            ) : null}

            <Link
              href="/pricing"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              View Subscription Plans
            </Link>
          </div>
        </div>

        <LoginModal
          isOpen={loginOpen}
          onClose={() => setLoginOpen(false)}
          initialMode="signin"
          onLoginSuccess={() => {
            setLoginOpen(false);
            syncStatus();
          }}
        />
      </div>
    );
  }

  return (
    <>
      {renderTrialBanner()}
      {children}
      {checked && !access?.isSignedIn && (
        <GuestTrialPrompt isSignedIn={false} onAuthSuccess={syncStatus} />
      )}
    </>
  );
}
