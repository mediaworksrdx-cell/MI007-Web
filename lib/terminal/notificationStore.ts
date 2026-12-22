// ─── Production SQLite WAL Per-User Notification Store ────────────────────────
// Uses Node.js built-in `node:sqlite` (DatabaseSync, WAL mode) for ACID storage.
// Every user's inbox, read/dismiss state, and preferences are strictly isolated
// by `user_id` derived from the verified server session cookie.

import fs from 'fs';
import path from 'path';
import { fetchLiveMarketNews } from './marketNewsData';
import { fetchLiveEconomicCalendar } from './economicCalendarData';
import type { AppNotification, NotificationPreferences } from './notificationTypes';

interface SqliteStatement {
  run: (...params: unknown[]) => { changes?: number | bigint };
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Array<Record<string, unknown>>;
}

interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
}

let dbInstance: SqliteDatabase | null = null;
let lastGlobalSyncTs = 0;
const GLOBAL_SYNC_INTERVAL_MS = 90_000; // 90s sync throttle

function getDb(): SqliteDatabase {
  if (dbInstance) return dbInstance;

  const dataDir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, 'notifications.db');
  const proc = process as unknown as {
    getBuiltinModule?: (id: string) => { DatabaseSync: new (filename: string) => SqliteDatabase } | undefined;
  };
  const sqlite = proc.getBuiltinModule?.('node:sqlite');
  if (!sqlite?.DatabaseSync) {
    throw new Error('Node.js built-in node:sqlite module is unavailable (requires Node 22.5+)');
  }
  const db = new sqlite.DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS global_events (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      icon TEXT NOT NULL,
      badge TEXT NOT NULL,
      title TEXT NOT NULL,
      desc TEXT NOT NULL,
      market TEXT NOT NULL,
      symbol TEXT,
      href TEXT NOT NULL,
      is_breaking INTEGER NOT NULL DEFAULT 0,
      priority TEXT NOT NULL DEFAULT 'MEDIUM',
      timestamp INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_global_events_ts ON global_events(timestamp DESC);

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
    CREATE INDEX IF NOT EXISTS idx_user_notifs_uid_ts ON user_notifications(user_id, timestamp DESC);

    CREATE TABLE IF NOT EXISTS user_event_state (
      user_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      is_dismissed INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, event_id)
    );
    CREATE INDEX IF NOT EXISTS idx_user_event_state_uid ON user_event_state(user_id);

    CREATE TABLE IF NOT EXISTS user_notification_prefs (
      user_id TEXT PRIMARY KEY,
      news_enabled INTEGER NOT NULL DEFAULT 1,
      calendar_enabled INTEGER NOT NULL DEFAULT 1,
      signals_enabled INTEGER NOT NULL DEFAULT 1,
      high_impact_only INTEGER NOT NULL DEFAULT 0,
      inbox_start_ts INTEGER NOT NULL,
      cleared_before_ts INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
  `);

  dbInstance = db;
  return db;
}

function formatRelativeTime(ts: number): string {
  const diffMs = Date.now() - ts;
  if (diffMs < 0) {
    const minsAhead = Math.round(Math.abs(diffMs) / 60_000);
    if (minsAhead < 60) return `In ${minsAhead}m`;
    const hrsAhead = Math.round(minsAhead / 60);
    if (hrsAhead < 24) return `In ${hrsAhead}h`;
    return new Date(ts).toISOString().split('T')[0];
  }
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
  return `${Math.floor(mins / 1440)}d ago`;
}

function sanitizeHref(href: unknown): string {
  if (typeof href === 'string' && (href.startsWith('/') || href.startsWith('https://'))) {
    return href;
  }
  return '/terminal';
}

/** Ensure per-user preferences row exists. Brand-new users get inbox_start_ts = NOW() so they start cleanly with 0 stale items. */
export function ensureUserPrefs(userId: string): NotificationPreferences {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT news_enabled, calendar_enabled, signals_enabled, high_impact_only, inbox_start_ts, cleared_before_ts
       FROM user_notification_prefs WHERE user_id = ?`
    )
    .get(userId);

  if (row) {
    return {
      newsEnabled: Number(row.news_enabled) === 1,
      calendarEnabled: Number(row.calendar_enabled) === 1,
      signalsEnabled: Number(row.signals_enabled) === 1,
      highImpactOnly: Number(row.high_impact_only) === 1,
      inboxStartTs: Number(row.inbox_start_ts),
      clearedBeforeTs: Number(row.cleared_before_ts),
    };
  }

  const now = Date.now();
  db.prepare(
    `INSERT OR IGNORE INTO user_notification_prefs
      (user_id, news_enabled, calendar_enabled, signals_enabled, high_impact_only, inbox_start_ts, cleared_before_ts, updated_at)
     VALUES (?, 1, 1, 1, 0, ?, 0, ?)`
  ).run(userId, now, now);

  return {
    newsEnabled: true,
    calendarEnabled: true,
    signalsEnabled: true,
    highImpactOnly: false,
    inboxStartTs: now,
    clearedBeforeTs: 0,
  };
}

