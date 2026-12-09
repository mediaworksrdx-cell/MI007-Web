'use client';

import { useState, useRef, useEffect } from 'react';
import { Candle, Timeframe, getInstrumentDecimals } from '@/lib/types';

const OHLCV_TIMEFRAMES: { value: Timeframe; label: string }[] = [
  { value: '1m', label: '1m (1 Min)' },
  { value: '5m', label: '5m (5 Min)' },
  { value: '15m', label: '15m (15 Min)' },
  { value: '30m', label: '30m (30 Min)' },
  { value: '1H', label: '1H (1 Hour)' },
  { value: '4H', label: '4H (4 Hours)' },
  { value: '1D', label: '1D (1 Day)' },
  { value: '1W', label: '1W (1 Week)' },
  { value: '1M', label: '1M (1 Month)' },
];

interface OHLCVHeaderProps {
  symbol?: string;
  candle: Candle | null;
  currency: string;
  timeframe: string;
  currentPrice?: number;
  isLive?: boolean;
  onTimeframeChange?: (tf: Timeframe) => void;
}

export function OHLCVHeader({
  symbol,
  candle,
  currency,
  timeframe,
  currentPrice,
  isLive = true,
  onTimeframeChange,
}: OHLCVHeaderProps) {
  const [tfOpen, setTfOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!tfOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        menuRef.current && !menuRef.current.contains(e.target as Node) &&
        btnRef.current && !btnRef.current.contains(e.target as Node)
      ) {
        setTfOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTfOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [tfOpen]);

  if (!candle) return null;

  const toggleTfMenu = () => {
    if (!onTimeframeChange) return;
    if (!tfOpen && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setMenuPos({ top: r.bottom + 4, left: r.left });
    }
    setTfOpen((v) => !v);
  };

  const price = currentPrice ?? candle.close;
  const effectiveHigh = Math.max(candle.high, price);
  const effectiveLow = Math.min(candle.low, price);
  const isUp = price >= candle.open;
  const change = price - candle.open;
  const changePct = candle.open > 0 ? (change / candle.open) * 100 : 0;

  const dec = getInstrumentDecimals(symbol, price);
  const fmt = (v: number) => v.toLocaleString(undefined, {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });

  const fmtVol = (v: number) => {
    if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
    return v.toLocaleString();
  };

  return (
    <div
      className="flex items-center gap-x-2.5 sm:gap-x-4 overflow-x-auto scrollbar-none whitespace-nowrap bg-white dark:bg-[#0B0F19] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 py-1 sm:py-1.5 font-mono text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 shadow-xs tabular-nums select-none"
      style={{ fontVariantNumeric: 'tabular-nums' }}
    >
      {symbol && (
        <span className="font-black text-xs sm:text-[14px] text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-1.5 shrink-0">
          <span className={`w-2 h-2 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
          {symbol}
        </span>
      )}
      {onTimeframeChange ? (
        <>
          <button
            ref={btnRef}
            type="button"
            onClick={toggleTfMenu}
            title="Click to switch timeframe"
            className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-400 font-black tracking-wider text-[11px] sm:text-[12px] bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 px-2 py-0.5 rounded-md border border-emerald-300 dark:border-emerald-500/30 shrink-0 cursor-pointer transition-colors"
          >
            <span>{timeframe}</span>
            <span className="text-[9px] opacity-75">▾</span>
          </button>
          {tfOpen && menuPos && (
            <div
              ref={menuRef}
              style={{ position: 'fixed', top: menuPos.top, left: menuPos.left }}
              className="z-[9999] min-w-[136px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] shadow-xl py-1"
            >
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
                Timeframe
              </div>
              {OHLCV_TIMEFRAMES.map((tf) => {
                const active = timeframe === tf.value;
                return (
                  <button
                    key={tf.value}
                    type="button"
                    onClick={() => {
                      onTimeframeChange(tf.value);
                      setTfOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left text-xs font-mono transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-black'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium'
                    }`}
                  >
                    <span>{tf.label}</span>
                    {active && <span className="text-emerald-600 dark:text-emerald-400">✓</span>}
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <span className="text-emerald-800 dark:text-emerald-400 font-black tracking-wider text-[11px] sm:text-[12px] bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 rounded-md border border-emerald-300 dark:border-emerald-500/30 shrink-0">
          {timeframe}
        </span>
      )}

      <span className="tabular-nums shrink-0" style={{ fontVariantNumeric: 'tabular-nums' }}>
        <span className="text-slate-400 dark:text-slate-500 font-extrabold text-[11px] mr-1">O</span>
        <span className="text-slate-800 dark:text-slate-200 font-bold tabular-nums">{currency}{fmt(candle.open)}</span>
      </span>
      <span className="tabular-nums shrink-0" style={{ fontVariantNumeric: 'tabular-nums' }}>
        <span className="text-slate-400 dark:text-slate-500 font-extrabold text-[11px] mr-1">H</span>
        <span className="text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">{currency}{fmt(effectiveHigh)}</span>
      </span>
      <span className="tabular-nums shrink-0" style={{ fontVariantNumeric: 'tabular-nums' }}>
        <span className="text-slate-400 dark:text-slate-500 font-extrabold text-[11px] mr-1">L</span>
        <span className="text-rose-600 dark:text-rose-400 font-bold tabular-nums">{currency}{fmt(effectiveLow)}</span>
      </span>
      <span className="flex items-center tabular-nums shrink-0" style={{ fontVariantNumeric: 'tabular-nums' }}>
        <span className="text-slate-400 dark:text-slate-500 font-extrabold text-[11px] mr-1">C</span>
        <span className={`text-xs sm:text-[14px] font-black px-1.5 py-0.2 rounded tabular-nums ${isUp ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/30' : 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/20 border border-rose-200 dark:border-rose-500/30'}`}>
          {currency}{fmt(price)}
        </span>
      </span>
      <span className="tabular-nums shrink-0 inline-flex items-center" style={{ fontVariantNumeric: 'tabular-nums' }}>
        <span className="text-slate-400 dark:text-slate-500 font-extrabold text-[11px] mr-1">V</span>
        <span className="text-slate-700 dark:text-slate-300 font-semibold tabular-nums">{fmtVol(candle.volume)}</span>
      </span>

      <span
        className={`ml-auto font-black text-xs sm:text-[13px] px-1.5 py-0.2 rounded tabular-nums shrink-0 ${isUp ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/15' : 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/15'}`}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {isUp ? '+' : ''}{fmt(change)} ({isUp ? '+' : ''}{changePct.toFixed(2)}%)
      </span>
    </div>
  );
}
