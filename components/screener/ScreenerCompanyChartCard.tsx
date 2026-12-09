'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Candle } from '@/lib/types';
import { calculateSMA } from '@/lib/indicators';
import type { AnnualPL, BalanceSheetYear, HistoricalRatiosYear } from '@/lib/screener/types';

interface ScreenerCompanyChartCardProps {
  symbol: string;
  name: string;
  exchange: string;
  market: string;
  currencySymbol: string;
  currentPrice: number;
  high52W: number;
  low52W: number;
  pe: number | null;
  roce?: number | null;
  roe?: number | null;
  debtToEquity?: number | null;
  historicalRatios?: HistoricalRatiosYear[];
  balanceSheet?: BalanceSheetYear[];
  annualProfitLoss?: AnnualPL[];
  onOpenAlerts?: () => void;
}

type RangeKey = '1M' | '6M' | '1Yr' | '3Yr' | '5Yr' | '10Yr' | 'Max';
type MetricMode = 'PRICE' | 'ROCE' | 'ROE' | 'PE' | 'DEBT_EQ';

function parseFiscalYearMs(label: string): number | null {
  const s = String(label || '').trim();
  const months: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  };
  const m = s.match(/^([A-Za-z]{3})\s+(\d{4})$/);
  if (m) {
    const mon = months[m[1].toLowerCase()];
    const yr = Number(m[2]);
    if (mon !== undefined && Number.isFinite(yr)) {
      return Date.UTC(yr, mon + 1, 0);
    }
  }
  const yrOnly = s.match(/(\d{4})/);
  if (yrOnly) return Date.UTC(Number(yrOnly[1]), 2, 31);
  return null;
}

const RANGE_BARS: Record<RangeKey, number> = {
  '1M': 22,
  '6M': 130,
  '1Yr': 252,
  '3Yr': 756,
  '5Yr': 1260,
  '10Yr': 2520,
  'Max': 3000,
};

