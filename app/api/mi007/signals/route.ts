import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Candle } from '@/lib/types';
import {
  evaluateOpenSignalsWithCandles,
  getLiveSignalStats,
  listLiveSignals,
  LiveSignalInput,
  LiveSignalStatus,
  recordLiveSignal,
} from '@/lib/mi007/signalStore';
import { enforceApiSubscription } from '@/lib/auth/serverSubscriptionStore';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

const VALID_STATUSES = new Set<LiveSignalStatus>(['OPEN', 'TP1_HIT', 'TP2_HIT', 'STOPPED_OUT', 'EXPIRED']);

function isInternalAuthorized(req: NextRequest): boolean {
  const provided = (req.headers.get('x-mi007-admin-secret') || '').trim();
  if (!provided) return false;
  for (const secret of [process.env.ADMIN_SECRET, process.env.CRON_SECRET]) {
    const expected = (secret || '').trim();
    if (!expected) continue;
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  return false;
}

export async function GET(req: NextRequest) {
  if (!isInternalAuthorized(req)) {
    const denied = enforceApiSubscription(req, {
      minTier: 'TRIAL',
      featureLabel: 'MI-007 Live Signal Ledger',
    });
    if (denied) return denied;
  }

  const ip = getClientIp(req);
  const rate = checkRateLimit('mi007-signals-get', ip, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const sp = req.nextUrl.searchParams;
    const symbol = sp.get('symbol') || undefined;
    const timeframe = sp.get('timeframe') || undefined;
    const strategy = sp.get('strategy') || undefined;
    const rawStatus = sp.get('status') as LiveSignalStatus | null;
    const status = rawStatus && VALID_STATUSES.has(rawStatus) ? rawStatus : undefined;
    const rawLimit = Number(sp.get('limit') || '100');
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(500, Math.floor(rawLimit))) : 100;

    const { signals, storageMode } = listLiveSignals({ symbol, timeframe, strategy, status, limit });
    const stats = getLiveSignalStats({ symbol, timeframe, strategy, status });

    return NextResponse.json({
      ok: true,
      storageMode,
      signals,
      stats,
    });
  } catch (err) {
    console.error('[api/mi007/signals GET] Unhandled error:', err);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isInternalAuthorized(req)) {
    const denied = enforceApiSubscription(req, {
      minTier: 'TRIAL',
      featureLabel: 'MI-007 Live Signal Ledger',
    });
    if (denied) return denied;
  }

  const ip = getClientIp(req);
  const rate = checkRateLimit('mi007-signals-post', ip, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const signal = body?.signal as Partial<LiveSignalInput> | undefined;
    const candles = body?.candles as Candle[] | undefined;
    const symbol = typeof body?.symbol === 'string' ? body.symbol : signal?.symbol;
    const timeframe = typeof body?.timeframe === 'string' ? body.timeframe : signal?.timeframe;

    let recordedResult: ReturnType<typeof recordLiveSignal> | null = null;
    let evaluationResult: ReturnType<typeof evaluateOpenSignalsWithCandles> | null = null;

    if (signal) {
      if (
        !signal.id ||
        !signal.symbol ||
        !signal.timeframe ||
        !signal.strategy ||
        (signal.direction !== 'BULLISH' && signal.direction !== 'BEARISH') ||
        !Number.isFinite(signal.entry) ||
        !Number.isFinite(signal.sl) ||
        !Number.isFinite(signal.tp1) ||
        !Number.isFinite(signal.tp2)
      ) {
        return NextResponse.json(
          { error: 'Invalid signal payload: id, symbol, timeframe, strategy, direction, entry, sl, tp1, tp2 are required.' },
          { status: 400 }
        );
      }

      recordedResult = recordLiveSignal({
        id: String(signal.id),
        symbol: String(signal.symbol),
        timeframe: String(signal.timeframe),
        strategy: String(signal.strategy),
        direction: signal.direction,
        entry: Number(signal.entry),
        sl: Number(signal.sl),
        tp1: Number(signal.tp1),
        tp2: Number(signal.tp2),
        score: Number.isFinite(signal.score) ? Number(signal.score) : 0,
        emittedAt: Number.isFinite(signal.emittedAt) ? Number(signal.emittedAt) : Date.now(),
      });
    }

    if (Array.isArray(candles) && candles.length > 0 && symbol && timeframe) {
      if (candles.length > 10_000) {
        return NextResponse.json({ error: 'Candle dataset exceeds maximum allowed size (10000).' }, { status: 400 });
      }
      evaluationResult = evaluateOpenSignalsWithCandles(symbol, timeframe, candles);
    }

    if (!recordedResult && !evaluationResult) {
      return NextResponse.json(
        { error: 'Provide either a `signal` to record or `symbol`, `timeframe`, and `candles` to evaluate open signals.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      recorded: recordedResult?.recorded ?? false,
      signal: recordedResult?.record ?? null,
      updatedCount: evaluationResult?.updatedCount ?? 0,
      updatedSignals: evaluationResult?.updated ?? [],
      storageMode: recordedResult?.storageMode ?? evaluationResult?.storageMode ?? 'memory',
    });
  } catch (err) {
    console.error('[api/mi007/signals POST] Unhandled error:', err);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
