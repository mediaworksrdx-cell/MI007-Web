// ═══════════════════════════════════════════════════════════════════════════
// MI-007 & SMC PERSISTENT LIVE SIGNAL LEDGER (SQLite WAL + Read-Only Fallback)
// ═══════════════════════════════════════════════════════════════════════════
// Saves every live emitted SMC / MI-007 signal (id, symbol, timeframe,
// strategy, direction, entry, SL, TP1, TP2, score, emittedAt, status) and
// updates its outcome (OPEN, TP1_HIT, TP2_HIT, STOPPED_OUT, EXPIRED,
// realizedR, resolvedAt) as new closed candles arrive.
// Automatically degrades to an in-memory store on serverless/read-only FS.

import { Candle } from '../types';
import { getAppDb, SqliteDatabase } from '../db/sqlite';
import { isCandleClosed, SMC_TRADE_LIFESPAN_BARS, timeframeToMs } from '../smcEngine';
import { MI007_STRATEGY_RULES } from './strategyRules';

export type LiveSignalStatus = 'OPEN' | 'TP1_HIT' | 'TP2_HIT' | 'STOPPED_OUT' | 'EXPIRED';

export interface LiveSignalInput {
  id: string;
  symbol: string;
  timeframe: string;
  strategy: string;
  direction: 'BULLISH' | 'BEARISH';
  entry: number;
  sl: number;
  tp1: number;
  tp2: number;
  score: number;
  emittedAt?: number;
}

export interface LiveSignalRecord {
  id: string;
  symbol: string;
  timeframe: string;
  strategy: string;
  direction: 'BULLISH' | 'BEARISH';
  entry: number;
  sl: number;
  tp1: number;
  tp2: number;
  score: number;
  emittedAt: number;
  status: LiveSignalStatus;
  realizedR: number | null;
  resolvedAt: number | null;
  updatedAt: number;
}

export interface LiveSignalFilter {
  symbol?: string;
  timeframe?: string;
  strategy?: string;
  status?: LiveSignalStatus;
  limit?: number;
}

export interface LiveSignalStats {
  total: number;
  open: number;
  tp1Hit: number;
  tp2Hit: number;
  stoppedOut: number;
  expired: number;
  resolved: number;
  winRate: number;
  avgRealizedR: number;
  totalRealizedR: number;
  storageMode: 'sqlite' | 'memory';
}

const memoryLedger = new Map<string, LiveSignalRecord>();
const MAX_MEMORY_LEDGER = 500;
let schemaInitialized = false;
let sqliteUnavailable = false;

