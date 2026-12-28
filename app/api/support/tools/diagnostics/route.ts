import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { checkMi007ServiceHealth, runTechnicalDiagnostics } from '@/lib/support/technicalAgent';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/support/tools/diagnostics
 * Read-only MI007 service health check.
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('mi007-support-tool-diag', ip, 30, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const serviceHealth = await checkMi007ServiceHealth();
    return NextResponse.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      serviceHealth,
    });
  } catch (err: unknown) {
    console.error('[api/support/tools/diagnostics] Unhandled error:', err);
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/support/tools/diagnostics
 * Runs read-only MI007 error lookup and service health diagnostics.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('mi007-support-tool-diag', ip, 30, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      query?: unknown;
      symbol?: unknown;
      timeframe?: unknown;
      errorCode?: unknown;
      page?: unknown;
    };

    const query = typeof body.query === 'string' ? body.query.slice(0, 1000) : '';
    const report = await runTechnicalDiagnostics({
      query,
      symbol: typeof body.symbol === 'string' ? body.symbol : undefined,
      timeframe: typeof body.timeframe === 'string' ? body.timeframe : undefined,
      errorCode: typeof body.errorCode === 'string' ? body.errorCode : undefined,
      page: typeof body.page === 'string' ? body.page : undefined,
    });

    return NextResponse.json({ ok: true, report });
  } catch (err: unknown) {
    console.error('[api/support/tools/diagnostics] Unhandled error:', err);
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 });
  }
}
