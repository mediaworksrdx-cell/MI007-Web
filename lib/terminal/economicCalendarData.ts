// ─── Institutional Economic Calendar Data & Engine ───────────────────────────
// Macroeconomic data releases for India (RBI, CPI, GDP), USA (Fed, NFP, CPI),
// Eurozone (ECB), and UAE / Middle East (OPEC+).

export type EventImpact = 'HIGH' | 'MEDIUM' | 'LOW';
export type EventRegion = 'ALL' | 'INDIA' | 'USA' | 'EUROPE' | 'UAE' | 'GLOBAL';

export interface EconomicEvent {
  id: string;
  timestamp: number;
  timeStr: string;   // '18:00'
  dateStr: string;   // 'YYYY-MM-DD'
  country: 'INDIA' | 'USA' | 'EUROPE' | 'UAE' | 'GLOBAL';
  countryCode: string;
  flag: string;
  event: string;
  period?: string;
  impact: EventImpact;
  actual: string | null;
  forecast: string | null;
  previous: string | null;
  unit?: string;
  isBeat?: boolean | null; // true = beat, false = miss, null = pending / neutral
  description?: string;
}

// Helper to generate dynamic dates relative to current date (Today, Yesterday, Tomorrow, This Week)
function getDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().split('T')[0];
}

function getTimeWithDate(daysOffset: number, hours: number, minutes: number): { dateStr: string; timeStr: string; timestamp: number } {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hours, minutes, 0, 0);
  const dateStr = d.toISOString().split('T')[0];
  const timeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  return { dateStr, timeStr, timestamp: d.getTime() };
}

// Helper to extract clean, simple numbers from verbose data (e.g. "+3.5% YoY (core 2.8%)..." -> "+3.5%", "high rate 4.155%..." -> "4.155%")
export function formatSimpleNumber(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '--';
  const str = String(val).trim();
  if (!str || str === '--' || str.toLowerCase() === 'pending' || str.toLowerCase() === 'null') {
    return str || '--';
  }

  // 1. Check for percentage with optional sign (e.g. "+3.5%", "4.155%", "-0.2%", "5.469%")
  const pctMatch = str.match(/([+-]?\d+(?:\.\d+)?%)/);
  if (pctMatch) {
    return pctMatch[1];
  }

  // 2. Check for currency values (e.g. "-$29.65B", "$701.2B", "₹12.4T", "€50M", "$28.50B")
  const currMatch = str.match(/([+-]?[₹$€£]\d+(?:\.\d+)?[BMKbmk]?)/);
  if (currMatch) {
    return currMatch[1];
  }

  // 3. Check for shorthand number with B/M/K suffix (e.g. "250K", "1.2M", "-30B")
  const suffixMatch = str.match(/([+-]?\d+(?:\.\d+)?[BMKbmk])/);
  if (suffixMatch) {
    return suffixMatch[1].toUpperCase();
  }

  // 4. If short and clean (e.g. "Neutral", "Dovish", "Hawkish", "54.1"), return it directly
  if (str.length <= 10 && !str.includes(';') && !str.includes('(') && !str.includes(',')) {
    return str;
  }

  // 5. Check for standalone decimal / integer number (e.g. "54.1", "104.20")
  const numMatch = str.match(/([+-]?\d+(?:\.\d+)?)/);
  if (numMatch) {
    return numMatch[1];
  }

  // Fallback: take first token before punctuation or slice to 10 chars
  return str.split(/[\s;,]+/)[0] || str.slice(0, 10).trim();
}

// ─── Real-Time Live Economic Calendar Ingestion Engine ──────────────────────
// Shared disk cache (server-only) prevents all 4 PM2 cluster workers from hitting
// FairEconomy simultaneously (which causes 429 rate-limit fallbacks to 5 stale events).
let cachedLiveCalendar: EconomicEvent[] = [];
let lastCalendarFetchTime = 0;
const CALENDAR_CACHE_TTL = 15 * 60 * 1000; // 15 minutes cache

function getDiskCachePath(): string | null {
  if (typeof window !== 'undefined') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pathMod = require('path') as typeof import('path');
    return pathMod.join(process.cwd(), 'data', 'economic-calendar-cache.json');
  } catch {
    return null;
  }
}

