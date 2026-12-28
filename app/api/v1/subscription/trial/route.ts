import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import {
  claimServerFreeTrial,
  evaluateServerSubscriptionForUser,
} from '@/lib/auth/serverSubscriptionStore';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        { ok: false, error: 'Please sign in to activate your 15-day free trial.' },
        { status: 401 }
      );
    }

    const ip = getClientIp(req);
    const rate = checkRateLimit('subscription-trial', `${authUser.id}:${ip}`, 5, 60 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many trial requests. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const claimed = claimServerFreeTrial(authUser);
    if (!claimed.ok) {
      const status = claimed.code === 'VERIFICATION_REQUIRED' ? 403 : 409;
      return NextResponse.json(
        { ok: false, code: claimed.code, error: claimed.error },
        { status }
      );
    }

    const access = evaluateServerSubscriptionForUser(authUser);
    return NextResponse.json({
      ok: true,
      subscription: access.subscription,
      access,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Failed to activate free trial.' },
      { status: 500 }
    );
  }
}
