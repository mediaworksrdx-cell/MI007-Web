import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { recordSupportFeedbackLocal } from '@/lib/support/learnedKnowledge';
import { emitLangfuseFeedbackScore } from '@/lib/support/telemetry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/support/feedback
 * Records thumbs-up (1) / thumbs-down (0) CSAT feedback for a support trace in Langfuse.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('mi007-support-feedback', ip, 40, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      traceId?: unknown;
      helpful?: unknown;
      comment?: unknown;
    } | null;

    const traceId = typeof body?.traceId === 'string' ? body.traceId.trim() : '';
    if (!traceId || !/^tr_[a-f0-9]{12,48}$/i.test(traceId)) {
      return NextResponse.json({ ok: false, error: 'Valid traceId is required.' }, { status: 400 });
    }
    if (typeof body?.helpful !== 'boolean') {
      return NextResponse.json({ ok: false, error: 'helpful boolean is required.' }, { status: 400 });
    }

    recordSupportFeedbackLocal({
      traceId,
      helpful: body.helpful,
      comment: typeof body.comment === 'string' ? body.comment : undefined,
    });

    const sent = await emitLangfuseFeedbackScore({
      traceId,
      name: 'user_csat',
      value: body.helpful ? 1 : 0,
      comment: typeof body.comment === 'string' ? body.comment : undefined,
    });

    return NextResponse.json({ ok: true, recordedInLangfuse: sent, recordedLocally: true });
  } catch (err: unknown) {
    console.error('[api/support/feedback] Unhandled error:', err);
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 });
  }
}
