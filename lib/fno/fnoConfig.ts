// ─── Dedicated F&O Engine Configuration ──────────────────────────────────────
// Powered entirely by the Institutional Trade Engine backend.
// Zero client-side keys or third-party API exposure.

export interface FnoConfig {
  /** Active Trade Engine plan tier: venture | pro | basic | free */
  plan: 'venture' | 'pro' | 'basic' | 'free';
  /** True when Trade Engine backend is running with institutional access */
  isVentureReady: boolean;
  /** Calls per minute limit allocated specifically to F&O */
  callsPerMinuteLimit: number;
  /** In-memory cache TTL for spot quotes (ms) */
  spotCacheTtlMs: number;
  /** In-memory cache TTL for option chains (ms) */
  chainCacheTtlMs: number;
  /** Whether the F&O engine runs in isolated mode */
  isIsolated: boolean;
}

export function getFnoConfig(): FnoConfig {
  return {
    plan: 'venture',
    isVentureReady: true,
    callsPerMinuteLimit: 600,
    spotCacheTtlMs: 1500,
    chainCacheTtlMs: 3000,
    isIsolated: true,
  };
}

import type { ExerciseStyle } from './blackScholes';

export interface BsmPricingParams {
  riskFreeRate: number;
  dividendYield: number;
  defaultBaseIv: number;
  isIndex: boolean;
  exerciseStyle: ExerciseStyle;
}

const INDEX_SYMBOLS = new Set([
  'NIFTY 50',
  'NIFTY',
  'BANKNIFTY',
  'FINNIFTY',
  'MIDCPNIFTY',
  'SENSEX',
  'BANKEX',
  'SPX',
  'NDX',
  'DJI',
  'DFMGI',
]);

// Approximate trailing annual continuous dividend yields for liquid F&O equities & ETFs
const STOCK_DIVIDEND_YIELDS: Record<string, number> = {
  // India NSE F&O Equities
  RELIANCE: 0.004,
  TCS: 0.015,
  INFY: 0.024,
  HDFCBANK: 0.012,
  ICICIBANK: 0.008,
  SBIN: 0.017,
  ITC: 0.031,
  LT: 0.008,
  BHARTIARTL: 0.005,
  WIPRO: 0.018,
  HCLTECH: 0.032,
  AXISBANK: 0.001,
  KOTAKBANK: 0.001,
  BAJFINANCE: 0.005,
  MARUTI: 0.010,
  TATAMOTORS: 0.007,
  TATASTEEL: 0.023,
  COALINDIA: 0.055,
  ONGC: 0.045,
  NTPC: 0.022,
  POWERGRID: 0.034,
  SUNPHARMA: 0.008,
  HINDUNILVR: 0.018,
  ASIANPAINT: 0.012,
  // USA Equities & ETFs
  SPY: 0.0125,
  QQQ: 0.006,
  DIA: 0.017,
  IWM: 0.013,
  AAPL: 0.0045,
  MSFT: 0.0075,
  NVDA: 0.0003,
  GOOGL: 0.0045,
  GOOG: 0.0045,
  META: 0.0035,
  JPM: 0.021,
  BAC: 0.024,
  XOM: 0.033,
  CVX: 0.042,
  JNJ: 0.031,
  KO: 0.029,
  PG: 0.024,
  WMT: 0.010,
  V: 0.0075,
  MA: 0.0055,
};

