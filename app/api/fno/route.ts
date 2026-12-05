// ─── Dedicated F&O Engine API Route ──────────────────────────────────────────
// Route: /api/fno
// Provides isolated derivatives feeds powered directly by the Trade Engine backend.
// Completely separated from /api/trade-engine to guarantee non-disturbance.

import { NextRequest, NextResponse } from 'next/server';
import {
  fetchFnoSpotQuote,
  fetchFnoOptionChain,
  getFnoEngineStatus,
} from '@/lib/fno/fnoTwelveDataEngine';
import { enforceApiSubscription } from '@/lib/auth/serverSubscriptionStore';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

const FNO_CACHE_FRESH_MS = 5_000;
const FNO_CACHE_STALE_MS = 30_000;
const FNO_CACHE_MAX_ENTRIES = 500;
const fnoCache = new Map<string, { data: unknown; freshUntil: number; staleUntil: number }>();
const fnoInFlight = new Map<string, Promise<unknown>>();

function startFnoRefresh<T>(key: string, loader: () => Promise<T>): Promise<T> {
  let pending = fnoInFlight.get(key) as Promise<T> | undefined;
  if (!pending) {
    pending = loader()
      .then((res) => {
        if (fnoCache.size >= FNO_CACHE_MAX_ENTRIES) {
          fnoCache.clear();
        }
        const t = Date.now();
        fnoCache.set(key, {
          data: res,
          freshUntil: t + FNO_CACHE_FRESH_MS,
          staleUntil: t + FNO_CACHE_STALE_MS,
        });
        return res;
      })
      .finally(() => {
        fnoInFlight.delete(key);
      });
    fnoInFlight.set(key, pending);
  }
  return pending;
}

async function getCachedFno<T>(
  key: string,
  loader: () => Promise<T>
): Promise<{ data: T; status: 'HIT' | 'STALE' | 'MISS' }> {
  const now = Date.now();
  const cached = fnoCache.get(key);
  if (cached && now < cached.freshUntil) {
    return { data: cached.data as T, status: 'HIT' };
  }
  if (cached && now < cached.staleUntil) {
    // Serve stale immediately while refreshing in the background (prevents 4.5s upstream stalls)
    void startFnoRefresh(key, loader).catch(() => {});
    return { data: cached.data as T, status: 'STALE' };
  }

  const data = await startFnoRefresh(key, loader);
  return { data, status: 'MISS' };
}

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rate = checkRateLimit('fno-api', ip, 300, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action') || 'status';
  if (action !== 'status') {
    const denied = enforceApiSubscription(request, {
      minTier: 'TRIAL',
      featureLabel: 'Live F&O Derivatives Engine',
    });
    if (denied) return denied;
  }
  const symbol = searchParams.get('symbol') || 'SPX';
  const expiry = searchParams.get('expiry') || undefined;
  const spotParam = searchParams.get('spot');
  const parsedSpot = spotParam !== null ? Number(spotParam) : undefined;
  const overrideSpot =
    parsedSpot !== undefined && Number.isFinite(parsedSpot) && parsedSpot > 0 && parsedSpot < 10_000_000
      ? parsedSpot
      : undefined;

  try {
    switch (action) {
      case 'spot': {
        const cacheKey = `spot:${symbol.toUpperCase()}`;
        const { data: quote, status } = await getCachedFno(cacheKey, () => fetchFnoSpotQuote(symbol));
        return NextResponse.json(quote, {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            'X-Fno-Engine': 'TradeEngine-Isolated',
            'X-Fno-Cache': status,
          },
        });
      }

      case 'chain': {
        const cacheKey = `chain:${symbol.toUpperCase()}:${expiry || 'nearest'}:${overrideSpot ?? 'live'}`;
        const { data: chain, status } = await getCachedFno(cacheKey, () =>
          fetchFnoOptionChain(symbol, expiry, overrideSpot)
        );
        return NextResponse.json(chain, {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            'X-Fno-Engine': 'TradeEngine-Isolated',
            'X-Fno-Cache': status,
          },
        });
      }

      case 'status': {
        const status = getFnoEngineStatus();
        return NextResponse.json(status, {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            'X-Fno-Engine': 'TradeEngine-Isolated',
          },
        });
      }

      default:
        return NextResponse.json(
          { error: `Unknown action: ${action}. Supported actions: spot, chain, status` },
          { status: 400 }
        );
    }
  } catch (error: unknown) {
    console.error('[API /api/fno] Error:', error);
    return NextResponse.json(
      { error: 'Fno Engine internal error' },
      { status: 500 }
    );
  }
}
