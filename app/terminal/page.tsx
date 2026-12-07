'use client';

import { SmcAlertsTabView } from '@/components/alerts/SmcAlertsTabView';

import React, { useState, useEffect, useMemo, useRef, useId } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Falcon3DLogo } from '@/components/3d/logos/Falcon3DLogo';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { MarketToggle } from '@/components/market/MarketToggle';
import { MarketType, MARKETS } from '@/lib/types';
import { useMarket } from '@/lib/marketContext';
import { useLanguage } from '@/lib/i18n/languageContext';
import { useLiveSymbol } from '@/lib/tradeEngineContext';
import { isSymbolMarketOpen, MarketRegion } from '@/lib/marketHours';
import { searchZerodhaStocks, findZerodhaStockBySymbol } from '@/lib/screener/zerodhaStocks';
import { pushCloudWorkspace } from '@/lib/user/cloudWorkspaceSync';

const DynamicChartContainer = dynamic(
  () => import('@/components/chart/ChartContainer').then((mod) => mod.ChartContainer),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full min-h-[500px] p-5 flex flex-col justify-between gap-4 rounded-xl border inst-card">
        <div className="flex items-center justify-between gap-3">
          <div className="h-5 w-44 rounded-md mi-shimmer" />
          <div className="flex items-center gap-2">
            <div className="h-5 w-16 rounded-md mi-shimmer" />
            <div className="h-5 w-16 rounded-md mi-shimmer" />
            <div className="h-5 w-20 rounded-md mi-shimmer" />
          </div>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center gap-3">
          <div className="flex items-end gap-2 h-24 opacity-60">
            {[42, 68, 55, 84, 62, 92, 74, 88, 60, 78].map((h, i) => (
              <div
                key={i}
                className="w-2.5 rounded-sm mi-shimmer"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
        </div>
        <div className="h-4 w-full rounded-md mi-shimmer opacity-60" />
      </div>
    ),
  }
);

// ─── Default Master Catalogs ──────────────────────────────────────────────────
export interface IndexItem {
  symbol: string;
  name: string;
  base: number;
  changePct: number;
}

export interface WatchlistItem {
  symbol: string;
  name: string;
  base: number;
  sector: string;
  changePct: number;
}

export interface CryptoItem {
  symbol: string;
  name: string;
  base: number;
  changePct: number;
}

export interface CommodityItem {
  symbol: string;
  name: string;
  base: number;
  unit: string;
  category: string;
  changePct: number;
}

export interface ForexItem {
  symbol: string;
  name: string;
  base: number;
  pair: string;
  pipSpread?: string;
  changePct: number;
}

const DEFAULT_INDIA_INDICES: IndexItem[] = [
  { symbol: 'NIFTY', name: 'NIFTY 50', base: 25387.40, changePct: 0.97 },
  { symbol: 'BANKNIFTY', name: 'BANK NIFTY', base: 62273.25, changePct: 2.03 },
  { symbol: 'SENSEX', name: 'SENSEX', base: 82532.19, changePct: 1.15 },
  { symbol: 'FINNIFTY', name: 'NIFTY FINANCIAL', base: 28195.00, changePct: 1.22 },
];

const DEFAULT_INDIA_WATCHLIST: WatchlistItem[] = [
  { symbol: 'RELIANCE', name: 'Reliance Industries', base: 1367.00, sector: 'Energy', changePct: 1.65 },
  { symbol: 'TCS', name: 'Tata Consultancy', base: 2406.60, sector: 'IT', changePct: 0.07 },
  { symbol: 'HDFCBANK', name: 'HDFC Bank', base: 814.95, sector: 'Banking', changePct: -0.19 },
  { symbol: 'INFY', name: 'Infosys', base: 1130.00, sector: 'IT', changePct: -1.32 },
  { symbol: 'ICICIBANK', name: 'ICICI Bank', base: 1598.70, sector: 'Banking', changePct: 0.86 },
  { symbol: 'TATAMOTORS', name: 'Tata Motors', base: 259.20, sector: 'Automotive', changePct: -1.22 },
  { symbol: 'SBIN', name: 'State Bank of India', base: 1108.60, sector: 'Banking', changePct: 1.66 },
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel', base: 2138.30, sector: 'Telecom', changePct: -0.71 },
];

const DEFAULT_USA_INDICES: IndexItem[] = [
  { symbol: 'SPX', name: 'S&P 500', base: 7416.59, changePct: -1.92 },
  { symbol: 'NASDAQ', name: 'NASDAQ Composite', base: 24509.76, changePct: -2.49 },
  { symbol: 'DJI', name: 'DOW JONES', base: 51608.17, changePct: -1.41 },
  { symbol: 'VIX', name: 'Volatility Index', base: 22.91, changePct: 18.70 },
];

const DEFAULT_USA_WATCHLIST: WatchlistItem[] = [
  { symbol: 'NVDA', name: 'NVIDIA Corporation', base: 156.14, sector: 'Technology', changePct: -4.12 },
  { symbol: 'AAPL', name: 'Apple Inc.', base: 352.78, sector: 'Technology', changePct: -0.98 },
  { symbol: 'MSFT', name: 'Microsoft Corporation', base: 517.99, sector: 'Technology', changePct: -1.12 },
  { symbol: 'TSLA', name: 'Tesla Inc.', base: 379.74, sector: 'Consumer Cyclical', changePct: -2.69 },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', base: 257.75, sector: 'Consumer Cyclical', changePct: -3.34 },
  { symbol: 'META', name: 'Meta Platforms Inc.', base: 626.41, sector: 'Communication Services', changePct: -2.38 },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', base: 283.72, sector: 'Communication Services', changePct: -4.07 },
];

const DEFAULT_UAE_INDICES: IndexItem[] = [
  { symbol: 'DFMGI', name: 'DFM General', base: 4850.0, changePct: 0.43 },
  { symbol: 'ADX', name: 'ADX General', base: 9250.0, changePct: -0.23 },
  { symbol: 'FTSE ADX 15', name: 'FTSE ADX 15', base: 9410.20, changePct: 0.35 },
];

const DEFAULT_UAE_WATCHLIST: WatchlistItem[] = [
  { symbol: 'EMAAR', name: 'Emaar Properties', base: 8.48, sector: 'Real Estate', changePct: 0.95 },
  { symbol: 'DIB', name: 'Dubai Islamic Bank', base: 6.45, sector: 'Banking', changePct: 0.42 },
  { symbol: 'DEWA', name: 'Dubai Electricity', base: 2.94, sector: 'Utilities', changePct: 0.68 },
  { symbol: 'SALIK', name: 'Salik Company', base: 3.65, sector: 'Transport', changePct: 1.15 },
  { symbol: 'AIRARABIA', name: 'Air Arabia', base: 2.65, sector: 'Aviation', changePct: 0.89 },
  { symbol: 'ENBD', name: 'Emirates NBD', base: 18.65, sector: 'Banking', changePct: -0.80 },
];

const DEFAULT_CRYPTO: CryptoItem[] = [
  { symbol: 'BTC', name: 'Bitcoin', base: 64975.62, changePct: 1.07 },
  { symbol: 'ETH', name: 'Ethereum', base: 1821.53, changePct: 1.05 },
  { symbol: 'SOL', name: 'Solana', base: 73.86, changePct: 3.98 },
  { symbol: 'BNB', name: 'BNB', base: 592.78, changePct: 0.94 },
  { symbol: 'DOGE', name: 'Dogecoin', base: 0.05942, changePct: 1.75 },
  { symbol: 'SHIB', name: 'Shiba Inu', base: 0.00000387, changePct: 0.52 },
  { symbol: 'XRP', name: 'Ripple XRP', base: 0.9749, changePct: 2.48 },
  { symbol: 'ADA', name: 'Cardano', base: 0.15445, changePct: 1.87 },
  { symbol: 'AVAX', name: 'Avalanche', base: 7.252, changePct: 2.04 },
  { symbol: 'DOT', name: 'Polkadot', base: 0.7350, changePct: 0.82 },
  { symbol: 'LINK', name: 'Chainlink', base: 9.312, changePct: 2.24 },
  { symbol: 'MATIC', name: 'Polygon', base: 0.0814, changePct: 2.39 },
];

const DEFAULT_COMMODITIES: CommodityItem[] = [
  { symbol: 'GOLD', name: 'Gold', base: 3854.30, unit: 'USD / oz', category: 'Precious Metals', changePct: 0.03 },
  { symbol: 'SILVER', name: 'Silver', base: 47.36, unit: 'USD / oz', category: 'Precious Metals', changePct: 1.23 },
  { symbol: 'WTI', name: 'WTI Crude', base: 86.81, unit: 'USD / bbl', category: 'Energy', changePct: 1.27 },
  { symbol: 'BRENT', name: 'Brent Crude', base: 93.56, unit: 'USD / bbl', category: 'Energy', changePct: 1.21 },
  { symbol: 'NATGAS', name: 'Natural Gas', base: 3.10, unit: 'USD / MMBtu', category: 'Energy', changePct: -0.67 },
  { symbol: 'COPPER', name: 'Copper', base: 5.97, unit: 'USD / lb', category: 'Industrial Metals', changePct: -0.45 },
  { symbol: 'PLATINUM', name: 'Platinum', base: 1024.50, unit: 'USD / oz', category: 'Precious Metals', changePct: 0.42 },
  { symbol: 'PALLADIUM', name: 'Palladium', base: 1085.20, unit: 'USD / oz', category: 'Precious Metals', changePct: 0.65 },
  { symbol: 'ALUMINIUM', name: 'Aluminium', base: 2806.00, unit: 'USD / mt', category: 'Industrial Metals', changePct: 0.31 },
  { symbol: 'ZINC', name: 'Zinc', base: 4050.00, unit: 'USD / mt', category: 'Industrial Metals', changePct: 0.25 },
];

const DEFAULT_FOREX: ForexItem[] = [
  { symbol: 'EURUSD', name: 'EUR / USD', pair: 'EUR/USD', base: 1.0981, pipSpread: '0.8 pips', changePct: -0.40 },
  { symbol: 'GBPUSD', name: 'GBP / USD', pair: 'GBP/USD', base: 1.3178, pipSpread: '1.0 pips', changePct: -0.29 },
  { symbol: 'USDJPY', name: 'USD / JPY', pair: 'USD/JPY', base: 159.37, pipSpread: '0.9 pips', changePct: -0.25 },
  { symbol: 'USDINR', name: 'USD / INR', pair: 'USD/INR', base: 93.46, pipSpread: '1.2 pips', changePct: -0.83 },
  { symbol: 'USDCAD', name: 'USD / CAD', pair: 'USD/CAD', base: 1.4304, pipSpread: '0.9 pips', changePct: 0.25 },
  { symbol: 'AUDCAD', name: 'AUD / CAD', pair: 'AUD/CAD', base: 0.9620, pipSpread: '1.2 pips', changePct: -0.53 },
  { symbol: 'USDCHF', name: 'USD / CHF', pair: 'USD/CHF', base: 0.8410, pipSpread: '0.9 pips', changePct: 0.23 },
  { symbol: 'AUDUSD', name: 'AUD / USD', pair: 'AUD/USD', base: 0.6729, pipSpread: '1.1 pips', changePct: -0.74 },
  { symbol: 'NZDUSD', name: 'NZD / USD', pair: 'NZD/USD', base: 0.5940, pipSpread: '1.2 pips', changePct: 0.18 },
  { symbol: 'EURGBP', name: 'EUR / GBP', pair: 'EUR/GBP', base: 0.8332, pipSpread: '0.9 pips', changePct: -0.11 },
];

// Predefined catalog of recognized indices & cryptos for instantaneous auto-detection
const KNOWN_INDICES: Record<string, { name: string; base: number; market: MarketType }> = {
  NIFTY: { name: 'NIFTY 50', base: 25387.40, market: 'INDIA' },
  BANKNIFTY: { name: 'BANK NIFTY', base: 62273.25, market: 'INDIA' },
  SENSEX: { name: 'BSE SENSEX', base: 82532.19, market: 'INDIA' },
  FINNIFTY: { name: 'NIFTY FINANCIAL', base: 28195.00, market: 'INDIA' },
  MIDCPNIFTY: { name: 'NIFTY MIDCAP SELECT', base: 12958.45, market: 'INDIA' },
  BANKEX: { name: 'BSE BANKEX', base: 61083.33, market: 'INDIA' },
  NIFTYNXT50: { name: 'NIFTY NEXT 50', base: 67200.00, market: 'INDIA' },
  SPX: { name: 'S&P 500', base: 7416.59, market: 'USA' },
  NASDAQ: { name: 'NASDAQ Composite', base: 24509.76, market: 'USA' },
  NDX: { name: 'NASDAQ Composite', base: 24509.76, market: 'USA' },
  DJI: { name: 'DOW JONES', base: 51608.17, market: 'USA' },
  VIX: { name: 'Volatility Index', base: 22.91, market: 'USA' },
  RUT: { name: 'Russell 2000', base: 2721.37, market: 'USA' },
  DFMGI: { name: 'DFM General', base: 4850.0, market: 'UAE' },
  ADX: { name: 'ADX General', base: 9250.0, market: 'UAE' },
  'FTSE ADX 15': { name: 'FTSE ADX 15', base: 9410.20, market: 'UAE' },
};

const KNOWN_CRYPTOS: Record<string, { name: string; base: number }> = {
  BTC: { name: 'Bitcoin', base: 64964.01 },
  ETH: { name: 'Ethereum', base: 1822.58 },
  SOL: { name: 'Solana', base: 73.46 },
  BNB: { name: 'BNB', base: 591.81 },
  DOGE: { name: 'Dogecoin', base: 0.05933 },
  SHIB: { name: 'Shiba Inu', base: 0.0000039 },
  XRP: { name: 'Ripple XRP', base: 0.9719 },
  ADA: { name: 'Cardano', base: 0.1545 },
  AVAX: { name: 'Avalanche', base: 7.25 },
  DOT: { name: 'Polkadot', base: 0.738 },
  LINK: { name: 'Chainlink', base: 9.26 },
  MATIC: { name: 'Polygon', base: 0.082 },
};

const KNOWN_COMMODITIES: Record<string, { name: string; base: number; unit: string; category: string }> = {
  GOLD: { name: 'Gold', base: 3854.30, unit: 'USD / oz', category: 'Precious Metals' },
  SILVER: { name: 'Silver', base: 47.36, unit: 'USD / oz', category: 'Precious Metals' },
  CRUDEOIL: { name: 'Crude Oil', base: 86.81, unit: 'USD / bbl', category: 'Energy' },
  BRENT: { name: 'Brent Crude', base: 93.56, unit: 'USD / bbl', category: 'Energy' },
  WTI: { name: 'WTI Crude', base: 86.81, unit: 'USD / bbl', category: 'Energy' },
  NATGAS: { name: 'Natural Gas', base: 3.10, unit: 'USD / MMBtu', category: 'Energy' },
  COPPER: { name: 'Copper', base: 5.97, unit: 'USD / lb', category: 'Industrial Metals' },
  PLATINUM: { name: 'Platinum', base: 1024.50, unit: 'USD / oz', category: 'Precious Metals' },
  PALLADIUM: { name: 'Palladium', base: 1085.20, unit: 'USD / oz', category: 'Precious Metals' },
  ALUMINIUM: { name: 'Aluminium', base: 2806.00, unit: 'USD / mt', category: 'Industrial Metals' },
  ZINC: { name: 'Zinc', base: 4050.00, unit: 'USD / mt', category: 'Industrial Metals' },
};

const KNOWN_FOREX: Record<string, { name: string; base: number; pair: string; pipSpread: string }> = {
  EURUSD: { name: 'EUR / USD', pair: 'EUR/USD', base: 1.0981, pipSpread: '0.8 pips' },
  GBPUSD: { name: 'GBP / USD', pair: 'GBP/USD', base: 1.3178, pipSpread: '1.0 pips' },
  USDJPY: { name: 'USD / JPY', pair: 'USD/JPY', base: 159.37, pipSpread: '0.9 pips' },
  USDINR: { name: 'USD / INR', pair: 'USD/INR', base: 93.46, pipSpread: '1.2 pips' },
  USDCAD: { name: 'USD / CAD', pair: 'USD/CAD', base: 1.4304, pipSpread: '0.9 pips' },
  AUDCAD: { name: 'AUD / CAD', pair: 'AUD/CAD', base: 0.9620, pipSpread: '1.2 pips' },
  USDCHF: { name: 'USD / CHF', pair: 'USD/CHF', base: 0.8410, pipSpread: '0.9 pips' },
  USDAED: { name: 'USD / AED', pair: 'USD/AED', base: 3.6725, pipSpread: '0.5 pips' },
  AUDUSD: { name: 'AUD / USD', pair: 'AUD/USD', base: 0.6729, pipSpread: '1.1 pips' },
  NZDUSD: { name: 'NZD / USD', pair: 'NZD/USD', base: 0.5940, pipSpread: '1.2 pips' },
  EURGBP: { name: 'EUR / GBP', pair: 'EUR/GBP', base: 0.8332, pipSpread: '0.9 pips' },
  UADCAD: { name: 'USD / CAD', pair: 'USD/CAD', base: 1.4304, pipSpread: '0.9 pips' },
};

const KNOWN_US_STOCKS: Record<string, { name: string; base: number; sector: string }> = {
  NVDA: { name: 'NVIDIA Corporation', base: 156.14, sector: 'Technology' },
  AAPL: { name: 'Apple Inc.', base: 352.78, sector: 'Technology' },
  MSFT: { name: 'Microsoft Corporation', base: 517.99, sector: 'Technology' },
  TSLA: { name: 'Tesla Inc.', base: 379.74, sector: 'Consumer Cyclical' },
  AMZN: { name: 'Amazon.com Inc.', base: 257.75, sector: 'Consumer Cyclical' },
  META: { name: 'Meta Platforms Inc.', base: 626.41, sector: 'Communication Services' },
  GOOGL: { name: 'Alphabet Inc.', base: 283.72, sector: 'Communication Services' },
  AMD: { name: 'Advanced Micro Devices', base: 168.50, sector: 'Technology' },
  NFLX: { name: 'Netflix Inc.', base: 685.00, sector: 'Communication Services' },
  INTC: { name: 'Intel Corporation', base: 28.40, sector: 'Technology' },
};

const KNOWN_UAE_STOCKS: Record<string, { name: string; base: number; sector: string }> = {
  EMAAR: { name: 'Emaar Properties', base: 8.45, sector: 'Real Estate' },
  FAB: { name: 'First Abu Dhabi Bank', base: 13.20, sector: 'Banking' },
  DEWA: { name: 'Dubai Electricity', base: 2.45, sector: 'Utilities' },
  SALIK: { name: 'Salik Company', base: 3.65, sector: 'Transport' },
  ALDAR: { name: 'Aldar Properties', base: 6.82, sector: 'Real Estate' },
  ENBD: { name: 'Emirates NBD', base: 18.65, sector: 'Banking' },
  DIB: { name: 'Dubai Islamic Bank', base: 6.45, sector: 'Banking' },
  ADNOC: { name: 'ADNOC Distribution', base: 3.75, sector: 'Energy' },
  AIRARABIA: { name: 'Air Arabia', base: 2.65, sector: 'Aviation' },
};

// ─── Trend-Accurate Financial Mini Sparkline ──────────────────────────────
function Sparkline({ symbol, up, changePct }: { symbol?: string; up?: boolean; changePct?: number }) {
  const isUp = up !== undefined ? up : (changePct ? changePct >= 0 : true);
  const sym = symbol || 'INDEX';

  let seedVal = sym.split('').reduce((acc, c, i) => acc + c.charCodeAt(0) * (i + 1) * 31, 101);
  const nextRand = () => {
    seedVal = (seedVal * 9301 + 49297) % 233280;
    return seedVal / 233280;
  };

  const numPts = 14;
  const pts: number[] = [];
  const pctVal = changePct ?? (isUp ? 0.75 : -0.75);
  const moveSlope = (isUp ? 1 : -1) * Math.max(8, Math.min(22, Math.abs(pctVal) * 9));

  const startBase = 50;
  for (let i = 0; i < numPts; i++) {
    const t = i / (numPts - 1);
    const trendOffset = moveSlope * Math.pow(t, 0.9);
    const noise = (nextRand() - 0.49) * 2.8;
    pts.push(startBase + trendOffset + noise);
  }

  if (isUp) {
    if (pts[numPts - 1] <= pts[0]) {
      pts[numPts - 1] = pts[0] + 12;
    }
  } else {
    if (pts[numPts - 1] >= pts[0]) {
      pts[numPts - 1] = pts[0] - 12;
    }
  }

  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const range = max - min || 1;

  const W = 64;
  const H = 26;
  const padTop = 3;
  const plotH = 20;

  const coords = pts.map((p, idx) => {
    const x = (idx / (numPts - 1)) * W;
    const y = padTop + (1 - (p - min) / range) * plotH;
    return { x: +x.toFixed(1), y: +y.toFixed(1) };
  });

  const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${c.y}`).join(' ');
  const areaD = `${pathD} L${W},${H} L0,${H} Z`;
  const lastPt = coords[coords.length - 1];
  const strokeColor = isUp ? '#10b981' : '#f43f5e';
  const uid = useId();
  const cleanSymId = sym.replace(/[^a-zA-Z0-9]/g, '');
  const gradId = `spark-grad-${cleanSymId}-${isUp ? 'up' : 'dn'}-${uid.replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="overflow-visible flex-shrink-0">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.25" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#${gradId})`} />
      <path
        d={pathD}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={lastPt.x} cy={lastPt.y} r="2.2" fill={strokeColor} />
    </svg>
  );
}

// ─── Shared 60s Market-Session Clock (1 timer for all dashboard tiles) ────────
const sessionListeners = new Set<() => void>();
let sessionTimer: ReturnType<typeof setInterval> | null = null;

function useMarketOpen(symbol: string, fallbackMarket: MarketRegion): boolean {
  const [, setTick] = useState(0);
  useEffect(() => {
    const onTick = () => setTick(t => t + 1);
    sessionListeners.add(onTick);
    if (!sessionTimer) {
      sessionTimer = setInterval(() => {
        sessionListeners.forEach(fn => fn());
      }, 60_000);
    }
    return () => {
      sessionListeners.delete(onTick);
      if (sessionListeners.size === 0 && sessionTimer) {
        clearInterval(sessionTimer);
        sessionTimer = null;
      }
    };
  }, []);
  return isSymbolMarketOpen(symbol, new Date(), fallbackMarket);
}

function usePriceFlash(price: number, enabled: boolean): 'up' | 'down' | null {
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const prevPriceRef = useRef(price);
  const flashTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!enabled) return;
    if (prevPriceRef.current !== price) {
      const dir = price > prevPriceRef.current ? 'up' : 'down';
      prevPriceRef.current = price;
      setFlash(dir);
      if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);
      flashTimeoutRef.current = setTimeout(() => {
        setFlash(null);
      }, 850);
    }
    return () => {
      if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);
    };
  }, [price, enabled]);

  return flash;
}

