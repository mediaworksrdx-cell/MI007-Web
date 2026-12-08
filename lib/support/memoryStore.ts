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

    -- Tier 1 (PROFILE) & Tier 2 (FACT / DECISION)
    CREATE TABLE IF NOT EXISTS support_user_memory (
      user_id TEXT NOT NULL,
      memory_key TEXT NOT NULL,
      memory_value TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'FACT',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, memory_key)
    );
    CREATE INDEX IF NOT EXISTS idx_support_mem_uid ON support_user_memory(user_id, updated_at);

    -- Tier 3: Daily Memory Logs (date-bucketed YYYY-MM-DD recent chats & activity)
    CREATE TABLE IF NOT EXISTS support_daily_memory (
      user_id TEXT NOT NULL,
      memory_date TEXT NOT NULL,
      entries_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, memory_date)
    );
    CREATE INDEX IF NOT EXISTS idx_support_daily_uid ON support_daily_memory(user_id, memory_date);
  `);
  memoryTablesReady = true;
}

export type MemoryCategory = 'PROFILE' | 'FACT' | 'DECISION' | 'ONGOING';

export interface UserMemoryEntry {
  key: string;
  value: string;
  category: MemoryCategory | string;
  updatedAt: string;
}

export interface DailyMemoryItem {
  time: string;
  intent: string;
  summary: string;
  tools?: string[];
  ticketNumber?: string;
}

export interface DailyMemoryLog {
  date: string;
  entries: DailyMemoryItem[];
  updatedAt: string;
}

export interface ThreeTierUserMemory {
  profile: UserMemoryEntry[];
  longTerm: UserMemoryEntry[];
  dailyLogs: DailyMemoryLog[];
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
  category: MemoryCategory = 'FACT'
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
      .run(userId, key.slice(0, 64), redactPii(value).slice(0, 400), category, now);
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
         FROM support_user_memory WHERE user_id = ? ORDER BY updated_at DESC LIMIT 20`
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

/**
 * Tier 3: Appends a compact, PII-redacted activity entry to today's daily memory log (YYYY-MM-DD).
 */
export function appendDailyMemoryEntry(
  userId: string,
  item: Omit<DailyMemoryItem, 'time'>,
  dateOverride?: string
): void {
  if (!userId) return;
  try {
    ensureMemoryTables();
    const db = getAppDb();
    const now = new Date();
    const memoryDate = dateOverride || now.toISOString().slice(0, 10);
    const time = now.toISOString().slice(11, 16) + 'Z';

    const existingRow = db
      .prepare(`SELECT entries_json FROM support_daily_memory WHERE user_id = ? AND memory_date = ? LIMIT 1`)
      .get(userId, memoryDate);

    let entries: DailyMemoryItem[] = [];
    if (existingRow?.entries_json) {
      try {
        const parsed = JSON.parse(String(existingRow.entries_json));
        if (Array.isArray(parsed)) entries = parsed as DailyMemoryItem[];
      } catch {}
    }

    entries.push({
      time,
      intent: item.intent,
      summary: redactPii(item.summary).slice(0, 180),
      tools: item.tools && item.tools.length > 0 ? item.tools : undefined,
      ticketNumber: item.ticketNumber,
    });

    // Keep last 15 compact activities per day
    const trimmed = entries.slice(-15);
    const nowIso = now.toISOString();

    db.prepare(
      `INSERT INTO support_daily_memory (user_id, memory_date, entries_json, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, memory_date) DO UPDATE SET
        entries_json = excluded.entries_json,
        updated_at = excluded.updated_at`
    ).run(userId, memoryDate, JSON.stringify(trimmed), nowIso);
  } catch {
    // Non-fatal
  }
}

export function getRecentDailyMemoryLogs(userId: string, daysLimit = 7): DailyMemoryLog[] {
  if (!userId) return [];
  try {
    ensureMemoryTables();
    const rows = getAppDb()
      .prepare(
        `SELECT memory_date, entries_json, updated_at
         FROM support_daily_memory WHERE user_id = ? ORDER BY memory_date DESC LIMIT ?`
      )
      .all(userId, Math.min(Math.max(daysLimit, 1), 14));

    return rows.map((r) => {
      let entries: DailyMemoryItem[] = [];
      try {
        const parsed = JSON.parse(String(r.entries_json || '[]'));
        if (Array.isArray(parsed)) entries = parsed as DailyMemoryItem[];
      } catch {}
      return {
        date: String(r.memory_date),
        entries,
        updatedAt: String(r.updated_at),
      };
    });
  } catch {
    return [];
  }
}

/**
 * Loads all 3 memory tiers for an authenticated user:
 * 1. User Profile (Preferences + Ongoing items)
 * 2. Long-Term Memory (Durable Facts + Decisions)
 * 3. Daily Memory Logs (Recent date-bucketed chats & activity)
 */
export function getThreeTierUserMemory(userId: string): ThreeTierUserMemory {
  const all = getUserLongTermMemory(userId);
  const profile = all.filter((e) => e.category === 'PROFILE' || e.category === 'ONGOING');
  const longTerm = all.filter((e) => e.category === 'FACT' || e.category === 'DECISION');
  const dailyLogs = getRecentDailyMemoryLogs(userId, 5);
  return { profile, longTerm, dailyLogs };
}

