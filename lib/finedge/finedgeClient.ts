// ─── FinEdge API Client (Commercial NSE/BSE Delayed Quotes, EOD OHLC & Fundamentals)
// Reads FINEDGE_API_KEY from server environment (.env.local).
// Respects the 300 req/min Professional Plan limit via an internal 240 req/min ceiling.

import type { Candle } from '@/lib/types';

export const DEFAULT_FINEDGE_BASE_URL = 'https://data.finedgeapi.com/api/v1';

export interface FinEdgeQuote {
  symbol: string;
  price: number;
  open?: number;
  high?: number;
  low?: number;
  prevClose?: number;
  change?: number;
  changePct?: number;
  /** Cumulative intraday volume when reported by FinEdge; 0 when unavailable (never fabricated). */
  cumVolume: number;
  timestampMs: number;
  raw?: Record<string, unknown>;
}

export interface FinEdgeFundamentalsPayload {
  symbol: string;
  fetchedAt: string;
  profile: unknown;
  ratios: unknown;
  financials: unknown;
  shareholding: unknown;
}

// ── Symbol Mapping (MI-007 canonical -> FinEdge NSE/BSE symbol) ──────────────
const INDEX_SYMBOL_MAP: Record<string, string> = {
  'NIFTY': 'NIFTY 50',
  'NIFTY50': 'NIFTY 50',
  'NIFTY 50': 'NIFTY 50',
  'BANKNIFTY': 'NIFTY BANK',
  'BANK NIFTY': 'NIFTY BANK',
  'NIFTY BANK': 'NIFTY BANK',
  'SENSEX': 'SENSEX',
  'FINNIFTY': 'NIFTY FIN SERVICE',
  'INDIAVIX': 'INDIA VIX',
  'INDIA VIX': 'INDIA VIX',
};

export function normalizeFinEdgeSymbol(raw: string): string {
  const clean = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\.(NS|BO)$/i, '')
    .replace(/^NSE:/i, '')
    .replace(/^BSE:/i, '');
  return INDEX_SYMBOL_MAP[clean] || clean;
}

export function getFinEdgeApiKey(): string {
  return (process.env.FINEDGE_API_KEY || '').trim();
}

export function getFinEdgeBaseUrl(): string {
  return (process.env.FINEDGE_BASE_URL || DEFAULT_FINEDGE_BASE_URL).trim().replace(/\/+$/, '');
}

export function isFinEdgeConfigured(): boolean {
  return getFinEdgeApiKey().length > 0;
}

// ── Sliding-Window Rate Limiter (240 req/min safety cap under 300 req/min) ───
const MAX_REQ_PER_MIN = 240;
const requestTimestamps: number[] = [];

function canConsumeToken(): boolean {
  const now = Date.now();
  while (requestTimestamps.length > 0 && now - requestTimestamps[0] >= 60_000) {
    requestTimestamps.shift();
  }
  if (requestTimestamps.length >= MAX_REQ_PER_MIN) return false;
  requestTimestamps.push(now);
  return true;
}

export function getFinEdgeRateStatus() {
  const now = Date.now();
  while (requestTimestamps.length > 0 && now - requestTimestamps[0] >= 60_000) {
    requestTimestamps.shift();
  }
  return {
    usedLastMinute: requestTimestamps.length,
    limitPerMinute: MAX_REQ_PER_MIN,
    providerLimitPerMinute: 300,
  };
}

