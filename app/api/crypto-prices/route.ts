import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const TRADE_ENGINE_URL = (process.env.TRADE_ENGINE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');

let lastGoodCryptos: any[] | null = null;
let lastFetchTs = 0;
const PROXY_CACHE_TTL_MS = 3000;

export async function GET() {
  const now = Date.now();
  if (lastGoodCryptos && now - lastFetchTs < PROXY_CACHE_TTL_MS) {
    return NextResponse.json(lastGoodCryptos);
  }

  try {
    const res = await fetch(`${TRADE_ENGINE_URL}/crypto-prices?vs_currencies=usd`, {
      cache: 'no-store',
      signal:
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(4000)
          : undefined,
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const normalized = data.map((c: any) => ({
          id: c.id || String(c.symbol || '').toLowerCase(),
          symbol: String(c.symbol || '').toLowerCase(),
          name: c.name || String(c.symbol || '').toUpperCase(),
          current_price: Number(c.current_price ?? c.price ?? 0),
          price_change_percentage_24h: Number(c.price_change_percentage_24h ?? c.changePercent ?? 0),
          market_cap: Number(c.market_cap ?? c.marketCap ?? 0),
        }));
        lastGoodCryptos = normalized;
        lastFetchTs = now;
        return NextResponse.json(normalized);
      }
    }
  } catch (err) {
    console.warn('[API /api/crypto-prices] Trade Engine proxy warning:', err);
  }

  return NextResponse.json(lastGoodCryptos || []);
}
