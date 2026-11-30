'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/layout/Navbar';
import { LoginModal } from '@/components/auth/LoginModal';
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
  tagline: string;
  monthlyInr: number;
  popular?: boolean;
  accent: string;
  features: string[];
}

const PLAN_CARDS: PlanCardConfig[] = [
  {
    id: 'PULSE',
    name: 'Market Pulse',
    tagline: 'Essential live charts & SMC structure for active traders',
    monthlyInr: 599,
    accent: 'border-slate-200',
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
    tagline: 'Full strategy builder & multi-channel alerts for serious traders',
    monthlyInr: 999,
    popular: true,
    accent: 'border-emerald-500 ring-2 ring-emerald-500/20',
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
    tagline: 'Institutional desk suite with unlimited backtesting & options algo',
    monthlyInr: 1299,
    accent: 'border-indigo-400',
    features: [
      'Everything in Market Pro',
      'Unlimited backtesting engine',
      'Options Algorithm & live/historical TOI analytics',
      'Unlimited portfolio trades (999)',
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
  const afterAnnual = cycle === 'ANNUAL' ? Math.round(gross * 0.9) : gross;
  const discountedBase = Math.round(afterAnnual * 0.85); // 15% launch offer
  const gst = Math.round(discountedBase * 0.18);
  const total = discountedBase + gst;
  const effectiveMonthly = Math.round(discountedBase / months);
  return { gross, discountedBase, gst, total, effectiveMonthly };
}

export default function PricingPage() {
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

  const handleSubscribe = async (plan: PlanCardConfig) => {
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
        name: 'MI-007 Market Intelligence',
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
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 pb-20 pt-28 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3.5 py-1 text-xs font-semibold tracking-wide text-emerald-700 ring-1 ring-emerald-200">
            LAUNCH OFFER · 15% OFF ALL PLANS + 10% EXTRA ON ANNUAL
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Institutional Market Intelligence Plans
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-base text-slate-600">
            Zero-repaint SMC structure, MI-007 confluence engine, Volume Profile, F&amp;O analytics, and real-time multi-channel alerts.
          </p>

          {/* Billing Cycle Switch */}
          <div className="mt-8 inline-flex items-center rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
            <button
              type="button"
              onClick={() => setBillingCycle('MONTHLY')}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                billingCycle === 'MONTHLY'
                  ? 'bg-slate-900 text-white shadow'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('ANNUAL')}
              className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                billingCycle === 'ANNUAL'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Annual
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  billingCycle === 'ANNUAL' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                SAVE 10%
              </span>
            </button>
          </div>
        </div>

        {/* Current Subscription Banner */}
        {!loadingStatus && access?.isSignedIn && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Signed in as {access.user?.email}
              </div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900">
                Current Status:{' '}
                <span className={access.isLockedOut ? 'text-amber-600' : 'text-emerald-600'}>
                  {access.tierLabel}
                </span>
                {!access.isLockedOut && access.daysRemaining > 0 && (
                  <span className="ml-2 text-xs font-normal text-slate-500">
                    ({access.daysRemaining} days remaining)
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Link
                href="/account/billing"
                className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Billing &amp; Invoices
              </Link>
              <Link
                href="/terminal"
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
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
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {message.text}
          </div>
        )}

        {/* Free Trial Strip */}
        {(!access || !access.hasClaimedTrial) && (
          <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-teal-50 p-6 shadow-sm sm:flex-row sm:items-center">
            <div>
              <div className="text-sm font-bold text-emerald-800">
                Start with a 15-Day Free Look-In Trial
              </div>
              <p className="mt-1 text-xs text-slate-600">
                No credit card required. Live market feed, SMC overlays, and up to 4 portfolio trades for 15 days.
              </p>
            </div>
            <button
              type="button"
              disabled={busyPlan !== null}
              onClick={handleClaimTrial}
              className="shrink-0 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {busyPlan === 'TRIAL' ? 'Activating...' : 'Activate 15-Day Free Trial'}
            </button>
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
                className={`relative flex flex-col justify-between rounded-2xl border bg-white p-6 shadow-sm ${plan.accent}`}
              >
                {plan.popular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-emerald-600 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white shadow">
                    Most Popular
                  </span>
                )}

                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-900">{plan.name}</h2>
                    {isCurrent && (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{plan.tagline}</p>

                  <div className="mt-5">
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-extrabold text-slate-900">
                        ₹{price.effectiveMonthly.toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs font-medium text-slate-500">/ month</span>
                      <span className="text-xs text-slate-400 line-through">
                        ₹{plan.monthlyInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs text-slate-500">
                      Billed{' '}
                      <span className="font-semibold text-slate-800">
                        ₹{price.total.toLocaleString('en-IN')}
                      </span>{' '}
                      {billingCycle === 'ANNUAL' ? 'per year' : 'per month'} (₹
                      {price.discountedBase.toLocaleString('en-IN')} + ₹
                      {price.gst.toLocaleString('en-IN')} 18% GST)
                    </div>
                  </div>

                  <ul className="mt-6 space-y-2.5 text-sm text-slate-700">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <span className="mt-0.5 text-emerald-600">✓</span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={busyPlan !== null}
                  onClick={() => handleSubscribe(plan)}
                  className={`mt-8 w-full rounded-xl px-4 py-3 text-sm font-semibold transition disabled:opacity-50 ${
                    plan.popular
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  {busyPlan === plan.id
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
        <p className="mt-10 text-center text-xs text-slate-500">
          Payments are securely processed by Razorpay (UPI, Cards, NetBanking) with server-verified signatures and automatic webhook reconciliation. All prices include 18% GST breakdown on invoices.
        </p>
      </main>

      <LoginModal
        isOpen={loginOpen}
        onClose={() => setLoginOpen(false)}
        initialMode="signin"
        onLoginSuccess={() => {
          setLoginOpen(false);
          refreshStatus();
        }}
      />
    </div>
  );
}
