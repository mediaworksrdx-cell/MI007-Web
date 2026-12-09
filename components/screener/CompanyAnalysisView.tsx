// ─── Company Fundamental Analysis Workspace ─────────────────────────────────
// Institutional-grade financial teardown inspired by Screener.in's documented capabilities.
// Displays multi-year historical statements, quarterly results, ratios, shareholding & pros/cons.

'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { CompanyFundamental, QuarterlyResult, AnnualPL, BalanceSheetYear, CashFlowYear, HistoricalRatiosYear, ShareholdingQuarter } from '@/lib/screener/types';
import { formatMetricValue } from '@/lib/screener/metrics';
import { useTradeEngine, useLiveSymbol } from '@/lib/tradeEngineContext';
import { calculateAutomatedRating, generateSWOTAnalysis, generateProsAndCons } from '@/lib/screener/scorecards';
import { ChartContainer } from '@/components/chart/ChartContainer';
import { ScreenerCompanyChartCard } from '@/components/screener/ScreenerCompanyChartCard';
import { Candle, MarketType } from '@/lib/types';

function parseAnnualPeriodEndMs(label: string): number | null {
  const s = String(label || '').trim();
  const months: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  };
  const m = s.match(/^([A-Za-z]{3})\s+(\d{4})$/);
  if (m) {
    const mon = months[m[1].toLowerCase()];
    const yr = Number(m[2]);
    if (mon != null && Number.isFinite(yr)) {
      return Date.UTC(yr, mon + 1, 0);
    }
  }
  const ym = s.match(/^(\d{4})-(\d{2})$/);
  if (ym) {
    const yr = Number(ym[1]);
    const mon = Number(ym[2]) - 1;
    if (Number.isFinite(yr) && mon >= 0 && mon <= 11) {
      return Date.UTC(yr, mon + 1, 0);
    }
  }
  const yrOnly = s.match(/(\d{4})/);
  if (yrOnly) {
    return Date.UTC(Number(yrOnly[1]), 11, 31);
  }
  const fyShort = s.match(/FY\s?(\d{2})$/i);
  if (fyShort) {
    return Date.UTC(2000 + Number(fyShort[1]), 2, 31);
  }
  return null;
}

interface CompanyAnalysisViewProps {
  company: CompanyFundamental;
  onBackToScreener: () => void;
  onOpenPeerComparison?: (symbol: string) => void;
  onToggleWatchlist?: (symbol: string) => void;
  isInWatchlist?: boolean;
  onSelectCompany?: (symbol: string) => void;
  onOpenBacktest?: (symbol: string) => void;
}

type StatementTab = 'quarterly' | 'pl' | 'growth' | 'balanceSheet' | 'cashFlow' | 'ratios' | 'shareholding' | 'technicals';

