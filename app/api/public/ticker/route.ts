import { NextRequest, NextResponse } from 'next/server';
import { INITIAL_SEED_ITEMS } from '@/lib/seedData';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

const TRADE_ENGINE_URL = (process.env.TRADE_ENGINE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const PUBLIC_SUMMARY_SYMBOLS = new Set(['NIFTY', 'BANKNIFTY', 'SPX', 'GOLD', 'BTC', 'ETH']);
const CACHE_TTL_MS = 30_000;

export interface PublicTickerItem {
  symbol: string;
  ltp: number;
  change: number;
  changePercent: number;
  timestamp: number;
  isPublicSummary: true;
  isSeeded?: boolean;
}

let cachedSummary: PublicTickerItem[] | null = null;
let lastFetchTs = 0;

function buildSeedSummary(now: number): PublicTickerItem[] {
  return INITIAL_SEED_ITEMS.filter((item) => PUBLIC_SUMMARY_SYMBOLS.has(item.symbol.toUpperCase())).map((item) => ({
    symbol: item.symbol,
    ltp: item.price,
    change: item.change,
    changePercent: item.changePct,
    timestamp: now,
    isPublicSummary: true,
    isSeeded: true,
  }));
}

/**
 * Public lightweight headline ticker for landing page visitors (6 benchmark symbols, 30s cache).
 * Full real-time terminal feeds (/api/live-prices, /api/candles, /api/quote, /api/crypto-prices, /ws)
 * require an authenticated member session.
 */
export async function GET(req: NextRequest) {
  const rate = checkRateLimit('public-ticker', getClientIp(req), 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const now = Date.now();
  if (cachedSummary && now - lastFetchTs < CACHE_TTL_MS) {
    return NextResponse.json(cachedSummary, {
      headers: {
        'Cache-Control': 'public, max-age=30, s-maxage=30',
        'X-MI007-Feed-Source': 'public-summary-cache',
      },
    });
  }

  try {
    const res = await fetch(`${TRADE_ENGINE_URL}/live-prices`, {
      cache: 'no-store',
      signal:
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(3000)
          : undefined,
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const bySymbol = new Map<string, PublicTickerItem>();
        for (const seed of buildSeedSummary(now)) {
          bySymbol.set(seed.symbol.toUpperCase(), seed);
        }
        for (const item of data) {
          const sym = typeof item?.symbol === 'string' ? item.symbol.toUpperCase() : '';
          if (PUBLIC_SUMMARY_SYMBOLS.has(sym) && typeof item.ltp === 'number' && item.ltp > 0) {
            bySymbol.set(sym, {
              symbol: item.symbol,
              ltp: item.ltp,
              change: Number(item.change ?? 0),
              changePercent: Number(item.changePercent ?? 0),
              timestamp: Number(item.timestamp ?? now),
              isPublicSummary: true,
            });
          }
        }
        cachedSummary = Array.from(bySymbol.values());
        lastFetchTs = now;
        return NextResponse.json(cachedSummary, {
          headers: {
            'Cache-Control': 'public, max-age=30, s-maxage=30',
            'X-MI007-Feed-Source': 'public-summary',
          },
        });
      }
    }
  } catch (err) {
    console.warn('[API /api/public/ticker] Trade Engine summary warning:', err);
  }

  return NextResponse.json(cachedSummary || buildSeedSummary(now), {
    headers: {
      'Cache-Control': 'public, max-age=30, s-maxage=30',
      'X-MI007-Feed-Source': 'public-summary-seed',
    },
  });
}
