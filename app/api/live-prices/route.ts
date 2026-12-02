import { NextResponse } from 'next/server';
import { INITIAL_SEED_ITEMS } from '@/lib/seedData';

export const dynamic = 'force-dynamic';

export interface LivePriceResponse {
  instrumentToken: number;
  symbol: string;
  ltp: number;
  change: number;
  changePercent: number;
  timestamp: number;
}

// In-memory cache for fast sub-50ms responses
let cachedPayload: LivePriceResponse[] | null = null;
let lastCacheTimestamp = 0;
const CACHE_TTL_MS = 2500; // 2.5-second cache (India Zerodha/Yahoo, Crypto, Forex, UAE)

// Dedicated Twelve Data US cache (3-min during US market hours, 30-min off-hours) + per-key 429 circuit-breaker until 00:00 UTC
// 7 stocks × 20/hr × 6.5h = 910 credits (open) + 7 × 2/hr × 17.5h = 245 (closed) = ~1,155/day (< 1,600 across 2 keys, < 2,400 with 3 keys)
const TWELVE_DATA_US_OPEN_TTL_MS = 3 * 60 * 1000;
const TWELVE_DATA_US_CLOSED_TTL_MS = 30 * 60 * 1000;
let tdUsStockCache = new Map<string, LivePriceResponse>();
let tdUsLastFetchTs = 0;
let tdUsFetchInFlight: Promise<void> | null = null;
const tdExhaustedUntilUtcMs = new Map<string, number>();

function isUsMarketOpenNow(nowMs: number): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(nowMs));
  const weekday = parts.find((p) => p.type === 'weekday')?.value || '';
  if (weekday === 'Sat' || weekday === 'Sun') return false;
  const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
  const totalMin = hour * 60 + minute;
  return totalMin >= 9 * 60 + 25 && totalMin <= 16 * 60 + 5;
}

function getNextUtcMidnightMs(nowMs: number): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}

function getAvailableTwelveDataKeys(nowMs: number): string[] {
  const seen = new Set<string>();
  const raw = [
    (process.env.TWELVE_DATA_API_KEY || '').trim(),
    (process.env.TWELVE_DATA_BACKUP_KEY || '').trim(),
    (process.env.TWELVE_DATA_KEY_3 || process.env.TWELVE_DATA_API_KEY_3 || '').trim(),
  ];
  const active: string[] = [];
  for (const key of raw) {
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const blockedUntil = tdExhaustedUntilUtcMs.get(key) || 0;
    if (blockedUntil <= nowMs) {
      if (blockedUntil > 0) tdExhaustedUntilUtcMs.delete(key);
      active.push(key);
    }
  }
  return active;
}

function isTwelveDataDailyExhausted(httpStatus: number, data: any): boolean {
  if (httpStatus === 429) return true;
  if (data && typeof data === 'object') {
    if (Number(data.code) === 429) return true;
    const msg = typeof data.message === 'string' ? data.message.toLowerCase() : '';
    if (data.status === 'error' && (msg.includes('run out of api credits') || msg.includes('daily limit'))) {
      return true;
    }
  }
  return false;
}

// ─── 1. ZERODHA (INDIA) MAPPING ─────────────────────────────────────────────
const INDIAN_YAHOO_MAP: Record<string, string> = {
  'NIFTY': '^NSEI',
  'NIFTY 50': '^NSEI',
  'BANKNIFTY': '^NSEBANK',
  'BANK NIFTY': '^NSEBANK',
  'SENSEX': '^BSESN',
  'BSE SENSEX': '^BSESN',
  'FINNIFTY': 'NIFTY_FIN_SERVICE.NS',
  'NIFTY FINANCIAL': 'NIFTY_FIN_SERVICE.NS',
  'MIDCPNIFTY': 'NIFTY_MID_SELECT.NS',
  'BANKEX': 'BSE-BANK.BO',
  'INDIAVIX': '^INDIAVIX',
  'RELIANCE': 'RELIANCE.NS',
  'TCS': 'TCS.NS',
  'HDFCBANK': 'HDFCBANK.NS',
  'INFY': 'INFY.NS',
  'ICICIBANK': 'ICICIBANK.NS',
  'TATAMOTORS': 'TMPV.NS',
  'SBIN': 'SBIN.NS',
  'BHARTIARTL': 'BHARTIARTL.NS',
  'ITC': 'ITC.NS',
  'LT': 'LT.NS',
};