/** Update per-user notification preferences */
export function updateUserPrefs(
  userId: string,
  patch: Partial<Pick<NotificationPreferences, 'newsEnabled' | 'calendarEnabled' | 'signalsEnabled' | 'highImpactOnly'>>
): NotificationPreferences {
  const current = ensureUserPrefs(userId);
  const next: NotificationPreferences = {
    ...current,
    newsEnabled: patch.newsEnabled ?? current.newsEnabled,
    calendarEnabled: patch.calendarEnabled ?? current.calendarEnabled,
    signalsEnabled: patch.signalsEnabled ?? current.signalsEnabled,
    highImpactOnly: patch.highImpactOnly ?? current.highImpactOnly,
  };

  const db = getDb();
  db.prepare(
    `UPDATE user_notification_prefs
     SET news_enabled = ?, calendar_enabled = ?, signals_enabled = ?, high_impact_only = ?, updated_at = ?
     WHERE user_id = ?`
  ).run(
    next.newsEnabled ? 1 : 0,
    next.calendarEnabled ? 1 : 0,
    next.signalsEnabled ? 1 : 0,
    next.highImpactOnly ? 1 : 0,
    Date.now(),
    userId
  );

  return next;
}

/** Ingest fresh live Breaking News & High/Medium Impact Economic Calendar events into shared global_events table */
export async function syncGlobalLiveEvents(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastGlobalSyncTs < GLOBAL_SYNC_INTERVAL_MS) return;
  lastGlobalSyncTs = now;

  const db = getDb();
  const [newsResult, calendarResult] = await Promise.allSettled([
    fetchLiveMarketNews(force),
    fetchLiveEconomicCalendar(force),
  ]);

  // Insert new events once; on conflict only update text/badge without bumping timestamp/created_at
  // so updated RSS pubDates or macro release refreshes never re-trigger dismissed/cleared notifications.
  const upsert = db.prepare(`
    INSERT INTO global_events
      (id, type, icon, badge, title, desc, market, symbol, href, is_breaking, priority, timestamp, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      badge = excluded.badge,
      desc = excluded.desc
  `);

  // 1. Live Breaking / Recent Financial News (top 12 newest stories)
  if (newsResult.status === 'fulfilled') {
    for (const n of newsResult.value.slice(0, 12)) {
      const pubTs = new Date(n.publishedAt).getTime();
      const validTs = Number.isFinite(pubTs) ? pubTs : now;
      const sym = n.tickers[0] || (n.market === 'INDIA' ? 'NIFTY' : 'SPX');
      const desc = n.summary.length > 180 ? `${n.summary.slice(0, 177)}...` : n.summary;
      // Stable ID strictly by source + normalized title (NO timestamp) so RSS "Live updates" pubDate bumps
      // never spawn duplicate notifications for the same story.
      const normSource = n.source.toLowerCase().replace(/[^a-z0-9]/g, '');
      const normTitle = n.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
      const stableId = `g-news-${normSource}-${normTitle}`;

      upsert.run(
        stableId,
        'NEWS',
        n.isBreaking ? '⚡' : '📰',
        n.isBreaking ? 'BREAKING NEWS' : `LIVE ${n.category}`,
        n.title,
        desc,
        n.market,
        sym,
        n.tickers[0] ? `/news?ticker=${encodeURIComponent(n.tickers[0])}` : '/news',
        n.isBreaking ? 1 : 0,
        n.isBreaking ? 'HIGH' : 'MEDIUM',
        validTs,
        now
      );
    }
  }

  // 2. Live High & Medium Impact Macro Calendar Events (within [-12h, +24h] window)
  if (calendarResult.status === 'fulfilled') {
    const windowStart = now - 12 * 60 * 60 * 1000;
    const windowEnd = now + 24 * 60 * 60 * 1000;
    const activeCal = calendarResult.value
      .filter((e) => (e.impact === 'HIGH' || e.impact === 'MEDIUM') && e.timestamp >= windowStart && e.timestamp <= windowEnd)
      .slice(0, 15);

    for (const c of activeCal) {
      const isReleased = Boolean(c.actual);
      const desc = isReleased
        ? `Actual: ${c.actual} vs Forecast: ${c.forecast || 'N/A'} (Prior: ${c.previous || 'N/A'})${c.isBeat === true ? ' — Beat consensus' : c.isBeat === false ? ' — Missed consensus' : ''}`
        : `Scheduled: ${c.dateStr} ${c.timeStr} · Forecast: ${c.forecast || 'N/A'} (Prior: ${c.previous || 'N/A'})`;
      const stableId = `g-cal-${c.countryCode.toLowerCase()}-${c.dateStr}-${c.event.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20)}`;

      upsert.run(
        stableId,
        'CALENDAR',
        c.flag || '📅',
        `${c.impact} IMPACT MACRO`,
        `${c.countryCode}: ${c.event}`,
        desc,
        c.country,
        `${c.countryCode} MACRO`,
        `/calendar?region=${encodeURIComponent(c.country)}`,
        c.impact === 'HIGH' ? 1 : 0,
        c.impact === 'HIGH' ? 'HIGH' : 'MEDIUM',
        c.timestamp,
        now
      );
    }
  }

  // Prune global events older than 7 days to keep SQLite compact
  const cutoff = now - 7 * 24 * 60 * 60 * 1000;
  db.prepare(`DELETE FROM global_events WHERE timestamp < ?`).run(cutoff);
}

