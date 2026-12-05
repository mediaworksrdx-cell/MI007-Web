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
        const quote = await fetchFnoSpotQuote(symbol);
        return NextResponse.json(quote, {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            'X-Fno-Engine': 'TradeEngine-Isolated',
          },
        });
      }

      case 'chain': {
        const chain = await fetchFnoOptionChain(symbol, expiry, overrideSpot);
        return NextResponse.json(chain, {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            'X-Fno-Engine': 'TradeEngine-Isolated',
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
