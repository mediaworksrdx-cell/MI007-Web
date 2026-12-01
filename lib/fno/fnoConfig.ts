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

export interface BsmPricingParams {
  riskFreeRate: number;
  dividendYield: number;
  defaultBaseIv: number;
  isIndex: boolean;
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

/**
 * Centralized BSM risk-free rate (r), continuous dividend yield (q), and baseline IV anchor.
 * Indices carry an explicit continuous dividend yield (q = 1.2% default) so BSM forward pricing
 * and option Greeks properly discount index carry.
 */
export function getBsmPricingParams(symbol: string, market: 'INDIA' | 'USA' | 'UAE' | string = 'INDIA'): BsmPricingParams {
  const norm = (symbol || '').trim().toUpperCase();
  const isIndex = INDEX_SYMBOLS.has(norm);
  const riskFreeRate = market === 'INDIA' ? 0.068 : 0.045;
  const dividendYield = isIndex ? (market === 'INDIA' ? 0.012 : 0.014) : 0.0;
  return {
    riskFreeRate,
    dividendYield,
    defaultBaseIv: 0.145,
    isIndex,
  };
}
