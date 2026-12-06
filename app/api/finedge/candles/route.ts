// ─── FinEdge Delayed Intraday & EOD Candles API ──────────────────────────────
// GET /api/finedge/candles?symbol=RELIANCE&timeframe=15m&limit=200
// - 1m / 3m / 5m / 15m / 30m / 1H / 4H -> Rolled up from SQLite finedge_candles_1m
// - 1D                                 -> FinEdge EOD OHLC (1-hour SQLite cache)

import { NextRequest, NextResponse } from 'next/server';
import {
  fetchFinEdgeDailyOhlc,
  isFinEdgeConfigured,
  normalizeFinEdgeSymbol,
} from '@/lib/finedge/finedgeClient';
import {
  getFinEdgeIntradayCandles,
  readFinEdgeCache,
  writeFinEdgeCache,
} from '@/lib/finedge/finedgeCandleStore';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import type { Candle } from '@/lib/types';

export async function GET(req: NextRequest) {
  const rate = checkRateLimit('finedge-candles', getClientIp(req), 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const rawSymbol = searchParams.get('symbol') || 'NIFTY 50';
  const timeframe = searchParams.get('timeframe') || '15m';
  const limit = Math.min(1000, Math.max(10, Number(searchParams.get('limit') || 300)));
  const symbol = normalizeFinEdgeSymbol(rawSymbol);

  if (timeframe === '1D' || timeframe === '1W' || timeframe === '1M') {
    const cacheKey = `finedge:eod:${symbol}`;
    let daily = readFinEdgeCache<Candle[]>(cacheKey);
    if (!daily) {
      if (!isFinEdgeConfigured()) {
        return NextResponse.json(
          { ok: false, error: 'FINEDGE_API_KEY not configured.', symbol, timeframe, candles: [] },
          { status: 503 }
        );
      }
      daily = await fetchFinEdgeDailyOhlc(symbol);
      if (daily.length > 0) {
        writeFinEdgeCache(cacheKey, daily, 60 * 60_000); // 1h cache
      }
    }
    return NextResponse.json({
      ok: true,
      source: 'FINEDGE',
      feedDelay: '15M_DELAYED',
      symbol,
      timeframe,
      count: Math.min(daily.length, limit),
      candles: daily.slice(-limit),
    });
  }

  const candles = getFinEdgeIntradayCandles(symbol, timeframe, limit);
  return NextResponse.json({
    ok: true,
    source: 'FINEDGE_SQLITE_COLLECTOR',
    feedDelay: '15M_DELAYED',
    symbol,
    timeframe,
    count: candles.length,
    candles,
  });
}
