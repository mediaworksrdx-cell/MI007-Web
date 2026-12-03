// ─── Multi-Device Session Management & Security Audit API ────────────────────
// GET    /api/v1/user/sessions -> lists active sessions & recent security audit log
// DELETE /api/v1/user/sessions -> revokes ALL active sessions ("Log out all devices")

import { NextRequest, NextResponse } from 'next/server';
import {
  clearSessionCookie,
  getAuthenticatedUser,
  listUserSessions,
  revokeAllUserSessions,
} from '@/lib/auth/serverAuth';
import { getAppDb } from '@/lib/db/sqlite';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }

  const sessions = listUserSessions(user.id);
  const auditLogs = getAppDb()
    .prepare(
      `SELECT id, event_type, detail, ip_addr, created_at
       FROM security_audit_logs
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 30`
    )
    .all(user.id);

  return NextResponse.json(
    {
      success: true,
      userId: user.id,
      activeCount: sessions.filter((s) => !s.revokedAt).length,
      sessions,
      auditLogs,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function DELETE(request: NextRequest) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }

  const ipAddr = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  const revokedCount = revokeAllUserSessions(user.id, ipAddr);
  const res = NextResponse.json(
    {
      success: true,
      revokedCount,
      message: 'All active sessions have been revoked across all devices.',
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  clearSessionCookie(res, request);
  return res;
}
