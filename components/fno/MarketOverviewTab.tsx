// ─── F&O Market Overview & Futures Term Structure Workspace ─────────────────
'use client';

import React, { useEffect, useMemo } from 'react';
import {
  FnoInstrument,
  OptionChainData,
  FuturesTermStructure,
} from '@/lib/fno/fnoTypes';
import { useTradeEngine } from '@/lib/tradeEngineContext';

interface MarketOverviewTabProps {
  instrument: FnoInstrument;
  chainData: OptionChainData;
  termStructure: FuturesTermStructure;
  onSelectStrike?: (strike: number) => void;
  onOpenChainTab?: () => void;
  onOpenBuildupTab?: () => void;
}

export function MarketOverviewTab({
  instrument,
  chainData,
  termStructure,
  onOpenChainTab,
  onOpenBuildupTab,
}: MarketOverviewTabProps) {
  const curr = instrument.market === 'USA' ? '$' : instrument.market === 'UAE' ? 'AED ' : '₹';
  const loc = instrument.market === 'INDIA' ? 'en-IN' : 'en-US';
  const oiSuffix = instrument.market === 'INDIA' ? ' L' : ' K';
  const oiDivisor = instrument.market === 'INDIA' ? 100000 : 1000;
  const contractsUnit = instrument.market === 'INDIA' ? 'Lakh Contracts' : 'Contracts';

  const { getSymbolPrice, requestQuoteFetch } = useTradeEngine();

  const SECTOR_CONSTITUENTS: Record<string, { sector: string; symbols: string[] }[]> = {
    USA: [
      { sector: 'INFORMATION TECH', symbols: ['AAPL', 'MSFT'] },
      { sector: 'SEMICONDUCTORS', symbols: ['NVDA', 'AMD'] },
      { sector: 'COMMUNICATION SERVICES', symbols: ['GOOGL', 'META'] },
      { sector: 'FINANCIALS & BANKS', symbols: ['JPM', 'GS'] },
      { sector: 'CONSUMER DISCRETIONARY', symbols: ['AMZN', 'TSLA'] },
      { sector: 'HEALTHCARE & BIOTECH', symbols: ['UNH', 'LLY'] },
      { sector: 'ENERGY & UTILITIES', symbols: ['XOM', 'CVX'] },
      { sector: 'INDUSTRIALS', symbols: ['CAT', 'BA'] },
    ],
    UAE: [
      { sector: 'REAL ESTATE & DEV', symbols: ['EMAAR', 'ALDAR'] },
      { sector: 'BANKING & FINANCIALS', symbols: ['FAB', 'ENBD', 'DIB'] },
      { sector: 'UTILITIES & ENERGY', symbols: ['DEWA', 'ADNOC'] },
      { sector: 'TRANSPORT & AVIATION', symbols: ['AIRARABIA', 'SALIK'] },
      { sector: 'TELECOMMUNICATION', symbols: ['ETISALAT', 'DU'] },
      { sector: 'INVESTMENT & HOLDINGS', symbols: ['DFM', 'TAQA'] },
      { sector: 'INSURANCE', symbols: ['SALAMA', 'DIC'] },
      { sector: 'CONSUMER STAPLES', symbols: ['AGTHIA', 'LULU'] },
    ],
    INDIA: [
      { sector: 'INFORMATION TECH', symbols: ['TCS', 'INFY'] },
      { sector: 'CAPITAL GOODS & INFRA', symbols: ['LT'] },
      { sector: 'TELECOMMUNICATION', symbols: ['BHARTIARTL'] },
      { sector: 'PRIVATE BANKING', symbols: ['HDFCBANK', 'ICICIBANK'] },
      { sector: 'PSU BANKING', symbols: ['SBIN'] },
      { sector: 'AUTOMOBILES', symbols: ['TATAMOTORS', 'MARUTI'] },
      { sector: 'OIL & GAS / ENERGY', symbols: ['RELIANCE', 'ONGC'] },
      { sector: 'FMCG & CONSUMER', symbols: ['ITC', 'HINDUNILVR'] },
    ],
  };

  const activeSectors = SECTOR_CONSTITUENTS[instrument.market] ?? SECTOR_CONSTITUENTS.INDIA;

  useEffect(() => {
    const syms = activeSectors.flatMap((s) => s.symbols);
    syms.forEach((sym) => {
      if (!getSymbolPrice(sym)) {
        requestQuoteFetch(sym, instrument.market);
      }
    });
  }, [instrument.market, activeSectors, getSymbolPrice, requestQuoteFetch]);

  const SECTOR_HEATMAP = useMemo(() => {
    return activeSectors.map(({ sector, symbols }) => {
      const quotes = symbols
        .map((sym) => getSymbolPrice(sym))
        .filter((q): q is NonNullable<typeof q> => Boolean(q && Number.isFinite(q.changePct)));

      const change =
        quotes.length > 0
          ? quotes.reduce((sum, q) => sum + q.changePct, 0) / quotes.length
          : 0;

      const sentiment: 'bullish' | 'neutral' | 'bearish' =
        change >= 0.25 ? 'bullish' : change <= -0.25 ? 'bearish' : 'neutral';

      const pcr = chainData.pcr ?? 1.0;
      const flow =
        quotes.length === 0
          ? 'Awaiting Feed'
          : change >= 0.25
          ? pcr >= 1.0
            ? 'Long Buildup'
            : 'Short Covering'
          : change <= -0.25
          ? pcr <= 1.0
            ? 'Short Buildup'
            : 'Long Unwinding'
          : 'Neutral';

      return { sector, change, flow, sentiment };
    });
  }, [activeSectors, getSymbolPrice, chainData.pcr]);

  return (
    <div className="space-y-5">
      {/* ── 1. Futures Term Structure Card ── */}
      <div className="bg-[var(--theme-card-surface)] border border-[var(--theme-card-border)] rounded-xl p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-[var(--theme-card-border)]">
          <div>
            <h3 className="mono text-[14px] font-black text-[var(--theme-card-text)] uppercase tracking-wider flex items-center gap-2">
              <span>📈 FUTURES TERM STRUCTURE</span>
              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/20">
                {termStructure.isTheoretical ? 'THEORETICAL · COST-OF-CARRY MODEL' : 'ACTIVE MONTHS'}
              </span>
            </h3>
            <p className="text-[11px] text-[var(--theme-card-subtitle)] mt-0.5">
              {termStructure.isTheoretical
                ? 'Modelled theoretical futures (F = S·e^((r−q)T)) and annualized cost of carry across active monthly expiries.'
                : 'Cost of carry and basis spread across near, next, and far-month futures expiries.'}
            </p>
          </div>
          <div className="mono text-[11px] text-[var(--theme-card-subtitle)]">
            Spot Reference: <span className="font-bold text-[var(--theme-card-text)]">{curr}{chainData.spotPrice.toLocaleString(loc)}</span>
          </div>
        </div>

        {/* Term Structure Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left mono text-[12px]">
            <thead>
              <tr className="border-b border-[var(--theme-card-border)] text-[10px] text-[var(--theme-card-subtitle)] uppercase tracking-wider">
                <th className="py-2.5 px-3">Contract Expiry</th>
                <th className="py-2.5 px-3">LTP ({curr.trim()})</th>
                <th className="py-2.5 px-3">Change (%)</th>
                <th className="py-2.5 px-3">Basis (Spread)</th>
                <th className="py-2.5 px-3">Cost of Carry</th>
                <th className="py-2.5 px-3">Open Interest</th>
                <th className="py-2.5 px-3">OI Chg</th>
                <th className="py-2.5 px-3">Volume</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--theme-card-border)]/50">
              {termStructure.contracts.map((contract, idx) => {
                const isPositive = contract.change >= 0;
                return (
                  <tr key={contract.expiry} className="hover:bg-emerald-500/5 transition-colors">
                    <td className="py-3 px-3 font-black text-[var(--theme-card-text)] flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded text-[9px] bg-[var(--theme-card-subsurface)] border border-[var(--theme-card-border)] text-[var(--theme-card-subtitle)]">
                        {idx === 0 ? 'NEAR' : idx === 1 ? 'NEXT' : 'FAR'}
                      </span>
                      <span>{contract.expiry}</span>
                    </td>
                    <td className="py-3 px-3 font-black text-[var(--theme-card-text)]">
                      {curr}{contract.ltp.toLocaleString(loc, { minimumFractionDigits: 2 })}
                    </td>
                    <td className={`py-3 px-3 font-bold ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {isPositive ? '+' : ''}{contract.changePct.toFixed(2)}%
                    </td>
                    <td className="py-3 px-3 font-bold">
                      <span className={contract.basis >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {contract.basis >= 0 ? '+' : ''}{contract.basis.toFixed(2)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[var(--theme-card-subtitle)] font-medium">
                      {(() => {
                        const carry =
                          contract.annualizedCarryPct !== undefined
                            ? contract.annualizedCarryPct
                            : chainData.spotPrice > 0 && (contract.daysToExpiry ?? 0) > 0
                              ? ((contract.ltp - chainData.spotPrice) / chainData.spotPrice) *
                                (365 / (contract.daysToExpiry as number)) *
                                100
                              : null;
                        if (carry == null || !Number.isFinite(carry)) return '—';
                        return `${carry >= 0 ? '+' : ''}${carry.toFixed(2)}% p.a.`;
                      })()}
                    </td>
                    <td className="py-3 px-3 text-[var(--theme-card-text)] font-semibold">
                      {(contract.openInterest / oiDivisor).toFixed(1)}{oiSuffix}
                    </td>
                    <td className="py-3 px-3 font-bold text-emerald-400">
                      +{((contract.changeInOI / oiDivisor)).toFixed(1)}{oiSuffix}
                    </td>
                    <td className="py-3 px-3 text-[var(--theme-card-subtitle)]">
                      {(contract.volume / oiDivisor).toFixed(1)}{oiSuffix}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── 2. Open Interest Concentration Magnets ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Resistance Magnet */}
        <div className="bg-[var(--theme-card-surface)] border border-rose-500/30 rounded-xl p-4 sm:p-5 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="mono text-[10.5px] font-extrabold text-rose-400 uppercase tracking-wider flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-400" />
              PRIMARY RESISTANCE (CALL OI MAGNET)
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/20 mono font-bold">
              MODELLED
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <div className="mono text-[26px] font-black text-[var(--theme-card-text)]">
              {chainData.highestCallOIStrike != null ? `${curr}${chainData.highestCallOIStrike.toLocaleString(loc)}` : '—'}
            </div>
            <div className="text-right">
              <div className="mono text-[13px] font-extrabold text-rose-400">
                {(chainData.totalCallOI / oiDivisor).toFixed(1)} {contractsUnit}
              </div>
              <div className="text-[10px] mono text-[var(--theme-card-subtitle)]">
                Highest Open Interest Concentration
              </div>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] text-[var(--theme-card-subtitle)] leading-relaxed">
            {chainData.highestCallOIStrike != null
              ? `Modelled peak call open interest concentration sits at ${curr}${chainData.highestCallOIStrike.toLocaleString(loc)}.`
              : 'Open interest data is unavailable for this expiry.'}
          </p>
        </div>

        {/* Support Magnet */}
        <div className="bg-[var(--theme-card-surface)] border border-emerald-500/30 rounded-xl p-4 sm:p-5 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="mono text-[10.5px] font-extrabold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              PRIMARY SUPPORT (PUT OI MAGNET)
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/20 mono font-bold">
              MODELLED
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <div className="mono text-[26px] font-black text-[var(--theme-card-text)]">
              {chainData.highestPutOIStrike != null ? `${curr}${chainData.highestPutOIStrike.toLocaleString(loc)}` : '—'}
            </div>
            <div className="text-right">
              <div className="mono text-[13px] font-extrabold text-emerald-400">
                {(chainData.totalPutOI / oiDivisor).toFixed(1)} {contractsUnit}
              </div>
              <div className="text-[10px] mono text-[var(--theme-card-subtitle)]">
                Highest Put Base Defense
              </div>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] text-[var(--theme-card-subtitle)] leading-relaxed">
            {chainData.highestPutOIStrike != null
              ? `Modelled peak put open interest concentration sits at ${curr}${chainData.highestPutOIStrike.toLocaleString(loc)}.`
              : 'Open interest data is unavailable for this expiry.'}
          </p>
        </div>
      </div>

      {/* ── 3. Sectoral Derivatives Positioning Heatmap ── */}
      <div className="bg-[var(--theme-card-surface)] border border-[var(--theme-card-border)] rounded-xl p-4 sm:p-5 shadow-sm">
        <div className="mb-3.5 pb-2.5 border-b border-[var(--theme-card-border)] flex items-center justify-between">
          <div>
            <h3 className="mono text-[13px] font-black text-[var(--theme-card-text)] uppercase tracking-wider">
              🏭 SECTORAL DERIVATIVES POSITIONING HEATMAP
            </h3>
            <p className="text-[11px] text-[var(--theme-card-subtitle)] mt-0.5">
              Calculated from live constituent stock price changes combined with modeled PCR positioning flow.
            </p>
          </div>
          <span className="mono text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
            LIVE SPOT · MODELLED FLOW
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {SECTOR_HEATMAP.map((item) => {
            const isBullish = item.sentiment === 'bullish';
            const isNeutral = item.sentiment === 'neutral';
            return (
              <div
                key={item.sector}
                className="bg-[var(--theme-card-subsurface)] border border-[var(--theme-card-border)] rounded-lg p-2.5"
              >
                <div className="mono text-[10px] font-bold text-[var(--theme-card-subtitle)] truncate">
                  {item.sector}
                </div>
                <div className="flex items-baseline justify-between mt-1">
                  <span
                    className={`mono text-[14px] font-black ${
                      isBullish
                        ? 'text-emerald-400'
                        : isNeutral
                        ? 'text-cyan-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {item.change >= 0 ? '+' : ''}{item.change.toFixed(2)}%
                  </span>
                  <span
                    className={`text-[9px] mono font-extrabold px-1.5 py-0.2 rounded border ${
                      isBullish
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        : isNeutral
                        ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20'
                        : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                    }`}
                  >
                    {item.flow}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