// ─── 2. YAHOO FINANCE FOREX & COMMODITIES MAPPING (24/5) ────────────────────
const COMMODITY_FOREX_YAHOO_MAP: Record<string, string> = {
  // Commodities
  'GOLD': 'GC=F',
  'XAU/USD': 'GC=F',
  'XAUUSD': 'GC=F',
  'SILVER': 'SI=F',
  'XAG/USD': 'SI=F',
  'XAGUSD': 'SI=F',
  'COPPER': 'HG=F',
  'PLATINUM': 'PL=F',
  'CRUDEOIL': 'CL=F',
  'CRUDE OIL': 'CL=F',
  'WTI': 'CL=F',
  'WTI CRUDE': 'CL=F',
  'BRENT': 'BZ=F',
  'BRENT CRUDE': 'BZ=F',
  'NATGAS': 'NG=F',
  'NATURAL GAS': 'NG=F',

  // Major Forex Pairs
  'EUR/USD': 'EURUSD=X',
  'EURUSD': 'EURUSD=X',
  'GBP/USD': 'GBPUSD=X',
  'GBPUSD': 'GBPUSD=X',
  'USD/JPY': 'JPY=X',
  'USDJPY': 'JPY=X',
  'USD/INR': 'INR=X',
  'USDINR': 'INR=X',
  'USD/CAD': 'CAD=X',
  'USDCAD': 'CAD=X',
  'UADCAD': 'CAD=X',
  'AUD/CAD': 'AUDCAD=X',
  'AUDCAD': 'AUDCAD=X',
  'USD/CHF': 'CHF=X',
  'USDCHF': 'CHF=X',
  'AUD/USD': 'AUDUSD=X',
  'AUDUSD': 'AUDUSD=X',
  'USD/AED': 'AED=X',
  'USDAED': 'AED=X',
};

// ─── 3. CRYPTO SYMBOLS (BINANCE) ────────────────────────────────────────────
const US_STOCKS = ['NVDA', 'AAPL', 'MSFT', 'TSLA', 'AMZN', 'META', 'GOOGL'];
const US_INDEX_YAHOO: Record<string, string> = {
  'SPX': '^GSPC',
  'S&P 500': '^GSPC',
  'DJI': '^DJI',
  'DOW JONES': '^DJI',
  'NASDAQ': '^IXIC',
  'NDX': '^NDX',
  'NASDAQ 100': '^NDX',
  'VIX': '^VIX',
};

// UAE Stocks & Indices (Live 2.5s Yahoo Finance — 0 Twelve Data credits)
const UAE_YAHOO_MAP: Record<string, string> = {
  'EMAAR': 'EMAAR.AE',
  'DEWA': 'DEWA.AE',
  'SALIK': 'SALIK.AE',
  'DIB': 'DIB.AE',
  'DFMGI': 'DFMGI.AE',
  'ADXGI': 'FADGI.FGI',
  'ADX': 'FADGI.FGI',
  'ENBD': 'EMIRATESNBD.AE',
  'EMIRATESNBD': 'EMIRATESNBD.AE',
  'AIRARABIA': 'AIRARABIA.AE',
  'DFM': 'DFM.AE',
};

