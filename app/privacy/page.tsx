import React from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/layout/Navbar';

export const metadata = {
  title: 'Privacy Policy | MI-007 Market Intelligence',
  description: 'Privacy policy, data handling, and alert consent terms for MI-007 Market Intelligence.',
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 pb-20 pt-28 sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Privacy Policy</h1>
        <p className="mt-2 text-xs text-slate-500">Last updated: December 1, 2026</p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-base font-bold text-slate-900">1. Information We Collect</h2>
            <p className="mt-1">
              When you register or subscribe to MI-007 Market Intelligence, we collect your name, email address, phone number (if you enable WhatsApp OTP or alerts), and billing/order identifiers issued by Razorpay. We do not store raw credit/debit card numbers or UPI PINs on our servers.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">2. Alert &amp; Messaging Consent</h2>
            <p className="mt-1">
              Browser notifications, WhatsApp messages, and Gmail SMTP alerts are strictly opt-in. By enabling an alert channel in the terminal, you consent to receive automated technical alert notifications for your selected instruments. You may disable or revoke any alert channel at any time from the Alerts tab.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">3. Sessions, Cookies &amp; Storage</h2>
            <p className="mt-1">
              We use signed HttpOnly session cookies to authenticate API requests and protect subscription entitlements, and browser local storage for chart layout preferences and non-sensitive UI state.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">4. Data Retention &amp; Deletion</h2>
            <p className="mt-1">
              Account and billing records are retained as needed to provide the service and comply with applicable tax/GST invoicing obligations. You may request account deletion or data export by contacting our support desk via the{' '}
              <Link href="/contact" className="font-semibold text-emerald-600 underline">
                Contact page
              </Link>
              .
            </p>
          </section>
        </div>

        <div className="mt-10 border-t border-slate-200 pt-6 text-xs text-slate-500 flex items-center gap-4">
          <Link href="/terms" className="font-semibold text-slate-700 hover:underline">
            Terms of Service &amp; Risk Disclaimer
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
