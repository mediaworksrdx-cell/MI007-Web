import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const TRADE_ENGINE_URL = (process.env.TRADE_ENGINE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');

let lastGoodMacros: any[] | null = null;
let lastFetchTs = 0;
const PROXY_CACHE_TTL_MS = 10_000;

export async function GET() {
  const now = Date.now();
  if (lastGoodMacros && now - lastFetchTs < PROXY_CACHE_TTL_MS) {
    return NextResponse.json(lastGoodMacros);
  }

  try {
    const res = await fetch(`${TRADE_ENGINE_URL}/macro-data`, {
      cache: 'no-store',
      signal:
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(4000)
          : undefined,
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        lastGoodMacros = data;
        lastFetchTs = now;
        return NextResponse.json(data);
      }
    }
  } catch (err) {
    console.warn('[API /api/macro-data] Trade Engine proxy warning:', err);
  }

  return NextResponse.json(lastGoodMacros || []);
}
