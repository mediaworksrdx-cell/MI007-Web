// ─── Tracked & Saved Options Strategies Workspace ────────────────────────────
'use client';

import React, { useState, useEffect } from 'react';
import { TrackedStrategy, StrategyLeg } from '@/lib/fno/fnoTypes';
import { findFnoInstrument, parseExpiryDaysToExpiry } from '@/lib/fno/fnoDataService';
import { calculateBSPrice } from '@/lib/fno/blackScholes';
import { getBsmPricingParams } from '@/lib/fno/fnoConfig';
import { useTradeEngine } from '@/lib/tradeEngineContext';
import {
  getTrackedStrategies,
  deleteTrackedStrategy,
  renameTrackedStrategy,
  clearAllTrackedStrategies,
  subscribeToStrategiesUpdates,
} from '@/lib/fno/savedStrategiesService';

interface SavedStrategiesTabProps {
  onLoadStrategy: (strat: TrackedStrategy | StrategyLeg[], name?: string) => void;
  onOpenBuilderTab?: () => void;
}

export function SavedStrategiesTab({
  onLoadStrategy,
  onOpenBuilderTab,
}: SavedStrategiesTabProps) {
  const { getSymbolPrice } = useTradeEngine();
  const [strategies, setStrategies] = useState<TrackedStrategy[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameInput, setRenameInput] = useState<string>('');

  useEffect(() => {
    // Initial fetch
    setStrategies(getTrackedStrategies());

    // Subscribe to real-time additions, updates and deletions
    const unsubscribe = subscribeToStrategiesUpdates((updated) => {
      setStrategies(updated);
    });

    return unsubscribe;
  }, []);

  const handleStartRename = (strat: TrackedStrategy) => {
    setRenamingId(strat.id);
    setRenameInput(strat.name);
  };

  const handleSaveRename = (id: string) => {
    const clean = renameInput.trim();
    if (!clean) return;
    const updated = renameTrackedStrategy(id, clean);
    setStrategies(updated);
    setRenamingId(null);
    setRenameInput('');
  };

  const handleCancelRename = () => {
    setRenamingId(null);
    setRenameInput('');
  };

  const handleDelete = (id: string) => {
    const updated = deleteTrackedStrategy(id);
    setStrategies(updated);
  };

  const handleClearAll = () => {
    if (typeof window !== 'undefined' && window.confirm('Clear all saved strategies?')) {
      const updated = clearAllTrackedStrategies();
      setStrategies(updated);
    }
  };

  const handleLoad = (strat: TrackedStrategy) => {
    onLoadStrategy(strat, strat.name);
    if (onOpenBuilderTab) {
      onOpenBuilderTab();
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[var(--theme-card-surface)] border border-[var(--theme-card-border)] rounded-xl p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--theme-card-border)]">
          <div>
            <h3 className="mono text-[14px] font-black text-[var(--theme-card-text)] uppercase tracking-wider flex items-center gap-2">
              <span>💼 SAVED & TRACKED DERIVATIVES PORTFOLIO</span>
              <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                {strategies.length} ACTIVE
              </span>
            </h3>
            <p className="text-[11px] text-[var(--theme-card-subtitle)] mt-0.5">
              Live tracking of custom-built multi-leg option strategies with real-time simulated P&L, delta risk, and expiry countdown.
            </p>
          </div>
          {strategies.length > 0 && (
            <button
              onClick={handleClearAll}
              className="px-2.5 py-1 rounded text-[10px] mono font-bold text-rose-400 hover:bg-rose-500/10 border border-rose-500/30 transition-colors cursor-pointer"
            >
              Clear All Strategies
            </button>
          )}
        </div>

        {/* Strategies Cards Grid */}
        {strategies.length === 0 ? (
          <div className="text-center py-12 mono text-[12px] text-[var(--theme-card-subtitle)]">
            No saved strategies found. Build an option structure in the Strategy Builder and click &quot;Save & Track Strategy&quot;.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            {strategies.map((strat) => {
              const inst = findFnoInstrument(strat.underlyingSymbol);
              const curr = inst.market === 'USA' ? '$' : inst.market === 'UAE' ? 'AED ' : '₹';
              const loc = inst.market === 'INDIA' ? 'en-IN' : 'en-US';
              const liveQuote = getSymbolPrice(strat.underlyingSymbol);
              const liveSpot = liveQuote && liveQuote.price > 0 ? liveQuote.price : 0;

              let displayPnl = strat.currentPnl;
              if (liveSpot > 0 && strat.legs.length > 0) {
                const bsm = getBsmPricingParams(inst.symbol, inst.market);
                let mtm = 0;
                for (const leg of strat.legs) {
                  const qty = leg.lots * leg.lotSize;
                  const sign = leg.action === 'BUY' ? 1 : -1;
                  if (leg.instrument === 'FUT') {
                    mtm += (liveSpot - leg.entryPrice) * qty * sign;
                  } else {
                    const dte = parseExpiryDaysToExpiry(leg.expiry || strat.expiry, undefined, inst.market);
                    const timeYears = Math.max(1e-6, dte / 365.0);
                    const vol = Math.max(0.08, (leg.iv || bsm.defaultBaseIv * 100) / 100.0);
                    const mark = calculateBSPrice(leg.instrument, {
                      spot: liveSpot,
                      strike: leg.strike,
                      timeYears,
                      rate: bsm.riskFreeRate,
                      dividendYield: bsm.dividendYield,
                      volatility: vol,
                      exerciseStyle: bsm.exerciseStyle,
                    });
                    mtm += (mark - leg.entryPrice) * qty * sign;
                  }
                }
                displayPnl = Math.round(mtm);
              }
              const isProfit = displayPnl >= 0;
              return (
                <div
                  key={strat.id}
                  className="bg-[var(--theme-card-subsurface)] border border-[var(--theme-card-border)] hover:border-emerald-500/40 rounded-xl p-4 transition-all shadow-xs space-y-3"
                >
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[9px] mono font-black px-1.5 py-0.5 rounded border ${
                            strat.category === 'BULLISH'
                              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                              : strat.category === 'BEARISH'
                              ? 'bg-rose-500/15 text-rose-400 border-rose-500/40'
                              : strat.category === 'NEUTRAL'
                              ? 'bg-amber-500/15 text-amber-400 border-amber-500/40'
                              : 'bg-fuchsia-500/15 text-fuchsia-400 border-fuchsia-500/40'
                          }`}
                        >
                          {strat.category}
                        </span>
                        <span className="mono text-[10px] text-[var(--theme-card-subtitle)]">
                          Expiry: {strat.expiry}
                        </span>
                        {(strat.isUnlimitedRisk || strat.maxLoss === 'UNLIMITED') && (
                          <span className="text-[9px] mono font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 border border-rose-500/50">
                            ⚠️ UNLIMITED RISK ({strat.unlimitedRiskSide || 'UNHEDGED'})
                          </span>
                        )}
                      </div>
                      {renamingId === strat.id ? (
                        <div className="flex items-center gap-1.5 mt-1.5">
                          <input
                            type="text"
                            value={renameInput}
                            onChange={(e) => setRenameInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveRename(strat.id);
                              if (e.key === 'Escape') handleCancelRename();
                            }}
                            autoFocus
                            className="px-2.5 py-1 text-xs mono font-bold bg-[var(--theme-card-bg)] border border-emerald-500 rounded-lg text-[var(--theme-card-text)] focus:outline-emerald-500 w-full max-w-[260px]"
                            placeholder="Enter custom strategy name..."
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRename(strat.id)}
                            className="px-2.5 py-1 text-[10px] mono font-bold bg-emerald-500 text-slate-950 rounded-md hover:bg-emerald-400 cursor-pointer shadow-xs"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={handleCancelRename}
                            className="px-2 py-1 text-[10px] mono font-bold bg-slate-500/20 text-slate-300 rounded-md hover:bg-slate-500/30 cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 group mt-1">
                          <h4 className="mono text-[14px] font-black text-[var(--theme-card-text)]">
                            {strat.name}
                          </h4>
                          <button
                            type="button"
                            onClick={() => handleStartRename(strat)}
                            className="text-slate-400 hover:text-emerald-400 opacity-70 group-hover:opacity-100 transition-opacity p-0.5 cursor-pointer text-xs"
                            title="Rename strategy"
                          >
                            ✏️
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Simulated PnL */}
                    <div className="text-right">
                      <div
                        className={`mono text-[16px] font-black ${
                          isProfit ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isProfit ? '+' : ''}{curr}{displayPnl.toLocaleString(loc)}
                      </div>
                      <div className="text-[9.5px] mono text-[var(--theme-card-subtitle)]">
                        {liveSpot > 0 ? `Live ${curr}${liveSpot.toLocaleString(loc)} · ` : ''}POP: {strat.probabilityOfProfit}%
                      </div>
                    </div>
                  </div>

                  {/* Legs Preview */}
                  <div className="bg-[var(--theme-card-surface)] border border-[var(--theme-card-border)] rounded-lg p-2.5 space-y-1 text-[11px] mono">
                    <div className="text-[9px] font-bold text-[var(--theme-card-subtitle)] uppercase tracking-wider mb-1">
                      STRUCTURE LEGS:
                    </div>
                    {strat.legs.map((leg) => (
                      <div key={leg.id} className="flex items-center justify-between">
                        <span
                          className={`font-black ${
                            leg.action === 'BUY' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {leg.action} {leg.lots * leg.lotSize} {leg.instrument} @ {curr}{leg.strike}
                        </span>
                        <span className="text-[var(--theme-card-subtitle)]">
                          {curr}{leg.entryPrice.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Financial Metrics */}
                  <div className="grid grid-cols-3 gap-2 text-center text-[10.5px] mono pt-1 border-t border-[var(--theme-card-border)]/50">
                    <div>
                      <div className="text-[9px] text-[var(--theme-card-subtitle)]">MAX PROFIT</div>
                      <div className="font-bold text-emerald-400 mt-0.5 truncate">
                        {typeof strat.maxProfit === 'number'
                          ? `${curr}${strat.maxProfit.toLocaleString(loc)}`
                          : 'UNLIMITED'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] text-[var(--theme-card-subtitle)]">MAX LOSS</div>
                      <div className="font-bold text-rose-400 mt-0.5 truncate">
                        {typeof strat.maxLoss === 'number'
                          ? `-${curr}${Math.abs(strat.maxLoss).toLocaleString(loc)}`
                          : 'UNLIMITED'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] text-[var(--theme-card-subtitle)]">BREAKEVEN</div>
                      <div className="font-bold text-[var(--theme-card-text)] mt-0.5 truncate">
                        {strat.breakevens.length > 0 ? strat.breakevens.map((b) => `${curr}${b}`).join(', ') : 'None'}
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleStartRename(strat)}
                      className="px-2.5 py-1 rounded text-[10px] mono font-bold text-slate-300 hover:text-emerald-400 hover:bg-emerald-500/10 border border-[var(--theme-card-border)] hover:border-emerald-500/30 transition-colors cursor-pointer flex items-center gap-1"
                      title="Rename this strategy"
                    >
                      <span>✏️</span>
                      <span>Rename</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(strat.id)}
                      className="px-2.5 py-1 rounded text-[10px] mono font-bold text-rose-400 hover:bg-rose-500/10 border border-rose-500/20 hover:border-rose-500/40 transition-colors cursor-pointer"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoad(strat)}
                      className="px-3 py-1 rounded-lg text-[10.5px] mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500 hover:text-slate-950 transition-colors cursor-pointer"
                    >
                      Load into Builder →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