async function finedgeGet<T = unknown>(endpointPath: string, params: Record<string, string> = {}): Promise<T | null> {
  const apiKey = getFinEdgeApiKey();
  if (!apiKey) return null;
  if (!canConsumeToken()) {
    throw new Error('FinEdge internal rate-limit ceiling reached (240 req/min).');
  }

  const url = new URL(`${getFinEdgeBaseUrl()}${endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`}`);
  url.searchParams.set('token', apiKey);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') url.searchParams.set(k, v);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function toFiniteNumber(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/,/g, '')) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function parseQuoteRecord(symbol: string, rec: Record<string, unknown>): FinEdgeQuote | null {
  const price = toFiniteNumber(
    rec.price ?? rec.last_price ?? rec.ltp ?? rec.close ?? rec.c ?? rec.lastPrice,
    0
  );
  if (price <= 0) return null;

  const open = toFiniteNumber(rec.open ?? rec.o, price);
  const high = toFiniteNumber(rec.high ?? rec.h, price);
  const low = toFiniteNumber(rec.low ?? rec.l, price);
  const prevClose = toFiniteNumber(rec.prev_close ?? rec.previousClose ?? rec.pc, open);
  const change = toFiniteNumber(rec.change ?? rec.chg, price - prevClose);
  const changePct = toFiniteNumber(
    rec.change_percent ?? rec.changePercent ?? rec.pChange,
    prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0
  );
  // Strict zero-fabrication rule: only record volume actually reported by FinEdge.
  const cumVolume = Math.max(0, toFiniteNumber(rec.volume ?? rec.vol ?? rec.v ?? rec.totalTradedVolume, 0));

  const rawTs = rec.timestamp ?? rec.time ?? rec.updated_at ?? rec.last_updated;
  let timestampMs = Date.now();
  if (typeof rawTs === 'number' && Number.isFinite(rawTs)) {
    timestampMs = rawTs > 1e12 ? rawTs : rawTs * 1000;
  } else if (typeof rawTs === 'string' && rawTs.trim()) {
    const parsed = Date.parse(rawTs);
    if (Number.isFinite(parsed)) timestampMs = parsed;
  }

  return {
    symbol: normalizeFinEdgeSymbol(String(rec.symbol ?? rec.ticker ?? symbol)),
    price,
    open,
    high,
    low,
    prevClose,
    change,
    changePct,
    cumVolume,
    timestampMs,
    raw: rec,
  };
}

/**
 * Fetches a single 15-min delayed quote from FinEdge `/api/v1/quote`.
 */
export async function fetchFinEdgeQuote(symbol: string): Promise<FinEdgeQuote | null> {
  const mapped = normalizeFinEdgeSymbol(symbol);
  const data = await finedgeGet<unknown>(`/quote`, { symbol: mapped });
  if (!data || typeof data !== 'object') return null;

  if (Array.isArray(data)) {
    const first = data[0];
    return first && typeof first === 'object' ? parseQuoteRecord(mapped, first as Record<string, unknown>) : null;
  }

  const obj = data as Record<string, unknown>;
  // Handle nested { [symbol]: { ... } } or { data: { ... } }
  const nested =
    (obj[mapped] && typeof obj[mapped] === 'object' ? (obj[mapped] as Record<string, unknown>) : null) ||
    (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : null) ||
    obj;

  return parseQuoteRecord(mapped, nested);
}

/**
 * Fetches quotes for multiple symbols. Attempts a comma-separated batch call first;
 * if FinEdge returns only a single/unsupported response, falls back to throttled
 * per-symbol calls within our 240 req/min budget.
 */
export async function fetchFinEdgeBatchQuotes(symbols: string[]): Promise<FinEdgeQuote[]> {
  if (!isFinEdgeConfigured() || symbols.length === 0) return [];
  const normalized = Array.from(new Set(symbols.map(normalizeFinEdgeSymbol)));
  const results: FinEdgeQuote[] = [];

  // Try batching in chunks of 25 symbols first
  const chunkSize = 25;
  let batchSupported = true;

  for (let i = 0; i < normalized.length; i += chunkSize) {
    const chunk = normalized.slice(i, i + chunkSize);
    if (batchSupported && chunk.length > 1) {
      const batchResp = await finedgeGet<unknown>(`/quote`, { symbol: chunk.join(',') });
      if (batchResp && typeof batchResp === 'object') {
        const parsedBatch: FinEdgeQuote[] = [];
        if (Array.isArray(batchResp)) {
          for (const item of batchResp) {
            if (item && typeof item === 'object') {
              const q = parseQuoteRecord(chunk[0], item as Record<string, unknown>);
              if (q) parsedBatch.push(q);
            }
          }
        } else {
          const mapObj = batchResp as Record<string, unknown>;
          for (const sym of chunk) {
            const entry = mapObj[sym];
            if (entry && typeof entry === 'object') {
              const q = parseQuoteRecord(sym, entry as Record<string, unknown>);
              if (q) parsedBatch.push(q);
            }
          }
        }
        if (parsedBatch.length > 1) {
          results.push(...parsedBatch);
          continue;
        }
      }
      batchSupported = false;
    }

    // Fallback: individual throttled calls
    for (const sym of chunk) {
      try {
        const q = await fetchFinEdgeQuote(sym);
        if (q) results.push(q);
      } catch {
        // Stop early if rate ceiling hit
        break;
      }
    }
  }

  return results;
}

/**
 * Fetches Daily (1D) OHLC history from FinEdge.
 */
export async function fetchFinEdgeDailyOhlc(
  symbol: string,
  fromDate?: string,
  toDate?: string
): Promise<Candle[]> {
  if (!isFinEdgeConfigured()) return [];
  const mapped = normalizeFinEdgeSymbol(symbol);
  const params: Record<string, string> = {};
  if (fromDate) params.from_date = fromDate;
  if (toDate) params.to_date = toDate;

  const data = await finedgeGet<unknown>(`/stock-price/${encodeURIComponent(mapped)}`, params);
  const rows = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).data)
      ? ((data as Record<string, unknown>).data as unknown[])
      : [];

  const candles: Candle[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const dateVal = String(r.date ?? r.timestamp ?? r.time ?? '');
    const ms = Date.parse(dateVal);
    if (!Number.isFinite(ms)) continue;

    const open = toFiniteNumber(r.open ?? r.o, 0);
    const high = toFiniteNumber(r.high ?? r.h, 0);
    const low = toFiniteNumber(r.low ?? r.l, 0);
    const close = toFiniteNumber(r.close ?? r.c, 0);
    const volume = Math.max(0, toFiniteNumber(r.volume ?? r.v, 0));
    if (close <= 0 || open <= 0) continue;

    candles.push({
      openTime: Math.floor(ms / 1000),
      open,
      high: Math.max(high, open, close),
      low: Math.min(low > 0 ? low : Math.min(open, close), open, close),
      close,
      volume,
      time: dateVal.slice(0, 10),
      isClosed: true,
    });
  }

  candles.sort((a, b) => a.openTime - b.openTime);
  return candles;
}

/**
 * Fetches NSE/BSE company fundamentals (profile, ratios, financials, shareholding).
 */
export async function fetchFinEdgeFundamentals(symbol: string): Promise<FinEdgeFundamentalsPayload | null> {
  if (!isFinEdgeConfigured()) return null;
  const mapped = normalizeFinEdgeSymbol(symbol);
  const enc = encodeURIComponent(mapped);

  const [profile, ratios, financials, shareholding] = await Promise.all([
    finedgeGet(`/company-profile/${enc}`),
    finedgeGet(`/ratios/${enc}`),
    finedgeGet(`/financials/${enc}`, { statement_type: 'c', period: 'annual' }),
    finedgeGet(`/shareholdings/summary/${enc}`),
  ]);

  if (!profile && !ratios && !financials && !shareholding) return null;

  return {
    symbol: mapped,
    fetchedAt: new Date().toISOString(),
    profile,
    ratios,
    financials,
    shareholding,
  };
}
