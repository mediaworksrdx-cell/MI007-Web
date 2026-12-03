#!/usr/bin/env node
// ─── Server-Side Background SMC Alert Worker (PM2 Cron) ──────────────────────
// Evaluates every authenticated user's cloud-synced SMC alert watchlists even
// when their browser is closed, deduplicates via SQLite `alert_dispatch_log`,
// and delivers triggered setups directly into each user's isolated SQLite
// Notification Center inbox (`data/notifications.db`).

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

const BASE_URL = process.env.MI007_INTERNAL_URL || 'http://127.0.0.1:3007';
const dataDir = path.join(process.cwd(), 'data');
const appDbPath = path.join(dataDir, 'mi007.db');
const notifDbPath = path.join(dataDir, 'notifications.db');

async function run() {
  if (!fs.existsSync(appDbPath)) {
    console.log('[alert-worker] No mi007.db yet; skipping cycle.');
    return;
  }

  const appDb = new DatabaseSync(appDbPath);
  appDb.exec('PRAGMA busy_timeout = 5000;');

  // Ensure tables exist in case worker runs before first workspace write
  appDb.exec(`
    CREATE TABLE IF NOT EXISTS user_workspace (
      user_id TEXT NOT NULL,
      storage_key TEXT NOT NULL,
      value_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, storage_key)
    );
    CREATE TABLE IF NOT EXISTS alert_dispatch_log (
      user_id TEXT NOT NULL,
      alert_id TEXT NOT NULL,
      dispatched_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, alert_id)
    );
  `);

  const rows = appDb
    .prepare(`SELECT user_id, value_json FROM user_workspace WHERE storage_key = 'mi007_smc_alert_watchlist_v1'`)
    .all();

  if (rows.length === 0) {
    console.log('[alert-worker] 0 cloud-synced SMC watchlists found.');
    appDb.close();
    return;
  }

  const notifDb = new DatabaseSync(notifDbPath);
  notifDb.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS user_notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      icon TEXT NOT NULL,
      badge TEXT NOT NULL,
      title TEXT NOT NULL,
      desc TEXT NOT NULL,
      market TEXT NOT NULL,
      symbol TEXT,
      href TEXT NOT NULL,
      is_breaking INTEGER NOT NULL DEFAULT 0,
      priority TEXT NOT NULL DEFAULT 'HIGH',
      timestamp INTEGER NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      is_dismissed INTEGER NOT NULL DEFAULT 0
    );
  `);

  const now = Date.now();
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  let totalEvaluatedUsers = 0;
  let totalDispatched = 0;

  for (const row of rows) {
    const userId = String(row.user_id);
    let items = [];
    try {
      const parsed = JSON.parse(String(row.value_json));
      if (Array.isArray(parsed)) items = parsed.filter((it) => it && it.enabled);
    } catch {
      continue;
    }
    if (items.length === 0) continue;

    totalEvaluatedUsers++;
    const sentRows = appDb
      .prepare(`SELECT alert_id FROM alert_dispatch_log WHERE user_id = ? AND dispatched_at >= ?`)
      .all(userId, sevenDaysAgo);
    const alreadySentIds = sentRows.map((r) => String(r.alert_id));

    try {
      const res = await fetch(`${BASE_URL}/api/alerts/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, alreadySentIds }),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const triggered = Array.isArray(data?.triggered) ? data.triggered : [];

      const logInsert = appDb.prepare(
        `INSERT OR IGNORE INTO alert_dispatch_log (user_id, alert_id, dispatched_at) VALUES (?, ?, ?)`
      );
      const notifInsert = notifDb.prepare(`
        INSERT OR IGNORE INTO user_notifications
          (id, user_id, type, icon, badge, title, desc, market, symbol, href, is_breaking, priority, timestamp, is_read, is_dismissed)
        VALUES (?, ?, 'SIGNAL', ?, ?, ?, ?, ?, ?, ?, 1, 'HIGH', ?, 0, 0)
      `);

      for (const alert of triggered) {
        const alertId = String(alert.id || `${alert.symbol}-${alert.timeframe}-${alert.stage}-${now}`);
        const resLog = logInsert.run(userId, alertId, now);
        if (!resLog.changes) continue;

        const dir = String(alert.direction || 'BULLISH').toUpperCase();
        const mktRaw = String(alert.market || 'INDIA').toUpperCase();
        const mkt = ['INDIA', 'USA', 'EUROPE', 'GLOBAL', 'UAE'].includes(mktRaw) ? mktRaw : 'GLOBAL';
        const sym = String(alert.symbol || 'NIFTY');
        const tf = String(alert.timeframe || '15m');
        const stage = String(alert.statusLabel || alert.stage || 'ACTIVE');

        notifInsert.run(
          `bg-${userId.slice(0, 8)}-${alertId.slice(0, 64)}`,
          userId,
          dir === 'BULLISH' ? '🟢' : '🔴',
          `${dir} SMC · ${stage}`,
          `${sym} (${tf}) — ${alert.setupName || 'SMC Setup'}`,
          `Entry ${alert.entryPrice} · SL ${alert.stopLoss} · TP ${alert.targetPrice} · R:R 1:${Number(alert.riskReward || 0).toFixed(1)} · Score ${alert.qualityScore || 0}/100`,
          mkt,
          sym,
          `/chart/${encodeURIComponent(sym)}`,
          now
        );
        totalDispatched++;
      }
    } catch (err) {
      console.warn(`[alert-worker] Failed for user ${userId}:`, err?.message || err);
    }
  }

  // Prune old dispatch logs (> 7 days)
  appDb.prepare(`DELETE FROM alert_dispatch_log WHERE dispatched_at < ?`).run(sevenDaysAgo);

  appDb.close();
  notifDb.close();
  console.log(`[alert-worker] Done. Evaluated users: ${totalEvaluatedUsers}, dispatched alerts: ${totalDispatched}`);
}

run().catch((err) => {
  console.error('[alert-worker] Fatal error:', err);
  process.exit(1);
});
