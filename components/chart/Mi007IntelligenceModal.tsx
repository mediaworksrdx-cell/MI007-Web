'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Candle } from '@/lib/types';
import { generateMi007Intelligence } from '@/lib/mi007/mi007Intelligence';
import {
  BacktestStrategyId,
  compareMi007Strategies,
  Mi007BacktestResult,
  runMi007Backtest,
  StrategyRankingEntry,
} from '@/lib/mi007/mi007Backtest';
import {
  computeBrokerOrderTicket,
  formatBrokerMoney,
  formatBrokerPrice,
  getInstrumentBrokerSpec,
} from '@/lib/mi007/brokerSizing';

interface Mi007IntelligenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  candles: Candle[];
  symbol: string;
  timeframe: string;
  theme?: 'dark' | 'light';
}

export function Mi007IntelligenceModal({
  isOpen,
  onClose,
  candles,
  symbol,
  timeframe,
  theme = 'dark',
}: Mi007IntelligenceModalProps) {
  const brokerSpec = useMemo(() => getInstrumentBrokerSpec(symbol), [symbol]);

  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<'intelligence' | 'backtest'>('intelligence');
  const [strategyId, setStrategyId] = useState<BacktestStrategyId>('MI007_CONFLUENCE');
  const [targetRR, setTargetRR] = useState<number>(2.5);
  const [capital, setCapital] = useState<number>(brokerSpec.defaultCapital);
  const [riskPct, setRiskPct] = useState<number>(1.0);
  const [brokerageBps, setBrokerageBps] = useState<number>(5);
  const [slippageBps, setSlippageBps] = useState<number>(5);
  const [btResult, setBtResult] = useState<Mi007BacktestResult | null>(null);
  const [rankings, setRankings] = useState<StrategyRankingEntry[] | null>(null);
  const [btError, setBtError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Sync default capital when switching market currency
  useEffect(() => {
    setCapital(brokerSpec.defaultCapital);
  }, [brokerSpec.defaultCapital]);

  // Escape key closes modal cleanly
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const report = useMemo(() => {
    if (!isOpen || candles.length < 30) return null;
    return generateMi007Intelligence(candles, { symbol, timeframe });
  }, [isOpen, candles, symbol, timeframe]);

  const liveTicket = useMemo(() => {
    if (!report) return null;
    const entryMid =
      report.entryZone[0] > 0 && report.entryZone[1] > 0
        ? (report.entryZone[0] + report.entryZone[1]) / 2
        : report.lastClosedPrice;
    return computeBrokerOrderTicket({
      symbol,
      direction: report.marketDirection,
      entryPrice: entryMid,
      stopLoss: report.stopLoss,
      target1: report.target1,
      target2: report.target2,
      target3: report.target3,
      capital,
      riskPct,
    });
  }, [report, symbol, capital, riskPct]);

  if (!isOpen || !mounted) return null;

  const isDark = theme === 'dark';
  const bg = isDark ? 'bg-[#0F172A] text-slate-100 border-slate-700/90' : 'bg-white text-slate-900 border-slate-200';
  const card = isDark ? 'bg-slate-800/75 border-slate-700/80' : 'bg-slate-50 border-slate-200';
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';
  const inputCls = isDark
    ? 'bg-slate-900 border-slate-700 text-slate-100'
    : 'bg-white border-slate-300 text-slate-900';

  const handleRunBacktest = () => {
    setBtError(null);
    if (!candles || candles.length < 30) {
      setBtError('At least 30 closed OHLCV candles are required to run a backtest.');
      return;
    }
    try {
      const res = runMi007Backtest(candles, {
        symbol,
        timeframe,
        strategyId,
        targetRR,
        initialCapital: capital,
        riskPerTradePct: riskPct,
        brokerageBps,
        slippageBps,
      });
      setBtResult(res);
    } catch (err) {
      setBtError(err instanceof Error ? err.message : 'Failed to run backtest.');
    }
  };

  const handleCompareAll = () => {
    setBtError(null);
    if (!candles || candles.length < 30) {
      setBtError('At least 30 closed OHLCV candles are required to compare strategies.');
      return;
    }
    try {
      const cmp = compareMi007Strategies(candles, {
        symbol,
        timeframe,
        targetRR,
        initialCapital: capital,
        riskPerTradePct: riskPct,
        brokerageBps,
        slippageBps,
      });
      setRankings(cmp.rankings);
      setBtResult(cmp.results[strategyId]);
    } catch (err) {
      setBtError(err instanceof Error ? err.message : 'Failed to compare strategies.');
    }
  };

  const dirColor =
    report?.marketDirection === 'BULLISH'
      ? isDark
        ? 'text-emerald-300 border-emerald-500/45 bg-emerald-950/45'
        : 'text-emerald-800 border-emerald-300 bg-emerald-50'
      : report?.marketDirection === 'BEARISH'
      ? isDark
        ? 'text-rose-300 border-rose-500/45 bg-rose-950/45'
        : 'text-rose-800 border-rose-300 bg-rose-50'
      : isDark
      ? 'text-amber-300 border-amber-500/45 bg-amber-950/45'
      : 'text-amber-800 border-amber-300 bg-amber-50';

  const portalTarget = (typeof document !== 'undefined' && document.fullscreenElement) || document.body;

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-6xl max-h-[90vh] flex flex-col rounded-xl border shadow-2xl overflow-hidden ${bg}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header — always pinned cleanly above navbar */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b shrink-0 ${
            isDark ? 'border-slate-700/90 bg-slate-900/95' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-2 py-0.5 text-[11px] font-extrabold tracking-wide rounded bg-amber-500/20 text-amber-400 border border-amber-500/40 shrink-0">
              MI-007 LAB
            </span>
            <h2 className="text-sm sm:text-base font-bold truncate">
              {symbol} · {timeframe} — Institutional Intelligence &amp; Backtest Engine
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('intelligence')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer ${
                activeTab === 'intelligence'
                  ? 'bg-sky-500 text-white shadow-xs'
                  : isDark
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-200/80 text-slate-700 hover:bg-slate-300/80'
              }`}
            >
              AI Market Intelligence
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('backtest');
                if (!btResult && candles.length >= 30) {
                  handleRunBacktest();
                }
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer ${
                activeTab === 'backtest'
                  ? 'bg-sky-500 text-white shadow-xs'
                  : isDark
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-200/80 text-slate-700 hover:bg-slate-300/80'
              }`}
            >
              Backtest &amp; Strategy Ranking
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close MI-007 Lab"
              className={`ml-1 px-2.5 py-1.5 text-xs font-bold rounded-md border transition cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeTab === 'intelligence' && (
            <>
              {!report || !liveTicket ? (
                <div className={`p-6 rounded-lg border text-center text-sm ${card} ${muted}`}>
                  At least 30 closed OHLCV candles are required to generate Market Intelligence - 007 analysis.
                </div>
              ) : (
                <>
                  {/* Top Summary Grid — crisp alignment & high contrast */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                    <div className={`p-4 rounded-lg border flex flex-col justify-between ${dirColor}`}>
                      <div>
                        <div className="text-[11px] uppercase tracking-wider font-bold opacity-80">
                          Market Direction
                        </div>
                        <div className="flex items-center gap-2.5 mt-1.5">
                          <span className="text-2xl font-extrabold tracking-tight">{report.marketDirection}</span>
                          <span
                            className={`px-2 py-0.5 text-[11px] font-extrabold rounded ${
                              liveTicket.side === 'BUY'
                                ? 'bg-emerald-500 text-white'
                                : 'bg-rose-500 text-white'
                            }`}
                          >
                            {liveTicket.side}
                          </span>
                        </div>
                      </div>
                      <div className="text-xs mt-3 pt-2.5 border-t border-current/15 flex flex-wrap items-center justify-between gap-1">
                        <span>
                          Last Close:{' '}
                          <strong className="font-mono">
                            {formatBrokerPrice(report.lastClosedPrice, liveTicket.currency, liveTicket.decimals)}
                          </strong>
                        </span>
                        <span className="font-mono text-[11px] opacity-90">MTF: {report.mtf.alignment}</span>
                      </div>
                    </div>

                    <div className={`p-4 rounded-lg border flex flex-col justify-between ${card}`}>
                      <div>
                        <div className={`text-[11px] uppercase tracking-wider font-bold ${muted}`}>
                          Calibrated Confidence Score
                        </div>
                        <div className="flex items-baseline gap-2.5 mt-1.5">
                          <span className="text-2xl font-extrabold text-amber-400">
                            {report.confidence.calibratedScore}%
                          </span>
                          <span className={`text-xs font-mono ${muted}`}>
                            (Raw: {report.confidence.rawScore}%)
                          </span>
                        </div>
                      </div>
                      <div className={`text-[11px] mt-3 pt-2.5 border-t ${isDark ? 'border-slate-700/80' : 'border-slate-200'} ${muted} leading-relaxed`}>
                        {report.confidence.calibrationNote}
                      </div>
                    </div>

                    <div className={`p-4 rounded-lg border ${card}`}>
                      <div className={`text-[11px] uppercase tracking-wider font-bold mb-2 ${muted}`}>
                        Trade Parameters (Entry / SL / TP1–TP3)
                      </div>
                      <div className="space-y-1.5 text-xs font-mono">
                        <div className="flex items-center justify-between gap-2">
                          <span className={muted}>Entry Zone</span>
                          <span className="font-bold">
                            {formatBrokerPrice(report.entryZone[0], liveTicket.currency, liveTicket.decimals)} –{' '}
                            {formatBrokerPrice(report.entryZone[1], liveTicket.currency, liveTicket.decimals)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className={muted}>Stop Loss</span>
                          <span className="font-bold text-rose-400">
                            {formatBrokerPrice(report.stopLoss, liveTicket.currency, liveTicket.decimals)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className={muted}>TP1 ({report.riskReward1}R)</span>
                          <span className="font-bold text-emerald-400">
                            {formatBrokerPrice(report.target1, liveTicket.currency, liveTicket.decimals)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className={muted}>TP2 ({report.riskReward2}R)</span>
                          <span className="font-bold text-emerald-400">
                            {formatBrokerPrice(report.target2, liveTicket.currency, liveTicket.decimals)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className={muted}>TP3 ({report.riskReward3}R)</span>
                          <span className="font-bold text-emerald-400">
                            {formatBrokerPrice(report.target3, liveTicket.currency, liveTicket.decimals)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Broker-Style Execution Ticket & Position Sizer */}
                  <div className={`p-4 rounded-lg border ${card}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-sky-400">
                          Broker Order Ticket &amp; Position Sizing
                        </span>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-extrabold rounded ${
                            liveTicket.side === 'BUY'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                          }`}
                        >
                          {liveTicket.side === 'BUY' ? 'LONG (BUY → SELL)' : 'SHORT (SELL → BUY)'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <label className="flex items-center gap-1.5">
                          <span className={muted}>Capital ({liveTicket.currency.trim()}):</span>
                          <input
                            type="number"
                            min={1000}
                            step={10000}
                            value={capital}
                            onChange={(e) => setCapital(Math.max(100, Number(e.target.value) || 0))}
                            className={`w-28 px-2 py-1 text-xs font-mono font-bold rounded border ${inputCls}`}
                          />
                        </label>
                        <label className="flex items-center gap-1.5">
                          <span className={muted}>Risk %:</span>
                          <input
                            type="number"
                            min={0.25}
                            max={10}
                            step={0.25}
                            value={riskPct}
                            onChange={(e) => setRiskPct(Math.max(0.1, Math.min(20, Number(e.target.value) || 1)))}
                            className={`w-16 px-2 py-1 text-xs font-mono font-bold rounded border ${inputCls}`}
                          />
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs font-mono">
                      <div className={`p-2.5 rounded-md border ${isDark ? 'bg-slate-900/70 border-slate-700/80' : 'bg-white border-slate-200'}`}>
                        <div className={`text-[10px] uppercase font-sans font-semibold ${muted}`}>Quantity</div>
                        <div className="text-sm font-extrabold mt-0.5">
                          {liveTicket.quantity.toLocaleString()} {brokerSpec.isDerivativeLot ? 'qty' : 'sh'}
                        </div>
                        <div className={`text-[10px] mt-0.5 ${muted}`}>
                          {brokerSpec.isDerivativeLot
                            ? `${liveTicket.lots} lot${liveTicket.lots > 1 ? 's' : ''} × ${liveTicket.lotSize}`
                            : 'Cash / Spot unit'}
                        </div>
                      </div>

                      <div className={`p-2.5 rounded-md border ${isDark ? 'bg-slate-900/70 border-slate-700/80' : 'bg-white border-slate-200'}`}>
                        <div className={`text-[10px] uppercase font-sans font-semibold ${muted}`}>
                          {liveTicket.side === 'BUY' ? 'Buy Price (Entry)' : 'Buy Price (Cover TP1)'}
                        </div>
                        <div className="text-sm font-extrabold text-emerald-400 mt-0.5">
                          {formatBrokerPrice(liveTicket.buyPrice, liveTicket.currency, liveTicket.decimals)}
                        </div>
                        <div className={`text-[10px] mt-0.5 ${muted}`}>
                          {liveTicket.side === 'BUY' ? 'Limit / Market Entry' : 'Target Exit Buy'}
                        </div>
                      </div>

                      <div className={`p-2.5 rounded-md border ${isDark ? 'bg-slate-900/70 border-slate-700/80' : 'bg-white border-slate-200'}`}>
                        <div className={`text-[10px] uppercase font-sans font-semibold ${muted}`}>
                          {liveTicket.side === 'SELL' ? 'Sell Price (Entry)' : 'Sell Price (Target TP1)'}
                        </div>
                        <div className="text-sm font-extrabold text-rose-400 mt-0.5">
                          {formatBrokerPrice(liveTicket.sellPrice, liveTicket.currency, liveTicket.decimals)}
                        </div>
                        <div className={`text-[10px] mt-0.5 ${muted}`}>
                          {liveTicket.side === 'SELL' ? 'Short Entry Price' : 'Target Exit Sell'}
                        </div>
                      </div>

                      <div className={`p-2.5 rounded-md border ${isDark ? 'bg-slate-900/70 border-slate-700/80' : 'bg-white border-slate-200'}`}>
                        <div className={`text-[10px] uppercase font-sans font-semibold ${muted}`}>Order Value</div>
                        <div className="text-sm font-extrabold mt-0.5">
                          {formatBrokerMoney(liveTicket.orderValue, liveTicket.currency)}
                        </div>
                        <div className={`text-[10px] mt-0.5 ${muted}`}>Notional Exposure</div>
                      </div>

                      <div className={`p-2.5 rounded-md border ${isDark ? 'bg-slate-900/70 border-slate-700/80' : 'bg-white border-slate-200'}`}>
                        <div className={`text-[10px] uppercase font-sans font-semibold ${muted}`}>Max Risk (SL)</div>
                        <div className="text-sm font-extrabold text-rose-400 mt-0.5">
                          -{formatBrokerMoney(liveTicket.maxRiskAmount, liveTicket.currency)}
                        </div>
                        <div className={`text-[10px] mt-0.5 ${muted}`}>
                          SL {formatBrokerPrice(liveTicket.stopLoss, liveTicket.currency, liveTicket.decimals)}
                        </div>
                      </div>

                      <div className={`p-2.5 rounded-md border ${isDark ? 'bg-slate-900/70 border-slate-700/80' : 'bg-white border-slate-200'}`}>
                        <div className={`text-[10px] uppercase font-sans font-semibold ${muted}`}>Est. Profit (TP1 / TP2)</div>
                        <div className="text-sm font-extrabold text-emerald-400 mt-0.5">
                          +{formatBrokerMoney(liveTicket.estProfitTp1, liveTicket.currency)}
                        </div>
                        <div className={`text-[10px] mt-0.5 text-emerald-400/80`}>
                          TP2: +{formatBrokerMoney(liveTicket.estProfitTp2, liveTicket.currency)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Indicators & MTF */}
                  <div className={`p-4 rounded-lg border ${card}`}>
                    <div className="text-xs font-bold uppercase tracking-wider mb-2.5 text-sky-400">
                      Technical Indicators &amp; Multi-Timeframe Snapshot
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div><span className={muted}>RSI (14):</span> <span className="font-mono font-semibold">{report.indicators.rsi14 ?? '—'}</span> ({report.indicators.rsiState})</div>
                      <div><span className={muted}>MACD:</span> <span className="font-mono font-semibold">{report.indicators.macdState}</span></div>
                      <div><span className={muted}>MA Stack:</span> <span className="font-mono font-semibold">{report.indicators.maTrend}</span></div>
                      <div><span className={muted}>ATR(14):</span> <span className="font-mono font-semibold">{report.indicators.atr14} ({report.indicators.atrPct}%)</span></div>
                      <div><span className={muted}>HTF ({report.mtf.htfTimeframe}):</span> <span className="font-semibold">{report.mtf.htfBias}</span></div>
                      <div><span className={muted}>HTF Zone:</span> <span className="font-semibold">{report.mtf.htfPremiumDiscount}</span></div>
                      <div><span className={muted}>VP POC:</span> <span className="font-mono font-semibold">{report.mi007.volumeProfile.fixedRange.poc}</span></div>
                      <div><span className={muted}>Mitigation / S&amp;D:</span> <span className="font-mono font-semibold">{report.mi007.smc.mitigationBlocks?.length ?? 0} MB / {report.mi007.smc.supplyDemandZones?.length ?? 0} S&amp;D</span></div>
                    </div>
                  </div>

                  {/* Supporting Evidence & Invalidating Conditions */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div className={`p-4 rounded-lg border ${card}`}>
                      <div className="text-xs font-bold uppercase tracking-wider mb-2.5 text-emerald-400">
                        Supporting Technical Evidence
                      </div>
                      <ul className="space-y-2 text-xs">
                        {report.supportingEvidence.map((ev, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 mt-0.5 ${
                                ev.polarity === 'BULLISH'
                                  ? 'bg-emerald-500/20 text-emerald-400'
                                  : ev.polarity === 'BEARISH'
                                  ? 'bg-rose-500/20 text-rose-400'
                                  : 'bg-slate-600/30 text-slate-300'
                              }`}
                            >
                              {ev.category}
                            </span>
                            <span className="leading-relaxed">{ev.summary}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className={`p-4 rounded-lg border ${card}`}>
                      <div className="text-xs font-bold uppercase tracking-wider mb-2.5 text-rose-400">
                        Invalidating Conditions
                      </div>
                      <ul className="space-y-2 text-xs">
                        {report.invalidatingConditions.map((cond, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-rose-400 font-bold">•</span>
                            <span className="leading-relaxed">{cond}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {activeTab === 'backtest' && (
            <>
              {/* Backtest & Broker Controls */}
              <div className={`p-4 rounded-lg border ${card} flex flex-wrap items-end gap-3`}>
                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${muted}`}>Strategy</label>
                  <select
                    value={strategyId}
                    onChange={(e) => setStrategyId(e.target.value as BacktestStrategyId)}
                    className={`px-2.5 py-1.5 text-xs rounded border ${inputCls}`}
                  >
                    <option value="MI007_CONFLUENCE">MI-007 Full Confluence</option>
                    <option value="SMC_OB_FVG">SMC Order Block + FVG</option>
                    <option value="SMC_SWEEP_CHOCH">SMC Liquidity Sweep + CHoCH</option>
                    <option value="SMC_BREAKER_IFVG">SMC Breaker + IFVG</option>
                  </select>
                </div>

                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${muted}`}>
                    Capital ({brokerSpec.currency.trim()})
                  </label>
                  <input
                    type="number"
                    min={1000}
                    step={10000}
                    value={capital}
                    onChange={(e) => setCapital(Math.max(100, Number(e.target.value) || 0))}
                    className={`w-28 px-2.5 py-1.5 text-xs font-mono rounded border ${inputCls}`}
                  />
                </div>

                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${muted}`}>Risk %</label>
                  <input
                    type="number"
                    min={0.25}
                    max={10}
                    step={0.25}
                    value={riskPct}
                    onChange={(e) => setRiskPct(Math.max(0.1, Math.min(20, Number(e.target.value) || 1)))}
                    className={`w-16 px-2.5 py-1.5 text-xs font-mono rounded border ${inputCls}`}
                  />
                </div>

                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${muted}`}>Target R:R</label>
                  <select
                    value={targetRR}
                    onChange={(e) => setTargetRR(Number(e.target.value))}
                    className={`px-2.5 py-1.5 text-xs rounded border ${inputCls}`}
                  >
                    <option value={2.0}>1:2.0</option>
                    <option value={2.5}>1:2.5</option>
                    <option value={3.0}>1:3.0</option>
                    <option value={4.0}>1:4.0</option>
                  </select>
                </div>

                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${muted}`}>Brokerage (bps)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={brokerageBps}
                    onChange={(e) => setBrokerageBps(Number(e.target.value))}
                    className={`w-16 px-2.5 py-1.5 text-xs font-mono rounded border ${inputCls}`}
                  />
                </div>

                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${muted}`}>Slippage (bps)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={slippageBps}
                    onChange={(e) => setSlippageBps(Number(e.target.value))}
                    className={`w-16 px-2.5 py-1.5 text-xs font-mono rounded border ${inputCls}`}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleRunBacktest}
                  className="px-3.5 py-1.5 text-xs font-bold rounded bg-emerald-500 hover:bg-emerald-600 text-slate-950 transition cursor-pointer"
                >
                  Run Backtest
                </button>
                <button
                  type="button"
                  onClick={handleCompareAll}
                  className="px-3.5 py-1.5 text-xs font-bold rounded bg-amber-500 hover:bg-amber-600 text-slate-950 transition cursor-pointer"
                >
                  Compare &amp; Rank All 4
                </button>
              </div>

              {/* Backtest Error */}
              {btError && (
                <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs font-medium">
                  {btError}
                </div>
              )}

              {/* Backtest Metrics */}
              {btResult && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className={`p-3 rounded-lg border ${card}`}>
                      <div className={`text-[11px] ${muted}`}>Win Rate / Loss Rate</div>
                      <div className="text-lg font-bold font-mono text-emerald-400">
                        {btResult.winRate}% <span className="text-xs text-rose-400">/ {btResult.lossRate}%</span>
                      </div>
                      <div className={`text-[11px] ${muted}`}>{btResult.totalTrades} total trades</div>
                    </div>
                    <div className={`p-3 rounded-lg border ${card}`}>
                      <div className={`text-[11px] ${muted}`}>Profit Factor</div>
                      <div className="text-lg font-bold font-mono text-sky-400">{btResult.profitFactor}</div>
                      <div className={`text-[11px] ${muted}`}>Expectancy: {btResult.expectancyR}R</div>
                    </div>
                    <div className={`p-3 rounded-lg border ${card}`}>
                      <div className={`text-[11px] ${muted}`}>Max Drawdown</div>
                      <div className="text-lg font-bold font-mono text-rose-400">-{btResult.maxDrawdownPct}%</div>
                      <div className={`text-[11px] ${muted}`}>Max Consec. Losses: {btResult.maxConsecutiveLosses}</div>
                    </div>
                    <div className={`p-3 rounded-lg border ${card}`}>
                      <div className={`text-[11px] ${muted}`}>Net P&amp;L (After Costs)</div>
                      <div
                        className={`text-lg font-bold font-mono ${
                          btResult.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {btResult.finalCapital - btResult.initialCapital >= 0 ? '+' : ''}
                        {formatBrokerMoney(btResult.finalCapital - btResult.initialCapital, brokerSpec.currency)}
                      </div>
                      <div className={`text-[11px] ${muted}`}>
                        {btResult.netReturnPct >= 0 ? '+' : ''}
                        {btResult.netReturnPct}% · Final: {formatBrokerMoney(btResult.finalCapital, brokerSpec.currency)}
                      </div>
                    </div>
                  </div>

                  {/* Condition Breakdown */}
                  <div className={`p-4 rounded-lg border ${card}`}>
                    <div className="text-xs font-bold uppercase tracking-wider mb-2 text-sky-400">
                      Performance by Market Condition
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      {btResult.conditionBreakdown.map((c) => (
                        <div
                          key={c.condition}
                          className={`p-2.5 rounded border ${
                            isDark ? 'border-slate-700 bg-slate-900/50' : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="font-bold">{c.condition}</div>
                          <div className={muted}>
                            Trades: {c.trades} · Win: {c.winRate}%
                          </div>
                          <div className="font-mono">
                            PF: {c.profitFactor} · Net: {c.netR}R
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Broker Trade Execution Blotter (Quantities, Buy Price, Sell Price, P&L) */}
                  {btResult.trades && btResult.trades.length > 0 && (
                    <div className={`p-4 rounded-lg border ${card} overflow-x-auto`}>
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                          Broker Order Execution Blotter — Recent Trades ({btResult.trades.length} total)
                        </div>
                        <span className={`text-[11px] font-mono ${muted}`}>
                          Sized at {formatBrokerMoney(capital, brokerSpec.currency)} · {riskPct}% risk
                          {brokerSpec.isDerivativeLot ? ` · Lot ${brokerSpec.lotSize}` : ''}
                        </span>
                      </div>
                      <table className="w-full text-xs font-mono text-left border-collapse">
                        <thead>
                          <tr
                            className={`border-b text-[10px] uppercase ${
                              isDark ? 'border-slate-700 text-slate-400' : 'border-slate-200 text-slate-500'
                            }`}
                          >
                            <th className="py-1.5 pr-2">#</th>
                            <th className="py-1.5 pr-2">Side</th>
                            <th className="py-1.5 pr-2 text-right">Qty</th>
                            <th className="py-1.5 pr-2 text-right">Buy Price</th>
                            <th className="py-1.5 pr-2 text-right">Sell Price</th>
                            <th className="py-1.5 pr-2 text-right">Stop Loss</th>
                            <th className="py-1.5 pr-2 text-right">Target</th>
                            <th className="py-1.5 pr-2 text-center">Status</th>
                            <th className="py-1.5 text-right">Net P&amp;L</th>
                          </tr>
                        </thead>
                        <tbody>
                          {btResult.trades
                            .slice(-15)
                            .reverse()
                            .map((t, i) => {
                              const tTicket = computeBrokerOrderTicket({
                                symbol,
                                direction: t.direction,
                                entryPrice: t.entryPrice,
                                stopLoss: t.stopLoss,
                                target1: t.takeProfit,
                                capital,
                                riskPct,
                              });
                              const isLong = t.direction === 'BULLISH';
                              const buyPx = isLong ? t.entryPrice : t.exitPrice;
                              const sellPx = isLong ? t.exitPrice : t.entryPrice;
                              return (
                                <tr
                                  key={t.id || i}
                                  className={`border-b ${isDark ? 'border-slate-800/80' : 'border-slate-100'}`}
                                >
                                  <td className={`py-1.5 pr-2 ${muted}`}>{btResult.trades.length - i}</td>
                                  <td className="py-1.5 pr-2">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                        isLong
                                          ? 'bg-emerald-500/20 text-emerald-400'
                                          : 'bg-rose-500/20 text-rose-400'
                                      }`}
                                    >
                                      {isLong ? 'BUY' : 'SELL'}
                                    </span>
                                  </td>
                                  <td className="py-1.5 pr-2 text-right font-bold">
                                    {tTicket.quantity.toLocaleString()}
                                  </td>
                                  <td className="py-1.5 pr-2 text-right text-emerald-400">
                                    {formatBrokerPrice(buyPx, brokerSpec.currency, brokerSpec.decimals)}
                                  </td>
                                  <td className="py-1.5 pr-2 text-right text-rose-400">
                                    {formatBrokerPrice(sellPx, brokerSpec.currency, brokerSpec.decimals)}
                                  </td>
                                  <td className={`py-1.5 pr-2 text-right ${muted}`}>
                                    {formatBrokerPrice(t.stopLoss, brokerSpec.currency, brokerSpec.decimals)}
                                  </td>
                                  <td className={`py-1.5 pr-2 text-right ${muted}`}>
                                    {formatBrokerPrice(t.takeProfit, brokerSpec.currency, brokerSpec.decimals)}
                                  </td>
                                  <td className="py-1.5 pr-2 text-center">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                        t.outcome === 'WIN'
                                          ? 'bg-emerald-500/20 text-emerald-400'
                                          : t.outcome === 'LOSS'
                                          ? 'bg-rose-500/20 text-rose-400'
                                          : 'bg-slate-600/30 text-slate-300'
                                      }`}
                                    >
                                      {t.outcome}
                                    </span>
                                  </td>
                                  <td
                                    className={`py-1.5 text-right font-bold ${
                                      t.pnlAbs >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                    }`}
                                  >
                                    {t.pnlAbs >= 0 ? '+' : ''}
                                    {formatBrokerMoney(t.pnlAbs, brokerSpec.currency)}
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Strategy Comparison Ranking Table (All 4 MI-007 Strategies) */}
              {rankings && (
                <div className={`p-4 rounded-lg border ${card} overflow-x-auto`}>
                  <div className="text-xs font-bold uppercase tracking-wider mb-2 text-amber-400">
                    Strategy Comparison &amp; Ranking (All 4 MI-007 Strategies)
                  </div>
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className={`border-b ${isDark ? 'border-slate-700 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                        <th className="py-1.5 pr-3">Rank</th>
                        <th className="py-1.5 pr-3">Strategy</th>
                        <th className="py-1.5 pr-3">Trades</th>
                        <th className="py-1.5 pr-3">Win %</th>
                        <th className="py-1.5 pr-3">Profit Factor</th>
                        <th className="py-1.5 pr-3">Expectancy</th>
                        <th className="py-1.5 pr-3">Max DD</th>
                        <th className="py-1.5 pr-3">Net Return</th>
                        <th className="py-1.5 pr-3">Est. P&amp;L</th>
                        <th className="py-1.5">Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rankings.map((r) => {
                        const estPnl = (capital * r.netReturnPct) / 100;
                        return (
                          <tr key={r.strategyId} className={`border-b ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
                            <td className="py-1.5 pr-3 font-bold text-amber-400">#{r.rank}</td>
                            <td className="py-1.5 pr-3 font-semibold">{r.label}</td>
                            <td className="py-1.5 pr-3 font-mono">{r.totalTrades}</td>
                            <td className="py-1.5 pr-3 font-mono">{r.winRate}%</td>
                            <td className="py-1.5 pr-3 font-mono">{r.profitFactor}</td>
                            <td className="py-1.5 pr-3 font-mono">{r.expectancyR}R</td>
                            <td className="py-1.5 pr-3 font-mono text-rose-400">-{r.maxDrawdownPct}%</td>
                            <td className={`py-1.5 pr-3 font-mono ${r.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {r.netReturnPct >= 0 ? '+' : ''}
                              {r.netReturnPct}%
                            </td>
                            <td className={`py-1.5 pr-3 font-mono font-bold ${estPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {estPnl >= 0 ? '+' : ''}
                              {formatBrokerMoney(estPnl, brokerSpec.currency)}
                            </td>
                            <td className="py-1.5 font-mono font-bold">{r.compositeScore}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, portalTarget);
}