// ─── Index Tile with Delete Support & Dynamic Flash ───────────────────────────
const IndexTile = React.memo(function IndexTile({
  symbol,
  name,
  base,
  changePct = 0.45,
  currency,
  market,
  isEditing,
  onDelete,
}: {
  symbol: string;
  name: string;
  base: number;
  changePct?: number;
  currency: string;
  market: MarketType;
  isEditing?: boolean;
  onDelete?: () => void;
}) {
  const { live, engineStatus } = useLiveSymbol(symbol, market);
  const hasLiveStream = Boolean(live && live.price > 0);
  const isOpen = useMarketOpen(symbol, market);
  const price = hasLiveStream ? live!.price : base;
  const currentPct = hasLiveStream && typeof live!.changePct === 'number'
    ? live!.changePct
    : (typeof changePct === 'number' ? changePct : 0.0);
  const up = currentPct >= 0;
  const isLiveStreaming = isOpen && engineStatus === 'connected' && hasLiveStream && !live?.isSeeded;

  const flash = usePriceFlash(price, isOpen);

  return (
    <div className="relative group">
      <Link
        href={`/chart/${encodeURIComponent(symbol)}?market=${market}`}
        className={`rounded-xl border inst-subcard p-3.5 flex flex-col gap-1.5 hover:border-current/45 hover:shadow-md transition-all shadow-sm group block min-h-[96px] ${
          flash === 'up' ? 'mi-tick-up' : flash === 'down' ? 'mi-tick-down' : ''
        }`}
      >
        <div className="flex items-start justify-between">
          <div className="min-w-0 pr-4">
            <div className="flex items-center gap-1.5">
              <span className="mono text-[16px] font-black inst-card-text group-hover:underline transition-colors tracking-wide truncate block">
                {symbol}
              </span>
              <span className={`mono text-[9px] px-1.5 py-0.2 rounded font-black tracking-wider uppercase shrink-0 ${
                isLiveStreaming
                  ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                  : isOpen
                  ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                  : 'bg-slate-500/15 text-slate-400 border border-slate-500/30'
              }`}>
                {isLiveStreaming ? '● LIVE' : isOpen ? 'SYNC' : 'CLOSED'}
              </span>
            </div>
            <div className="text-[13px] sm:text-[14px] inst-card-text-muted font-bold truncate">{name}</div>
          </div>
          <Sparkline symbol={symbol} up={up} changePct={currentPct} />
        </div>
        <div className="flex items-end justify-between mt-1">
          <span className={`mono text-[16px] sm:text-[17px] font-black transition-all duration-300 rounded px-1 -mx-1 ${
            flash === 'up'
              ? 'text-emerald-400 bg-emerald-500/20 ring-1 ring-emerald-500/30'
              : flash === 'down'
              ? 'text-rose-400 bg-rose-500/20 ring-1 ring-rose-500/30'
              : 'inst-card-text'
          }`}>
            {currency}{price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          <span className={`mono text-[13px] sm:text-[14px] font-bold ${up ? 'text-emerald-500' : 'text-rose-500'}`}>
            {up ? '▲' : '▼'} {Math.abs(currentPct).toFixed(2)}%
          </span>
        </div>
      </Link>
      {isEditing && onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDelete();
          }}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white hover:bg-rose-600 border border-white/80 flex items-center justify-center text-[10px] leading-none font-black shadow-sm z-30 transition-transform active:scale-90 cursor-pointer"
          title={`Delete ${symbol} from Indices`}
          aria-label={`Delete ${symbol}`}
        >
          ✕
        </button>
      )}
    </div>
  );
});