function getSignalDb(): SqliteDatabase | null {
  if (sqliteUnavailable) return null;
  try {
    const db = getAppDb();
    if (!schemaInitialized) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS mi007_live_signals (
          id TEXT PRIMARY KEY,
          symbol TEXT NOT NULL,
          timeframe TEXT NOT NULL,
          strategy TEXT NOT NULL,
          direction TEXT NOT NULL,
          entry REAL NOT NULL,
          sl REAL NOT NULL,
          tp1 REAL NOT NULL,
          tp2 REAL NOT NULL,
          score REAL NOT NULL,
          emitted_at INTEGER NOT NULL,
          status TEXT NOT NULL DEFAULT 'OPEN',
          realized_r REAL,
          resolved_at INTEGER,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_mi007_signals_sym_tf ON mi007_live_signals(symbol, timeframe, status);
        CREATE INDEX IF NOT EXISTS idx_mi007_signals_emitted ON mi007_live_signals(emitted_at DESC);
      `);
      schemaInitialized = true;
    }
    return db;
  } catch {
    sqliteUnavailable = true;
    return null;
  }
}

function rowToRecord(row: Record<string, unknown>): LiveSignalRecord {
  return {
    id: String(row.id),
    symbol: String(row.symbol),
    timeframe: String(row.timeframe),
    strategy: String(row.strategy),
    direction: row.direction === 'BEARISH' ? 'BEARISH' : 'BULLISH',
    entry: Number(row.entry),
    sl: Number(row.sl),
    tp1: Number(row.tp1),
    tp2: Number(row.tp2),
    score: Number(row.score),
    emittedAt: Number(row.emitted_at),
    status: (String(row.status) as LiveSignalStatus) || 'OPEN',
    realizedR: row.realized_r === null || row.realized_r === undefined ? null : Number(row.realized_r),
    resolvedAt: row.resolved_at === null || row.resolved_at === undefined ? null : Number(row.resolved_at),
    updatedAt: Number(row.updated_at),
  };
}

/**
 * Idempotently record a live emitted SMC / MI-007 signal.
 * Never mutates frozen entry/SL/TP1/TP2 if the signal ID already exists.
 */
export function recordLiveSignal(input: LiveSignalInput): {
  recorded: boolean;
  record: LiveSignalRecord;
  storageMode: 'sqlite' | 'memory';
} {
  const now = Date.now();
  const id = String(input.id).trim();
  const symbol = String(input.symbol).trim().toUpperCase();
  const timeframe = String(input.timeframe).trim();
  const strategy = String(input.strategy).trim();
  const emittedAt = Number.isFinite(input.emittedAt) && (input.emittedAt as number) > 0 ? Math.floor(input.emittedAt as number) : now;

  const baseRecord: LiveSignalRecord = {
    id,
    symbol,
    timeframe,
    strategy,
    direction: input.direction === 'BEARISH' ? 'BEARISH' : 'BULLISH',
    entry: Number(input.entry),
    sl: Number(input.sl),
    tp1: Number(input.tp1),
    tp2: Number(input.tp2),
    score: Number(input.score),
    emittedAt,
    status: 'OPEN',
    realizedR: null,
    resolvedAt: null,
    updatedAt: now,
  };

  const db = getSignalDb();
  if (db) {
    try {
      const res = db
        .prepare(
          `INSERT OR IGNORE INTO mi007_live_signals
           (id, symbol, timeframe, strategy, direction, entry, sl, tp1, tp2, score, emitted_at, status, realized_r, resolved_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', NULL, NULL, ?)`
        )
        .run(
          baseRecord.id,
          baseRecord.symbol,
          baseRecord.timeframe,
          baseRecord.strategy,
          baseRecord.direction,
          baseRecord.entry,
          baseRecord.sl,
          baseRecord.tp1,
          baseRecord.tp2,
          baseRecord.score,
          baseRecord.emittedAt,
          baseRecord.updatedAt
        );
      const inserted = Number(res.changes ?? 0) > 0;
      const existingRow = db.prepare(`SELECT * FROM mi007_live_signals WHERE id = ?`).get(baseRecord.id);
      return {
        recorded: inserted,
        record: existingRow ? rowToRecord(existingRow) : baseRecord,
        storageMode: 'sqlite',
      };
    } catch {
      // Fall through to in-memory ledger if DB write fails (e.g. read-only FS)
    }
  }

  const existing = memoryLedger.get(baseRecord.id);
  if (existing) {
    return { recorded: false, record: existing, storageMode: 'memory' };
  }
  if (memoryLedger.size >= MAX_MEMORY_LEDGER) {
    const oldestKey = memoryLedger.keys().next().value;
    if (oldestKey) memoryLedger.delete(oldestKey);
  }
  memoryLedger.set(baseRecord.id, baseRecord);
  return { recorded: true, record: baseRecord, storageMode: 'memory' };
}

/**
 * Update all OPEN (or TP1_HIT) signals for (symbol, timeframe) against newly arrived closed candles.
 * Uses conservative SL-first resolution and never mutates frozen entry/SL/TP1/TP2 levels.
 */
