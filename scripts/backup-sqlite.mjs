#!/usr/bin/env node
// Atomic online SQLite WAL backup (VACUUM INTO) with 14-day retention.
// Safe to run while Next.js / PM2 is serving live traffic.

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

const dataDir = path.join(process.cwd(), 'data');
const backupDir = process.env.MI007_BACKUP_DIR || path.join(process.env.HOME || process.cwd(), 'mi007-backups');
const retentionDays = parseInt(process.env.MI007_BACKUP_RETENTION_DAYS || '14', 10);

if (!fs.existsSync(backupDir)) {
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const dbs = ['mi007.db', 'notifications.db'];

for (const name of dbs) {
  const src = path.join(dataDir, name);
  if (!fs.existsSync(src)) continue;
  const dest = path.join(backupDir, `${name.replace('.db', '')}-${stamp}.db`);
  const db = new DatabaseSync(src, { open: true });
  try {
    const escaped = dest.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);
    fs.chmodSync(dest, 0o600);
    const sz = fs.statSync(dest).size;
    console.log(`[backup] ${name} -> ${dest} (${sz} bytes)`);
  } finally {
    db.close();
  }
}

// Prune backups older than retentionDays
const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
for (const file of fs.readdirSync(backupDir)) {
  if (!file.endsWith('.db')) continue;
  const full = path.join(backupDir, file);
  const st = fs.statSync(full);
  if (st.mtimeMs < cutoffMs) {
    fs.unlinkSync(full);
    console.log(`[backup] pruned expired backup: ${file}`);
  }
}
