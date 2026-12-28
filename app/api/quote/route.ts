import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { requireAuthenticatedApiUser } from '@/lib/auth/serverAuth';

export const dynamic = 'force-dynamic';

const TRADE_ENGINE_URL = (process.env.TRADE_ENGINE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');

export async function GET(request: NextRequest) {
  const auth = requireAuthenticatedApiUser(request, 'Authentication required. Please sign in to access live quotes.');
  if (auth.denied) return auth.denied;

  const rate = checkRateLimit('quote', getClientIp(request), 1200, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }
  const { searchParams } = new URL(request.url);
  const symbol = (searchParams.get('symbol') || '').trim();
  const market = (searchParams.get('market') || '').trim().toUpperCase();

  if (!symbol) {
    return NextResponse.json({ error: 'Missing symbol parameter' }, { status: 400 });
  }

  try {
    const qs = new URLSearchParams({ symbol });
    if (market) qs.set('market', market);

    const res = await fetch(`${TRADE_ENGINE_URL}/quote?${qs.toString()}`, {
      cache: 'no-store',
      signal:
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(4000)
          : undefined,
    });

    if (res.ok) {
      const data = await res.json();
      return NextResponse.json(data);
    }
  } catch (err) {
    console.warn(`[API /api/quote] Trade Engine proxy warning for ${symbol}:`, err);
  }

  return NextResponse.json({
    instrumentToken: 999999,
    symbol: symbol.toUpperCase(),
    ltp: 0,
    change: 0,
    changePercent: 0,
    timestamp: Date.now(),
  });
}
