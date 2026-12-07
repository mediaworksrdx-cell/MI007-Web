// ─── Client Cloud Workspace Sync Engine ───────────────────────────────────────
// Automatically hydrates and syncs authenticated user's watchlists, chart
// drawings/templates, saved F&O strategies, and SMC alert rules with SQLite WAL.

'use client';

const SYNC_PREFIXES = [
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

// ─── Per-user isolation on shared browsers ───────────────────────────────────
// localStorage is shared by everyone using the same browser profile. We bind it
// to the *server-verified* user id; when a different user (or a brand-new signup)
// is detected, all prior user data is wiped before that user's cloud data loads.
const OWNER_KEY = 'mi007_workspace_owner_v1';
const PRESERVE_ON_WIPE = new Set([
  OWNER_KEY,
  'mi007_user_account_v1',
  'mi007_user_session',
  'mi007_active_subscription_v1',
  'mi007_whatsapp_phone_v1',
  'mi007_whatsapp_verified_v1',
  'mi007_theme',
  'mi007_active_theme',
  'mi007_active_language',
]);

/** Remove every per-user `mi007_*` key from localStorage & sessionStorage (keeps auth/theme/language unless includeAuth). */
export function wipeLocalUserData(options: { includeAuth?: boolean } = {}): number {
  if (typeof window === 'undefined') return 0;
  const doomed: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('mi007_')) continue;
      if (!options.includeAuth && PRESERVE_ON_WIPE.has(k)) continue;
      if (options.includeAuth && (k === 'mi007_theme' || k === 'mi007_active_theme' || k === 'mi007_active_language')) continue;
      doomed.push(k);
    }
    doomed.forEach((k) => localStorage.removeItem(k));
  } catch {}
  try {
    const doomedSession: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith('mi007_')) doomedSession.push(k);
    }
    doomedSession.forEach((k) => sessionStorage.removeItem(k));
  } catch {}
  lastPushedSnapshot = {};
  return doomed.length;
}

/** Pull user's cloud workspace from SQLite on login/load and hydrate localStorage */
export async function pullCloudWorkspace(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await fetch('/api/v1/user/workspace', { cache: 'no-store' });
    if (!res.ok) return false;
    const data = await res.json();
    if (!data?.success || !data.items || typeof data.items !== 'object') return false;

    const serverUserId = typeof data.userId === 'string' ? data.userId : '';
    if (!serverUserId) return false;
    const owner = localStorage.getItem(OWNER_KEY);
    const isNewOwner = owner !== serverUserId;
    let wiped = 0;
    if (isNewOwner) {
      // Different user / new signup on this browser: never inherit the previous user's data
      wiped = wipeLocalUserData();
      localStorage.setItem(OWNER_KEY, serverUserId);
    }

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
      if (isNewOwner) reloadForUserSwitch();
      return true;
    }

    if (isNewOwner) {
      // Fresh account on this browser: start from defaults; reload so no in-memory state leaks
      if (wiped > 0) reloadForUserSwitch();
      return true;
    }

    // Same user, first-time cloud sync: seed cloud from this user's own local workspace
    const localSnap = snapshotLocalWorkspace();
    if (Object.keys(localSnap).length > 0) {
      await pushCloudWorkspace(true);
    }
    return true;
  } catch {
    return false;
  }
}

function reloadForUserSwitch(): void {
  try {
    window.dispatchEvent(new CustomEvent('mi007_workspace_switched'));
    window.location.reload();
  } catch {}
}

/** Flush pending changes for the current user, then remove all their data from this browser. */
export async function flushAndWipeOnLogout(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem('mi007_config_cloud_sync') !== 'false') {
      await pushCloudWorkspace(false);
    }
  } catch {}
  wipeLocalUserData({ includeAuth: true });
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
