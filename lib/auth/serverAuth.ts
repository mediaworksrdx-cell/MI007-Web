import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { getAppDb } from '@/lib/db/sqlite';

export interface StoredUserRecord {
  id: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  phone: string;
  phoneVerified: boolean;
  role: string;
  deskId: string;
  passwordHash?: string; // scrypt "salt:derivedKeyHex"
  oauthSub?: string; // e.g. "google:<sub_id>"
  createdAt: string;
}

export interface PublicUserProfile {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  phone: string;
  phoneVerified: boolean;
  role: string;
  deskId: string;
  createdAt: string;
}

export const SESSION_COOKIE_NAME = 'mi007_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

// Ephemeral fallback avoids any hardcoded predictable secret if SESSION_SECRET is unset
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

let warnedMissingSecret = false;

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (secret && secret.length >= 32) return secret;
  // In production a missing/weak secret would silently log everyone out on restart and
  // break multi-instance sessions — refuse to issue/verify sessions instead.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must be set (>= 32 chars) in production');
  }
  if (!warnedMissingSecret) {
    warnedMissingSecret = true;
    console.warn('[auth] SESSION_SECRET unset/weak — using ephemeral dev secret');
  }
  return secret || EPHEMERAL_FALLBACK_SECRET;
}

function scryptAsync(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt)).toString('hex');
  return `${salt}:${derived}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = await scryptAsync(password, salt);
    const expected = Buffer.from(keyHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function toPublicUser(record: StoredUserRecord): PublicUserProfile {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    emailVerified: Boolean(record.emailVerified),
    phone: record.phone,
    phoneVerified: record.phoneVerified,
    role: record.role,
    deskId: record.deskId,
    createdAt: record.createdAt,
  };
}

// ── Production SQLite WAL User Store (auto-migrates legacy data/users.json) ──
const LEGACY_USERS_FILE_PATH = path.join(process.cwd(), 'data', 'users.json');
let usersMigrated = false;

function normalizePhoneDigits(phone: string): string {
  return (phone || '').replace(/[\s+()\-]/g, '');
}

function rowToUserRecord(row: Record<string, unknown>): StoredUserRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    emailVerified: Number(row.email_verified) === 1,
    phone: String(row.phone || ''),
    phoneVerified: Number(row.phone_verified) === 1,
    role: String(row.role || 'TRADER'),
    deskId: String(row.desk_id || ''),
    passwordHash: row.password_hash ? String(row.password_hash) : undefined,
    oauthSub: row.oauth_sub ? String(row.oauth_sub) : undefined,
    createdAt: String(row.created_at),
  };
}

function ensureUsersMigrated(): void {
  if (usersMigrated) return;
  usersMigrated = true;
  try {
    const db = getAppDb();
    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get();
    if (Number(countRow?.cnt || 0) > 0) return;

    if (!fs.existsSync(LEGACY_USERS_FILE_PATH)) return;
    const raw = fs.readFileSync(LEGACY_USERS_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return;

    const insert = db.prepare(`
      INSERT OR IGNORE INTO users
        (id, name, email, email_lower, email_verified, phone, phone_digits, phone_verified, role, desk_id, password_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const nowIso = new Date().toISOString();
    for (const u of parsed as StoredUserRecord[]) {
      if (!u?.id || !u?.email) continue;
      insert.run(
        u.id,
        u.name || 'Trader',
        u.email,
        u.email.trim().toLowerCase(),
        u.emailVerified ? 1 : 0,
        u.phone || '',
        normalizePhoneDigits(u.phone || ''),
        u.phoneVerified ? 1 : 0,
        u.role || 'TRADER',
        u.deskId || '',
        u.passwordHash || null,
        u.createdAt || nowIso,
        nowIso
      );
    }
  } catch (err) {
    console.warn('[serverAuth] Legacy users.json migration warning:', err);
  }
}

export function findUserByEmail(email: string): StoredUserRecord | undefined {
  ensureUsersMigrated();
  const normalized = email.trim().toLowerCase();
  if (!normalized) return undefined;
  const row = getAppDb().prepare(`SELECT * FROM users WHERE email_lower = ? LIMIT 1`).get(normalized);
  return row ? rowToUserRecord(row) : undefined;
}

