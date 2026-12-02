import { NextRequest, NextResponse } from 'next/server';
import { Candle } from '@/lib/types';
import {
  BacktestConfig,
  compareMi007Strategies,
  runMi007Backtest,
} from '@/lib/mi007/mi007Backtest';
import { enforceApiSubscription } from '@/lib/auth/serverSubscriptionStore';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

const MAX_BACKTEST_CANDLES = 10_000;

export async function POST(req: NextRequest) {
  const denied = enforceApiSubscription(req, {
    minTier: 'MASTER_PRO',
    feature: 'allowUnlimitedBacktest',
    featureLabel: 'MI-007 Unlimited Backtesting (Market Master Pro)',
  });
  if (denied) return denied;

  const ip = getClientIp(req);
  const rate = checkRateLimit('mi007-backtest', ip, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const candles = body?.candles as Candle[] | undefined;
    const compareAll = Boolean(body?.compareAll);
    const config = (body?.config ?? {}) as BacktestConfig;

    if (!Array.isArray(candles) || candles.length < 60) {
      return NextResponse.json(
        { error: 'At least 60 closed OHLCV candles are required for MI-007 backtesting.' },
        { status: 400 }
      );
    }
    if (candles.length > MAX_BACKTEST_CANDLES) {
      return NextResponse.json(
        { error: `Candle dataset exceeds maximum allowed size (${MAX_BACKTEST_CANDLES}).` },
        { status: 400 }
      );
    }

    if (compareAll) {
      const comparison = compareMi007Strategies(candles, config);
      return NextResponse.json({ ok: true, ...comparison });
    }

    const result = runMi007Backtest(candles, config);
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal error running MI-007 backtest.' },
      { status: 500 }
    );
  }
}
