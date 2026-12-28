import React from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/layout/Navbar';

export const metadata = {
  title: 'Privacy Policy | Market Intelligence - 007',
  description: 'Privacy policy, data handling, and alert consent terms for Market Intelligence - 007.',
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 pb-20 pt-28 sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Privacy Policy</h1>
        <p className="mt-2 text-xs text-slate-500">Last updated: December 28, 2026</p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-base font-bold text-slate-900">1. Information We Collect</h2>
            <p className="mt-1">
              When you register or subscribe to Market Intelligence - 007, we collect your name, email address, phone number (if you enable WhatsApp OTP or alerts), and billing/order identifiers issued by Razorpay. If you interact with AARKA AI Customer Support while signed in, we store your support chat conversations, PII-redacted support memory preferences/daily summaries, and support tickets so we can provide contextual assistance and resolve escalations. We do not store raw credit/debit card numbers or UPI PINs on our servers.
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
            <h2 className="text-base font-bold text-slate-900">4. Data Retention &amp; Account Deletion</h2>
            <p className="mt-1">
              You may permanently delete your account at any time from Account Settings (or request deletion/data export via our{' '}
              <Link href="/contact" className="font-semibold text-emerald-600 underline">
                Contact page
              </Link>
              ).
            </p>
            <div className="mt-3 space-y-2">
              <p className="font-semibold text-slate-900">Deleted immediately upon account deletion:</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Your user profile, credentials, active sessions, cloud workspace, alert preferences, and alert dispatch logs.</li>
                <li>
                  All <strong>support chats / conversations</strong>, <strong>support memory</strong> (profile preferences, long-term facts, and daily activity logs), <strong>support tickets</strong>, ticket messages, and pending human-approval escalations (removed from both our database and active session caches).
                </li>
              </ul>
            </div>
            <div className="mt-3 space-y-2">
              <p className="font-semibold text-slate-900">Retained after account deletion (strictly limited):</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>
                  <strong>Statutory billing &amp; tax records:</strong> Razorpay order and payment transaction records are retained as required to comply with applicable Indian tax, GST invoicing, and accounting obligations.
                </li>
                <li>
                  <strong>Security audit logs:</strong> Minimal event timestamps (e.g., account deletion confirmation) are retained for security, fraud prevention, and regulatory compliance.
                </li>
                <li>
                  <strong>Anti-abuse trial fingerprints:</strong> One-way cryptographic (SHA-256) hashes of normalized email, verified phone, or OAuth identifiers — containing no plaintext personal information — are retained solely to enforce the one-per-person 15-day free trial limit.
                </li>
              </ul>
            </div>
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