export function findUserByPhone(phone: string): StoredUserRecord | undefined {
  ensureUsersMigrated();
  const digits = normalizePhoneDigits(phone);
  if (!digits) return undefined;
  const row = getAppDb().prepare(`SELECT * FROM users WHERE phone_digits = ? LIMIT 1`).get(digits);
  return row ? rowToUserRecord(row) : undefined;
}

/** The only phone lookup that may be used to sign someone in. */
export function findUserByVerifiedPhone(phone: string): StoredUserRecord | undefined {
  ensureUsersMigrated();
  const digits = normalizePhoneDigits(phone);
  if (!digits) return undefined;
  const row = getAppDb()
    .prepare(`SELECT * FROM users WHERE phone_digits = ? AND phone_verified = 1 ORDER BY created_at LIMIT 1`)
    .get(digits);
  return row ? rowToUserRecord(row) : undefined;
}

/** Call once someone has proved they own `phone`: drops it from accounts that only typed it in. */
export function releaseUnverifiedPhoneClaims(phone: string): void {
  ensureUsersMigrated();
  const digits = normalizePhoneDigits(phone);
  if (!digits) return;
  const db = getAppDb();
  const rows = db.prepare(`SELECT id FROM users WHERE phone_digits = ? AND phone_verified = 0`).all(digits);
  db.prepare(`UPDATE users SET phone = '', phone_digits = '' WHERE phone_digits = ? AND phone_verified = 0`).run(digits);
  for (const r of rows) invalidateAuthCacheForUser(String(r.id));
}

/**
 * For an account whose email was never verified, when the email's real owner arrives:
 * remove every way in that the creator chose (password, phone, sessions).
 */
export function claimUnverifiedEmailAccount(userId: string, verifiedName?: string): StoredUserRecord {
  revokeAllUserSessions(userId);
  const cleanName = (verifiedName || '').trim().slice(0, 80);
  if (cleanName) {
    getAppDb()
      .prepare(
        `UPDATE users SET name = ?, email_verified = 1, password_hash = NULL, phone = '', phone_digits = '',
         phone_verified = 0, updated_at = ? WHERE id = ?`
      )
      .run(cleanName, new Date().toISOString(), userId);
  } else {
    getAppDb()
      .prepare(
        `UPDATE users SET email_verified = 1, password_hash = NULL, phone = '', phone_digits = '',
         phone_verified = 0, updated_at = ? WHERE id = ?`
      )
      .run(new Date().toISOString(), userId);
  }
  invalidateAuthCacheForUser(userId);
  return findUserById(userId)!;
}

export function findUserById(id: string): StoredUserRecord | undefined {
  ensureUsersMigrated();
  if (!id) return undefined;
  const row = getAppDb().prepare(`SELECT * FROM users WHERE id = ? LIMIT 1`).get(id);
  return row ? rowToUserRecord(row) : undefined;
}

export function upsertUser(record: StoredUserRecord): StoredUserRecord {
  ensureUsersMigrated();
  const db = getAppDb();
  const emailLower = record.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();

  // Match by id or email only. A shared phone number is not proof that two records are the same person.
  const existing = findUserById(record.id) || findUserByEmail(emailLower);

  const unifiedId = existing ? existing.id : record.id;
  const merged: StoredUserRecord = {
    id: unifiedId,
    name: record.name || existing?.name || 'Trader',
    email: record.email || existing?.email || '',
    emailVerified: Boolean(record.emailVerified ?? existing?.emailVerified),
    phone: record.phone || existing?.phone || '',
    phoneVerified: Boolean(record.phoneVerified || existing?.phoneVerified),
    role: record.role || existing?.role || 'TRADER',
    deskId: record.deskId || existing?.deskId || '',
    passwordHash: record.passwordHash ?? existing?.passwordHash,
    oauthSub: record.oauthSub || existing?.oauthSub,
    createdAt: existing?.createdAt || record.createdAt || nowIso,
  };

  db.prepare(`
    INSERT INTO users
      (id, name, email, email_lower, email_verified, phone, phone_digits, phone_verified, role, desk_id, password_hash, oauth_sub, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      email = excluded.email,
      email_lower = excluded.email_lower,
      email_verified = excluded.email_verified,
      phone = excluded.phone,
      phone_digits = excluded.phone_digits,
      phone_verified = excluded.phone_verified,
      role = excluded.role,
      desk_id = excluded.desk_id,
      password_hash = excluded.password_hash,
      oauth_sub = excluded.oauth_sub,
      updated_at = excluded.updated_at
  `).run(
    merged.id,
    merged.name,
    merged.email,
    merged.email.trim().toLowerCase(),
    merged.emailVerified ? 1 : 0,
    merged.phone,
    normalizePhoneDigits(merged.phone),
    merged.phoneVerified ? 1 : 0,
    merged.role,
    merged.deskId,
    merged.passwordHash || null,
    merged.oauthSub || '',
    merged.createdAt,
    nowIso
  );

  invalidateAuthCacheForUser(merged.id);
  return merged;
}

