// ─── DPDP / GDPR Account Deletion (Right to Erasure) API ─────────────────────
// Permanently deletes the authenticated user's profile, subscriptions, sessions,
// cloud workspace, alert logs, and notification data across both SQLite DBs.

import { NextRequest, NextResponse } from 'next/server';
import {
  clearSessionCookie,
  getAuthenticatedUser,
  recordSecurityAudit,
  revokeAllUserSessions,
} from '@/lib/auth/serverAuth';
import { getAppDb } from '@/lib/db/sqlite';
import { deleteUserNotificationData } from '@/lib/terminal/notificationStore';

export const dynamic = 'force-dynamic';

export async function DELETE(request: NextRequest) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }

  const ipAddr = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  const db = getAppDb();

  revokeAllUserSessions(user.id, ipAddr);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`DELETE FROM user_workspace WHERE user_id = ?`).run(user.id);
    db.prepare(`DELETE FROM alert_dispatch_log WHERE user_id = ?`).run(user.id);
    db.prepare(`DELETE FROM user_sessions WHERE user_id = ?`).run(user.id);
    db.prepare(`DELETE FROM subscriptions WHERE user_id = ?`).run(user.id);
    db.prepare(`DELETE FROM users WHERE id = ?`).run(user.id);
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }

  deleteUserNotificationData(user.id);
  recordSecurityAudit(user.id, 'ACCOUNT_DELETE', 'Account and personal data permanently erased (DPDP/GDPR)', ipAddr);

  const res = NextResponse.json(
    {
      success: true,
      message: 'Your account and associated personal data have been permanently deleted.',
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  clearSessionCookie(res, request);
  return res;
}