const MARKET_DETECTORS: Array<{ label: string; rx: RegExp }> = [
  { label: 'India (NSE/BSE)', rx: /\b(nse|bse|nifty|banknifty|sensex|f&o|fno|zerodha)\b/i },
  { label: 'US Equities', rx: /\b(nasdaq|spx|s&p|nyse|us\s+stocks?|nvda|aapl|tsla|spy|qqq)\b/i },
  { label: 'Crypto', rx: /\b(crypto|btc|bitcoin|eth|ethereum|binance)\b/i },
  { label: 'Forex', rx: /\b(forex|eurusd|gbpusd|usdjpy|usdinr|xauusd)\b/i },
  { label: 'UAE', rx: /\b(uae|dfm|adx|dfmgi|adxgi)\b/i },
];

const ALERT_CHANNEL_DETECTORS: Array<{ label: string; rx: RegExp }> = [
  { label: 'WhatsApp', rx: /\bwhatsapp\b/i },
  { label: 'Email', rx: /\bemail\b/i },
  { label: 'Browser Notifications', rx: /\bbrowser\s+notification/i },
];

/**
 * Updates all 3 memory tiers after each authenticated support turn.
 */
export function updateLongTermUserMemoryFromTurn(params: {
  userId: string | null;
  query: string;
  intent: SupportIntent;
  ticketNumber?: string | null;
  toolsUsed?: string[];
  escalated?: boolean;
}): void {
  if (!params.userId) return;
  const { userId, query, intent, ticketNumber, toolsUsed, escalated } = params;
  const existing = getUserLongTermMemory(userId);

  // ── Tier 1: User Profile (Preferences + Ongoing Items) ──
  const detectedMarkets = MARKET_DETECTORS.filter((m) => m.rx.test(query)).map((m) => m.label);
  if (detectedMarkets.length > 0) {
    const prev = existing.find((e) => e.key === 'preferred_markets');
    const merged = Array.from(
      new Set([...(prev ? prev.value.split(', ').filter(Boolean) : []), ...detectedMarkets])
    ).slice(0, 5);
    upsertUserMemoryEntry(userId, 'preferred_markets', merged.join(', '), 'PROFILE');
  }

  const detectedChannels = ALERT_CHANNEL_DETECTORS.filter((c) => c.rx.test(query)).map((c) => c.label);
  if (detectedChannels.length > 0) {
    const prev = existing.find((e) => e.key === 'preferred_alert_channels');
    const merged = Array.from(
      new Set([...(prev ? prev.value.split(', ').filter(Boolean) : []), ...detectedChannels])
    ).slice(0, 3);
    upsertUserMemoryEntry(userId, 'preferred_alert_channels', merged.join(', '), 'PROFILE');
  }

  if (ticketNumber) {
    upsertUserMemoryEntry(userId, 'ongoing_ticket', ticketNumber, 'ONGOING');
  }

  // ── Tier 2: Long-Term Memory (Facts & Decisions) ──
  if (/\b(mi-?007|smc|volume\s+profile|order\s+block|fvg|trend\s+fib)\b/i.test(query)) {
    upsertUserMemoryEntry(userId, 'uses_mi007_smc_charting', 'Active user of MI-007 SMC / Volume Profile charting', 'FACT');
  }
  if (intent === 'TECHNICAL_DIAGNOSTICS') {
    upsertUserMemoryEntry(userId, 'last_technical_issue', query.slice(0, 160), 'FACT');
  }
  if (escalated) {
    upsertUserMemoryEntry(
      userId,
      'last_escalation_decision',
      `Transferred to Human Support (${intent}${ticketNumber ? ` • ${ticketNumber}` : ''})`,
      'DECISION'
    );
  }

  // ── Tier 3: Daily Memory Log (Recent Chats & Activity by YYYY-MM-DD) ──
  appendDailyMemoryEntry(userId, {
    intent,
    summary: query,
    tools: toolsUsed,
    ticketNumber: ticketNumber || undefined,
  });
}

/**
 * Formats all 3 memory tiers compactly for injection into AARKA AI's context window.
 */
export function formatThreeTierMemoryForPrompt(memory: ThreeTierUserMemory): string {
  const blocks: string[] = [];

  if (memory.profile.length > 0) {
    blocks.push(
      '1. USER PROFILE (Preferences & Ongoing):\n' +
        memory.profile.map((e) => `- ${e.key}: ${e.value}`).join('\n')
    );
  }

  if (memory.longTerm.length > 0) {
    blocks.push(
      '2. LONG-TERM MEMORY (Facts & Decisions):\n' +
        memory.longTerm.slice(0, 6).map((e) => `- [${e.category}] ${e.key}: ${e.value}`).join('\n')
    );
  }

  if (memory.dailyLogs.length > 0) {
    const dailyLines = memory.dailyLogs.slice(0, 3).map((day) => {
      const recentItems = day.entries
        .slice(-3)
        .map((it) => `${it.time} (${it.intent}): ${it.summary}${it.ticketNumber ? ` [${it.ticketNumber}]` : ''}`)
        .join(' | ');
      return `- ${day.date}: ${recentItems}`;
    });
    blocks.push('3. DAILY MEMORY LOGS (Recent Activity):\n' + dailyLines.join('\n'));
  }

  return blocks.join('\n\n');
}