// ── Signed Session Tokens (HMAC-SHA256) + Persistent SQLite Revocation List ──
// Short 5s per-token in-memory cache eliminates 3 synchronous SQLite reads per
// authenticated API request under high concurrency while preserving immediate
// invalidation on logout, revoke-all, and profile updates.
const AUTH_USER_CACHE = new Map<string, { user: StoredUserRecord | null; userId: string; expiresAt: number }>();
const AUTH_USER_CACHE_TTL_MS = 5_000;

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function invalidateAuthCacheForToken(token: string | undefined): void {
  if (!token) return;
  AUTH_USER_CACHE.delete(hashToken(token));
}

export function invalidateAuthCacheForUser(userId: string): void {
  if (!userId) return;
  for (const [k, v] of AUTH_USER_CACHE.entries()) {
    if (v.userId === userId) AUTH_USER_CACHE.delete(k);
  }
}

export function revokeSessionToken(token: string | undefined): void {
  if (!token) return;
  invalidateAuthCacheForToken(token);
  try {
    const db = getAppDb();
    const now = Date.now();
    db.prepare(`INSERT OR REPLACE INTO revoked_sessions (token_hash, revoked_at) VALUES (?, ?)`).run(
      hashToken(token),
      now
    );
    // Prune expired revocations older than 8 days
    db.prepare(`DELETE FROM revoked_sessions WHERE revoked_at < ?`).run(now - 8 * 24 * 60 * 60 * 1000);
  } catch {}
}

function isTokenRevoked(token: string): boolean {
  try {
    const row = getAppDb()
      .prepare(`SELECT 1 AS hit FROM revoked_sessions WHERE token_hash = ? LIMIT 1`)
      .get(hashToken(token));
    return Boolean(row?.hit);
  } catch {
    return false;
  }
}

