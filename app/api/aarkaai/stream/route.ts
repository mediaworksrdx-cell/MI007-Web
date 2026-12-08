import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { enforceApiSubscription } from '@/lib/auth/serverSubscriptionStore';

const AARKAAI_BASE_URL =
  process.env.AARKAAI_BASE_URL ||
  process.env.NEXT_PUBLIC_AARKAAI_BASE_URL ||
  'https://synthetixanalytics.com';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const denied = enforceApiSubscription(req, {
      minTier: 'TRIAL',
      featureLabel: 'AI Market Mentor Streaming',
    });
    if (denied) return denied;
    const ip = getClientIp(req);
    const rate = checkRateLimit('aarkaai-stream', ip, 20, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { query, sessionId = 'academy-mentor-session' } = body;

    if (!query || typeof query !== 'string' || !query.trim()) {
      return NextResponse.json({ error: 'Query is required' }, { status: 400 });
    }
    if (query.length > 5000) {
      return NextResponse.json({ error: 'Query exceeds maximum length of 5000 characters' }, { status: 400 });
    }

    const upstreamRes = await fetch(`${AARKAAI_BASE_URL}/prompt/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: query.trim(),
        session_id: sessionId,
        mode: 'production',
        max_tokens: 4096,
        max_new_tokens: 4096,
        max_length: 4096,
      }),
      signal: AbortSignal.timeout(90000),
    });

    if (!upstreamRes.ok || !upstreamRes.body) {
      return NextResponse.json(
        { error: `Aarka AI upstream error: ${upstreamRes.status}` },
        { status: upstreamRes.status }
      );
    }

    return new Response(upstreamRes.body, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
