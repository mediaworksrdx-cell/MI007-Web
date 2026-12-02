// ─── Exact Opstra Definedge Manual Position Adder (Image 2) ──────────────────
'use client';

import React, { useState, useMemo } from 'react';
import { StrategyLeg, TradeAction, InstrumentType, FnoInstrument } from '@/lib/fno/fnoTypes';
import { calculateBSPrice, calculateBSGreeks } from '@/lib/fno/blackScholes';
import { getBsmPricingParams } from '@/lib/fno/fnoConfig';
import { parseExpiryDaysToExpiry } from '@/lib/fno/fnoDataService';

interface ManualPositionBarProps {
  instrument: FnoInstrument;
  spotPrice: number;
  selectedExpiry: string;
  onAddLeg: (leg: StrategyLeg) => void;
}

export function ManualPositionBar({
  instrument,
  spotPrice,
  selectedExpiry,
  onAddLeg,
}: ManualPositionBarProps) {
  const [segment, setSegment] = useState<'OPTIONS' | 'FUTURES'>('OPTIONS');
  const [expiry, setExpiry] = useState<string>(selectedExpiry || instrument.currentExpiry);
  const [action, setAction] = useState<TradeAction>('BUY');
  const [optionType, setOptionType] = useState<'CE' | 'PE'>('CE');
  const [lots, setLots] = useState<number>(1);

  const atmStrike = Math.round(spotPrice / instrument.strikeStep) * instrument.strikeStep;
  const [strike, setStrike] = useState<number>(atmStrike);

  // Available strikes
  const availableStrikes = useMemo(() => {
    const list: number[] = [];
    for (let i = -12; i <= 12; i++) {
      list.push(atmStrike + i * instrument.strikeStep);
    }
    return list;
  }, [atmStrike, instrument.strikeStep]);

  // Estimated Price
  const estimatedPrice = useMemo(() => {
    if (segment === 'FUTURES') return spotPrice;
    const bsmParams = getBsmPricingParams(instrument.symbol, instrument.market);
    const dte = parseExpiryDaysToExpiry(expiry, undefined, instrument.market);
    const timeYears = Math.max(1e-6, dte / 365.0);
    const moneyness = (strike - spotPrice) / spotPrice;
    const iv = Math.max(0.08, bsmParams.defaultBaseIv + (optionType === 'PE' ? -moneyness * 0.12 : moneyness * 0.05));
    const price = calculateBSPrice(optionType, {
      spot: spotPrice,
      strike,
      timeYears,
      rate: bsmParams.riskFreeRate,
      dividendYield: bsmParams.dividendYield,
      volatility: iv,
      exerciseStyle: bsmParams.exerciseStyle,
    });
    return Math.max(0.05, Math.round(price * 20) / 20);
  }, [segment, spotPrice, strike, optionType, expiry, instrument.symbol, instrument.market]);

  const handleAdd = () => {
    const instrumentType: InstrumentType = segment === 'FUTURES' ? 'FUT' : optionType;
    let greeks: StrategyLeg['greeks'] = { delta: 1.0, gamma: 0, theta: 0, vega: 0, rho: 0 };

    if (segment === 'OPTIONS') {
      const bsmParams = getBsmPricingParams(instrument.symbol, instrument.market);
      const dte = parseExpiryDaysToExpiry(expiry, undefined, instrument.market);
      const timeYears = Math.max(1e-6, dte / 365.0);
      greeks = calculateBSGreeks(optionType, {
        spot: spotPrice,
        strike,
        timeYears,
        rate: bsmParams.riskFreeRate,
        dividendYield: bsmParams.dividendYield,
        volatility: bsmParams.defaultBaseIv,
        exerciseStyle: bsmParams.exerciseStyle,
      });
    }

    const newLeg: StrategyLeg = {
      id: `manual-leg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action,
      instrument: instrumentType,
      strike: segment === 'FUTURES' ? spotPrice : strike,
      expiry,
      lots,
      lotSize: instrument.lotSize,
      entryPrice: estimatedPrice,
      currentPrice: estimatedPrice,
      iv: 14.5,
      greeks,
      disabled: false,
    };

    onAddLeg(newLeg);
  };

  return (
    <div className="bg-[var(--theme-card-bg)] text-[var(--theme-card-text)] border border-[var(--theme-card-border)] rounded-xl p-3 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Segment Dropdown */}
        <div className="flex flex-col">
          <select
            value={segment}
            onChange={(e) => setSegment(e.target.value as any)}
            className="text-[13px] font-bold text-[var(--theme-card-text)] border-b-2 border-[var(--theme-card-border)] pb-0.5 bg-[var(--theme-card-bg)] focus:outline-hidden focus:border-blue-500 cursor-pointer"
          >
            <option value="OPTIONS">Options</option>
            <option value="FUTURES">Futures</option>
          </select>
          <span className="text-[9.5px] text-slate-400 mt-0.5">Select Segment</span>
        </div>

        {/* Expiry Dropdown */}
        <div className="flex flex-col">
          <select
            value={expiry}
            onChange={(e) => setExpiry(e.target.value)}
            className="text-[13px] font-bold text-[var(--theme-card-text)] border-b-2 border-[var(--theme-card-border)] pb-0.5 bg-[var(--theme-card-bg)] focus:outline-hidden focus:border-blue-500 cursor-pointer"
          >
            {instrument.expiries.map((exp) => (
              <option key={exp} value={exp}>
                {exp}
              </option>
            ))}
          </select>
          <span className="text-[9.5px] text-slate-400 mt-0.5">Select Expiry</span>
        </div>

        {/* Buy / Sell Radio */}
        <div className="flex items-center gap-3 text-[12px] font-semibold text-[var(--theme-card-text)]">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="opstra-action"
              checked={action === 'BUY'}
              onChange={() => setAction('BUY')}
              className="accent-emerald-500 cursor-pointer w-3.5 h-3.5"
            />
            <span>Buy</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="opstra-action"
              checked={action === 'SELL'}
              onChange={() => setAction('SELL')}
              className="accent-rose-500 cursor-pointer w-3.5 h-3.5"
            />
            <span>Sell</span>
          </label>
        </div>

        {/* Strike & Option Type (If Options) */}
        {segment === 'OPTIONS' && (
          <>
            <div className="flex flex-col">
              <select
                value={strike}
                onChange={(e) => setStrike(Number(e.target.value))}
                className="text-[13px] font-bold text-[var(--theme-card-text)] border-b-2 border-[var(--theme-card-border)] pb-0.5 bg-[var(--theme-card-bg)] focus:outline-hidden focus:border-blue-500 cursor-pointer"
              >
                {availableStrikes.map((s) => (
                  <option key={s} value={s}>
                    {s} {s === atmStrike ? '(ATM)' : ''}
                  </option>
                ))}
              </select>
              <span className="text-[9.5px] text-slate-400 mt-0.5">Select Strike</span>
            </div>

            <div className="flex flex-col">
              <select
                value={optionType}
                onChange={(e) => setOptionType(e.target.value as any)}
                className="text-[13px] font-bold text-[var(--theme-card-text)] border-b-2 border-[var(--theme-card-border)] pb-0.5 bg-[var(--theme-card-bg)] focus:outline-hidden focus:border-blue-500 cursor-pointer"
              >
                <option value="CE">CE</option>
                <option value="PE">PE</option>
              </select>
              <span className="text-[9.5px] text-slate-400 mt-0.5">Option Type</span>
            </div>
          </>
        )}

        {/* Lot Qty Stepper */}
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-slate-400">Lot Qty.</span>
          <div className="flex items-center border border-[var(--theme-card-border)] rounded-lg overflow-hidden bg-[var(--theme-card-surface)]">
            <button
              type="button"
              onClick={() => setLots((q) => Math.max(1, q - 1))}
              className="px-2.5 py-0.5 text-slate-400 hover:text-[var(--theme-card-text)] text-[13px] font-bold cursor-pointer"
            >
              -
            </button>
            <span className="px-3 py-0.5 text-[12px] font-bold text-[var(--theme-card-text)] border-x border-[var(--theme-card-border)] min-w-[28px] text-center font-mono">
              {lots}
            </span>
            <button
              type="button"
              onClick={() => setLots((q) => q + 1)}
              className="px-2.5 py-0.5 text-slate-400 hover:text-[var(--theme-card-text)] text-[13px] font-bold cursor-pointer"
            >
              +
            </button>
          </div>
        </div>

        {/* Price display */}
        <div className="text-[12px] font-semibold text-slate-400">
          <span>{segment === 'FUTURES' ? 'Futures Price: ' : 'Est. LTP: '}</span>
          <span className="text-[var(--theme-card-text)] font-mono font-bold tabular-nums">
            {estimatedPrice.toFixed(2)}
          </span>
        </div>

        {/* Institutional Blue [ ADD POSITION ] Button */}
        <button
          type="button"
          onClick={handleAdd}
          style={{ color: '#FFFFFF' }}
          className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] px-5 py-2 rounded-lg transition-colors cursor-pointer uppercase tracking-wider shadow-xs"
        >
          ADD POSITION
        </button>
      </div>
    </div>
  );
}