export function evaluateOpenSignalsWithCandles(
  symbol: string,
  timeframe: string,
  candles: Candle[],
  maxHoldBars: number = SMC_TRADE_LIFESPAN_BARS
): { updatedCount: number; updated: LiveSignalRecord[]; storageMode: 'sqlite' | 'memory' } {
  const sym = symbol.trim().toUpperCase();
  const tf = timeframe.trim();
  const tfMs = timeframeToMs(tf);
  const nowMs = Date.now();
  const closed = (candles || [])
    .filter((c) => isCandleClosed(c, tfMs, nowMs))
    .sort((a, b) => a.openTime - b.openTime);

  if (closed.length === 0) {
    return { updatedCount: 0, updated: [], storageMode: sqliteUnavailable ? 'memory' : 'sqlite' };
  }

  const db = getSignalDb();
  let openSignals: LiveSignalRecord[] = [];
  let storageMode: 'sqlite' | 'memory' = 'memory';

  if (db) {
    try {
      const rows = db
        .prepare(
          `SELECT * FROM mi007_live_signals
           WHERE symbol = ? AND timeframe = ? AND status IN ('OPEN', 'TP1_HIT')
           ORDER BY emitted_at ASC`
        )
        .all(sym, tf);
      openSignals = rows.map(rowToRecord);
      storageMode = 'sqlite';
    } catch {
      openSignals = [...memoryLedger.values()].filter(
        (s) => s.symbol === sym && s.timeframe === tf && (s.status === 'OPEN' || s.status === 'TP1_HIT')
      );
      storageMode = 'memory';
    }
  } else {
    openSignals = [...memoryLedger.values()].filter(
      (s) => s.symbol === sym && s.timeframe === tf && (s.status === 'OPEN' || s.status === 'TP1_HIT')
    );
  }

  const updated: LiveSignalRecord[] = [];
  const tp1PartialPct = MI007_STRATEGY_RULES.tp1PartialPct;
  const runnerPct = 1 - tp1PartialPct;

  for (const sig of openSignals) {
    const isBull = sig.direction === 'BULLISH';
    const riskDist = Math.abs(sig.entry - sig.sl);
    if (!Number.isFinite(riskDist) || riskDist <= 0) continue;

    // Strictly evaluate closed candles AFTER the emission bar
    const postBars = closed.filter((c) => c.openTime > sig.emittedAt);
    if (postBars.length === 0) continue;

    let newStatus: LiveSignalStatus = sig.status;
    let realizedR: number | null = sig.realizedR;
    let resolvedAt: number | null = sig.resolvedAt;
    let tp1Hit = sig.status === 'TP1_HIT';
    const tp1R = Math.abs(sig.tp1 - sig.entry) / riskDist;
    const tp2R = Math.abs(sig.tp2 - sig.entry) / riskDist;

    for (let idx = 0; idx < postBars.length; idx++) {
      const bar = postBars[idx];
      const barCloseTime = bar.openTime + tfMs;
      const activeSl = tp1Hit ? sig.entry : sig.sl;
      const hitSl = isBull ? (bar.low <= activeSl || bar.close <= activeSl) : (bar.high >= activeSl || bar.close >= activeSl);
      const hitTp2 = isBull ? bar.high >= sig.tp2 : bar.low <= sig.tp2;
      const hitTp1 = !tp1Hit && (isBull ? bar.high >= sig.tp1 : bar.low <= sig.tp1);

      // Conservative SL-first ordering
      if (hitSl) {
        if (tp1Hit) {
          // Runner stopped at breakeven after TP1 banked
          newStatus = 'TP1_HIT';
          realizedR = Number((tp1PartialPct * tp1R).toFixed(3));
          resolvedAt = barCloseTime;
        } else {
          newStatus = 'STOPPED_OUT';
          realizedR = -1;
          resolvedAt = barCloseTime;
        }
        break;
      }

      if (hitTp2) {
        newStatus = 'TP2_HIT';
        realizedR = Number((tp1PartialPct * tp1R + runnerPct * tp2R).toFixed(3));
        resolvedAt = barCloseTime;
        break;
      }

      if (hitTp1) {
        tp1Hit = true;
        newStatus = 'TP1_HIT';
        realizedR = Number((tp1PartialPct * tp1R).toFixed(3));
      }

      if (idx + 1 >= maxHoldBars) {
        const endR = (isBull ? bar.close - sig.entry : sig.entry - bar.close) / riskDist;
        newStatus = tp1Hit ? 'TP1_HIT' : 'EXPIRED';
        realizedR = Number((tp1Hit ? tp1PartialPct * tp1R + runnerPct * endR : endR).toFixed(3));
        resolvedAt = barCloseTime;
        break;
      }
    }

    if (newStatus !== sig.status || realizedR !== sig.realizedR || resolvedAt !== sig.resolvedAt) {
      const nextRec: LiveSignalRecord = {
        ...sig,
        status: newStatus,
        realizedR,
        resolvedAt,
        updatedAt: nowMs,
      };
      if (db && storageMode === 'sqlite') {
        try {
          db.prepare(
            `UPDATE mi007_live_signals
             SET status = ?, realized_r = ?, resolved_at = ?, updated_at = ?
             WHERE id = ?`
          ).run(nextRec.status, nextRec.realizedR, nextRec.resolvedAt, nextRec.updatedAt, nextRec.id);
        } catch {
          memoryLedger.set(nextRec.id, nextRec);
        }
      } else {
        memoryLedger.set(nextRec.id, nextRec);
      }
      updated.push(nextRec);
    }
  }

  return { updatedCount: updated.length, updated, storageMode };
}

