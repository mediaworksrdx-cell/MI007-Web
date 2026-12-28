// ─── Unified Production SQLite WAL Database Layer (data/mi007.db) ────────────
// Uses Node.js built-in `node:sqlite` (DatabaseSync) in WAL mode for ACID
// persistence of users, revoked sessions, subscriptions, Razorpay orders,
// idempotent payment/webhook logs, and trial anti-abuse claims.

import fs from 'fs';
import path from 'path';

export interface SqliteStatement {
  run: (...params: unknown[]) => { changes?: number | bigint };
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Array<Record<string, unknown>>;
}

export interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
}

let dbInstance: SqliteDatabase | null = null;

function loadSqliteModule(): { DatabaseSync: new (filename: string) => SqliteDatabase } {
  const proc = process as unknown as {
    getBuiltinModule?: (id: string) => { DatabaseSync: new (filename: string) => SqliteDatabase } | undefined;
  };
  const mod = proc.getBuiltinModule?.('node:sqlite');
  if (!mod?.DatabaseSync) {
    throw new Error('Node.js built-in node:sqlite module is unavailable (requires Node 22.5+)');
  }
  return mod;
}

export function getAppDb(): SqliteDatabase {
  if (dbInstance) return dbInstance;

  const dataDir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, 'mi007.db');
  const { DatabaseSync } = loadSqliteModule();
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      email_lower TEXT NOT NULL UNIQUE,
      email_verified INTEGER NOT NULL DEFAULT 0,
      phone TEXT NOT NULL DEFAULT '',
      phone_digits TEXT NOT NULL DEFAULT '',
      phone_verified INTEGER NOT NULL DEFAULT 0,
      role TEXT NOT NULL DEFAULT 'TRADER',
      desk_id TEXT NOT NULL DEFAULT '',
      password_hash TEXT,
      oauth_sub TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_users_phone_digits ON users(phone_digits);

    CREATE TABLE IF NOT EXISTS revoked_sessions (
      token_hash TEXT PRIMARY KEY,
      revoked_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_revoked_sessions_at ON revoked_sessions(revoked_at);

    CREATE TABLE IF NOT EXISTS subscriptions (
      user_id TEXT PRIMARY KEY,
      tier TEXT NOT NULL,
      status TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      data_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_orders (
      order_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL,
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_payment_orders_uid ON payment_orders(user_id);

    CREATE TABLE IF NOT EXISTS processed_payments (
      payment_id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trial_claims (
      claim_key TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      claimed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS processed_webhooks (
      event_id TEXT PRIMARY KEY,
      processed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_workspace (
      user_id TEXT NOT NULL,
      storage_key TEXT NOT NULL,
      value_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, storage_key)
    );
    CREATE INDEX IF NOT EXISTS idx_user_workspace_uid ON user_workspace(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_workspace_key ON user_workspace(storage_key);

    CREATE TABLE IF NOT EXISTS alert_dispatch_log (
      user_id TEXT NOT NULL,
      alert_id TEXT NOT NULL,
      dispatched_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, alert_id)
    );
    CREATE INDEX IF NOT EXISTS idx_alert_dispatch_at ON alert_dispatch_log(dispatched_at);

    CREATE TABLE IF NOT EXISTS user_sessions (
      jti TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      ip_addr TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      revoked_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_user_sessions_uid ON user_sessions(user_id);

    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      ip_addr TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_logs_uid_ts ON security_audit_logs(user_id, id DESC);

    CREATE TABLE IF NOT EXISTS otp_challenges (
      challenge_id TEXT PRIMARY KEY,
      destination TEXT NOT NULL,
      channel TEXT NOT NULL,
      purpose TEXT NOT NULL,
      hmac TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      resend_available_at INTEGER NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      delivery_logs_json TEXT NOT NULL DEFAULT '[]'
    );
    CREATE INDEX IF NOT EXISTS idx_otp_dest ON otp_challenges(destination, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_otp_exp ON otp_challenges(expires_at);

    CREATE TABLE IF NOT EXISTS rate_limits (
      namespace TEXT NOT NULL,
      bucket_key TEXT NOT NULL,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL,
      PRIMARY KEY (namespace, bucket_key)
    );
    CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at);

    CREATE TABLE IF NOT EXISTS blog_admins (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT 'Super Admin',
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS blog_authors (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role_title TEXT NOT NULL DEFAULT 'Contributing Analyst',
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      approved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_blog_authors_status ON blog_authors(status, created_at DESC);
  `);

  // Safe schema evolution for existing databases created before `oauth_sub` was added
  try {
    const userCols = db.prepare(`PRAGMA table_info(users)`).all();
    const hasOauthSub = userCols.some((c) => String(c.name) === 'oauth_sub');
    if (!hasOauthSub) {
      db.exec(`ALTER TABLE users ADD COLUMN oauth_sub TEXT NOT NULL DEFAULT ''`);
    }
  } catch {}

  dbInstance = db;
  return db;
}
