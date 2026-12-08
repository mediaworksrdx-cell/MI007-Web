import { getAppDb } from '@/lib/db/sqlite';
import { redactPii } from './telemetry';
import type { SupportIntent, SupportMessage, SupportSessionState } from './types';

let memoryTablesReady = false;

function ensureMemoryTables(): void {
  if (memoryTablesReady) return;
  const db = getAppDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS support_conversations (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT 'MI007 Support Chat',
      messages_json TEXT NOT NULL DEFAULT '[]',
      unresolved_turns INTEGER NOT NULL DEFAULT 0,
      escalated INTEGER NOT NULL DEFAULT 0,
      last_intent TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_conv_uid ON support_conversations(user_id, updated_at);

    CREATE TABLE IF NOT EXISTS support_user_memory (
      user_id TEXT NOT NULL,
      memory_key TEXT NOT NULL,
      memory_value TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'CONTEXT',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, memory_key)
    );
    CREATE INDEX IF NOT EXISTS idx_support_mem_uid ON support_user_memory(user_id, updated_at);
  `);
  memoryTablesReady = true;
}

export interface UserMemoryEntry {
  key: string;
  value: string;
  category: string;
  updatedAt: string;
}

function rowToSessionState(row: Record<string, unknown>): SupportSessionState {
  let messages: SupportMessage[] = [];
  try {
    const parsed = JSON.parse(String(row.messages_json || '[]'));
    if (Array.isArray(parsed)) messages = parsed as SupportMessage[];
  } catch {
    messages = [];
  }
  return {
    sessionId: String(row.session_id),
    userId: String(row.user_id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    messages,
    unresolvedTurns: Number(row.unresolved_turns || 0),
    escalated: Number(row.escalated || 0) === 1,
    lastIntent: row.last_intent ? (String(row.last_intent) as SupportIntent) : undefined,
  };
}

/**
 * Persists an authenticated user's conversation permanently in DB (keyed by persistent userId).
 * Guest sessions (userId === null) remain ephemeral in Redis/memory only.
 */
export function upsertPersistentConversation(session: SupportSessionState): void {
  if (!session.userId) return;
  try {
    ensureMemoryTables();
    const db = getAppDb();
    const firstUserMsg = session.messages.find((m) => m.role === 'user')?.content || 'MI007 Support Chat';
    const title = redactPii(firstUserMsg).slice(0, 100);

    db.prepare(
      `INSERT INTO support_conversations
        (session_id, user_id, title, messages_json, unresolved_turns, escalated, last_intent, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET
        title = excluded.title,
        messages_json = excluded.messages_json,
        unresolved_turns = excluded.unresolved_turns,
        escalated = excluded.escalated,
        last_intent = excluded.last_intent,
        updated_at = excluded.updated_at`
    ).run(
      session.sessionId,
      session.userId,
      title,
      JSON.stringify(session.messages.slice(-40)),
      session.unresolvedTurns,
      session.escalated ? 1 : 0,
      session.lastIntent || null,
      session.createdAt,
      session.updatedAt
    );
  } catch {
    // Non-fatal: Redis/memory session still serves current request
  }
}

export function loadPersistentConversationById(sessionId: string): SupportSessionState | null {
  try {
    ensureMemoryTables();
    const row = getAppDb()
      .prepare(`SELECT * FROM support_conversations WHERE session_id = ? LIMIT 1`)
      .get(sessionId);
    return row ? rowToSessionState(row) : null;
  } catch {
    return null;
  }
}

export function getLatestUserConversation(userId: string): SupportSessionState | null {
  try {
    ensureMemoryTables();
    const row = getAppDb()
      .prepare(
        `SELECT * FROM support_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1`
      )
      .get(userId);
    return row ? rowToSessionState(row) : null;
  } catch {
    return null;
  }
}

export function listUserConversations(
  userId: string,
  limit = 10
): Array<{ sessionId: string; title: string; escalated: boolean; updatedAt: string; messageCount: number }> {
  try {
    ensureMemoryTables();
    const rows = getAppDb()
      .prepare(
        `SELECT session_id, title, escalated, updated_at, messages_json
         FROM support_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?`
      )
      .all(userId, Math.min(Math.max(limit, 1), 25));

    return rows.map((r) => {
      let count = 0;
      try {
        const arr = JSON.parse(String(r.messages_json || '[]'));
        if (Array.isArray(arr)) count = arr.length;
      } catch {}
      return {
        sessionId: String(r.session_id),
        title: String(r.title || 'MI007 Support Chat'),
        escalated: Number(r.escalated || 0) === 1,
        updatedAt: String(r.updated_at),
        messageCount: count,
      };
    });
  } catch {
    return [];
  }
}

export function upsertUserMemoryEntry(
  userId: string,
  key: string,
  value: string,
  category = 'CONTEXT'
): void {
  if (!userId || !key || !value.trim()) return;
  try {
    ensureMemoryTables();
    const now = new Date().toISOString();
    getAppDb()
      .prepare(
        `INSERT INTO support_user_memory (user_id, memory_key, memory_value, category, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id, memory_key) DO UPDATE SET
          memory_value = excluded.memory_value,
          category = excluded.category,
          updated_at = excluded.updated_at`
      )
      .run(userId, key.slice(0, 64), redactPii(value).slice(0, 400), category.slice(0, 32), now);
  } catch {
    // Non-fatal
  }
}

export function getUserLongTermMemory(userId: string): UserMemoryEntry[] {
  if (!userId) return [];
  try {
    ensureMemoryTables();
    const rows = getAppDb()
      .prepare(
        `SELECT memory_key, memory_value, category, updated_at
         FROM support_user_memory WHERE user_id = ? ORDER BY updated_at DESC LIMIT 12`
      )
      .all(userId);
    return rows.map((r) => ({
      key: String(r.memory_key),
      value: String(r.memory_value),
      category: String(r.category),
      updatedAt: String(r.updated_at),
    }));
  } catch {
    return [];
  }
}

const MARKET_DETECTORS: Array<{ label: string; rx: RegExp }> = [
  { label: 'India (NSE/BSE)', rx: /\b(nse|bse|nifty|banknifty|sensex|f&o|fno|zerodha)\b/i },
  { label: 'US Equities', rx: /\b(nasdaq|spx|s&p|nyse|us\s+stocks?|nvda|aapl|tsla|spy|qqq)\b/i },
  { label: 'Crypto', rx: /\b(crypto|btc|bitcoin|eth|ethereum|binance)\b/i },
  { label: 'Forex', rx: /\b(forex|eurusd|gbpusd|usdjpy|usdinr|xauusd)\b/i },
  { label: 'UAE', rx: /\b(uae|dfm|adx|dfmgi|adxgi)\b/i },
];

/**
 * Extracts safe, non-sensitive long-term memory facts from a turn and stores them under userId.
 */
export function updateLongTermUserMemoryFromTurn(params: {
  userId: string | null;
  query: string;
  intent: SupportIntent;
  ticketNumber?: string | null;
}): void {
  if (!params.userId) return;
  const { userId, query, intent, ticketNumber } = params;

  // 1. Detect market focus preferences
  const detectedMarkets = MARKET_DETECTORS.filter((m) => m.rx.test(query)).map((m) => m.label);
  if (detectedMarkets.length > 0) {
    const existing = getUserLongTermMemory(userId).find((e) => e.key === 'preferred_markets');
    const merged = Array.from(
      new Set([...(existing ? existing.value.split(', ').filter(Boolean) : []), ...detectedMarkets])
    ).slice(0, 5);
    upsertUserMemoryEntry(userId, 'preferred_markets', merged.join(', '), 'PREFERENCE');
  }

  // 2. Track last active support topic
  if (intent !== 'SENSITIVE_ACTION_BLOCKED') {
    upsertUserMemoryEntry(userId, 'last_support_topic', `${intent}: ${query.slice(0, 140)}`, 'HISTORY');
  }

  // 3. Track latest ticket reference for quick cross-session recall
  if (ticketNumber) {
    upsertUserMemoryEntry(userId, 'last_ticket_number', ticketNumber, 'TICKET');
  }
}

export function formatUserMemoryForPrompt(entries: UserMemoryEntry[]): string {
  if (entries.length === 0) return '';
  return entries.map((e) => `- ${e.key}: ${e.value}`).join('\n');
}