// ─── Watchlist Row with Delete Support & Dynamic Flash ───────────────────────
const WatchlistRow = React.memo(function WatchlistRow({
  symbol,
  name,
  base,
  sector,
  changePct = 0.25,
  currency,
  market,
  isEditing,
  onDelete,
}: {
  symbol: string;
  name: string;
  base: number;
  sector: string;
  changePct?: number;
  currency: string;
  market: MarketType;
  isEditing?: boolean;
  onDelete?: () => void;
}) {
  const { live, engineStatus } = useLiveSymbol(symbol, market);
  const hasLiveStream = Boolean(live && live.price > 0);
  const isOpen = useMarketOpen(symbol, market);
  const price = hasLiveStream ? live!.price : base;
  const currentPct = hasLiveStream && typeof live!.changePct === 'number'
    ? live!.changePct
    : (typeof changePct === 'number' ? changePct : 0.0);
  const up = currentPct >= 0;
  const isLiveStreaming = isOpen && engineStatus === 'connected' && hasLiveStream && !live?.isSeeded;

  const flash = usePriceFlash(price, isOpen);

  return (
    <div className="relative group">
      <Link
        href={`/chart/${encodeURIComponent(symbol)}?market=${market}`}
        className="flex items-center gap-2 sm:gap-3.5 px-2.5 sm:px-4 py-2 sm:py-3 rounded-xl border inst-subcard hover:border-current/45 hover:shadow-md transition-all shadow-sm group min-w-0"
      >
        <div className="flex h-8 w-8 sm:h-9 sm:w-9 flex-shrink-0 items-center justify-center rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xs">
          <span className="mono text-[12px] sm:text-[13px] font-black inst-card-text group-hover:underline transition-colors">{symbol.slice(0, 3)}</span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="mono text-[14px] sm:text-[16px] font-black inst-card-text group-hover:underline transition-colors truncate block">{symbol}</span>
            <span className={`mono text-[8.5px] px-1.5 py-0.2 rounded font-black uppercase tracking-wider ${
              isLiveStreaming
                ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                : isOpen
                ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                : 'bg-slate-500/15 text-slate-400 border border-slate-500/30'
            }`}>
              {isLiveStreaming ? 'LIVE' : isOpen ? 'SYNC' : 'CLOSED'}
            </span>
          </div>
          <div className="text-[12px] sm:text-[14px] inst-card-text-muted font-bold truncate">{name}</div>
        </div>

        <div className="text-right flex-shrink-0">
          <div className={`mono text-[14px] sm:text-[16px] font-black transition-all duration-300 rounded px-1 -mx-1 ${
            flash === 'up'
              ? 'text-emerald-400 bg-emerald-500/20 ring-1 ring-emerald-500/30'
              : flash === 'down'
              ? 'text-rose-400 bg-rose-500/20 ring-1 ring-rose-500/30'
              : 'inst-card-text'
          }`}>
            {currency}{price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className={`mono text-[12px] sm:text-[14px] font-bold ${up ? 'text-emerald-500' : 'text-rose-500'}`}>
            {up ? '+' : ''}{currentPct.toFixed(2)}%
          </div>
        </div>

        <div className="hidden xs:block flex-shrink-0">
          <Sparkline symbol={symbol} up={up} changePct={currentPct} />
        </div>

        <div className="flex-shrink-0 inst-card-text group-hover:underline transition-colors text-base font-black pl-0.5">›</div>
      </Link>
      {isEditing && onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDelete();
          }}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white hover:bg-rose-600 border border-white/80 flex items-center justify-center text-[10px] leading-none font-black shadow-sm z-30 transition-transform active:scale-90 cursor-pointer"
          title={`Delete ${symbol} from Watchlist`}
          aria-label={`Delete ${symbol}`}
        >
          ✕
        </button>
      )}
    </div>
  );
});

// ─── Crypto Tile with Live Pulse & Flash ─────────────────────────────────────
const CryptoTile = React.memo(function CryptoTile({
  item,
  isEditing,
  onDelete,
}: {
  item: CryptoItem;
  isEditing?: boolean;
  onDelete?: () => void;
}) {
  const { live, engineStatus } = useLiveSymbol(item.symbol);
  const hasLiveStream = Boolean(live && live.price > 0);
  const price = hasLiveStream ? live!.price : item.base;
  const currentPct = hasLiveStream && typeof live!.changePct === 'number'
    ? live!.changePct
    : (typeof item.changePct === 'number' ? item.changePct : 0.0);
  const up = currentPct >= 0;
  const isLiveStreaming = engineStatus === 'connected' && hasLiveStream && !live?.isSeeded;

  const flash = usePriceFlash(price, true);

  return (
    <div className="relative group">
      <Link
        href={`/chart/${encodeURIComponent(item.symbol)}`}
        className="rounded-xl border inst-subcard p-3 hover:border-current/45 transition-all shadow-sm flex flex-col gap-1 group block min-h-[88px]"
      >
        <div className="flex items-start justify-between gap-1">
          <div className="min-w-0 flex-1 pr-1">
            <div className="flex items-center gap-1.5 flex-nowrap">
              <span className="mono text-[13px] font-black inst-card-text group-hover:underline transition-colors whitespace-nowrap block">
                {item.symbol}
              </span>
              <span className={`mono text-[8px] px-1 py-0.2 rounded font-black tracking-wider uppercase shrink-0 ${
                isLiveStreaming
                  ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
              }`}>
                {isLiveStreaming ? '24/7' : 'SYNC'}
              </span>
            </div>
            <div className="text-[11px] inst-card-text-muted font-bold truncate" title={item.name}>{item.name}</div>
          </div>
          <div className="scale-90 origin-top-right shrink-0">
            <Sparkline symbol={item.symbol} up={up} changePct={currentPct} />
          </div>
        </div>
        <div className="flex items-end justify-between mt-2">
          <span className={`mono text-[13px] sm:text-[13.5px] font-black transition-all duration-300 rounded px-1 -mx-1 ${
            flash === 'up'
              ? 'text-emerald-400 bg-emerald-500/20 ring-1 ring-emerald-500/30'
              : flash === 'down'
              ? 'text-rose-400 bg-rose-500/20 ring-1 ring-rose-500/30'
              : 'inst-card-text'
          }`}>
            ${price.toLocaleString(undefined, { minimumFractionDigits: price < 1 ? 4 : 2, maximumFractionDigits: price < 1 ? 7 : 2 })}
          </span>
          <span className={`mono text-[11.5px] sm:text-[12px] font-bold ${up ? 'text-emerald-500' : 'text-rose-500'}`}>
            {up ? '▲' : '▼'} {Math.abs(currentPct).toFixed(2)}%
          </span>
        </div>
      </Link>
      {isEditing && onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDelete();
          }}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white hover:bg-rose-600 border border-white/80 flex items-center justify-center text-[10px] leading-none font-black shadow-sm z-30 transition-transform active:scale-90 cursor-pointer"
          title={`Delete ${item.symbol} from Crypto`}
          aria-label={`Delete ${item.symbol}`}
        >
          ✕
        </button>
      )}
    </div>
  );
});