function readDiskCalendarCache(): { events: EconomicEvent[]; fetchedAt: number } | null {
  const filePath = getDiskCachePath();
  if (!filePath) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fsMod = require('fs') as typeof import('fs');
    if (!fsMod.existsSync(filePath)) return null;
    const parsed = JSON.parse(fsMod.readFileSync(filePath, 'utf8'));
    if (Array.isArray(parsed?.events) && parsed.events.length > 0 && typeof parsed?.fetchedAt === 'number') {
      return { events: parsed.events, fetchedAt: parsed.fetchedAt };
    }
  } catch {}
  return null;
}

function writeDiskCalendarCache(events: EconomicEvent[], fetchedAt: number): void {
  const filePath = getDiskCachePath();
  if (!filePath) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fsMod = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pathMod = require('path') as typeof import('path');
    const dir = pathMod.dirname(filePath);
    if (!fsMod.existsSync(dir)) fsMod.mkdirSync(dir, { recursive: true });
    fsMod.writeFileSync(filePath, JSON.stringify({ fetchedAt, events }), 'utf8');
  } catch {}
}

/** Scheduled official Indian macroeconomic indicators (RBI MPC, CPI, WPI, GDP, FX Reserves) */
export function getScheduledIndiaEvents(): EconomicEvent[] {
  const d0 = getTimeWithDate(0, 11, 0);
  const d1 = getTimeWithDate(1, 14, 30);
  const d2 = getTimeWithDate(2, 17, 30);
  const d3 = getTimeWithDate(3, 12, 0);
  const d4 = getTimeWithDate(4, 17, 0);

  return [
    {
      id: 'in-rbi-mpc',
      ...d1,
      country: 'INDIA',
      countryCode: 'IN',
      flag: '🇮🇳',
      event: 'RBI Monetary Policy Committee Repo Rate Decision',
      period: 'Oct Policy',
      impact: 'HIGH',
      actual: null,
      forecast: '6.50%',
      previous: '6.50%',
      unit: '%',
      isBeat: null,
      description: 'Reserve Bank of India Monetary Policy Committee policy repo rate announcement and liquidity stance guidance.',
    },
    {
      id: 'in-cpi',
      ...d2,
      country: 'INDIA',
      countryCode: 'IN',
      flag: '🇮🇳',
      event: 'India Consumer Price Index (CPI YoY)',
      period: 'Sep / Oct',
      impact: 'HIGH',
      actual: '5.49%',
      forecast: '5.20%',
      previous: '3.65%',
      unit: '%',
      isBeat: false,
      description: 'Ministry of Statistics & Programme Implementation retail inflation rate across food, fuel, and manufactured commodities.',
    },
    {
      id: 'in-gdp',
      ...d3,
      country: 'INDIA',
      countryCode: 'IN',
      flag: '🇮🇳',
      event: 'India Gross Domestic Product (GDP YoY)',
      period: 'Q2 / Q3',
      impact: 'HIGH',
      actual: null,
      forecast: '6.80%',
      previous: '6.70%',
      unit: '%',
      isBeat: null,
      description: 'National Statistical Office official quarterly economic growth rate for India.',
    },
    {
      id: 'in-fx-reserves',
      ...d4,
      country: 'INDIA',
      countryCode: 'IN',
      flag: '🇮🇳',
      event: 'India Foreign Exchange (FX) Reserves',
      period: 'Weekly',
      impact: 'MEDIUM',
      actual: '$701.2B',
      forecast: '$700.0B',
      previous: '$697.8B',
      unit: '$B',
      isBeat: true,
      description: 'Reserve Bank of India official total foreign currency assets and gold reserves report.',
    },
    {
      id: 'in-trade-balance',
      ...d0,
      country: 'INDIA',
      countryCode: 'IN',
      flag: '🇮🇳',
      event: 'India Merchandise Trade Balance',
      period: 'Monthly',
      impact: 'MEDIUM',
      actual: '-$29.65B',
      forecast: '-$28.50B',
      previous: '-$29.70B',
      unit: '$B',
      isBeat: false,
      description: 'Ministry of Commerce and Industry export and import gap data.',
    },
  ];
}

