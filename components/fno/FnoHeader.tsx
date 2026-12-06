// ─── F&O Terminal Market Header ─────────────────────────────────────────────
'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { FnoInstrument, OptionChainData, FuturesTermStructure } from '@/lib/fno/fnoTypes';
import { SUPPORTED_FNO_INSTRUMENTS, searchFnoInstruments } from '@/lib/fno/fnoDataService';
import { FnoEngineStatus } from '@/lib/fno/fnoTwelveDataEngine';

interface FnoHeaderProps {
  selectedInstrument: FnoInstrument;
  onSelectInstrument: (inst: FnoInstrument) => void;
  selectedExpiry: string;
  onSelectExpiry: (expiry: string) => void;
  chainData: OptionChainData;
  weeklyChainData?: OptionChainData | null;
  monthlyChainData?: OptionChainData | null;
  weeklyExpiry?: string;
  monthlyExpiry?: string;
  termStructure: FuturesTermStructure;
  liveSpot?: number;
  liveChange?: number;
  liveChangePct?: number;
  engineConnected?: boolean;
  fnoEngineStatus?: FnoEngineStatus | null;
  onOpenFuturesChart?: () => void;
}

export function FnoHeader({
  selectedInstrument,
  onSelectInstrument,
  selectedExpiry,
  onSelectExpiry,
  chainData,
  weeklyChainData,
  monthlyChainData,
  weeklyExpiry,
  monthlyExpiry,
  termStructure,
  liveSpot,
  liveChange,
  liveChangePct,
  engineConnected = true,
  fnoEngineStatus,
  onOpenFuturesChart,
}: FnoHeaderProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close search dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Keyboard shortcut '/' to focus search
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        inputRef.current?.focus();
        setSearchOpen(true);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const [metricMode, setMetricMode] = useState<'DUAL' | 'ACTIVE'>('DUAL');

  const isIndex = useMemo(() => {
    if (selectedInstrument.sector?.toLowerCase().includes('index')) return true;
    const indexSymbols = ['NIFTY 50', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'SENSEX', 'BANKEX', 'SPX', 'NDX', 'DJI'];
    return indexSymbols.includes(selectedInstrument.symbol);
  }, [selectedInstrument.sector, selectedInstrument.symbol]);

  const wkExp = weeklyExpiry || selectedInstrument.expiries[0] || selectedExpiry;
  const moExp = monthlyExpiry || selectedInstrument.currentExpiry || selectedInstrument.expiries[0] || selectedExpiry;

  const wkData = weeklyChainData || chainData;
  const moData = monthlyChainData || chainData;

  const displaySpot = liveSpot && liveSpot > 0 ? liveSpot : selectedInstrument.spotPrice;
  const displayChange = liveChange !== undefined ? liveChange : selectedInstrument.change;
  const displayChangePct = liveChangePct !== undefined ? liveChangePct : selectedInstrument.changePct;
  const isPositive = displayChange >= 0;

  const currentFuture = termStructure.contracts[0];
  const basis = currentFuture ? Math.round((currentFuture.ltp - displaySpot) * 100) / 100 : 0;

  const curr = selectedInstrument.market === 'USA' ? '$' : selectedInstrument.market === 'UAE' ? 'AED ' : '₹';
  const loc = selectedInstrument.market === 'INDIA' ? 'en-IN' : 'en-US';

  const marketInstruments = useMemo(() => {
    return SUPPORTED_FNO_INSTRUMENTS.filter((i) => i.market === selectedInstrument.market);
  }, [selectedInstrument.market]);

  const quickInstruments = useMemo(() => {
    return marketInstruments.slice(0, 7);
  }, [marketInstruments]);

  const filteredInstruments = useMemo(() => {
    return searchFnoInstruments(searchQuery, selectedInstrument.market, 60);
  }, [searchQuery, selectedInstrument.market]);

  return (
    <div className="relative z-30 mb-5 bg-[var(--theme-card-surface)] border border-[var(--theme-card-border)] rounded-xl p-3 sm:p-4 shadow-sm">
      {/* ── Top Bar: Quick Instrument Pills & Search ── */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 border-b border-[var(--theme-card-border)]">
        {/* Quick Instrument Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <span className="mono text-[10.5px] font-bold text-[var(--theme-card-subtitle)] uppercase tracking-wider mr-1">
            DERIVATIVES:
          </span>
          {quickInstruments.map((inst) => {
            const isSelected = selectedInstrument.symbol === inst.symbol;
            return (
              <button
                key={inst.symbol}
                onClick={() => onSelectInstrument(inst)}
                className={`px-2.5 py-1 rounded-md text-[11px] mono font-semibold transition-colors shrink-0 cursor-pointer ${
                  isSelected
                    ? 'inst-primary-btn font-bold'
                    : 'bg-[var(--theme-card-subsurface)] text-[var(--theme-card-text)] border border-[var(--theme-card-border)] hover:border-current/40'
                }`}
              >
                {inst.symbol}
              </button>
            );
          })}
        </div>

        {/* Real-time Integrated Search Bar */}
        <div className="flex items-center gap-2.5 relative flex-1 sm:flex-initial" ref={searchRef}>
          <div className="relative w-full sm:w-72 md:w-80">
            <svg
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--theme-card-subtitle)] pointer-events-none"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              ref={inputRef}
              type="text"
              placeholder={
                selectedInstrument.market === 'INDIA'
                  ? 'Search 3,800+ Zerodha Kite & NSE F&O assets... (Press /)'
                  : `Search ${selectedInstrument.market} Derivatives... (Press /)`
              }
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              className="w-full pl-8 pr-16 py-1.5 rounded-md bg-[var(--theme-card-subsurface)] border border-[var(--theme-card-border)] hover:border-current/40 focus:border-current/60 text-[11.5px] mono font-semibold text-[var(--theme-card-text)] placeholder-[var(--theme-card-subtitle)] focus:outline-hidden transition-colors"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[var(--theme-card-subtitle)] hover:text-[var(--theme-card-text)] px-1 cursor-pointer"
              >
                ✕
              </button>
            ) : (
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[9.5px] px-1.5 py-0.5 rounded border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-subtitle)] pointer-events-none font-mono">
                /
              </span>
            )}

            {/* Autocomplete Dropdown */}
            {searchOpen && (
              <div className="absolute right-0 top-10 w-full sm:w-88 max-h-80 bg-[var(--theme-card-surface)] border border-[var(--theme-card-border)] rounded-lg shadow-2xl p-1.5 z-50 flex flex-col gap-1 backdrop-blur-md">
                <div className="px-2 py-1 text-[9.5px] mono font-bold text-[var(--theme-card-subtitle)] uppercase border-b border-[var(--theme-card-border)] flex items-center justify-between">
                  <span>
                    {selectedInstrument.market === 'INDIA'
                      ? 'INDIA F&O UNIVERSE (3,800+ KITE EQUITIES)'
                      : `${selectedInstrument.market} F&O UNIVERSE`}
                  </span>
                  <span>{filteredInstruments.length} RESULTS</span>
                </div>
                <div className="overflow-y-auto max-h-64 flex flex-col gap-0.5 no-scrollbar">
                  {filteredInstruments.length === 0 ? (
                    <div className="text-center py-6 text-[11px] mono text-[var(--theme-card-subtitle)]">
                      No matching F&amp;O symbols found.
                    </div>
                  ) : (
                    filteredInstruments.map((item) => {
                      const isItemActive = selectedInstrument.symbol === item.symbol;
                      return (
                        <button
                          key={item.symbol}
                          type="button"
                          onClick={() => {
                            onSelectInstrument(item);
                            setSearchOpen(false);
                            setSearchQuery('');
                          }}
                          className={`w-full text-left px-2.5 py-1.5 rounded-md flex items-center justify-between text-[11.5px] mono transition-colors cursor-pointer ${
                            isItemActive
                              ? 'bg-current/[0.1] font-bold'
                              : 'hover:bg-current/[0.06] text-[var(--theme-card-text)]'
                          }`}
                        >
                          <div>
                            <div className="font-bold flex items-center gap-1.5">
                              <span>{item.symbol}</span>
                              <span className="text-[9px] px-1 py-0.2 rounded bg-[var(--theme-card-subsurface)] text-[var(--theme-card-subtitle)] font-normal">
                                {item.exchange} · Lot {item.lotSize}{item.lotSizeEstimated ? ' (Est.)' : ''}
                              </span>
                              {item.isZerodha && (
                                <span className="text-[8.5px] px-1 py-0.2 rounded border border-[var(--theme-card-border)] bg-[var(--theme-card-subsurface)] text-[var(--theme-card-subtitle)] font-semibold tracking-wide">
                                  KITE
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[var(--theme-card-subtitle)] truncate max-w-[190px]">
                              {item.name} · {item.sector}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] font-bold text-[var(--theme-card-text)] tabular-nums">
                              {item.market === 'USA' ? '$' : item.market === 'UAE' ? 'AED ' : '₹'}{item.spotPrice.toLocaleString(item.market === 'INDIA' ? 'en-IN' : 'en-US')}
                            </div>
                            <div
                              className={`text-[9.5px] font-bold tabular-nums ${
                                item.changePct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                              }`}
                            >
                              {item.changePct >= 0 ? '+' : ''}{item.changePct.toFixed(2)}%
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Main Ticker & Primary Derivatives Metrics ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4 pt-3.5 items-center">
        {/* Spot Price & Change */}
        <div className="col-span-2 sm:col-span-1">
          <div className="mono text-[10px] font-bold text-[var(--theme-card-subtitle)] uppercase tracking-wider">
            UNDERLYING SPOT
          </div>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="mono text-[20px] sm:text-[23px] font-black text-[var(--theme-card-text)] tracking-tight">
              {curr}{displaySpot.toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span
              className={`mono text-[11px] font-extrabold px-1.5 py-0.5 rounded ${
                isPositive
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                  : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
              }`}
            >
              {isPositive ? '+' : ''}
              {displayChangePct.toFixed(2)}%
            </span>
          </div>
          <div className="text-[10px] mono text-[var(--theme-card-subtitle)] truncate">
            {selectedInstrument.name} · {selectedInstrument.exchange}
          </div>
        </div>

        {/* Expiry Selector */}
        <div>
          <div className="flex items-center justify-between">
            <label className="mono text-[10px] font-bold text-[var(--theme-card-subtitle)] uppercase tracking-wider block">
              ACTIVE EXPIRY
            </label>
            <span className="text-[8.5px] mono font-bold text-emerald-400">
              {(() => {
                const hasWeekly = selectedInstrument.symbol === 'NIFTY 50' || selectedInstrument.symbol === 'SENSEX' || selectedInstrument.symbol === 'SPX' || selectedInstrument.symbol === 'NDX';
                const idx = selectedInstrument.expiries.indexOf(selectedExpiry);
                if (hasWeekly && idx === 0) return 'WK';
                const moIndex = hasWeekly ? idx - 1 : idx;
                if (moIndex === 0) return 'NEAR MO';
                if (moIndex === 1) return 'NEXT MO';
                if (moIndex === 2) return 'FAR MO';
                return 'MO';
              })()}
            </span>
          </div>
          <select
            value={selectedExpiry}
            onChange={(e) => onSelectExpiry(e.target.value)}
            className="mt-1 w-full px-2 py-1.5 rounded-lg bg-[var(--theme-card-subsurface)] border border-[var(--theme-card-border)] text-[12px] mono font-bold text-[var(--theme-card-text)] focus:outline-hidden focus:border-emerald-500 cursor-pointer"
          >
            {selectedInstrument.expiries.map((exp, idx) => {
              let tag = '';
              const hasWeekly = selectedInstrument.symbol === 'NIFTY 50' || selectedInstrument.symbol === 'SENSEX' || selectedInstrument.symbol === 'SPX' || selectedInstrument.symbol === 'NDX';
              if (hasWeekly && idx === 0) {
                tag = ' • Weekly';
              } else {
                const moIndex = hasWeekly ? idx - 1 : idx;
                if (moIndex === 0) tag = ' • Monthly (Near)';
                else if (moIndex === 1) tag = ' • Monthly (Next)';
                else if (moIndex === 2) tag = ' • Monthly (Far)';
                else tag = ` • Month ${moIndex + 1}`;
              }
              return (
                <option key={exp} value={exp} className="bg-[var(--theme-card-surface)] text-[var(--theme-card-text)]">
                  {exp}{tag}
                </option>
              );
            })}
          </select>
          <div className="text-[9.5px] mono text-[var(--theme-card-subtitle)] mt-0.5 flex flex-wrap items-center gap-1.5">
            <span>
              Lot Size: <span className="font-bold text-[var(--theme-card-text)]">{selectedInstrument.lotSize}</span>
              {selectedInstrument.lotSizeEstimated && (
                <span
                  className="ml-1 px-1 py-0.2 rounded bg-amber-500/15 text-amber-500 border border-amber-500/30 text-[8.5px] font-bold"
                  title="Estimated lot size — verify against official NSE F&O lot circular"
                >
                  EST.
                </span>
              )}
            </span>
            <span
              className={`px-1 py-0.2 rounded text-[8.5px] font-bold border ${
                chainData.provenance?.ivSurfaceSource === 'LIVE_VIX_ANCHORED_SKEW'
                  ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-500 border-amber-500/30'
              }`}
              title={
                chainData.provenance?.ivSurfaceSource === 'LIVE_VIX_ANCHORED_SKEW'
                  ? 'Option chain baseline IV anchored to live India VIX / CBOE VIX'
                  : 'Live VIX unavailable — using 14.5% modelled baseline IV fallback'
              }
            >
              {chainData.provenance?.ivSurfaceSource === 'LIVE_VIX_ANCHORED_SKEW' ? 'IV: Live VIX' : 'IV: 14.5% Fallback'}
            </span>
          </div>
        </div>

        {/* Futures Price & Basis */}
        <div>
          <div className="mono text-[10px] font-bold text-[var(--theme-card-subtitle)] uppercase tracking-wider flex items-center justify-between">
            <span>FUTURES (NEAR)</span>
            {onOpenFuturesChart && (
              <button
                type="button"
                onClick={onOpenFuturesChart}
                className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-sky-500/20 text-sky-400 border border-sky-500/30 hover:bg-sky-500/30 transition cursor-pointer flex items-center gap-1"
                title="Open Futures Interactive Candlestick Chart"
              >
                📊 Chart
              </button>
            )}
          </div>
          <div className="mono text-[15px] font-black text-[var(--theme-card-text)] mt-0.5">
            {curr}{currentFuture?.ltp.toLocaleString(loc, { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[10px] mono font-bold flex items-center gap-1.5 mt-0.5">
            <span className={basis >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              Basis: {basis >= 0 ? '+' : ''}{basis}
            </span>
          </div>
        </div>

        {/* Put-Call Ratio (PCR) with Dual Weekly vs Monthly view */}
        <div>
          <div className="flex items-center justify-between">
            <div className="mono text-[10px] font-bold text-[var(--theme-card-subtitle)] uppercase tracking-wider">
              PUT-CALL RATIO (OI)
            </div>
            <button
              type="button"
              onClick={() => setMetricMode((m) => (m === 'DUAL' ? 'ACTIVE' : 'DUAL'))}
              className="text-[8px] mono font-extrabold px-1.5 py-0.2 rounded bg-[var(--theme-card-subsurface)] text-cyan-400 border border-cyan-500/30 hover:border-cyan-400 transition cursor-pointer"
              title="Toggle between Dual and Active Expiry view"
            >
              {metricMode === 'DUAL' ? (isIndex ? 'DUAL: WK & MO' : 'DUAL: NEAR & NEXT') : 'ACTIVE ONLY'}
            </button>
          </div>

          {metricMode === 'DUAL' ? (
            <div className="mt-1 space-y-1">
              {/* Primary Cycle (Weekly for Index, Near Month for Equities) */}
              <div
                onClick={() => onSelectExpiry(wkExp)}
                className={`px-1.5 py-0.8 rounded text-[11px] mono flex items-center justify-between cursor-pointer transition border ${
                  selectedExpiry === wkExp
                    ? 'bg-amber-500/10 border-amber-500/40 text-[var(--theme-card-text)]'
                    : 'bg-[var(--theme-card-subsurface)]/60 border-transparent hover:border-amber-500/30 text-[var(--theme-card-subtitle)]'
                }`}
                title={isIndex ? `Click to switch option chain to Weekly (${wkExp})` : `Click to switch option chain to Near Month (${wkExp})`}
              >
                <div className="flex items-center gap-1">
                  <span className="text-[8.5px] font-black px-1 py-0.2 rounded bg-amber-500/20 text-amber-400">
                    {isIndex ? 'WK' : 'NEAR'}
                  </span>
                  <span className={`font-black ${wkData.pcr == null ? 'text-slate-400' : wkData.pcr >= 1.2 ? 'text-emerald-400' : wkData.pcr <= 0.8 ? 'text-rose-400' : 'text-amber-400'}`}>
                    {wkData.pcr != null ? wkData.pcr.toFixed(2) : '—'}
                  </span>
                  <span className="text-[7.5px] font-bold px-1 rounded bg-[var(--theme-card-subsurface)]">
                    {wkData.pcr == null ? '—' : wkData.pcr >= 1.2 ? 'BULL' : wkData.pcr <= 0.8 ? 'BEAR' : 'NEUT'}
                  </span>
                </div>
                <span className="text-[8.5px]">
                  {(wkData.totalCallOI / 100000).toFixed(1)}L / {(wkData.totalPutOI / 100000).toFixed(1)}L
                </span>
              </div>

              {/* Secondary Cycle (Monthly for Index, Next Month for Equities) */}
              <div
                onClick={() => onSelectExpiry(moExp)}
                className={`px-1.5 py-0.8 rounded text-[11px] mono flex items-center justify-between cursor-pointer transition border ${
                  selectedExpiry === moExp
                    ? 'bg-indigo-500/10 border-indigo-500/40 text-[var(--theme-card-text)]'
                    : 'bg-[var(--theme-card-subsurface)]/60 border-transparent hover:border-indigo-500/30 text-[var(--theme-card-subtitle)]'
                }`}
                title={isIndex ? `Click to switch option chain to Monthly (${moExp})` : `Click to switch option chain to Next Month (${moExp})`}
              >
                <div className="flex items-center gap-1">
                  <span className="text-[8.5px] font-black px-1 py-0.2 rounded bg-indigo-500/20 text-indigo-400">
                    {isIndex ? 'MO' : 'NEXT'}
                  </span>
                  <span className={`font-black ${moData.pcr == null ? 'text-slate-400' : moData.pcr >= 1.2 ? 'text-emerald-400' : moData.pcr <= 0.8 ? 'text-rose-400' : 'text-amber-400'}`}>
                    {moData.pcr != null ? moData.pcr.toFixed(2) : '—'}
                  </span>
                  <span className="text-[7.5px] font-bold px-1 rounded bg-[var(--theme-card-subsurface)]">
                    {moData.pcr == null ? '—' : moData.pcr >= 1.2 ? 'BULL' : moData.pcr <= 0.8 ? 'BEAR' : 'NEUT'}
                  </span>
                </div>
                <span className="text-[8.5px]">
                  {(moData.totalCallOI / 100000).toFixed(1)}L / {(moData.totalPutOI / 100000).toFixed(1)}L
                </span>
              </div>
            </div>
          ) : (
            <>
              <div className="mono text-[16px] font-black mt-0.5 flex items-center gap-1.5">
                <span
                  className={
                    chainData.pcr == null
                      ? 'text-slate-400'
                      : chainData.pcr >= 1.2
                      ? 'text-emerald-400'
                      : chainData.pcr <= 0.8
                      ? 'text-rose-400'
                      : 'text-amber-400'
                  }
                >
                  {chainData.pcr != null ? chainData.pcr.toFixed(2) : '—'}
                </span>
                <span
                  className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded border ${
                    chainData.pcr == null
                      ? 'bg-slate-500/10 text-slate-400 border-slate-500/30'
                      : chainData.pcr >= 1.2
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : chainData.pcr <= 0.8
                      ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                      : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                  }`}
                >
                  {chainData.pcr == null ? '—' : chainData.pcr >= 1.2 ? 'BULLISH' : chainData.pcr <= 0.8 ? 'BEARISH' : 'NEUTRAL'}
                </span>
              </div>
              <div className="text-[9.5px] mono text-[var(--theme-card-subtitle)] mt-0.5">
                CE: {(chainData.totalCallOI / 100000).toFixed(1)}L · PE: {(chainData.totalPutOI / 100000).toFixed(1)}L
              </div>
            </>
          )}
        </div>

        {/* Max Pain Strike with Dual Weekly vs Monthly view */}
        <div>
          <div className="mono text-[10px] font-bold text-[var(--theme-card-subtitle)] uppercase tracking-wider">
            MAX PAIN STRIKE
          </div>

          {metricMode === 'DUAL' ? (
            <div className="mt-1 space-y-1">
              {/* Weekly Max Pain */}
              <div
                onClick={() => onSelectExpiry(wkExp)}
                className={`px-1.5 py-0.8 rounded text-[11px] mono flex items-center justify-between cursor-pointer transition border ${
                  selectedExpiry === wkExp
                    ? 'bg-amber-500/10 border-amber-500/40 text-[var(--theme-card-text)]'
                    : 'bg-[var(--theme-card-subsurface)]/60 border-transparent hover:border-amber-500/30 text-[var(--theme-card-subtitle)]'
                }`}
                title={`Weekly (${wkExp}) Max Pain`}
              >
                <div className="flex items-center gap-1">
                  <span className="text-[8.5px] font-black px-1 py-0.2 rounded bg-amber-500/20 text-amber-400">WK</span>
                  <span className="font-black text-amber-400">
                    {wkData.maxPain != null ? `${curr}${wkData.maxPain.toLocaleString(loc)}` : '—'}
                  </span>
                </div>
                <span className="text-[8.5px]">
                  {wkData.maxPain != null ? `${wkData.maxPain - displaySpot >= 0 ? '+' : ''}${(wkData.maxPain - displaySpot).toFixed(1)} pts` : '—'}
                </span>
              </div>

              {/* Monthly Max Pain */}
              <div
                onClick={() => onSelectExpiry(moExp)}
                className={`px-1.5 py-0.8 rounded text-[11px] mono flex items-center justify-between cursor-pointer transition border ${
                  selectedExpiry === moExp
                    ? 'bg-indigo-500/10 border-indigo-500/40 text-[var(--theme-card-text)]'
                    : 'bg-[var(--theme-card-subsurface)]/60 border-transparent hover:border-indigo-500/30 text-[var(--theme-card-subtitle)]'
                }`}
                title={`Monthly (${moExp}) Max Pain`}
              >
                <div className="flex items-center gap-1">
                  <span className="text-[8.5px] font-black px-1 py-0.2 rounded bg-indigo-500/20 text-indigo-400">MO</span>
                  <span className="font-black text-indigo-400">
                    {moData.maxPain != null ? `${curr}${moData.maxPain.toLocaleString(loc)}` : '—'}
                  </span>
                </div>
                <span className="text-[8.5px]">
                  {moData.maxPain != null ? `${moData.maxPain - displaySpot >= 0 ? '+' : ''}${(moData.maxPain - displaySpot).toFixed(1)} pts` : '—'}
                </span>
              </div>
            </div>
          ) : (
            <>
              <div className="mono text-[16px] font-black text-amber-400 mt-0.5">
                {chainData.maxPain != null ? `${curr}${chainData.maxPain.toLocaleString(loc)}` : '—'}
              </div>
              <div className="text-[9.5px] mono text-[var(--theme-card-subtitle)] mt-0.5">
                {chainData.maxPain != null
                  ? `Diff: ${chainData.maxPain - displaySpot >= 0 ? '+' : ''}${(chainData.maxPain - displaySpot).toFixed(1)} pts`
                  : 'Diff: —'}
              </div>
            </>
          )}
        </div>

        {/* OI Magnets (Support / Resistance) with Dual Weekly vs Monthly view */}
        <div>
          <div className="mono text-[10px] font-bold text-[var(--theme-card-subtitle)] uppercase tracking-wider">
            OI MAGNET LEVELS
          </div>

          {metricMode === 'DUAL' ? (
            <div className="mt-1 space-y-1">
              {/* Weekly Magnets */}
              <div
                onClick={() => onSelectExpiry(wkExp)}
                className={`px-1.5 py-0.8 rounded text-[10px] mono font-bold flex items-center justify-between cursor-pointer transition border ${
                  selectedExpiry === wkExp
                    ? 'bg-amber-500/10 border-amber-500/40 text-[var(--theme-card-text)]'
                    : 'bg-[var(--theme-card-subsurface)]/60 border-transparent hover:border-amber-500/30 text-[var(--theme-card-subtitle)]'
                }`}
                title={`Weekly (${wkExp}) Magnets`}
              >
                <span className="text-[8.5px] font-black px-1 py-0.2 rounded bg-amber-500/20 text-amber-400">WK</span>
                <span className="text-rose-400">R: {wkData.highestCallOIStrike != null ? `${curr}${wkData.highestCallOIStrike.toLocaleString(loc)}` : '—'}</span>
                <span className="text-emerald-400">S: {wkData.highestPutOIStrike != null ? `${curr}${wkData.highestPutOIStrike.toLocaleString(loc)}` : '—'}</span>
              </div>

              {/* Monthly Magnets */}
              <div
                onClick={() => onSelectExpiry(moExp)}
                className={`px-1.5 py-0.8 rounded text-[10px] mono font-bold flex items-center justify-between cursor-pointer transition border ${
                  selectedExpiry === moExp
                    ? 'bg-indigo-500/10 border-indigo-500/40 text-[var(--theme-card-text)]'
                    : 'bg-[var(--theme-card-subsurface)]/60 border-transparent hover:border-indigo-500/30 text-[var(--theme-card-subtitle)]'
                }`}
                title={`Monthly (${moExp}) Magnets`}
              >
                <span className="text-[8.5px] font-black px-1 py-0.2 rounded bg-indigo-500/20 text-indigo-400">MO</span>
                <span className="text-rose-400">R: {moData.highestCallOIStrike != null ? `${curr}${moData.highestCallOIStrike.toLocaleString(loc)}` : '—'}</span>
                <span className="text-emerald-400">S: {moData.highestPutOIStrike != null ? `${curr}${moData.highestPutOIStrike.toLocaleString(loc)}` : '—'}</span>
              </div>
            </div>
          ) : (
            <>
              <div className="text-[11px] mono font-bold flex items-center justify-between mt-1">
                <span className="text-rose-400">RES: {chainData.highestCallOIStrike != null ? `${curr}${chainData.highestCallOIStrike.toLocaleString(loc)}` : '—'}</span>
              </div>
              <div className="text-[11px] mono font-bold flex items-center justify-between mt-0.5">
                <span className="text-emerald-400">SUP: {chainData.highestPutOIStrike != null ? `${curr}${chainData.highestPutOIStrike.toLocaleString(loc)}` : '—'}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