// ─── Commodity Tile with Live Pulse & Flash ───────────────────────────────────
const CommodityTile = React.memo(function CommodityTile({
  item,
  isEditing,
  onDelete,
}: {
  item: CommodityItem;
  isEditing?: boolean;
  onDelete?: () => void;
}) {
  const { live, engineStatus } = useLiveSymbol(item.symbol);
  const hasLiveStream = Boolean(live && live.price > 0);
  const price = hasLiveStream ? live!.price : item.base;
  const currentPct = hasLiveStream && typeof live!.changePct === 'number'
    ? live!.changePct
    : (typeof item.changePct === 'number' ? item.changePct : 0.0);
  const up = currentPct >= 0;
  const isOpen = useMarketOpen(item.symbol, 'COMMODITY');
  const isLiveStreaming = isOpen && engineStatus === 'connected' && hasLiveStream && !live?.isSeeded;

  const flash = usePriceFlash(price, isOpen);

  return (
    <div className="relative group">
      <Link
        href={`/chart/${encodeURIComponent(item.symbol)}?market=USA`}
        className="rounded-xl border inst-subcard p-3 hover:border-current/45 transition-all shadow-sm flex flex-col gap-1 group block min-h-[96px]"
        title={`Open ${item.name} Interactive Chart`}
      >
        <div className="flex items-start justify-between gap-1">
          <div className="min-w-0 flex-1 pr-1">
            <div className="flex items-center gap-1.5 flex-nowrap">
              <span className="mono text-[13px] font-black inst-card-text group-hover:underline transition-colors whitespace-nowrap">
                {item.symbol}
              </span>
              <span className={`mono text-[8px] px-1 py-0.2 rounded font-black tracking-wider uppercase shrink-0 ${
                isLiveStreaming
                  ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                  : isOpen
                  ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                  : 'bg-slate-500/15 text-slate-400 border border-slate-500/30'
              }`}>
                {isLiveStreaming ? 'LIVE' : isOpen ? 'SYNC' : 'CLOSED'}
              </span>
            </div>
            <div className="text-[11px] inst-card-text-muted font-bold truncate" title={item.name}>
              {item.name}
            </div>
          </div>
          <div className="scale-90 origin-top-right shrink-0">
            <Sparkline symbol={item.symbol} up={up} changePct={currentPct} />
          </div>
        </div>
        <div className="flex items-end justify-between mt-2 pt-1 border-t border-[var(--theme-card-border)]/40">
          <div>
            <span className={`mono text-[13px] sm:text-[13.5px] font-black transition-all duration-300 rounded px-1 -mx-1 ${
              flash === 'up'
                ? 'text-emerald-400 bg-emerald-500/20 ring-1 ring-emerald-500/30'
                : flash === 'down'
                ? 'text-rose-400 bg-rose-500/20 ring-1 ring-rose-500/30'
                : 'inst-card-text'
            }`}>
              ${price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-[10px] text-[var(--theme-card-text-muted)] font-mono ml-1">
              {item.unit.includes('/') ? `/${item.unit.split('/')[1].trim()}` : ''}
            </span>
          </div>
          <span className={`mono text-[11.5px] sm:text-[12px] font-bold ${up ? 'text-emerald-500' : 'text-rose-500'}`}>
            {up ? '▲' : '▼'} {Math.abs(currentPct).toFixed(2)}%
          </span>
        </div>
      </Link>
      {isEditing && onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDelete();
          }}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white hover:bg-rose-600 border border-white/80 flex items-center justify-center text-[10px] leading-none font-black shadow-sm z-30 transition-transform active:scale-90 cursor-pointer"
          title={`Delete ${item.symbol} from Commodities`}
          aria-label={`Delete ${item.symbol}`}
        >
          ✕
        </button>
      )}
    </div>
  );
});

// ─── Forex Tile with Live Pulse & Flash ───────────────────────────────────────
const ForexTile = React.memo(function ForexTile({
  item,
  isEditing,
  onDelete,
}: {
  item: ForexItem;
  isEditing?: boolean;
  onDelete?: () => void;
}) {
  const { live, engineStatus } = useLiveSymbol(item.symbol);
  const hasLiveStream = Boolean(live && live.price > 0);
  const price = hasLiveStream ? live!.price : item.base;
  const currentPct = hasLiveStream && typeof live!.changePct === 'number'
    ? live!.changePct
    : (typeof item.changePct === 'number' ? item.changePct : 0.0);
  const up = currentPct >= 0;
  const isOpen = useMarketOpen(item.symbol, 'FOREX');
  const isLiveStreaming = isOpen && engineStatus === 'connected' && hasLiveStream && !live?.isSeeded;

  const flash = usePriceFlash(price, isOpen);

  return (
    <div className="relative group">
      <Link
        href={`/chart/${encodeURIComponent(item.symbol)}?market=USA`}
        className="rounded-xl border inst-subcard p-3 hover:border-current/45 transition-all shadow-sm flex flex-col gap-1 group block min-h-[96px]"
        title={`Open ${item.name} Interactive Chart`}
      >
        <div className="flex items-start justify-between gap-1">
          <div className="min-w-0 flex-1 pr-1">
            <div className="flex items-center gap-1.5 flex-nowrap">
              <span className="mono text-[13px] font-black inst-card-text group-hover:underline transition-colors whitespace-nowrap">
                {item.pair ? item.pair.replace(/\s+/g, '') : item.symbol.replace(/(\w{3})(\w{3})/, '$1/$2')}
              </span>
              <span className={`mono text-[8px] px-1 py-0.2 rounded font-black tracking-wider uppercase shrink-0 ${
                isLiveStreaming
                  ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                  : isOpen
                  ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                  : 'bg-slate-500/15 text-slate-400 border border-slate-500/30'
              }`}>
                {isLiveStreaming ? 'LIVE' : isOpen ? 'SYNC' : 'CLOSED'}
              </span>
            </div>
            <div className="text-[11px] inst-card-text-muted font-bold truncate" title={item.name}>
              {item.name}
            </div>
          </div>
          <div className="scale-90 origin-top-right shrink-0">
            <Sparkline symbol={item.symbol} up={up} changePct={currentPct} />
          </div>
        </div>
        <div className="flex items-end justify-between mt-2 pt-1 border-t border-[var(--theme-card-border)]/40">
          <div>
            <span className={`mono text-[13px] sm:text-[13.5px] font-black transition-all duration-300 rounded px-1 -mx-1 ${
              flash === 'up'
                ? 'text-emerald-400 bg-emerald-500/20 ring-1 ring-emerald-500/30'
                : flash === 'down'
                ? 'text-rose-400 bg-rose-500/20 ring-1 ring-rose-500/30'
                : 'inst-card-text'
            }`}>
              {price.toFixed(item.symbol.includes('JPY') || item.symbol.includes('INR') ? 2 : (price < 10 ? 4 : 2))}
            </span>
          </div>
          <span className={`mono text-[11.5px] sm:text-[12px] font-bold ${up ? 'text-emerald-500' : 'text-rose-500'}`}>
            {up ? '▲' : '▼'} {Math.abs(currentPct).toFixed(2)}%
          </span>
        </div>
      </Link>
      {isEditing && onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDelete();
          }}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white hover:bg-rose-600 border border-white/80 flex items-center justify-center text-[10px] leading-none font-black shadow-sm z-30 transition-transform active:scale-90 cursor-pointer"
          title={`Delete ${item.symbol} from Forex`}
          aria-label={`Delete ${item.symbol}`}
        >
          ✕
        </button>
      )}
    </div>
  );
});

// ─── Section Header with Interactive Edit Button ───────────────────────────────
function SectionHeader({
  title,
  badge,
  isEditing,
  onToggleEdit,
  onResetDefaults,
}: {
  title: string;
  badge?: string;
  isEditing: boolean;
  onToggleEdit: () => void;
  onResetDefaults: () => void;
}) {
  return (
    <div className="flex items-center justify-between mb-3 mt-6">
      <div className="flex items-center gap-2">
        <span className="mono text-[15px] sm:text-[16px] font-black inst-card-text tracking-widest uppercase">{title}</span>
        {badge && <span className="rounded-full border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-2.5 py-0.5 text-[11.5px] sm:text-[12.5px] mono font-bold inst-card-text">{badge}</span>}
      </div>
      <div className="flex items-center gap-2">
        {isEditing && (
          <button
            type="button"
            onClick={onResetDefaults}
            className="px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 text-[11.5px] mono font-bold transition-all cursor-pointer shadow-xs"
            title="Reset this section to default items"
          >
            Reset Defaults
          </button>
        )}
        <button
          type="button"
          onClick={onToggleEdit}
          className={`px-3 py-1 rounded-lg text-[12px] sm:text-[13px] mono font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
            isEditing
 ? 'inst-primary-btn '
              : 'border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text)] hover:border-current/45 hover:underline'
          }`}
          title={isEditing ? 'Save and exit edit mode' : 'Edit Dashboard: Add or Remove Items'}
        >
          <span>{isEditing ? '✓' : '✏️'}</span>
          <span>{isEditing ? 'DONE' : 'EDIT'}</span>
        </button>
      </div>
    </div>
  );
}

// ─── Dashboard Search & Add Bar Component ─────────────────────────────────────
interface SearchSuggestion {
  symbol: string;
  name: string;
  category: 'STOCK' | 'INDEX' | 'COMMODITY' | 'FOREX' | 'CRYPTO';
  sector?: string;
  base: number;
}

const STORAGE_PREFIX = 'mi007_dashboard_v7_';

