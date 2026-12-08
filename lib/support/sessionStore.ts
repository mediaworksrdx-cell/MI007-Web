import crypto from 'crypto';
import { loadPersistentConversationById, upsertPersistentConversation } from './memoryStore';
import type { SupportMessage, SupportSessionState } from './types';

const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours
const MAX_MESSAGES_PER_SESSION = 30;
const KEY_PREFIX = 'mi007:support:session:';

// In-memory fallback for local dev when Redis env vars are not configured
const MEMORY_STORE = new Map<string, { state: SupportSessionState; expiresAt: number }>();

function getRedisRestConfig(): { url: string; token: string } | null {
  const url = process.env.REDIS_REST_URL?.trim();
  const token = process.env.REDIS_REST_TOKEN?.trim();
  if (url && token) return { url: url.replace(/\/+$/, ''), token };
  return null;
}

function pruneMemoryStore(): void {
  if (MEMORY_STORE.size < 500) return;
  const now = Date.now();
  for (const [k, v] of MEMORY_STORE.entries()) {
    if (now >= v.expiresAt) MEMORY_STORE.delete(k);
  }
}

export function createSupportSessionId(): string {
  return `sup_${crypto.randomBytes(12).toString('hex')}`;
}

export async function getSupportSession(sessionId: string): Promise<SupportSessionState | null> {
  if (!sessionId || !/^sup_[a-f0-9]{12,48}$/i.test(sessionId)) return null;
  const key = `${KEY_PREFIX}${sessionId}`;

  const redis = getRedisRestConfig();
  if (redis) {
    try {
      const res = await fetch(`${redis.url}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${redis.token}` },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const payload = (await res.json()) as { result?: string | null };
        if (payload.result) {
          return JSON.parse(payload.result) as SupportSessionState;
        }
        return null;
      }
    } catch {
      // Fall through to memory store if Redis is temporarily unavailable
    }
  }

  const entry = MEMORY_STORE.get(key);
  if (entry) {
    if (Date.now() < entry.expiresAt) {
      return entry.state;
    }
    MEMORY_STORE.delete(key);
  }

  // Fallback to permanent DB conversation store (survives Redis TTL & restarts for signed-in users)
  return loadPersistentConversationById(sessionId);
}

export async function saveSupportSession(state: SupportSessionState): Promise<void> {
  const trimmed: SupportSessionState = {
    ...state,
    updatedAt: new Date().toISOString(),
    messages: state.messages.slice(-MAX_MESSAGES_PER_SESSION),
  };

  // Permanently persist authenticated user conversations keyed by persistent userId
  if (trimmed.userId) {
    upsertPersistentConversation(trimmed);
  }

  const key = `${KEY_PREFIX}${trimmed.sessionId}`;
  const serialized = JSON.stringify(trimmed);

  const redis = getRedisRestConfig();
  if (redis) {
    try {
      await fetch(`${redis.url}/set/${encodeURIComponent(key)}?EX=${SESSION_TTL_SECONDS}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: serialized,
        signal: AbortSignal.timeout(4000),
      });
      return;
    } catch {
      // Graceful degradation to memory store
    }
  }

  pruneMemoryStore();
  MEMORY_STORE.set(key, {
    state: trimmed,
    expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
  });
}

export function appendSessionMessage(
  session: SupportSessionState,
  msg: Omit<SupportMessage, 'id' | 'createdAt'>
): SupportMessage {
  const full: SupportMessage = {
    ...msg,
    id: `msg_${crypto.randomBytes(8).toString('hex')}`,
    createdAt: new Date().toISOString(),
  };
  session.messages.push(full);
  return full;
}
