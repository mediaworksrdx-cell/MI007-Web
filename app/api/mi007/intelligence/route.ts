import { NextRequest, NextResponse } from 'next/server';
import { Candle } from '@/lib/types';
import { generateMi007Intelligence } from '@/lib/mi007/mi007Intelligence';
import { evaluateOpenSignalsWithCandles, recordLiveSignal } from '@/lib/mi007/signalStore';
import { enforceApiSubscription } from '@/lib/auth/serverSubscriptionStore';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

const MAX_INTELLIGENCE_CANDLES = 10_000;

export async function POST(req: NextRequest) {
  const denied = enforceApiSubscription(req, {
    minTier: 'TRIAL',
    featureLabel: 'MI-007 Intelligence Engine',
  });
  if (denied) return denied;

  const ip = getClientIp(req);
  const rate = checkRateLimit('mi007-intelligence', ip, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const candles = body?.candles as Candle[] | undefined;
    const symbol = typeof body?.symbol === 'string' ? body.symbol : 'UNKNOWN';
    const timeframe = typeof body?.timeframe === 'string' ? body.timeframe : '1D';
    const htfCandles = body?.htfCandles as Candle[] | undefined;

    if (!Array.isArray(candles) || candles.length < 30) {
      return NextResponse.json(
        { error: 'At least 30 closed OHLCV candles are required for MI-007 Intelligence analysis.' },
        { status: 400 }
      );
    }
    if (
      candles.length > MAX_INTELLIGENCE_CANDLES ||
      (Array.isArray(htfCandles) && htfCandles.length > MAX_INTELLIGENCE_CANDLES)
    ) {
      return NextResponse.json(
        { error: `Candle dataset exceeds maximum allowed size (${MAX_INTELLIGENCE_CANDLES}).` },
        { status: 400 }
      );
    }

    const report = generateMi007Intelligence(candles, { symbol, timeframe, htfCandles });
    if (!report) {
      return NextResponse.json(
        { error: 'Unable to compute MI-007 Intelligence on the provided dataset.' },
        { status: 422 }
      );
    }

    // Persist live tradeable MI-007 setup and evaluate prior open signals against closed candles
    try {
      evaluateOpenSignalsWithCandles(symbol, timeframe, candles);
      const active = report.mi007?.activeSetup;
      if (active && active.isTradeable && active.status === 'ACTIVE') {
        recordLiveSignal({
          id: `${symbol.toUpperCase()}|${timeframe}|MI007_CONFLUENCE|${active.direction}|${active.timestamp}`,
          symbol: symbol.toUpperCase(),
          timeframe,
          strategy: 'MI007_CONFLUENCE',
          direction: active.direction,
          entry: active.entryPrice,
          sl: active.stopLoss,
          tp1: active.target1,
          tp2: active.target2,
          score: active.score,
          emittedAt: active.timestamp,
        });
      }
    } catch {
      // Non-fatal on read-only/serverless environments
    }

    return NextResponse.json({ ok: true, report });
  } catch (err) {
    console.error('[api/mi007/intelligence] Unhandled error:', err);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
