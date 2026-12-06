'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { MarketType, MARKETS } from '@/lib/types';
import { useMarket } from '@/lib/marketContext';
import { getTickerData } from '@/lib/mockData';
import { useTradeEngine } from '@/lib/tradeEngineContext';
import { normalizeSymbolKey } from '@/lib/tradeEngineClient';

interface TickerTapeProps {
  market?: MarketType;
  currency?: string;
}

const MACRO_ITEMS = [
  { symbol: 'DXY', displayVal: '104.43', isMacro: true, change: 0, changePct: 0, price: 104.43 },
  { symbol: 'XAU/USD', displayVal: '3,876.58', isMacro: true, change: 12.14, changePct: 0.31, price: 3876.58 },
  { symbol: 'XAG/USD', displayVal: '42.39', isMacro: true, change: -0.42, changePct: -0.98, price: 42.39 },
  { symbol: 'US10Y', displayVal: '4.24%', isMacro: true, change: 0, changePct: 0, price: 4.24 },
  { symbol: 'BRENT', displayVal: '$58.67', isMacro: true, change: 0.45, changePct: 0.55, price: 58.67 },
  { symbol: 'VIX', displayVal: '19.57', isMacro: true, change: 1.65, changePct: 9.21, price: 19.57 },
];

export function TickerTape({ market: propMarket, currency: propCurrency }: TickerTapeProps) {
  const context = useMarket();
  const { livePrices, macroData } = useTradeEngine();
  const activeMarket = propMarket ?? context.market ?? 'USA';
  const currency = propCurrency ?? MARKETS[activeMarket]?.currency ?? context.currency ?? '$';

  // Live real-time market data merged from trade engine
  const displayItems = useMemo(() => {
    const baseList = getTickerData(activeMarket);
    const updatedBase = baseList.map(item => {
      const cleanKey = normalizeSymbolKey(item.symbol);
      const live =
        livePrices.get(cleanKey) ||
        livePrices.get(item.symbol.toUpperCase()) ||
        livePrices.get(item.symbol);

      if (live) {
        return {
          symbol: item.symbol,
          price: live.price,
          change: live.change,
          changePct: live.changePct,
          tickDirection: live.tickDirection,
          lastUpdated: live.lastUpdated,
        };
      }
      return item;
    });

    const updatedMacros = MACRO_ITEMS.map(m => {
      const found = macroData.find(
        md => md.symbol.toUpperCase() === m.symbol.toUpperCase()
      );
      return found ? { ...m, displayVal: found.value } : m;
    });

    return [...updatedBase, ...updatedMacros];
  }, [activeMarket, livePrices, macroData]);

  // Duplicate data array for seamless 50% translation marquee
  const items = [...displayItems, ...displayItems];

  return (
    <div
      className="w-full overflow-hidden border-b select-none relative z-40 flex items-center ticker-tape-container"
      style={{
        height: '30px',
        maxHeight: '30px',
        minHeight: '30px',
      }}
    >
      {/* Strict inline CSS: guaranteed non-wrapping horizontal ribbon marquee */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes tickerMarqueeRoll {
              0% { transform: translate3d(0, 0, 0); }
              100% { transform: translate3d(-50%, 0, 0); }
            }
            .ticker-ribbon-belt {
              display: flex !important;
              flex-direction: row !important;
              flex-wrap: nowrap !important;
              align-items: center !important;
              white-space: nowrap !important;
              width: max-content !important;
              will-change: transform;
              animation: tickerMarqueeRoll 40s linear infinite !important;
            }
            .ticker-ribbon-belt:hover {
              animation-play-state: paused !important;
            }
          `,
        }}
      />

      {/* Marquee viewport container spanning full ribbon */}
      <div className="flex-1 overflow-hidden relative h-full flex items-center">
        {/* Edge gradient fade masks for smooth ribbon entry/exit */}
        <div className="absolute left-0 top-0 bottom-0 w-8 z-10 pointer-events-none ticker-tape-fade-left" />
        <div className="absolute right-0 top-0 bottom-0 w-12 z-10 pointer-events-none ticker-tape-fade-right" />

        {/* Rolling Ribbon Belt */}
        <div className="ticker-ribbon-belt pl-3">
          {items.map((item, idx) => {
            const isMacro = (item as any).isMacro;
            const displayVal = (item as any).displayVal;
            const isUp = item.change >= 0;
            const cleanSym = item.symbol.replace(/\s+/g, '');
            const href = `/chart/${cleanSym}?market=${activeMarket}`;

            return (
              <Link
                key={`${item.symbol}-${idx}`}
                href={isMacro ? '#' : href}
                className={`inline-flex items-center gap-1.5 px-2.5 text-[11.5px] font-mono tabular-nums shrink-0 whitespace-nowrap transition-opacity py-0.5 ticker-tape-item ${
                  isMacro ? 'cursor-default' : 'cursor-pointer hover:opacity-75'
                }`}
              >
                <span className="font-semibold tracking-wide opacity-75 ticker-tape-sym">
                  {item.symbol}
                </span>

                <span className="font-medium ticker-tape-val">
                  {displayVal
                    ? displayVal
                    : `${currency}${item.price.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`}
                </span>

                {!isMacro && (
                  <span
                    className={`font-medium flex items-center gap-0.5 ${
                      isUp ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {isUp ? '+' : '-'}
                    {Math.abs(item.changePct).toFixed(2)}%
                  </span>
                )}
                <span className="ticker-tape-pipe ml-2 opacity-25 font-normal">|</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
