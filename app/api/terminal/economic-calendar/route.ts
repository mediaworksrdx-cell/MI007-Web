// ─── Economic Calendar API Route ──────────────────────────────────────────────
// Serves global macroeconomic indicators, scheduled central bank meetings,
// and real-time beat/miss data for India, USA, Europe, and UAE.

import { NextRequest, NextResponse } from 'next/server';
import {
  fetchLiveEconomicCalendar,
  filterEconomicEvents,
  EventRegion,
} from '@/lib/terminal/economicCalendarData';

const TRADE_ENGINE_URL = process.env.TRADE_ENGINE_URL || 'https://synthetixanalytics.com';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const range = (searchParams.get('range') || 'all') as 'today' | 'tomorrow' | 'week' | 'all';
    const region = (searchParams.get('region') || 'ALL') as EventRegion;
    const impact = (searchParams.get('impact') || 'ALL') as 'ALL' | 'HIGH' | 'MEDIUM';
    const search = searchParams.get('q') || '';
    const forceRefresh = searchParams.get('refresh') === '1' || searchParams.get('force') === '1';

    // 1. Primary: Live Global Macro Calendar (FairEconomy / ForexFactory real-time weekly schedule)
    const allEvents = await fetchLiveEconomicCalendar(forceRefresh);

    if (allEvents.length > 0) {
      const filtered = filterEconomicEvents(allEvents, {
        range,
        region,
        impact,
        search,
      });

      const now = Date.now();
      const upcomingHighImpact = allEvents
        .filter(e => e.impact === 'HIGH' && e.timestamp > now)
        .sort((a, b) => a.timestamp - b.timestamp)[0] || null;

      return NextResponse.json(
        {
          success: true,
          isLive: true,
          source: 'LIVE_MACRO_FEED',
          total: filtered.length,
          range,
          region,
          impact,
          nextHighImpact: upcomingHighImpact,
          events: filtered,
          timestamp: new Date().toISOString(),
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 2. Failover: Query Kotlin JVM Trade Engine (only if primary live calendar is unreachable)
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);
      const remoteRes = await fetch(`${TRADE_ENGINE_URL}/economic-calendar?${searchParams.toString()}`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeoutId);

      if (remoteRes.ok) {
        const remoteEvents = await remoteRes.json();
        if (Array.isArray(remoteEvents) && remoteEvents.length > 0) {
          const now = Date.now();
          const upcomingHighImpact = remoteEvents
            .filter((e: any) => e.impact === 'HIGH' && e.timestamp > now)
            .sort((a: any, b: any) => a.timestamp - b.timestamp)[0] || null;

          return NextResponse.json(
            {
              success: true,
              isLive: true,
              source: 'TRADE_ENGINE_KOTLIN',
              total: remoteEvents.length,
              range,
              region,
              impact,
              nextHighImpact: upcomingHighImpact,
              events: remoteEvents,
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
        range,
        region,
        impact,
        nextHighImpact: null,
        events: [],
        timestamp: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to fetch economic calendar: ${msg}` },
      { status: 500 }
    );
  }
}
