// ─── Economic Calendar API Route ──────────────────────────────────────────────
// Serves global macroeconomic indicators, scheduled central bank meetings,
// and real-time beat/miss data for India, USA, Europe, and UAE.

import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import {
  fetchLiveEconomicCalendar,
  filterEconomicEvents,
  EventRegion,
  type EconomicEvent,
} from '@/lib/terminal/economicCalendarData';

const TRADE_ENGINE_URL = process.env.TRADE_ENGINE_URL || 'https://synthetixanalytics.com';
const CALENDAR_DISK_CACHE = path.join(process.cwd(), 'data', 'economic-calendar-cache.json');
const DISK_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes shared across all PM2 workers

function readSharedCalendarCache(): { events: EconomicEvent[]; fetchedAt: number } | null {
  try {
    if (!fs.existsSync(CALENDAR_DISK_CACHE)) return null;
    const parsed = JSON.parse(fs.readFileSync(CALENDAR_DISK_CACHE, 'utf8'));
    if (Array.isArray(parsed?.events) && parsed.events.length > 0 && typeof parsed?.fetchedAt === 'number') {
      return { events: parsed.events, fetchedAt: parsed.fetchedAt };
    }
  } catch {}
  return null;
}

function writeSharedCalendarCache(events: EconomicEvent[]): void {
  try {
    const dir = path.dirname(CALENDAR_DISK_CACHE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CALENDAR_DISK_CACHE, JSON.stringify({ fetchedAt: Date.now(), events }), 'utf8');
  } catch {}
}

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const range = (searchParams.get('range') || 'all') as 'today' | 'tomorrow' | 'week' | 'all';
    const region = (searchParams.get('region') || 'ALL') as EventRegion;
    const impact = (searchParams.get('impact') || 'ALL') as 'ALL' | 'HIGH' | 'MEDIUM';
    const search = searchParams.get('q') || '';
    const forceRefresh = searchParams.get('refresh') === '1' || searchParams.get('force') === '1';

    // 1. Primary: Shared disk cache across all PM2 workers -> Live Global Macro Calendar (100+ weekly events)
    const diskCache = readSharedCalendarCache();
    let allEvents: EconomicEvent[] = [];
    if (!forceRefresh && diskCache && Date.now() - diskCache.fetchedAt < DISK_CACHE_TTL_MS) {
      allEvents = diskCache.events;
    } else {
      allEvents = await fetchLiveEconomicCalendar(forceRefresh);
      if (allEvents.length > 0) {
        writeSharedCalendarCache(allEvents);
      } else if (diskCache && diskCache.events.length > 0) {
        // Upstream rate-limited (429): serve last-known-good live calendar from disk
        allEvents = diskCache.events;
      }
    }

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
    console.error('[api]', err);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch economic calendar' },
      { status: 500 }
    );
  }
}