/**
 * List persisted live signals with optional filters (newest first).
 */
export function listLiveSignals(filter: LiveSignalFilter = {}): {
  signals: LiveSignalRecord[];
  storageMode: 'sqlite' | 'memory';
} {
  const limit = Math.max(1, Math.min(500, filter.limit ?? 100));
  const db = getSignalDb();

  if (db) {
    try {
      const clauses: string[] = [];
      const params: unknown[] = [];
      if (filter.symbol) {
        clauses.push('symbol = ?');
        params.push(filter.symbol.trim().toUpperCase());
      }
      if (filter.timeframe) {
        clauses.push('timeframe = ?');
        params.push(filter.timeframe.trim());
      }
      if (filter.strategy) {
        clauses.push('strategy = ?');
        params.push(filter.strategy.trim());
      }
      if (filter.status) {
        clauses.push('status = ?');
        params.push(filter.status);
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      params.push(limit);
      const rows = db
        .prepare(`SELECT * FROM mi007_live_signals ${whereSql} ORDER BY emitted_at DESC LIMIT ?`)
        .all(...params);
      return { signals: rows.map(rowToRecord), storageMode: 'sqlite' };
    } catch {
      // Fall back to memory
    }
  }

  let items = [...memoryLedger.values()];
  if (filter.symbol) {
    const sym = filter.symbol.trim().toUpperCase();
    items = items.filter((s) => s.symbol === sym);
  }
  if (filter.timeframe) {
    const tf = filter.timeframe.trim();
    items = items.filter((s) => s.timeframe === tf);
  }
  if (filter.strategy) {
    const st = filter.strategy.trim();
    items = items.filter((s) => s.strategy === st);
  }
  if (filter.status) {
    items = items.filter((s) => s.status === filter.status);
  }
  items.sort((a, b) => b.emittedAt - a.emittedAt);
  return { signals: items.slice(0, limit), storageMode: 'memory' };
}

/**
 * Compute aggregate live signal ledger statistics.
 */
export function getLiveSignalStats(filter: Omit<LiveSignalFilter, 'limit'> = {}): LiveSignalStats {
  const { signals, storageMode } = listLiveSignals({ ...filter, limit: 500 });
  const total = signals.length;
  const open = signals.filter((s) => s.status === 'OPEN').length;
  const tp1Hit = signals.filter((s) => s.status === 'TP1_HIT').length;
  const tp2Hit = signals.filter((s) => s.status === 'TP2_HIT').length;
  const stoppedOut = signals.filter((s) => s.status === 'STOPPED_OUT').length;
  const expired = signals.filter((s) => s.status === 'EXPIRED').length;
  const resolvedList = signals.filter((s) => s.status !== 'OPEN');
  const resolved = resolvedList.length;
  const wins = resolvedList.filter((s) => (s.realizedR ?? 0) > 0).length;
  const totalRealizedR = resolvedList.reduce((acc, s) => acc + (s.realizedR ?? 0), 0);

  return {
    total,
    open,
    tp1Hit,
    tp2Hit,
    stoppedOut,
    expired,
    resolved,
    winRate: resolved > 0 ? Number(((wins / resolved) * 100).toFixed(2)) : 0,
    avgRealizedR: resolved > 0 ? Number((totalRealizedR / resolved).toFixed(3)) : 0,
    totalRealizedR: Number(totalRealizedR.toFixed(3)),
    storageMode,
  };
}
