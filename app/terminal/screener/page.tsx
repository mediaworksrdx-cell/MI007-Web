// ─── MI007 Screeners Terminal Page ───────────────────────────────────────────
'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { useMarket } from '@/lib/marketContext';
import { MarketToggle } from '@/components/market/MarketToggle';
import { ScreenerWorkspace } from '@/components/screener/ScreenerWorkspace';
import { Falcon3DLogo } from '@/components/3d/logos/Falcon3DLogo';

export default function ScreenerTerminalPage() {
  const { market, setMarket } = useMarket();

  return (
    <>
      <Navbar market={market} onMarketChange={setMarket} />

      <main className="min-h-screen pt-[86px] sm:pt-[92px] relative z-20 bg-transparent pb-12">
        {/* ── Master Dashboard Shell ── */}
        <div className="mx-auto max-w-[1600px] px-2.5 sm:px-4 lg:px-6 relative z-20 isolate">
          <div className="relative rounded-2xl border-2 terminal-page-panel shadow-xl p-3 sm:p-5 lg:p-6 overflow-hidden">
            {/* Top Outer Hairline Accent */}
            <div className="absolute top-0 inset-x-0 h-[3px] bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 pointer-events-none" />

            {/* ── Outer Bezel Header ── */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-5 sm:mb-6 pb-4 sm:pb-5 border-b border-[var(--theme-card-border)] relative z-[100]">
              <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                <Link
                  href="/terminal"
                  className="px-2.5 sm:px-3 py-1.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text)] hover:border-emerald-500 hover:text-emerald-400 transition-colors flex items-center gap-1.5 sm:gap-2 mono text-[11px] sm:text-[12px] font-bold shadow-xs shrink-0 group"
                  title="Return to Dashboard"
                >
                  <span className="group-hover:-translate-x-0.5 transition-transform">←</span>
                  <span className="font-black hidden xs:inline">BACK TO DASHBOARD</span>
                  <span className="font-black xs:hidden">DASHBOARD</span>
                </Link>

                <div className="flex h-[42px] w-[42px] sm:h-[55px] sm:w-[55px] items-center justify-center flex-shrink-0 overflow-visible">
                  <Falcon3DLogo
                    src="/images/logo-falcon-transparent.png"
                    alt="MARKET INTELLIGENCE MI-007"
                    width={50}
                    height={50}
                    className="w-full h-full object-contain"
                    disable3d
                  />
                </div>
                <div className="min-w-0">
                  <h1 className="text-[14px] xs:text-[15.5px] sm:text-[17px] md:text-[19px] uppercase whitespace-nowrap flex items-center gap-1.5 sm:gap-2 truncate">
                    <span className="brand-title-dark font-medium tracking-[0.13em]">Market</span>
                    <span className="brand-title-dark font-black tracking-[0.06em]">Intelligence</span>
                    <span className="h-3.5 w-[1.5px] bg-gradient-to-b from-amber-400 via-emerald-500 to-teal-400 rounded-full opacity-90 shrink-0" />
                    <span className="font-mono font-black text-[12px] sm:text-[13px] px-2 py-0.5 rounded-md border border-emerald-500/40 bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-amber-500/15 tracking-[0.16em] shadow-[0_0_12px_rgba(16,185,129,0.18)] shrink-0">
                      <span className="bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-500 bg-clip-text text-transparent">
                        007
                      </span>
                    </span>
                  </h1>
                  <p className="text-[10px] sm:text-[11px] tracking-[0.18em] uppercase font-mono font-bold inst-card-text-muted mt-0.5 truncate">
                    Intelligence Beyond the Noise · Equity Screeners
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3">
                <MarketToggle selected={market} onChange={setMarket} />
              </div>
            </div>

            {/* ── Terminal Suite Module Tabs: Centered segmented bar ── */}
            <div className="flex justify-center mb-6 overflow-x-auto no-scrollbar max-w-full">
              <div className="w-full sm:w-fit inline-flex flex-wrap sm:flex-nowrap items-center justify-center gap-1 sm:gap-2 p-1 sm:p-1.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] shadow-xs">
                <Link
                  href="/terminal"
                  className="px-4 py-2 rounded-lg mono text-[13px] font-bold tracking-wide text-center transition-all text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:bg-slate-200/50 dark:hover:bg-white/5 flex items-center justify-center gap-2"
                >
                  <span>⚡</span>
                  <span>DASHBOARD</span>
                </Link>
                <Link
                  href="/terminal?view=commodities"
                  className="px-4 py-2 rounded-lg mono text-[13px] font-bold tracking-wide text-center transition-all text-[var(--theme-card-text-muted)] hover:text-emerald-400 hover:bg-slate-200/50 dark:hover:bg-white/5 flex items-center justify-center gap-2"
                >
                  <span>🛢️</span>
                  <span>COMMODITIES</span>
                </Link>
                <Link
                  href="/terminal?view=forex"
                  className="px-4 py-2 rounded-lg mono text-[13px] font-bold tracking-wide text-center transition-all text-[var(--theme-card-text-muted)] hover:text-emerald-400 hover:bg-slate-200/50 dark:hover:bg-white/5 flex items-center justify-center gap-2"
                >
                  <span>💱</span>
                  <span>FOREX</span>
                </Link>
                <Link
                  href="/terminal?view=crypto"
                  className="px-4 py-2 rounded-lg mono text-[13px] font-bold tracking-wide text-center transition-all text-[var(--theme-card-text-muted)] hover:text-emerald-400 hover:bg-slate-200/50 dark:hover:bg-white/5 flex items-center justify-center gap-2"
                >
                  <span>🪙</span>
                  <span>CRYPTO</span>
                </Link>
                <Link
                  href="/terminal?view=charts"
                  className="px-4 py-2 rounded-lg mono text-[13px] font-bold tracking-wide text-center transition-all text-[var(--theme-card-text-muted)] hover:text-emerald-400 hover:bg-slate-200/50 dark:hover:bg-white/5 flex items-center justify-center gap-2 border border-transparent hover:border-emerald-500/30"
                >
                  <span>📈</span>
                  <span>CHARTS</span>
                </Link>
                <Link
                  href="/terminal/screener"
                  className="px-4 py-2 rounded-lg mono text-[13px] font-black tracking-wide text-center transition-all bg-emerald-500 text-slate-950 shadow-xs flex items-center justify-center gap-2"
                >
                  <span>🔍</span>
                  <span>SCREENERS</span>
                </Link>
                <Link
                  href="/terminal/fno"
                  className="px-4 py-2 rounded-lg mono text-[13px] font-bold tracking-wide text-center transition-all text-[var(--theme-card-text-muted)] hover:text-emerald-400 hover:bg-slate-200/50 dark:hover:bg-white/5 flex items-center justify-center gap-2"
                >
                  <span>🎯</span>
                  <span>F&amp;O</span>
                </Link>
                <Link
                  href="/terminal?tab=alerts"
                  className="px-4 py-2 rounded-lg mono text-[13px] font-bold tracking-wide text-center transition-all text-[var(--theme-card-text-muted)] hover:text-emerald-400 hover:bg-slate-200/50 dark:hover:bg-white/5 flex items-center justify-center gap-2"
                >
                  <span>🔔</span>
                  <span>ALERTS</span>
                </Link>
              </div>
            </div>

            {/* Master Screener Workspace */}
            <Suspense fallback={<div className="p-8 text-center text-slate-400 mono text-[13px]">Loading Screener...</div>}>
              <ScreenerWorkspace />
            </Suspense>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
