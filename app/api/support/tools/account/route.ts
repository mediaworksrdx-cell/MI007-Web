import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { getReadOnlyAccountSnapshot } from '@/lib/support/accountAgent';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/support/tools/account
 * Strictly read-only Account & Subscription lookup for the authenticated MI007 user.
 * Never accepts userId from query params; always derives identity from HttpOnly session cookie.
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('mi007-support-tool-account', ip, 30, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        {
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Authentication required to inspect account and subscription status.',
        },
        { status: 401 }
      );
    }

    const snapshot = getReadOnlyAccountSnapshot(authUser);
    return NextResponse.json({ ok: true, snapshot });
  } catch (err: unknown) {
    console.error('[api/support/tools/account] Unhandled error:', err);
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 });
  }
}
