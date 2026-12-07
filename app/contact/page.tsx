'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { useMarket } from '@/lib/marketContext';
import { Icon3D } from '@/components/ui/Icon3D';
import { useLanguage } from '@/lib/i18n/languageContext';

export default function ContactPage() {
  const { market, setMarket } = useMarket();
  const { t } = useLanguage();

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    org: '',
    marketFocus: 'INDIA',
    message: '',
  });
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setSubmitError(data.error || 'Failed to submit inquiry. Please try again.');
        return;
      }
      setSubmitted(true);
    } catch {
      setSubmitError('Network error while submitting inquiry. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Navbar market={market} onMarketChange={setMarket} />

      <main className="min-h-screen pt-[88px] relative z-10 bg-transparent pb-16">
        {/* ── Hero ── */}
        <section className="pt-10 pb-6 sm:pt-14 sm:pb-8">
          <div className="mx-auto max-w-4xl px-6 text-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border page-section-pill mb-3 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="mono text-[13px] tracking-[0.25em] uppercase font-black page-section-pill-text">
                {t('contact.pill')}
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-black tracking-tight mb-4 page-heading">
              {t('contact.headingPrefix')} <span className="font-extrabold text-[var(--theme-card-text)]">Synthetix Analytics</span>
            </h1>
            <p className="text-[17px] sm:text-[19px] max-w-2xl mx-auto leading-relaxed font-medium page-subtitle">
              {t('contact.subtitle')}
            </p>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-6 py-4 grid grid-cols-1 lg:grid-cols-5 gap-6 lg:gap-8 items-stretch">
          {/* ── Left Column: Form + Enterprise SLA ── */}
          <div className="lg:col-span-3 flex flex-col gap-6">
            <div className="relative rounded-2xl border-2 inst-card shadow-xl p-6 sm:p-8 flex-1 flex flex-col justify-between">
              <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-emerald-500/40 to-transparent pointer-events-none" />

              <h2 className="text-xl sm:text-2xl font-black inst-card-text mb-6">{t('contact.formTitle')}</h2>

              {submitted ? (
                <div className="rounded-xl border border-emerald-500/40 inst-subcard p-8 text-center flex flex-col items-center">
                  <div className="mb-4">
                    <Icon3D name="shield" size="lg" glowColor="rgba(16, 185, 129, 0.45)" />
                  </div>
                  <h3 className="font-bold text-[var(--theme-card-text)] text-lg mb-2">{t('contact.receivedTitle')}</h3>
                  <p className="inst-card-text-muted text-sm font-medium">
                    {t('contact.receivedDesc')}
                  </p>
                  <button
                    onClick={() => {
                      setSubmitted(false);
                      setForm({ name: '', email: '', phone: '', org: '', marketFocus: 'INDIA', message: '' });
                    }}
                    className="mt-6 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-2 text-[12px] font-bold inst-card-text hover:border-current/45 transition-all shadow-xs cursor-pointer"
                  >
                    {t('contact.sendAnother')}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] font-black inst-card-text mono tracking-wide uppercase">
                        {t('contact.fullName')}
                      </label>
                      <input
                        required
                        type="text"
                        value={form.name}
                        onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                        placeholder={t('contact.fullNamePh')}
                        className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-2.5 text-[13px] inst-card-text font-semibold placeholder:text-slate-500 outline-none focus:border-current/60 focus:ring-1 focus:ring-current/25 transition-all shadow-xs"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] font-black inst-card-text mono tracking-wide uppercase">
                        {t('contact.email')}
                      </label>
                      <input
                        required
                        type="email"
                        value={form.email}
                        onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                        placeholder={t('contact.emailPh')}
                        className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-2.5 text-[13px] inst-card-text font-semibold placeholder:text-slate-500 outline-none focus:border-current/60 focus:ring-1 focus:ring-current/25 transition-all shadow-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] font-black inst-card-text mono tracking-wide uppercase">
                        Contact Number
                      </label>
                      <input
                        type="tel"
                        value={form.phone}
                        onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                        placeholder="+91 98765 43210"
                        className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-2.5 text-[13px] inst-card-text font-semibold placeholder:text-slate-500 outline-none focus:border-current/60 focus:ring-1 focus:ring-current/25 transition-all shadow-xs"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] font-black inst-card-text mono tracking-wide uppercase">
                        {t('contact.marketFocus')}
                      </label>
                      <select
                        value={form.marketFocus}
                        onChange={(e) => setForm((f) => ({ ...f, marketFocus: e.target.value }))}
                        className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-2.5 text-[13px] inst-card-text font-semibold outline-none focus:border-current/60 transition-all shadow-xs"
                      >
                        <option value="INDIA">🇮🇳 India — NSE / BSE (HQ)</option>
                        <option value="USA">🇺🇸 USA — NYSE / NASDAQ</option>
                        <option value="UAE">🇦🇪 UAE — DFM / ADX</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-black inst-card-text mono tracking-wide uppercase">
                      {t('contact.org')}
                    </label>
                    <input
                      type="text"
                      value={form.org}
                      onChange={(e) => setForm((f) => ({ ...f, org: e.target.value }))}
                      placeholder={t('contact.orgPh')}
                      className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-2.5 text-[13px] inst-card-text font-semibold placeholder:text-slate-500 outline-none focus:border-current/60 focus:ring-1 focus:ring-current/25 transition-all shadow-xs"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-black inst-card-text mono tracking-wide uppercase">
                      {t('contact.message')}
                    </label>
                    <textarea
                      required
                      rows={5}
                      value={form.message}
                      onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                      placeholder={t('contact.messagePh')}
                      className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-3 text-[13px] inst-card-text font-medium placeholder:text-slate-500 outline-none focus:border-current/60 focus:ring-1 focus:ring-current/25 transition-all resize-none shadow-xs"
                    />
                  </div>

                  {submitError && (
                    <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-[12px] font-semibold text-rose-400">
                      {submitError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex items-center justify-center gap-2 rounded-lg border border-[var(--theme-card-border)] bg-emerald-600 px-6 py-3 text-[13px] font-bold text-white hover:shadow-md transition-all mono tracking-wide cursor-pointer disabled:opacity-60"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                    </svg>
                    <span>{submitting ? t('contact.submitting') : t('contact.submit')}</span>
                  </button>

                  <p className="text-[11px] inst-card-text-muted text-center mt-1">
                    {t('contact.responseNote')}
                  </p>
                </form>
              )}
            </div>

            {/* Support SLA */}
            <div className="rounded-xl border border-amber-500/40 inst-subcard p-5 sm:p-6 shadow-xs">
              <h3 className="mono text-[12px] font-bold text-amber-500 mb-3 tracking-widest uppercase flex items-center gap-1.5">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
                <span>{t('contact.slaTitle')}</span>
              </h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] inst-card-text-muted">
                <li>{t('contact.sla1')}</li>
                <li>{t('contact.sla2')}</li>
                <li>{t('contact.sla3')}</li>
                <li>{t('contact.sla4')}</li>
              </ul>
            </div>
          </div>

          {/* ── Regional Desks & Direct Contact ── */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            {/* ── HQ & Direct Contact Card ── */}
            <div className="rounded-2xl border-2 inst-card p-6 sm:p-7 flex flex-col gap-6 shadow-xl relative overflow-hidden">
              <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-emerald-500/40 to-transparent pointer-events-none" />

              {/* DIRECT CONTACT (above HQ / Company info) */}
              <div>
                <div className="mono text-[11px] font-bold inst-card-text-muted uppercase tracking-widest mb-1.5">
                  {t('contact.directContact')}
                </div>
                <div className="flex flex-col gap-1">
                  <a
                    href="mailto:care@synthetixanalytics.com"
                    className="text-[15px] sm:text-[17px] font-bold inst-card-text hover:underline transition-colors break-all"
                  >
                    care@synthetixanalytics.com
                  </a>
                  <a
                    href="tel:+918838202279"
                    className="text-[15px] sm:text-[17px] font-bold inst-card-text hover:underline transition-colors"
                  >
                    +91 8838202279
                  </a>
                </div>
              </div>

              {/* CHENNAI — HQ */}
              <div>
                <div className="mono text-[11px] font-bold inst-card-text-muted uppercase tracking-widest mb-1.5">
                  {t('contact.hqLabel')}
                </div>
                <div className="text-[17px] font-bold inst-card-text leading-tight">
                  Chennai, Tamil Nadu
                </div>
                <div className="text-[17px] font-bold inst-card-text">
                  India
                </div>
              </div>

              {/* SECURITY NOTICE BOX */}
              <div className="rounded-xl border border-[var(--theme-card-border)] inst-subcard p-4">
                <div className="mono text-[11px] font-black tracking-widest text-amber-500 uppercase mb-2">
                  {t('contact.securityNotice')}
                </div>
                <p className="text-[13px] inst-card-text-muted leading-relaxed font-normal">
                  {t('contact.securityText')}
                </p>
              </div>
            </div>

            {/* UAE Desk */}
            <div className="rounded-xl border-2 inst-card p-5 sm:p-6 flex flex-col gap-3 shadow-lg flex-1 justify-between">
              <div className="flex items-center gap-3">
                <span className="text-2xl">🇦🇪</span>
                <div>
                  <div className="font-bold inst-card-text text-[14px]">{t('contact.dubaiDesk')}</div>
                  <div className="text-[10px] inst-card-text-muted mono">GST (UTC+4)</div>
                </div>
                <div className="ml-auto h-2 w-2 rounded-full bg-emerald-500" />
              </div>
              <div className="flex items-center gap-1.5 text-[11px] inst-card-text-muted mono leading-relaxed">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[var(--theme-card-text)] shrink-0">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <span>Dubai International Financial Centre (DIFC), Dubai, UAE</span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] inst-card-text-muted">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-400 shrink-0">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <span>Mon–Fri: 10:00–14:00 GST</span>
              </div>
              <div className="rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-3 py-2 text-[11px] inst-card-text mono font-medium">
                DFM · ADX · MENA Equities · Gulf Markets
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
