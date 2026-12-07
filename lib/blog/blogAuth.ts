import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAppDb } from '@/lib/db/sqlite';
import { hashPassword, verifyPassword } from '@/lib/auth/serverAuth';

export const BLOG_SESSION_COOKIE = 'mi007_blog_portal';
const BLOG_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export type BlogAuthorStatus = 'pending' | 'approved' | 'rejected';

export interface BlogAuthorRecord {
  id: string;
  username: string;
  displayName: string;
  roleTitle: string;
  status: BlogAuthorStatus;
  createdAt: string;
  approvedAt: string | null;
}

export interface BlogPortalSession {
  role: 'admin' | 'author';
  id: string;
  username: string;
  displayName: string;
  exp: number;
}

function getSigningSecret(): string {
  const s = (process.env.SESSION_SECRET || process.env.BLOG_ADMIN_PASSWORD || '').trim();
  if (s.length >= 16) return s;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must be set in production');
  }
  return 'dev-blog-portal-secret-mi007';
}

function safeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function getAdminCredentials(): { username: string; password: string } {
  return {
    username: (process.env.BLOG_ADMIN_USERNAME || 'admin').trim().toLowerCase(),
    password: (process.env.BLOG_ADMIN_PASSWORD || '').trim(),
  };
}

let adminSeedPromise: Promise<void> | null = null;

/**
 * One-time bootstrap: if `blog_admins` is empty and `BLOG_ADMIN_PASSWORD` is set,
 * hash it with scrypt and store it in SQLite so the plaintext env var can be removed.
 */
export async function ensureSeededBlogAdmin(): Promise<void> {
  const db = getAppDb();
  const existing = db.prepare(`SELECT id FROM blog_admins LIMIT 1`).get();
  if (existing) return;

  if (!adminSeedPromise) {
    adminSeedPromise = (async () => {
      const checkAgain = db.prepare(`SELECT id FROM blog_admins LIMIT 1`).get();
      if (checkAgain) return;
      const envAdmin = getAdminCredentials();
      if (!envAdmin.password) return;
      const hash = await hashPassword(envAdmin.password);
      const now = new Date().toISOString();
      db.prepare(
        `INSERT OR IGNORE INTO blog_admins (id, username, display_name, password_hash, created_at, updated_at)
         VALUES ('admin_1', ?, 'Super Admin', ?, ?, ?)`
      ).run(envAdmin.username || 'admin', hash, now, now);
    })().finally(() => {
      adminSeedPromise = null;
    });
  }
  await adminSeedPromise;
}

