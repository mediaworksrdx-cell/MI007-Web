// ─── Client Cloud Workspace Sync Engine ───────────────────────────────────────
// Automatically hydrates and syncs authenticated user's watchlists, chart
// drawings/templates, saved F&O strategies, and SMC alert rules with SQLite WAL.

'use client';

const SYNC_PREFIXES = [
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
  'mi007_theme',
  'mi007_active_theme',
  'mi007_active_language',
];

const BLOCKED = new Set(['mi007_blog_session', 'mi007_user_account', 'mi007_session']);

function isSyncKey(key: string): boolean {
  if (!key || BLOCKED.has(key)) return false;
  return SYNC_PREFIXES.some((p) => key.startsWith(p));
}

function snapshotLocalWorkspace(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const snap: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !isSyncKey(k)) continue;
      const v = localStorage.getItem(k);
      if (v !== null && v.length <= 262_144) {
        snap[k] = v;
      }
    }
  } catch {}
  return snap;
}

let lastPushedSnapshot: Record<string, string> = {};
let syncInFlight = false;

/** Pull user's cloud workspace from SQLite on login/load and hydrate localStorage */
export async function pullCloudWorkspace(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await fetch('/api/v1/user/workspace', { cache: 'no-store' });
    if (!res.ok) return false;
    const data = await res.json();
    if (!data?.success || !data.items || typeof data.items !== 'object') return false;

    const cloudItems = data.items as Record<string, string>;
    const cloudKeys = Object.keys(cloudItems);

    if (cloudKeys.length > 0) {
      // Hydrate cloud state into localStorage for cross-device continuity
      for (const [k, v] of Object.entries(cloudItems)) {
        if (!isSyncKey(k)) continue;
        try {
          if (localStorage.getItem(k) !== v) {
            localStorage.setItem(k, v);
            if (k === 'mi007_active_theme') {
              window.dispatchEvent(new CustomEvent('mi007_theme_hydrated', { detail: { theme: v } }));
            } else if (k === 'mi007_active_language') {
              window.dispatchEvent(new CustomEvent('mi007_language_hydrated', { detail: { language: v } }));
            }
          }
        } catch {}
      }
      lastPushedSnapshot = snapshotLocalWorkspace();
      return true;
    }

    // First-time cloud sync for this user: seed cloud from existing local workspace
    const localSnap = snapshotLocalWorkspace();
    if (Object.keys(localSnap).length > 0) {
      await pushCloudWorkspace(true);
    }
    return true;
  } catch {
    return false;
  }
}

/** Push only changed workspace keys to SQLite */
export async function pushCloudWorkspace(forceAll = false): Promise<void> {
  if (typeof window === 'undefined' || syncInFlight) return;
  const current = snapshotLocalWorkspace();
  const delta: Record<string, string | null> = {};

  if (forceAll) {
    Object.assign(delta, current);
  } else {
    for (const [k, v] of Object.entries(current)) {
      if (lastPushedSnapshot[k] !== v) {
        delta[k] = v;
      }
    }
    for (const k of Object.keys(lastPushedSnapshot)) {
      if (!(k in current)) {
        delta[k] = null;
      }
    }
  }

  if (Object.keys(delta).length === 0) return;

  syncInFlight = true;
  try {
    const res = await fetch('/api/v1/user/workspace', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: delta }),
      keepalive: true,
    });
    if (res.ok) {
      lastPushedSnapshot = current;
    }
  } catch {
    // Retry on next cycle
  } finally {
    syncInFlight = false;
  }
}

export function resetCloudSyncSnapshot(): void {
  lastPushedSnapshot = {};
}
