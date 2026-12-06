// ─── FinEdge SQLite Intraday Candle Store & Multi-Timeframe Aggregator ───────
// Stores 1-minute bars built from FinEdge 15-min delayed quotes in data/mi007.db
// and rolls them up into 1m, 3m, 5m, 15m, 30m, 1H, and 4H candles.
// Strictly preserves volume integrity: computes real per-minute volume delta
// from cumulative daily volume and NEVER fabricates synthetic volume.

import { getAppDb } from '@/lib/db/sqlite';
import type { Candle } from '@/lib/types';
import { normalizeFinEdgeSymbol } from './finedgeClient';

// Curated NSE core watchlist (5 Major Indices + NIFTY 50 leaders = 55 symbols)
export const FINEDGE_CORE_WATCHLIST: string[] = [
  'NIFTY 50',
  'NIFTY BANK',
  'SENSEX',
  'NIFTY FIN SERVICE',
  'INDIA VIX',
  'RELIANCE',
  'TCS',
  'HDFCBANK',
  'ICICIBANK',
  'INFY',
  'BHARTIARTL',
  'SBIN',
  'ITC',
  'LT',
  'HINDUNILVR',
  'KOTAKBANK',
  'AXISBANK',
  'BAJFINANCE',
  'MARUTI',
  'SUNPHARMA',
  'TITAN',
  'TATAMOTORS',
  'NTPC',
  'ONGC',
  'M&M',
  'POWERGRID',
  'ULTRACEMCO',
  'ADANIENT',
  'ADANIPORTS',
  'BAJAJFINSV',
  'WIPRO',
  'HCLTECH',
  'COALINDIA',
  'TATASTEEL',
  'JSWSTEEL',
  'ASIANPAINT',
  'NESTLEIND',
  'DRREDDY',
  'CIPLA',
  'EICHERMOT',
  'GRASIM',
  'TECHM',
  'HINDALCO',
  'INDUSINDBK',
  'SBILIFE',
  'HDFCLIFE',
  'BAJAJ-AUTO',
  'BRITANNIA',
  'TRENT',
  'BEL',
];

let schemaInitialized = false;

