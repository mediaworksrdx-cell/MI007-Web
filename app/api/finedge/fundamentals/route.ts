// ─── FinEdge India Fundamentals & Screener API (24h SQLite Cached) ──────────
// GET /api/finedge/fundamentals?symbol=RELIANCE

import { NextRequest, NextResponse } from 'next/server';
import {
  fetchFinEdgeFundamentals,
  FinEdgeFundamentalsPayload,
  isFinEdgeConfigured,
  normalizeFinEdgeSymbol,
} from '@/lib/finedge/finedgeClient';
import { readFinEdgeCache, writeFinEdgeCache } from '@/lib/finedge/finedgeCandleStore';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

const FUNDAMENTALS_TTL_MS = 24 * 3600_000; // 24 hours

export async function GET(req: NextRequest) {
  const rate = checkRateLimit('finedge-fundamentals', getClientIp(req), 90, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const rawSymbol = searchParams.get('symbol') || '';
  if (!rawSymbol.trim()) {
    return NextResponse.json({ ok: false, error: 'Missing required query param: symbol' }, { status: 400 });
  }

  const symbol = normalizeFinEdgeSymbol(rawSymbol);
  const cacheKey = `finedge:fundamentals:${symbol}`;
  const cached = readFinEdgeCache<FinEdgeFundamentalsPayload>(cacheKey);
  if (cached) {
    return NextResponse.json({ ok: true, cached: true, source: 'FINEDGE', data: cached });
  }

  if (!isFinEdgeConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'FINEDGE_API_KEY is not configured in server environment.' },
      { status: 503 }
    );
  }

  const fresh = await fetchFinEdgeFundamentals(symbol);
  if (!fresh) {
    return NextResponse.json(
      { ok: false, error: `No FinEdge fundamentals found for ${symbol}.` },
      { status: 404 }
    );
  }

  writeFinEdgeCache(cacheKey, fresh, FUNDAMENTALS_TTL_MS);
  return NextResponse.json({ ok: true, cached: false, source: 'FINEDGE', data: fresh });
}