// Realistic baseline ATM implied volatility per instrument (used when live VIX/HV20 anchor is unavailable)
const INSTRUMENT_DEFAULT_IV: Record<string, number> = {
  // India Indices
  'NIFTY 50': 0.145,
  NIFTY: 0.145,
  BANKNIFTY: 0.165,
  FINNIFTY: 0.16,
  MIDCPNIFTY: 0.175,
  SENSEX: 0.145,
  BANKEX: 0.165,
  // India Equities
  RELIANCE: 0.22,
  TCS: 0.21,
  INFY: 0.24,
  HDFCBANK: 0.20,
  ICICIBANK: 0.21,
  SBIN: 0.26,
  ITC: 0.19,
  LT: 0.24,
  BHARTIARTL: 0.23,
  WIPRO: 0.25,
  HCLTECH: 0.24,
  AXISBANK: 0.24,
  KOTAKBANK: 0.22,
  BAJFINANCE: 0.28,
  MARUTI: 0.23,
  TATAMOTORS: 0.31,
  TATASTEEL: 0.30,
  COALINDIA: 0.27,
  ONGC: 0.28,
  NTPC: 0.25,
  POWERGRID: 0.23,
  SUNPHARMA: 0.22,
  HINDUNILVR: 0.19,
  ASIANPAINT: 0.22,
  // USA Indices & ETFs
  SPX: 0.15,
  NDX: 0.20,
  DJI: 0.14,
  SPY: 0.15,
  QQQ: 0.20,
  DIA: 0.14,
  IWM: 0.22,
  // USA Equities
  AAPL: 0.24,
  MSFT: 0.23,
  NVDA: 0.46,
  TSLA: 0.54,
  AMZN: 0.29,
  META: 0.33,
  GOOGL: 0.26,
  GOOG: 0.26,
  AMD: 0.44,
  NFLX: 0.34,
  JPM: 0.22,
  BAC: 0.25,
  XOM: 0.22,
  CVX: 0.22,
  JNJ: 0.16,
  KO: 0.16,
  PG: 0.16,
  WMT: 0.20,
  V: 0.19,
  MA: 0.20,
};

function readEnvRate(envName: string, fallback: number): number {
  if (typeof process !== 'undefined' && process.env && process.env[envName]) {
    const parsed = Number(process.env[envName]);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 0.25) {
      return parsed;
    }
  }
  return fallback;
}

/**
 * Centralized BSM / CRR risk-free rate (r), continuous dividend yield (q),
 * baseline IV anchor, and exercise style (`EUROPEAN` vs `AMERICAN`).
 * - India: RBI repo rate 5.50% (overridable via FNO_INDIA_RISK_FREE_RATE), European-style.
 * - USA: 3M T-bill / Fed funds 3.90% (overridable via FNO_USA_RISK_FREE_RATE);
 *   cash indices (SPX/NDX/DJI) are European-style, equities/ETFs are American-style.
 * - UAE: 3.90% (AED USD-pegged), European-style.
 */
export function getBsmPricingParams(symbol: string, market: 'INDIA' | 'USA' | 'UAE' | string = 'INDIA'): BsmPricingParams {
  const norm = (symbol || '').trim().toUpperCase();
  const mkt = (market || 'INDIA').trim().toUpperCase();
  const isIndex = INDEX_SYMBOLS.has(norm);

  const indiaRate = readEnvRate('FNO_INDIA_RISK_FREE_RATE', 0.055);
  const usaRate = readEnvRate('FNO_USA_RISK_FREE_RATE', 0.039);
  const uaeRate = readEnvRate('FNO_UAE_RISK_FREE_RATE', 0.039);

  const riskFreeRate =
    mkt === 'INDIA' ? indiaRate : mkt === 'UAE' ? uaeRate : usaRate;

  const dividendYield = isIndex
    ? (mkt === 'INDIA' ? 0.012 : 0.014)
    : (STOCK_DIVIDEND_YIELDS[norm] ?? 0.0);

  const exerciseStyle: ExerciseStyle =
    mkt === 'USA' && !isIndex ? 'AMERICAN' : 'EUROPEAN';

  const defaultBaseIv = INSTRUMENT_DEFAULT_IV[norm] ?? (isIndex ? 0.145 : 0.26);

  return {
    riskFreeRate,
    dividendYield,
    defaultBaseIv,
    isIndex,
    exerciseStyle,
  };
}