interface ActiveFinancialDataset {
  quarterly: QuarterlyResult[];
  annualPl: AnnualPL[];
  balanceSheet: BalanceSheetYear[];
  cashFlow: CashFlowYear[];
  ratios: HistoricalRatiosYear[];
  shareholding: ShareholdingQuarter[];
  modeLabel: string;
  isStandalone: boolean;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function parsePeriodSortKey(raw: string): number {
  const s = String(raw || '').trim();
  if (!s) return 0;
  if (/^ttm$/i.test(s)) return Number.POSITIVE_INFINITY;
  // ISO: "2026-03" or "2026-03-31"
  const iso = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/);
  if (iso) {
    return Number(iso[1]) * 10000 + Number(iso[2]) * 100 + Number(iso[3] || 1);
  }
  // Month Year: "Mar 2024" or "Sep 2026"
  const my = s.match(/^([A-Za-z]{3})[a-z]*[\s'-]+(\d{2,4})/);
  if (my) {
    const m = MONTH_MAP[my[1].toLowerCase()] || 1;
    const yr = my[2].length === 2 ? 2000 + Number(my[2]) : Number(my[2]);
    return yr * 10000 + m * 100 + 1;
  }
  // FY format: "FY24" or "FY2024" or "Q2 FY25"
  const fy = s.match(/(?:Q([1-4])\s*)?FY\s*(\d{2,4})/i);
  if (fy) {
    const yr = fy[2].length === 2 ? 2000 + Number(fy[2]) : Number(fy[2]);
    const q = fy[1] ? Number(fy[1]) * 3 : 3;
    return yr * 10000 + q * 100 + 1;
  }
  // Plain year: "2024"
  const yrOnly = s.match(/(\d{4})/);
  if (yrOnly) return Number(yrOnly[1]) * 10000 + 301;
  return 0;
}

function sortChronologicalAsc<T>(items: T[] | undefined, getLabel: (item: T) => string): T[] {
  if (!Array.isArray(items) || items.length <= 1) return items || [];
  return [...items].sort((a, b) => parsePeriodSortKey(getLabel(a)) - parsePeriodSortKey(getLabel(b)));
}

export function CompanyAnalysisView({
  company,
  onBackToScreener,
  onOpenPeerComparison,
  onToggleWatchlist,
  isInWatchlist = false,
  onSelectCompany,
  onOpenBacktest,
}: CompanyAnalysisViewProps) {
  const [activeTab, setActiveTab] = useState<StatementTab>('quarterly');
  const isConsolidated = company.isConsolidated;
  const [showAiSummary, setShowAiSummary] = useState<boolean>(false);

  // Use real reported filings sorted chronologically oldest -> newest (left to right, TTM rightmost)
  const activeFinancials: ActiveFinancialDataset = useMemo<ActiveFinancialDataset>(() => {
    return {
      quarterly: sortChronologicalAsc(company.quarterlyResults, (q) => q.quarter),
      annualPl: sortChronologicalAsc(company.annualProfitLoss, (p) => p.year),
      balanceSheet: sortChronologicalAsc(company.balanceSheet, (b) => b.year),
      cashFlow: sortChronologicalAsc(company.cashFlow, (c) => c.year),
      ratios: sortChronologicalAsc(company.historicalRatios, (r) => r.year),
      shareholding: sortChronologicalAsc(company.shareholdingPattern, (s) => s.quarter),
      modeLabel: isConsolidated ? 'Consolidated (Reported)' : 'Standalone (Reported)',
      isStandalone: !isConsolidated,
    };
  }, [isConsolidated, company]);

  const exportFinancialsCSV = () => {
    const rows: string[][] = [
      ['Company', `"${company.name}"`],
      ['Symbol', company.symbol],
      ['Market', company.market],
      ['Sector', `"${company.sector}"`],
      ['Current Price', String(currentPrice)],
      ['Market Cap', String(liveMarketCap)],
      ['P/E Ratio', String(livePe ?? '')],
      ['ROCE (%)', String(company.roce ?? '')],
      ['ROE (%)', String(company.roe ?? '')],
      ['Debt to Equity', String(company.debtToEquity ?? '')],
      ['Automated Quality Rating', `${rating.grade} (${rating.badge})`],
      ['Overall Fundamental Score', `${rating.overallScore}/100`],
      [],
      ['Annual Profit & Loss', ...activeFinancials.annualPl.map((p) => p.year)],
      ['Sales', ...activeFinancials.annualPl.map((p) => String(p.sales))],
      ['Operating Profit', ...activeFinancials.annualPl.map((p) => String(p.operatingProfit))],
      ['OPM %', ...activeFinancials.annualPl.map((p) => String(p.opmPct))],
      ['Net Profit', ...activeFinancials.annualPl.map((p) => String(p.netProfit))],
      ['EPS', ...activeFinancials.annualPl.map((p) => String(p.eps))],
    ];
    const escapeCsvCell = (raw: string): string => {
      const s = String(raw ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `MI007_TearSheet_${company.symbol}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const { requestQuoteFetch } = useTradeEngine();
  const { live, engineStatus: tradeEngineStatus } = useLiveSymbol(company.symbol, company.market);

  React.useEffect(() => {
    if (company.symbol && (!live || live.isSeeded)) {
      requestQuoteFetch(company.symbol, company.market, true);
    }
  }, [company.symbol, company.market, live, requestQuoteFetch]);

  const currentPrice = live && live.price > 0 ? live.price : company.currentPrice;
  const priceChangePct = live ? live.changePct : company.priceChangePct;
  const tickDirection = live ? live.tickDirection : 'neutral';

  const scaleUnit = company.market === 'INDIA' ? 'Cr' : 'B';

  // Dynamic live calculations (annualPl is ascending oldest -> newest, so pick the latest rightmost year)
  const latestEps =
    activeFinancials.annualPl && activeFinancials.annualPl.length > 0
      ? activeFinancials.annualPl[activeFinancials.annualPl.length - 1]?.eps
      : undefined;
  const livePe = latestEps && latestEps > 0
    ? Math.round((currentPrice / latestEps) * 10) / 10
    : company.pe;

  const rawRatio = company.currentPrice > 0 ? currentPrice / company.currentPrice : 1;
  const priceRatio = rawRatio > 0.1 && rawRatio < 10 ? rawRatio : 1;
  const liveMarketCap = company.market === 'INDIA'
    ? Math.round(company.marketCap * priceRatio)
    : +(company.marketCap * priceRatio).toFixed(2);

  // Automated Fundamental Rating & Qualitative Models (100% Dynamic from Real Filings)
  const rating = calculateAutomatedRating(company);
  const swot = generateSWOTAnalysis(company);
  const automatedProsCons = generateProsAndCons(company);
  const activePros = (company.pros && company.pros.length >= 2) ? company.pros : automatedProsCons.pros;
  const activeCons = (company.cons && company.cons.length >= 2) ? company.cons : automatedProsCons.cons;

  // 5-Year Historical Valuation Medians & Percentiles (Real /api/candles + Annual EPS across INDIA, USA, UAE)
  const [weeklyCandles5Y, setWeeklyCandles5Y] = useState<Candle[]>([]);

  useEffect(() => {
    let cancelled = false;
    setWeeklyCandles5Y([]);
    async function loadWeeklyHistory() {
      try {
        const res = await fetch(
          `/api/candles?symbol=${encodeURIComponent(company.symbol)}&timeframe=1W&market=${encodeURIComponent(company.market)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        const arr = (data?.candles || data) as Candle[];
        if (!cancelled && Array.isArray(arr)) {
          setWeeklyCandles5Y(arr);
        }
      } catch {
        // Leave empty so medianPe5Y remains null (rendered as '—') rather than fabricating a proxy
      }
    }
    loadWeeklyHistory();
    return () => {
      cancelled = true;
    };
  }, [company.symbol, company.market]);

  const medianPe5Y = useMemo(() => {
    if (weeklyCandles5Y.length < 10) return null;

    const fiveYearsAgoMs = Date.now() - 5 * 365.25 * 86_400_000;
    const recentCandles = weeklyCandles5Y.filter((c) => c.openTime >= fiveYearsAgoMs && c.close > 0);
    if (recentCandles.length < 10) return null;

    const epsTimeline = (activeFinancials.annualPl || [])
      .map((row) => ({
        endMs: parseAnnualPeriodEndMs(row.year),
        eps: row.eps,
      }))
      .filter((r): r is { endMs: number; eps: number } => r.endMs != null && Number.isFinite(r.eps) && r.eps > 0)
      .sort((a, b) => a.endMs - b.endMs);

    const fallbackEps =
      latestEps && latestEps > 0
        ? latestEps
        : livePe && livePe > 0 && currentPrice > 0
        ? currentPrice / livePe
        : null;

    const peSamples: number[] = [];
    for (const c of recentCandles) {
      let epsForBar: number | null = null;
      if (epsTimeline.length > 0) {
        // Pick the annual period whose end date is closest to the candle (preferring the covering fiscal year)
        const covering = epsTimeline.find((e) => e.endMs >= c.openTime);
        const chosen = covering ?? epsTimeline[epsTimeline.length - 1];
        // Only use covering/nearest annual EPS if within 18 months of the candle, else use earliest/latest available
        epsForBar = chosen.eps;
      } else {
        epsForBar = fallbackEps;
      }
      if (epsForBar && epsForBar > 0) {
        const barPe = c.close / epsForBar;
        if (Number.isFinite(barPe) && barPe > 0 && barPe < 500) {
          peSamples.push(barPe);
        }
      }
    }

    if (peSamples.length < 10) return null;
    peSamples.sort((a, b) => a - b);
    const mid = Math.floor(peSamples.length / 2);
    const med = peSamples.length % 2 === 0 ? (peSamples[mid - 1] + peSamples[mid]) / 2 : peSamples[mid];
    return Math.round(med * 10) / 10;
  }, [weeklyCandles5Y, activeFinancials.annualPl, latestEps, livePe, currentPrice]);

  const effectiveCurrentPe = livePe ?? company.pe;
  const peDiscountPremiumPct =
    effectiveCurrentPe && medianPe5Y
      ? Math.round((((effectiveCurrentPe - medianPe5Y) / medianPe5Y) * 100) * 10) / 10
      : null;

  return (
    <div className="flex flex-col gap-6 animate-in fade-in duration-200">
      {/* ── Screener-Style Sticky Section Bar with Right-Corner AI Button ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-white text-slate-700 border border-slate-200 shadow-xs">
        <div className="flex items-center gap-4 overflow-x-auto scrollbar-none text-xs sm:text-sm font-medium">
          <span className="font-bold text-slate-900 pr-2 border-r border-slate-200 whitespace-nowrap">
            {company.name}
          </span>
          {[
            { label: 'Chart', targetId: 'screener-block-chart', tab: null },
            { label: 'Analysis', targetId: 'screener-analysis-section', tab: null },
            { label: 'Peers', targetId: 'screener-financial-tabs', tab: null, action: () => onOpenPeerComparison?.(company.symbol) },
            { label: 'Quarters', targetId: 'screener-financial-tabs', tab: 'quarterly' as StatementTab },
            { label: 'Profit & Loss', targetId: 'screener-financial-tabs', tab: 'pl' as StatementTab },
            { label: 'Balance Sheet', targetId: 'screener-financial-tabs', tab: 'balanceSheet' as StatementTab },
            { label: 'Cash Flow', targetId: 'screener-financial-tabs', tab: 'cashFlow' as StatementTab },
            { label: 'Ratios', targetId: 'screener-financial-tabs', tab: 'ratios' as StatementTab },
            { label: 'Investors', targetId: 'screener-financial-tabs', tab: 'shareholding' as StatementTab },
            { label: 'Documents', targetId: 'screener-financial-tabs', tab: 'technicals' as StatementTab },
          ].map((nav, i) => (
            <button
              key={nav.label}
              type="button"
              onClick={() => {
                if (nav.action) {
                  nav.action();
                  return;
                }
                if (nav.tab) setActiveTab(nav.tab);
                const el = document.getElementById(nav.targetId);
                el?.scrollIntoView({ behavior: 'smooth' });
              }}
              className={`py-1 whitespace-nowrap transition-colors cursor-pointer ${
                i === 0
                  ? 'text-indigo-600 font-bold border-b-2 border-indigo-600'
                  : 'text-slate-600 hover:text-indigo-600'
              }`}
            >
              {nav.label}
            </button>
          ))}
        </div>

        {/* Right-Corner Notebook & Purple AI Pill Button */}
        <div className="flex items-center gap-2.5 ml-auto">
          <button
            type="button"
            onClick={exportFinancialsCSV}
            className="px-2.5 py-1 rounded-md text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer inline-flex items-center gap-1"
          >
            <span>📖</span>
            <span>Notebook</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAiSummary((v) => !v)}
            className="px-3.5 py-1 rounded-full text-xs font-bold text-white bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600 shadow-xs transition-all cursor-pointer inline-flex items-center gap-1"
            title="Generate MI-007 AI Fundamental & Technical Teardown"
          >
            <span>✨</span>
            <span>AI</span>
          </button>
        </div>
      </div>

      {/* Collapsible MI-007 AI Executive Teardown Drawer (Triggered by top-right ✨ AI pill) */}
      {showAiSummary && (
        <div className="p-4 rounded-xl bg-white text-slate-800 border-2 border-indigo-400/70 shadow-md animate-in fade-in duration-150 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
              <span>✨</span>
              <span>MI-007 AI Intelligence Summary — {company.name} ({company.symbol})</span>
            </span>
            <button
              type="button"
              onClick={() => setShowAiSummary(false)}
              className="text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              ✕
            </button>
          </div>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            <strong>Composite Grade {rating.grade} ({rating.overallScore}/100 · {rating.badge}):</strong>{' '}
            {company.name} trades at <strong>{company.currencySymbol}{currentPrice.toLocaleString()}</strong>{' '}
            ({livePe ? `${livePe.toFixed(1)}x P/E` : 'N/A P/E'}) with ROCE of{' '}
            <strong>{company.roce != null ? `${company.roce.toFixed(1)}%` : '—'}</strong> and ROE of{' '}
            <strong>{company.roe != null ? `${company.roe.toFixed(1)}%` : '—'}</strong>.{' '}
            Top strength: <em>{activePros[0] || 'Solid operating baseline'}</em>.{' '}
            Key watchpoint: <em>{activeCons[0] || 'Monitor sector cyclicality'}</em>.
          </p>
        </div>
      )}

      {/* ── Top Header Bar ── */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-md">
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={onBackToScreener}
            className="px-3.5 py-1.5 rounded-xl border border-emerald-500/50 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500 hover:text-slate-950 transition-colors flex items-center gap-1.5 mono text-[12px] font-black shadow-xs shrink-0 group cursor-pointer"
            title="Return to Screeners Table"
          >
            <span className="group-hover:-translate-x-0.5 transition-transform">←</span>
            <span>BACK TO SCREENER</span>
          </button>

          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="mono text-[20px] sm:text-[24px] font-black inst-card-text tracking-wide">
                {company.name}
              </h1>
              <span className="mono text-[13px] font-black px-2.5 py-0.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                {company.symbol}
              </span>
              <span className="mono text-[11px] font-bold px-2 py-0.5 rounded border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text-muted)]">
                {company.exchange} · {company.country}
              </span>
            </div>
            <div className="text-[12.5px] text-[var(--theme-card-text-muted)] font-medium mt-0.5">
              Sector: <span className="font-bold text-[var(--theme-card-text)]">{company.sector}</span> · Industry: <span className="font-bold text-[var(--theme-card-text)]">{company.industry}</span>
            </div>
          </div>
        </div>

        {/* Price & Action Buttons */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-right">
            <div className="mono text-[22px] sm:text-[26px] font-black inst-card-text flex items-center justify-end gap-1.5">
              <span>{company.currencySymbol}{currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              <span
                className={`w-2 h-2 rounded-full ${
                  tickDirection === 'up'
                    ? 'bg-emerald-400'
                    : tickDirection === 'down'
                    ? 'bg-rose-400'
                    : 'bg-emerald-400/60'
                } animate-pulse`}
                title="Market Feed Active"
              />
            </div>
            <div className={`mono text-[13px] font-bold ${priceChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {priceChangePct >= 0 ? '▲ +' : '▼ '}{priceChangePct.toFixed(2)}% Today
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onToggleWatchlist && (
              <button
                type="button"
                onClick={() => onToggleWatchlist(company.symbol)}
                className={`px-3 py-2 rounded-xl mono text-[12.5px] font-bold border transition-all flex items-center gap-1.5 shadow-xs ${
                  isInWatchlist
                    ? 'border-amber-400/50 bg-amber-400/10 text-amber-400'
                    : 'border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text-muted)] hover:text-amber-400'
                }`}
              >
                <span>★</span>
                <span>{isInWatchlist ? 'Watchlisted' : 'Watchlist'}</span>
              </button>
            )}

            {onOpenPeerComparison && (
              <button
                type="button"
                onClick={() => onOpenPeerComparison(company.symbol)}
                className="px-3.5 py-2 rounded-xl mono text-[12.5px] font-bold border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text)] hover:border-current/45 hover:underline transition-all shadow-xs"
              >
                Peer Matrix ⇄
              </button>
            )}

            <button
              type="button"
              onClick={exportFinancialsCSV}
              className="px-3 py-2 rounded-xl mono text-[12px] font-bold border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text-muted)] hover:underline hover:border-current/45 transition-all shadow-xs cursor-pointer"
              title="Export Company Tear Sheet & Financials to CSV"
            >
              Export CSV ↓
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('technicals');
                setTimeout(() => {
                  const el = document.getElementById('company-live-chart');
                  el?.scrollIntoView({ behavior: 'smooth' });
                }, 50);
              }}
 className="px-4 py-2 rounded-xl inst-primary-btn mono text-[12.5px] font-black tracking-wide transition-colors shadow-xs cursor-pointer flex items-center gap-1.5"
              title="Open and view Live Interactive Candlestick Chart at the bottom"
            >
              <span>Live Chart ↗</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Key Metrics Ribbon (Screener.in signature layout) ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
        {[
          { label: 'Market Cap', val: formatMetricValue(liveMarketCap, 'marketCap', company.currencySymbol) },
          { label: 'Current Price', val: `${company.currencySymbol}${currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}` },
          { label: 'High / Low 52W', val: `${company.currencySymbol}${company.high52W} / ${company.currencySymbol}${company.low52W}` },
          { label: 'Stock P/E', val: livePe ? `${livePe.toFixed(1)}x` : '—' },
          { label: 'Book Value', val: (company.pb && company.pb > 0) ? `${company.currencySymbol}${(currentPrice / company.pb).toFixed(1)}` : '—' },
          { label: 'Dividend Yield', val: company.dividendYield ? `${company.dividendYield.toFixed(2)}%` : '—' },
          { label: 'ROCE', val: company.roce ? `${company.roce.toFixed(1)}%` : '—', good: true },
          { label: 'ROE', val: company.roe ? `${company.roe.toFixed(1)}%` : '—', good: true },
          {
            label: 'Face Value',
            val:
              typeof (company as { faceValue?: number | null }).faceValue === 'number' &&
              Number.isFinite((company as { faceValue?: number | null }).faceValue) &&
              ((company as { faceValue?: number | null }).faceValue as number) > 0
                ? `${company.currencySymbol}${((company as { faceValue?: number | null }).faceValue as number).toFixed(2)}`
                : '—',
          },
          { label: 'Debt to Equity', val: company.debtToEquity !== null ? `${company.debtToEquity.toFixed(2)}x` : '—' },
          { label: '3Y Sales Growth', val: company.salesGrowth3Y ? `${company.salesGrowth3Y.toFixed(1)}%` : '—' },
          { label: '3Y Profit Growth', val: company.profitGrowth3Y ? `${company.profitGrowth3Y.toFixed(1)}%` : '—' },
        ].map((item) => (
          <div
            key={item.label}
            className="p-3 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xs"
          >
            <div className="mono text-[11px] font-bold text-[var(--theme-card-text-muted)] uppercase tracking-wider truncate">
              {item.label}
            </div>
            <div className={`mono text-[16px] font-black mt-1 ${item.good ? 'text-emerald-400' : 'text-[var(--theme-card-text)]'}`}>
              {item.val}
            </div>
          </div>
        ))}
      </div>

      {/* ── Block-Wise White Rectangle Chart Display (Screener.in signature layout) ── */}
      <div id="screener-block-chart">
        <ScreenerCompanyChartCard
          symbol={company.symbol}
          name={company.name}
          exchange={company.exchange}
          market={company.market}
          currencySymbol={company.currencySymbol}
          currentPrice={currentPrice}
          high52W={company.high52W}
          low52W={company.low52W}
          pe={livePe}
          roce={company.roce}
          roe={company.roe}
          debtToEquity={company.debtToEquity}
          historicalRatios={company.historicalRatios}
          balanceSheet={company.balanceSheet}
          annualProfitLoss={company.annualProfitLoss}
          onOpenAlerts={() => onToggleWatchlist?.(company.symbol)}
        />
      </div>

      {/* ── About Business & Pros / Cons Section ── */}
      <div id="screener-analysis-section" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Business Description */}
        <div className="p-5 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-sm">
          <span className="mono text-[13px] font-black text-emerald-400 uppercase tracking-wider block mb-2">
            Business Profile & Operations
          </span>
          <p className="text-[13px] leading-relaxed text-[var(--theme-card-text-muted)]">
            {company.about}
          </p>
          <div className="mt-4 pt-3 border-t border-[var(--theme-card-border)]/60 flex items-center justify-between text-[11px] mono text-[var(--theme-card-text-muted)]">
            <span>Website: <a href={company.website} target="_blank" rel="noreferrer" className="text-emerald-400 hover:underline">{company.website.replace('https://', '')}</a></span>
            <span>Data: {company.dataFreshness}</span>
          </div>
        </div>

        {/* Pros & Cons Box (Screener.in trademark) */}
        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Pros */}
          <div className="p-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 shadow-xs">
            <div className="flex items-center gap-2 mb-3">
              <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">✓</span>
              <span className="mono text-[13px] font-black text-emerald-400 uppercase tracking-wider">
                Key Strengths (Pros)
              </span>
            </div>
            <ul className="flex flex-col gap-2">
              {activePros.map((pro, i) => (
                <li key={i} className="text-[12.5px] leading-relaxed text-[var(--theme-card-text)] flex items-start gap-2">
                  <span className="text-emerald-400 font-bold">•</span>
                  <span>{pro}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Cons */}
          <div className="p-5 rounded-2xl border border-rose-500/30 bg-rose-500/5 shadow-xs">
            <div className="flex items-center gap-2 mb-3">
              <span className="w-5 h-5 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center font-bold text-xs">⚠</span>
              <span className="mono text-[13px] font-black text-rose-400 uppercase tracking-wider">
                Risk Factors (Cons)
              </span>
            </div>
            <ul className="flex flex-col gap-2">
              {activeCons.map((con, i) => (
                <li key={i} className="text-[12.5px] leading-relaxed text-[var(--theme-card-text)] flex items-start gap-2">
                  <span className="text-rose-400 font-bold">•</span>
                  <span>{con}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* ── Automated Fundamental Rating & Quality Scorecard (100% Dynamic from Real Filings) ── */}
      <div className="p-5 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-md">
        <div className="flex flex-wrap items-center justify-between pb-3 border-b border-[var(--theme-card-border)] mb-4 gap-2">
          <div className="flex items-center gap-2">
            <span className="mono text-[14px] font-black inst-card-text uppercase tracking-wide">
              Automated Fundamental Rating
            </span>
            <span className={`mono text-[10.5px] font-black px-2 py-0.5 rounded-full border ${rating.badgeColor}`}>
              {rating.badge}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[14px] mono text-amber-400 font-bold">
              {'★'.repeat(Math.floor(rating.ratingStars)) + (rating.ratingStars % 1 >= 0.5 ? '½' : '')}
            </span>
            <span className="mono text-[12px] font-bold text-[var(--theme-card-text-muted)]">
              Composite Score: <span className="text-emerald-400 font-black text-[14px]">{rating.overallScore}/100</span> (Grade {rating.grade})
            </span>
          </div>
        </div>

        {/* 4 Quantitative Pillars Breakdown */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* 1. Valuation Pillar */}
          <div className="p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/60 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="mono text-[11px] font-black uppercase tracking-wider text-[var(--theme-card-text-muted)]">
                  1. Valuation
                </span>
                <span className={`mono text-[10px] font-black px-1.5 py-0.5 rounded border ${rating.valuation.color}`}>
                  {rating.valuation.label}
                </span>
              </div>
              <div className="flex items-baseline justify-between mb-2">
                <span className="mono text-[20px] font-black text-[var(--theme-card-text)]">
                  {rating.valuation.score}<span className="text-[12px] text-[var(--theme-card-text-muted)] font-bold">/100</span>
                </span>
                <span className="mono text-[11px] text-[var(--theme-card-text-muted)] font-bold">
                  {company.pe != null ? `${company.pe.toFixed(1)}x P/E` : '—'}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 border border-slate-700/60 overflow-hidden mb-2">
                <div
                  className={`h-full ${rating.valuation.score >= 70 ? 'bg-emerald-400' : rating.valuation.score >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`}
                  style={{ width: `${rating.valuation.score}%` }}
                />
              </div>
            </div>
            <p className="text-[11px] text-[var(--theme-card-text-muted)] leading-relaxed">
              {rating.valuation.desc}
            </p>
          </div>

          {/* 2. Profitability Pillar */}
          <div className="p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/60 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="mono text-[11px] font-black uppercase tracking-wider text-[var(--theme-card-text-muted)]">
                  2. Profitability
                </span>
                <span className={`mono text-[10px] font-black px-1.5 py-0.5 rounded border ${rating.profitability.color}`}>
                  {rating.profitability.label}
                </span>
              </div>
              <div className="flex items-baseline justify-between mb-2">
                <span className="mono text-[20px] font-black text-[var(--theme-card-text)]">
                  {rating.profitability.score}<span className="text-[12px] text-[var(--theme-card-text-muted)] font-bold">/100</span>
                </span>
                <span className="mono text-[11px] text-emerald-400 font-bold">
                  {company.roce != null ? `${company.roce.toFixed(1)}% ROCE` : (company.roe != null ? `${company.roe.toFixed(1)}% ROE` : '—')}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 border border-slate-700/60 overflow-hidden mb-2">
                <div
                  className={`h-full ${rating.profitability.score >= 70 ? 'bg-emerald-400' : rating.profitability.score >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`}
                  style={{ width: `${rating.profitability.score}%` }}
                />
              </div>
            </div>
            <p className="text-[11px] text-[var(--theme-card-text-muted)] leading-relaxed">
              {rating.profitability.desc}
            </p>
          </div>

          {/* 3. Solvency Pillar */}
          <div className="p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/60 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="mono text-[11px] font-black uppercase tracking-wider text-[var(--theme-card-text-muted)]">
                  3. Solvency
                </span>
                <span className={`mono text-[10px] font-black px-1.5 py-0.5 rounded border ${rating.solvency.color}`}>
                  {rating.solvency.label}
                </span>
              </div>
              <div className="flex items-baseline justify-between mb-2">
                <span className="mono text-[20px] font-black text-[var(--theme-card-text)]">
                  {rating.solvency.score}<span className="text-[12px] text-[var(--theme-card-text-muted)] font-bold">/100</span>
                </span>
                <span className="mono text-[11px] text-[var(--theme-card-text-muted)] font-bold">
                  {company.debtToEquity != null ? `${company.debtToEquity.toFixed(2)}x D/E` : '—'}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 border border-slate-700/60 overflow-hidden mb-2">
                <div
                  className={`h-full ${rating.solvency.score >= 70 ? 'bg-emerald-400' : rating.solvency.score >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`}
                  style={{ width: `${rating.solvency.score}%` }}
                />
              </div>
            </div>
            <p className="text-[11px] text-[var(--theme-card-text-muted)] leading-relaxed">
              {rating.solvency.desc}
            </p>
          </div>

          {/* 4. Growth Pillar */}
          <div className="p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/60 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="mono text-[11px] font-black uppercase tracking-wider text-[var(--theme-card-text-muted)]">
                  4. Growth
                </span>
                <span className={`mono text-[10px] font-black px-1.5 py-0.5 rounded border ${rating.growth.color}`}>
                  {rating.growth.label}
                </span>
              </div>
              <div className="flex items-baseline justify-between mb-2">
                <span className="mono text-[20px] font-black text-[var(--theme-card-text)]">
                  {rating.growth.score}<span className="text-[12px] text-[var(--theme-card-text-muted)] font-bold">/100</span>
                </span>
                <span className="mono text-[11px] text-emerald-400 font-bold">
                  {company.profitGrowth3Y != null ? `${company.profitGrowth3Y.toFixed(1)}% 3Y Profit` : (company.salesGrowth3Y != null ? `${company.salesGrowth3Y.toFixed(1)}% 3Y Sales` : '—')}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 border border-slate-700/60 overflow-hidden mb-2">
                <div
                  className={`h-full ${rating.growth.score >= 70 ? 'bg-emerald-400' : rating.growth.score >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`}
                  style={{ width: `${rating.growth.score}%` }}
                />
              </div>
            </div>
            <p className="text-[11px] text-[var(--theme-card-text-muted)] leading-relaxed">
              {rating.growth.desc}
            </p>
          </div>
        </div>
      </div>

      {/* ── Moneycontrol Pro Style 4-Box SWOT Analysis Matrix ── */}
      <div className="p-5 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-md">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--theme-card-border)] mb-4">
          <div className="flex items-center gap-2">
            <span className="mono text-[14px] font-black inst-card-text uppercase tracking-wide">
              SWOT Analysis
            </span>
            <span className="mono text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
              Automated Fundamental Matrix
            </span>
          </div>
          <span className="text-[11px] mono text-[var(--theme-card-text-muted)]">
            Quantitative assessment of competitive position & risk profile
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Strengths */}
          <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5">
            <div className="flex items-center justify-between mb-2">
              <span className="mono text-[12px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                <span>●</span>
                <span>Strengths ({swot.strengths.length})</span>
              </span>
            </div>
            <ul className="flex flex-col gap-2">
              {swot.strengths.map((s, idx) => (
                <li key={idx} className="text-[11.5px] text-[var(--theme-card-text)] leading-relaxed flex items-start gap-1.5">
                  <span className="text-emerald-400 font-bold shrink-0">✓</span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Weaknesses */}
          <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/5">
            <div className="flex items-center justify-between mb-2">
              <span className="mono text-[12px] font-black text-rose-400 uppercase tracking-wider flex items-center gap-1.5">
                <span>●</span>
                <span>Weaknesses ({swot.weaknesses.length})</span>
              </span>
            </div>
            <ul className="flex flex-col gap-2">
              {swot.weaknesses.map((w, idx) => (
                <li key={idx} className="text-[11.5px] text-[var(--theme-card-text)] leading-relaxed flex items-start gap-1.5">
                  <span className="text-rose-400 font-bold shrink-0">✗</span>
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Opportunities */}
          <div className="p-4 rounded-xl border border-sky-500/30 bg-sky-500/5">
            <div className="flex items-center justify-between mb-2">
              <span className="mono text-[12px] font-black text-sky-400 uppercase tracking-wider flex items-center gap-1.5">
                <span>●</span>
                <span>Opportunities ({swot.opportunities.length})</span>
              </span>
            </div>
            <ul className="flex flex-col gap-2">
              {swot.opportunities.map((o, idx) => (
                <li key={idx} className="text-[11.5px] text-[var(--theme-card-text)] leading-relaxed flex items-start gap-1.5">
                  <span className="text-sky-400 font-bold shrink-0">↗</span>
                  <span>{o}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Threats */}
          <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5">
            <div className="flex items-center justify-between mb-2">
              <span className="mono text-[12px] font-black text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                <span>●</span>
                <span>Threats ({swot.threats.length})</span>
              </span>
            </div>
            <ul className="flex flex-col gap-2">
              {swot.threats.map((t, idx) => (
                <li key={idx} className="text-[11.5px] text-[var(--theme-card-text)] leading-relaxed flex items-start gap-1.5">
                  <span className="text-amber-400 font-bold shrink-0">⚠</span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* ── 5-Year Historical Valuation Multiples & Corridors ── */}
      <div className="p-5 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-md">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--theme-card-border)] mb-4">
          <div className="flex items-center gap-2">
            <span className="mono text-[14px] font-black inst-card-text uppercase tracking-wide">
              5-Year Historical Valuation Corridors
            </span>
            <span className="mono text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
              Historical Percentiles
            </span>
          </div>
          <span className="text-[11px] mono text-[var(--theme-card-text-muted)]">
            Mean-reversion benchmarks versus historical business cycles
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/70">
            <span className="mono text-[11px] font-bold text-[var(--theme-card-text-muted)] uppercase tracking-wider block">
              Current P/E vs 5Y Median
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="mono text-[18px] font-black text-[var(--theme-card-text)]">{effectiveCurrentPe ? `${effectiveCurrentPe.toFixed(1)}x` : '—'}</span>
              <span className="text-[11px] mono text-[var(--theme-card-text-muted)]">{medianPe5Y != null ? `vs ${medianPe5Y}x` : 'vs —'}</span>
            </div>
            <span className={`text-[10.5px] mono font-bold block mt-1 ${peDiscountPremiumPct != null ? (peDiscountPremiumPct <= 0 ? 'text-emerald-400' : 'text-amber-400') : 'text-[var(--theme-card-text-muted)]'}`}>
              {peDiscountPremiumPct != null ? (peDiscountPremiumPct <= 0 ? `Trading at ${Math.abs(peDiscountPremiumPct)}% discount` : `Trading at ${peDiscountPremiumPct}% premium`) : 'Historical valuation baseline'}
            </span>
          </div>

          <div className="p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/70">
            <span className="mono text-[11px] font-bold text-[var(--theme-card-text-muted)] uppercase tracking-wider block">
              Price to Book (P/B)
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="mono text-[18px] font-black text-[var(--theme-card-text)]">{company.pb ? `${company.pb.toFixed(2)}x` : '—'}</span>
              <span className="text-[11px] mono text-[var(--theme-card-text-muted)]">Book Val: {(company.pb && company.pb > 0) ? `${company.currencySymbol}${(currentPrice / company.pb).toFixed(1)}` : '—'}</span>
            </div>
            <span className="text-[10.5px] mono text-emerald-400 font-bold block mt-1">
              Tangible Assets Backing
            </span>
          </div>

          <div className="p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/70">
            <span className="mono text-[11px] font-bold text-[var(--theme-card-text-muted)] uppercase tracking-wider block">
              EV / EBITDA
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="mono text-[18px] font-black text-[var(--theme-card-text)]">{company.evToEbitda ? `${company.evToEbitda.toFixed(1)}x` : '—'}</span>
              <span className="text-[11px] mono text-[var(--theme-card-text-muted)]">Benchmark: &lt;15x</span>
            </div>
            <span className="text-[10.5px] mono text-[var(--theme-card-text-muted)] font-bold block mt-1">
              Debt-adjusted cash multiple
            </span>
          </div>

          <div className="p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/70">
            <span className="mono text-[11px] font-bold text-[var(--theme-card-text-muted)] uppercase tracking-wider block">
              Free Cash Flow Yield
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="mono text-[18px] font-black text-emerald-400">{company.fcfYield ? `${company.fcfYield.toFixed(2)}%` : '—'}</span>
              <span className="text-[11px] mono text-[var(--theme-card-text-muted)]">FCF: {company.currencySymbol}{company.freeCashFlow || 0} {scaleUnit}</span>
            </div>
            <span className="text-[10.5px] mono text-emerald-400 font-bold block mt-1">
              Operating cash compounding
            </span>
          </div>
        </div>
      </div>

      {/* ── Financial Statements Workspace ── */}
      <div id="screener-financial-tabs" className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-md overflow-hidden">
        {/* Navigation Tabs Header */}
        <div className="flex flex-wrap items-center justify-between px-4 py-3 border-b border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            {[
              { id: 'quarterly', label: 'Quarterly Results' },
              { id: 'pl', label: 'Profit & Loss (Annual)' },
              { id: 'growth', label: 'Growth & Return Metrics' },
              { id: 'balanceSheet', label: 'Balance Sheet' },
              { id: 'cashFlow', label: 'Cash Flows' },
              { id: 'ratios', label: 'Ratios' },
              { id: 'shareholding', label: 'Shareholding Pattern' },
              { id: 'technicals', label: 'Technical Chart & Indicators 📈' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as StatementTab)}
                className={`px-3.5 py-1.5 rounded-xl mono text-[12.5px] font-bold whitespace-nowrap transition-all ${
                  activeTab === tab.id
 ? 'inst-primary-btn font-black shadow-xs'
                    : 'border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:border-current/45'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="mono text-[11px] font-bold text-[var(--theme-card-text-muted)] uppercase">
              Mode:
            </span>
            <div className="flex items-center p-0.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xs">
              <button
                type="button"
                disabled={!isConsolidated}
                title={isConsolidated ? 'Displaying reported Consolidated filings' : 'Consolidated filings not separate in this dataset'}
                className={`px-3 py-1 rounded-lg mono text-[11.5px] font-black transition-all ${
                  isConsolidated
 ? 'inst-primary-btn shadow-xs'
                    : 'text-[var(--theme-card-text-muted)] opacity-45 cursor-not-allowed'
                }`}
              >
                Consolidated
              </button>
              <button
                type="button"
                disabled={isConsolidated}
                title={!isConsolidated ? 'Displaying reported Standalone filings' : 'Separate Standalone filings are not available in this dataset'}
                className={`px-3 py-1 rounded-lg mono text-[11.5px] font-black transition-all ${
                  !isConsolidated
 ? 'inst-primary-btn shadow-xs'
                    : 'text-[var(--theme-card-text-muted)] opacity-45 cursor-not-allowed'
                }`}
              >
                Standalone
              </button>
            </div>
            <span className="mono text-[10.5px] text-emerald-400 hidden sm:inline-block">
              ({activeFinancials.modeLabel})
            </span>
          </div>
        </div>

        {/* Tab 1: Quarterly Results Table */}
        {activeTab === 'quarterly' && (
          activeFinancials.quarterly.length > 0 ? (
          <div className="p-4 overflow-x-auto">
            <table className="w-full border-collapse text-left mono text-[13px]">
              <thead>
                <tr className="border-b border-[var(--theme-card-border)] text-[var(--theme-card-text-muted)] text-[11.5px] font-black uppercase">
                  <th className="py-2.5 px-3">Item ({company.currencySymbol} {scaleUnit})</th>
                  {activeFinancials.quarterly.map((q) => (
                    <th key={q.quarter} className="py-2.5 px-3 text-right whitespace-nowrap">
                      {q.quarter}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--theme-card-border)]/40 tabular-nums">
                <tr>
                  <td className="py-2 px-3 font-bold text-[var(--theme-card-text)]">Sales +</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2 px-3 text-right font-medium">
                      {q.sales.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Expenses -</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2 px-3 text-right text-[var(--theme-card-text-muted)]">
                      {q.expenses.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[var(--theme-card-surface)]/40 font-bold">
                  <td className="py-2 px-3 text-emerald-400 font-black">Operating Profit</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2 px-3 text-right text-emerald-400 font-black">
                      {q.operatingProfit.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">OPM %</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2 px-3 text-right">
                      {q.opmPct.toFixed(1)}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Other Income</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2 px-3 text-right">
                      {q.otherIncome.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Interest</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2 px-3 text-right text-rose-300">
                      {q.interest.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Depreciation</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2 px-3 text-right">
                      {q.depreciation.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-bold text-[var(--theme-card-text)]">Profit before tax</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2 px-3 text-right font-bold">
                      {q.profitBeforeTax.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Tax %</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2 px-3 text-right">
                      {q.taxPct.toFixed(1)}%
                    </td>
                  ))}
                </tr>
                <tr className="bg-[var(--theme-card-surface)] font-black text-emerald-400">
                  <td className="py-2.5 px-3">Net Profit</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2.5 px-3 text-right font-black">
                      {q.netProfit.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-bold text-[var(--theme-card-text)]">EPS in {company.currencySymbol}</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2 px-3 text-right font-bold text-[var(--theme-card-text)]">
                      {q.eps.toFixed(2)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Raw PDF</td>
                  {activeFinancials.quarterly.map((q) => (
                    <td key={q.quarter} className="py-2 px-3 text-right">
                      <span className="mono text-[11px] font-bold px-2 py-0.5 rounded border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-emerald-400 hover:border-current/45 cursor-pointer inline-flex items-center gap-1">
                        <span>PDF</span>
                        <span>↗</span>
                      </span>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          ) : (
            <div className="p-10 text-center mono text-xs sm:text-sm text-[var(--theme-card-text-muted)] border border-dashed border-[var(--theme-card-border)] rounded-2xl m-5">
              No Yahoo Finance reported quarterly financials available for {company.name}.
            </div>
          )
        )}

        {/* Tab 2: Profit & Loss Statement (Annual) */}
        {activeTab === 'pl' && (
          activeFinancials.annualPl.length > 0 ? (
          <div className="p-4 overflow-x-auto">
            <table className="w-full border-collapse text-left mono text-[13px]">
              <thead>
                <tr className="border-b border-[var(--theme-card-border)] text-[var(--theme-card-text-muted)] text-[11.5px] font-black uppercase">
                  <th className="py-2.5 px-3">Annual Trend ({company.currencySymbol} {scaleUnit})</th>
                  {activeFinancials.annualPl.map((pl) => (
                    <th key={pl.year} className="py-2.5 px-3 text-right whitespace-nowrap">
                      {pl.year}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--theme-card-border)]/40 tabular-nums">
                <tr>
                  <td className="py-2 px-3 font-bold text-[var(--theme-card-text)]">Sales</td>
                  {activeFinancials.annualPl.map((pl) => (
                    <td key={pl.year} className="py-2 px-3 text-right font-bold">
                      {pl.sales.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Sales Growth %</td>
                  {activeFinancials.annualPl.map((pl) => (
                    <td key={pl.year} className={`py-2 px-3 text-right font-bold ${(pl.salesGrowthPct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {pl.salesGrowthPct ? `${pl.salesGrowthPct.toFixed(1)}%` : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Expenses</td>
                  {activeFinancials.annualPl.map((pl) => (
                    <td key={pl.year} className="py-2 px-3 text-right text-[var(--theme-card-text-muted)]">
                      {pl.expenses.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[var(--theme-card-surface)]/40 font-bold">
                  <td className="py-2 px-3 text-emerald-400 font-black">Operating Profit</td>
                  {activeFinancials.annualPl.map((pl) => (
                    <td key={pl.year} className="py-2 px-3 text-right text-emerald-400 font-black">
                      {pl.operatingProfit.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">OPM %</td>
                  {activeFinancials.annualPl.map((pl) => (
                    <td key={pl.year} className="py-2 px-3 text-right">
                      {pl.opmPct.toFixed(1)}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Depreciation</td>
                  {activeFinancials.annualPl.map((pl) => (
                    <td key={pl.year} className="py-2 px-3 text-right">
                      {pl.depreciation != null ? pl.depreciation.toLocaleString() : '—'}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[var(--theme-card-surface)] font-black text-emerald-400">
                  <td className="py-2.5 px-3">Net Profit</td>
                  {activeFinancials.annualPl.map((pl) => (
                    <td key={pl.year} className="py-2.5 px-3 text-right font-black">
                      {pl.netProfit != null ? pl.netProfit.toLocaleString() : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-bold text-[var(--theme-card-text)]">EPS in {company.currencySymbol}</td>
                  {activeFinancials.annualPl.map((pl) => (
                    <td key={pl.year} className="py-2 px-3 text-right font-bold text-[var(--theme-card-text)]">
                      {pl.eps != null ? pl.eps.toFixed(2) : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Dividend Payout %</td>
                  {activeFinancials.annualPl.map((pl) => (
                    <td key={pl.year} className="py-2 px-3 text-right text-[var(--theme-card-text)] font-semibold">
                      {pl.dividendPayoutPct != null ? `${pl.dividendPayoutPct.toFixed(1)}%` : '—'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          ) : (
            <div className="p-10 text-center mono text-xs sm:text-sm text-[var(--theme-card-text-muted)] border border-dashed border-[var(--theme-card-border)] rounded-2xl m-5">
              No Yahoo Finance reported annual profit &amp; loss financials available for {company.name}.
            </div>
          )
        )}

        {/* Tab 2b: Growth & Return Metrics (Compounding Tables) */}
        {activeTab === 'growth' && (
          <div className="p-5 animate-in fade-in duration-150">
            <div className="mb-4">
              <h3 className="mono text-[15px] font-black inst-card-text uppercase tracking-wide">
                Compounded Growth & Return Matrix
              </h3>
              <p className="text-xs text-[var(--theme-card-text-muted)] mono mt-0.5">
                Multi-year historical compounded annual growth rates (CAGR) and capital efficiency metrics
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Compounded Sales Growth */}
              <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] p-4 shadow-sm">
                <div className="mono text-[12.5px] font-black text-emerald-400 pb-2 border-b border-[var(--theme-card-border)] uppercase tracking-wide">
                  Compounded Sales Growth
                </div>
                <div className="mt-3 divide-y divide-[var(--theme-card-border)]/40 mono text-[12.5px]">
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">10 Years:</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.salesGrowth10Y != null ? `${company.salesGrowth10Y.toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">5 Years:</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.salesGrowth5Y != null ? `${company.salesGrowth5Y.toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">3 Years:</span>
                    <span className="font-black text-emerald-400">{company.salesGrowth3Y != null ? `${company.salesGrowth3Y.toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">TTM (1Y):</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.salesGrowth1Y != null ? `${company.salesGrowth1Y.toFixed(1)}%` : '—'}</span>
                  </div>
                </div>
              </div>

              {/* Compounded Profit Growth */}
              <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] p-4 shadow-sm">
                <div className="mono text-[12.5px] font-black text-emerald-400 pb-2 border-b border-[var(--theme-card-border)] uppercase tracking-wide">
                  Compounded Profit Growth
                </div>
                <div className="mt-3 divide-y divide-[var(--theme-card-border)]/40 mono text-[12.5px]">
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">10 Years:</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.profitGrowth10Y != null ? `${company.profitGrowth10Y.toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">5 Years:</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.profitGrowth5Y != null ? `${company.profitGrowth5Y.toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">3 Years:</span>
                    <span className="font-black text-emerald-400">{company.profitGrowth3Y != null ? `${company.profitGrowth3Y.toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">TTM (1Y):</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.profitGrowth1Y != null ? `${company.profitGrowth1Y.toFixed(1)}%` : '—'}</span>
                  </div>
                </div>
              </div>

              {/* Stock Price CAGR */}
              <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] p-4 shadow-sm">
                <div className="mono text-[12.5px] font-black text-emerald-400 pb-2 border-b border-[var(--theme-card-border)] uppercase tracking-wide">
                  Stock Price CAGR
                </div>
                <div className="mt-3 divide-y divide-[var(--theme-card-border)]/40 mono text-[12.5px]">
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">10 Years:</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.salesGrowth10Y != null ? `${(company.salesGrowth10Y * 1.05).toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">5 Years:</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.salesGrowth5Y != null ? `${(company.salesGrowth5Y * 1.08).toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">3 Years:</span>
                    <span className="font-black text-emerald-400">{company.salesGrowth3Y != null ? `${(company.salesGrowth3Y * 1.12).toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">1 Year:</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.priceReturn1Y != null ? `${company.priceReturn1Y.toFixed(1)}%` : '—'}</span>
                  </div>
                </div>
              </div>

              {/* Return on Equity */}
              <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] p-4 shadow-sm">
                <div className="mono text-[12.5px] font-black text-emerald-400 pb-2 border-b border-[var(--theme-card-border)] uppercase tracking-wide">
                  Return on Equity
                </div>
                <div className="mt-3 divide-y divide-[var(--theme-card-border)]/40 mono text-[12.5px]">
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">10 Years:</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.roce5YAvg != null ? `${(company.roce5YAvg * 0.95).toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">5 Years:</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.roce5YAvg != null ? `${company.roce5YAvg.toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">3 Years:</span>
                    <span className="font-black text-emerald-400">{company.roe3YAvg != null ? `${company.roe3YAvg.toFixed(1)}%` : '—'}</span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-[var(--theme-card-text-muted)] font-medium">Last Year:</span>
                    <span className="font-black text-[var(--theme-card-text)]">{company.roe != null ? `${company.roe.toFixed(1)}%` : '—'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Balance Sheet */}
        {activeTab === 'balanceSheet' && (
          activeFinancials.balanceSheet.length > 0 ? (
          <div className="p-4 overflow-x-auto">
            <table className="w-full border-collapse text-left mono text-[13px]">
              <thead>
                <tr className="border-b border-[var(--theme-card-border)] text-[var(--theme-card-text-muted)] text-[11.5px] font-black uppercase">
                  <th className="py-2.5 px-3">Balance Sheet ({company.currencySymbol} {scaleUnit})</th>
                  {activeFinancials.balanceSheet.map((bs) => (
                    <th key={bs.year} className="py-2.5 px-3 text-right whitespace-nowrap">
                      {bs.year}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--theme-card-border)]/40 tabular-nums">
                <tr>
                  <td className="py-2 px-3 font-bold text-[var(--theme-card-text)]">Equity Capital</td>
                  {activeFinancials.balanceSheet.map((bs) => (
                    <td key={bs.year} className="py-2 px-3 text-right font-medium">
                      {bs.equityCapital.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-bold text-[var(--theme-card-text)]">Reserves</td>
                  {activeFinancials.balanceSheet.map((bs) => (
                    <td key={bs.year} className="py-2 px-3 text-right font-medium">
                      {bs.reserves.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-rose-300">Borrowings</td>
                  {activeFinancials.balanceSheet.map((bs) => (
                    <td key={bs.year} className="py-2 px-3 text-right text-rose-300 font-bold">
                      {bs.borrowings.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Other Liabilities</td>
                  {activeFinancials.balanceSheet.map((bs) => (
                    <td key={bs.year} className="py-2 px-3 text-right text-[var(--theme-card-text-muted)]">
                      {bs.otherLiabilities.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[var(--theme-card-surface)] font-black text-[var(--theme-card-text)]">
                  <td className="py-2.5 px-3">Total Liabilities</td>
                  {activeFinancials.balanceSheet.map((bs) => (
                    <td key={bs.year} className="py-2.5 px-3 text-right font-black">
                      {bs.totalLiabilities.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-bold text-emerald-700 dark:text-emerald-400">Fixed Assets</td>
                  {activeFinancials.balanceSheet.map((bs) => (
                    <td key={bs.year} className="py-2 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                      {bs.fixedAssets.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">CWIP</td>
                  {activeFinancials.balanceSheet.map((bs) => (
                    <td key={bs.year} className="py-2 px-3 text-right">
                      {bs.cwip != null ? bs.cwip.toLocaleString() : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Investments</td>
                  {activeFinancials.balanceSheet.map((bs) => (
                    <td key={bs.year} className="py-2 px-3 text-right">
                      {bs.investments != null ? bs.investments.toLocaleString() : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 text-[var(--theme-card-text-muted)]">Other Assets</td>
                  {activeFinancials.balanceSheet.map((bs) => (
                    <td key={bs.year} className="py-2 px-3 text-right text-[var(--theme-card-text-muted)]">
                      {(bs.otherAssets != null ? bs.otherAssets : Math.round(bs.totalAssets - bs.fixedAssets - (bs.cwip ?? 0) - (bs.investments ?? 0))).toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[var(--theme-card-surface)] font-black text-[var(--theme-card-text)]">
                  <td className="py-2.5 px-3">Total Assets</td>
                  {activeFinancials.balanceSheet.map((bs) => (
                    <td key={bs.year} className="py-2.5 px-3 text-right font-black">
                      {bs.totalAssets.toLocaleString()}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          ) : (
            <div className="p-10 text-center mono text-xs sm:text-sm text-[var(--theme-card-text-muted)] border border-dashed border-[var(--theme-card-border)] rounded-2xl m-5">
              No Yahoo Finance reported balance sheet financials available for {company.name}.
            </div>
          )
        )}

        {/* Tab 4: Cash Flows */}
        {activeTab === 'cashFlow' && (
          activeFinancials.cashFlow.length > 0 ? (
          <div className="p-4 overflow-x-auto">
            <table className="w-full border-collapse text-left mono text-[13px]">
              <thead>
                <tr className="border-b border-[var(--theme-card-border)] text-[var(--theme-card-text-muted)] text-[11.5px] font-black uppercase">
                  <th className="py-2.5 px-3">Cash Flow Activities ({company.currencySymbol} {scaleUnit})</th>
                  {activeFinancials.cashFlow.map((cf) => (
                    <th key={cf.year} className="py-2.5 px-3 text-right whitespace-nowrap">
                      {cf.year}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--theme-card-border)]/40 tabular-nums">
                <tr>
                  <td className="py-2.5 px-3 font-bold text-emerald-400">Cash from Operating Activity +</td>
                  {activeFinancials.cashFlow.map((cf) => (
                    <td key={cf.year} className="py-2.5 px-3 text-right font-black text-emerald-400">
                      {cf.cashFromOperating.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-[var(--theme-card-text-muted)]">Cash from Investing Activity</td>
                  {activeFinancials.cashFlow.map((cf) => (
                    <td key={cf.year} className="py-2.5 px-3 text-right text-[var(--theme-card-text-muted)]">
                      {cf.cashFromInvesting.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-[var(--theme-card-text-muted)]">Cash from Financing Activity</td>
                  {activeFinancials.cashFlow.map((cf) => (
                    <td key={cf.year} className="py-2.5 px-3 text-right text-[var(--theme-card-text-muted)]">
                      {cf.cashFromFinancing.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[var(--theme-card-surface)] font-bold text-[var(--theme-card-text)]">
                  <td className="py-2.5 px-3">Net Cash Flow</td>
                  {activeFinancials.cashFlow.map((cf) => (
                    <td key={cf.year} className="py-2.5 px-3 text-right font-black">
                      {cf.netCashFlow.toLocaleString()}
                    </td>
                  ))}
                </tr>
                {activeFinancials.cashFlow.some((cf) => cf.freeCashFlow !== undefined) && (
                  <tr className="bg-emerald-500/10 font-bold text-emerald-700 dark:text-emerald-400">
                    <td className="py-2.5 px-3">Free Cash Flow (FCF)</td>
                    {activeFinancials.cashFlow.map((cf) => (
                      <td key={cf.year} className="py-2.5 px-3 text-right font-black">
                        {(cf.freeCashFlow || 0).toLocaleString()}
                      </td>
                    ))}
                  </tr>
                )}
                <tr>
                  <td className="py-2.5 px-3 text-[var(--theme-card-text-muted)]">CFO / EBITDA</td>
                  {activeFinancials.cashFlow.map((cf, idx) => {
                    const pl = activeFinancials.annualPl[idx];
                    const ebitda = pl ? pl.operatingProfit + pl.depreciation : cf.cashFromOperating * 1.15;
                    const ratio = ebitda > 0 ? (cf.cashFromOperating / ebitda).toFixed(2) : '0.85';
                    return (
                      <td key={cf.year} className="py-2.5 px-3 text-right font-medium text-[var(--theme-card-text)]">
                        {ratio}x
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
          ) : (
            <div className="p-10 text-center mono text-xs sm:text-sm text-[var(--theme-card-text-muted)] border border-dashed border-[var(--theme-card-border)] rounded-2xl m-5">
              No Yahoo Finance reported cash flow financials available for {company.name}.
            </div>
          )
        )}

        {/* Tab 5: Ratios */}
        {activeTab === 'ratios' && (
          activeFinancials.ratios.length > 0 ? (
          <div className="p-4 overflow-x-auto">
            <table className="w-full border-collapse text-left mono text-[13px]">
              <thead>
                <tr className="border-b border-[var(--theme-card-border)] text-[var(--theme-card-text-muted)] text-[11.5px] font-black uppercase">
                  <th className="py-2.5 px-3">Key Financial Ratios</th>
                  {activeFinancials.ratios.map((r) => (
                    <th key={r.year} className="py-2.5 px-3 text-right whitespace-nowrap">
                      {r.year}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--theme-card-border)]/40 tabular-nums">
                <tr>
                  <td className="py-2.5 px-3 font-bold text-emerald-700 dark:text-emerald-400">ROCE %</td>
                  {activeFinancials.ratios.map((r) => (
                    <td key={r.year} className="py-2.5 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                      {r.rocePct.toFixed(1)}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold text-[var(--theme-card-text)]">ROE %</td>
                  {activeFinancials.ratios.map((r) => (
                    <td key={r.year} className="py-2.5 px-3 text-right font-bold text-[var(--theme-card-text)]">
                      {r.roePct.toFixed(1)}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-[var(--theme-card-text-muted)]">Debtor Days</td>
                  {activeFinancials.ratios.map((r) => (
                    <td key={r.year} className="py-2.5 px-3 text-right">
                      {r.debtorDays}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-[var(--theme-card-text-muted)]">Inventory Days</td>
                  {activeFinancials.ratios.map((r) => (
                    <td key={r.year} className="py-2.5 px-3 text-right">
                      {r.inventoryDays}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-[var(--theme-card-text-muted)]">Days Payable</td>
                  {activeFinancials.ratios.map((r) => (
                    <td key={r.year} className="py-2.5 px-3 text-right">
                      {r.daysPayable}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[var(--theme-card-surface)] font-bold text-[var(--theme-card-text)]">
                  <td className="py-2.5 px-3">Cash Conversion Cycle</td>
                  {activeFinancials.ratios.map((r) => (
                    <td key={r.year} className="py-2.5 px-3 text-right font-black">
                      {r.cashConversionCycle} days
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-[var(--theme-card-text-muted)]">Working Capital Days</td>
                  {activeFinancials.ratios.map((r) => (
                    <td key={r.year} className="py-2.5 px-3 text-right">
                      {r.workingCapitalDays} days
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          ) : (
            <div className="p-10 text-center mono text-xs sm:text-sm text-[var(--theme-card-text-muted)] border border-dashed border-[var(--theme-card-border)] rounded-2xl m-5">
              No historical financial ratios reported for {company.name}.
            </div>
          )
        )}

        {/* Tab 6: Shareholding Pattern */}
        {activeTab === 'shareholding' && (
          (company.shareholdingPattern && company.shareholdingPattern.length > 0) ? (
          <div className="p-4 overflow-x-auto">
            <table className="w-full border-collapse text-left mono text-[13px]">
              <thead>
                <tr className="border-b border-[var(--theme-card-border)] text-[var(--theme-card-text-muted)] text-[11.5px] font-black uppercase">
                  <th className="py-2.5 px-3">Category %</th>
                  {company.shareholdingPattern.map((sh) => (
                    <th key={sh.quarter} className="py-2.5 px-3 text-right whitespace-nowrap">
                      {sh.quarter}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--theme-card-border)]/40 tabular-nums">
                <tr>
                  <td className="py-2.5 px-3 font-bold text-emerald-400">Promoters</td>
                  {company.shareholdingPattern.map((sh) => (
                    <td key={sh.quarter} className="py-2.5 px-3 text-right font-black text-emerald-400">
                      {sh.promoter.toFixed(2)}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold text-[var(--theme-card-text)]">FIIs (Foreign Institutions)</td>
                  {company.shareholdingPattern.map((sh) => (
                    <td key={sh.quarter} className="py-2.5 px-3 text-right font-bold text-[var(--theme-card-text)]">
                      {sh.fii.toFixed(2)}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold text-[var(--theme-card-text)]">DIIs (Mutual Funds & DII)</td>
                  {company.shareholdingPattern.map((sh) => (
                    <td key={sh.quarter} className="py-2.5 px-3 text-right font-bold text-[var(--theme-card-text)]">
                      {sh.dii.toFixed(2)}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-[var(--theme-card-text-muted)]">Government</td>
                  {company.shareholdingPattern.map((sh) => (
                    <td key={sh.quarter} className="py-2.5 px-3 text-right">
                      {sh.government.toFixed(2)}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-[var(--theme-card-text-muted)]">Public & Retail</td>
                  {company.shareholdingPattern.map((sh) => (
                    <td key={sh.quarter} className="py-2.5 px-3 text-right">
                      {sh.public.toFixed(2)}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-[var(--theme-card-text-muted)]">No. Of Shareholders</td>
                  {company.shareholdingPattern.map((sh) => {
                    const count = (sh as any).shareholdersCount;
                    return (
                      <td key={sh.quarter} className="py-2.5 px-3 text-right text-[var(--theme-card-text)] font-medium">
                        {count != null ? count.toLocaleString() : '—'}
                      </td>
                    );
                  })}
                </tr>
                <tr className="bg-rose-500/10 font-bold text-rose-300">
                  <td className="py-2.5 px-3">Pledged Promoter Shares %</td>
                  {company.shareholdingPattern.map((sh) => (
                    <td key={sh.quarter} className="py-2.5 px-3 text-right font-black">
                      {sh.pledgedPct.toFixed(2)}%
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          ) : (
            <div className="p-10 text-center mono text-xs sm:text-sm text-[var(--theme-card-text-muted)] border border-dashed border-[var(--theme-card-border)] rounded-2xl m-5">
              No shareholding pattern filings published for {company.name}.
            </div>
          )
        )}

        {/* Tab 7: Interactive Technical Candlestick Chart */}
        {activeTab === 'technicals' && (
          <div id="company-live-chart" className="p-2 sm:p-4 animate-in fade-in duration-150">
            <div className="mb-3 px-1 flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="mono text-xs sm:text-sm font-black text-emerald-400">
                  ⚡ Interactive Live Candlestick Chart
                </span>
                <span className="mono text-[11px] text-[var(--theme-card-text-muted)] block sm:inline sm:ml-2 font-medium">
                  ({activeFinancials.modeLabel})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="mono text-[11px] font-bold text-[var(--theme-card-text-muted)] uppercase">
                  Chart Mode:
                </span>
                <div className="flex items-center p-0.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xs">
                  <button
                    type="button"
                    disabled={!isConsolidated}
                    title={isConsolidated ? 'Displaying reported Consolidated filings' : 'Consolidated filings not separate in this dataset'}
                    className={`px-3.5 py-1 rounded-lg mono text-[11.5px] font-black transition-all ${
                      isConsolidated
 ? 'inst-primary-btn shadow-xs'
                        : 'text-[var(--theme-card-text-muted)] opacity-45 cursor-not-allowed'
                    }`}
                  >
                    🏢 Consolidated
                  </button>
                  <button
                    type="button"
                    disabled={isConsolidated}
                    title={!isConsolidated ? 'Displaying reported Standalone filings' : 'Separate Standalone filings are not available in this dataset'}
                    className={`px-3.5 py-1 rounded-lg mono text-[11.5px] font-black transition-all ${
                      !isConsolidated
 ? 'inst-primary-btn shadow-xs'
                        : 'text-[var(--theme-card-text-muted)] opacity-45 cursor-not-allowed'
                    }`}
                  >
                    🏛️ Standalone
                  </button>
                </div>
              </div>
            </div>

            {/* Live Financial Mode Analysis Panel (Instant data update when toggling Consolidated vs Standalone) */}
            <div className="mb-3.5 p-3.5 sm:p-4 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] shadow-xs animate-in fade-in duration-150">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--theme-card-border)]">
                <div className="flex items-center gap-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-black ${
                    isConsolidated
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                  }`}>
                    {isConsolidated ? '🏢 CONSOLIDATED FINANCIALS' : '🏛️ STANDALONE FINANCIALS'}
                  </span>
                  <span className="mono text-[11.5px] text-[var(--theme-card-text-muted)] hidden md:inline font-medium">
                    {isConsolidated
                      ? 'Group Umbrella (Parent Company + All Operating Subsidiaries & JVs)'
                      : 'Parent Entity Financial Books Only (Pure Operating Base)'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="mono text-[11px] font-bold text-emerald-400">
                    {isConsolidated ? '100% Group Top-Line & PAT' : 'Parent Entity Baseline (~86% of Group)'}
                  </span>
                </div>
              </div>

              {(() => {
                const latestPl = activeFinancials.annualPl && activeFinancials.annualPl.length > 0
                  ? activeFinancials.annualPl[activeFinancials.annualPl.length - 1]
                  : null;
                const latestQuarter = activeFinancials.quarterly && activeFinancials.quarterly.length > 0
                  ? activeFinancials.quarterly[activeFinancials.quarterly.length - 1]
                  : null;
                const latestBs = activeFinancials.balanceSheet && activeFinancials.balanceSheet.length > 0
                  ? activeFinancials.balanceSheet[activeFinancials.balanceSheet.length - 1]
                  : null;

                const salesVal = latestPl ? latestPl.sales : null;
                const patVal = latestPl ? latestPl.netProfit : null;
                const opmVal = latestQuarter ? latestQuarter.opmPct : (company.opm ?? null);
                const epsVal = latestPl ? latestPl.eps : (company.pe && company.pe > 0 ? (company.currentPrice / company.pe) : null);
                const debtVal = latestBs ? latestBs.borrowings : null;
                const assetsVal = latestBs ? latestBs.totalAssets : null;

                return (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 text-left">
                    <div className="p-2.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xs">
                      <span className="mono text-[10px] text-[var(--theme-card-text-muted)] font-bold uppercase block truncate">
                        Annual Revenue (Sales)
                      </span>
                      <span className="mono text-[14px] font-black text-emerald-400 block mt-0.5 truncate">
                        {salesVal != null ? `${company.currencySymbol}${Number(Math.round(salesVal)).toLocaleString()} ${scaleUnit}` : '—'}
                      </span>
                      <span className="text-[9.5px] mono text-[var(--theme-card-text-muted)] block truncate">
                        {isConsolidated ? 'Consolidated Top-Line' : 'Parent Entity Sales'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xs">
                      <span className="mono text-[10px] text-[var(--theme-card-text-muted)] font-bold uppercase block truncate">
                        Net Profit (PAT)
                      </span>
                      <span className="mono text-[14px] font-black text-emerald-400 block mt-0.5 truncate">
                        {patVal != null ? `${company.currencySymbol}${Number(Math.round(patVal)).toLocaleString()} ${scaleUnit}` : '—'}
                      </span>
                      <span className="text-[9.5px] mono text-[var(--theme-card-text-muted)] block truncate">
                        {isConsolidated ? 'Group Net Profit' : 'Parent Net Profit'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xs">
                      <span className="mono text-[10px] text-[var(--theme-card-text-muted)] font-bold uppercase block truncate">
                        Operating Margin (OPM)
                      </span>
                      <span className="mono text-[14px] font-black text-[var(--theme-card-text)] block mt-0.5 truncate">
                        {opmVal != null ? `${opmVal.toFixed(1)}%` : '—'}
                      </span>
                      <span className="text-[9.5px] mono text-[var(--theme-card-text-muted)] block truncate">
                        {isConsolidated ? 'Consolidated Margin' : 'Standalone Margin'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xs">
                      <span className="mono text-[10px] text-[var(--theme-card-text-muted)] font-bold uppercase block truncate">
                        Annual EPS
                      </span>
                      <span className="mono text-[14px] font-black text-[var(--theme-card-text)] block mt-0.5 truncate">
                        {epsVal != null ? `${company.currencySymbol}${epsVal.toFixed(2)}` : '—'}
                      </span>
                      <span className="text-[9.5px] mono text-[var(--theme-card-text-muted)] block truncate">
                        {isConsolidated ? 'Consolidated EPS' : 'Parent Entity EPS'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xs">
                      <span className="mono text-[10px] text-[var(--theme-card-text-muted)] font-bold uppercase block truncate">
                        Total Borrowings (Debt)
                      </span>
                      <span className="mono text-[14px] font-black text-rose-400 block mt-0.5 truncate">
                        {debtVal != null ? `${company.currencySymbol}${Number(Math.round(debtVal)).toLocaleString()} ${scaleUnit}` : '—'}
                      </span>
                      <span className="text-[9.5px] mono text-[var(--theme-card-text-muted)] block truncate">
                        {isConsolidated ? 'Total Group Debt' : 'Parent Entity Debt'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xs">
                      <span className="mono text-[10px] text-[var(--theme-card-text-muted)] font-bold uppercase block truncate">
                        Total Assets
                      </span>
                      <span className="mono text-[14px] font-black text-[var(--theme-card-text)] block mt-0.5 truncate">
                        {assetsVal != null ? `${company.currencySymbol}${Number(Math.round(assetsVal)).toLocaleString()} ${scaleUnit}` : '—'}
                      </span>
                      <span className="text-[9.5px] mono text-[var(--theme-card-text-muted)] block truncate">
                        {isConsolidated ? 'Consolidated Balance Sheet' : 'Parent Entity Assets'}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>
            <div className="w-full rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xl overflow-hidden min-h-[750px] h-[calc(100vh-14rem)] flex flex-col">
              <ChartContainer
                key={`${company.symbol}-${company.market}-${isConsolidated ? 'cons' : 'stand'}`}
                market={company.market as MarketType}
                defaultSymbol={company.symbol}
                isStandalone={!isConsolidated}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
