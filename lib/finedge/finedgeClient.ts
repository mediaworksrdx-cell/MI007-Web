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

async function finedgeGet<T = unknown>(
  endpointPath: string,
  params: Record<string, string | string[]> = {}
): Promise<T | null> {
  const apiKey = getFinEdgeApiKey();
  if (!apiKey) return null;
  if (!canConsumeToken()) {
    throw new Error('FinEdge internal rate-limit ceiling reached (240 req/min).');
  }

  const url = new URL(`${getFinEdgeBaseUrl()}${endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`}`);
  url.searchParams.set('token', apiKey);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) {
      for (const item of v) {
        if (item !== undefined && item !== '') url.searchParams.append(k, item);
      }
    } else if (v !== undefined && v !== '') {
      url.searchParams.set(k, v);
    }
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
    rec.current_price ?? rec.price ?? rec.last_price ?? rec.ltp ?? rec.close ?? rec.c ?? rec.lastPrice,
    0
  );
  if (price <= 0) return null;

  const open = toFiniteNumber(rec.open_price ?? rec.open ?? rec.o, price);
  const high = toFiniteNumber(rec.high_price ?? rec.high ?? rec.h, price);
  const low = toFiniteNumber(rec.low_price ?? rec.low ?? rec.l, price);
  const prevClose = toFiniteNumber(rec.prev_close ?? rec.previousClose ?? rec.pc, open);

  const rawChangeStr = typeof rec.change === 'string' ? rec.change.trim() : '';
  const isPctChange = rawChangeStr.endsWith('%');
  const changePct = isPctChange
    ? toFiniteNumber(rawChangeStr.replace('%', ''), 0)
    : toFiniteNumber(
        rec.change_percent ?? rec.changePercent ?? rec.pChange,
        prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0
      );
  const change = isPctChange
    ? (price * changePct) / (100 + changePct)
    : toFiniteNumber(rec.change ?? rec.chg, price - prevClose);

  // Strict zero-fabrication rule: only record volume actually reported by FinEdge.
  const cumVolume = Math.max(0, toFiniteNumber(rec.volume ?? rec.vol ?? rec.v ?? rec.totalTradedVolume, 0));

  const rawTs = rec.tradetime ?? rec.timestamp ?? rec.time ?? rec.updated_at ?? rec.last_updated;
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
 * Fetches all NSE/BSE index quotes in 1 call via official `/api/v1/index/market-price/daily-feed`.
 */
export async function fetchFinEdgeIndexQuotes(): Promise<FinEdgeQuote[]> {
  if (!isFinEdgeConfigured()) return [];
  const data = await finedgeGet<unknown>('/index/market-price/daily-feed');
  const rows = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).data)
      ? ((data as Record<string, unknown>).data as unknown[])
      : [];

  const quotes: FinEdgeQuote[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const sym = String(r.index_symbol ?? r.index_name ?? '').trim();
    if (!sym) continue;
    const price = toFiniteNumber(r.close_price ?? r.current_price ?? r.price, 0);
    if (price <= 0) continue;
    quotes.push({
      symbol: normalizeFinEdgeSymbol(sym),
      price,
      open: toFiniteNumber(r.open_price, price),
      high: toFiniteNumber(r.high_price, price),
      low: toFiniteNumber(r.low_price, price),
      change: toFiniteNumber(r.points_change, 0),
      changePct: toFiniteNumber(r.change_pct, 0),
      cumVolume: Math.max(0, toFiniteNumber(r.volume, 0)),
      timestampMs: Date.now(),
      raw: r,
    });
  }
  return quotes;
}

/**
 * Fetches quotes for multiple symbols using official repeated-param batching
 * (`?symbol=RELIANCE&symbol=TCS`, up to 100 symbols/request), plus index daily-feed.
 * Falls back cleanly to per-symbol calls if a free/restricted key rejects a batch.
 */
export async function fetchFinEdgeBatchQuotes(symbols: string[]): Promise<FinEdgeQuote[]> {
  if (!isFinEdgeConfigured() || symbols.length === 0) return [];
  const normalized = Array.from(new Set(symbols.map(normalizeFinEdgeSymbol)));
  const results: FinEdgeQuote[] = [];
  const seen = new Set<string>();

  // Separate known index names from equity symbols
  const indexNames = new Set(Object.values(INDEX_SYMBOL_MAP));
  const wantedIndices = normalized.filter((s) => indexNames.has(s));
  const wantedEquities = normalized.filter((s) => !indexNames.has(s));

  if (wantedIndices.length > 0) {
    const idxQuotes = await fetchFinEdgeIndexQuotes();
    for (const q of idxQuotes) {
      if (wantedIndices.includes(q.symbol) && !seen.has(q.symbol)) {
        seen.add(q.symbol);
        results.push(q);
      }
    }
  }

  // Official batch call: repeated `?symbol=...&symbol=...` (max 100 per request)
  for (let i = 0; i < wantedEquities.length; i += 100) {
    const chunk = wantedEquities.slice(i, i + 100);
    const batchResp = await finedgeGet<unknown>('/quote', { symbol: chunk });
    let batchCount = 0;
    if (batchResp && typeof batchResp === 'object' && !Array.isArray(batchResp)) {
      const mapObj = batchResp as Record<string, unknown>;
      for (const sym of chunk) {
        const entry = mapObj[sym];
        if (entry && typeof entry === 'object') {
          const q = parseQuoteRecord(sym, entry as Record<string, unknown>);
          if (q && !seen.has(q.symbol)) {
            seen.add(q.symbol);
            results.push(q);
            batchCount++;
          }
        }
      }
    }

    // Fallback for free/evaluation keys where 1 restricted symbol rejects the batch
    if (batchCount === 0) {
      const concurrency = 5;
      for (let j = 0; j < chunk.length; j += concurrency) {
        const slice = chunk.slice(j, j + concurrency);
        const settled = await Promise.allSettled(slice.map((sym) => fetchFinEdgeQuote(sym)));
        for (const item of settled) {
          if (item.status === 'fulfilled' && item.value && !seen.has(item.value.symbol)) {
            seen.add(item.value.symbol);
            results.push(item.value);
          }
        }
      }
    }
  }

  return results;
}

/**
 * Fetches Daily (1D) adjusted OHLC history via official `/api/v1/daily-quotes/{symbol}`
 * (and `/api/v1/index/market-price/historical` for indices).
 */
export async function fetchFinEdgeDailyOhlc(
  symbol: string,
  fromYear?: string,
  toYear?: string
): Promise<Candle[]> {
  if (!isFinEdgeConfigured()) return [];
  const mapped = normalizeFinEdgeSymbol(symbol);
  const currentYear = String(new Date().getUTCFullYear());
  const from = fromYear || String(Number(currentYear) - 3);
  const to = toYear || currentYear;

  const isIndex = Object.values(INDEX_SYMBOL_MAP).includes(mapped);
  let rows: unknown[] = [];

  if (isIndex) {
    const data = await finedgeGet<unknown>('/index/market-price/historical', {
      index_symbol: mapped,
      from_date: `${from}-01-01`,
      to_date: `${to}-12-31`,
    });
    if (data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).rows)) {
      rows = (data as Record<string, unknown>).rows as unknown[];
    }
  } else {
    const data = await finedgeGet<unknown>(`/daily-quotes/${encodeURIComponent(mapped)}`, {
      from,
      to,
    });
    if (data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).price)) {
      rows = (data as Record<string, unknown>).price as unknown[];
    } else if (Array.isArray(data)) {
      rows = data;
    }
  }

  const candles: Candle[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const dateVal = String(r.quote_date ?? r.quotes_date ?? r.date ?? r.timestamp ?? r.time ?? '');
    const ms = Date.parse(dateVal);
    if (!Number.isFinite(ms)) continue;

    const open = toFiniteNumber(r.open_price ?? r.open ?? r.o, 0);
    const high = toFiniteNumber(r.high_price ?? r.high ?? r.h, 0);
    const low = toFiniteNumber(r.low_price ?? r.low ?? r.l, 0);
    const close = toFiniteNumber(r.close_price ?? r.close ?? r.c, 0);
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
    finedgeGet(`/ratios/${enc}`, { statement_type: 'c', ratio_type: 'pr' }),
    finedgeGet(`/financials/${enc}`, { statement_type: 'c', statement_code: 'pl', period: 'annual' }),
    finedgeGet(`/shareholdings/summary/${enc}`, { period: 'quarterly' }),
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
