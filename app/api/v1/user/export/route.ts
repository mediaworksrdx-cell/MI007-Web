// ─── DPDP / GDPR Personal Data Export API ────────────────────────────────────
// Returns a complete JSON export of the authenticated user's stored records
// (profile without passwordHash, subscriptions, orders, workspace, prefs, audit).

import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthenticatedUser,
  listUserSessions,
  recordSecurityAudit,
  toPublicUser,
} from '@/lib/auth/serverAuth';
import { getAppDb } from '@/lib/db/sqlite';
import { ensureUserPrefs } from '@/lib/terminal/notificationStore';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }

  const db = getAppDb();
  const ipAddr = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  recordSecurityAudit(user.id, 'DATA_EXPORT', 'User exported account data (DPDP/GDPR)', ipAddr);

  const subRow = db.prepare(`SELECT data_json FROM subscriptions WHERE user_id = ?`).get(user.id);
  const orderRows = db
    .prepare(`SELECT data_json FROM payment_orders WHERE user_id = ? ORDER BY created_at DESC`)
    .all(user.id);
  const workspaceRows = db
    .prepare(`SELECT storage_key, value_json, updated_at FROM user_workspace WHERE user_id = ?`)
    .all(user.id);
  const auditRows = db
    .prepare(`SELECT event_type, detail, ip_addr, created_at FROM security_audit_logs WHERE user_id = ? ORDER BY id DESC LIMIT 100`)
    .all(user.id);

  const payload = {
    exportedAt: new Date().toISOString(),
    platform: 'Market Intelligence MI-007 (Synthetix Analytics)',
    profile: toPublicUser(user),
    subscription: subRow ? JSON.parse(String(subRow.data_json)) : null,
    orders: orderRows.map((r) => JSON.parse(String(r.data_json))),
    workspaceKeys: workspaceRows.map((r) => ({
      key: String(r.storage_key),
      updatedAt: Number(r.updated_at),
      value: String(r.value_json),
    })),
    notificationPreferences: ensureUserPrefs(user.id),
    sessions: listUserSessions(user.id),
    securityAuditLog: auditRows,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="mi007-account-export-${user.id.slice(0, 8)}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
