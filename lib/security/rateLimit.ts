import { NextRequest } from 'next/server';
import { getAppDb } from '@/lib/db/sqlite';

interface RateBucket {
  count: number;
  resetAt: number;
}

const stores = new Map<string, Map<string, RateBucket>>();

/**
 * Extracts best-effort client IP for rate limiting behind Nginx on GCP.
 * Strictly trusts Nginx-injected `x-real-ip` first and never trusts client-spoofable
 * `x-vercel-forwarded-for` or `cf-connecting-ip` headers off those platforms.
 */
export function getClientIp(req: NextRequest): string {
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    // Use rightmost entry (set by trusted reverse proxy, not client-prepended spoofed IPs)
    const parts = xff.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return 'unknown';
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const PROTECTED_NAMESPACES = new Set([
  'auth-login',
  'auth-login-acct',
  'auth-register',
  'otp-send',
  'otp-verify',
  'otp-resend',
  'razorpay-order',
  'blog-admin-auth',
]);

function isBypassedIp(namespace: string, key: string): boolean {
  if (PROTECTED_NAMESPACES.has(namespace)) return false;
  const raw = process.env.RATE_LIMIT_BYPASS_IPS?.trim();
  if (!raw) return false;
  const allowed = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (allowed.length === 0) return false;
  // Key may be "<ip>" or "<userId>:<ip>"
  const ip = key.includes(':') ? key.slice(key.lastIndexOf(':') + 1) : key;
  return allowed.includes(ip) || allowed.includes(key);
}

const SHARED_SQLITE_PREFIXES = [
  'auth-',
  'otp-',
  'razorpay-',
  'subscription-',
  'blog-',
  'contact',
  'aarkaai-',
  'alerts-notify',
  'alerts-email-',
  'wa-bot-',
  'whatsapp-otp-',
];

let sqlitePruneCounter = 0;

function shouldUseSharedSqlite(namespace: string): boolean {
  return SHARED_SQLITE_PREFIXES.some((p) => namespace.startsWith(p));
}

function checkSharedSqliteRateLimit(
  namespace: string,
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult | null {
  try {
    const db = getAppDb();
    const now = Date.now();
    const nextResetAt = now + windowMs;

    // Periodically prune expired buckets
    sqlitePruneCounter += 1;
    if (sqlitePruneCounter % 200 === 0) {
      db.prepare(`DELETE FROM rate_limits WHERE reset_at < ?`).run(now);
    }

    // Atomic single-statement fixed-window counter shared across all PM2 cluster workers
    const row = db
      .prepare(
        `INSERT INTO rate_limits (namespace, bucket_key, count, reset_at)
         VALUES (?, ?, 1, ?)
         ON CONFLICT(namespace, bucket_key) DO UPDATE SET
           count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
           reset_at = CASE WHEN rate_limits.reset_at <= ? THEN excluded.reset_at ELSE rate_limits.reset_at END
         RETURNING count, reset_at`
      )
      .get(namespace, key, nextResetAt, now, now) as { count: number; reset_at: number } | undefined;

    if (!row) return null;
    const count = Number(row.count) || 1;
    const resetAt = Number(row.reset_at) || nextResetAt;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));

    if (count > maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds,
    };
  } catch {
    return null;
  }
}

/**
 * Fixed-window rate limiter:
 * - Sensitive namespaces (auth, OTP, payments, trial, AI, alerts, contact) use
 *   atomic SQLite WAL counters shared across all PM2 cluster workers & restarts.
 * - High-frequency market data reads stay in-memory to avoid disk I/O overhead.
 */
export function checkRateLimit(
  namespace: string,
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  if (isBypassedIp(namespace, key)) {
    return {
      allowed: true,
      remaining: maxRequests,
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (shouldUseSharedSqlite(namespace)) {
    const shared = checkSharedSqliteRateLimit(namespace, key, maxRequests, windowMs);
    if (shared) return shared;
  }

  let store = stores.get(namespace);
  if (!store) {
    store = new Map<string, RateBucket>();
    stores.set(namespace, store);
  }

  const now = Date.now();

  // Prune expired buckets occasionally to bound memory
  if (store.size > 5000) {
    for (const [k, v] of store.entries()) {
      if (now > v.resetAt) store.delete(k);
    }
  }

  const entry = store.get(key);
  if (!entry || now > entry.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - entry.count),
    retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
  };
}
