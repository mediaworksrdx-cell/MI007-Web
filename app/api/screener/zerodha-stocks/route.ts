// ─── Zerodha Kite Stocks Catalog API Route ───────────────────────────────────
// Pulls, searches, and synchronizes all 3,800+ NSE equity stocks directly from Zerodha Kite.

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  getZerodhaCatalog,
  searchZerodhaStocks,
  findZerodhaStockBySymbol,
  fetchLiveZerodhaInstruments,
  getZerodhaStocksCount,
} from '@/lib/screener/zerodhaStocks';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

function isAuthorizedAdmin(request: NextRequest): boolean {
  const adminSecret = (process.env.ADMIN_SECRET || process.env.TRADE_ENGINE_SECRET || '').trim();
  if (!adminSecret) return false;
  const provided = (
    request.headers.get('x-mi007-admin-secret') ||
    request.headers.get('x-admin-secret') ||
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    ''
  ).trim();
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(adminSecret, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rate = checkRateLimit('zerodha-stocks', ip, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const searchParams = request.nextUrl.searchParams;
  const action = searchParams.get('action');
  const refresh = searchParams.get('refresh');
  const query = searchParams.get('q') || '';
  const symbol = searchParams.get('symbol') || '';
  const rawLimit = parseInt(searchParams.get('limit') || '50', 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, rawLimit), 200) : 50;

  // 1. Live synchronization action: Require admin authentication to prevent unauthenticated upstream sync abuse
  if (action === 'sync' || refresh === 'true') {
    if (!isAuthorizedAdmin(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const syncResult = await fetchLiveZerodhaInstruments();
    return NextResponse.json({
      ...syncResult,
      timestamp: new Date().toISOString(),
    });
  }

  // 2. Fetch specific symbol
  if (symbol) {
    const item = findZerodhaStockBySymbol(symbol);
    if (!item) {
      return NextResponse.json({ error: `Stock ${symbol} not found in Zerodha catalog` }, { status: 404 });
    }
    return NextResponse.json(item);
  }

  // 3. Search query across 3,800+ Zerodha stocks
  if (query) {
    const matches = searchZerodhaStocks(query, Math.min(limit, 200));
    return NextResponse.json({
      totalCatalogCount: getZerodhaStocksCount(),
      matchCount: matches.length,
      companies: matches,
    });
  }

  // 4. Default: Return sample of catalog + total count
  const catalog = getZerodhaCatalog();
  return NextResponse.json({
    totalCatalogCount: catalog.length,
    sampleCount: Math.min(limit, catalog.length),
    companies: catalog.slice(0, limit),
    source: 'Zerodha Kite Connect (NSE Instruments)',
  });
}

export async function POST(request: NextRequest) {
  if (!isAuthorizedAdmin(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // Trigger fresh pull from Zerodha
  const syncResult = await fetchLiveZerodhaInstruments();
  return NextResponse.json({
    ...syncResult,
    timestamp: new Date().toISOString(),
  });
}