export function ScreenerCompanyChartCard({
  symbol,
  name,
  exchange,
  market,
  currencySymbol,
  currentPrice,
  high52W,
  low52W,
  pe,
  roce = null,
  roe = null,
  debtToEquity = null,
  historicalRatios = [],
  balanceSheet = [],
  annualProfitLoss = [],
  onOpenAlerts,
}: ScreenerCompanyChartCardProps) {
  const [range, setRange] = useState<RangeKey>('1Yr');
  const [metricMode, setMetricMode] = useState<MetricMode>('PRICE');
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [showPrice, setShowPrice] = useState(true);
  const [showDma50, setShowDma50] = useState(true);
  const [showDma200, setShowDma200] = useState(true);
  const [showVolume, setShowVolume] = useState(true);
  const [rawCandles, setRawCandles] = useState<Candle[]>([]);
  const [chartStatus, setChartStatus] = useState<'loading' | 'live' | 'unavailable'>('loading');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!isMoreOpen) return;
    const onDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMoreOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isMoreOpen]);

  useEffect(() => {
    let cancelled = false;
    setChartStatus('loading');
    setRawCandles([]);
    async function load() {
      try {
        const res = await fetch(
          `/api/candles?symbol=${encodeURIComponent(symbol)}&timeframe=1D&market=${encodeURIComponent(market)}`
        );
        if (!res.ok) {
          if (!cancelled) setChartStatus('unavailable');
          return;
        }
        const data = await res.json();
        const arr = (data?.candles || data) as Candle[];
        if (!cancelled && Array.isArray(arr) && arr.length > 10) {
          setRawCandles(arr);
          setChartStatus('live');
        } else if (!cancelled) {
          setChartStatus('unavailable');
        }
      } catch {
        if (!cancelled) setChartStatus('unavailable');
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [symbol, market]);

  const allCandles = useMemo<Candle[]>(() => {
    if (rawCandles.length >= 20) return rawCandles;
    // Deterministic fallback series anchored to currentPrice / 52W High-Low while live fetch completes
    const count = 260;
    const now = Date.now();
    const dayMs = 86_400_000;
    const hi = Math.max(currentPrice * 1.15, high52W || currentPrice * 1.15);
    const lo = Math.min(currentPrice * 0.85, low52W || currentPrice * 0.85);
    const mid = (hi + lo) / 2;
    const amp = Math.max(1, (hi - lo) * 0.42);
    const out: Candle[] = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const wave = Math.sin(i * 0.055) * amp * 0.65 + Math.cos(i * 0.14) * amp * 0.35;
      const base = mid + wave;
      const close = i === count - 1 ? currentPrice : Math.max(lo * 0.9, base * (1 - t * 0.15) + currentPrice * (t * 0.15));
      const vol = Math.round(180_000 + ((i * 37) % 11) * 45_000 + (i % 19 === 0 ? 620_000 : 0));
      out.push({
        openTime: now - (count - 1 - i) * dayMs,
        open: close * 0.996,
        high: close * 1.008,
        low: close * 0.991,
        close: Number(close.toFixed(2)),
        volume: vol,
      });
    }
    return out;
  }, [rawCandles, currentPrice, high52W, low52W]);

  const dma50Full = useMemo(() => calculateSMA(allCandles, 50), [allCandles]);
  const dma200Full = useMemo(() => calculateSMA(allCandles, 200), [allCandles]);

  const sliceData = useMemo(() => {
    const count = RANGE_BARS[range] || 252;
    const start = Math.max(0, allCandles.length - count);
    const candles = allCandles.slice(start);
    const dma50 = dma50Full.slice(start);
    const dma200 = dma200Full.slice(start);

    // Build chronological historical lookup tables from authentic reported filings
    const epsHistory = annualProfitLoss
      .map((r) => ({ ms: parseFiscalYearMs(r.year), val: r.eps }))
      .filter((x): x is { ms: number; val: number } => x.ms !== null && Number.isFinite(x.val) && x.val > 0)
      .sort((a, b) => a.ms - b.ms);
    const fallbackEps = pe && pe > 0 ? currentPrice / pe : null;

    const roceHistory = historicalRatios
      .map((r) => ({ ms: parseFiscalYearMs(r.year), val: r.rocePct }))
      .filter((x): x is { ms: number; val: number } => x.ms !== null && Number.isFinite(x.val))
      .sort((a, b) => a.ms - b.ms);

    const roeHistory = historicalRatios
      .map((r) => ({ ms: parseFiscalYearMs(r.year), val: r.roePct }))
      .filter((x): x is { ms: number; val: number } => x.ms !== null && Number.isFinite(x.val))
      .sort((a, b) => a.ms - b.ms);

    const debtEqHistory = balanceSheet
      .map((b) => {
        const ms = parseFiscalYearMs(b.year);
        const eq = (b.equityCapital || 0) + (b.reserves || 0);
        const val = eq > 0 ? Number(((b.borrowings || 0) / eq).toFixed(2)) : null;
        return { ms, val };
      })
      .filter((x): x is { ms: number; val: number } => x.ms !== null && x.val !== null && Number.isFinite(x.val))
      .sort((a, b) => a.ms - b.ms);

    const lookupAsOf = (series: Array<{ ms: number; val: number }>, ts: number, fallback: number | null): number | null => {
      if (series.length === 0) return fallback;
      let chosen = series[0].val;
      for (let i = 0; i < series.length; i++) {
        if (series[i].ms <= ts) chosen = series[i].val;
        else break;
      }
      return chosen;
    };

    // Bar values: Volume in PRICE mode, or the selected exchange/fundamental metric as bars!
    const bars: number[] = candles.map((c) => {
      if (metricMode === 'PRICE') return c.volume || 0;
      if (metricMode === 'PE') {
        const eps = lookupAsOf(epsHistory, c.openTime, fallbackEps);
        return eps && eps > 0 ? Number((c.close / eps).toFixed(2)) : 0;
      }
      if (metricMode === 'ROCE') {
        const v = lookupAsOf(roceHistory, c.openTime, roce);
        return v !== null && Number.isFinite(v) ? Number(v.toFixed(1)) : 0;
      }
      if (metricMode === 'ROE') {
        const v = lookupAsOf(roeHistory, c.openTime, roe);
        return v !== null && Number.isFinite(v) ? Number(v.toFixed(1)) : 0;
      }
      if (metricMode === 'DEBT_EQ') {
        const v = lookupAsOf(debtEqHistory, c.openTime, debtToEquity);
        return v !== null && Number.isFinite(v) ? Number(v.toFixed(2)) : 0;
      }
      return 0;
    });

    // Build discrete annual/periodic bar columns for fundamental metrics (ROCE, ROE, Debt/Eq) — Screener.in style
    const periodicColumns: Array<{ label: string; ms: number; val: number }> = [];
    if (metricMode === 'ROCE' || metricMode === 'ROE' || metricMode === 'DEBT_EQ') {
      const rawSeries =
        metricMode === 'ROCE'
          ? historicalRatios.map((r) => ({ label: r.year, ms: parseFiscalYearMs(r.year), val: r.rocePct }))
          : metricMode === 'ROE'
          ? historicalRatios.map((r) => ({ label: r.year, ms: parseFiscalYearMs(r.year), val: r.roePct }))
          : balanceSheet.map((b) => {
              const eq = (b.equityCapital || 0) + (b.reserves || 0);
              return {
                label: b.year,
                ms: parseFiscalYearMs(b.year),
                val: eq > 0 ? Number(((b.borrowings || 0) / eq).toFixed(2)) : null,
              };
            });

      const validSeries = rawSeries
        .filter((x): x is { label: string; ms: number; val: number } => x.ms !== null && x.val !== null && Number.isFinite(x.val))
        .sort((a, b) => a.ms - b.ms);

      const maxYears =
        range === '1M' || range === '6M' || range === '1Yr'
          ? 5
          : range === '3Yr'
          ? 4
          : range === '5Yr'
          ? 6
          : 12;

      if (validSeries.length > 0) {
        periodicColumns.push(...validSeries.slice(-maxYears));
      } else {
        const latestVal = metricMode === 'ROCE' ? roce : metricMode === 'ROE' ? roe : debtToEquity;
        if (latestVal !== null && Number.isFinite(latestVal)) {
          periodicColumns.push({ label: 'Latest', ms: Date.now(), val: latestVal });
        }
      }
    }

    const periodicMedian = (() => {
      if (periodicColumns.length === 0) return null;
      const sorted = periodicColumns.map((c) => c.val).sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    })();

    return {
      candles,
      prices: candles.map((c) => c.close),
      dma50,
      dma200,
      volumes: candles.map((c) => c.volume || 0),
      bars,
      periodicColumns,
      periodicMedian,
    };
  }, [allCandles, dma50Full, dma200Full, range, metricMode, pe, roce, roe, debtToEquity, currentPrice, historicalRatios, balanceSheet, annualProfitLoss]);

  // SVG Geometry (wide 1240×330 aspect fills desktop card edge-to-edge without blank side gutters)
  const W = 1240;
  const H = 330;
  const PAD_L = 64;
  const PAD_R = 58;
  const PAD_T = 18;
  const PAD_B = 34;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const { pMin, pMax, vMax, priceTicks, volTicks } = useMemo(() => {
    const vals: number[] = [];
    sliceData.prices.forEach((p) => vals.push(p));
    if (showDma50) sliceData.dma50.forEach((d) => { if (d !== null) vals.push(d); });
    if (showDma200) sliceData.dma200.forEach((d) => { if (d !== null) vals.push(d); });

    const rawMin = vals.length ? Math.min(...vals) : 0;
    const rawMax = vals.length ? Math.max(...vals) : 100;
    const pad = Math.max(1, (rawMax - rawMin) * 0.08);
    const minP = Math.max(0, Math.floor((rawMin - pad) / 5) * 5);
    const maxP = Math.ceil((rawMax + pad) / 5) * 5;
    const isFundMode = metricMode === 'ROCE' || metricMode === 'ROE' || metricMode === 'DEBT_EQ';
    const maxV = isFundMode
      ? Math.max(0.1, ...sliceData.periodicColumns.map((c) => Math.max(0, c.val))) * 1.18
      : Math.max(metricMode === 'PRICE' ? 1 : 0.1, ...sliceData.bars.map((v) => Math.max(0, v)));

    const pStep = (maxP - minP) / 6;
    const pTicks = Array.from({ length: 7 }, (_, i) => Math.round((minP + i * pStep) * 10) / 10);
    const vStep = maxV / 6;
    const vTicks = Array.from({ length: 7 }, (_, i) =>
      metricMode === 'PRICE' ? Math.round(i * vStep) : Number((i * vStep).toFixed(metricMode === 'DEBT_EQ' ? 2 : 1))
    );

    return { pMin: minP, pMax: maxP, vMax: maxV, priceTicks: pTicks, volTicks: vTicks };
  }, [sliceData, showDma50, showDma200, metricMode]);

  const n = Math.max(1, sliceData.candles.length);
  const xAt = (idx: number) => PAD_L + (n === 1 ? plotW / 2 : (idx / (n - 1)) * plotW);
  const yPrice = (val: number) =>
    PAD_T + plotH - ((val - pMin) / Math.max(1e-6, pMax - pMin)) * plotH;
  const yVol = (vol: number) => PAD_T + plotH - (Math.max(0, vol) / Math.max(1e-6, vMax)) * (plotH * 0.78);

  const buildPath = (arr: Array<number | null>) => {
    const parts: string[] = [];
    arr.forEach((v, i) => {
      if (v === null || !Number.isFinite(v)) return;
      const x = xAt(i).toFixed(1);
      const y = yPrice(v).toFixed(1);
      parts.push(`${parts.length === 0 ? 'M' : 'L'}${x},${y}`);
    });
    return parts.join(' ');
  };

  const pricePath = useMemo(() => buildPath(sliceData.prices), [sliceData, pMin, pMax]);
  const dma50Path = useMemo(() => buildPath(sliceData.dma50), [sliceData, pMin, pMax]);
  const dma200Path = useMemo(() => buildPath(sliceData.dma200), [sliceData, pMin, pMax]);

  const monthLabels = useMemo(() => {
    const out: Array<{ x: number; label: string }> = [];
    const step = Math.max(1, Math.floor(n / 6));
    for (let i = 0; i < n; i += step) {
      const c = sliceData.candles[i];
      if (!c) continue;
      const d = new Date(c.openTime);
      const label = d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
      out.push({ x: xAt(i), label });
    }
    return out;
  }, [sliceData, n]);

  const formatBarAxis = (v: number) => {
    if (metricMode === 'ROCE' || metricMode === 'ROE') return `${v.toFixed(0)}%`;
    if (metricMode === 'PE') return `${v.toFixed(0)}x`;
    if (metricMode === 'DEBT_EQ') return v.toFixed(2);
    if (v === 0) return '0';
    if (v >= 1_000) return `${Math.round(v / 1_000)}k`;
    return String(v);
  };

  const formatBarValue = (v: number) => {
    if (metricMode === 'ROCE' || metricMode === 'ROE') return `${v.toFixed(1)}%`;
    if (metricMode === 'PE') return `${v.toFixed(1)}x`;
    if (metricMode === 'DEBT_EQ') return v.toFixed(2);
    return v.toLocaleString();
  };

  const barMetricLabel =
    metricMode === 'ROCE'
      ? 'ROCE %'
      : metricMode === 'ROE'
      ? 'ROE %'
      : metricMode === 'PE'
      ? 'P/E Ratio'
      : metricMode === 'DEBT_EQ'
      ? 'Debt/Eq'
      : 'Volume';

  const barFillColor =
    metricMode === 'ROCE'
      ? '#A7F3D0'
      : metricMode === 'ROE'
      ? '#C7D2FE'
      : metricMode === 'PE'
      ? '#FDE68A'
      : metricMode === 'DEBT_EQ'
      ? '#FECDD3'
      : '#BFDBFE';

  const hovered = hoverIdx !== null && sliceData.candles[hoverIdx] ? {
    idx: hoverIdx,
    candle: sliceData.candles[hoverIdx],
    price: sliceData.prices[hoverIdx],
    d50: sliceData.dma50[hoverIdx],
    d200: sliceData.dma200[hoverIdx],
    vol: sliceData.volumes[hoverIdx],
    barVal: sliceData.bars[hoverIdx],
  } : null;

  const rightAxisLabel = `Price on ${exchange || 'NSE'}`;
  const moreButtonLabel =
    metricMode === 'ROCE'
      ? 'ROCE'
      : metricMode === 'ROE'
      ? 'ROE'
      : metricMode === 'PE'
      ? 'PE'
      : metricMode === 'DEBT_EQ'
      ? 'Debt/Eq'
      : 'More';

  return (
    <div className="w-full rounded-xl bg-white text-slate-800 border border-slate-200/90 shadow-sm p-4 sm:p-6 select-none">
      {/* Top Controls Row: Left Time-Range Block + Right Price/PE/Alerts Block */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        {/* Left: Block-wise white/indigo range rectangle */}
        <div className="inline-flex items-center rounded-md border border-slate-200 bg-white overflow-hidden shadow-2xs">
          {(['1M', '6M', '1Yr', '3Yr', '5Yr', '10Yr', 'Max'] as RangeKey[]).map((rk, i) => {
            const active = range === rk;
            return (
              <button
                key={rk}
                type="button"
                onClick={() => setRange(rk)}
                className={`px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  i > 0 ? 'border-l border-slate-200' : ''
                } ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 font-bold'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {rk}
              </button>
            );
          })}
        </div>

        {/* Right: Block-wise Price | More + Alerts */}
        <div className="flex items-center gap-2.5">
          <div ref={moreMenuRef} className="relative inline-flex items-center rounded-md border border-slate-200 bg-white shadow-2xs">
            <button
              type="button"
              onClick={() => {
                setMetricMode('PRICE');
                setIsMoreOpen(false);
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-l-md transition-colors cursor-pointer ${
                metricMode === 'PRICE'
                  ? 'bg-indigo-50 text-indigo-700 font-bold'
                  : 'bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Price
            </button>
            <button
              type="button"
              onClick={() => setIsMoreOpen((v) => !v)}
              className={`px-3 py-1.5 text-xs font-semibold border-l border-slate-200 rounded-r-md transition-colors cursor-pointer ${
                isMoreOpen || metricMode !== 'PRICE'
                  ? 'bg-indigo-50 text-indigo-700 font-bold'
                  : 'bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {moreButtonLabel} ▾
            </button>

            {isMoreOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-60 rounded-lg border border-slate-200 bg-white shadow-xl py-1.5 z-50 text-xs">
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                  Plot Metric Bars
                </div>
                {([
                  {
                    mode: 'ROCE' as MetricMode,
                    label: 'ROCE > 20%',
                    value: roce !== null && Number.isFinite(roce) ? `${roce.toFixed(1)}%` : '—',
                    pass: roce !== null && Number.isFinite(roce) ? roce > 20 : null,
                  },
                  {
                    mode: 'ROE' as MetricMode,
                    label: 'ROE > 18%',
                    value: roe !== null && Number.isFinite(roe) ? `${roe.toFixed(1)}%` : '—',
                    pass: roe !== null && Number.isFinite(roe) ? roe > 18 : null,
                  },
                  {
                    mode: 'PE' as MetricMode,
                    label: 'PE < 25',
                    value: pe !== null && Number.isFinite(pe) && pe > 0 ? `${pe.toFixed(1)}x` : '—',
                    pass: pe !== null && Number.isFinite(pe) && pe > 0 ? pe < 25 : null,
                  },
                  {
                    mode: 'DEBT_EQ' as MetricMode,
                    label: 'Debt/Eq < 0.5',
                    value: debtToEquity !== null && Number.isFinite(debtToEquity) ? `${debtToEquity.toFixed(2)}` : '—',
                    pass: debtToEquity !== null && Number.isFinite(debtToEquity) ? debtToEquity < 0.5 : null,
                  },
                ]).map((item) => {
                  const isSelected = metricMode === item.mode;
                  return (
                    <button
                      key={item.mode}
                      type="button"
                      onClick={() => {
                        const nextMode = isSelected ? 'PRICE' : item.mode;
                        setMetricMode(nextMode);
                        setShowVolume(true);
                        // Annual fundamentals (ROCE, ROE, Debt/Eq) have 1 filing per year;
                        // auto-expand short ranges to 5Yr so all multi-year bars are visible immediately.
                        if (
                          (nextMode === 'ROCE' || nextMode === 'ROE' || nextMode === 'DEBT_EQ') &&
                          (range === '1M' || range === '6M' || range === '1Yr')
                        ) {
                          setRange('5Yr');
                        }
                        setIsMoreOpen(false);
                      }}
                      className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="font-mono text-[11px] font-semibold">
                        {item.label}
                      </span>
                      <div className="flex items-center gap-1.5 font-mono text-[11px]">
                        <span className={isSelected ? 'text-indigo-600 font-bold' : 'text-slate-500'}>
                          {item.value}
                        </span>
                        {item.pass === true && (
                          <span className="text-emerald-600 font-bold" title="Passes benchmark">✓</span>
                        )}
                        {item.pass === false && (
                          <span className="text-rose-500 font-bold" title="Below benchmark">✕</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenAlerts}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-indigo-50 text-indigo-600 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            <span>🔔</span>
            <span>Alerts</span>
          </button>
        </div>
      </div>

      {/* Hover Tooltip Pill */}
      <div className="h-5 mb-1 flex items-center justify-between text-[11px] text-slate-500 font-mono px-2">
        {hovered ? (
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-slate-700">
              {new Date(hovered.candle.openTime).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}
            </span>
            <span className="text-indigo-600 font-bold">
              Price: {currencySymbol}{hovered.price.toLocaleString()}
            </span>
            {hovered.d50 !== null && (
              <span className="text-yellow-500 font-semibold">50 DMA: {hovered.d50.toLocaleString()}</span>
            )}
            {hovered.d200 !== null && (
              <span className="text-red-600 font-semibold">200 DMA: {hovered.d200.toLocaleString()}</span>
            )}
            <span className="text-sky-600 font-semibold">
              {barMetricLabel}: {formatBarValue(hovered.barVal)}
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-between w-full gap-2">
            <span>{name} ({symbol}) · {range} Historical {rightAxisLabel}</span>
            {chartStatus === 'loading' && (
              <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-500">Loading chart...</span>
            )}
            {chartStatus === 'unavailable' && (
              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                Historical feed unavailable · 52W reference curve
              </span>
            )}
          </div>
        )}
      </div>

      {/* Main SVG Chart Canvas */}
      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[290px] sm:h-[340px] overflow-visible"
          onMouseMove={(e) => {
            if (metricMode === 'ROCE' || metricMode === 'ROE' || metricMode === 'DEBT_EQ') return;
            const svg = e.currentTarget;
            const ctm = svg.getScreenCTM();
            let relX: number;
            if (ctm) {
              const pt = svg.createSVGPoint();
              pt.x = e.clientX;
              pt.y = e.clientY;
              relX = pt.matrixTransform(ctm.inverse()).x;
            } else {
              const rect = svg.getBoundingClientRect();
              relX = ((e.clientX - rect.left) / rect.width) * W;
            }
            const clamped = Math.max(PAD_L, Math.min(W - PAD_R, relX));
            const idx = n <= 1 ? 0 : Math.round(((clamped - PAD_L) / plotW) * (n - 1));
            setHoverIdx(Math.max(0, Math.min(n - 1, idx)));
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal grid lines + Left (Volume) & Right (Price) axis labels */}
          {priceTicks.map((pt, i) => {
            const y = yPrice(pt);
            const vt = volTicks[i] ?? 0;
            return (
              <g key={i}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={W - PAD_R}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray={i === 0 ? undefined : '3 3'}
                  strokeWidth={1}
                />
                {showVolume && (
                  <text
                    x={PAD_L - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-500 text-[10px] font-sans"
                  >
                    {formatBarAxis(vt)}
                  </text>
                )}
                <text
                  x={W - PAD_R + 8}
                  y={y + 3}
                  textAnchor="start"
                  className="fill-slate-500 text-[10px] font-sans"
                >
                  {pt}
                </text>
              </g>
            );
          })}

          {/* Vertical rotated axis titles */}
          {showVolume && (
            <text
              x={14}
              y={PAD_T + plotH / 2}
              transform={`rotate(-90 14 ${PAD_T + plotH / 2})`}
              textAnchor="middle"
              className="fill-slate-400 text-[11px] font-sans"
            >
              {barMetricLabel}
            </text>
          )}
          <text
            x={W - 10}
            y={PAD_T + plotH / 2}
            transform={`rotate(90 ${W - 10} ${PAD_T + plotH / 2})`}
            textAnchor="middle"
            className="fill-slate-400 text-[11px] font-sans"
          >
            {rightAxisLabel}
          </text>

          {/* Screener.in Dedicated Multi-Year Fundamental Bar Chart (ROCE / ROE / Debt-Eq) */}
          {metricMode === 'ROCE' || metricMode === 'ROE' || metricMode === 'DEBT_EQ' ? (
            <g>
              {/* Dashed Horizontal Median Line */}
              {sliceData.periodicMedian !== null && (
                <g>
                  <line
                    x1={PAD_L}
                    y1={yVol(sliceData.periodicMedian)}
                    x2={W - PAD_R}
                    y2={yVol(sliceData.periodicMedian)}
                    stroke="#6366F1"
                    strokeDasharray="4 4"
                    strokeWidth={1.2}
                    opacity={0.75}
                  />
                  <rect
                    x={W - PAD_R - 98}
                    y={Math.max(PAD_T, yVol(sliceData.periodicMedian) - 16)}
                    width={96}
                    height={15}
                    rx={3}
                    fill="#EEF2FF"
                    stroke="#C7D2FE"
                    strokeWidth={0.8}
                  />
                  <text
                    x={W - PAD_R - 50}
                    y={Math.max(PAD_T, yVol(sliceData.periodicMedian) - 16) + 10.5}
                    textAnchor="middle"
                    className="fill-indigo-700 text-[9px] font-mono font-bold"
                  >
                    Median: {formatBarValue(sliceData.periodicMedian)}
                  </text>
                </g>
              )}

              {/* Evenly Spaced Annual Bar Columns */}
              {sliceData.periodicColumns.map((col, idx) => {
                const count = Math.max(1, sliceData.periodicColumns.length);
                const slotW = plotW / count;
                const cx = PAD_L + slotW * (idx + 0.5);
                const colW = Math.min(64, Math.max(24, slotW * 0.46));
                const y = yVol(col.val);
                const barH = Math.max(3, PAD_T + plotH - y);
                const isBarHovered = hoverIdx === idx;
                return (
                  <g
                    key={`${col.label}-${idx}`}
                    onMouseEnter={() => setHoverIdx(idx)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={cx - colW / 2}
                      y={y}
                      width={colW}
                      height={barH}
                      rx={4}
                      fill={isBarHovered ? '#4F46E5' : barFillColor}
                      stroke={isBarHovered ? '#3730A3' : '#94A3B8'}
                      strokeOpacity={isBarHovered ? 0.9 : 0.45}
                      strokeWidth={isBarHovered ? 1.2 : 0.8}
                      opacity={isBarHovered ? 0.95 : 0.9}
                    />
                    <text
                      x={cx}
                      y={Math.max(PAD_T + 10, y - 6)}
                      textAnchor="middle"
                      className="fill-slate-700 text-[10.5px] font-mono font-bold"
                    >
                      {formatBarValue(col.val)}
                    </text>
                    <text
                      x={cx}
                      y={H - 8}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10.5px] font-sans font-medium"
                    >
                      {col.label}
                    </text>
                  </g>
                );
              })}
            </g>
          ) : (
            <>
              {/* Volume / Daily P/E Bars */}
              {showVolume &&
                sliceData.bars.map((v, i) => {
                  const x = xAt(i);
                  const y = yVol(v);
                  const barW = Math.max(1.2, Math.min(4.5, (plotW / n) * 0.52));
                  const barH = Math.max(0, PAD_T + plotH - y);
                  return (
                    <rect
                      key={i}
                      x={x - barW / 2}
                      y={y}
                      width={barW}
                      height={barH}
                      fill={barFillColor}
                      opacity={0.85}
                    />
                  );
                })}

              {/* 200 DMA Line (Red) */}
              {showDma200 && dma200Path && (
                <path d={dma200Path} fill="none" stroke="#DC2626" strokeWidth={1.6} />
              )}

              {/* 50 DMA Line (Yellow) */}
              {showDma50 && dma50Path && (
                <path d={dma50Path} fill="none" stroke="#EAB308" strokeWidth={1.6} />
              )}

              {/* Main Price / PE Line */}
              {showPrice && pricePath && (
                <path d={pricePath} fill="none" stroke="#4F46E5" strokeWidth={2.0} />
              )}
            </>
          )}

          {/* Hover Vertical Crosshair, Dot & Compact Floating Price Popup (Price / PE modes) */}
          {hovered && metricMode !== 'ROCE' && metricMode !== 'ROE' && metricMode !== 'DEBT_EQ' && (() => {
            const hx = xAt(hovered.idx);
            const hy = yPrice(hovered.price);
            const dateLabel = new Date(hovered.candle.openTime).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: '2-digit',
            });
            const priceLabel = `${currencySymbol}${hovered.price.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}`;
            const metricLine = metricMode !== 'PRICE' ? `${barMetricLabel}: ${formatBarValue(hovered.barVal)}` : null;
            const boxW = metricLine ? 108 : 92;
            const boxH = metricLine ? 44 : 32;
            const flipLeft = hx + boxW + 14 > W - PAD_R;
            const boxX = flipLeft ? Math.max(PAD_L + 4, hx - boxW - 10) : hx + 10;
            const boxY = Math.max(PAD_T + 2, Math.min(PAD_T + plotH - boxH - 2, hy - boxH / 2));

            return (
              <g pointerEvents="none">
                <line
                  x1={hx}
                  y1={PAD_T}
                  x2={hx}
                  y2={PAD_T + plotH}
                  stroke="#94A3B8"
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
                <line
                  x1={PAD_L}
                  y1={hy}
                  x2={W - PAD_R}
                  y2={hy}
                  stroke="#CBD5E1"
                  strokeDasharray="2 3"
                  strokeWidth={0.9}
                />
                {showPrice && (
                  <circle
                    cx={hx}
                    cy={hy}
                    r={4}
                    fill="#4F46E5"
                    stroke="#FFFFFF"
                    strokeWidth={1.5}
                  />
                )}
                {/* Small Floating Price Popup */}
                <rect
                  x={boxX}
                  y={boxY}
                  width={boxW}
                  height={boxH}
                  rx={5}
                  fill="#0F172A"
                  fillOpacity={0.93}
                  stroke="#334155"
                  strokeWidth={0.8}
                />
                <text
                  x={boxX + boxW / 2}
                  y={boxY + 12}
                  textAnchor="middle"
                  className="fill-slate-300 text-[9px] font-mono"
                >
                  {dateLabel}
                </text>
                <text
                  x={boxX + boxW / 2}
                  y={boxY + 25}
                  textAnchor="middle"
                  className="fill-white text-[11px] font-mono font-bold"
                >
                  {priceLabel}
                </text>
                {metricLine && (
                  <text
                    x={boxX + boxW / 2}
                    y={boxY + 37}
                    textAnchor="middle"
                    className="fill-emerald-300 text-[9px] font-mono font-semibold"
                  >
                    {metricLine}
                  </text>
                )}
              </g>
            );
          })()}

          {/* Bottom Date Axis Labels (Price / PE modes; Fundamental Bar mode renders year labels under each bar) */}
          {metricMode !== 'ROCE' && metricMode !== 'ROE' && metricMode !== 'DEBT_EQ' && monthLabels.map((m, i) => (
            <text
              key={i}
              x={m.x}
              y={H - 8}
              textAnchor="middle"
              className="fill-slate-500 text-[10.5px] font-sans"
            >
              {m.label}
            </text>
          ))}
        </svg>
      </div>

      {/* Bottom-Center Interactive Legend Checkboxes */}
      <div className="mt-3 pt-2 flex flex-wrap items-center justify-center gap-5 text-xs font-medium text-slate-600">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={showPrice}
            onChange={(e) => setShowPrice(e.target.checked)}
            className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
          />
          <span>{rightAxisLabel}</span>
        </label>

        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={showDma50}
            onChange={(e) => setShowDma50(e.target.checked)}
            className="w-4 h-4 rounded accent-yellow-500 cursor-pointer"
          />
          <span>50 DMA</span>
        </label>

        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={showDma200}
            onChange={(e) => setShowDma200(e.target.checked)}
            className="w-4 h-4 rounded accent-red-600 cursor-pointer"
          />
          <span>200 DMA</span>
        </label>

        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={showVolume}
            onChange={(e) => setShowVolume(e.target.checked)}
            className="w-4 h-4 rounded accent-sky-400 cursor-pointer"
          />
          <span>{barMetricLabel}</span>
        </label>
      </div>
    </div>
  );
}
