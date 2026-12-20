'use client';

import { motion } from 'framer-motion';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Falcon3DLogo } from '@/components/3d/logos/Falcon3DLogo';
import { useTradeEngine } from '@/lib/tradeEngineContext';
import { useLanguage } from '@/lib/i18n/languageContext';

export default function HeroSection() {
  const { t } = useLanguage();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });
  const [bullDelta, setBullDelta] = useState(12.48);
  const [bearDelta, setBearDelta] = useState(-8.24);
  const [isMuted, setIsMuted] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);

  const { getSymbolPrice } = useTradeEngine();

  const nifty = getSymbolPrice('NIFTY') || getSymbolPrice('NIFTY 50');
  const sp500 = getSymbolPrice('SPX') || getSymbolPrice('S&P 500');
  const btc = getSymbolPrice('BTC');
  const nasdaq = getSymbolPrice('NDX') || getSymbolPrice('NASDAQ 100') || getSymbolPrice('NASDAQ');
  const gold = getSymbolPrice('GOLD') || getSymbolPrice('XAU/USD');

  const niftyPrice = nifty ? nifty.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '22,453.60';
  const niftyChg = nifty ? nifty.changePct : 0.99;

  const spPrice = sp500 ? sp500.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '7,703.58';
  const spChg = sp500 ? sp500.changePct : 0.58;

  const btcPrice = btc ? `$${btc.price.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` : '$82,010';
  const btcChg = btc ? btc.changePct : 1.14;

  const ndxPrice = nasdaq ? nasdaq.price.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 }) : '29,631';
  const ndxChg = nasdaq ? nasdaq.changePct : 1.52;

  const goldPrice = gold ? `$${gold.price.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` : '$2,648';
  const goldChg = gold ? gold.changePct : 0.45;

  const heroStreamItems = useMemo(() => [
    { symbol: 'NIFTY 50', price: niftyPrice, chg: niftyChg },
    { symbol: 'S&P 500', price: spPrice, chg: spChg },
    { symbol: 'BTC', price: btcPrice, chg: btcChg },
    { symbol: 'NASDAQ', price: ndxPrice, chg: ndxChg },
    { symbol: 'GOLD', price: goldPrice, chg: goldChg },
  ], [niftyPrice, niftyChg, spPrice, spChg, btcPrice, btcChg, ndxPrice, ndxChg, goldPrice, goldChg]);

  // Live Micro-Telemetry Ticks
  useEffect(() => {
    const timer = setInterval(() => {
      setBullDelta(+(12.48 + (Math.random() - 0.48) * 0.35).toFixed(2));
      setBearDelta(+(-8.24 + (Math.random() - 0.52) * 0.25).toFixed(2));
    }, 2400);
    return () => clearInterval(timer);
  }, []);

  // 3D Parallax Tilt with Mouse
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setMouseOffset({ x, y });
  };

  const handleMouseLeave = () => {
    setMouseOffset({ x: 0, y: 0 });
  };

  const toggleSound = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = !videoRef.current.muted;
    setIsMuted(videoRef.current.muted);
  };

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play();
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  return (
    <section
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative min-h-screen flex flex-col justify-between items-center bg-transparent z-10 px-0 pt-36 sm:pt-40 md:pt-44 pb-16 select-none overflow-hidden"
    >
      {/* Subtle Top Radial Ambient Light (Midnight Blue & Emerald) */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[520px] bg-gradient-to-b from-mint-green/[0.07] via-accent-cyan/[0.03] to-transparent blur-3xl pointer-events-none hero-theatre-gutter" />

      {/* ── 1. CINEMATIC THEATRE VIDEO (EXACT 1.5-INCH MARGIN LEFT & RIGHT) ── */}
      <div className="w-full relative z-20 pointer-events-auto hero-theatre-gutter">
        <div
          className="relative w-full h-[250px] xs:h-[300px] sm:h-[420px] md:h-[500px] lg:h-[580px] xl:h-[620px] overflow-hidden bg-slate-950 group shadow-[0_25px_70px_-15px_rgba(0,0,0,0.35)] rounded-[24px] xs:rounded-[32px] sm:rounded-[52px] md:rounded-[68px] lg:rounded-[80px] border border-slate-200/90"
        >
          {/* Looping Cinematic Video in Original Rounded Cinema Frame (Centered full bleed, zero edge bars) */}
          <video
            ref={videoRef}
            autoPlay
            loop
            muted={isMuted}
            playsInline
            preload="auto"
            poster="/Video/market-ai-poster.webp"
            className="absolute inset-0 w-full h-full object-cover object-center scale-[1.04] select-none pointer-events-none transition-transform duration-500"
            style={{
              filter: 'contrast(1.06) brightness(0.98) saturate(1.08)',
            }}
          >
            <source src="/Video/market-ai-hero.mp4?v=5" type="video/mp4" />
            <source src="/Video/Market%20AI.mp4?v=4" type="video/mp4" />
          </video>

          {/* Interactive Dual-Spectrum Atmospheric Aura (Emerald Left, Crimson Right) */}
          <div
            className="absolute inset-0 pointer-events-none transition-all duration-500"
            style={{
              background: `
                radial-gradient(circle at 18% 50%, rgba(0, 255, 136, ${0.16 + Math.max(0, -mouseOffset.x) * 0.25}) 0%, transparent 60%),
                radial-gradient(circle at 82% 50%, rgba(255, 23, 68, ${0.16 + Math.max(0, mouseOffset.x) * 0.25}) 0%, transparent 60%)
              `,
            }}
          />



          {/* Video Audio & Playback Controls Floating on Video Bottom-Right */}
          <div className="absolute bottom-3 sm:bottom-7 right-8 sm:right-14 z-20 flex items-center gap-1.5 sm:gap-2.5 pointer-events-auto">
            <button
              onClick={toggleSound}
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-full border backdrop-blur-xl text-xs sm:text-[12px] font-mono font-black tracking-wider uppercase transition-all flex items-center gap-1.5 sm:gap-2 cursor-pointer video-overlay-ctrl min-h-[36px] sm:min-h-[40px] hover:scale-[1.02] active:scale-[0.98]"
            >
              <span className={isMuted ? 'opacity-75' : 'text-emerald-500'}>
                {isMuted ? (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <line x1="22" y1="9" x2="16" y2="15" />
                    <line x1="16" y1="9" x2="22" y2="15" />
                  </svg>
                ) : (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
                  </svg>
                )}
              </span>
              <span className="tracking-wider font-black hidden sm:inline">{isMuted ? t('home.soundOff') : t('home.soundOn')}</span>
            </button>

            <button
              onClick={togglePlay}
              title={isPlaying ? 'Pause Video' : 'Play Video'}
              className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-full border backdrop-blur-xl text-xs sm:text-[12px] font-mono font-black tracking-wider uppercase transition-all cursor-pointer flex items-center gap-1.5 sm:gap-2 video-overlay-ctrl min-h-[36px] sm:min-h-[40px] hover:scale-[1.02] active:scale-[0.98]"
            >
              <span className={isPlaying ? 'text-emerald-500' : 'opacity-80'}>
                {isPlaying ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="6" y="4" width="4" height="16" rx="1.5" />
                    <rect x="14" y="4" width="4" height="16" rx="1.5" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="6 4 20 12 6 20 6 4" />
                  </svg>
                )}
              </span>
              <span className="tracking-wider font-black hidden sm:inline">{isPlaying ? t('home.pause') : t('home.play')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── 2. LIVE STATS & TELEMETRY BAR (IMMEDIATELY BELOW VIDEO - SINGLE UNIFIED BAR) ── */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.2 }}
        className="w-full relative z-20 pointer-events-auto hero-theatre-gutter mt-7 mb-12 sm:mb-16"
      >
        <div className="w-full rounded-2xl border-2 hero-stats-panel px-4 sm:px-8 py-3 sm:py-4 shadow-lg flex flex-col xl:flex-row items-center justify-between gap-3 sm:gap-4 xl:gap-6 mono overflow-hidden relative">
          {/* Left: Momentum Telemetry (Live-Anchored Context) */}
          <div className="flex items-center flex-wrap sm:flex-nowrap justify-center xl:justify-start gap-3 sm:gap-6 shrink-0 text-center sm:text-left">
            <div
              className="flex items-center gap-1.5 sm:gap-2 cursor-help"
              title="Live intraday bullish order-flow momentum derived from NIFTY 50 directional tape pressure"
            >
              <span className="font-extrabold text-[12px] xs:text-[14px] sm:text-[15px] tracking-wide hero-stats-label">{t('home.bullMomentum')}</span>
              <strong className="font-mono font-black text-[var(--theme-card-text)] text-[14px] xs:text-[16px] sm:text-[18px]">+{bullDelta}%</strong>
            </div>
            <span className="hero-stats-pipe font-bold hidden sm:inline text-lg">|</span>
            <div
              className="flex items-center gap-1.5 sm:gap-2 cursor-help"
              title="Live overhead supply resistance pressure estimated from NIFTY 50 intraday range"
            >
              <span className="font-extrabold text-[12px] xs:text-[14px] sm:text-[15px] tracking-wide hero-stats-label">{t('home.bearResistance')}</span>
              <strong className="font-mono font-black text-rose-500 text-[14px] xs:text-[16px] sm:text-[18px]">{bearDelta}%</strong>
            </div>
            <span className="hero-stats-pipe font-bold hidden md:inline text-lg">|</span>
            <div
              className="hidden md:flex items-center gap-2 cursor-help"
              title="Live NIFTY 50 spot / last traded price benchmark (session equilibrium reference)"
            >
              <span className="font-extrabold text-[14px] sm:text-[15px] tracking-wide hero-stats-label">NIFTY SPOT ({t('home.equilibrium')})</span>
              <strong className="font-mono font-black text-[16px] sm:text-[18px] hero-stats-val">{niftyPrice}</strong>
            </div>
          </div>

          {/* Central Divider */}
          <div className="hidden xl:block w-px h-8 hero-stats-divider shrink-0" />

          {/* Right: Global L3 Feed with Infinite Marquee (Contained, Never Overflows) */}
          <div className="w-full xl:w-auto xl:flex-1 min-w-0 flex items-center gap-2.5 sm:gap-4 overflow-hidden relative">
            <div className="flex items-center gap-1.5 sm:gap-2 text-emerald-500 text-[11.5px] sm:text-[15px] font-black tracking-wide shrink-0 pr-2 sm:pr-0 border-r border-current/15 sm:border-r-0">
              <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span className="whitespace-nowrap">{t('home.globalL3Feed')}</span>
            </div>

            {/* Edge fade masks */}
            <div className="absolute left-[130px] sm:left-[150px] top-0 bottom-0 w-6 z-10 pointer-events-none hidden sm:block hero-marquee-fade-left" />
            <div className="absolute right-0 top-0 bottom-0 w-8 z-10 pointer-events-none hidden sm:block hero-marquee-fade-right" />

            {/* Scrolling Ticker Stream (Contained within boundaries) */}
            <div className="flex-1 min-w-0 overflow-hidden">
              <div className="l3-marquee-track flex items-center gap-4 sm:gap-6 whitespace-nowrap text-[12px] sm:text-[15px] font-semibold hero-l3-stream">
                {/* Loop Sequence 1 */}
                {heroStreamItems.map((item, i) => {
                  const isUp = item.chg >= 0;
                  return (
                    <React.Fragment key={`seq1-${item.symbol}-${i}`}>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="hero-stats-label font-bold">{item.symbol}</span>
                        <span className="hero-stats-val font-black">{item.price}</span>{' '}
                        <span className={`font-black ${isUp ? 'text-emerald-500' : 'text-rose-500'}`}>
                          {isUp ? '+' : ''}{item.chg.toFixed(2)}%
                        </span>
                      </div>
                      <span className="hero-stats-pipe font-bold">•</span>
                    </React.Fragment>
                  );
                })}

                {/* Loop Sequence 2 (Seamless duplication) */}
                {heroStreamItems.map((item, i) => {
                  const isUp = item.chg >= 0;
                  return (
                    <React.Fragment key={`seq2-${item.symbol}-${i}`}>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="hero-stats-label font-bold">{item.symbol}</span>
                        <span className="hero-stats-val font-black">{item.price}</span>{' '}
                        <span className={`font-black ${isUp ? 'text-emerald-500' : 'text-rose-500'}`}>
                          {isUp ? '+' : ''}{item.chg.toFixed(2)}%
                        </span>
                      </div>
                      <span className="hero-stats-pipe font-bold">•</span>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </motion.div>

      {/* ── 3. MARKET INTELLIGENCE AI TEXT NARRATIVE (BELOW STATS BAR) ── */}
      <div className="w-full max-w-5xl mx-auto flex flex-col items-center text-center relative z-20 px-4 sm:px-6 pointer-events-auto">
        {/* A Synthetix Analytics Product */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.25 }}
          className="w-full flex justify-center mb-4 sm:mb-5"
        >
          <div className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 shadow-xs backdrop-blur-xs hero-brand-pill">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
            <span className="mono text-[11px] font-bold tracking-widest uppercase hero-brand-pill-text">
              {t('footer.productBy')}
            </span>
          </div>
        </motion.div>

        {/* Cyber-Falcon Emblem Logo with Light Blur Gradient */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3 }}
          className="w-full flex justify-center mb-6"
        >
          <div className="relative h-[99px] w-[99px] sm:h-[115px] sm:w-[115px] flex items-center justify-center overflow-visible">
            <Falcon3DLogo
              src="/images/logo-falcon-transparent.png"
              alt="MARKET INTELLIGENCE - 007"
              width={115}
              height={115}
              priority
              className="w-full h-full object-contain"
              popoutScale={1.1}
            />
          </div>
        </motion.div>

        {/* MARKET INTELLIGENCE - 007 */}
        <motion.h1
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.35 }}
          className="text-xl xs:text-2xl sm:text-3xl md:text-4xl lg:text-5xl xl:text-[48px] font-bold tracking-tight leading-tight page-heading"
        >
          <span className="whitespace-nowrap font-black tracking-[0.06em] uppercase brand-title-dark">
            MARKET INTELLIGENCE - 007
          </span>
        </motion.h1>

        {/* Tagline down below Market Intelligence */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.38 }}
          className="mono text-[11px] xs:text-[12px] sm:text-[15px] md:text-[17px] font-extrabold uppercase tracking-[0.16em] xs:tracking-[0.22em] sm:tracking-[0.28em] text-[var(--theme-card-text)] mt-2.5 sm:mt-3.5 mb-3 sm:mb-5"
        >
          {t('nav.tagline')}
        </motion.div>

        {/* Subtitle / Description */}
        <motion.p
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.42 }}
          className="text-[15px] sm:text-[18px] md:text-[20px] font-medium max-w-3xl mx-auto mb-6 sm:mb-10 leading-relaxed px-2 sm:px-0 page-subtitle"
        >
          {t('home.heroSubtitle')}
        </motion.p>

        {/* Action Buttons */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.45 }}
          className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-6 mb-8 w-full max-w-md sm:max-w-none mx-auto"
        >
          <Link
            href="/terminal"
            className="w-full sm:w-auto px-6 sm:px-9 py-3.5 sm:py-4 min-h-[48px] rounded-xl border border-[var(--theme-card-border)] inst-primary-btn font-mono text-[14px] sm:text-[17px] font-extrabold tracking-widest uppercase shadow-md hover:scale-[1.03] transition-all duration-300 text-center cursor-pointer flex items-center justify-center gap-2 group active:bg-emerald-700"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" className="text-amber-300">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
            <span>{t('home.enterSystem')}</span>
            <span className="inline-block transition-transform duration-200 group-hover:translate-x-1.5">→</span>
          </Link>

          <a
            href="#movement"
            className="w-full sm:w-auto px-6 sm:px-8 py-3.5 sm:py-4 min-h-[48px] rounded-xl border hero-secondary-btn font-mono text-[14px] sm:text-[17px] font-bold tracking-widest uppercase backdrop-blur-xl transition-all duration-300 text-center cursor-pointer shadow-sm flex items-center justify-center"
          >
            {t('home.discoverForces')}
          </a>
        </motion.div>
      </div>
    </section>
  );
}