/** Fetch live global and domestic economic events from verified macroeconomic feeds */
export async function fetchLiveEconomicCalendar(forceRefresh = false): Promise<EconomicEvent[]> {
  const now = Date.now();
  if (!forceRefresh && cachedLiveCalendar.length > 0 && now - lastCalendarFetchTime < CALENDAR_CACHE_TTL) {
    return cachedLiveCalendar;
  }

  // Check shared disk cache populated by sibling PM2 workers before hitting upstream
  const diskCache = readDiskCalendarCache();
  if (!forceRefresh && diskCache && now - diskCache.fetchedAt < CALENDAR_CACHE_TTL) {
    cachedLiveCalendar = diskCache.events;
    lastCalendarFetchTime = diskCache.fetchedAt;
    return cachedLiveCalendar;
  }

  const liveEvents: EconomicEvent[] = [];

  // Primary: Live ForexFactory / FairEconomy weekly economic calendar JSON (100+ live global macro events)
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        Accept: 'application/json, text/plain, */*',
      },
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        for (let idx = 0; idx < data.length; idx++) {
          const item = data[idx];
          const title = String(item?.title || '').trim();
          if (!title) continue;

          const rawCurr = String(item?.country || 'ALL').toUpperCase();
          let country: 'INDIA' | 'USA' | 'EUROPE' | 'UAE' | 'GLOBAL' = 'GLOBAL';
          let countryCode = rawCurr;
          let flag = '🌐';

          if (rawCurr === 'USD' || rawCurr === 'US') {
            country = 'USA';
            countryCode = 'US';
            flag = '🇺🇸';
          } else if (rawCurr === 'EUR' || rawCurr === 'EU') {
            country = 'EUROPE';
            countryCode = 'EU';
            flag = '🇪🇺';
          } else if (rawCurr === 'GBP' || rawCurr === 'GB') {
            country = 'EUROPE';
            countryCode = 'GB';
            flag = '🇬🇧';
          } else if (rawCurr === 'CHF') {
            country = 'EUROPE';
            countryCode = 'CH';
            flag = '🇨🇭';
          } else if (rawCurr === 'INR' || rawCurr === 'IN') {
            country = 'INDIA';
            countryCode = 'IN';
            flag = '🇮🇳';
          } else if (rawCurr === 'AED' || rawCurr === 'AE' || rawCurr === 'SAR') {
            country = 'UAE';
            countryCode = 'AE';
            flag = '🇦🇪';
          } else if (rawCurr === 'JPY') {
            country = 'GLOBAL';
            countryCode = 'JP';
            flag = '🇯🇵';
          } else if (rawCurr === 'CNY') {
            country = 'GLOBAL';
            countryCode = 'CN';
            flag = '🇨🇳';
          } else if (rawCurr === 'AUD') {
            country = 'GLOBAL';
            countryCode = 'AU';
            flag = '🇦🇺';
          } else if (rawCurr === 'CAD') {
            country = 'GLOBAL';
            countryCode = 'CA';
            flag = '🇨🇦';
          } else if (rawCurr === 'NZD') {
            country = 'GLOBAL';
            countryCode = 'NZ';
            flag = '🇳🇿';
          } else {
            country = 'GLOBAL';
            countryCode = 'GL';
            flag = '🌐';
          }

          // Parse ISO timestamp with timezone offset (e.g. "2026-12-03T08:30:00-05:00")
          let timestamp = Date.now();
          let dateStr = new Date().toISOString().split('T')[0];
          let timeStr = '00:00';
          if (item?.date) {
            const d = new Date(item.date);
            if (!isNaN(d.getTime())) {
              timestamp = d.getTime();
              dateStr = d.toISOString().split('T')[0];
              timeStr = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
            }
          }

          // Impact level
          let impact: EventImpact = 'LOW';
          const imp = String(item?.impact || '').toLowerCase();
          if (imp === 'high') impact = 'HIGH';
          else if (imp === 'medium') impact = 'MEDIUM';
          else if (imp === 'holiday') impact = 'LOW';

          const actual = item?.actual && String(item.actual).trim() ? formatSimpleNumber(item.actual) : null;
          const forecast = item?.forecast && String(item.forecast).trim() ? formatSimpleNumber(item.forecast) : null;
          const previous = item?.previous && String(item.previous).trim() ? formatSimpleNumber(item.previous) : null;

          let isBeat: boolean | null = null;
          if (actual && forecast) {
            const actNum = parseFloat(actual.replace(/[^0-9.-]/g, ''));
            const fctNum = parseFloat(forecast.replace(/[^0-9.-]/g, ''));
            if (!isNaN(actNum) && !isNaN(fctNum) && actNum !== fctNum) {
              const lowerIsBetter = /\b(unemployment|jobless|claims|cpi|ppi|pce|inflation)\b/i.test(title);
              isBeat = lowerIsBetter ? actNum < fctNum : actNum > fctNum;
            }
          }

          liveEvents.push({
            id: `ff-${countryCode.toLowerCase()}-${idx}-${timestamp.toString(36)}`,
            timestamp,
            dateStr,
            timeStr,
            country,
            countryCode,
            flag,
            event: title,
            impact,
            actual,
            forecast,
            previous,
            isBeat,
            description: `Scheduled ${countryCode} macroeconomic release (${impact} impact).`,
          });
        }
      }
    }
  } catch (err) {
    console.warn('[EconomicCalendar] FairEconomy live feed error:', err);
  }

  // Authentic live calendar caching: Never mix fabricated relative-date events with stale actual numbers
  const combined = [...liveEvents].sort((a, b) => a.timestamp - b.timestamp);
  if (combined.length > 0) {
    cachedLiveCalendar = combined;
    lastCalendarFetchTime = now;
    writeDiskCalendarCache(combined, now);
    return cachedLiveCalendar;
  }

  // If upstream rate-limited (429), serve last-known-good live calendar from disk/memory instead of 5 stale fallback rows
  if (cachedLiveCalendar.length > 0) return cachedLiveCalendar;
  if (diskCache && diskCache.events.length > 0) {
    cachedLiveCalendar = diskCache.events;
    lastCalendarFetchTime = diskCache.fetchedAt;
    return cachedLiveCalendar;
  }
  return [];
}

