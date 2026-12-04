// ─── Production Per-User Notification Center API Route ────────────────────────
// Strictly scoped by authenticated `user.id` in SQLite WAL.
// Guests receive an empty inbox (0 badge); logged-in users receive their own
// isolated Breaking News, Macro Calendar, and private SMC/Account notifications.

import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import {
  getUserNotifications,
  pushUserNotification,
} from '@/lib/terminal/notificationStore';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const user = getAuthenticatedUser(request);

    // Unauthenticated guest: clean empty bell (zero badge)
    if (!user) {
      return NextResponse.json(
        {
          success: true,
          authenticated: false,
          total: 0,
          unreadCount: 0,
          source: 'GUEST_EMPTY',
          counts: { all: 0, news: 0, calendar: 0, signals: 0 },
          notifications: [],
          preferences: null,
          timestamp: new Date().toISOString(),
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const rawType = (searchParams.get('type') || 'ALL').toUpperCase();
    const type = (['ALL', 'NEWS', 'CALENDAR', 'SIGNAL'].includes(rawType) ? rawType : 'ALL') as
      | 'ALL'
      | 'NEWS'
      | 'CALENDAR'
      | 'SIGNAL';
    const rawLimit = parseInt(searchParams.get('limit') || '30', 10);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(50, rawLimit) : 30;
    const forceSync = searchParams.get('refresh') === '1' || searchParams.get('force') === '1';

    const result = await getUserNotifications(user.id, { type, limit, forceSync });

    return NextResponse.json(
      {
        success: true,
        authenticated: true,
        userId: user.id,
        source: 'SQLITE_USER_INBOX',
        total: result.notifications.length,
        unreadCount: result.unreadCount,
        counts: result.counts,
        notifications: result.notifications,
        preferences: result.preferences,
        timestamp: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to load notifications: ${msg}` },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : '';
    const desc = typeof body.desc === 'string' ? body.desc.trim().slice(0, 320) : '';
    if (!title) {
      return NextResponse.json({ success: false, error: 'Missing notification title' }, { status: 400 });
    }

    const rawType = typeof body.type === 'string' ? body.type.toUpperCase() : 'SIGNAL';
    const type = (['NEWS', 'CALENDAR', 'SIGNAL'].includes(rawType) ? rawType : 'SIGNAL') as
      | 'NEWS'
      | 'CALENDAR'
      | 'SIGNAL';
    const rawMarket = typeof body.market === 'string' ? body.market.toUpperCase() : 'GLOBAL';
    const market = (['INDIA', 'USA', 'EUROPE', 'GLOBAL', 'UAE'].includes(rawMarket) ? rawMarket : 'GLOBAL') as
      | 'INDIA'
      | 'USA'
      | 'EUROPE'
      | 'GLOBAL'
      | 'UAE';

    const id =
      typeof body.id === 'string' && body.id.trim()
        ? body.id.trim().slice(0, 100)
        : `u-${user.id.slice(0, 8)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    const rawHref = typeof body.href === 'string' ? body.href.trim() : '';
    const safeHref = rawHref.startsWith('/') && !rawHref.startsWith('//') ? rawHref.slice(0, 240) : '/terminal';

    pushUserNotification(user.id, {
      id,
      type,
      icon: typeof body.icon === 'string' ? body.icon.slice(0, 8) : '🎯',
      badge: typeof body.badge === 'string' ? body.badge.slice(0, 32) : 'SMC ALERT',
      title,
      desc,
      market,
      symbol: typeof body.symbol === 'string' ? body.symbol.slice(0, 24) : undefined,
      href: safeHref,
      isBreaking: Boolean(body.isBreaking),
      priority: body.priority === 'LOW' || body.priority === 'MEDIUM' ? body.priority : 'HIGH',
      timestamp: typeof body.timestamp === 'number' && Number.isFinite(body.timestamp) ? body.timestamp : Date.now(),
    });

    return NextResponse.json({ success: true, id }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
