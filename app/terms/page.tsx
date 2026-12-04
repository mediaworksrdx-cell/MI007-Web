import React from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/layout/Navbar';

export const metadata = {
  title: 'Terms of Service & Risk Disclaimer | Market Intelligence - 007',
  description: 'Terms of service, SEBI non-advisory disclosure, and derivatives risk disclaimer for Market Intelligence - 007.',
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 pb-20 pt-28 sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          Terms of Service &amp; Risk Disclaimer
        </h1>
        <p className="mt-2 text-xs text-slate-500">Last updated: December 1, 2026</p>

        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
          <strong>SEBI &amp; Derivatives Risk Disclosure:</strong> Market Intelligence - 007 is an educational and quantitative charting software platform. We are <strong>not</strong> a SEBI-registered Investment Adviser (IA) or Research Analyst (RA). Nothing displayed on this platform — including SMC overlays, MI-007 setups, F&amp;O analytics, option chains, Strategy Builder outputs, Probability of Profit (POP), Monte Carlo simulations, or Dealer Exposure estimates — constitutes investment advice, a buy/sell recommendation, or a solicitation to trade. Futures &amp; Options trading carries substantial risk of capital loss; per SEBI studies, the majority of individual F&amp;O traders incur net losses. Consult a SEBI-registered advisor before making financial decisions.
        </div>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-base font-bold text-slate-900">1. Modelled &amp; Theoretical Data</h2>
            <p className="mt-1">
              Where exchange-verified option chain depth or futures quotes are unavailable, the F&amp;O workspace displays theoretical values computed using Generalized Black-Scholes-Merton (BSM), continuous cost-of-carry models, and parametric profiles clearly labelled as <strong>Modelled</strong> or <strong>Illustrative</strong>. Do not rely on modelled figures for live order execution.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">2. Subscriptions, Trials &amp; Billing</h2>
            <p className="mt-1">
              Eligible new accounts receive one 15-day free look-in trial. Paid plans (Market Pulse, Market Pro, Market Master Pro) are billed in INR via Razorpay with 18% GST shown on receipts. Subscriptions are non-transferable and governed by the active plan tier limits shown on{' '}
              <Link href="/pricing" className="font-semibold text-emerald-600 underline">
                /pricing
              </Link>
              .
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">3. Limitation of Liability</h2>
            <p className="mt-1">
              All analytics, market feeds, and software tools are provided &ldquo;as is&rdquo; without warranty of accuracy, completeness, or uninterrupted availability. You assume sole responsibility for all trading and investment decisions.
            </p>
          </section>
        </div>

        <div className="mt-10 border-t border-slate-200 pt-6 text-xs text-slate-500 flex items-center gap-4">
          <Link href="/privacy" className="font-semibold text-slate-700 hover:underline">
            Privacy Policy
          </Link>
          <Link href="/pricing" className="font-semibold text-slate-700 hover:underline">
            Pricing
          </Link>
          <Link href="/terminal" className="font-semibold text-slate-700 hover:underline">
            Terminal
          </Link>
        </div>
      </main>
    </div>
  );
}