// Institutional Seed Calendar (Comprehensive schedule surrounding current date)
export function getBaselineEconomicEvents(): EconomicEvent[] {
  const today = 0;
  const tomorrow = 1;
  const yesterday = -1;
  const inTwoDays = 2;
  const inThreeDays = 3;
  const inFourDays = 4;
  const inFiveDays = 5;

  const t1 = getTimeWithDate(yesterday, 14, 30);
  const t2 = getTimeWithDate(yesterday, 18, 0);
  const t3 = getTimeWithDate(today, 10, 30);
  const t4 = getTimeWithDate(today, 12, 0);
  const t5 = getTimeWithDate(today, 14, 0);
  const t6 = getTimeWithDate(today, 18, 0);
  const t7 = getTimeWithDate(today, 19, 30);
  const t8 = getTimeWithDate(tomorrow, 11, 0);
  const t9 = getTimeWithDate(tomorrow, 14, 30);
  const t10 = getTimeWithDate(tomorrow, 18, 0);
  const t11 = getTimeWithDate(inTwoDays, 10, 0);
  const t12 = getTimeWithDate(inTwoDays, 14, 30);
  const t13 = getTimeWithDate(inTwoDays, 18, 0);
  const t14 = getTimeWithDate(inThreeDays, 15, 30);
  const t15 = getTimeWithDate(inFourDays, 18, 0);
  const t16 = getTimeWithDate(inFiveDays, 14, 30);

  return [
    // ── YESTERDAY ──
    {
      id: 'ec-y1',
      ...t1,
      country: 'EUROPE',
      countryCode: 'EU',
      flag: '🇪🇺',
      event: 'Eurozone Harmonised CPI (YoY)',
      period: 'Sep',
      impact: 'HIGH',
      actual: '1.7%',
      forecast: '1.8%',
      previous: '2.2%',
      unit: '%',
      isBeat: true,
      description: 'Eurostat headline consumer price index indicating disinflation towards ECB 2% mandate.',
    },
    {
      id: 'ec-y2',
      ...t2,
      country: 'USA',
      countryCode: 'US',
      flag: '🇺🇸',
      event: 'Fed Beige Book Economic Survey',
      period: 'Oct',
      impact: 'MEDIUM',
      actual: 'Neutral',
      forecast: 'Moderate',
      previous: 'Moderate',
      isBeat: null,
      description: 'Federal Reserve summary of current economic conditions across twelve reserve districts.',
    },

    // ── TODAY ──
    {
      id: 'ec-t1',
      ...t3,
      country: 'INDIA',
      countryCode: 'IN',
      flag: '🇮🇳',
      event: 'RBI Monetary Policy Committee (MPC) Minutes',
      period: 'Oct Policy',
      impact: 'HIGH',
      actual: 'Dovish',
      forecast: 'Neutral',
      previous: 'Neutral',
      isBeat: true,
      description: 'Detailed voting record and economic rationale for shifting monetary policy stance to Neutral.',
    },
    {
      id: 'ec-t2',
      ...t4,
      country: 'UAE',
      countryCode: 'AE',
      flag: '🇦🇪',
      event: 'UAE S&P Global Non-Oil PMI',
      period: 'Sep',
      impact: 'MEDIUM',
      actual: '54.1',
      forecast: '53.8',
      previous: '54.2',
      unit: 'Index',
      isBeat: true,
      description: 'Measures private sector non-oil operating conditions across Dubai and Abu Dhabi business hubs.',
    },
    {
      id: 'ec-t3',
      ...t5,
      country: 'INDIA',
      countryCode: 'IN',
      flag: '🇮🇳',
      event: 'India Balance of Trade (Export / Import)',
      period: 'Sep',
      impact: 'HIGH',
      actual: '-$20.78B',
      forecast: '-$22.50B',
      previous: '-$29.65B',
      unit: 'USD',
      isBeat: true,
      description: 'Merchandise trade deficit narrowing significantly on resilient service exports and oil cooling.',
    },
    {
      id: 'ec-t4',
      ...t6,
      country: 'USA',
      countryCode: 'US',
      flag: '🇺🇸',
      event: 'US Initial Jobless Claims',
      period: 'Week Ending Oct 18',
      impact: 'HIGH',
      actual: null,
      forecast: '241K',
      previous: '241K',
      unit: 'K',
      isBeat: null,
      description: 'Weekly measure of first-time claims for state unemployment insurance, key labor market gauge.',
    },
    {
      id: 'ec-t5',
      ...t7,
      country: 'USA',
      countryCode: 'US',
      flag: '🇺🇸',
      event: 'EIA Crude Oil Inventories',
      period: 'Oct 17',
      impact: 'HIGH',
      actual: null,
      forecast: '+1.20M',
      previous: '-2.19M',
      unit: 'bbl',
      isBeat: null,
      description: 'Weekly change in the number of commercial crude barrels held by US energy firms.',
    },

    // ── TOMORROW ──
    {
      id: 'ec-m1',
      ...t8,
      country: 'INDIA',
      countryCode: 'IN',
      flag: '🇮🇳',
      event: 'India Foreign Exchange Reserves',
      period: 'Oct 17',
      impact: 'MEDIUM',
      actual: null,
      forecast: '$704.2B',
      previous: '$701.1B',
      unit: 'USD',
      isBeat: null,
      description: 'Total foreign currency assets, gold, and SDRs held by the Reserve Bank of India.',
    },
    {
      id: 'ec-m2',
      ...t9,
      country: 'EUROPE',
      countryCode: 'EU',
      flag: '🇪🇺',
      event: 'HCOB Eurozone Manufacturing PMI Flash',
      period: 'Oct',
      impact: 'HIGH',
      actual: null,
      forecast: '45.3',
      previous: '45.0',
      unit: 'Index',
      isBeat: null,
      description: 'Leading indicator of manufacturing health across Germany, France, and southern Europe.',
    },
    {
      id: 'ec-m3',
      ...t10,
      country: 'USA',
      countryCode: 'US',
      flag: '🇺🇸',
      event: 'S&P Global US Composite PMI Flash',
      period: 'Oct',
      impact: 'HIGH',
      actual: null,
      forecast: '53.6',
      previous: '54.0',
      unit: 'Index',
      isBeat: null,
      description: 'Combined performance index for US manufacturing and services business activity.',
    },

    // ── UPCOMING IN 2-5 DAYS ──
    {
      id: 'ec-u1',
      ...t11,
      country: 'GLOBAL',
      countryCode: 'GL',
      flag: '🌐',
      event: 'OPEC+ Joint Ministerial Monitoring Committee (JMMC)',
      period: 'Q4 Review',
      impact: 'HIGH',
      actual: null,
      forecast: 'Maintain Cuts',
      previous: 'Voluntary Cuts',
      isBeat: null,
      description: 'High-stakes production quota meeting governing 2.2 million bpd supply constraints.',
    },
    {
      id: 'ec-u2',
      ...t12,
      country: 'USA',
      countryCode: 'US',
      flag: '🇺🇸',
      event: 'US Core PCE Price Index (MoM)',
      period: 'Sep',
      impact: 'HIGH',
      actual: null,
      forecast: '0.2%',
      previous: '0.1%',
      unit: '%',
      isBeat: null,
      description: 'The Federal Reserves primary inflation benchmark excluding volatile food and energy.',
    },
    {
      id: 'ec-u3',
      ...t13,
      country: 'USA',
      countryCode: 'US',
      flag: '🇺🇸',
      event: 'US GDP Growth Annualized (Adv. Q3)',
      period: 'Q3',
      impact: 'HIGH',
      actual: null,
      forecast: '3.0%',
      previous: '3.0%',
      unit: '%',
      isBeat: null,
      description: 'First official estimate of third-quarter economic growth in the United States.',
    },
    {
      id: 'ec-u4',
      ...t14,
      country: 'INDIA',
      countryCode: 'IN',
      flag: '🇮🇳',
      event: 'India S&P Global Services PMI',
      period: 'Oct',
      impact: 'HIGH',
      actual: null,
      forecast: '58.2',
      previous: '57.7',
      unit: 'Index',
      isBeat: null,
      description: 'Purchasing managers survey for Indias dominant services and technology sectors.',
    },
    {
      id: 'ec-u5',
      ...t15,
      country: 'USA',
      countryCode: 'US',
      flag: '🇺🇸',
      event: 'US Non-Farm Payrolls & Unemployment Rate',
      period: 'Oct',
      impact: 'HIGH',
      actual: null,
      forecast: '140K',
      previous: '254K',
      unit: 'K',
      isBeat: null,
      description: 'The premier macroeconomic indicator of net job creation and labor health in the US.',
    },
    {
      id: 'ec-u6',
      ...t16,
      country: 'INDIA',
      countryCode: 'IN',
      flag: '🇮🇳',
      event: 'India Consumer Price Index (CPI YoY)',
      period: 'Oct',
      impact: 'HIGH',
      actual: null,
      forecast: '5.20%',
      previous: '5.49%',
      unit: '%',
      isBeat: null,
      description: 'Headline retail inflation monitored directly by RBI for interest rate trajectory.',
    },
  ];
}

