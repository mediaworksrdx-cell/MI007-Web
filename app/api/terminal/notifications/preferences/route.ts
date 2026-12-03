import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import { ensureUserPrefs, updateUserPrefs } from '@/lib/terminal/notificationStore';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  const preferences = ensureUserPrefs(user.id);
  return NextResponse.json({ success: true, preferences }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(request: NextRequest) {
  try {
    const user = getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const preferences = updateUserPrefs(user.id, {
      newsEnabled: typeof body.newsEnabled === 'boolean' ? body.newsEnabled : undefined,
      calendarEnabled: typeof body.calendarEnabled === 'boolean' ? body.calendarEnabled : undefined,
      signalsEnabled: typeof body.signalsEnabled === 'boolean' ? body.signalsEnabled : undefined,
      highImpactOnly: typeof body.highImpactOnly === 'boolean' ? body.highImpactOnly : undefined,
    });

    return NextResponse.json({ success: true, preferences }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
