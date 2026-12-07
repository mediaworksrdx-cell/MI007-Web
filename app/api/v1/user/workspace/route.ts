// ─── Per-User Cloud Workspace Sync API (SQLite WAL) ───────────────────────────
// Syncs each user's watchlists, chart drawings/templates, saved F&O strategies,
// and SMC alert rules across devices, strictly isolated by authenticated user.id.

import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import { getAppDb } from '@/lib/db/sqlite';

export const dynamic = 'force-dynamic';

const ALLOWED_KEY_PREFIXES = [
  'mi007_dashboard_',
  'mi007_smc_alert_',
  'mi007_config_',
  'mi007_orderflow_',
  'mi007_trend_fibo_',
  'mi007_chart_',
  'mi007_drawings_',
  'mi007_terminal_',
  'mi007_indices_',
  'mi007_watchlist_',
  'mi007_crypto',
  'mi007_commodities',
  'mi007_forex',
  'mi007_fno_',
  'mi007_portfolio_',
  'mi007_screener_',
  'mi007_active_template_id',
  'mi007_active_indicators',
  'mi007_indicator_configs',
  'mi007_institutional_strategy_enabled',
  'mi007_market',
  'mi007_theme',
  'mi007_active_theme',
  'mi007_active_language',
];

const BLOCKED_KEYS = new Set([
  'mi007_blog_session',
  'mi007_user_account',
  'mi007_session',
]);

function isAllowedWorkspaceKey(key: string): boolean {
  if (!key || key.length > 120 || BLOCKED_KEYS.has(key)) return false;
  return ALLOWED_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

export async function GET(request: NextRequest) {
  try {
    const user = getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const db = getAppDb();
    const rows = db
      .prepare(`SELECT storage_key, value_json, updated_at FROM user_workspace WHERE user_id = ?`)
      .all(user.id);

    const items: Record<string, string> = {};
    let latestUpdatedAt = 0;
    for (const r of rows) {
      const k = String(r.storage_key);
      if (!isAllowedWorkspaceKey(k)) continue;
      items[k] = String(r.value_json);
      const ts = Number(r.updated_at) || 0;
      if (ts > latestUpdatedAt) latestUpdatedAt = ts;
    }

    return NextResponse.json(
      {
        success: true,
        userId: user.id,
        count: Object.keys(items).length,
        updatedAt: latestUpdatedAt,
        items,
      },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err) {
    console.error('[api]', err);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const user = getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const items = body?.items;
    if (!items || typeof items !== 'object' || Array.isArray(items)) {
      return NextResponse.json({ success: false, error: 'Invalid items payload' }, { status: 400 });
    }

    const entries = Object.entries(items as Record<string, unknown>).slice(0, 120);
    const db = getAppDb();
    const now = Date.now();
    let savedCount = 0;

    db.exec('BEGIN IMMEDIATE');
    try {
      const upsert = db.prepare(`
        INSERT INTO user_workspace (user_id, storage_key, value_json, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id, storage_key) DO UPDATE SET
          value_json = excluded.value_json,
          updated_at = excluded.updated_at
      `);
      const del = db.prepare(`DELETE FROM user_workspace WHERE user_id = ? AND storage_key = ?`);

      for (const [key, rawVal] of entries) {
        if (!isAllowedWorkspaceKey(key)) continue;
        if (rawVal === null) {
          del.run(user.id, key);
          savedCount++;
        } else if (typeof rawVal === 'string' && rawVal.length <= 262_144) {
          upsert.run(user.id, key, rawVal, now);
          savedCount++;
        }
      }

      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {}
      throw err;
    }

    return NextResponse.json(
      { success: true, savedCount, updatedAt: now },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err) {
    console.error('[api]', err);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
