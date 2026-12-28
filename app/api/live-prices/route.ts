import { NextRequest, NextResponse } from 'next/server';
import { INITIAL_SEED_ITEMS } from '@/lib/seedData';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { requireAuthenticatedApiUser } from '@/lib/auth/serverAuth';

export const dynamic = 'force-dynamic';

export interface LivePriceResponse {
  instrumentToken: number;
  symbol: string;
  ltp: number;
  change: number;
  changePercent: number;
  timestamp: number;
  isSeeded?: boolean;
}

const TRADE_ENGINE_URL = (process.env.TRADE_ENGINE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
let lastGoodPayload: LivePriceResponse[] | null = null;
let lastFetchTs = 0;
const PROXY_CACHE_TTL_MS = 2000;
const STALE_CACHE_MAX_MS = 60_000;

export async function GET(req: NextRequest) {
  const auth = requireAuthenticatedApiUser(req, 'Authentication required. Please sign in to access live market prices.');
  if (auth.denied) return auth.denied;

  const rate = checkRateLimit('live-prices', getClientIp(req), 1200, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }
  const now = Date.now();
  if (lastGoodPayload && now - lastFetchTs < PROXY_CACHE_TTL_MS) {
    return NextResponse.json(lastGoodPayload, {
      headers: {
        'X-MI007-Feed-Source': 'cache',
        'Cache-Control': 'private, no-store',
      },
    });
  }

  try {
    const res = await fetch(`${TRADE_ENGINE_URL}/live-prices`, {
      cache: 'no-store',
      signal:
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(4000)
          : undefined,
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        // Merge any missing UI seed aliases so frontend lookup maps never drop a symbol
        const bySymbol = new Map<string, LivePriceResponse>();
        INITIAL_SEED_ITEMS.forEach((seed, idx) => {
          bySymbol.set(seed.symbol.toUpperCase(), {
            instrumentToken: 900000 + idx,
            symbol: seed.symbol,
            ltp: seed.price,
            change: seed.change,
            changePercent: seed.changePct,
            timestamp: now,
            isSeeded: true,
          });
        });
        for (const item of data) {
          if (item && typeof item.symbol === 'string' && typeof item.ltp === 'number' && item.ltp > 0) {
            bySymbol.set(item.symbol.toUpperCase(), item);
          }
        }
        const merged = Array.from(bySymbol.values());
        lastGoodPayload = merged;
        lastFetchTs = now;
        return NextResponse.json(merged, {
          headers: {
            'X-MI007-Feed-Source': 'live',
            'Cache-Control': 'private, no-store',
          },
        });
      }
    }
  } catch (err) {
    console.warn('[API /api/live-prices] Trade Engine proxy warning:', err);
  }

  if (lastGoodPayload) {
    const isStale = now - lastFetchTs > STALE_CACHE_MAX_MS;
    return NextResponse.json(lastGoodPayload, {
      headers: {
        'X-MI007-Feed-Source': isStale ? 'stale' : 'cache',
        'Cache-Control': 'private, no-store',
      },
    });
  }

  return NextResponse.json(
    INITIAL_SEED_ITEMS.map((s, idx) => ({
      instrumentToken: 900000 + idx,
      symbol: s.symbol,
      ltp: s.price,
      change: s.change,
      changePercent: s.changePct,
      timestamp: now,
      isSeeded: true,
    })),
    {
      headers: {
        'X-MI007-Feed-Source': 'seed',
        'Cache-Control': 'private, no-store',
      },
    }
  );
}
