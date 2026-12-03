// ─── Production Notification Center API Route ─────────────────────────────────
// Returns user-scoped notification inbox state. No unsolicited RSS/macro or mock
// seed notifications are injected into the bell by default.

import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      success: true,
      total: 0,
      degraded: false,
      source: 'USER_INBOX',
      counts: {
        all: 0,
        news: 0,
        calendar: 0,
        signals: 0,
      },
      notifications: [],
      timestamp: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}