function ensureFinEdgeTables() {
  if (schemaInitialized) return;
  const db = getAppDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS finedge_candles_1m (
      symbol TEXT NOT NULL,
      bucket_sec INTEGER NOT NULL,
      open REAL NOT NULL,
      high REAL NOT NULL,
      low REAL NOT NULL,
      close REAL NOT NULL,
      volume REAL NOT NULL DEFAULT 0,
      cum_day_volume REAL NOT NULL DEFAULT 0,
      trading_day TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (symbol, bucket_sec)
    );
    CREATE INDEX IF NOT EXISTS idx_finedge_1m_sym_day
      ON finedge_candles_1m(symbol, trading_day, bucket_sec);

    CREATE TABLE IF NOT EXISTS finedge_cache (
      cache_key TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  schemaInitialized = true;
}

/**
 * Returns IST YYYY-MM-DD for a UTC epoch millisecond timestamp.
 */
export function getIstTradingDay(tsMs: number): string {
  const ist = new Date(tsMs + 5.5 * 3600_000);
  return ist.toISOString().slice(0, 10);
}

/**
 * Returns true during NSE/BSE delayed-collection window (Mon–Fri, 09:15–15:50 IST).
 * Extra 20 min after 15:30 IST captures the final 15-min delayed closing ticks.
 */
export function isNseDelayedCollectionWindow(nowMs = Date.now()): boolean {
  const ist = new Date(nowMs + 5.5 * 3600_000);
  const day = ist.getUTCDay(); // 0=Sun, 6=Sat
  if (day === 0 || day === 6) return false;
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return mins >= 9 * 60 + 15 && mins <= 15 * 60 + 50;
}

/**
 * Upserts a delayed quote tick into the 1-minute candle bucket in SQLite.
 * Calculates authentic per-minute volume delta from cumulative day volume.
 */
export function upsertFinEdgeQuoteTick(
  rawSymbol: string,
  price: number,
  cumDayVolume: number,
  timestampMs = Date.now()
): void {
  if (!Number.isFinite(price) || price <= 0) return;
  ensureFinEdgeTables();
  const db = getAppDb();

  const symbol = normalizeFinEdgeSymbol(rawSymbol);
  const bucketSec = Math.floor(timestampMs / 60_000) * 60;
  const tradingDay = getIstTradingDay(timestampMs);
  const safeCumVol = Number.isFinite(cumDayVolume) && cumDayVolume > 0 ? cumDayVolume : 0;

  const existing = db
    .prepare(
      `SELECT open, high, low, close, volume, cum_day_volume
       FROM finedge_candles_1m
       WHERE symbol = ? AND bucket_sec = ?`
    )
    .get(symbol, bucketSec);

  if (existing) {
    const prevHigh = Number(existing.high);
    const prevLow = Number(existing.low);
    const prevVol = Number(existing.volume);
    const prevCum = Number(existing.cum_day_volume);
    const deltaVol = safeCumVol > prevCum ? safeCumVol - prevCum : 0;

    db.prepare(
      `UPDATE finedge_candles_1m
       SET high = ?, low = ?, close = ?, volume = ?, cum_day_volume = ?, updated_at = ?
       WHERE symbol = ? AND bucket_sec = ?`
    ).run(
      Math.max(prevHigh, price),
      Math.min(prevLow, price),
      price,
      prevVol + deltaVol,
      Math.max(prevCum, safeCumVol),
      Date.now(),
      symbol,
      bucketSec
    );
    return;
  }

  // Find latest prior bar on the SAME IST trading day to compute exact volume delta
  const prevBar = db
    .prepare(
      `SELECT cum_day_volume
       FROM finedge_candles_1m
       WHERE symbol = ? AND trading_day = ? AND bucket_sec < ?
       ORDER BY bucket_sec DESC
       LIMIT 1`
    )
    .get(symbol, tradingDay, bucketSec);

  let barVol = 0;
  if (prevBar) {
    const prevCum = Number(prevBar.cum_day_volume);
    if (safeCumVol > prevCum) barVol = safeCumVol - prevCum;
  }
  // Note: on the very first recorded bar of the day we cannot split prior cumulative
  // session volume into a single 1m bar without distorting Volume Profile, so we start
  // delta tracking cleanly at 0 and accumulate exact deltas from bar 2 onward.

  db.prepare(
    `INSERT INTO finedge_candles_1m
      (symbol, bucket_sec, open, high, low, close, volume, cum_day_volume, trading_day, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(symbol, bucketSec, price, price, price, price, barVol, safeCumVol, tradingDay, Date.now());
}

const TF_SECONDS: Record<string, number> = {
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1H': 3600,
  '4H': 14400,
};

/**
 * Reads stored 1-minute FinEdge candles from SQLite and aggregates them cleanly
 * into the requested intraday timeframe (`1m`, `3m`, `5m`, `15m`, `30m`, `1H`, `4H`).
 */
export function getFinEdgeIntradayCandles(
  rawSymbol: string,
  timeframe: string,
  limit = 300
): Candle[] {
  ensureFinEdgeTables();
  const db = getAppDb();
  const symbol = normalizeFinEdgeSymbol(rawSymbol);
  const tfSec = TF_SECONDS[timeframe] || 300;
  const max1mRows = Math.min(20_000, Math.max(500, limit * Math.ceil(tfSec / 60) + 60));

  const rows = db
    .prepare(
      `SELECT bucket_sec, open, high, low, close, volume
       FROM finedge_candles_1m
       WHERE symbol = ?
       ORDER BY bucket_sec DESC
       LIMIT ?`
    )
    .all(symbol, max1mRows);

  if (rows.length === 0) return [];
  rows.reverse(); // chronological ascending

  const nowSec = Math.floor(Date.now() / 1000);
  if (tfSec === 60) {
    return rows.slice(-limit).map((r) => {
      const openTime = Number(r.bucket_sec);
      return {
        openTime,
        open: Number(r.open),
        high: Number(r.high),
        low: Number(r.low),
        close: Number(r.close),
        volume: Number(r.volume),
        isClosed: openTime + 60 <= nowSec,
      };
    });
  }

  const buckets = new Map<number, Candle>();
  for (const r of rows) {
    const sec = Number(r.bucket_sec);
    const aligned = Math.floor(sec / tfSec) * tfSec;
    const o = Number(r.open);
    const h = Number(r.high);
    const l = Number(r.low);
    const c = Number(r.close);
    const v = Number(r.volume);

    const prev = buckets.get(aligned);
    if (!prev) {
      buckets.set(aligned, {
        openTime: aligned,
        open: o,
        high: h,
        low: l,
        close: c,
        volume: v,
        isClosed: aligned + tfSec <= nowSec,
      });
    } else {
      prev.high = Math.max(prev.high, h);
      prev.low = Math.min(prev.low, l);
      prev.close = c;
      prev.volume += v;
    }
  }

  const aggregated = Array.from(buckets.values()).sort((a, b) => a.openTime - b.openTime);
  return aggregated.slice(-limit);
}

/**
 * Generic SQLite JSON cache for FinEdge fundamentals & EOD daily candles.
 */
export function readFinEdgeCache<T>(cacheKey: string): T | null {
  ensureFinEdgeTables();
  const db = getAppDb();
  const row = db
    .prepare(`SELECT payload_json, expires_at FROM finedge_cache WHERE cache_key = ?`)
    .get(cacheKey);
  if (!row) return null;
  if (Number(row.expires_at) < Date.now()) return null;
  try {
    return JSON.parse(String(row.payload_json)) as T;
  } catch {
    return null;
  }
}

export function writeFinEdgeCache(cacheKey: string, payload: unknown, ttlMs: number): void {
  ensureFinEdgeTables();
  const db = getAppDb();
  const now = Date.now();
  db.prepare(
    `INSERT INTO finedge_cache (cache_key, payload_json, expires_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET
       payload_json = excluded.payload_json,
       expires_at = excluded.expires_at,
       updated_at = excluded.updated_at`
  ).run(cacheKey, JSON.stringify(payload), now + ttlMs, now);
}

export function getFinEdgeStoreStats() {
  ensureFinEdgeTables();
  const db = getAppDb();
  const summary = db
    .prepare(
      `SELECT COUNT(*) AS totalBars, COUNT(DISTINCT symbol) AS symbolCount, MAX(bucket_sec) AS latestBucketSec
       FROM finedge_candles_1m`
    )
    .get();

  return {
    totalBars: Number(summary?.totalBars ?? 0),
    symbolCount: Number(summary?.symbolCount ?? 0),
    latestBarIso: summary?.latestBucketSec
      ? new Date(Number(summary.latestBucketSec) * 1000).toISOString()
      : null,
    watchlistSize: FINEDGE_CORE_WATCHLIST.length,
    inCollectionWindow: isNseDelayedCollectionWindow(),
  };
}
