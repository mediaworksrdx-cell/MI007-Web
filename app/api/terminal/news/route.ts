// ─── Real-Time Market News API Route ──────────────────────────────────────────
// Aggregates verified financial news, automatic ticker tagging, and sentiment scoring.

import { NextRequest, NextResponse } from 'next/server';
import {
  fetchLiveMarketNews,
  filterMarketNews,
  NewsCategory,
} from '@/lib/terminal/marketNewsData';

const TRADE_ENGINE_URL = process.env.TRADE_ENGINE_URL || 'https://synthetixanalytics.com';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const category = (searchParams.get('category') || 'ALL') as NewsCategory;
    const market = (searchParams.get('market') || 'ALL') as 'ALL' | 'INDIA' | 'USA' | 'UAE' | 'GLOBAL';
    const search = searchParams.get('q') || '';
    const ticker = searchParams.get('ticker') || '';
    const rawLimit = parseInt(searchParams.get('limit') || '60', 10);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(120, rawLimit) : 60;
    const forceRefresh = searchParams.get('refresh') === '1' || searchParams.get('force') === '1';

    // 1. Primary: Multi-Wire Live Financial RSS Aggregator (ET, LiveMint, CNBC, MarketWatch, Investing, CoinDesk, CoinTelegraph, UAE)
    const allNews = await fetchLiveMarketNews(forceRefresh);

    if (allNews.length > 0) {
      const filtered = filterMarketNews(allNews, {
        category,
        market,
        search,
        ticker,
        limit,
      });

      const breakingNews = allNews.filter(n => n.isBreaking);

      return NextResponse.json(
        {
          success: true,
          isLive: true,
          source: 'LIVE_MULTI_WIRE_AGGREGATOR',
          total: filtered.length,
          category,
          market,
          breaking: breakingNews.slice(0, 3),
          news: filtered,
          timestamp: new Date().toISOString(),
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 2. Failover: Query Kotlin JVM Trade Engine
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      const remoteRes = await fetch(`${TRADE_ENGINE_URL}/news?${searchParams.toString()}`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeoutId);

      if (remoteRes.ok) {
        const remoteNews = await remoteRes.json();
        if (Array.isArray(remoteNews) && remoteNews.length > 0) {
          const breaking = remoteNews.filter((n: any) => n.isBreaking);
          return NextResponse.json(
            {
              success: true,
              isLive: true,
              source: 'TRADE_ENGINE_KOTLIN',
              total: remoteNews.length,
              category,
              market,
              breaking: breaking.slice(0, 3),
              news: remoteNews,
              timestamp: new Date().toISOString(),
            },
            { headers: { 'Cache-Control': 'no-store, max-age=0' } }
          );
        }
      }
    } catch {}

    return NextResponse.json(
      {
        success: true,
        isLive: false,
        source: 'UNAVAILABLE',
        total: 0,
        category,
        market,
        breaking: [],
        news: [],
        timestamp: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to fetch market news: ${msg}` },
      { status: 500 }
    );
  }
}