export async function GET() {
  const now = Date.now();

  // 1. Serve fresh cache if within TTL
  if (cachedPayload && (now - lastCacheTimestamp < CACHE_TTL_MS)) {
    return NextResponse.json(cachedPayload);
  }

  const pricesMap = new Map<string, LivePriceResponse>();

  // 2. Populate baseline seed items
  INITIAL_SEED_ITEMS.forEach((item, idx) => {
    pricesMap.set(item.symbol.toUpperCase(), {
      instrumentToken: 100000 + idx,
      symbol: item.symbol,
      ltp: item.price,
      change: item.change,
      changePercent: item.changePct,
      timestamp: now,
    });
  });

  const fetchPromises: Promise<void>[] = [];

  // ══════════════════════════════════════════════════════════════════════════
  // DOMAIN 1: INDIA -> EXACT NSE/BSE QUOTES VIA YAHOO FINANCE
  // ══════════════════════════════════════════════════════════════════════════
  fetchPromises.push((async () => {
    const indianFetches = Object.entries(INDIAN_YAHOO_MAP).map(async ([symbol, yahooSym], idx) => {
        try {
          const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?interval=1d&range=2d`, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
            cache: 'no-store',
            signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(3000) : undefined,
          });
          if (!res.ok) return;
          const data = await res.json();
          const meta = data?.chart?.result?.[0]?.meta;
          if (!meta || typeof meta.regularMarketPrice !== 'number' || meta.regularMarketPrice <= 0) return;

          const quotes = data?.chart?.result?.[0]?.indicators?.quote?.[0];
          const closes = quotes?.close ? quotes.close.filter((x: any) => typeof x === 'number' && !isNaN(x)) : [];
          const ltp = meta.regularMarketPrice;
          const prevClose = closes.length >= 2 ? closes[closes.length - 2] : (meta.chartPreviousClose || ltp);
          const change = +(ltp - prevClose).toFixed(2);
          const changePercent = +(((ltp - prevClose) / Math.max(0.001, prevClose)) * 100).toFixed(2);
          const timestamp = (meta.regularMarketTime || Math.floor(now / 1000)) * 1000;

          const cleanUpper = symbol.toUpperCase();
          const entry: LivePriceResponse = {
            instrumentToken: 300000 + idx,
            symbol,
            ltp,
            change,
            changePercent,
            timestamp,
          };
          pricesMap.set(cleanUpper, entry);

          if (cleanUpper === 'NIFTY') {
            pricesMap.set('NIFTY 50', { ...entry, symbol: 'NIFTY 50' });
            pricesMap.set('NIFTY50', { ...entry, symbol: 'NIFTY50' });
          }
          if (cleanUpper === 'BANKNIFTY') {
            pricesMap.set('BANK NIFTY', { ...entry, symbol: 'BANK NIFTY' });
          }
          if (cleanUpper === 'FINNIFTY') {
            pricesMap.set('NIFTY FINANCIAL', { ...entry, symbol: 'NIFTY FINANCIAL' });
          }
          if (cleanUpper === 'SENSEX') {
            pricesMap.set('BSE SENSEX', { ...entry, symbol: 'BSE SENSEX' });
          }
        } catch (_err) {}
      });
      await Promise.all(indianFetches);
  })());

  // ══════════════════════════════════════════════════════════════════════════
  // DOMAIN 2: CRYPTO -> BINANCE (24/7 Dual Endpoint API)
  // ══════════════════════════════════════════════════════════════════════════
  fetchPromises.push((async () => {
    const baseUrls = ['https://api.binance.com/api/v3', 'https://api.binance.us/api/v3'];
    let fetched = false;

    for (const baseUrl of baseUrls) {
      if (fetched) break;
      try {
        const pairs = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'DOGEUSDT', 'SHIBUSDT', 'XRPUSDT', 'ADAUSDT', 'AVAXUSDT', 'DOTUSDT', 'LINKUSDT', 'POLUSDT'];
        const symbolsParam = encodeURIComponent(JSON.stringify(pairs));
        const res = await fetch(`${baseUrl}/ticker/24hr?symbols=${symbolsParam}`, {
          cache: 'no-store',
          signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(3000) : undefined,
        });

        if (res.ok) {
          const tickers = await res.json();
          if (Array.isArray(tickers) && tickers.length > 0) {
            fetched = true;
            for (const t of tickers) {
              const price = parseFloat(t.lastPrice);
              const pct = parseFloat(t.priceChangePercent);
              const chg = parseFloat(t.priceChange);
              if (!isNaN(price) && price > 0) {
                const rawCoin = t.symbol.replace(/USDT$/, '').replace(/-USD$/, '');
                const cleanSym = rawCoin === 'POL' ? 'MATIC' : rawCoin;
                const decimals = price < 0.01 ? 7 : price < 2 ? 4 : price < 20 ? 3 : 2;

                const entry: LivePriceResponse = {
                  instrumentToken: 400000,
                  symbol: cleanSym,
                  ltp: +price.toFixed(decimals),
                  change: !isNaN(chg) ? +chg.toFixed(decimals) : 0,
                  changePercent: !isNaN(pct) ? +pct.toFixed(2) : 0,
                  timestamp: t.closeTime || now,
                };

                pricesMap.set(cleanSym, entry);
                pricesMap.set(`${cleanSym}USDT`, entry);
                pricesMap.set(`${cleanSym}-USD`, entry);
                if (cleanSym === 'MATIC') {
                  pricesMap.set('POL', entry);
                  pricesMap.set('POLUSDT', entry);
                }
              }
            }
          }
        }
      } catch (_err) {}
    }
  })());

  // ══════════════════════════════════════════════════════════════════════════
  // DOMAIN 3: FOREX & COMMODITIES -> YAHOO FINANCE (Exact 1-Day Daily Return)
  // ══════════════════════════════════════════════════════════════════════════
  fetchPromises.push((async () => {
    const cfFetches = Object.entries(COMMODITY_FOREX_YAHOO_MAP).map(async ([symbol, yahooSym], idx) => {
      try {
        const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?interval=1d&range=2d`, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          cache: 'no-store',
          signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(3000) : undefined,
        });
        if (!res.ok) return;
        const data = await res.json();
        const meta = data?.chart?.result?.[0]?.meta;
        if (!meta || typeof meta.regularMarketPrice !== 'number' || meta.regularMarketPrice <= 0) return;

        const quotes = data?.chart?.result?.[0]?.indicators?.quote?.[0];
        const closes = quotes?.close ? quotes.close.filter((x: any) => typeof x === 'number' && !isNaN(x)) : [];
        const ltp = meta.regularMarketPrice;
        // Use true yesterday close from 2d series for accurate daily percentage fluctuation
        const prevClose = closes.length >= 2 ? closes[closes.length - 2] : (meta.chartPreviousClose || ltp);
        const isForex = yahooSym.includes('=X');
        const decimals = isForex ? (ltp < 2 ? 4 : 2) : 2;
        const change = +(ltp - prevClose).toFixed(decimals);
        const changePercent = +(((ltp - prevClose) / Math.max(0.0001, prevClose)) * 100).toFixed(2);
        const timestamp = (meta.regularMarketTime || Math.floor(now / 1000)) * 1000;

        pricesMap.set(symbol.toUpperCase(), {
          instrumentToken: 500000 + idx,
          symbol,
          ltp: +ltp.toFixed(decimals),
          change,
          changePercent,
          timestamp,
        });
      } catch (_err) {}
    });
    await Promise.all(cfFetches);
  })());

  // ══════════════════════════════════════════════════════════════════════════
  // DOMAIN 4: US STOCKS & INDICES -> TWELVE DATA (5-min cache + 429 circuit-breaker)
  // ══════════════════════════════════════════════════════════════════════════
  fetchPromises.push((async () => {
    // 1. Serve 7 US Strategic Stocks from dedicated 5-minute Twelve Data cache when fresh
    const missingStocks = new Set(US_STOCKS);
    const applyCachedTdStocks = () => {
      for (const sym of US_STOCKS) {
        const cachedItem = tdUsStockCache.get(sym);
        if (cachedItem) {
          pricesMap.set(sym, cachedItem);
          missingStocks.delete(sym);
        }
      }
    };

    const tdCacheTtlMs = isUsMarketOpenNow(now) ? TWELVE_DATA_US_OPEN_TTL_MS : TWELVE_DATA_US_CLOSED_TTL_MS;
    if (now - tdUsLastFetchTs < tdCacheTtlMs && tdUsStockCache.size > 0) {
      applyCachedTdStocks();
    } else {
      // Deduplicate concurrent refreshes when the 5-minute cache window rolls over
      if (!tdUsFetchInFlight) {
        tdUsFetchInFlight = (async () => {
          const fetchNow = Date.now();
          const candidateKeys = getAvailableTwelveDataKeys(fetchNow);
          const symbolsBatch = US_STOCKS.join(',');
          const freshMap = new Map<string, LivePriceResponse>();

          for (const apiKey of candidateKeys) {
            try {
              const res = await fetch(
                `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(symbolsBatch)}&apikey=${encodeURIComponent(apiKey)}`,
                {
                  cache: 'no-store',
                  signal:
                    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
                      ? AbortSignal.timeout(3000)
                      : undefined,
                }
              );
              let data: any = null;
              try {
                data = await res.json();
              } catch (_jsonErr) {}

              // Circuit-breaker: if this key hit 429 / daily credit cap, block it until 00:00 UTC & rotate to backup key
              if (isTwelveDataDailyExhausted(res.status, data)) {
                tdExhaustedUntilUtcMs.set(apiKey, getNextUtcMidnightMs(fetchNow));
                continue;
              }

              if (res.ok && data && typeof data === 'object') {
                US_STOCKS.forEach((sym, idx) => {
                  const item = data[sym];
                  if (item && item.close) {
                    const price = parseFloat(item.close);
                    const change = parseFloat(item.change || '0');
                    const changePct = parseFloat(item.percent_change || '0');
                    if (!isNaN(price) && price > 0) {
                      freshMap.set(sym, {
                        instrumentToken: 600000 + idx,
                        symbol: sym,
                        ltp: +price.toFixed(2),
                        change: !isNaN(change) ? +change.toFixed(2) : 0,
                        changePercent: !isNaN(changePct) ? +changePct.toFixed(2) : 0,
                        timestamp: item.timestamp ? item.timestamp * 1000 : fetchNow,
                      });
                    }
                  }
                });
                if (freshMap.size > 0) {
                  tdUsStockCache = freshMap;
                  break;
                }
              }
            } catch (_err) {}
          }

          // Advance cache timestamp even when all keys are exhausted so Yahoo fallback serves cleanly without hammering Twelve Data
          tdUsLastFetchTs = fetchNow;
        })().finally(() => {
          tdUsFetchInFlight = null;
        });
      }

      await tdUsFetchInFlight;
      if (tdUsStockCache.size > 0) {
        applyCachedTdStocks();
      }
    }

    // Fallback to Yahoo Finance (1-day daily return) for any US stock missing or rate-limited
    if (missingStocks.size > 0) {
      const fbFetches = Array.from(missingStocks).map(async (sym, idx) => {
        try {
          const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=2d`, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            cache: 'no-store',
            signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(2500) : undefined,
          });
          if (!res.ok) return;
          const data = await res.json();
          const meta = data?.chart?.result?.[0]?.meta;
          if (!meta || typeof meta.regularMarketPrice !== 'number' || meta.regularMarketPrice <= 0) return;
          const quotes = data?.chart?.result?.[0]?.indicators?.quote?.[0];
          const closes = quotes?.close ? quotes.close.filter((x: any) => typeof x === 'number' && !isNaN(x)) : [];
          const ltp = +meta.regularMarketPrice.toFixed(2);
          const prevClose = closes.length >= 2 ? closes[closes.length - 2] : (meta.chartPreviousClose || ltp);
          const change = +(ltp - prevClose).toFixed(2);
          const changePercent = +(((ltp - prevClose) / Math.max(0.01, prevClose)) * 100).toFixed(2);
          pricesMap.set(sym, {
            instrumentToken: 600000 + idx,
            symbol: sym,
            ltp,
            change,
            changePercent,
            timestamp: (meta.regularMarketTime || Math.floor(now / 1000)) * 1000,
          });
        } catch (_fErr) {}
      });
      await Promise.all(fbFetches);
    }

    // 2. Authentic Spot Benchmarks for Cash Indices (^GSPC, ^IXIC, ^DJI, ^VIX)
    const indexFetches = Object.entries(US_INDEX_YAHOO).map(async ([symbol, yahooSym], idx) => {
      try {
        const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?interval=1d&range=2d`, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          cache: 'no-store',
          signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(2500) : undefined,
        });
        if (!res.ok) return;
        const data = await res.json();
        const meta = data?.chart?.result?.[0]?.meta;
        if (!meta || typeof meta.regularMarketPrice !== 'number' || meta.regularMarketPrice <= 0) return;

        const quotes = data?.chart?.result?.[0]?.indicators?.quote?.[0];
        const closes = quotes?.close ? quotes.close.filter((x: any) => typeof x === 'number' && !isNaN(x)) : [];
        const ltp = +meta.regularMarketPrice.toFixed(2);
        const prevClose = closes.length >= 2 ? closes[closes.length - 2] : (meta.chartPreviousClose || ltp);
        const change = +(ltp - prevClose).toFixed(2);
        const changePercent = +(((ltp - prevClose) / Math.max(0.01, prevClose)) * 100).toFixed(2);
        const timestamp = (meta.regularMarketTime || Math.floor(now / 1000)) * 1000;

        pricesMap.set(symbol.toUpperCase(), {
          instrumentToken: 650000 + idx,
          symbol,
          ltp,
          change,
          changePercent,
          timestamp,
        });
      } catch (_err) {}
    });

    await Promise.all(indexFetches);
  })());

  // ══════════════════════════════════════════════════════════════════════════
  // UAE STOCKS & INDICES
  // ══════════════════════════════════════════════════════════════════════════
  fetchPromises.push((async () => {
    const uaeFetches = Object.entries(UAE_YAHOO_MAP).map(async ([symbol, yahooSym], idx) => {
      try {
        const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?interval=1d&range=2d`, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          cache: 'no-store',
          signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(2500) : undefined,
        });
        if (!res.ok) return;
        const data = await res.json();
        const meta = data?.chart?.result?.[0]?.meta;
        if (!meta || typeof meta.regularMarketPrice !== 'number' || meta.regularMarketPrice <= 0) return;

        const quotes = data?.chart?.result?.[0]?.indicators?.quote?.[0];
        const closes = quotes?.close ? quotes.close.filter((x: any) => typeof x === 'number' && !isNaN(x)) : [];
        const ltp = meta.regularMarketPrice;
        const prevClose = closes.length >= 2 ? closes[closes.length - 2] : (meta.chartPreviousClose || ltp);
        const change = +(ltp - prevClose).toFixed(2);
        const changePercent = +(((ltp - prevClose) / Math.max(0.001, prevClose)) * 100).toFixed(2);
        const timestamp = (meta.regularMarketTime || Math.floor(now / 1000)) * 1000;

        pricesMap.set(symbol.toUpperCase(), {
          instrumentToken: 700000 + idx,
          symbol,
          ltp: +ltp.toFixed(2),
          change,
          changePercent,
          timestamp,
        });
      } catch (_err) {}
    });
    await Promise.all(uaeFetches);
  })());

  await Promise.all(fetchPromises);

  const result = Array.from(pricesMap.values());
  cachedPayload = result;
  lastCacheTimestamp = Date.now();

  return NextResponse.json(result);
}