/** Filter events by range, region, and impact */
export function filterEconomicEvents(
  events: EconomicEvent[],
  options: {
    range?: 'today' | 'tomorrow' | 'week' | 'all';
    region?: EventRegion;
    impact?: 'ALL' | 'HIGH' | 'MEDIUM';
    search?: string;
  }
): EconomicEvent[] {
  const { range = 'all', region = 'ALL', impact = 'ALL', search = '' } = options;
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowStr = tomorrowDate.toISOString().split('T')[0];

  return events.filter(item => {
    // Range filter
    if (range === 'today' && item.dateStr !== todayStr) return false;
    if (range === 'tomorrow' && item.dateStr !== tomorrowStr) return false;
    if (range === 'week') {
      const itemDate = new Date(item.dateStr);
      const diffDays = Math.floor((itemDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays < -6 || diffDays > 7) return false;
    }

    // Region filter
    if (region !== 'ALL') {
      if (region === 'INDIA' && item.country !== 'INDIA') return false;
      if (region === 'USA' && item.country !== 'USA') return false;
      if (region === 'EUROPE' && item.country !== 'EUROPE') return false;
      if (region === 'UAE' && item.country !== 'UAE') return false;
      if (region === 'GLOBAL' && item.country !== 'GLOBAL') return false;
    }

    // Impact filter
    if (impact === 'HIGH' && item.impact !== 'HIGH') return false;
    if (impact === 'MEDIUM' && item.impact === 'LOW') return false;

    // Search query
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const match =
        item.event.toLowerCase().includes(q) ||
        item.country.toLowerCase().includes(q) ||
        (item.description && item.description.toLowerCase().includes(q));
      if (!match) return false;
    }

    return true;
  });
}