export default function TerminalPage() {
  const { t } = useLanguage();
  const { market, setMarket, currency } = useMarket();

  // Active terminal module tab: 'all' (Full Dashboard) | 'commodities' | 'forex' | 'crypto' | 'charts' | 'alerts'
  const [activeTab, setActiveTab] = useState<'all' | 'commodities' | 'forex' | 'crypto' | 'charts' | 'alerts'>('all');

  // State: Edit mode toggle
  const [isEditing, setIsEditing] = useState(false);

  // State: Dynamic instrument lists initialized from localStorage or defaults
  const [indices, setIndices] = useState<IndexItem[]>(() => {
    return market === 'INDIA' ? DEFAULT_INDIA_INDICES : market === 'USA' ? DEFAULT_USA_INDICES : DEFAULT_UAE_INDICES;
  });

  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(() => {
    return market === 'INDIA' ? DEFAULT_INDIA_WATCHLIST : market === 'USA' ? DEFAULT_USA_WATCHLIST : DEFAULT_UAE_WATCHLIST;
  });

  const [crypto, setCrypto] = useState<CryptoItem[]>(DEFAULT_CRYPTO);
  const [commodities, setCommodities] = useState<CommodityItem[]>(DEFAULT_COMMODITIES);
  const [forex, setForex] = useState<ForexItem[]>(DEFAULT_FOREX);

  // Read URL query/hash on mount and load saved commodities/forex
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const view = params.get('view') || params.get('tab');
      if (view === 'commodities' || window.location.hash === '#commodities') {
        setActiveTab('commodities');
        setTargetCategory('COMMODITY');
      } else if (view === 'forex' || window.location.hash === '#forex') {
        setActiveTab('forex');
        setTargetCategory('FOREX');
      } else if (view === 'crypto' || window.location.hash === '#crypto') {
        setActiveTab('crypto');
        setTargetCategory('CRYPTO');
      } else if (view === 'charts' || window.location.hash === '#charts') {
        setActiveTab('charts');
      } else if (view === 'alerts' || window.location.hash === '#alerts') {
        setActiveTab('alerts');
      }

      try {
        const savedComm = localStorage.getItem(`${STORAGE_PREFIX}commodities`);
        if (savedComm) {
          const parsed = JSON.parse(savedComm);
          if (Array.isArray(parsed)) {
            const defaultMap = new Map(DEFAULT_COMMODITIES.map(d => [d.symbol, d]));
            let upgraded = (parsed as CommodityItem[]).map(p => {
              const def = defaultMap.get(p.symbol);
              if (def && (p.changePct === 0 || !p.changePct || Math.abs(p.base - def.base) / def.base > 0.4)) {
                return { ...p, base: def.base, changePct: def.changePct };
              }
              return p;
            });
            // Migrate legacy default list that had duplicate CRUDEOIL + WTI -> WTI in CRUDEOIL's slot + ZINC
            const hasCrude = upgraded.some(c => c.symbol === 'CRUDEOIL');
            const hasWti = upgraded.some(c => c.symbol === 'WTI');
            if (hasCrude && hasWti) {
              const wtiItem = upgraded.find(c => c.symbol === 'WTI')!;
              upgraded = upgraded
                .filter(c => c.symbol !== 'WTI')
                .map(c => (c.symbol === 'CRUDEOIL' ? wtiItem : c));
              if (!upgraded.some(c => c.symbol === 'ZINC')) {
                const zincDef = defaultMap.get('ZINC');
                if (zincDef) upgraded.push(zincDef);
              }
              try {
                localStorage.setItem(`${STORAGE_PREFIX}commodities`, JSON.stringify(upgraded));
              } catch {}
            }
            setCommodities(upgraded);
          }
        }

        const savedFx = localStorage.getItem(`${STORAGE_PREFIX}forex`);
        if (savedFx) {
          const parsed = JSON.parse(savedFx);
          if (Array.isArray(parsed)) {
            const defaultMap = new Map(DEFAULT_FOREX.map(d => [d.symbol, d]));
            const upgraded = (parsed as ForexItem[]).map(p => {
              const def = defaultMap.get(p.symbol);
              if (def && (p.changePct === 0 || !p.changePct || Math.abs(p.base - def.base) / def.base > 0.4)) {
                return { ...p, base: def.base, changePct: def.changePct };
              }
              return p;
            });
            setForex(upgraded);
          }
        }
      } catch {}
    }
  }, []);

  // Sync state when market changes or load from localStorage
  useEffect(() => {
    try {
      const defIndices = market === 'INDIA' ? DEFAULT_INDIA_INDICES : market === 'USA' ? DEFAULT_USA_INDICES : DEFAULT_UAE_INDICES;
      const savedIndices = localStorage.getItem(`${STORAGE_PREFIX}indices_${market}`);
      if (savedIndices) {
        try {
          const parsed: IndexItem[] = JSON.parse(savedIndices);
          const defMap = new Map(defIndices.map(d => [d.symbol, d]));
          const upgraded = parsed.map(p => {
            const def = defMap.get(p.symbol);
            if (def && (p.changePct === 0 || !p.changePct || (def.base > 0 && Math.abs(p.base - def.base) / def.base > 0.4))) {
              return { ...p, base: def.base, changePct: def.changePct };
            }
            return p;
          });
          setIndices(upgraded);
        } catch {
          setIndices(defIndices);
        }
      } else {
        setIndices(defIndices);
      }

      const defWatchlist = market === 'INDIA' ? DEFAULT_INDIA_WATCHLIST : market === 'USA' ? DEFAULT_USA_WATCHLIST : DEFAULT_UAE_WATCHLIST;
      const savedWatchlist = localStorage.getItem(`${STORAGE_PREFIX}watchlist_${market}`);
      if (savedWatchlist) {
        try {
          const parsed: WatchlistItem[] = JSON.parse(savedWatchlist);
          const defWatMap = new Map(defWatchlist.map(d => [d.symbol, d]));
          const upgradedWat = parsed.map(p => {
            const def = defWatMap.get(p.symbol);
            if (def && (p.changePct === 0 || !p.changePct || (def.base > 0 && Math.abs(p.base - def.base) / def.base > 0.4))) {
              return { ...p, base: def.base, changePct: def.changePct };
            }
            return p;
          });
          setWatchlist(upgradedWat);
        } catch {
          setWatchlist(defWatchlist);
        }
      } else {
        setWatchlist(defWatchlist);
      }

      const savedCrypto = localStorage.getItem(`${STORAGE_PREFIX}crypto`);
      if (savedCrypto) {
        try {
          const parsed = JSON.parse(savedCrypto);
          if (Array.isArray(parsed)) {
            const defMap = new Map(DEFAULT_CRYPTO.map(d => [d.symbol, d]));
            const upgraded = parsed.map((p: CryptoItem) => {
              const def = defMap.get(p.symbol);
              if (def && (p.changePct === 0 || !p.changePct || Math.abs(p.base - def.base) / def.base > 0.4)) {
                return { ...p, base: def.base, changePct: def.changePct };
              }
              return p;
            });
            setCrypto(upgraded);
          } else {
            setCrypto(DEFAULT_CRYPTO);
          }
        } catch {
          setCrypto(DEFAULT_CRYPTO);
        }
      } else {
        setCrypto(DEFAULT_CRYPTO);
      }
    } catch {
      // Fallback to defaults
    }
  }, [market]);

  const syncDashboardToCloud = () => {
    try {
      if (localStorage.getItem('mi007_config_cloud_sync') !== 'false') {
        void pushCloudWorkspace(false);
      }
    } catch {}
  };

  // Persist indices to localStorage + per-user cloud workspace
  const updateIndices = (newList: IndexItem[]) => {
    setIndices(newList);
    try {
      localStorage.setItem(`${STORAGE_PREFIX}indices_${market}`, JSON.stringify(newList));
    } catch {}
    syncDashboardToCloud();
  };

  // Persist watchlist to localStorage + per-user cloud workspace
  const updateWatchlist = (newList: WatchlistItem[]) => {
    setWatchlist(newList);
    try {
      localStorage.setItem(`${STORAGE_PREFIX}watchlist_${market}`, JSON.stringify(newList));
    } catch {}
    syncDashboardToCloud();
  };

  // Persist crypto to localStorage + per-user cloud workspace
  const updateCrypto = (newList: CryptoItem[]) => {
    setCrypto(newList);
    try {
      localStorage.setItem(`${STORAGE_PREFIX}crypto`, JSON.stringify(newList));
    } catch {}
    syncDashboardToCloud();
  };

  // Persist commodities to localStorage + per-user cloud workspace
  const updateCommodities = (newList: CommodityItem[]) => {
    setCommodities(newList);
    try {
      localStorage.setItem(`${STORAGE_PREFIX}commodities`, JSON.stringify(newList));
    } catch {}
    syncDashboardToCloud();
  };

  // Persist forex to localStorage + per-user cloud workspace
  const updateForex = (newList: ForexItem[]) => {
    setForex(newList);
    try {
      localStorage.setItem(`${STORAGE_PREFIX}forex`, JSON.stringify(newList));
    } catch {}
    syncDashboardToCloud();
  };

  // ─── Delete Handlers ───
  const handleDeleteIndex = (symbol: string) => {
    const updated = indices.filter(i => i.symbol.toUpperCase() !== symbol.toUpperCase());
    updateIndices(updated);
    showToast(`Removed ${symbol} from Core Indices`);
  };

  const handleDeleteWatchlist = (symbol: string) => {
    const updated = watchlist.filter(w => w.symbol.toUpperCase() !== symbol.toUpperCase());
    updateWatchlist(updated);
    showToast(`Removed ${symbol} from Strategic Watchlist`);
  };

  const handleDeleteCrypto = (symbol: string) => {
    const updated = crypto.filter(c => c.symbol.toUpperCase() !== symbol.toUpperCase());
    updateCrypto(updated);
    showToast(`Removed ${symbol} from Crypto Intelligence`);
  };

  const handleDeleteCommodity = (symbol: string) => {
    const updated = commodities.filter(c => c.symbol.toUpperCase() !== symbol.toUpperCase());
    updateCommodities(updated);
    showToast(`Removed ${symbol} from Commodities Intelligence`);
  };

  const handleDeleteForex = (symbol: string) => {
    const updated = forex.filter(f => f.symbol.toUpperCase() !== symbol.toUpperCase());
    updateForex(updated);
    showToast(`Removed ${symbol} from Forex Intelligence`);
  };

  const handleResetDefaults = (section: 'indices' | 'watchlist' | 'commodities' | 'forex' | 'crypto') => {
    if (section === 'indices') {
      const defInd = market === 'INDIA' ? DEFAULT_INDIA_INDICES : market === 'USA' ? DEFAULT_USA_INDICES : DEFAULT_UAE_INDICES;
      setIndices(defInd);
      try { localStorage.removeItem(`${STORAGE_PREFIX}indices_${market}`); } catch {}
      syncDashboardToCloud();
      showToast(`Reset ${MARKETS[market].label} Core Indices to defaults`);
      return;
    }
    if (section === 'watchlist') {
      const defWat = market === 'INDIA' ? DEFAULT_INDIA_WATCHLIST : market === 'USA' ? DEFAULT_USA_WATCHLIST : DEFAULT_UAE_WATCHLIST;
      setWatchlist(defWat);
      try { localStorage.removeItem(`${STORAGE_PREFIX}watchlist_${market}`); } catch {}
      syncDashboardToCloud();
      showToast(`Reset ${MARKETS[market].label} Strategic Watchlist to defaults`);
      return;
    }
    if (section === 'commodities') {
      setCommodities(DEFAULT_COMMODITIES);
      try { localStorage.removeItem(`${STORAGE_PREFIX}commodities`); } catch {}
      syncDashboardToCloud();
      showToast('Reset Commodities Intelligence to defaults');
      return;
    }
    if (section === 'forex') {
      setForex(DEFAULT_FOREX);
      try { localStorage.removeItem(`${STORAGE_PREFIX}forex`); } catch {}
      syncDashboardToCloud();
      showToast('Reset Forex Intelligence to defaults');
      return;
    }
    setCrypto(DEFAULT_CRYPTO);
    try { localStorage.removeItem(`${STORAGE_PREFIX}crypto`); } catch {}
    showToast('Reset Crypto Intelligence to defaults');
  };

  // ─── Search & Add System ───
  const [searchQuery, setSearchQuery] = useState('');
  const [targetCategory, setTargetCategory] = useState<'AUTO' | 'STOCK' | 'INDEX' | 'COMMODITY' | 'FOREX' | 'CRYPTO'>('AUTO');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState<{ message: string; isError?: boolean } | null>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectTab = (tab: 'all' | 'commodities' | 'forex' | 'crypto' | 'charts' | 'alerts') => {
    setActiveTab(tab);
    if (tab === 'all') setTargetCategory('AUTO');
    else if (tab === 'commodities') setTargetCategory('COMMODITY');
    else if (tab === 'forex') setTargetCategory('FOREX');
    else if (tab === 'crypto') setTargetCategory('CRYPTO');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (tab === 'all') {
        url.searchParams.delete('tab');
        url.searchParams.delete('view');
      } else {
        url.searchParams.set('tab', tab);
        url.searchParams.delete('view');
      }
      url.hash = '';
      window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    }
  };

  const showToast = (message: string, isError = false) => {
    setFeedbackToast({ message, isError });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setFeedbackToast(null);
      toastTimerRef.current = null;
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Click outside to close search dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Compute live search suggestions strictly scoped to the active tab & market:
  // - Dashboard (INDIA / USA / UAE): ONLY that market's Stocks & Indices
  // - Commodities tab: ONLY Commodities
  // - Forex tab: ONLY Forex
  // - Crypto tab: ONLY Crypto
  const searchSuggestions: SearchSuggestion[] = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    if (!q) return [];

    const results: SearchSuggestion[] = [];

    const effectiveTabCat: 'DASHBOARD' | 'COMMODITY' | 'FOREX' | 'CRYPTO' =
      activeTab === 'commodities'
        ? 'COMMODITY'
        : activeTab === 'forex'
          ? 'FOREX'
          : activeTab === 'crypto'
            ? 'CRYPTO'
            : 'DASHBOARD';

    if (effectiveTabCat === 'CRYPTO' || targetCategory === 'CRYPTO') {
      Object.entries(KNOWN_CRYPTOS).forEach(([sym, data]) => {
        if (sym.includes(q) || data.name.toUpperCase().includes(q)) {
          results.push({ symbol: sym, name: data.name, category: 'CRYPTO', base: data.base });
        }
      });
      return results.slice(0, 20);
    }

    if (effectiveTabCat === 'COMMODITY' || targetCategory === 'COMMODITY') {
      Object.entries(KNOWN_COMMODITIES).forEach(([sym, data]) => {
        if (sym === 'CRUDEOIL') return; // Replaced by WTI
        if (sym.includes(q) || data.name.toUpperCase().includes(q)) {
          results.push({ symbol: sym, name: data.name, category: 'COMMODITY', base: data.base });
        }
      });
      return results.slice(0, 20);
    }

    if (effectiveTabCat === 'FOREX' || targetCategory === 'FOREX') {
      const seenForex = new Set<string>();
      Object.entries(KNOWN_FOREX).forEach(([sym, data]) => {
        const canonical = sym === 'UADCAD' ? 'USDCAD' : sym;
        if (seenForex.has(canonical)) return;
        if (sym.includes(q) || data.name.toUpperCase().includes(q) || data.pair.toUpperCase().includes(q) || (q.includes('UAD') && canonical === 'USDCAD')) {
          seenForex.add(canonical);
          results.push({ symbol: canonical, name: data.pair, category: 'FOREX', base: data.base });
        }
      });
      return results.slice(0, 20);
    }

    // Dashboard tab (INDIA / USA / UAE): strictly that market's Indices + Stocks ONLY
    Object.entries(KNOWN_INDICES).forEach(([sym, data]) => {
      if (data.market !== market) return;
      if (sym.includes(q) || data.name.toUpperCase().includes(q)) {
        results.push({ symbol: sym, name: data.name, category: 'INDEX', base: data.base });
      }
    });

    if (market === 'USA') {
      Object.entries(KNOWN_US_STOCKS).forEach(([sym, data]) => {
        if (sym.includes(q) || data.name.toUpperCase().includes(q)) {
          results.push({ symbol: sym, name: data.name, category: 'STOCK', sector: data.sector, base: data.base });
        }
      });
    } else if (market === 'UAE') {
      Object.entries(KNOWN_UAE_STOCKS).forEach(([sym, data]) => {
        if (sym.includes(q) || data.name.toUpperCase().includes(q)) {
          results.push({ symbol: sym, name: data.name, category: 'STOCK', sector: data.sector, base: data.base });
        }
      });
    } else if (market === 'INDIA') {
      const zerodhaMatches = searchZerodhaStocks(q, 30);
      zerodhaMatches.forEach((z) => {
        if (!results.some(r => r.symbol === z.symbol)) {
          const isIdx = z.sector?.includes('Index') || z.name?.includes('INDEX');
          results.push({
            symbol: z.symbol,
            name: z.name,
            category: isIdx ? 'INDEX' : 'STOCK',
            sector: z.sector || (isIdx ? 'Benchmark Index' : 'Equities'),
            base: z.lastPrice && z.lastPrice > 0 ? z.lastPrice : 500,
          });
        }
      });
    }

    if (targetCategory === 'STOCK' || targetCategory === 'INDEX') {
      return results.filter(r => r.category === targetCategory).slice(0, 20);
    }

    return results.slice(0, 20);
  }, [searchQuery, targetCategory, market, activeTab]);

  // Execute Add to Dashboard
  const handleAddInstrument = (item?: SearchSuggestion) => {
    const rawSym = (item?.symbol || searchQuery).trim().toUpperCase();
    if (!rawSym) return;

    let targetCat: 'STOCK' | 'INDEX' | 'COMMODITY' | 'FOREX' | 'CRYPTO' = 'STOCK';

    if (activeTab === 'commodities') {
      targetCat = 'COMMODITY';
    } else if (activeTab === 'forex') {
      targetCat = 'FOREX';
    } else if (activeTab === 'crypto') {
      targetCat = 'CRYPTO';
    } else if (targetCategory !== 'AUTO') {
      targetCat = targetCategory;
    } else if (item) {
      targetCat = item.category;
    } else if (KNOWN_CRYPTOS[rawSym]) {
      showToast(`${rawSym} is a Crypto — switch to the Crypto tab to add it`, true);
      return;
    } else if (KNOWN_COMMODITIES[rawSym]) {
      showToast(`${rawSym} is a Commodity — switch to the Commodities tab to add it`, true);
      return;
    } else if (KNOWN_FOREX[rawSym]) {
      showToast(`${rawSym} is a Forex pair — switch to the Forex tab to add it`, true);
      return;
    } else if (KNOWN_INDICES[rawSym] && KNOWN_INDICES[rawSym].market === market) {
      targetCat = 'INDEX';
    }

    // Add to Crypto
    if (targetCat === 'CRYPTO') {
      if (crypto.some(c => c.symbol.toUpperCase() === rawSym)) {
        showToast(`${rawSym} is already in Crypto Intelligence`, true);
        return;
      }
      const cryptData = KNOWN_CRYPTOS[rawSym] || { name: item?.name || `${rawSym} Coin`, base: item?.base || 1.0 };
      const newCryptoItem: CryptoItem = {
        symbol: rawSym,
        name: cryptData.name,
        base: cryptData.base,
        changePct: 0,
      };
      updateCrypto([...crypto, newCryptoItem]);
      if (activeTab !== 'crypto') selectTab('crypto');
      showToast(`✓ Added ${rawSym} to Crypto Intelligence`);
      setSearchQuery('');
      setIsDropdownOpen(false);
      return;
    }

    // Add to Commodities
    if (targetCat === 'COMMODITY') {
      if (commodities.some(c => c.symbol.toUpperCase() === rawSym)) {
        showToast(`${rawSym} is already in Commodities Intelligence`, true);
        return;
      }
      const commData = KNOWN_COMMODITIES[rawSym] || { name: item?.name || `${rawSym} Commodity`, base: item?.base || 100.0, unit: 'USD / contract', category: 'Commodities' };
      const newCommItem: CommodityItem = {
        symbol: rawSym,
        name: commData.name,
        base: commData.base,
        unit: commData.unit,
        category: commData.category,
        changePct: 0,
      };
      updateCommodities([...commodities, newCommItem]);
      if (activeTab !== 'commodities') selectTab('commodities');
      showToast(`✓ Added ${rawSym} to Commodities Intelligence`);
      setSearchQuery('');
      setIsDropdownOpen(false);
      return;
    }

    // Add to Forex
    if (targetCat === 'FOREX') {
      const canonicalSym = rawSym === 'UADCAD' ? 'USDCAD' : rawSym;
      if (forex.some(f => f.symbol.toUpperCase() === canonicalSym)) {
        showToast(`${canonicalSym} is already in Forex Intelligence`, true);
        return;
      }
      const fxData = KNOWN_FOREX[canonicalSym] || KNOWN_FOREX[rawSym] || { name: item?.name || `${canonicalSym} FX Pair`, base: item?.base || 1.0, pair: canonicalSym.length === 6 ? `${canonicalSym.slice(0, 3)} / ${canonicalSym.slice(3)}` : canonicalSym, pipSpread: '1.0 pips' };
      const newForexItem: ForexItem = {
        symbol: canonicalSym,
        name: fxData.name,
        pair: fxData.pair,
        base: fxData.base,
        pipSpread: fxData.pipSpread,
        changePct: 0,
      };
      updateForex([...forex, newForexItem]);
      if (activeTab !== 'forex') selectTab('forex');
      showToast(`✓ Added ${canonicalSym} to Forex Intelligence`);
      setSearchQuery('');
      setIsDropdownOpen(false);
      return;
    }

    // Block cross-market indices & stocks so US/UAE instruments can never be added to India (and vice versa)
    const knownIdx = KNOWN_INDICES[rawSym];
    if (knownIdx && knownIdx.market !== market) {
      showToast(`${rawSym} is a ${knownIdx.market} index — switch market to ${knownIdx.market} to add it`, true);
      return;
    }

    // Add to Core Indices
    if (targetCat === 'INDEX') {
      if (indices.some(i => i.symbol.toUpperCase() === rawSym)) {
        showToast(`${rawSym} is already in Core Indices`, true);
        return;
      }
      if (!knownIdx || knownIdx.market !== market) {
        showToast(`${rawSym} is not a recognized ${MARKETS[market].label} index`, true);
        return;
      }
      const newIndexItem: IndexItem = {
        symbol: rawSym,
        name: knownIdx.name,
        base: knownIdx.base,
        changePct: 0,
      };
      updateIndices([...indices, newIndexItem]);
      showToast(`✓ Added ${rawSym} to Core Indices`);
      setSearchQuery('');
      setIsDropdownOpen(false);
      return;
    }

    // Add to Strategic Watchlist
    if (watchlist.some(w => w.symbol.toUpperCase() === rawSym)) {
      showToast(`${rawSym} is already in Strategic Watchlist`, true);
      return;
    }

    // Strict market validation for stocks
    const zStock = findZerodhaStockBySymbol(rawSym);
    const usStock = KNOWN_US_STOCKS[rawSym];
    const uaeStock = KNOWN_UAE_STOCKS[rawSym];

    if (market === 'INDIA') {
      if (usStock && !zStock) {
        showToast(`${rawSym} is a USA stock — switch market to USA to add it`, true);
        return;
      }
      if (uaeStock && !zStock) {
        showToast(`${rawSym} is a UAE stock — switch market to UAE to add it`, true);
        return;
      }
      if (!zStock) {
        showToast(`${rawSym} is not a recognized Indian (NSE) stock — pick a stock from the list`, true);
        return;
      }
    } else if (market === 'USA') {
      if (uaeStock && !usStock) {
        showToast(`${rawSym} is a UAE stock — switch market to UAE to add it`, true);
        return;
      }
      if (zStock && !usStock) {
        showToast(`${rawSym} is an Indian (NSE) stock — switch market to INDIA to add it`, true);
        return;
      }
    } else if (market === 'UAE') {
      if (usStock && !uaeStock) {
        showToast(`${rawSym} is a USA stock — switch market to USA to add it`, true);
        return;
      }
      if (zStock && !uaeStock) {
        showToast(`${rawSym} is an Indian (NSE) stock — switch market to INDIA to add it`, true);
        return;
      }
    }

    // Resolve name, sector, and base price from catalogs
    let stockName = item?.name;
    let stockSector = item?.sector || 'Equities';
    let stockBase = item?.base || 500.0;

    if (market === 'INDIA' && zStock) {
      stockName = zStock.name;
      stockSector = zStock.sector || 'Equities';
      stockBase = zStock.lastPrice && zStock.lastPrice > 0 ? zStock.lastPrice : 500;
    } else if (market === 'USA' && usStock) {
      stockName = usStock.name;
      stockSector = usStock.sector;
      stockBase = usStock.base;
    } else if (market === 'UAE' && uaeStock) {
      stockName = uaeStock.name;
      stockSector = uaeStock.sector;
      stockBase = uaeStock.base;
    }

    const newWatchlistItem: WatchlistItem = {
      symbol: rawSym,
      name: stockName || `${rawSym} Ltd`,
      sector: stockSector,
      base: stockBase,
      changePct: 0,
    };

    updateWatchlist([newWatchlistItem, ...watchlist]);
    showToast(`✓ Added ${rawSym} to Strategic Watchlist`);
    setSearchQuery('');
    setIsDropdownOpen(false);
  };

  const defaultChartSym = market === 'INDIA' ? 'NIFTY' : market === 'USA' ? 'SPX' : 'DFMGI';
  const [chartLayout, setChartLayout] = useState<1 | 2 | 4>(1);
  const multiChartSymbols =
    market === 'INDIA'
      ? ['NIFTY 50', 'BANKNIFTY', 'RELIANCE', 'TCS']
      : market === 'USA'
      ? ['SPX', 'QQQ', 'NVDA', 'AAPL']
      : ['DFMGI', 'EMAAR', 'FAB', 'DEWA'];

  return (
    <>
      <Navbar
        market={market}
        onMarketChange={setMarket}
        activeTerminalTab={activeTab}
        onTerminalTabChange={selectTab}
      />

      <main className="min-h-screen pt-[86px] sm:pt-[92px] relative z-20 bg-transparent pb-10">
        {/* ── Master Dashboard Layer (Standard 1600px container matching Navbar & Screener) ── */}
        <div className="mx-auto max-w-[1600px] w-full px-2.5 xs:px-4 sm:px-6 lg:px-8 py-2.5 sm:py-4 relative z-20 isolate">
          <div className="relative rounded-xl border terminal-page-panel shadow-sm p-2.5 xs:p-3.5 sm:p-5 lg:p-6 overflow-hidden">
            {/* ── Outer Bezel Header ── */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-5 sm:mb-6 pb-4 sm:pb-5 border-b border-[var(--theme-card-border)] relative z-[100]">
              <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                <Link
                  href="/"
                  className="px-2.5 sm:px-3 py-1.5 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text)] hover:border-current/45 transition-colors flex items-center gap-1.5 sm:gap-2 mono text-[11px] sm:text-[11.5px] font-semibold shrink-0 group"
                  title="Return to Home"
                >
                  <span className="opacity-70 group-hover:-translate-x-0.5 transition-transform">←</span>
                  <span>{t('nav.home')}</span>
                </Link>

                <div className="flex h-[42px] w-[42px] sm:h-[55px] sm:w-[55px] items-center justify-center flex-shrink-0 overflow-visible">
                  <Falcon3DLogo
                    src="/images/logo-falcon-transparent.png"
                    alt="MARKET INTELLIGENCE - 007"
                    width={50}
                    height={50}
                    className="w-full h-full object-contain"
                    disable3d
                  />
                </div>
                <div className="min-w-0">
                  <h1 className="text-[14px] xs:text-[15.5px] sm:text-[17px] md:text-[19px] uppercase whitespace-nowrap flex items-center truncate">
                    <span className="brand-title-dark font-black tracking-[0.06em]">Market Intelligence - 007</span>
                  </h1>
                  <p className="text-[10px] sm:text-[11px] tracking-[0.18em] uppercase font-mono font-semibold inst-card-text-muted mt-0.5 truncate">
                    {t('nav.tagline')}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3">
                <MarketToggle selected={market} onChange={setMarket} />
              </div>
            </div>

            {/* ── Module Tabs: Centered IBM Plex Sans Institutional Segmented Bar ── */}
            <div className="flex justify-center mb-6 overflow-x-auto no-scrollbar max-w-full">
              <div className="w-full sm:w-fit inline-flex flex-wrap sm:flex-nowrap items-center justify-center gap-1 p-1 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]">
                <button
                  type="button"
                  onClick={() => selectTab('all')}
                  className={`px-3.5 py-1.5 rounded-md font-sans text-[12.5px] tracking-wide text-center transition-colors flex items-center justify-center cursor-pointer ${
                    activeTab === 'all'
                      ? 'inst-primary-btn font-semibold'
                      : 'font-medium text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:bg-current/[0.06]'
                  }`}
                >
                  <span>{t('nav.dashboard')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('commodities')}
                  className={`px-3.5 py-1.5 rounded-md font-sans text-[12.5px] tracking-wide text-center transition-colors flex items-center justify-center cursor-pointer ${
                    activeTab === 'commodities'
                      ? 'inst-primary-btn font-semibold'
                      : 'font-medium text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:bg-current/[0.06]'
                  }`}
                >
                  <span>{t('term.commodities')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('forex')}
                  className={`px-3.5 py-1.5 rounded-md font-sans text-[12.5px] tracking-wide text-center transition-colors flex items-center justify-center cursor-pointer ${
                    activeTab === 'forex'
                      ? 'inst-primary-btn font-semibold'
                      : 'font-medium text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:bg-current/[0.06]'
                  }`}
                >
                  <span>{t('term.forex')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('crypto')}
                  className={`px-3.5 py-1.5 rounded-md font-sans text-[12.5px] tracking-wide text-center transition-colors flex items-center justify-center cursor-pointer ${
                    activeTab === 'crypto'
                      ? 'inst-primary-btn font-semibold'
                      : 'font-medium text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:bg-current/[0.06]'
                  }`}
                >
                  <span>{t('term.crypto')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('charts')}
                  className={`px-3.5 py-1.5 rounded-md font-sans text-[12.5px] tracking-wide text-center transition-colors flex items-center justify-center cursor-pointer ${
                    activeTab === 'charts'
                      ? 'inst-primary-btn font-semibold'
                      : 'font-medium text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:bg-current/[0.06]'
                  }`}
                >
                  <span>{t('nav.charts')}</span>
                </button>
                <Link
                  href="/terminal/screener"
                  className="px-3.5 py-1.5 rounded-md font-sans text-[12.5px] font-medium tracking-wide text-center transition-colors text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:bg-current/[0.06] flex items-center justify-center"
                >
                  <span>{t('nav.screener')}</span>
                </Link>
                <Link
                  href="/terminal/fno"
                  className="px-3.5 py-1.5 rounded-md font-sans text-[12.5px] font-medium tracking-wide text-center transition-colors text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:bg-current/[0.06] flex items-center justify-center"
                >
                  <span>{t('nav.fno')}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => selectTab('alerts')}
                  className={`px-3.5 py-1.5 rounded-md font-sans text-[12.5px] tracking-wide text-center transition-colors flex items-center justify-center cursor-pointer ${
                    activeTab === 'alerts'
                      ? 'inst-primary-btn font-semibold'
                      : 'font-medium text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:bg-current/[0.06]'
                  }`}
                >
                  <span>{t('term.alerts')}</span>
                </button>
              </div>
            </div>



            {/* ── Search Bar with Add Button for Stocks, Index, Commodities, Forex, or Crypto ── */}
            {activeTab !== 'charts' && activeTab !== 'alerts' && (
              <div className="p-4 sm:p-5 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] shadow-md mb-6 relative z-30" ref={searchContainerRef}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span className="mono text-[13px] sm:text-[14px] font-black inst-card-text uppercase tracking-wider">
                      {activeTab === 'commodities'
                        ? 'Add Commodity to Commodities Intelligence'
                        : activeTab === 'forex'
                        ? 'Add Currency Pair to Forex Intelligence'
                        : activeTab === 'crypto'
                        ? 'Add Cryptocurrency to Crypto Intelligence'
                        : 'Add New Instrument to Dashboard'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['AUTO', 'STOCK', 'INDEX', 'COMMODITY', 'FOREX', 'CRYPTO'] as const).map(cat => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setTargetCategory(cat)}
                        className={`px-2.5 py-1 rounded-lg mono text-[11px] font-bold transition-all cursor-pointer ${
                          targetCategory === cat
 ? 'inst-primary-btn font-black shadow-xs'
                            : 'border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)]'
                        }`}
                      >
                        {cat === 'AUTO' ? 'Auto-Detect' : cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Input + Add Button row */}
                <div className="flex items-center gap-2.5 relative">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setIsDropdownOpen(true);
                      }}
                      onFocus={() => setIsDropdownOpen(true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const qUpper = searchQuery.trim().toUpperCase();
                          const exact =
                            searchSuggestions.find(s => s.symbol.toUpperCase() === qUpper) ??
                            (searchSuggestions.length === 1 ? searchSuggestions[0] : undefined);
                          handleAddInstrument(exact);
                        }
                      }}
                      placeholder={
                        activeTab === 'commodities'
                          ? 'Search commodities (GOLD, CRUDEOIL, SILVER, NATGAS) to add...'
                          : activeTab === 'forex'
                          ? 'Search major currency pairs (EURUSD, GBPUSD, USDJPY, USDINR) to add...'
                          : activeTab === 'crypto'
                          ? 'Search cryptocurrencies (BTC, ETH, SOL, BNB, DOGE) to add...'
                          : market === 'INDIA'
                          ? 'Search from 3,800+ Indian stocks, indices, or crypto...'
                          : 'Search stocks, indices, or crypto...'
                      }
                      className="w-full px-4 py-2.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] text-[var(--theme-card-text)] placeholder-slate-400 mono text-[13px] font-medium focus:outline-none focus:border-current/60 shadow-inner"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setIsDropdownOpen(false);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[var(--theme-card-text)] font-mono text-xs cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const qUpper = searchQuery.trim().toUpperCase();
                      const exact =
                        searchSuggestions.find(s => s.symbol.toUpperCase() === qUpper) ??
                        (searchSuggestions.length === 1 ? searchSuggestions[0] : undefined);
                      handleAddInstrument(exact);
                    }}
                    disabled={!searchQuery.trim()}
 className="px-5 py-2.5 rounded-xl inst-primary-btn disabled:opacity-40 disabled:cursor-not-allowed mono text-[13px] font-black tracking-wider shadow-md transition-all flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95"
                  >
                    <span>+</span>
                    <span>ADD</span>
                  </button>
                </div>

                {/* Floating Dropdown Suggestions */}
                {isDropdownOpen && searchQuery.trim().length > 0 && (
                  <div className="absolute top-full left-4 right-4 mt-2 max-h-72 overflow-y-auto rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-2xl z-50 divide-y divide-[var(--theme-card-border)]/50">
                    {searchSuggestions.length === 0 ? (
                      <div className="p-4 text-center mono text-xs text-[var(--theme-card-text-muted)]">
                        No matching catalog items found. Click <strong className="text-emerald-500">+ ADD</strong> to register <span className="font-bold text-[var(--theme-card-text)]">{searchQuery.toUpperCase()}</span> directly.
                      </div>
                    ) : (
                      searchSuggestions.map((item) => (
                        <div
                          key={`${item.category}-${item.symbol}`}
                          onClick={() => handleAddInstrument(item)}
                          className="px-4 py-2.5 flex items-center justify-between hover:bg-current/[0.08] cursor-pointer transition-colors group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="mono text-[13px] font-black text-emerald-500 dark:text-emerald-400 group-hover:underline">
                              {item.symbol}
                            </span>
                            <span className="text-[12px] text-[var(--theme-card-text)] truncate max-w-xs sm:max-w-md">
                              {item.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="mono text-[10.5px] font-bold px-2 py-0.5 rounded bg-[var(--theme-card-surface)] text-[var(--theme-card-text-muted)] border border-[var(--theme-card-border)]">
                              {item.category}
                            </span>
                            <span className="mono text-[11px] font-bold text-emerald-500 group-hover:translate-x-0.5 transition-transform">
                              + ADD
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Feedback Toast */}
                {feedbackToast && (
                  <div
                    className={`mt-2 px-3 py-1.5 rounded-lg mono text-[12px] font-bold flex items-center gap-2 animate-in fade-in ${
                      feedbackToast.isError
                        ? 'bg-rose-500/15 border border-rose-500/40 text-rose-500 dark:text-rose-400'
                        : 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    <span>{feedbackToast.isError ? '⚠️' : '✓'}</span>
                    <span>{feedbackToast.message}</span>
                  </div>
                )}
              </div>
            )}

            {/* ── Charts Module (Shown on CHARTS tab) ── */}
            {activeTab === 'charts' && (
              <div className="relative w-full rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xl overflow-hidden h-[calc(100dvh-9.5rem)] min-h-[480px] sm:min-h-[540px] md:min-h-[600px] lg:min-h-[660px] xl:min-h-[720px] flex flex-col mb-4 sm:mb-8 animate-in fade-in duration-150">
                {chartLayout > 1 && (
                  <button
                    onClick={() => setChartLayout(1)}
                    className="absolute top-2 right-2 z-[60] px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold shadow-lg flex items-center gap-1 cursor-pointer transition-colors"
                    title="Exit Multi-Chart Mode"
                  >
                    ✕ Exit {chartLayout}-Chart
                  </button>
                )}
                {chartLayout > 1 ? (
                  <div className={`grid grid-cols-1 lg:grid-cols-2 ${chartLayout === 4 ? 'lg:grid-rows-2' : ''} gap-1.5 w-full h-full p-1 bg-slate-100/60 dark:bg-slate-950/60 overflow-y-auto lg:overflow-hidden`}>
                    {multiChartSymbols.slice(0, chartLayout).map((slotSym, idx) => (
                      <div key={`terminal-slot-${idx}-${slotSym}`} className="min-h-[340px] lg:min-h-0 w-full h-full rounded border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-950">
                        <DynamicChartContainer
                          market={market}
                          defaultSymbol={slotSym}
                          chartLayout={chartLayout}
                          onChangeChartLayout={setChartLayout}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <DynamicChartContainer
                    market={market}
                    defaultSymbol={defaultChartSym}
                    chartLayout={chartLayout}
                    onChangeChartLayout={setChartLayout}
                  />
                )}
              </div>
            )}

            {/* ── SMC Alerts Module (Always mounted in background so auto-scanning & notifications stay active across all terminal tabs) ── */}
            <div className={`mb-8 ${activeTab === 'alerts' ? 'block animate-in fade-in duration-150' : 'hidden'}`}>
              <SmcAlertsTabView />
            </div>

            {/* ── Core Indices Grid (Shown on Full Dashboard) ── */}
            {activeTab === 'all' && (
              <>
                <SectionHeader
                  title="Core Indices"
                  isEditing={isEditing}
                  onToggleEdit={() => setIsEditing(v => !v)}
                  onResetDefaults={() => handleResetDefaults('indices')}
                />
                {indices.length === 0 ? (
                  <div className="p-8 rounded-2xl border-2 border-dashed border-[var(--theme-card-border)] text-center mono text-xs text-[var(--theme-card-text-muted)] mb-6">
                    No indices in this section. Use the search bar above or click Reset Defaults.
                  </div>
                ) : (
                  <div
                    className={`grid gap-3.5 mb-6 ${
                      indices.length <= 3
                        ? 'grid-cols-1 sm:grid-cols-3'
                        : indices.length === 4
                        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                        : indices.length === 5
                        ? 'grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
                        : 'grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6'
                    }`}
                  >
                    {indices.map(idx => (
                      <IndexTile
                        key={idx.symbol}
                        symbol={idx.symbol}
                        name={idx.name}
                        base={idx.base}
                        changePct={idx.changePct}
                        currency={currency}
                        market={market}
                        isEditing={isEditing}
                        onDelete={() => handleDeleteIndex(idx.symbol)}
                      />
                    ))}
                  </div>
                )}

                {/* ── Strategic Watchlist ── */}
                <SectionHeader
                  title={`${MARKETS[market].label} Strategic Watchlist`}
                  isEditing={isEditing}
                  onToggleEdit={() => setIsEditing(v => !v)}
                  onResetDefaults={() => handleResetDefaults('watchlist')}
                />
                {watchlist.length === 0 ? (
                  <div className="p-8 rounded-2xl border-2 border-dashed border-[var(--theme-card-border)] text-center mono text-xs text-[var(--theme-card-text-muted)] mb-6">
                    No stocks in this watchlist. Use the search bar above to add stocks or click Reset Defaults.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5 mb-6">
                    {watchlist.map(item => (
                      <WatchlistRow
                        key={item.symbol}
                        symbol={item.symbol}
                        name={item.name}
                        base={item.base}
                        sector={item.sector}
                        changePct={item.changePct}
                        currency={currency}
                        market={market}
                        isEditing={isEditing}
                        onDelete={() => handleDeleteWatchlist(item.symbol)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ── Commodities Intelligence (Shown ONLY on Commodities tab) ── */}
            {activeTab === 'commodities' && (
              <>
                <SectionHeader
                  title="Commodities Intelligence"
                  badge={`${commodities.length} GLOBAL BENCHMARKS`}
                  isEditing={isEditing}
                  onToggleEdit={() => setIsEditing(v => !v)}
                  onResetDefaults={() => handleResetDefaults('commodities')}
                />
                {commodities.length === 0 ? (
                  <div className="p-8 rounded-2xl border-2 border-dashed border-[var(--theme-card-border)] text-center mono text-xs text-[var(--theme-card-text-muted)] mb-6">
                    No commodities in this section. Use the search bar above or click Reset Defaults.
                  </div>
                ) : (
                  <div className={`grid gap-3 mb-6 ${
                    commodities.length <= 3
                      ? 'grid-cols-1 sm:grid-cols-3'
                      : commodities.length % 6 === 0
                      ? 'grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
                      : commodities.length % 5 === 0
                      ? 'grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'
                      : commodities.length % 4 === 0
                      ? 'grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 md:grid-cols-4'
                      : 'grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
                  }`}>
                    {commodities.map(c => (
                      <CommodityTile
                        key={c.symbol}
                        item={c}
                        isEditing={isEditing}
                        onDelete={() => handleDeleteCommodity(c.symbol)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ── Forex Intelligence (Shown ONLY on Forex tab) ── */}
            {activeTab === 'forex' && (
              <>
                <SectionHeader
                  title="Forex Intelligence"
                  badge={`${forex.length} MAJOR PAIRS`}
                  isEditing={isEditing}
                  onToggleEdit={() => setIsEditing(v => !v)}
                  onResetDefaults={() => handleResetDefaults('forex')}
                />
                {forex.length === 0 ? (
                  <div className="p-8 rounded-2xl border-2 border-dashed border-[var(--theme-card-border)] text-center mono text-xs text-[var(--theme-card-text-muted)] mb-6">
                    No forex pairs in this section. Use the search bar above or click Reset Defaults.
                  </div>
                ) : (
                  <div className={`grid gap-3 mb-6 ${
                    forex.length <= 3
                      ? 'grid-cols-1 sm:grid-cols-3'
                      : forex.length % 6 === 0
                      ? 'grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
                      : forex.length % 5 === 0
                      ? 'grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'
                      : forex.length % 4 === 0
                      ? 'grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 md:grid-cols-4'
                      : 'grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
                  }`}>
                    {forex.map(f => (
                      <ForexTile
                        key={f.symbol}
                        item={f}
                        isEditing={isEditing}
                        onDelete={() => handleDeleteForex(f.symbol)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ── Crypto Intelligence (Shown ONLY on Crypto tab) ── */}
            {activeTab === 'crypto' && (
              <>
                <SectionHeader
                  title="Crypto Intelligence"
                  badge={`${crypto.length} GLOBAL`}
                  isEditing={isEditing}
                  onToggleEdit={() => setIsEditing(v => !v)}
                  onResetDefaults={() => handleResetDefaults('crypto')}
                />
                {crypto.length === 0 ? (
                  <div className="p-8 rounded-2xl border-2 border-dashed border-[var(--theme-card-border)] text-center mono text-xs text-[var(--theme-card-text-muted)] mb-6">
                    No cryptos in this section. Use the search bar above to add crypto or click Reset Defaults.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 mb-6">
                    {crypto.map(c => (
                      <CryptoTile
                        key={c.symbol}
                        item={c}
                        isEditing={isEditing}
                        onDelete={() => handleDeleteCrypto(c.symbol)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
