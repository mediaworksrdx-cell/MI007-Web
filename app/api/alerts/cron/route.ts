// ─── Background Server-Side SMC Alert Cron Evaluator ─────────────────────────
// Evaluates saved SMC alert watchlists from SQLite `user_workspace` for all
// users, deduplicates via `alert_dispatch_log`, pushes to Notification Center,
// and dispatches WhatsApp/Email for eligible PRO/MASTER_PRO subscribers.
// Protected by ADMIN_SECRET or CRON_SECRET.

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAppDb } from '@/lib/db/sqlite';
import { findUserById } from '@/lib/auth/serverAuth';
import { evaluateServerSubscriptionForUser, TIER_RANK } from '@/lib/auth/serverSubscriptionStore';
import { pushUserNotification } from '@/lib/terminal/notificationStore';
import type { SmcAlertChannelSettings, SmcAlertWatchItem, SmcTriggeredAlert } from '@/lib/alerts/smcAlerts';
import { POST as evaluatePost } from '../evaluate/route';
import { POST as notifyPost } from '../notify/route';

export const dynamic = 'force-dynamic';

function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAuthorizedCron(req: NextRequest): boolean {
  const token = (
    req.headers.get('x-mi007-admin-secret') ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    ''
  ).trim();
  if (!token) return false;
  const adminSecret = (process.env.ADMIN_SECRET || '').trim();
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  return (
    (adminSecret.length > 0 && timingSafeEqualStr(token, adminSecret)) ||
    (cronSecret.length > 0 && timingSafeEqualStr(token, cronSecret))
  );
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const db = getAppDb();
  const origin = req.nextUrl.origin || 'http://localhost:3000';
  const adminSecret = (process.env.ADMIN_SECRET || '').trim();

  // Prune dispatch logs older than 7 days
  const sevenDaysAgo = Date.now() - 7 * 24 * 3600_000;
  try {
    db.prepare(`DELETE FROM alert_dispatch_log WHERE dispatched_at < ?`).run(sevenDaysAgo);
  } catch {}

  const watchlistRows = db
    .prepare(
      `SELECT user_id, value_json FROM user_workspace
       WHERE storage_key = 'mi007_smc_alert_watchlist_v1'`
    )
    .all();

  let usersEvaluated = 0;
  let alertsTriggered = 0;

  for (const row of watchlistRows) {
    const userId = String(row.user_id || '');
    if (!userId) continue;

    const user = findUserById(userId);
    if (!user) continue;

    const access = evaluateServerSubscriptionForUser(user);
    if (access.isLockedOut) continue;

    let watchItems: SmcAlertWatchItem[] = [];
    try {
      const parsed = JSON.parse(String(row.value_json || '[]'));
      if (Array.isArray(parsed)) watchItems = parsed;
    } catch {
      continue;
    }

    const enabledItems = watchItems.filter((w) => w && w.enabled);
    if (enabledItems.length === 0) continue;

    // Load user's channel settings if synced
    let channelSettings: Partial<SmcAlertChannelSettings> = {};
    try {
      const settingsRow = db
        .prepare(
          `SELECT value_json FROM user_workspace
           WHERE user_id = ? AND storage_key = 'mi007_smc_alert_settings_v1' LIMIT 1`
        )
        .get(userId);
      if (settingsRow?.value_json) {
        channelSettings = JSON.parse(String(settingsRow.value_json));
      }
    } catch {}

    // Load already-dispatched alert IDs for this user
    const sentRows = db
      .prepare(`SELECT alert_id FROM alert_dispatch_log WHERE user_id = ?`)
      .all(userId);
    const alreadySentIds = sentRows.map((r) => String(r.alert_id));

    usersEvaluated++;

    try {
      const internalSecret = adminSecret || (process.env.CRON_SECRET || '').trim();
      const evalHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (internalSecret) evalHeaders['x-mi007-admin-secret'] = internalSecret;
      const evalReq = new NextRequest(`${origin}/api/alerts/evaluate`, {
        method: 'POST',
        headers: evalHeaders,
        body: JSON.stringify({
          items: enabledItems,
          alreadySentIds,
          isInitialSeed: false,
        }),
      });
      const evalRes = await evaluatePost(evalReq);
      if (!evalRes.ok) continue;

      const evalData = await evalRes.json();
      const triggered: SmcTriggeredAlert[] = Array.isArray(evalData?.triggered) ? evalData.triggered : [];
      if (triggered.length === 0) continue;

      const watchById = new Map(enabledItems.map((w) => [w.id, w]));
      const insertLog = db.prepare(
        `INSERT OR IGNORE INTO alert_dispatch_log (user_id, alert_id, dispatched_at) VALUES (?, ?, ?)`
      );
      const isProOrAbove = TIER_RANK[access.tier] >= TIER_RANK.PRO;

      for (const al of triggered) {
        const res = insertLog.run(userId, al.id, Date.now());
        if (Number(res.changes || 0) === 0) continue; // already dispatched
        alertsTriggered++;

        const mktUpper = String(al.market || 'GLOBAL').toUpperCase();
        const notifMarket = (['INDIA', 'USA', 'EUROPE', 'GLOBAL', 'UAE'].includes(mktUpper)
          ? mktUpper
          : 'GLOBAL') as 'INDIA' | 'USA' | 'EUROPE' | 'GLOBAL' | 'UAE';

        pushUserNotification(userId, {
          id: `smc-${al.symbol}-${al.timeframe}-${al.stage}-${Date.now().toString(36)}`,
          type: 'SIGNAL',
          icon: al.direction === 'BULLISH' ? '🟢' : '🔴',
          badge: `${al.direction} SMC · ${al.statusLabel}`,
          title: `${al.symbol} (${al.timeframe}) — ${al.setupName}`,
          desc: `Entry ${al.entryPrice} · SL ${al.stopLoss} · TP ${al.targetPrice} · R:R 1:${al.riskReward.toFixed(1)} · Score ${al.qualityScore}/100`,
          market: notifMarket,
          symbol: al.symbol,
          href: `/chart/${encodeURIComponent(al.symbol)}`,
          isBreaking: true,
          priority: 'HIGH',
          timestamp: Date.now(),
        });

        const item = watchById.get(al.watchItemId);
        const wantWa = Boolean(isProOrAbove && item?.channels?.whatsapp && channelSettings.whatsappEnabled && user.phoneVerified && user.phone);
        const wantGmail = Boolean(isProOrAbove && item?.channels?.gmail && channelSettings.gmailEnabled && user.emailVerified && user.email);

        if ((wantWa || wantGmail) && adminSecret) {
          const notifyReq = new NextRequest(`${origin}/api/alerts/notify`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-mi007-admin-secret': adminSecret,
            },
            body: JSON.stringify({
              alert: al,
              channels: { whatsapp: wantWa, gmail: wantGmail },
              config: {
                whatsappPhone: user.phone,
                gmailTo: user.email,
              },
            }),
          });
          await notifyPost(notifyReq).catch(() => {});
        }
      }
    } catch {
      // Continue evaluating remaining users
    }
  }

  return NextResponse.json({
    ok: true,
    usersEvaluated,
    alertsTriggered,
    checkedAt: new Date().toISOString(),
  });
}
