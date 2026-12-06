// ─── FinEdge Delayed Quote Collector API ────────────────────────────────────
// GET  /api/finedge/collect?action=status -> Collector & SQLite bar health
// POST /api/finedge/collect               -> Polls FinEdge /quote for watchlist
//   and records 1-minute candles in SQLite (requires admin/cron secret).

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  fetchFinEdgeBatchQuotes,
  getFinEdgeRateStatus,
  isFinEdgeConfigured,
} from '@/lib/finedge/finedgeClient';
import {
  FINEDGE_CORE_WATCHLIST,
  getFinEdgeStoreStats,
  isNseDelayedCollectionWindow,
  upsertFinEdgeQuoteTick,
} from '@/lib/finedge/finedgeCandleStore';

function isAuthorizedCollector(req: NextRequest): boolean {
  const candidates = [
    process.env.CRON_SECRET,
    process.env.ADMIN_SECRET,
    process.env.TRADE_ENGINE_SECRET,
  ]
    .map((v) => (v || '').trim())
    .filter(Boolean);

  if (candidates.length === 0) return false;
  const header =
    req.headers.get('x-admin-secret')?.trim() ||
    req.headers.get('x-cron-secret')?.trim() ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ||
    '';

  if (!header) return false;
  for (const secret of candidates) {
    if (header.length === secret.length) {
      if (crypto.timingSafeEqual(Buffer.from(header), Buffer.from(secret))) return true;
    }
  }
  return false;
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    configured: isFinEdgeConfigured(),
    feedDelay: '15M_DELAYED',
    rateLimit: getFinEdgeRateStatus(),
    store: getFinEdgeStoreStats(),
  });
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedCollector(req)) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized: valid x-admin-secret or CRON_SECRET required.' },
      { status: 401 }
    );
  }

  if (!isFinEdgeConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'FINEDGE_API_KEY is not configured in environment.' },
      { status: 503 }
    );
  }

  let body: { symbols?: string[]; force?: boolean } = {};
  try {
    body = (await req.json()) as { symbols?: string[]; force?: boolean };
  } catch {
    // Empty POST body is valid (uses default watchlist)
  }

  const force = Boolean(body.force);
  if (!force && !isNseDelayedCollectionWindow()) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: 'Outside NSE delayed collection window (Mon-Fri 09:15-15:50 IST). Pass {"force":true} to test.',
      store: getFinEdgeStoreStats(),
    });
  }

  const symbols =
    Array.isArray(body.symbols) && body.symbols.length > 0
      ? body.symbols.slice(0, 100)
      : FINEDGE_CORE_WATCHLIST;

  const quotes = await fetchFinEdgeBatchQuotes(symbols);
  for (const q of quotes) {
    upsertFinEdgeQuoteTick(q.symbol, q.price, q.cumVolume, q.timestampMs);
  }

  return NextResponse.json({
    ok: true,
    requested: symbols.length,
    recorded: quotes.length,
    feedDelay: '15M_DELAYED',
    rateLimit: getFinEdgeRateStatus(),
    store: getFinEdgeStoreStats(),
  });
}
