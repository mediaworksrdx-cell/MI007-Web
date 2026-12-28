import { NextRequest, NextResponse } from 'next/server';
import {
  createWsAuthToken,
  getAuthenticatedUser,
  WS_TOKEN_TTL_SECONDS,
} from '@/lib/auth/serverAuth';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const rate = checkRateLimit('ws-token', getClientIp(req), 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: 'Authentication required.', code: 'AUTH_REQUIRED' },
      { status: 401, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  try {
    const token = createWsAuthToken(user.id);
    return NextResponse.json(
      { ok: true, token, expiresInSeconds: WS_TOKEN_TTL_SECONDS },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err) {
    console.error('[api/v1/auth/ws-token] Failed to create WS token:', err);
    return NextResponse.json(
      { ok: false, error: 'Internal server error' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }
}
