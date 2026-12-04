'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/layout/Navbar';
import { LoginModal } from '@/components/auth/LoginModal';
import { onAuthChange } from '@/lib/auth/userAccount';
import type { SubscriptionAccessState } from '@/lib/auth/subscriptionAccess';

interface OrderHistoryItem {
  orderId: string;
  planId: 'PULSE' | 'PRO' | 'MASTER_PRO';
  billingCycle: 'MONTHLY' | 'ANNUAL';
  amountPaise: number;
  currency: 'INR';
  status: 'CREATED' | 'PAID' | 'FAILED' | 'REFUNDED';
  paymentId?: string;
  createdAt: string;
  paidAt?: string;
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function AccountBillingPage() {
  const [access, setAccess] = useState<SubscriptionAccessState | null>(null);
  const [orders, setOrders] = useState<OrderHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loginOpen, setLoginOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<OrderHistoryItem | null>(null);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/subscription/status', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          access?: SubscriptionAccessState;
          orders?: OrderHistoryItem[];
        };
        if (data?.ok) {
          setAccess(data.access || null);
          setOrders(Array.isArray(data.orders) ? data.orders : []);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBilling();
    const unsub = onAuthChange(() => {
      loadBilling();
    });
    return unsub;
  }, [loadBilling]);

  return (
    <div className="min-h-screen bg-[var(--theme-page-bg)] text-[var(--theme-page-text)] transition-colors duration-200">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 pb-20 pt-28 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">Billing &amp; Subscription</h1>
            <p className="mt-1 text-sm opacity-70">
              Manage your Market Intelligence - 007 plan, view entitlements, and download GST tax receipts.
            </p>
          </div>
          <Link
            href="/pricing"
            className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-500 transition-colors"
          >
            View Plans / Upgrade
          </Link>
        </div>

        {loading ? (
          <div className="mt-8 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-8 text-center text-sm opacity-70">
            Loading subscription details...
          </div>
        ) : !access?.isSignedIn ? (
          <div className="mt-8 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-8 text-center shadow-sm">
            <h2 className="text-lg font-semibold">Sign in to view your billing</h2>
            <p className="mt-1 text-sm opacity-70">
              Your subscription and invoices are tied securely to your Market Intelligence - 007 account.
            </p>
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="mt-5 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              Sign In
            </button>
          </div>
        ) : (
          <>
            {/* Active Plan Summary */}
            <section className="mt-8 grid gap-6 md:grid-cols-3">
              <div className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-6 shadow-sm md:col-span-2">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider opacity-60">
                      Current Plan
                    </div>
                    <div className="mt-1 text-xl font-bold">{access.tierLabel}</div>
                    <div className="mt-1 text-xs opacity-70">
                      Account: {access.user?.name} ({access.user?.email})
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      access.isLockedOut
                        ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                        : 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                    }`}
                  >
                    {access.isLockedOut ? 'INACTIVE' : 'ACTIVE'}
                  </span>
                </div>

                <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[var(--theme-card-border)] pt-4 text-sm sm:grid-cols-3">
                  <div>
                    <div className="text-xs opacity-60">Billing Cycle</div>
                    <div className="mt-0.5 font-semibold">
                      {access.subscription?.billingCycle || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs opacity-60">Valid Until</div>
                    <div className="mt-0.5 font-semibold">
                      {formatDate(access.subscription?.validUntil)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs opacity-60">Days Remaining</div>
                    <div className="mt-0.5 font-semibold">
                      {access.daysRemaining > 0 ? `${access.daysRemaining} days` : '0 days'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Active Limits */}
              <div className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-6 shadow-sm">
                <div className="text-xs font-semibold uppercase tracking-wider opacity-60">
                  Plan Entitlements
                </div>
                <ul className="mt-3 space-y-2 text-xs">
                  <li className="flex justify-between">
                    <span>Data Feed</span>
                    <span className="font-semibold">
                      {access.limits.feedMode === 'LIVE' ? 'Live' : 'Delayed (15m)'}
                    </span>
                  </li>
                  <li className="flex justify-between">
                    <span>Portfolio Trades</span>
                    <span className="font-semibold">
                      {access.limits.maxPortfolioTrades >= 999
                        ? 'Unlimited'
                        : access.limits.maxPortfolioTrades > 0
                        ? `Limited (${access.limits.maxPortfolioTrades})`
                        : 'Locked'}
                    </span>
                  </li>
                  <li className="flex justify-between">
                    <span>Strategy Builder</span>
                    <span className="font-semibold">
                      {access.limits.allowFullStrategyBuilder ? 'Included' : 'Locked'}
                    </span>
                  </li>
                  <li className="flex justify-between">
                    <span>Backtesting</span>
                    <span className="font-semibold">
                      {access.limits.allowUnlimitedBacktest ? 'Unlimited' : 'Limited'}
                    </span>
                  </li>
                  <li className="flex justify-between">
                    <span>Options Algorithm</span>
                    <span className="font-semibold">
                      {access.limits.allowOptionsAlgorithm ? 'Included' : 'Locked'}
                    </span>
                  </li>
                </ul>
              </div>
            </section>

            {/* Payment & Order History */}
            <section className="mt-8 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-6 shadow-sm">
              <h2 className="text-base font-bold">Payment &amp; Order History</h2>
              {orders.length === 0 ? (
                <p className="mt-3 text-sm opacity-70">
                  No paid orders yet. Visit the{' '}
                  <Link href="/pricing" className="font-semibold text-emerald-500 underline">
                    Pricing page
                  </Link>{' '}
                  to subscribe.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--theme-card-border)] opacity-60">
                        <th className="pb-2.5 pr-4 font-semibold">Date</th>
                        <th className="pb-2.5 pr-4 font-semibold">Plan</th>
                        <th className="pb-2.5 pr-4 font-semibold">Cycle</th>
                        <th className="pb-2.5 pr-4 font-semibold">Amount</th>
                        <th className="pb-2.5 pr-4 font-semibold">Status</th>
                        <th className="pb-2.5 font-semibold text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--theme-card-border)]/50">
                      {orders.map((order) => (
                        <tr key={order.orderId}>
                          <td className="py-3 pr-4">{formatDate(order.paidAt || order.createdAt)}</td>
                          <td className="py-3 pr-4 font-semibold">{order.planId}</td>
                          <td className="py-3 pr-4">{order.billingCycle}</td>
                          <td className="py-3 pr-4 font-semibold">{formatInr(order.amountPaise)}</td>
                          <td className="py-3 pr-4">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                order.status === 'PAID'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : order.status === 'REFUNDED'
                                    ? 'bg-slate-200 text-slate-700'
                                    : order.status === 'FAILED'
                                      ? 'bg-rose-100 text-rose-700'
                                      : 'bg-amber-100 text-amber-700'
                              }`}
                            >
                              {order.status}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            {order.status === 'PAID' ? (
                              <button
                                type="button"
                                onClick={() => setSelectedInvoice(order)}
                                className="font-semibold text-emerald-600 hover:underline"
                              >
                                View GST Receipt
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Printable GST Receipt Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="text-sm font-bold text-slate-900">Market Intelligence - 007 Tax Invoice / Receipt</div>
                <div className="text-[11px] text-slate-500">SAC 998314 · SaaS Analytics Subscription</div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
              >
                Close
              </button>
            </div>

            {(() => {
              const totalInr = selectedInvoice.amountPaise / 100;
              const baseInr = Math.round((totalInr / 1.18) * 100) / 100;
              const gstInr = Math.round((totalInr - baseInr) * 100) / 100;
              return (
                <dl className="mt-4 space-y-2 text-xs text-slate-700">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Order ID</dt>
                    <dd className="font-mono font-semibold">{selectedInvoice.orderId}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Payment ID</dt>
                    <dd className="font-mono font-semibold">{selectedInvoice.paymentId || '—'}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Billed To</dt>
                    <dd className="font-semibold">{access?.user?.email}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Plan</dt>
                    <dd className="font-semibold">
                      {selectedInvoice.planId} ({selectedInvoice.billingCycle})
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 pt-2">
                    <dt className="text-slate-500">Taxable Value</dt>
                    <dd>₹{baseInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">GST (18%)</dt>
                    <dd>₹{gstInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</dd>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                    <dt>Total Paid</dt>
                    <dd>{formatInr(selectedInvoice.amountPaise)}</dd>
                  </div>
                </dl>
              );
            })()}

            <div className="mt-6 flex justify-end gap-2">
              <a
                href={`/api/v1/billing/invoice?orderId=${encodeURIComponent(selectedInvoice.orderId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Full GST Invoice ↗
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}

      <LoginModal
        isOpen={loginOpen}
        onClose={() => setLoginOpen(false)}
        initialMode="signin"
        onLoginSuccess={() => {
          setLoginOpen(false);
          loadBilling();
        }}
      />
    </div>
  );
}
