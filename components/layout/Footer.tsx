'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Falcon3DLogo } from '@/components/3d/logos/Falcon3DLogo';
import { FloatingSupportBubble } from '@/components/support/FloatingSupportBubble';
import { useLanguage } from '@/lib/i18n/languageContext';

export function Footer() {
  const [brandHovered, setBrandHovered] = useState(false);
  const { t } = useLanguage();

  return (
    <div className="mt-auto w-full">
      <FloatingSupportBubble />
      <footer className="border-t footer-panel">
      <div className="mx-auto max-w-[1600px] px-4 sm:px-6 py-4 sm:py-5">
        {/* Responsive Grid: Stacks cleanly on mobile, 4 aligned columns on desktop */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-12 lg:gap-7 items-start">
          {/* 1. Brand Column: Spans 4 cols on lg for logo branding & identity */}
          <div className="sm:col-span-2 lg:col-span-4 flex flex-col gap-2.5">
            <Link
              href="/"
              className="group flex items-center gap-3 sm:gap-4 flex-shrink-0 select-none min-w-0"
              onMouseEnter={() => setBrandHovered(true)}
              onMouseLeave={() => setBrandHovered(false)}
            >
              {/* Scaled Falcon Emblem Logo (84px) with 3D Pop-Up Animation */}
              <div
                className="relative z-10 flex-shrink-0 flex items-center justify-center overflow-visible"
                style={{
                  width: '87px',
                  height: '87px',
                  minWidth: '87px',
                  minHeight: '87px',
                }}
              >
                <Falcon3DLogo
                  src="/images/logo-falcon-transparent.png"
                  alt="MARKET INTELLIGENCE - 007"
                  width={87}
                  height={87}
                  priority
                  className="w-full h-full object-contain drop-shadow-[0_4px_16px_rgba(0,0,0,0.35)]"
                  popoutScale={1.12}
                  isNavbar={false}
                  isHoveredExternal={brandHovered}
                />
              </div>
              <div className="min-w-0 flex flex-col justify-center">
                <div className="leading-none">
                  <span
                    className="text-[14px] sm:text-[15.5px] md:text-[17px] font-black tracking-[0.06em] uppercase footer-brand-title text-white whitespace-nowrap transition-colors"
                    style={{ color: '#FFFFFF' }}
                  >
                    MARKET INTELLIGENCE - 007
                  </span>
                </div>

                <div
                  className="text-[10px] sm:text-[11px] tracking-[0.16em] uppercase font-extrabold font-mono mt-1 footer-brand-subtitle text-slate-300"
                  style={{ color: '#CBD5E1' }}
                >
                  <span>{t('nav.tagline')}</span>
                </div>

                <div
                  className="text-[9.5px] sm:text-[10px] font-semibold uppercase tracking-widest mono mt-1"
                  style={{ color: '#94A3B8' }}
                >
                  <span>{t('footer.productBy')}</span>
                </div>

                <div
                  className="text-[9px] sm:text-[9.5px] font-bold uppercase tracking-[0.18em] mono mt-0.5"
                  style={{ color: '#94A3B8' }}
                >
                  <span>INDIA | UAE | USA | CANADA</span>
                </div>
              </div>
            </Link>

            {/* Market Regional Chips */}
            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
              <span
                className="footer-chip rounded-md px-2 py-0.5 text-[10px] font-semibold font-mono tracking-wide border text-white"
                style={{ color: '#FFFFFF' }}
              >
                US · NYSE/NASDAQ
              </span>
              <span
                className="footer-chip rounded-md px-2 py-0.5 text-[10px] font-semibold font-mono tracking-wide border text-white"
                style={{ color: '#FFFFFF' }}
              >
                IN · NSE/BSE (HQ)
              </span>
              <span
                className="footer-chip rounded-md px-2 py-0.5 text-[10px] font-semibold font-mono tracking-wide border text-white"
                style={{ color: '#FFFFFF' }}
              >
                AE · DFM/ADX
              </span>
            </div>
          </div>

          {/* 2. Platform Column */}
          <div className="sm:col-span-1 lg:col-span-1 flex flex-col">
            <p
              className="text-[12.5px] font-black tracking-widest uppercase mb-2 footer-heading text-white"
              style={{ color: '#FFFFFF' }}
            >
              {t('footer.platform')}
            </p>
            <ul className="flex flex-col gap-1.5">
              <li>
                <Link
                  href="/"
                  className="text-[13px] sm:text-[13.5px] font-semibold footer-link text-white transition-colors"
                  style={{ color: '#FFFFFF' }}
                >
                  {t('nav.home')}
                </Link>
              </li>
              <li>
                <Link
                  href="/about"
                  className="text-[13px] sm:text-[13.5px] font-semibold footer-link text-white transition-colors"
                  style={{ color: '#FFFFFF' }}
                >
                  {t('footer.aboutUs')}
                </Link>
              </li>
              <li>
                <Link
                  href="/contact"
                  className="text-[13px] sm:text-[13.5px] font-semibold footer-link text-white transition-colors"
                  style={{ color: '#FFFFFF' }}
                >
                  {t('nav.contact')}
                </Link>
              </li>
            </ul>
          </div>

          {/* 3. Our Products Column */}
          <div className="sm:col-span-1 lg:col-span-2 flex flex-col">
            <p
              className="text-[12.5px] font-black tracking-widest uppercase mb-2 footer-heading text-white"
              style={{ color: '#FFFFFF' }}
            >
              {t('footer.ourProducts')}
            </p>
            <ul className="flex flex-col gap-1.5">
              <li>
                <a
                  href="https://fingeniq.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[13px] sm:text-[13.5px] font-semibold footer-link text-white transition-colors"
                  style={{ color: '#FFFFFF' }}
                >
                  Fingen IQ ↗
                </a>
              </li>
              <li>
                <a
                  href="https://aarka-ai.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[13px] sm:text-[13.5px] font-semibold footer-link text-white transition-colors"
                  style={{ color: '#FFFFFF' }}
                >
                  Aarka AI ↗
                </a>
              </li>
            </ul>
          </div>

          {/* 4. Coverage Column */}
          <div className="sm:col-span-2 lg:col-span-3 flex flex-col">
            <p
              className="text-[12.5px] font-black tracking-widest uppercase mb-2 footer-heading text-white"
              style={{ color: '#FFFFFF' }}
            >
              {t('footer.coverage')}
            </p>
            <ul className="flex flex-col gap-1.5 text-[11.5px] font-medium font-mono footer-list text-white">
              <li className="flex items-center gap-2 whitespace-nowrap">
                <span className="w-5 shrink-0 opacity-60">US</span>
                <span style={{ color: '#F1F5F9' }}>S&amp;P 500 · NASDAQ 100 · DOW</span>
              </li>
              <li className="flex items-center gap-2 whitespace-nowrap">
                <span className="w-5 shrink-0 opacity-60">IN</span>
                <span style={{ color: '#F1F5F9' }}>NIFTY 50 · BANKNIFTY · SENSEX</span>
              </li>
              <li className="flex items-center gap-2 whitespace-nowrap">
                <span className="w-5 shrink-0 opacity-60">AE</span>
                <span style={{ color: '#F1F5F9' }}>DFMGI · ADXGI · FTSE ADX 15</span>
              </li>
              <li className="flex items-center gap-2 whitespace-nowrap">
                <span className="w-5 shrink-0 opacity-60">EU</span>
                <span style={{ color: '#F1F5F9' }}>DAX · FTSE 100 · CAC 40</span>
                <span className="footer-coming-soon text-[8.5px] mono font-semibold px-1.5 py-0.2 rounded shrink-0">
                  {t('footer.soon')}
                </span>
              </li>
              <li className="flex items-center gap-2 whitespace-nowrap">
                <span className="w-5 shrink-0 opacity-60">AU</span>
                <span style={{ color: '#F1F5F9' }}>ASX 200 · SPI 200</span>
                <span className="footer-coming-soon text-[8.5px] mono font-semibold px-1.5 py-0.2 rounded shrink-0">
                  {t('footer.soon')}
                </span>
              </li>
            </ul>
          </div>

          {/* 5. Connect / Socials Column */}
          <div className="sm:col-span-2 lg:col-span-2 flex flex-col sm:items-start lg:items-end">
            <p
              className="text-[12.5px] font-black tracking-widest uppercase mb-2 footer-heading text-white"
              style={{ color: '#FFFFFF' }}
            >
              {t('footer.connect')}
            </p>
            <div className="flex items-center gap-2">
              {/* 1. LinkedIn */}
              <a
                href="https://www.linkedin.com"
                target="_blank"
                rel="noopener noreferrer"
                title="LinkedIn"
                aria-label="LinkedIn"
                className="w-8.5 h-8.5 rounded-md bg-white/[0.06] hover:bg-white text-slate-300 hover:text-slate-950 border border-white/12 hover:border-white flex items-center justify-center transition-all duration-150 cursor-pointer"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76a1.65 1.65 0 0 0 1.66-1.66 1.66 1.66 0 0 0-1.66-1.66 1.65 1.65 0 0 0-1.66 1.66c0 .92.74 1.66 1.66 1.66m1.4 9.74v-8.37H5.06v8.37h2.8z" />
                </svg>
              </a>

              {/* 2. YouTube */}
              <a
                href="https://youtu.be/T-eAg6eCpto"
                target="_blank"
                rel="noopener noreferrer"
                title="YouTube"
                aria-label="YouTube"
                className="w-8.5 h-8.5 rounded-md bg-white/[0.06] hover:bg-white text-slate-300 hover:text-slate-950 border border-white/12 hover:border-white flex items-center justify-center transition-all duration-150 cursor-pointer"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                </svg>
              </a>

              {/* 3. Facebook */}
              <a
                href="https://www.facebook.com/profile.php?id=61594789539383"
                target="_blank"
                rel="noopener noreferrer"
                title="Facebook"
                aria-label="Facebook"
                className="w-8.5 h-8.5 rounded-md bg-white/[0.06] hover:bg-white text-slate-300 hover:text-slate-950 border border-white/12 hover:border-white flex items-center justify-center transition-all duration-150 cursor-pointer"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c5.05-.5 9-4.76 9-9.95z" />
                </svg>
              </a>

              {/* 4. Instagram */}
              <a
                href="https://www.instagram.com/synthetixanalytics/"
                target="_blank"
                rel="noopener noreferrer"
                title="Instagram"
                aria-label="Instagram"
                className="w-8.5 h-8.5 rounded-md bg-white/[0.06] hover:bg-white text-slate-300 hover:text-slate-950 border border-white/12 hover:border-white flex items-center justify-center transition-all duration-150 cursor-pointer"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                </svg>
              </a>
            </div>
          </div>
        </div>

        {/* Bottom Bar: Responsive Stacking */}
        <div
          className="text-[12px] font-semibold text-center sm:text-left footer-copy text-slate-300 flex items-center justify-between flex-wrap gap-2 pt-4 mt-4 border-t border-white/10"
          style={{ color: '#CBD5E1' }}
        >
          <div className="flex items-center gap-2.5 flex-wrap justify-center sm:justify-start">
            <span>{t('footer.rights')}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/10 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              Beta Version
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/terms"
              className="footer-link text-slate-300 hover:text-white transition-colors"
            >
              {t('footer.terms')}
            </Link>
            <Link
              href="/privacy"
              className="footer-link text-slate-300 hover:text-white transition-colors"
            >
              {t('footer.privacy')}
            </Link>
          </div>
        </div>
      </div>
    </footer>
    </div>
  );
}