export function signBlogSession(session: Omit<BlogPortalSession, 'exp'>): string {
  const payload: BlogPortalSession = {
    ...session,
    exp: Math.floor(Date.now() / 1000) + BLOG_SESSION_TTL_SECONDS,
  };
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyBlogSessionToken(token: string | undefined | null): BlogPortalSession | null {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  try {
    const expected = crypto.createHmac('sha256', getSigningSecret()).update(data).digest('base64url');
    if (!safeEqual(sig, expected)) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as BlogPortalSession;
    if (!parsed?.role || !parsed?.id || !parsed?.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    // Verify account still exists / is approved in SQLite (instant revocation)
    const db = getAppDb();
    if (parsed.role === 'admin') {
      const adminRow = db
        .prepare(`SELECT id, display_name FROM blog_admins WHERE id = ? LIMIT 1`)
        .get(parsed.id) as { id: string; display_name: string } | undefined;
      if (!adminRow) return null;
      parsed.displayName = adminRow.display_name;
    } else if (parsed.role === 'author') {
      const row = db
        .prepare(`SELECT status, display_name FROM blog_authors WHERE id = ? LIMIT 1`)
        .get(parsed.id) as { status: string; display_name: string } | undefined;
      if (!row || row.status !== 'approved') return null;
      parsed.displayName = row.display_name;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getBlogSessionFromRequest(req: NextRequest): BlogPortalSession | null {
  const cookieVal = req.cookies.get(BLOG_SESSION_COOKIE)?.value;
  return verifyBlogSessionToken(cookieVal);
}

export function attachBlogSessionCookie(res: NextResponse, session: Omit<BlogPortalSession, 'exp'>): void {
  const token = signBlogSession(session);
  res.cookies.set(BLOG_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: BLOG_SESSION_TTL_SECONDS,
  });
}

export function clearBlogSessionCookie(res: NextResponse): void {
  res.cookies.set(BLOG_SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function authenticateBlogPortal(
  rawUsername: string,
  rawPassword: string
): Promise<
  | { ok: true; session: Omit<BlogPortalSession, 'exp'> }
  | { ok: false; error: string; code?: 'PENDING' | 'REJECTED' | 'INVALID' }
> {
  const username = rawUsername.trim().toLowerCase();
  const password = rawPassword.trim();
  if (!username || !password) {
    return { ok: false, error: 'Username and password are required.', code: 'INVALID' };
  }

  await ensureSeededBlogAdmin();

  const db = getAppDb();

  // 1. Check Super Admins in SQLite (scrypt hashed)
  const adminRow = db
    .prepare(
      `SELECT id, username, display_name, password_hash
       FROM blog_admins WHERE username = ? LIMIT 1`
    )
    .get(username) as
    | { id: string; username: string; display_name: string; password_hash: string }
    | undefined;

  if (adminRow) {
    const validAdmin = await verifyPassword(password, adminRow.password_hash);
    if (!validAdmin) {
      return { ok: false, error: 'Invalid username or password.', code: 'INVALID' };
    }
    return {
      ok: true,
      session: {
        role: 'admin',
        id: adminRow.id,
        username: adminRow.username,
        displayName: adminRow.display_name,
      },
    };
  }

  // 2. Check registered Blog Authors in SQLite
  const row = db
    .prepare(
      `SELECT id, username, display_name, password_hash, status
       FROM blog_authors WHERE username = ? LIMIT 1`
    )
    .get(username) as
    | { id: string; username: string; display_name: string; password_hash: string; status: BlogAuthorStatus }
    | undefined;

  if (!row) {
    return { ok: false, error: 'Invalid username or password.', code: 'INVALID' };
  }

  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    return { ok: false, error: 'Invalid username or password.', code: 'INVALID' };
  }

  if (row.status === 'pending') {
    return {
      ok: false,
      error: 'Your author account is pending Admin approval. You can sign in once approved.',
      code: 'PENDING',
    };
  }

  if (row.status === 'rejected') {
    return {
      ok: false,
      error: 'Your author account request was not approved. Please contact the administrator.',
      code: 'REJECTED',
    };
  }

  return {
    ok: true,
    session: {
      role: 'author',
      id: row.id,
      username: row.username,
      displayName: row.display_name,
    },
  };
}

export async function registerBlogAuthor(input: {
  username: string;
  displayName: string;
  roleTitle?: string;
  password: string;
}): Promise<{ ok: true; author: BlogAuthorRecord } | { ok: false; error: string }> {
  const username = String(input.username || '').trim().toLowerCase();
  const displayName = String(input.displayName || '').trim();
  const roleTitle = String(input.roleTitle || 'Contributing Analyst').trim().slice(0, 80);
  const password = String(input.password || '').trim();

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return {
      ok: false,
      error: 'Username must be 3–32 characters (letters, numbers, dot, underscore, or hyphen).',
    };
  }
  if (displayName.length < 2 || displayName.length > 80) {
    return { ok: false, error: 'Author name must be 2–80 characters.' };
  }
  if (password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters.' };
  }

  const admin = getAdminCredentials();
  if (username === admin.username || username === 'admin' || username === 'superadmin') {
    return { ok: false, error: 'This username is reserved.' };
  }

  const db = getAppDb();
  const existing = db.prepare(`SELECT id FROM blog_authors WHERE username = ? LIMIT 1`).get(username);
  if (existing) {
    return { ok: false, error: 'That username is already taken. Please choose another.' };
  }

  const id = `author_${crypto.randomBytes(6).toString('hex')}`;
  const passwordHash = await hashPassword(password);
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO blog_authors (id, username, display_name, role_title, password_hash, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?)`
  ).run(id, username, displayName, roleTitle, passwordHash, createdAt);

  return {
    ok: true,
    author: {
      id,
      username,
      displayName,
      roleTitle,
      status: 'pending',
      createdAt,
      approvedAt: null,
    },
  };
}

export function listBlogAuthors(): BlogAuthorRecord[] {
  const db = getAppDb();
  const rows = db
    .prepare(
      `SELECT id, username, display_name, role_title, status, created_at, approved_at
       FROM blog_authors ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, created_at DESC`
    )
    .all() as Array<{
    id: string;
    username: string;
    display_name: string;
    role_title: string;
    status: BlogAuthorStatus;
    created_at: string;
    approved_at: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    roleTitle: r.role_title,
    status: r.status,
    createdAt: r.created_at,
    approvedAt: r.approved_at,
  }));
}

export function updateBlogAuthorStatus(
  id: string,
  status: BlogAuthorStatus
): { ok: boolean; error?: string } {
  const db = getAppDb();
  const approvedAt = status === 'approved' ? new Date().toISOString() : null;
  const res = db
    .prepare(`UPDATE blog_authors SET status = ?, approved_at = ? WHERE id = ?`)
    .run(status, approvedAt, id);
  if (!res.changes) return { ok: false, error: 'Author not found.' };
  return { ok: true };
}

export async function changeBlogPortalPassword(
  session: BlogPortalSession,
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const cur = String(currentPassword || '').trim();
  const next = String(newPassword || '').trim();
  if (!cur || !next) {
    return { ok: false, error: 'Current password and new password are required.' };
  }
  if (next.length < 8) {
    return { ok: false, error: 'New password must be at least 8 characters.' };
  }

  const db = getAppDb();
  const table = session.role === 'admin' ? 'blog_admins' : 'blog_authors';
  const row = db
    .prepare(`SELECT password_hash FROM ${table} WHERE id = ? LIMIT 1`)
    .get(session.id) as { password_hash: string } | undefined;

  if (!row) {
    return { ok: false, error: 'Account not found.' };
  }

  const valid = await verifyPassword(cur, row.password_hash);
  if (!valid) {
    return { ok: false, error: 'Current password is incorrect.' };
  }

  const nextHash = await hashPassword(next);
  if (session.role === 'admin') {
    db.prepare(`UPDATE blog_admins SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
      nextHash,
      new Date().toISOString(),
      session.id
    );
  } else {
    db.prepare(`UPDATE blog_authors SET password_hash = ? WHERE id = ?`).run(nextHash, session.id);
  }

  return { ok: true };
}
