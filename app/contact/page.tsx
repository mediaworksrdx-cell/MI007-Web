'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { useMarket } from '@/lib/marketContext';

const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export default function ContactPage() {
  const { market, setMarket } = useMarket();

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    org: '',
    marketFocus: 'INDIA',
    message: '',
  });
  const [captchaCode, setCaptchaCode] = useState('');
  const [captchaInput, setCaptchaInput] = useState('');
  const [captchaError, setCaptchaError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const generateCaptcha = useCallback(() => {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CAPTCHA_CHARS[Math.floor(Math.random() * CAPTCHA_CHARS.length)];
    }
    setCaptchaCode(code);
    setCaptchaInput('');
    setCaptchaError('');

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle noise lines
    for (let i = 0; i < 5; i++) {
      ctx.strokeStyle = `rgba(15, 23, 42, ${0.12 + Math.random() * 0.14})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.random() * canvas.width, Math.random() * canvas.height);
      ctx.lineTo(Math.random() * canvas.width, Math.random() * canvas.height);
      ctx.stroke();
    }

    ctx.font = 'bold 20px monospace';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < code.length; i++) {
      ctx.save();
      const x = 16 + i * 21;
      const y = 23 + (Math.random() * 6 - 3);
      const angle = (Math.random() - 0.5) * 0.35;
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = '#0F172A';
      ctx.fillText(code[i], 0, 0);
      ctx.restore();
    }
  }, []);

  useEffect(() => {
    generateCaptcha();
  }, [generateCaptcha]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (captchaInput.trim().toUpperCase() !== captchaCode) {
      setCaptchaError('Verification code does not match. Please try again.');
      generateCaptcha();
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setCaptchaError('');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setSubmitError(data.error || 'Failed to submit inquiry. Please try again.');
        generateCaptcha();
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

      <main className="min-h-screen pt-[88px] relative z-10 bg-transparent flex flex-col">
        {/* ── Hero Section (Synthetix Editorial Style) ── */}
        <section className="pt-14 pb-10 sm:pt-20 sm:pb-12">
          <div className="mx-auto max-w-6xl px-6">
            <p className="mono text-[11px] font-bold uppercase tracking-[0.25em] text-emerald-600 dark:text-emerald-400 mb-3">
              GET IN TOUCH
            </p>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight page-heading leading-[1.08]">
              Initiate the Dialogue.
            </h1>
            <p className="mt-4 max-w-2xl text-base sm:text-lg leading-relaxed font-medium page-subtitle">
              Our team of specialized engineers and strategists is ready to discuss your next technical challenge.
            </p>
          </div>
        </section>

        {/* ── Contact Grid (Clean 2-Column Layout matching Synthetix Analytics) ── */}
        <section className="pb-20 flex-1">
          <div className="mx-auto max-w-6xl px-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-12 lg:gap-16 items-start">
              {/* Left: Form */}
              <div>
                {submitted ? (
                  <div className="p-10 rounded-xl border border-emerald-500/35 inst-card shadow-lg">
                    <h2 className="text-2xl font-bold inst-card-text mb-3 tracking-tight">
                      Transmission Received.
                    </h2>
                    <p className="inst-card-text-muted text-sm leading-relaxed">
                      Our lead architect will review your technical requirements and contact you within 24 hours.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSubmitted(false);
                        setForm({ name: '', email: '', phone: '', org: '', marketFocus: 'INDIA', message: '' });
                        generateCaptcha();
                      }}
                      className="mt-6 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-2 text-xs font-bold inst-card-text hover:border-emerald-500/50 transition-colors cursor-pointer"
                    >
                      Send Another Message
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div className="space-y-2">
                        <label htmlFor="contact-name" className="block text-[11px] font-bold inst-card-text-muted uppercase tracking-widest mono">
                          Full Name
                        </label>
                        <input
                          id="contact-name"
                          required
                          type="text"
                          value={form.name}
                          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                          placeholder="John Doe"
                          className="w-full rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-3.5 text-sm inst-card-text placeholder:text-slate-400 outline-none focus:border-emerald-500 transition-colors"
                        />
                      </div>
                      <div className="space-y-2">
                        <label htmlFor="contact-email" className="block text-[11px] font-bold inst-card-text-muted uppercase tracking-widest mono">
                          Email Address
                        </label>
                        <input
                          id="contact-email"
                          required
                          type="email"
                          value={form.email}
                          onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                          placeholder="john@enterprise.com"
                          className="w-full rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-3.5 text-sm inst-card-text placeholder:text-slate-400 outline-none focus:border-emerald-500 transition-colors"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div className="space-y-2">
                        <label htmlFor="contact-company" className="block text-[11px] font-bold inst-card-text-muted uppercase tracking-widest mono">
                          Company
                        </label>
                        <input
                          id="contact-company"
                          type="text"
                          value={form.org}
                          onChange={(e) => setForm((f) => ({ ...f, org: e.target.value }))}
                          placeholder="Acme Corp"
                          className="w-full rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-3.5 text-sm inst-card-text placeholder:text-slate-400 outline-none focus:border-emerald-500 transition-colors"
                        />
                      </div>
                      <div className="space-y-2">
                        <label htmlFor="contact-phone" className="block text-[11px] font-bold inst-card-text-muted uppercase tracking-widest mono">
                          Contact Number
                        </label>
                        <input
                          id="contact-phone"
                          type="tel"
                          value={form.phone}
                          onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                          placeholder="+91 98765 43210"
                          className="w-full rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-3.5 text-sm inst-card-text placeholder:text-slate-400 outline-none focus:border-emerald-500 transition-colors"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label htmlFor="contact-message" className="block text-[11px] font-bold inst-card-text-muted uppercase tracking-widest mono">
                        Message
                      </label>
                      <textarea
                        id="contact-message"
                        required
                        rows={5}
                        value={form.message}
                        onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                        placeholder="Describe your technical requirements..."
                        className="w-full rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-4 py-3.5 text-sm inst-card-text placeholder:text-slate-400 outline-none focus:border-emerald-500 transition-colors resize-none"
                      />
                    </div>

                    {/* Visual Captcha Security */}
                    <div className="space-y-3 p-4 rounded-lg border border-[var(--theme-card-border)] inst-subcard">
                      <div className="flex justify-between items-center">
                        <label htmlFor="contact-captcha" className="text-[11px] font-bold inst-card-text-muted uppercase tracking-widest mono">
                          Verification Security
                        </label>
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider mono">
                          Required
                        </span>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-3 items-center">
                        <div className="relative flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden shrink-0">
                          <canvas
                            ref={canvasRef}
                            width={150}
                            height={46}
                            className="block cursor-pointer"
                            onClick={generateCaptcha}
                            title="Click to refresh code"
                          />
                          <button
                            type="button"
                            onClick={generateCaptcha}
                            title="Refresh verification code"
                            aria-label="Refresh verification code"
                            className="px-2.5 h-[46px] text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-l border-slate-200 transition-colors cursor-pointer"
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
                            </svg>
                          </button>
                        </div>
                        <input
                          id="contact-captcha"
                          required
                          type="text"
                          value={captchaInput}
                          onChange={(e) => {
                            setCaptchaInput(e.target.value);
                            if (captchaError) setCaptchaError('');
                          }}
                          className={`w-full rounded-lg border bg-[var(--theme-card-surface)] px-3.5 py-3 text-sm inst-card-text uppercase font-mono tracking-wider outline-none transition-colors ${
                            captchaError
                              ? 'border-rose-500 focus:border-rose-500'
                              : 'border-[var(--theme-card-border)] focus:border-emerald-500'
                          }`}
                          placeholder="ENTER CODE"
                          maxLength={6}
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                        />
                      </div>
                      {captchaError && (
                        <p className="text-xs text-rose-500 font-bold flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                          {captchaError}
                        </p>
                      )}
                    </div>

                    {submitError && (
                      <div className="p-4 rounded-lg border border-rose-500/40 bg-rose-500/10">
                        <p className="text-xs text-rose-500 font-bold flex items-start gap-2">
                          <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0 mt-1 animate-pulse" />
                          <span>Transmission Failed: {submitError}</span>
                        </p>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className={`w-full py-4 font-bold rounded-lg transition-all shadow-lg tracking-widest uppercase text-xs mono cursor-pointer ${
                        submitting
                          ? 'bg-slate-400 text-slate-100 cursor-not-allowed'
                          : 'bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-500 hover:-translate-y-0.5'
                      }`}
                    >
                      {submitting ? 'Transmitting...' : 'Send Message'}
                    </button>
                  </form>
                )}
              </div>

              {/* Right: Clean Minimalist Info Stack */}
              <div className="space-y-10 md:pl-4">
                <div>
                  <p className="mono text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-600 dark:text-emerald-400">
                    CHENNAI — HQ
                  </p>
                  <p className="text-base sm:text-lg inst-card-text font-semibold mt-3 leading-relaxed">
                    Chennai, Tamil Nadu
                    <br />
                    India
                  </p>
                </div>

                <div>
                  <p className="mono text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-600 dark:text-emerald-400">
                    GLOBAL COLLABORATION
                  </p>
                  <p className="text-base sm:text-lg inst-card-text font-semibold mt-3 leading-relaxed">
                    USA &bull; United Arab Emirates &bull; Canada
                  </p>
                </div>

                <div>
                  <p className="mono text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-600 dark:text-emerald-400">
                    DIRECT CONTACT
                  </p>
                  <div className="mt-3 flex flex-col gap-1.5">
                    <a
                      href="mailto:support@marketintelligence-007.com"
                      className="text-base sm:text-lg inst-card-text font-semibold hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors break-all"
                    >
                      support@marketintelligence-007.com
                    </a>
                    <a
                      href="mailto:care@synthetixanalytics.com"
                      className="text-base sm:text-lg inst-card-text font-semibold hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors break-all"
                    >
                      care@synthetixanalytics.com
                    </a>
                    <a
                      href="tel:+918838202279"
                      className="text-base sm:text-lg inst-card-text font-semibold hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                    >
                      +91 8838202279
                    </a>
                  </div>
                </div>

                <div className="p-6 rounded-xl border border-[var(--theme-card-border)] inst-card shadow-sm">
                  <p className="mono text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-[0.2em] mb-3">
                    Security Notice
                  </p>
                  <p className="text-xs sm:text-sm inst-card-text-muted leading-relaxed">
                    All communications are encrypted using bank-grade protocols. Your data is isolated according to institutional privacy standards.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Full-Width Map Section (Synthetix HQ in Chennai) ── */}
        <section className="h-[380px] w-full grayscale hover:grayscale-0 opacity-75 hover:opacity-100 transition-all duration-700 border-t border-[var(--theme-card-border)]">
          <iframe
            src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d124411.58192891824!2d80.14831569726563!3d13.047985999999998!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3a5265ea4f7d3361%3A0x6e61a70b6863d433!2sChennai%2C%20Tamil%20Nadu%2C%20India!5e0!3m2!1sen!2sin!4v1711036000000!5m2!1sen!2sin"
            className="w-full h-full border-0"
            allowFullScreen
            loading="lazy"
            title="Map showing Synthetix Analytics headquarters in Chennai, India"
          />
        </section>
      </main>

      <Footer />
    </>
  );
}