/** Push a private per-user notification (e.g. triggered SMC Alert, Price Alert, or Billing update) */
export function pushUserNotification(
  userId: string,
  item: Omit<AppNotification, 'time' | 'isRead'>
): void {
  const db = getDb();
  ensureUserPrefs(userId);
  db.prepare(`
    INSERT OR REPLACE INTO user_notifications
      (id, user_id, type, icon, badge, title, desc, market, symbol, href, is_breaking, priority, timestamp, is_read, is_dismissed)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)
  `).run(
    item.id,
    userId,
    item.type,
    item.icon,
    item.badge,
    item.title,
    item.desc,
    item.market,
    item.symbol || null,
    sanitizeHref(item.href),
    item.isBreaking ? 1 : 0,
    item.priority || 'HIGH',
    item.timestamp || Date.now()
  );
}

/** Query a user's strictly isolated notification inbox */
export async function getUserNotifications(
  userId: string,
  options?: { type?: 'ALL' | 'NEWS' | 'CALENDAR' | 'SIGNAL'; limit?: number; forceSync?: boolean }
): Promise<{
  notifications: AppNotification[];
  unreadCount: number;
  counts: { all: number; news: number; calendar: number; signals: number };
  preferences: NotificationPreferences;
}> {
  const prefs = ensureUserPrefs(userId);
  await syncGlobalLiveEvents(Boolean(options?.forceSync));

  const db = getDb();
  const minTs = Math.max(prefs.inboxStartTs, prefs.clearedBeforeTs);
  const limit = Math.min(50, Math.max(1, options?.limit ?? 30));

  // 1. User's private notifications (SMC alerts, billing, etc.)
  const privateRows = db
    .prepare(
      `SELECT id, type, icon, badge, title, desc, market, symbol, href, is_breaking, priority, timestamp, is_read
       FROM user_notifications
       WHERE user_id = ? AND is_dismissed = 0 AND timestamp >= ?
       ORDER BY timestamp DESC
       LIMIT 50`
    )
    .all(userId, prefs.clearedBeforeTs);

  // 2. Global events created/scheduled after user's inbox watermark, joined with this user's read/dismiss state
  const globalRows = db
    .prepare(
      `SELECT g.id, g.type, g.icon, g.badge, g.title, g.desc, g.market, g.symbol, g.href, g.is_breaking, g.priority, g.timestamp,
              COALESCE(s.is_read, 0) AS is_read,
              COALESCE(s.is_dismissed, 0) AS is_dismissed
       FROM global_events g
       LEFT JOIN user_event_state s ON s.event_id = g.id AND s.user_id = ?
       WHERE g.timestamp >= ? AND COALESCE(s.is_dismissed, 0) = 0
       ORDER BY g.timestamp DESC
       LIMIT 50`
    )
    .all(userId, minTs);

  const mapRow = (row: Record<string, unknown>): AppNotification => {
    const ts = Number(row.timestamp) || Date.now();
    return {
      id: String(row.id),
      type: String(row.type) as 'NEWS' | 'CALENDAR' | 'SIGNAL',
      icon: String(row.icon),
      badge: String(row.badge),
      title: String(row.title),
      desc: String(row.desc),
      time: formatRelativeTime(ts),
      timestamp: ts,
      market: String(row.market) as AppNotification['market'],
      symbol: row.symbol ? String(row.symbol) : undefined,
      href: sanitizeHref(row.href),
      isBreaking: Number(row.is_breaking) === 1,
      priority: (String(row.priority || 'MEDIUM') as 'HIGH' | 'MEDIUM' | 'LOW'),
      isRead: Number(row.is_read) === 1,
    };
  };

  const merged: AppNotification[] = [];

  for (const r of privateRows) {
    const item = mapRow(r);
    if (item.type === 'SIGNAL' && !prefs.signalsEnabled) continue;
    merged.push(item);
  }

  const seenTitleKeys = new Set<string>();
  for (const r of globalRows) {
    const item = mapRow(r);
    if (item.type === 'NEWS' && !prefs.newsEnabled) continue;
    if (item.type === 'CALENDAR' && !prefs.calendarEnabled) continue;
    if (prefs.highImpactOnly && item.priority !== 'HIGH') continue;
    // Deduplicate by normalized (type + title) so the same news/calendar item can never appear twice
    const titleKey = `${item.type}:${item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60)}`;
    if (seenTitleKeys.has(titleKey)) continue;
    seenTitleKeys.add(titleKey);
    merged.push(item);
  }

  merged.sort((a, b) => {
    if (a.isBreaking && !b.isBreaking) return -1;
    if (!a.isBreaking && b.isBreaking) return 1;
    return b.timestamp - a.timestamp;
  });

  const counts = {
    all: merged.length,
    news: merged.filter((n) => n.type === 'NEWS').length,
    calendar: merged.filter((n) => n.type === 'CALENDAR').length,
    signals: merged.filter((n) => n.type === 'SIGNAL').length,
  };

  const unreadCount = merged.filter((n) => !n.isRead).length;
  const reqType = options?.type || 'ALL';
  const filtered = reqType === 'ALL' ? merged : merged.filter((n) => n.type === reqType);

  return {
    notifications: filtered.slice(0, limit),
    unreadCount,
    counts,
    preferences: prefs,
  };
}

