'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/layout/Navbar';
import { LoginModal } from '@/components/auth/LoginModal';
import { useLanguage, type TranslationKey } from '@/lib/i18n/languageContext';
import {
  claimServerTrial,
  fetchServerSubscriptionStatus,
  SubscriptionAccessState,
  syncSubscriptionCacheFromServer,
} from '@/lib/auth/subscriptionAccess';
import type { ActiveSubscriptionRecord } from '@/lib/auth/subscriptionAccess';

type PaidPlanId = 'PULSE' | 'PRO' | 'MASTER_PRO';
type BillingCycle = 'MONTHLY' | 'ANNUAL';

interface PlanCardConfig {
  id: PaidPlanId;
  name: string;
  tierBadge: 'BRONZE' | 'SILVER' | 'GOLD';
  tierBadgeClass: string;
  buttonClass: string;
  taglineKey: TranslationKey;
  monthlyInr: number;
  popular?: boolean;
  accent: string;
  features: string[];
}

const PLAN_CARDS: PlanCardConfig[] = [
  {
    id: 'PULSE',
    name: 'Market Pulse',
    tierBadge: 'BRONZE',
    tierBadgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    buttonClass: 'bg-amber-800 text-white hover:bg-amber-900',
    taglineKey: 'pricing.pulseTagline',
    monthlyInr: 599,
    accent: 'border-amber-300',
    features: [
      'Real-time live market data feed',
      'Core SMC overlays (BOS, CHoCH, OB, FVG, Liquidity)',
      'MI-007 Strategy Engine (SMC + Vol Pro + Fibo)',
      'Up to 4 active portfolio trades',
      'Browser SMC lifecycle alerts',
    ],
  },
  {
    id: 'PRO',
    name: 'Market Pro',
    tierBadge: 'SILVER',
    tierBadgeClass: 'bg-slate-200 text-slate-800 border-slate-300',
    buttonClass: 'bg-slate-700 text-white hover:bg-slate-800',
    taglineKey: 'pricing.proTagline',
    monthlyInr: 999,
    popular: true,
    accent: 'border-slate-900 ring-1 ring-slate-900/15',
    features: [
      'Everything in Market Pulse',
      'Full Strategy Builder & custom screeners',
      'Up to 8 active portfolio trades',
      'WhatsApp & Gmail SMTP SMC alert delivery',
      'Multi-timeframe SMC & Volume Profile confluence',
    ],
  },
  {
    id: 'MASTER_PRO',
    name: 'Market Master Pro',
    tierBadge: 'GOLD',
    tierBadgeClass: 'bg-yellow-100 text-yellow-900 border-yellow-400',
    buttonClass: 'bg-amber-500 text-slate-950 hover:bg-amber-600',
    taglineKey: 'pricing.masterTagline',
    monthlyInr: 1299,
    accent: 'border-yellow-400',
    features: [
      'Everything in Market Pro',
      'Unlimited backtesting engine',
      'Options Algorithm & live/historical TOI analytics',
      'Unlimited portfolio trades',
      'Priority support & early institutional modules',
    ],
  },
];

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, handler: (resp: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckoutInstance;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src*="checkout.razorpay.com"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function computeDisplayPrice(monthlyInr: number, cycle: BillingCycle) {
  const months = cycle === 'ANNUAL' ? 12 : 1;
  const gross = monthlyInr * months;
  const discountedBase = Math.round(gross * 0.9); // Flat 10% off only (no stacking)
  const gst = Math.round(discountedBase * 0.18);
  const total = discountedBase + gst;
  const effectiveMonthly = Math.round(discountedBase / months);
  return { gross, discountedBase, gst, total, effectiveMonthly };
}

export default function PricingPage() {
  const { t } = useLanguage();
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('ANNUAL');
  const [access, setAccess] = useState<SubscriptionAccessState | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [busyPlan, setBusyPlan] = useState<PaidPlanId | 'TRIAL' | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);

  const refreshStatus = useCallback(async () => {
    setLoadingStatus(true);
    const serverState = await fetchServerSubscriptionStatus();
    setAccess(serverState);
    setLoadingStatus(false);
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const handleClaimTrial = async () => {
    setMessage(null);
    if (!access?.isSignedIn) {
      setLoginOpen(true);
      return;
    }
    setBusyPlan('TRIAL');
    try {
      const res = await claimServerTrial();
      if (!res.ok) {
        setMessage({ type: 'error', text: res.error || 'Unable to activate free trial.' });
      } else {
        if (res.access) setAccess(res.access);
        setMessage({
          type: 'success',
          text: '15-Day Free Look-In Trial activated! You now have full live access.',
        });
      }
    } finally {
      setBusyPlan(null);
    }
  };

const IS_BETA_BILLING_DISABLED = true;

  const handleSubscribe = async (plan: PlanCardConfig) => {
    if (IS_BETA_BILLING_DISABLED) return;
    setMessage(null);
    if (!access?.isSignedIn) {
      setLoginOpen(true);
      return;
    }

    setBusyPlan(plan.id);
    try {
      const orderRes = await fetch('/api/v1/razorpay/order', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: plan.id,
          billingCycle,
          applyLaunchOffer: true,
        }),
      });
      const orderData = (await orderRes.json()) as {
        ok?: boolean;
        error?: string;
        mode?: string;
        keyId?: string;
        orderId?: string;
        amountPaise?: number;
        currency?: string;
        planName?: string;
      };

      if (!orderRes.ok || !orderData?.ok || !orderData.orderId) {
        setMessage({
          type: 'error',
          text: orderData?.error || 'Could not initialize payment order.',
        });
        setBusyPlan(null);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setMessage({
          type: 'error',
          text: 'Failed to load Razorpay Checkout script. Please check your connection and try again.',
        });
        setBusyPlan(null);
        return;
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency || 'INR',
        name: 'Market Intelligence - 007',
        description: `${orderData.planName || plan.name} (${billingCycle === 'ANNUAL' ? 'Annual' : 'Monthly'})`,
        order_id: orderData.orderId,
        prefill: {
          name: access.user?.name || '',
          email: access.user?.email || '',
          contact: access.user?.phone || '',
        },
        theme: { color: '#059669' },
        modal: {
          ondismiss: () => setBusyPlan(null),
        },
        handler: async (resp: RazorpaySuccessResponse) => {
          try {
            const verifyRes = await fetch('/api/v1/razorpay/verify', {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature,
              }),
            });
            const verifyData = (await verifyRes.json()) as {
              ok?: boolean;
              error?: string;
              subscription?: ActiveSubscriptionRecord;
              access?: SubscriptionAccessState;
            };
            if (!verifyRes.ok || !verifyData?.ok) {
              setMessage({
                type: 'error',
                text: verifyData?.error || 'Payment verification failed. Contact support with your payment ID.',
              });
            } else {
              if (verifyData.access) {
                setAccess(verifyData.access);
                syncSubscriptionCacheFromServer(verifyData.access.subscription);
              } else {
                await refreshStatus();
              }
              setMessage({
                type: 'success',
                text: `${plan.name} is now active! Payment ID: ${resp.razorpay_payment_id}`,
              });
            }
          } catch {
            setMessage({
              type: 'error',
              text: 'Network error while verifying payment. If debited, your plan will activate automatically via webhook.',
            });
          } finally {
            setBusyPlan(null);
          }
        },
      });

      rzp.on('payment.failed', (failure) => {
        setMessage({
          type: 'error',
          text: failure?.error?.description || 'Payment failed or was cancelled.',
        });
        setBusyPlan(null);
      });

      rzp.open();
    } catch {
      setMessage({ type: 'error', text: 'Unexpected error starting checkout.' });
      setBusyPlan(null);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--color-bg-midnight)] text-[var(--theme-card-text)]">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 pb-20 pt-28 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-md bg-slate-100 dark:bg-slate-800/80 px-3 py-1 font-mono text-[11px] font-semibold tracking-wider text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
            {t('pricing.badge')}
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl leading-tight">
            {t('pricing.title')}
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-base text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
            {t('pricing.subtitle')}
          </p>

          {/* Billing Cycle Switch */}
          <div className="mt-8 inline-flex items-center rounded-lg bg-white dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setBillingCycle('MONTHLY')}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
                billingCycle === 'MONTHLY'
                  ? 'bg-slate-900 dark:bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t('pricing.monthly')}
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('ANNUAL')}
              className={`flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
                billingCycle === 'ANNUAL'
                  ? 'bg-slate-900 dark:bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t('pricing.annual')}
            </button>
          </div>
        </div>

        {/* Current Subscription Banner */}
        {!loadingStatus && access?.isSignedIn && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/90 px-5 py-4 shadow-sm">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t('pricing.signedInAs')} {access.user?.email}
              </div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                Current Status:{' '}
                <span className={access.isLockedOut ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                  {access.tierLabel}
                </span>
                {!access.isLockedOut && access.daysRemaining > 0 && (
                  <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
                    ({access.daysRemaining} days remaining)
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Link
                href="/account/billing"
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Billing &amp; Invoices
              </Link>
              <Link
                href="/terminal"
                className="rounded-lg bg-slate-900 dark:bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-emerald-500"
              >
                Open Terminal
              </Link>
            </div>
          </div>
        )}

        {/* Status Message */}
        {message && (
          <div
            className={`mt-6 rounded-xl border px-4 py-3 text-sm font-medium ${
              message.type === 'success'
                ? 'border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                : 'border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200'
            }`}
          >
            {message.text}
          </div>
        )}

        {/* Free Trial Strip */}
        {(!access || !access.hasClaimedTrial) && (
          <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/90 p-6 shadow-xs sm:flex-row sm:items-center">
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {t('pricing.trialTitle')}
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                No credit card required. Live market feed, SMC overlays, and up to 4 portfolio trades for 15 days.
              </p>
            </div>
            <button
              type="button"
              disabled={busyPlan !== null}
              onClick={handleClaimTrial}
              className="shrink-0 rounded-md bg-slate-900 dark:bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-emerald-500 disabled:opacity-50 cursor-pointer transition-colors"
            >
              {busyPlan === 'TRIAL' ? 'Activating...' : t('pricing.trialCta')}
            </button>
          </div>
        )}

        {/* Beta Version Notice Banner */}
        {IS_BETA_BILLING_DISABLED && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 px-5 py-3.5 text-amber-950 dark:text-amber-200 shadow-xs">
            <div className="flex items-center gap-2.5 text-sm font-medium">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/60 bg-amber-100 dark:bg-amber-500/20 px-2.5 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-widest text-amber-900 dark:text-amber-300 shrink-0">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Beta Version
              </span>
              <span>
                Paid plan purchases are disabled during Beta. Preview upcoming tiers below and use the terminal free during our Beta rollout.
              </span>
            </div>
            <Link
              href="/terminal"
              className="shrink-0 rounded-md bg-amber-900 dark:bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-amber-950 dark:hover:bg-amber-400 transition-colors"
            >
              Launch Terminal →
            </Link>
          </div>
        )}

        {/* Plan Grid */}
        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          {PLAN_CARDS.map((plan) => {
            const price = computeDisplayPrice(plan.monthlyInr, billingCycle);
            const isCurrent = access?.tier === plan.id && !access.isLockedOut;

            return (
              <div
                key={plan.id}
                className={`relative flex flex-col justify-between rounded-xl border bg-white dark:bg-slate-900/90 p-6 shadow-xs ${plan.accent}`}
              >
                {plan.popular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-md bg-slate-900 dark:bg-emerald-600 px-3 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-white">
                    {t('pricing.mostPopular')}
                  </span>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">{plan.name}</h2>
                      <span className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider ${plan.tierBadgeClass}`}>
                        {plan.tierBadge}
                      </span>
                    </div>
                    {isCurrent && (
                      <span className="rounded-md bg-slate-100 dark:bg-emerald-500/15 border border-slate-200 dark:border-emerald-500/40 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-800 dark:text-emerald-300">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t(plan.taglineKey)}</p>

                  <div className="mt-5">
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums">
                        ₹{price.effectiveMonthly.toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">/ month + GST</span>
                      <span className="text-xs text-slate-400 dark:text-slate-500 line-through font-mono">
                        ₹{plan.monthlyInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      Billed{' '}
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        ₹{price.total.toLocaleString('en-IN')}
                      </span>{' '}
                      {billingCycle === 'ANNUAL' ? 'per year' : 'per month'} (₹
                      {price.discountedBase.toLocaleString('en-IN')} + ₹
                      {price.gst.toLocaleString('en-IN')} 18% GST)
                    </div>
                  </div>

                  <ul className="mt-6 space-y-2.5 text-sm text-slate-700 dark:text-slate-200">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <span className="mt-0.5 text-slate-900 dark:text-emerald-400 font-bold">✓</span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={IS_BETA_BILLING_DISABLED || busyPlan !== null}
                  onClick={() => handleSubscribe(plan)}
                  className={`mt-8 w-full rounded-md px-4 py-2.5 text-sm font-semibold transition-colors ${
                    IS_BETA_BILLING_DISABLED
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-700 cursor-not-allowed'
                      : `disabled:opacity-50 cursor-pointer ${plan.buttonClass}`
                  }`}
                >
                  {IS_BETA_BILLING_DISABLED
                    ? 'Disabled During Beta'
                    : busyPlan === plan.id
                      ? 'Opening Razorpay...'
                      : isCurrent
                        ? `Extend ${plan.name}`
                        : `Choose ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Footer Note */}
        <p className="mt-10 text-center text-xs text-slate-500 dark:text-slate-400">
          Payments are securely processed by Razorpay (UPI, Cards, NetBanking) with server-verified signatures and automatic webhook reconciliation. All listed prices are exclusive of 18% GST (18% GST is added at checkout and shown on invoices).
        </p>
      </main>

      <LoginModal
        isOpen={loginOpen}
        onClose={() => setLoginOpen(false)}
        initialMode="signup"
        onLoginSuccess={() => {
          setLoginOpen(false);
          refreshStatus();
        }}
      />
    </div>
  );
}