export function clearSessionCookie(res: NextResponse, req?: NextRequest): void {
  const existing = req?.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (existing) revokeSessionToken(existing);
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export function recordSecurityAudit(userId: string, eventType: string, detail = '', ipAddr = ''): void {
  try {
    getAppDb()
      .prepare(
        `INSERT INTO security_audit_logs (user_id, event_type, detail, ip_addr, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(userId, eventType, detail.slice(0, 300), ipAddr.slice(0, 64), new Date().toISOString());
  } catch {}
}

export function listUserSessions(userId: string): Array<{
  jti: string;
  userAgent: string;
  ipAddr: string;
  createdAt: number;
  revokedAt: number | null;
}> {
  try {
    const rows = getAppDb()
      .prepare(
        `SELECT jti, user_agent, ip_addr, created_at, revoked_at
         FROM user_sessions
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 25`
      )
      .all(userId);
    return rows.map((r) => ({
      jti: String(r.jti),
      userAgent: String(r.user_agent || ''),
      ipAddr: String(r.ip_addr || ''),
      createdAt: Number(r.created_at) || 0,
      revokedAt: r.revoked_at ? Number(r.revoked_at) : null,
    }));
  } catch {
    return [];
  }
}

export function revokeAllUserSessions(userId: string, ipAddr = ''): number {
  invalidateAuthCacheForUser(userId);
  try {
    const now = Date.now();
    const res = getAppDb()
      .prepare(`UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`)
      .run(now, userId);
    recordSecurityAudit(userId, 'REVOKE_ALL_SESSIONS', 'Revoked all active device sessions', ipAddr);
    return Number(res.changes || 0);
  } catch {
    return 0;
  }
}

export function createSessionToken(user: PublicUserProfile, meta?: { userAgent?: string; ipAddr?: string }): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const jti = crypto.randomBytes(12).toString('hex');
  try {
    getAppDb()
      .prepare(
        `INSERT OR REPLACE INTO user_sessions (jti, user_id, user_agent, ip_addr, created_at, revoked_at)
         VALUES (?, ?, ?, ?, ?, NULL)`
      )
      .run(jti, user.id, (meta?.userAgent || '').slice(0, 200), (meta?.ipAddr || '').slice(0, 64), Date.now());
    recordSecurityAudit(user.id, 'LOGIN', 'Session created', meta?.ipAddr || '');
  } catch {}
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: user.role,
      jti,
      exp,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function attachSessionCookie(res: NextResponse, user: PublicUserProfile, req?: NextRequest): void {
  const userAgent = req?.headers.get('user-agent') || '';
  const ipAddr = req?.headers.get('x-real-ip') || req?.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  const token = createSessionToken(user, { userAgent, ipAddr });
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function getAuthenticatedUser(req: NextRequest): StoredUserRecord | null {
  try {
    const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
    if (sig.length !== expectedSig.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;

    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded?.sub || !decoded?.exp || Date.now() / 1000 > decoded.exp) return null;

    const tokenHash = hashToken(token);
    const now = Date.now();
    const cached = AUTH_USER_CACHE.get(tokenHash);
    if (cached && now < cached.expiresAt) {
      return cached.user;
    }

    if (isTokenRevoked(token)) return null;

    // Check per-jti revocation (enforces "Log out all devices")
    if (decoded.jti) {
      const sess = getAppDb()
        .prepare(`SELECT revoked_at FROM user_sessions WHERE jti = ? LIMIT 1`)
        .get(String(decoded.jti));
      if (sess && sess.revoked_at) return null;
    }

    const user = findUserById(String(decoded.sub)) || null;
    if (AUTH_USER_CACHE.size > 15_000) AUTH_USER_CACHE.clear();
    AUTH_USER_CACHE.set(tokenHash, {
      user,
      userId: String(decoded.sub),
      expiresAt: now + AUTH_USER_CACHE_TTL_MS,
    });
    return user;
  } catch {
    return null;
  }
}

export const WS_TOKEN_TTL_SECONDS = 5 * 60; // 5 minutes

function getWsTokenSecret(): string {
  const wsSecret = process.env.WS_TOKEN_SECRET?.trim();
  if (wsSecret && wsSecret.length >= 32) return wsSecret;
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  if (sessionSecret && sessionSecret.length >= 32) return sessionSecret;
  const engineSecret = process.env.TRADE_ENGINE_SECRET?.trim();
  if (engineSecret && engineSecret.length >= 16) return engineSecret;
  return getSessionSecret();
}

export function createWsAuthToken(userId: string): string {
  const exp = Math.floor(Date.now() / 1000) + WS_TOKEN_TTL_SECONDS;
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      scope: 'ws',
      exp,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getWsTokenSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function hasInternalApiAuth(req: NextRequest): boolean {
  const provided = (
    req.headers.get('x-mi007-admin-secret') ||
    req.headers.get('x-admin-secret') ||
    req.headers.get('x-trade-engine-secret') ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    ''
  ).trim();
  if (!provided) return false;
  const providedBuf = Buffer.from(provided, 'utf8');
  for (const rawSecret of [
    process.env.ADMIN_SECRET,
    process.env.TRADE_ENGINE_SECRET,
    process.env.CRON_SECRET,
  ]) {
    const expected = (rawSecret || '').trim();
    if (!expected) continue;
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (providedBuf.length === expectedBuf.length && crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

export function requireAuthenticatedApiUser(
  req: NextRequest,
  message = 'Authentication required. Please sign in to access market data.'
): { user: StoredUserRecord | null; internal: boolean; denied: NextResponse | null } {
  if (hasInternalApiAuth(req)) {
    return { user: null, internal: true, denied: null };
  }
  const user = getAuthenticatedUser(req);
  if (!user) {
    return {
      user: null,
      internal: false,
      denied: NextResponse.json(
        { ok: false, error: message, code: 'AUTH_REQUIRED' },
        { status: 401, headers: { 'Cache-Control': 'private, no-store' } }
      ),
    };
  }
  return { user, internal: false, denied: null };
}