/** Mark specific notification IDs (or all visible ones) as read for userId */
export function markUserNotificationsRead(userId: string, ids?: string[]): void {
  const db = getDb();
  const now = Date.now();
  ensureUserPrefs(userId);

  if (Array.isArray(ids) && ids.length > 0) {
    const updPrivate = db.prepare(`UPDATE user_notifications SET is_read = 1 WHERE user_id = ? AND id = ?`);
    const updGlobal = db.prepare(`
      INSERT INTO user_event_state (user_id, event_id, is_read, is_dismissed, updated_at)
      VALUES (?, ?, 1, 0, ?)
      ON CONFLICT(user_id, event_id) DO UPDATE SET is_read = 1, updated_at = excluded.updated_at
    `);
    for (const id of ids.slice(0, 200)) {
      updPrivate.run(userId, id);
      updGlobal.run(userId, id, now);
    }
    return;
  }

  // Mark all current items read
  db.prepare(`UPDATE user_notifications SET is_read = 1 WHERE user_id = ?`).run(userId);
  const globalIds = db.prepare(`SELECT id FROM global_events`).all();
  const updGlobal = db.prepare(`
    INSERT INTO user_event_state (user_id, event_id, is_read, is_dismissed, updated_at)
    VALUES (?, ?, 1, 0, ?)
    ON CONFLICT(user_id, event_id) DO UPDATE SET is_read = 1, updated_at = excluded.updated_at
  `);
  for (const row of globalIds) {
    updGlobal.run(userId, String(row.id), now);
  }
}

/** Dismiss specific notification IDs, or clear the entire inbox (sets cleared_before_ts = NOW()) */
export function dismissUserNotifications(userId: string, ids?: string[]): void {
  const db = getDb();
  const now = Date.now();
  ensureUserPrefs(userId);

  if (Array.isArray(ids) && ids.length > 0) {
    const updPrivate = db.prepare(`UPDATE user_notifications SET is_dismissed = 1 WHERE user_id = ? AND id = ?`);
    const updGlobal = db.prepare(`
      INSERT INTO user_event_state (user_id, event_id, is_read, is_dismissed, updated_at)
      VALUES (?, ?, 1, 1, ?)
      ON CONFLICT(user_id, event_id) DO UPDATE SET is_dismissed = 1, is_read = 1, updated_at = excluded.updated_at
    `);
    for (const id of ids.slice(0, 200)) {
      updPrivate.run(userId, id);
      updGlobal.run(userId, id, now);
    }
    return;
  }

  // Clear All: advance watermark AND explicitly dismiss all existing global events
  // (including future-scheduled Macro Calendar items whose timestamp > now) so nothing reappears on refresh.
  db.prepare(`UPDATE user_notifications SET is_dismissed = 1, is_read = 1 WHERE user_id = ?`).run(userId);
  db.prepare(`UPDATE user_notification_prefs SET cleared_before_ts = ?, updated_at = ? WHERE user_id = ?`).run(
    now,
    now,
    userId
  );
  const allGlobalIds = db.prepare(`SELECT id FROM global_events`).all();
  const dismissGlobal = db.prepare(`
    INSERT INTO user_event_state (user_id, event_id, is_read, is_dismissed, updated_at)
    VALUES (?, ?, 1, 1, ?)
    ON CONFLICT(user_id, event_id) DO UPDATE SET is_dismissed = 1, is_read = 1, updated_at = excluded.updated_at
  `);
  for (const row of allGlobalIds) {
    dismissGlobal.run(userId, String(row.id), now);
  }
}

/** Permanently delete all notification rows for a user (DPDP / GDPR right to erasure) */
export function deleteUserNotificationData(userId: string): void {
  try {
    const db = getDb();
    db.prepare(`DELETE FROM user_notifications WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM user_event_state WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM user_notification_prefs WHERE user_id = ?`).run(userId);
  } catch {}
}
