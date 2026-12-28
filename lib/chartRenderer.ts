// ═══════════════════════════════════════════════════════════════════════════
// chartRenderer.ts — 10-Layer Canvas Chart Engine
// Pixel-perfect translation of Android Market Intelligence MI- 007 chart layers
// ═══════════════════════════════════════════════════════════════════════════

// ── Types ──────────────────────────────────────────────────────────────────
import {
  Candle, ChartType, IndicatorType, IndicatorConfig,
  MACDResult, BollingerResult, SupertrendResult, StochasticResult,
  IchimokuResult, AdxResult, CvdResult,
  VolumeProfileBucket, VolumeProfileData,
  SmcFvg, SmcLiquiditySweep, SmcOrderBlock, SmcStructureBreak, SmcAnalysis, SmcConfirmedSetup,
  FnoOverlayLevels, StrategyPayoffOverlay,
  ChartOptions, ViewState, Crosshair, MagnetReticle, ScaleState,
  INDICATOR_DEFAULTS, OVERLAY_TYPES, PANEL_TYPES, isOverlay, formatIndicatorBadgeLabel,
  CHART_RIGHT_MARGIN, CHART_BOTTOM_MARGIN, calculateDynamicPanelHeight,
  getInstrumentDecimals,
} from './types';
import { calculateSMC, DEFAULT_SMC_CONFIG, SMC_TRADE_LIFESPAN_BARS, resolveSameBarTpSlOrder, inferCandleIntervalMs, getSmcTradingDayKey, isCandleClosed, type SmcConfig } from './smcEngine';
import { SmartAnnotationManager, type SmcVisualizationMode } from './smc/smartAnnotationManager';
import { renderOrderFlowFootprint, formatVol } from './orderflow/orderFlowRenderer';
import { renderMi007Overlay, renderTrendFiboOverlay } from './mi007/mi007Renderer';
import { computeVolumeProfile } from './volumeProfile';
import {
  calculateSMA as calcSMA,
  calculateEMA as calcEMA,
  calculateRSI as calcRSI,
  calculateVWAP as calcVWAP,
  calculateATR as calcATR,
  calculateBollinger as calcBollinger,
  calculateMACD as calcMACDCore,
} from './indicators';

export type {
  Candle, ChartType, IndicatorType, IndicatorConfig,
  MACDResult, BollingerResult, SupertrendResult, StochasticResult,
  IchimokuResult, AdxResult, CvdResult,
  VolumeProfileBucket, VolumeProfileData,
  SmcFvg, SmcLiquiditySweep, SmcOrderBlock, SmcStructureBreak, SmcAnalysis, SmcConfirmedSetup,
  FnoOverlayLevels, StrategyPayoffOverlay,
  ChartOptions, ViewState, Crosshair, MagnetReticle, ScaleState,
};
export { INDICATOR_DEFAULTS, OVERLAY_TYPES, PANEL_TYPES, isOverlay, formatIndicatorBadgeLabel };


// ── Dynamic Theme Colors System ──────────────────────────────────────────
export interface ChartThemeColors {
  isDark: boolean;
  bg: string;
  panelBg: string;
  panelSep: string;
  gridColor: string;
  axisTextColor: string;
  separatorColor: string;
  bull: string;
  bear: string;
  strokeBull: string;
  strokeBear: string;
  crosshairColor: string;
}

export function getChartThemeColors(): ChartThemeColors {
  // Institutional Pure White Chart Canvas (Pure Crisp White #FFFFFF)
  // Ensures maximum contrast, clean TradingView readability, and professional presentation across all themes.
  return {
    isDark: false,
    bg: '#FFFFFF',
    panelBg: '#F8FAFC',
    panelSep: '#E2E8F0',
    gridColor: 'rgba(0, 0, 0, 0.06)',
    axisTextColor: '#334155',
    separatorColor: '#E2E8F0',
    bull: '#089981',
    bear: '#F23645',
    strokeBull: '#057A65',
    strokeBear: '#D11E30',
    crosshairColor: 'rgba(51, 65, 85, 0.65)',
  };
}

const BULL  = '#089981';
const BEAR  = '#F23645';
const LINE_COLOR = '#2563EB';
const GRID  = '#F1F5F9';
const AXIS_TEXT = '#475569';
const CROSSHAIR_COLOR = 'rgba(51, 65, 85, 0.85)';
const LABEL_BG = '#0F172A';
const PANEL_BG = '#F8FAFC';
const PANEL_SEP = '#E2E8F0';
const VOL_LABEL = '#0284C7';
const VOL_AXIS = '#64748B';

function hexToRgbaStr(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map(ch => ch + ch).join('')
    : clean;
  if (full.length !== 6) return `rgba(0, 0, 0, ${alpha})`;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return `rgba(0, 0, 0, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// TradingView standard typography stack
export const TV_FONT_STACK = '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';

export interface PriceTick {
  price: number;
  label: string;
}

// ── Formatters ────────────────────────────────────────────────────────────
export function formatPrice(p: number, symbol?: string, forceDecimals?: number): string {
  if (forceDecimals !== undefined) {
    return p.toLocaleString(undefined, {
      minimumFractionDigits: forceDecimals,
      maximumFractionDigits: forceDecimals,
    });
  }
  const dec = getInstrumentDecimals(symbol, p);
  return p.toLocaleString(undefined, {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

/**
 * Institutional "Nice Numbers" algorithm for price axis intervals.
 * Snaps levels to clean, rounded numbers like 52,000, 52,500, 53,000,
 * and guarantees distinct, non-repeating labels with appropriate instrument precision.
 */
export function computeNicePriceTicks(
  pMin: number,
  pMax: number,
  targetTicks: number = 6,
  symbol?: string
): PriceTick[] {
  const range = pMax - pMin;
  if (range <= 0 || !Number.isFinite(range)) {
    return [{ price: pMin, label: formatPrice(pMin, symbol) }];
  }

  const rawStep = range / Math.max(2, targetTicks);
  const exponent = Math.floor(Math.log10(rawStep));
  const fraction = rawStep / Math.pow(10, exponent);

  let niceFraction = 1;
  if (fraction < 1.4) niceFraction = 1;
  else if (fraction < 2.25) niceFraction = 2;
  else if (fraction < 3.5) niceFraction = 2.5;
  else if (fraction < 7.2) niceFraction = 5;
  else niceFraction = 10;

  const step = niceFraction * Math.pow(10, exponent);
  const startTick = Math.ceil(pMin / step) * step;

  const ticks: PriceTick[] = [];
  const minDecimals = exponent < 0 ? Math.min(6, Math.abs(exponent) + 1) : 0;
  const symDecimals = symbol ? getInstrumentDecimals(symbol, (pMin + pMax) / 2) : 0;
  // Step required precision: ensure step intervals like 0.002 or 0.0005 are not truncated to 2 decimals
  const stepPrecision = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  let stepDecimals = Math.max(minDecimals, symDecimals, stepPrecision);

  const rawPrices: number[] = [];
  for (let p = startTick; p <= pMax + step * 0.001; p += step) {
    if (p >= pMin - step * 0.05 && p <= pMax + step * 0.05) {
      rawPrices.push(p);
    }
  }

  // Deduplicate formatted labels: if rounding causes duplicates like 1.10 and 1.10, increase decimal precision
  for (let attempt = 0; attempt < 3; attempt++) {
    const formatted = rawPrices.map(p => Number(p.toFixed(stepDecimals)).toLocaleString(undefined, {
      minimumFractionDigits: stepDecimals,
      maximumFractionDigits: stepDecimals,
    }));
    const unique = new Set(formatted);
    if (unique.size === rawPrices.length || rawPrices.length <= 1) {
      break;
    }
    stepDecimals++;
  }

  for (const p of rawPrices) {
    const cleanP = Number(p.toFixed(stepDecimals));
    ticks.push({
      price: cleanP,
      label: cleanP.toLocaleString(undefined, {
        minimumFractionDigits: stepDecimals,
        maximumFractionDigits: stepDecimals,
      }),
    });
  }

  if (ticks.length < 2) {
    const mid = (pMin + pMax) / 2;
    return [
      { price: pMin, label: formatPrice(pMin, symbol, stepDecimals) },
      { price: mid, label: formatPrice(mid, symbol, stepDecimals) },
      { price: pMax, label: formatPrice(pMax, symbol, stepDecimals) },
    ];
  }

  return ticks;
}

/**
 * Institutional Calendar-Aligned Time Axis Intervals.
 * Snaps bottom X-axis grid lines and labels strictly to clean calendar intervals:
 * - Multi-month / Daily: Exact 1st and 15th of each month (Semi-Monthly) or 1st of month
 * - Multi-week / Daily: Exact Mondays (Weekly)
 * - Intraday: Clean hour and session boundaries
 */
export function computeCalendarTimeTicks(
  candles: Candle[],
  startIdx: number,
  endIdx: number,
  chartW: number,
  candleW: number,
  isDailyOrHigher: boolean,
  dpr: number
): { x: number; label: string; isYear?: boolean }[] {
  const safeStart = Math.max(0, startIdx);
  const safeEnd = Math.min(endIdx, candles.length);
  if (safeEnd <= safeStart || candles.length === 0) return [];

  const firstTs = candles[safeStart].openTime;
  const lastTs = candles[safeEnd - 1].openTime;
  const spanMs = Math.max(1, lastTs - firstTs);
  const spanDays = spanMs / 86_400_000;
  const minSpacing = 68 * dpr;

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ticks: { x: number; label: string; isYear?: boolean }[] = [];

  const startYear = new Date(firstTs).getFullYear();
  const endYear = new Date(lastTs).getFullYear();
  const crossesYear = endYear > startYear;

  // Binary search helper to find the first trading candle on or immediately after target timestamp
  function findClosestCandleIndex(targetTs: number): number {
    let low = safeStart, high = safeEnd - 1;
    let bestIdx = low;
    let bestDiff = Math.abs(candles[low].openTime - targetTs);

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const diff = Math.abs(candles[mid].openTime - targetTs);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = mid;
      }
      if (candles[mid].openTime < targetTs) {
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return bestIdx;
  }

  if (isDailyOrHigher) {
    const anchors: { ts: number; label: string; isYear?: boolean }[] = [];
    const startDate = new Date(firstTs);
    const endDate = new Date(lastTs);

    if (spanDays > 730) {
      // Multi-year: Jan 1 of each year
      for (let y = startDate.getFullYear(); y <= endDate.getFullYear() + 1; y++) {
        const d = new Date(y, 0, 1);
        anchors.push({ ts: d.getTime(), label: `${y}`, isYear: true });
      }
    } else if (spanDays > 180) {
      // Multi-month (>6m): 1st of every month (Aug, Sep, Oct...), bold year at Jan 1
      const cur = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
      while (cur.getTime() <= lastTs + 15 * 86_400_000) {
        const isJan = cur.getMonth() === 0;
        anchors.push({
          ts: cur.getTime(),
          label: isJan ? `${cur.getFullYear()}` : months[cur.getMonth()],
          isYear: isJan,
        });
        cur.setMonth(cur.getMonth() + 1);
      }
    } else if (spanDays > 45) {
      // TradingView 2–6 month view: bold Month (or Year on Jan) on 1st, clean day numbers (7, 13, 19, 25) in between
      const cur = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
      while (cur.getTime() <= lastTs + 15 * 86_400_000) {
        const y = cur.getFullYear();
        const m = cur.getMonth();
        const isJan = m === 0;
        anchors.push({
          ts: new Date(y, m, 1).getTime(),
          label: isJan ? `${y}` : months[m],
          isYear: true,
        });
        for (const dayNum of [7, 13, 19, 25]) {
          const d = new Date(y, m, dayNum);
          if (d.getMonth() === m) {
            anchors.push({ ts: d.getTime(), label: `${dayNum}`, isYear: false });
          }
        }
        cur.setMonth(m + 1);
      }
    } else if (spanDays > 12) {
      // Weekly / 2–6 week view: clean day numbers with bold Month/Year on boundary
      const cur = new Date(startDate);
      cur.setHours(0, 0, 0, 0);
      let prevMonth = -1;
      let prevYear = -1;
      while (cur.getTime() <= lastTs + 4 * 86_400_000) {
        const curM = cur.getMonth();
        const curY = cur.getFullYear();
        const isNewYear = prevYear !== -1 && prevYear !== curY;
        const isNewMonth = prevMonth !== -1 && prevMonth !== curM;
        anchors.push({
          ts: cur.getTime(),
          label: isNewYear ? `${curY}` : (isNewMonth ? months[curM] : `${cur.getDate()}`),
          isYear: isNewYear || isNewMonth,
        });
        prevMonth = curM;
        prevYear = curY;
        cur.setDate(cur.getDate() + 4);
      }
    } else {
      // Short: Every 2 days
      const cur = new Date(startDate);
      cur.setHours(0, 0, 0, 0);
      let prevMonth = -1;
      let prevYear = -1;
      while (cur.getTime() <= lastTs + 2 * 86_400_000) {
        const curM = cur.getMonth();
        const curY = cur.getFullYear();
        const isNewYear = prevYear !== -1 && prevYear !== curY;
        const isNewMonth = prevMonth !== -1 && prevMonth !== curM;
        anchors.push({
          ts: cur.getTime(),
          label: isNewYear ? `${curY}` : (isNewMonth && cur.getDate() <= 2 ? months[curM] : `${cur.getDate()}`),
          isYear: isNewYear || (isNewMonth && cur.getDate() <= 2),
        });
        prevMonth = curM;
        prevYear = curY;
        cur.setDate(cur.getDate() + 2);
      }
    }

    // Map anchors to visible candle indices
    let lastX = -Infinity;
    const seenIndices = new Set<number>();
    for (const anchor of anchors) {
      const idx = findClosestCandleIndex(anchor.ts);
      if (idx < safeStart || idx >= safeEnd || seenIndices.has(idx)) continue;
      const c = candles[idx];
      // Tolerance check: must be within 3.5 calendar days of anchor
      if (Math.abs(c.openTime - anchor.ts) > 3.5 * 86_400_000) continue;

      const li = idx - startIdx;
      const x = Math.round(li * candleW + candleW / 2);
      if (x >= 20 * dpr && x <= chartW - 20 * dpr && x - lastX >= minSpacing) {
        ticks.push({ x, label: anchor.label, isYear: anchor.isYear });
        lastX = x;
        seenIndices.add(idx);
      }
    }
  } else {
    // Intraday: TradingView calendar-anchored intervals (15m, 30m, 1h, 2h, 4h, 6h, 12h, 1d)
    const CANDLE_INTERVALS = [
      15 * 60_000,
      30 * 60_000,
      60 * 60_000,
      2 * 3600_000,
      4 * 3600_000,
      6 * 3600_000,
      12 * 3600_000,
      24 * 3600_000,
    ];
    const maxTicks = Math.max(2, Math.floor(chartW / (90 * dpr)));
    let chosenStep = CANDLE_INTERVALS[CANDLE_INTERVALS.length - 1];
    for (const step of CANDLE_INTERVALS) {
      if (spanMs / step <= maxTicks) {
        chosenStep = step;
        break;
      }
    }

    const firstAnchor = Math.ceil(firstTs / chosenStep) * chosenStep;
    let lastX = -Infinity;
    let prevDay = -1;
    let prevMonth = -1;
    let prevYear = -1;
    const seenIndices = new Set<number>();

    for (let targetTs = firstAnchor; targetTs <= lastTs + chosenStep / 2; targetTs += chosenStep) {
      const idx = findClosestCandleIndex(targetTs);
      if (idx < safeStart || idx >= safeEnd || seenIndices.has(idx)) continue;
      const c = candles[idx];
      if (Math.abs(c.openTime - targetTs) > chosenStep * 0.6) continue;

      const li = idx - startIdx;
      const x = Math.round(li * candleW + candleW / 2);
      if (x < 15 * dpr || x > chartW - 15 * dpr || x - lastX < minSpacing) continue;

      const d = new Date(c.openTime);
      const curDay = d.getDate();
      const curMonth = d.getMonth();
      const curYear = d.getFullYear();
      const isNewYear = prevYear !== -1 && prevYear !== curYear;
      const isNewMonth = prevMonth !== -1 && prevMonth !== curMonth;
      const isNewDay = (d.getHours() === 0 && d.getMinutes() === 0) || (prevDay !== -1 && prevDay !== curDay);
      const multiDay = spanMs > 36 * 3600_000;

      let label: string;
      let isMajor = false;
      if (isNewYear) {
        label = `${curYear}`;
        isMajor = true;
      } else if (multiDay && isNewMonth) {
        label = months[curMonth];
        isMajor = true;
      } else if (multiDay && isNewDay) {
        label = `${curDay}`;
        isMajor = spanDays <= 10;
      } else {
        label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      }
      prevDay = curDay;
      prevMonth = curMonth;
      prevYear = curYear;
      ticks.push({ x, label, isYear: isMajor });
      lastX = x;
      seenIndices.add(idx);
    }
  }

  // Fallback if sparse
  if (ticks.length < 2 && safeEnd - safeStart >= 2) {
    const midIdx = Math.floor((safeStart + safeEnd) / 2);
    const x1 = Math.round((safeStart - startIdx) * candleW + candleW / 2);
    const xMid = Math.round((midIdx - startIdx) * candleW + candleW / 2);
    const x2 = Math.round((safeEnd - 1 - startIdx) * candleW + candleW / 2);
    return [
      { x: x1, label: formatTimeLabel(candles[safeStart].openTime, isDailyOrHigher) },
      { x: xMid, label: formatTimeLabel(candles[midIdx].openTime, isDailyOrHigher) },
      { x: x2, label: formatTimeLabel(candles[safeEnd - 1].openTime, isDailyOrHigher) },
    ];
  }

  return ticks;
}

/**
 * Resolves the accurate candle index for a drawing point across reloads,
 * timeframes, and shifting candle series using timestamp proximity (minDiff).
 */
export function resolveDrawingPointIndex(
  pt: { index: number; time?: number },
  candles: Candle[]
): number {
  if (!candles || candles.length === 0) return pt.index ?? 0;
  let idx = pt.index ?? 0;
  const lastIdx = candles.length - 1;

  // If point is within known candle history
  if (idx >= 0 && idx <= lastIdx) {
    if (pt.time && candles[idx]?.openTime !== pt.time) {
      let bestIdx = idx;
      let minDiff = Infinity;
      for (let i = 0; i < candles.length; i++) {
        const diff = Math.abs(candles[i].openTime - pt.time);
        if (diff < minDiff) {
          minDiff = diff;
          bestIdx = i;
        }
      }
      idx = bestIdx;
    }
    return idx;
  }

  // If point is projected forward into future/buffer bars
  if (idx > lastIdx) {
    if (pt.time && candles[lastIdx]) {
      const lastBar = candles[lastIdx];
      const prevBar = candles[lastIdx - 1];
      const barDuration = (prevBar && lastBar.openTime > prevBar.openTime)
        ? (lastBar.openTime - prevBar.openTime)
        : 86_400_000;
      if (pt.time > lastBar.openTime) {
        const projectedOffset = Math.round((pt.time - lastBar.openTime) / barDuration);
        return lastIdx + Math.max(1, projectedOffset);
      }
    }
    return idx;
  }

  return Math.max(0, idx);
}

/**
 * Unified price scale bounding helper used across renderChart, renderOverlay,
 * and CandlestickCanvas interaction hit-testing to ensure 100% pixel-perfect alignment.
 */
export function computeChartPriceBounds(
  candles: Candle[],
  startIdx: number,
  endIdx: number,
  currentPriceOverride?: number,
  priceOffset: number = 0,
  priceScaleRatio: number = 1.0
): { pMin: number; pMax: number; pRange: number; minValidBound: number; maxValidBound: number } {
  const safeStart = Math.max(0, startIdx);
  const safeEnd = Math.min(endIdx, candles.length);

  let pMin = Infinity, pMax = -Infinity;
  for (let i = safeStart; i < safeEnd; i++) {
    const c = candles[i];
    if (!c || !Number.isFinite(c.low) || !Number.isFinite(c.high)) continue;
    if (c.low > 0) pMin = Math.min(pMin, c.low);
    if (c.high > 0) pMax = Math.max(pMax, c.high);
  }
  // Fallback if no valid data
  if (!Number.isFinite(pMin) || !Number.isFinite(pMax) || pMin >= pMax) {
    const fallback = (currentPriceOverride && currentPriceOverride > 0) ? currentPriceOverride : 1000;
    pMin = fallback * 0.99;
    pMax = fallback * 1.01;
  }
  if (currentPriceOverride && currentPriceOverride > 0 && endIdx >= candles.length && Number.isFinite(pMin) && Number.isFinite(pMax)) {
    const disMin = Math.abs(currentPriceOverride - pMin) / Math.max(0.0001, pMin);
    const disMax = Math.abs(currentPriceOverride - pMax) / Math.max(0.0001, pMax);
    // Scale dislocation guard: only expand viewport bounds if currentPriceOverride is reasonably continuous (< 30%)
    if (disMin < 0.30 || disMax < 0.30) {
      pMin = Math.min(pMin, currentPriceOverride);
      pMax = Math.max(pMax, currentPriceOverride);
    }
  }
  const pad = (pMax - pMin) * 0.05 || 1;
  pMin -= pad; pMax += pad;

  const center = (pMax + pMin) / 2 + priceOffset;
  const scaledRange = (pMax - pMin) * priceScaleRatio;
  pMin = center - scaledRange / 2;
  pMax = center + scaledRange / 2;
  const pRange = Math.max(pMax - pMin, 0.01);

  // minValidBound/maxValidBound kept for API compatibility but set to very wide range
  const minValidBound = pMin * 0.5;
  const maxValidBound = pMax * 2.0;

  return { pMin, pMax, pRange, minValidBound, maxValidBound };
}
function formatVolume(v: number): string {
  if (v >= 1e9) return (v/1e9).toFixed(2)+'B';
  if (v >= 1e6) return (v/1e6).toFixed(2)+'M';
  if (v >= 1e3) return (v/1e3).toFixed(1)+'K';
  if (v >= 10) return v.toFixed(1);
  if (v >= 1) return v.toFixed(2);
  if (v > 0) return v.toFixed(3);
  return '0';
}
function formatTimeLabel(ts: number, isDailyOrHigher: boolean): string {
  const d = new Date(ts);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  if (isDailyOrHigher) return `${d.getDate()} ${months[d.getMonth()]}`;
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}
function formatCrosshairTime(ts: number, isDailyOrHigher: boolean): string {
  const d = new Date(ts);
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const wd = days[d.getDay()];
  const dd = String(d.getDate()).padStart(2, '0');
  const mon = months[d.getMonth()];
  const yy = String(d.getFullYear()).slice(-2);
  if (isDailyOrHigher) return `${wd} ${dd} ${mon} '${yy}`;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${wd} ${dd} ${mon} '${yy}  ${hh}:${mm}`;
}

// ═══════════════════════════════════════════════════════════════════════════
// INDICATOR CALCULATIONS (Unified with lib/indicators.ts)
// ═══════════════════════════════════════════════════════════════════════════

export function calculateSMA(candles: Candle[], period: number): (number|null)[] {
  return calcSMA(candles, period);
}

export function calculateEMA(candles: Candle[], period: number): (number|null)[] {
  return calcEMA(candles, period);
}

export function calculateRSI(candles: Candle[], period: number): (number|null)[] {
  return calcRSI(candles, period);
}

export function calculateMACD(candles: Candle[], fast=12, slow=26, signal=9): MACDResult {
  const { macd, signal: sig, histogram } = calcMACDCore(candles, fast, slow, signal);
  return { macdLine: macd, signalLine: sig, histogram };
}

export function calculateBollingerBands(candles: Candle[], period=20, deviation=2): BollingerResult {
  return calcBollinger(candles, period, deviation);
}

export function calculateVWAP(candles: Candle[]): (number|null)[] {
  return calcVWAP(candles);
}

export function calculateATR(candles: Candle[], period=14): (number|null)[] {
  return calcATR(candles, period);
}

export function calculateSupertrend(candles: Candle[], period=10, multiplier=3): SupertrendResult {
  const p = Math.max(1, period);
  const atr = calculateATR(candles, p);
  const values: (number|null)[] = Array(candles.length).fill(null);
  const directions: (boolean|null)[] = Array(candles.length).fill(null);
  if (!candles || candles.length === 0) return { values, directions };
  let prevUB = 0, prevLB = 0, prevST = 0;
  for (let i = 0; i < candles.length; i++) {
    const atrVal = atr[i] ?? Math.max(candles[i].high - candles[i].low, 0.0001);
    const hl2 = (candles[i].high + candles[i].low) / 2;
    let ub = hl2 + multiplier * atrVal;
    let lb = hl2 - multiplier * atrVal;
    if (i > 0) {
      if (!(lb > prevLB || candles[i-1].close < prevLB)) lb = prevLB;
      if (!(ub < prevUB || candles[i-1].close > prevUB)) ub = prevUB;
      const dir = prevST === prevUB ? candles[i].close > ub : candles[i].close >= lb;
      const st = dir ? lb : ub;
      values[i] = st; directions[i] = dir; prevST = st;
    } else {
      const dir = candles[i].close >= hl2;
      const st = dir ? lb : ub;
      values[i] = st; directions[i] = dir; prevST = st;
    }
    prevUB = ub; prevLB = lb;
  }
  return { values, directions };
}

export function calculateStochastic(candles: Candle[], kPeriod=14, dPeriod=3): StochasticResult {
  const sz = candles.length;
  const kLine: (number|null)[] = Array(sz).fill(null);
  const dLine: (number|null)[] = Array(sz).fill(null);
  if (sz === 0) return { kLine, dLine };

  const kp = Math.max(1, kPeriod);
  const dp = Math.max(1, dPeriod);

  for (let i = 0; i < sz; i++) {
    const effK = Math.min(kp, i + 1);
    let hh = -Infinity, ll = Infinity;
    for (let j = i - effK + 1; j <= i; j++) {
      hh = Math.max(hh, candles[j].high);
      ll = Math.min(ll, candles[j].low);
    }
    const range = hh - ll;
    kLine[i] = range > 0 ? ((candles[i].close - ll) / range) * 100 : 50;
  }

  for (let i = 0; i < sz; i++) {
    const effD = Math.min(dp, i + 1);
    let sum = 0;
    for (let j = i - effD + 1; j <= i; j++) {
      sum += kLine[j] ?? 50;
    }
    dLine[i] = sum / effD;
  }
  return { kLine, dLine };
}

export function calculateIchimoku(candles: Candle[], tenkanP=9, kijunP=26, senkouBP=52): IchimokuResult {
  const sz = candles.length;
  const tenkanSen: (number|null)[] = Array(sz).fill(null);
  const kijunSen: (number|null)[] = Array(sz).fill(null);
  const senkouSpanA: (number|null)[] = Array(sz + kijunP).fill(null);
  const senkouSpanB: (number|null)[] = Array(sz + kijunP).fill(null);
  const chikouSpan: (number|null)[] = Array(sz).fill(null);
  if (sz === 0) return { tenkanSen, kijunSen, senkouSpanA, senkouSpanB, chikouSpan };

  function midpoint(end: number, period: number): number {
    const effP = Math.min(period, end + 1);
    let hh = -Infinity, ll = Infinity;
    for (let j = end - effP + 1; j <= end; j++) {
      hh = Math.max(hh, candles[j].high);
      ll = Math.min(ll, candles[j].low);
    }
    return (hh + ll) / 2;
  }

  for (let i = 0; i < sz; i++) {
    tenkanSen[i] = midpoint(i, tenkanP);
    kijunSen[i] = midpoint(i, kijunP);
    const t = tenkanSen[i]!, k = kijunSen[i]!;
    senkouSpanA[i + kijunP] = (t + k) / 2;
    senkouSpanB[i + kijunP] = midpoint(i, senkouBP);
    const pi = i - kijunP;
    if (pi >= 0) chikouSpan[pi] = candles[i].close;
    else chikouSpan[i] = candles[i].close;
  }
  for (let i = 0; i < Math.min(kijunP, sz); i++) {
    senkouSpanA[i] = (tenkanSen[i]! + kijunSen[i]!) / 2;
    senkouSpanB[i] = midpoint(i, senkouBP);
  }
  return { tenkanSen, kijunSen, senkouSpanA, senkouSpanB, chikouSpan };
}

export function calculateCVD(candles: Candle[]): CvdResult {
  if (!candles.length) return { cvdLine: [], deltaBars: [] };
  const deltaBars: (number|null)[] = [];
  const cvdLine: (number|null)[] = [];
  let cum = 0;
  for (const c of candles) {
    const range = c.high - c.low;
    const delta = range > 0 ? c.volume * ((c.close - c.low) / range - (c.high - c.close) / range) : 0;
    cum += delta; deltaBars.push(delta); cvdLine.push(cum);
  }
  return { cvdLine, deltaBars };
}

export function calculateVolumeProfile(
  candles: Candle[],
  _priceMin?: number,
  _priceMax?: number,
  bucketCount = 40,
  allowEstimated = false
): VolumeProfileData {
  const res = computeVolumeProfile(candles, { bucketCount, allowEstimated });
  if (!res.hasVolume || res.buckets.length === 0) {
    return { buckets: [], pocPrice: 0, vahPrice: 0, valPrice: 0, maxBucketVolume: 0, volumeQuality: res.volumeQuality };
  }
  return {
    buckets: res.buckets.map((b) => ({
      priceLow: b.priceLow,
      priceHigh: b.priceHigh,
      buyVolume: b.buyVolume,
      sellVolume: b.sellVolume,
      totalVolume: b.totalVolume,
    })),
    pocPrice: res.pocPrice,
    vahPrice: res.vahPrice,
    valPrice: res.valPrice,
    maxBucketVolume: res.maxBucketVolume,
    volumeQuality: res.volumeQuality,
  };
}

// EMA Ribbon (4 EMAs: 20, 50, 100, 200)
export function calculateEmaRibbon(candles: Candle[], p1 = 20, p2 = 50, p3 = 100, p4 = 200) {
  return {
    ema20: calculateEMA(candles, p1),
    ema50: calculateEMA(candles, p2),
    ema100: calculateEMA(candles, p3),
    ema200: calculateEMA(candles, p4),
  };
}

// Pivot Points (Standard Daily / Swing Pivots: P, R1-R3, S1-S3)
export function calculatePivotPoints(candles: Candle[], lookback = 15) {
  const sz = candles.length;
  const result: {
    pivot: (number|null)[];
    r1: (number|null)[];
    r2: (number|null)[];
    r3: (number|null)[];
    s1: (number|null)[];
    s2: (number|null)[];
    s3: (number|null)[];
  } = {
    pivot: Array(sz).fill(null),
    r1: Array(sz).fill(null),
    r2: Array(sz).fill(null),
    r3: Array(sz).fill(null),
    s1: Array(sz).fill(null),
    s2: Array(sz).fill(null),
    s3: Array(sz).fill(null),
  };
  if (sz === 0) return result;

  for (let i = 0; i < sz; i++) {
    const effLb = Math.min(lookback, Math.max(1, i));
    let hh = -Infinity, ll = Infinity;
    const startJ = Math.max(0, i - effLb);
    for (let j = startJ; j <= i; j++) {
      hh = Math.max(hh, candles[j].high);
      ll = Math.min(ll, candles[j].low);
    }
    const cc = candles[i].close;
    const p = (hh + ll + cc) / 3;
    const rng = hh - ll;
    result.pivot[i] = p;
    result.r1[i] = 2 * p - ll;
    result.s1[i] = 2 * p - hh;
    result.r2[i] = p + rng;
    result.s2[i] = p - rng;
    result.r3[i] = hh + 2 * (p - ll);
    result.s3[i] = ll - 2 * (hh - p);
  }
  return result;
}

// Donchian Channels
export function calculateDonchian(candles: Candle[], period = 20) {
  const p = Math.max(1, period);
  const upper: (number|null)[] = Array(candles.length).fill(null);
  const middle: (number|null)[] = Array(candles.length).fill(null);
  const lower: (number|null)[] = Array(candles.length).fill(null);

  for (let i = 0; i < candles.length; i++) {
    const effPeriod = Math.min(p, i + 1);
    let hh = -Infinity, ll = Infinity;
    for (let j = i - effPeriod + 1; j <= i; j++) {
      hh = Math.max(hh, candles[j].high);
      ll = Math.min(ll, candles[j].low);
    }
    upper[i] = hh;
    lower[i] = ll;
    middle[i] = (hh + ll) / 2;
  }
  return { upper, middle, lower };
}

// Hull Moving Average (HMA)
export function calculateHMA(candles: Candle[], period = 9): (number|null)[] {
  if (!candles || candles.length === 0) return [];
  const p = Math.max(1, period);

  function wma(values: number[], len: number): (number|null)[] {
    const res: (number|null)[] = Array(values.length).fill(null);
    for (let i = 0; i < values.length; i++) {
      const effLen = Math.min(len, i + 1);
      const weightSum = (effLen * (effLen + 1)) / 2;
      let sum = 0;
      for (let j = 0; j < effLen; j++) {
        sum += values[i - effLen + 1 + j] * (j + 1);
      }
      res[i] = sum / weightSum;
    }
    return res;
  }

  const closes = candles.map(c => c.close);
  const halfLen = Math.max(1, Math.floor(p / 2));
  const sqrtLen = Math.max(1, Math.floor(Math.sqrt(p)));

  const wmaHalf = wma(closes, halfLen);
  const wmaFull = wma(closes, p);

  const diffSeries: number[] = [];
  for (let i = 0; i < closes.length; i++) {
    const h = wmaHalf[i] ?? closes[i];
    const f = wmaFull[i] ?? closes[i];
    diffSeries.push(2 * h - f);
  }

  return wma(diffSeries, sqrtLen);
}

// Chaikin Money Flow (CMF)
export function calculateCMF(candles: Candle[], period = 20): (number|null)[] {
  if (!candles || candles.length === 0) return [];
  const p = Math.max(1, period);
  const res: (number|null)[] = Array(candles.length).fill(null);
  for (let i = 0; i < candles.length; i++) {
    const effPeriod = Math.min(p, i + 1);
    let mfvSum = 0;
    let volSum = 0;
    for (let j = i - effPeriod + 1; j <= i; j++) {
      const c = candles[j];
      const range = c.high - c.low;
      const mfm = range > 0 ? ((c.close - c.low) - (c.high - c.close)) / range : 0;
      mfvSum += mfm * c.volume;
      volSum += c.volume;
    }
    res[i] = volSum > 0 ? mfvSum / volSum : 0;
  }
  return res;
}

export function detectSMC(
  candles: Candle[],
  config?: Partial<SmcConfig>,
  symbol = 'UNKNOWN',
  timeframe = '1H'
): SmcAnalysis {
  return calculateSMC(candles, config, symbol, timeframe);
}


export function calculateParabolicSAR(candles: Candle[], step=0.02, maxAf=0.20): (number|null)[] {
  if (!candles || candles.length === 0) return [];
  const sar: (number|null)[] = Array(candles.length).fill(null);
  sar[0] = candles[0].low;
  if (candles.length === 1) return sar;

  let isUp = candles[1].close > candles[0].close;
  let ep = isUp ? Math.max(candles[0].high, candles[1].high) : Math.min(candles[0].low, candles[1].low);
  let af = step;
  sar[1] = isUp ? Math.min(candles[0].low, candles[1].low) : Math.max(candles[0].high, candles[1].high);
  for (let i = 2; i < candles.length; i++) {
    const prev = sar[i-1]!;
    let cur = prev + af * (ep - prev);
    if (isUp) {
      cur = Math.min(cur, candles[i-1].low, candles[i-2].low);
      if (candles[i].low < cur) { isUp = false; sar[i] = ep; ep = candles[i].low; af = step; }
      else { sar[i] = cur; if (candles[i].high > ep) { ep = candles[i].high; af = Math.min(af + step, maxAf); } }
    } else {
      cur = Math.max(cur, candles[i-1].high, candles[i-2].high);
      if (candles[i].high > cur) { isUp = true; sar[i] = ep; ep = candles[i].high; af = step; }
      else { sar[i] = cur; if (candles[i].low < ep) { ep = candles[i].low; af = Math.min(af + step, maxAf); } }
    }
  }
  return sar;
}

export function calculateADX(candles: Candle[], period=14): AdxResult {
  const sz = candles.length;
  const plusDI: (number|null)[] = Array(sz).fill(null);
  const minusDI: (number|null)[] = Array(sz).fill(null);
  const adx: (number|null)[] = Array(sz).fill(null);
  if (sz === 0) return { plusDI, minusDI, adx };

  const p = Math.max(1, period);
  const tr = Array(sz).fill(0), plusDM = Array(sz).fill(0), minusDM = Array(sz).fill(0);
  tr[0] = Math.max(candles[0].high - candles[0].low, 0.0001);

  for (let i = 1; i < sz; i++) {
    const hd = candles[i].high - candles[i-1].high, ld = candles[i-1].low - candles[i].low;
    tr[i] = Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - candles[i-1].close), Math.abs(candles[i].low - candles[i-1].close));
    plusDM[i] = (hd > ld && hd > 0) ? hd : 0;
    minusDM[i] = (ld > hd && ld > 0) ? ld : 0;
  }

  let trSum = tr[0], pDMSum = 0, mDMSum = 0;
  const dx: number[] = Array(sz).fill(0);

  plusDI[0] = 0;
  minusDI[0] = 0;
  adx[0] = 20;

  for (let i = 1; i < sz; i++) {
    const effP = Math.min(p, i + 1);
    trSum = (trSum * (effP - 1) + tr[i]) / effP;
    pDMSum = (pDMSum * (effP - 1) + plusDM[i]) / effP;
    mDMSum = (mDMSum * (effP - 1) + minusDM[i]) / effP;

    const pdi = trSum === 0 ? 0 : 100 * pDMSum / trSum;
    const mdi = trSum === 0 ? 0 : 100 * mDMSum / trSum;
    plusDI[i] = pdi;
    minusDI[i] = mdi;
    dx[i] = (pdi + mdi === 0) ? 0 : 100 * Math.abs(pdi - mdi) / (pdi + mdi);

    const prevAdx = adx[i - 1] ?? 20;
    adx[i] = (prevAdx * (effP - 1) + dx[i]) / effP;
  }
  return { plusDI, minusDI, adx };
}

export function calculateOBV(candles: Candle[]): (number|null)[] {
  if (!candles.length) return [];
  const obv: (number|null)[] = Array(candles.length).fill(null);
  let cur = 0; obv[0] = 0;
  for (let i = 1; i < candles.length; i++) {
    if (candles[i].close > candles[i-1].close) cur += candles[i].volume;
    else if (candles[i].close < candles[i-1].close) cur -= candles[i].volume;
    obv[i] = cur;
  }
  return obv;
}

export function calculateCCI(candles: Candle[], period=20): (number|null)[] {
  const sz = candles.length;
  const cci: (number|null)[] = Array(sz).fill(null);
  if (sz === 0) return cci;
  const p = Math.max(1, period);
  const tp = candles.map(c => (c.high + c.low + c.close) / 3);

  for (let i = 0; i < sz; i++) {
    const effPeriod = Math.min(p, i + 1);
    let sum = 0;
    for (let j = i - effPeriod + 1; j <= i; j++) sum += tp[j];
    const sma = sum / effPeriod;
    let mdSum = 0;
    for (let j = i - effPeriod + 1; j <= i; j++) mdSum += Math.abs(tp[j] - sma);
    const md = mdSum / effPeriod;
    cci[i] = md === 0 ? 0 : (tp[i] - sma) / (0.015 * md);
  }
  return cci;
}

export function calculateWilliamsR(candles: Candle[], period=14): (number|null)[] {
  const sz = candles.length;
  const r: (number|null)[] = Array(sz).fill(null);
  if (sz === 0) return r;
  const p = Math.max(1, period);

  for (let i = 0; i < sz; i++) {
    const effPeriod = Math.min(p, i + 1);
    let hh = -Infinity, ll = Infinity;
    for (let j = i - effPeriod + 1; j <= i; j++) {
      hh = Math.max(hh, candles[j].high);
      ll = Math.min(ll, candles[j].low);
    }
    const d = hh - ll;
    r[i] = d === 0 ? -50 : ((hh - candles[i].close) / d) * -100;
  }
  return r;
}

export function calculateMFI(candles: Candle[], period=14): (number|null)[] {
  const sz = candles.length;
  const mfi: (number|null)[] = Array(sz).fill(null);
  if (sz === 0) return mfi;
  const p = Math.max(1, period);
  const tp = candles.map(c => (c.high + c.low + c.close) / 3);
  const rmf = candles.map((c, i) => tp[i] * c.volume);
  mfi[0] = 50;

  for (let i = 1; i < sz; i++) {
    const effPeriod = Math.min(p, i);
    let pos = 0, neg = 0;
    for (let j = i - effPeriod + 1; j <= i; j++) {
      if (tp[j] > tp[j - 1]) pos += rmf[j];
      else if (tp[j] < tp[j - 1]) neg += rmf[j];
    }
    mfi[i] = neg === 0 ? 100 : (pos === 0 ? 0 : 100 - 100 / (1 + pos / neg));
  }
  return mfi;
}

export function toHeikinAshi(candles: Candle[]): Candle[] {
  if (!candles.length) return [];
  const result: Candle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const haOpen = i === 0 ? (c.open + c.close) / 2 : (result[i-1].open + result[i-1].close) / 2;
    result.push({ open: haOpen, high: Math.max(c.high, haOpen, haClose), low: Math.min(c.low, haOpen, haClose), close: haClose, openTime: c.openTime, volume: c.volume });
  }
  return result;
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN RENDERER
// ═══════════════════════════════════════════════════════════════════════════

/** Shared MI-007 SMC preset used identically by both the SMC worker request and canvas renderer. */
export const MI007_SMC_PRESET: Partial<SmcConfig> = {
  showBos: true,
  showChoch: true,
  showSwings: true,
  showBullishOb: true,
  showBearishOb: true,
  showBullishFvg: true,
  showBearishFvg: true,
  showLiquidityLevels: false,
  showSweeps: false,
  showSslSweeps: false,
  showBslSweeps: false,
  showBreakers: false,
  showBullishBreakers: false,
  showBearishBreakers: false,
  showBullishIfvg: false,
  showBearishIfvg: false,
  showEqualHighLow: false,
};

/** Reusable SmartAnnotationManager instance reset per frame to avoid per-frame allocations. */
const sharedAnnotationManager = new SmartAnnotationManager(1);

export function renderChart(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  options: ChartOptions,
  view: ViewState,
  crosshair: Crosshair | null,
  dpr: number
) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const RM = CHART_RIGHT_MARGIN * dpr;  // institutional right price axis margin
  const BM = CHART_BOTTOM_MARGIN * dpr; // institutional bottom time axis margin

  const baseThemeColors = getChartThemeColors();
  const customChartColors = options.candleColors;
  const themeColors: ChartThemeColors = {
    ...baseThemeColors,
    bg: customChartColors?.background || baseThemeColors.bg,
    gridColor: customChartColors?.gridColor || baseThemeColors.gridColor,
    axisTextColor: customChartColors?.axisTextColor || baseThemeColors.axisTextColor,
  };
  const isDark = themeColors.isDark;

  // Always clear canvas with theme background before any early return (prevents stale frames on empty data)
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = themeColors.bg;
  ctx.fillRect(0, 0, W, H);

  // Panel layout
  const panelInds = (options.indicators || []).filter(i => !isOverlay(i.type) && i.enabled);
  const hasVolPanel = options.showVolumePanel;
  const totalPanels = panelInds.length + (hasVolPanel ? 1 : 0);
  const panelH = calculateDynamicPanelHeight(H, totalPanels, dpr);
  const chartH = H - panelH - BM;
  const chartW = W - RM;

  const { startIdx, endIdx } = view;
  const visCnt = endIdx - startIdx;
  if (visCnt <= 0 || candles.length === 0) return;

  const candleW = chartW / visCnt;
  const safeStart = Math.max(0, startIdx);
  const safeEnd = Math.min(endIdx, candles.length);

  // Price range with 5% padding & rogue spike protection
  const { pMin, pMax, pRange, minValidBound, maxValidBound } = computeChartPriceBounds(
    candles,
    startIdx,
    endIdx,
    options.currentPriceOverride,
    options.scaleState?.priceOffset || 0,
    options.scaleState?.priceScaleRatio || 1.0
  );

  function priceToY(p: number): number { return chartH - ((p - pMin) / pRange * chartH); }

  // Timeframe detection
  const firstMs = candles.length > 0 ? candles[0].openTime : 0;
  const lastMs = candles.length > 0 ? candles[candles.length - 1].openTime : 0;
  const avgDur = candles.length > 1 ? Math.abs(lastMs - firstMs) / (candles.length - 1) : 86400000;
  const tf = options.timeframe.toUpperCase();
  const isDailyOrHigher = ['1D','D','1W','W','1M','M'].includes(tf) || avgDur >= 20 * 3600000;

  // ── LAYER 1: Grid & Axes (Theme-Aware with Institutional Nice Numbers) ──
  ctx.save();
  const tvFontStack = TV_FONT_STACK;
  const gridDash = [Math.max(1, 1.5 * dpr), Math.max(1.5, 2 * dpr)];
  ctx.setLineDash(gridDash);
  ctx.lineWidth = 1 * dpr;
  ctx.strokeStyle = themeColors.gridColor;
  ctx.font = `500 ${11 * dpr}px ${tvFontStack}`;
  ctx.fillStyle = themeColors.axisTextColor;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  // TradingView-density dynamic Y-axis ticks (~36px spacing, crisp rounded steps like 22,000 / 22,200 / 22,400)
  const targetPriceTicks = Math.max(6, Math.min(20, Math.round(chartH / (36 * dpr))));
  const priceTicks = computeNicePriceTicks(pMin, pMax, targetPriceTicks, options.symbol);
  let lastPriceLabelY = -Infinity;
  for (const tick of priceTicks) {
    const y = Math.round(priceToY(tick.price));
    if (y < 8 * dpr || y > chartH - 8 * dpr) continue;
    if (Math.abs(y - lastPriceLabelY) < 20 * dpr) continue;
    lastPriceLabelY = y;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(chartW, y);
    ctx.stroke();
    ctx.fillText(tick.label, W - 8 * dpr, y);
  }

  // Vertical grid + uniform calendar-aligned date/time labels
  const timeTicks = computeCalendarTimeTicks(candles, startIdx, endIdx, chartW, candleW, isDailyOrHigher, dpr);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const tick of timeTicks) {
    ctx.strokeStyle = themeColors.gridColor;
    ctx.beginPath();
    ctx.moveTo(tick.x, 0);
    ctx.lineTo(tick.x, chartH);
    ctx.stroke();

    ctx.save();
    if (tick.isYear) {
      ctx.font = `bold ${11 * dpr}px ${tvFontStack}`;
      ctx.fillStyle = isDark ? '#FFFFFF' : '#1E293B';
    } else {
      ctx.font = `500 ${11 * dpr}px ${tvFontStack}`;
      ctx.fillStyle = themeColors.axisTextColor;
    }
    ctx.fillText(tick.label, tick.x, chartH + BM / 2);
    ctx.restore();
  }

  // Solid separators for right price scale and bottom time scale
  ctx.setLineDash([]);
  ctx.strokeStyle = themeColors.separatorColor;
  ctx.lineWidth = 1 * dpr;
  ctx.beginPath(); ctx.moveTo(chartW, 0); ctx.lineTo(chartW, chartH + BM); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, chartH); ctx.lineTo(W, chartH); ctx.stroke();
  ctx.restore();

  // ── LAYER 1.5: Top-Left Corner (Synthetix Analytics) ──
  ctx.save();
  ctx.font = `800 ${11 * dpr}px ${tvFontStack}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(100, 116, 139, 0.35)';
  ctx.fillText('SYNTHETIX ANALYTICS', 14 * dpr, 12 * dpr);
  ctx.restore();

  // ── LAYER 2: Standalone Volume Profile (VPVR — suppressed when MI-007 Vol Pro is drawing its Split Delta/Vol Profile) ──
  const mi007OwnsVolPro = Boolean(options.showMi007 && options.mi007Config?.showVolPro !== false && (options.mi007Data?.volumeProfile?.bins?.length ?? 0) > 0);
  if (options.showVolumeProfile && !mi007OwnsVolPro) {
    const visCandles = candles.slice(safeStart, safeEnd);
    const vpData = calculateVolumeProfile(visCandles, pMin, pMax, 40, true);
    const estTag = vpData.volumeQuality === 'ESTIMATED' ? ' (EST)' : '';
    if (vpData.buckets.length > 0 && vpData.maxBucketVolume > 0) {
      const maxBarW = chartW * 0.22;
      for (const b of vpData.buckets) {
        const yT = priceToY(b.priceHigh), yB = priceToY(b.priceLow);
        const barH = Math.max(Math.abs(yB - yT) - 0.5, 1);
        const y = Math.min(yT, yB);
        const inVA = b.priceLow >= vpData.valPrice && b.priceHigh <= vpData.vahPrice;
        const alphaM = inVA ? 1 : 0.4;
        const totalFrac = Math.min(1, b.totalVolume / vpData.maxBucketVolume);
        const barTW = maxBarW * totalFrac;
        const buyR = b.totalVolume > 0 ? b.buyVolume / b.totalVolume : 0.5;
        const buyW = barTW * buyR, sellW = barTW - buyW;
        // Left-aligned Volume Profile histogram docked to the left edge of the chart
        ctx.fillStyle = `rgba(255,23,68,${0.48*alphaM})`; ctx.fillRect(0, y, sellW, barH);
        ctx.fillStyle = `rgba(0,230,118,${0.48*alphaM})`; ctx.fillRect(sellW, y, buyW, barH);
      }
      // VAH/VAL/POC lines
      if (vpData.vahPrice >= pMin && vpData.vahPrice <= pMax) {
        const vy = priceToY(vpData.vahPrice);
        ctx.save(); ctx.setLineDash([4*dpr,4*dpr]); ctx.strokeStyle='rgba(66,165,245,0.7)'; ctx.lineWidth=1*dpr;
        ctx.beginPath(); ctx.moveTo(0,vy); ctx.lineTo(chartW,vy); ctx.stroke(); ctx.setLineDash([]);
        ctx.font=`bold ${8*dpr}px "JetBrains Mono",monospace`; ctx.fillStyle='rgba(66,165,245,0.9)'; ctx.textAlign='left';
        ctx.fillText(`VAH${estTag}: ${formatPrice(vpData.vahPrice)}`, 4*dpr, vy-4*dpr); ctx.restore();
      }
      if (vpData.valPrice >= pMin && vpData.valPrice <= pMax) {
        const vy = priceToY(vpData.valPrice);
        ctx.save(); ctx.setLineDash([4*dpr,4*dpr]); ctx.strokeStyle='rgba(66,165,245,0.7)'; ctx.lineWidth=1*dpr;
        ctx.beginPath(); ctx.moveTo(0,vy); ctx.lineTo(chartW,vy); ctx.stroke(); ctx.setLineDash([]);
        ctx.font=`bold ${8*dpr}px "JetBrains Mono",monospace`; ctx.fillStyle='rgba(66,165,245,0.9)'; ctx.textAlign='left';
        ctx.fillText(`VAL${estTag}: ${formatPrice(vpData.valPrice)}`, 4*dpr, vy+2*dpr); ctx.restore();
      }
      if (vpData.pocPrice >= pMin && vpData.pocPrice <= pMax) {
        const py = priceToY(vpData.pocPrice);
        ctx.save(); ctx.strokeStyle='#FF5252'; ctx.lineWidth=1.5*dpr;
        ctx.beginPath(); ctx.moveTo(0,py); ctx.lineTo(chartW,py); ctx.stroke();
        ctx.font=`900 ${8*dpr}px "JetBrains Mono",monospace`; ctx.fillStyle='#FF5252'; ctx.textAlign='left';
        ctx.fillText(`POC${estTag}: ${formatPrice(vpData.pocPrice)}`, 4*dpr, py-4*dpr); ctx.restore();
      }
    } else {
      // VP1: Zero-volume cash indices / forex feeds cannot render fabricated volume; show clear notice instead of silent no-op
      const msg = 'VPVR: NO EXCHANGE VOLUME ON THIS FEED (USE STOCKS / CRYPTO / FUTURES)';
      ctx.save();
      ctx.font = `bold ${9 * dpr}px "JetBrains Mono",monospace`;
      const tw = ctx.measureText(msg).width;
      const bx = 12 * dpr;
      const by = 32 * dpr;
      const bw = tw + 16 * dpr;
      const bh = 20 * dpr;
      ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.92)';
      ctx.strokeStyle = isDark ? 'rgba(245, 158, 11, 0.55)' : 'rgba(217, 119, 6, 0.55)';
      ctx.lineWidth = 1 * dpr;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = isDark ? '#FBBF24' : '#B45309';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(msg, bx + 8 * dpr, by + bh / 2);
      ctx.restore();
    }
  }

  // Reserve bottom volume-bar band and left VOL PRO / VPVR margin so SMC HUD/labels never hide behind them
  const volReservedH = (options.showVolume && !options.showVolumePanel) ? chartH * 0.10 : 0;
  const leftProfileMargin = (mi007OwnsVolPro || options.showVolumeProfile) ? Math.min(132 * dpr, chartW * 0.18) : 0;
  const foregroundSmcCallbacks: Array<() => void> = [];

  // ── LAYER 3: Smart Money Concepts (SMC) Overlays (enabled by SMC button OR MI-007 SMC sub-toggle) ──
  const mi007WantsSmc = Boolean(options.showMi007 && options.mi007Config?.showSmc !== false);
  const standaloneSmcEnabled = options.smcConfig !== undefined
    ? Boolean(options.smcConfig?.enabled)
    : Boolean(options.showSmcOverlay);
  const isSmcActive = standaloneSmcEnabled || mi007WantsSmc;
  const resolvedSmcData = (options.showMi007 && options.mi007Data?.smc)
    ? options.mi007Data.smc
    : options.smcData;

  if (isSmcActive && resolvedSmcData) {
    const rawSmcCfg = options.smcConfig || DEFAULT_SMC_CONFIG;
    // Only apply automatic defaults when standalone SMC is completely OFF and MI-007's SMC sub-toggle is driving the layer;
    // when standalone SMC is ON (or user has configured toggles), strictly honor every individual toggle in rawSmcCfg!
    const useMi007DefaultPreset = mi007WantsSmc && !standaloneSmcEnabled;
    const smcCfg: SmcConfig = {
      ...DEFAULT_SMC_CONFIG,
      ...rawSmcCfg,
      enabled: true,
      visualizationMode: rawSmcCfg.visualizationMode || 'clean',
      ...(useMi007DefaultPreset ? MI007_SMC_PRESET : {}),
      // Removed EQH/EQL & standalone liquidity-level lines must never render regardless of stale config/presets
      showEqualHighLow: false,
      showLiquidityLevels: false,
    };
    const smcData = resolvedSmcData;
    const isBullishMaster = smcCfg.showBullishSetups !== false;
    const isBearishMaster = smcCfg.showBearishSetups !== false;

    // Institutional Smart Annotation Collision & Layout Engine (reused across frames)
    sharedAnnotationManager.reset(dpr);
    const sam = sharedAnnotationManager;
    const visMode: SmcVisualizationMode = smcCfg.visualizationMode || 'clean';
    const isCleanMode = visMode === 'clean';
    const isAdvancedMode = visMode === 'advanced';
    const isAnalysisMode = visMode === 'analysis';
    const enableHistoricalFading = smcCfg.enableHistoricalFading !== false;
    const enableCollisionControl = smcCfg.enableCollisionControl !== false;
    const lastBarIdx = candles.length - 1;
    const lastCandleIdx = Math.min(endIdx - 1, candles.length - 1);
    const lastCandleX = (lastCandleIdx - startIdx) * candleW + candleW / 2;
    const curPrice = options.currentPriceOverride && options.currentPriceOverride > 0
      ? options.currentPriceOverride
      : (candles[candles.length - 1]?.close ?? 0);
    const curPriceY = curPrice > 0 ? priceToY(curPrice) : -999;

    // Register protected zones: Current active forming candle & Live price axis beacon
    sam.addExclusionZone({
      x1: lastCandleX - candleW * 1.5,
      y1: 0,
      x2: chartW,
      y2: chartH,
      reason: 'Current Forming Candle & Live Action',
    });
    if (curPriceY > 0) {
      sam.addExclusionZone({
        x1: chartW - 85 * dpr,
        y1: curPriceY - 18 * dpr,
        x2: chartW,
        y2: curPriceY + 18 * dpr,
        reason: 'Live Price Beacon',
      });
    }

    // 1. Premium & Discount Zones (Dealing Range)
    const dr = smcData.dealingRange;
    if (smcCfg.showPremiumDiscount === true && dr.highPrice > dr.lowPrice) {
      const yHigh = Math.max(0, Math.min(chartH, priceToY(dr.highPrice)));
      const yLow = Math.max(0, Math.min(chartH, priceToY(dr.lowPrice)));
      const yEq = Math.max(0, Math.min(chartH, priceToY(dr.equilibriumPrice)));

      ctx.save();
      // Premium Zone (>50% to High) - Subtle non-obtrusive auction boundary
      if (yEq > yHigh) {
        ctx.fillStyle = isDark ? 'rgba(244, 63, 94, 0.02)' : 'rgba(244, 63, 94, 0.015)';
        ctx.fillRect(0, yHigh, chartW, yEq - yHigh);

        // Compact right-docked micro badge
        ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
        const pBadge = 'PREMIUM';
        const ptm = ctx.measureText(pBadge);
        const pbw = ptm.width + 6 * dpr;
        const pbh = 11 * dpr;
        ctx.fillStyle = 'rgba(244, 63, 94, 0.12)';
        ctx.fillRect(chartW - pbw - 6 * dpr, yHigh + 3 * dpr, pbw, pbh);
        ctx.fillStyle = '#E11D48';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(pBadge, chartW - 9 * dpr, yHigh + 3 * dpr + pbh / 2);
      }

      // Discount Zone (<50% to Low) - Subtle non-obtrusive auction boundary
      if (yLow > yEq) {
        ctx.fillStyle = isDark ? 'rgba(16, 185, 129, 0.02)' : 'rgba(16, 185, 129, 0.015)';
        ctx.fillRect(0, yEq, chartW, yLow - yEq);

        // Compact right-docked micro badge
        ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
        const dBadge = 'DISCOUNT';
        const dtm = ctx.measureText(dBadge);
        const dbw = dtm.width + 6 * dpr;
        const dbh = 11 * dpr;
        ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
        ctx.fillRect(chartW - dbw - 6 * dpr, yLow - dbh - 3 * dpr, dbw, dbh);
        ctx.fillStyle = '#059669';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(dBadge, chartW - 9 * dpr, yLow - 3 * dpr - dbh / 2);
      }

      // Range boundaries: stroked only in non-clean modes to eliminate horizontal line clutter
      if (!isCleanMode) {
        ctx.setLineDash([4 * dpr, 4 * dpr]);
        ctx.lineWidth = 0.8 * dpr;
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.25)';
        ctx.beginPath();
        ctx.moveTo(0, yHigh);
        ctx.lineTo(chartW, yHigh);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(16, 185, 129, 0.25)';
        ctx.beginPath();
        ctx.moveTo(0, yLow);
        ctx.lineTo(chartW, yLow);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // 1b. Optimal Trade Entry (OTE 61.8% to 78.6%) — Subtle Translucent Background Zone (No full-width horizontal stroke lines)
    if (smcCfg.showOte === true && (isBullishMaster || isBearishMaster) && dr.highPrice > dr.lowPrice) {
      ctx.save();
      // Bullish Discount OTE: rendered in Discount zone (Long retracement)
      if (isBullishMaster && dr.discountOteRange && dr.discountOteRange[0] > 0) {
        const yOte1 = priceToY(dr.discountOteRange[0]);
        const yOte2 = priceToY(dr.discountOteRange[1]);
        const oteTop = Math.max(0, Math.min(chartH - 2 * dpr, Math.min(yOte1, yOte2)));
        const oteH = Math.max(Math.abs(yOte1 - yOte2), 2 * dpr);
        ctx.fillStyle = isDark ? 'rgba(16, 185, 129, 0.025)' : 'rgba(16, 185, 129, 0.02)';
        ctx.fillRect(0, oteTop, chartW, oteH);
        ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
        ctx.fillStyle = 'rgba(5, 150, 105, 0.65)';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`OTE [61.8% - 78.6%]`, 8 * dpr, oteTop + oteH / 2);
      }

      // Bearish Premium OTE: rendered in Premium zone (Short retracement)
      if (isBearishMaster && dr.premiumOteRange) {
        const premOte = dr.premiumOteRange;
        if (premOte[0] > 0 && premOte[1] > 0) {
          const yOte1 = priceToY(premOte[0]);
          const yOte2 = priceToY(premOte[1]);
          const oteTop = Math.max(0, Math.min(chartH - 2 * dpr, Math.min(yOte1, yOte2)));
          const oteH = Math.max(Math.abs(yOte1 - yOte2), 2 * dpr);
          ctx.fillStyle = isDark ? 'rgba(244, 63, 94, 0.025)' : 'rgba(244, 63, 94, 0.02)';
          ctx.fillRect(0, oteTop, chartW, oteH);
          ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
          ctx.fillStyle = 'rgba(225, 29, 72, 0.65)';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(`OTE [61.8% - 78.6%]`, 8 * dpr, oteTop + oteH / 2);
        }
      }
      ctx.restore();
    }

    // 2. Equilibrium Midline (EQ 50% — Golden Dash) — Anchored cleanly to recent candles, stops before active price beacon
    if (smcCfg.showEquilibrium === true && smcData.equilibriumPrice > 0 && smcData.equilibriumPrice >= pMin && smcData.equilibriumPrice <= pMax) {
      const eqY = priceToY(smcData.equilibriumPrice);
      const eqStartX = isCleanMode ? Math.max(0, lastCandleX - 220 * dpr) : 0;
      const eqStopX = isCleanMode ? Math.min(chartW - 65 * dpr, lastCandleX - 16 * dpr) : chartW;
      ctx.save();
      ctx.setLineDash([6 * dpr, 4 * dpr]);
      ctx.strokeStyle = isCleanMode ? 'rgba(217, 119, 6, 0.25)' : 'rgba(217, 119, 6, 0.50)';
      ctx.lineWidth = 0.8 * dpr;
      ctx.beginPath();
      ctx.moveTo(eqStartX, eqY);
      ctx.lineTo(eqStopX, eqY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Single minimalist midpoint pill docked cleanly near start of line
      const eqText = `50% EQ: ${formatPrice(smcData.equilibriumPrice, options.symbol)}`;
      ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
      const tm = ctx.measureText(eqText);
      const tw = tm.width + 8 * dpr;
      const th = 13 * dpr;
      const eqBadgeX = Math.max(8 * dpr, eqStartX + 6 * dpr);

      ctx.fillStyle = 'rgba(217, 119, 6, 0.12)';
      ctx.fillRect(eqBadgeX, eqY - th - 2 * dpr, tw, th);
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.35)';
      ctx.lineWidth = 0.8 * dpr;
      ctx.strokeRect(eqBadgeX, eqY - th - 2 * dpr, tw, th);

      ctx.fillStyle = '#D97706';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(eqText, eqBadgeX + 4 * dpr, eqY - th / 2 - 2 * dpr);
      ctx.restore();
    }

    // 3. Swing Point Labels (HH, HL, LH, LL) - Non-Overlapping Collision Prevention & Density Control
    if (smcCfg.showSwings === true && smcData.swings) {
      ctx.save();
      ctx.font = `bold ${8.5 * dpr}px "JetBrains Mono",monospace`;
      const th = 13 * dpr;

      // Filter visible swings within horizontal window & master bias
      let visibleSwings = smcData.swings.filter((sw) => {
        if (sw.index < startIdx || sw.index >= endIdx) return false;
        if (!isBullishMaster && !isBearishMaster) return false;
        if (!isBullishMaster && (sw.type === 'HH' || sw.type === 'HL')) return false;
        if (!isBearishMaster && (sw.type === 'LH' || sw.type === 'LL')) return false;
        // Respect Major Structure Only / Internal Market Structure across all interface modes
        if ((smcCfg.showMajorStructureOnly ?? isCleanMode) && !smcCfg.showInternalStructure && sw.significance === 'MINOR') return false;
        return true;
      });

      // Density control: institutional pivot spacing across the ENTIRE visible history
      const minBarSpacing = isCleanMode ? 8 : (candleW < 8 * dpr ? 8 : candleW < 14 * dpr ? 6 : 4);
      const minPixelSpacing = isCleanMode ? 55 * dpr : 45 * dpr;
      const maxSwingsAllowed = isCleanMode ? 40 : 120;

      if (visibleSwings.length > maxSwingsAllowed) {
        // Always evenly span the entire visible history instead of dropping the left side of the chart
        const step = visibleSwings.length / maxSwingsAllowed;
        const sampled: typeof visibleSwings = [];
        for (let si = 0; si < maxSwingsAllowed; si++) {
          sampled.push(visibleSwings[Math.floor(si * step)]);
        }
        visibleSwings = sampled;
      }

      interface RenderedSwingPill {
        x: number;
        yBox: number;
        w: number;
        h: number;
        isHigh: boolean;
        index: number;
      }
      const renderedPills: RenderedSwingPill[] = [];

      for (const sw of visibleSwings) {
        const li = sw.index - startIdx;
        const x = li * candleW + candleW / 2;
        const y = priceToY(sw.price);
        const isH = sw.isHigh;
        const text = sw.type;
        const tm = ctx.measureText(text);
        const tw = tm.width + 8 * dpr;
        let yBox = isH ? y - th - 4 * dpr : y + 4 * dpr;

        // Collision check against previously rendered swing labels
        let skip = false;
        for (const prev of renderedPills) {
          const xDist = Math.abs(x - prev.x);
          const barDist = Math.abs(sw.index - prev.index);

          if (xDist < minPixelSpacing || barDist < minBarSpacing) {
            if (isH === prev.isHigh) {
              skip = true;
              break;
            }
            const yDist = Math.abs(yBox - prev.yBox);
            if (yDist < th + 3 * dpr) {
              if (isH) {
                yBox = Math.min(yBox, prev.yBox - th - 3 * dpr);
              } else {
                yBox = Math.max(yBox, prev.yBox + prev.h + 3 * dpr);
              }
            }
          }
        }

        if (skip) continue;

        // Smart Collision Manager check
        if (enableCollisionControl) {
          const placement = sam.tryPlaceLabel({
            x: x - tw / 2,
            y: yBox,
            w: tw,
            h: th,
            priority: sw.significance === 'MAJOR' ? 50 : 25,
          });
          if (!placement.placed) continue;
          yBox = placement.y;
        }

        // Clamp yBox within chart viewport (above bottom volume bars)
        yBox = Math.max(2 * dpr, Math.min(chartH - volReservedH - th - 2 * dpr, yBox));

        // Keep historical swing labels clearly readable across the full chart history
        const alpha = enableHistoricalFading
          ? Math.max(0.85, sam.computeHistoricalAlpha(sw.index, lastBarIdx, visMode))
          : 1.0;

        const swX = x;
        const swY = yBox;
        const swW = tw;
        const swH = th;
        const swText = text;
        const swIsH = isH;
        const swAlpha = alpha;
        const swFont = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
        foregroundSmcCallbacks.push(() => {
          ctx.save();
          ctx.globalAlpha = swAlpha;
          ctx.font = swFont;
          ctx.fillStyle = swIsH ? 'rgba(244, 63, 94, 0.20)' : 'rgba(16, 185, 129, 0.20)';
          ctx.fillRect(swX - swW / 2, swY, swW, swH);
          ctx.strokeStyle = swIsH ? 'rgba(244, 63, 94, 0.72)' : 'rgba(16, 185, 129, 0.72)';
          ctx.lineWidth = 0.9 * dpr;
          ctx.strokeRect(swX - swW / 2, swY, swW, swH);

          ctx.fillStyle = swIsH ? '#E11D48' : '#059669';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(swText, swX, swY + swH / 2);
          ctx.restore();
        });

        renderedPills.push({ x, yBox, w: tw, h: th, isHigh: isH, index: sw.index });
      }
      ctx.restore();
    }

    // 4. Order Blocks & Breakers (Demand, Supply, Breakers) — Unmitigated Active Zones across Visible Viewport
    const lastPrice = candles[candles.length - 1]?.close || (pMin + pMax) / 2;
    const isTargetedMode = Boolean(options.targetSetupId);
    const baseQuota = isTargetedMode ? 1 : 8;

    const sortZonesByProximity = <T extends { topPrice: number; bottomPrice: number; startIndex: number; isMitigated?: boolean }>(zones: T[]): T[] => {
      const vpMid = (pMin + pMax) / 2;
      const vpMargin = Math.max((pMax - pMin) * 2.0, (pMax - pMin) + 100);
      return zones
        .filter(z => z.topPrice >= pMin - vpMargin && z.bottomPrice <= pMax + vpMargin)
        .slice()
        .sort((a, b) => {
          const aInPrice = a.bottomPrice <= pMax && a.topPrice >= pMin;
          const bInPrice = b.bottomPrice <= pMax && b.topPrice >= pMin;
          if (aInPrice && !bInPrice) return -1;
          if (!aInPrice && bInPrice) return 1;
          const aDist = Math.abs((a.topPrice + a.bottomPrice) / 2 - vpMid);
          const bDist = Math.abs((b.topPrice + b.bottomPrice) / 2 - vpMid);
          if (Math.abs(aDist - bDist) > (pMax - pMin) * 0.05) return aDist - bDist;
          return b.startIndex - a.startIndex;
        });
    };

    // Helper to identify targeted OB or setup focus
    const isTargetZone = (zone: { id?: string; startIndex: number; topPrice: number; bottomPrice: number }) => {
      if (!options.targetSetupId) return false;
      if (zone.id && options.targetSetupId.includes(zone.id)) return true;
      const targetedSetup = smcData.confirmedSetups.find(s => s.id === options.targetSetupId);
      if (targetedSetup) {
        if (Math.abs(targetedSetup.candleIndex - zone.startIndex) <= 2) return true;
        if (targetedSetup.entryPrice >= Math.min(zone.bottomPrice, zone.topPrice) && targetedSetup.entryPrice <= Math.max(zone.bottomPrice, zone.topPrice)) return true;
      }
      return false;
    };

    // Pure Order Blocks (Demand & Supply) — Unmitigated zones only (mitigated OB rendering permanently removed)
    // Direct toggle precedence: smcCfg.showBullishOb & smcCfg.showBearishOb govern display directly (never draws +BRK/-BRK)
    const showDemandBlocks = smcCfg.showBullishOb === true && smcCfg.showBullishSetups !== false;
    const showSupplyBlocks = smcCfg.showBearishOb === true && smcCfg.showBearishSetups !== false;
    const isViewingHistory = endIdx < candles.length - 10;
    const maxObPerSide = Math.max(smcCfg.maxVisibleZones || 8, isViewingHistory ? 12 : 8);
    const maxInvalidObPerSide = isViewingHistory ? 12 : 6;
    const isNotBreakerOb = (ob: SmcOrderBlock) =>
      !ob.isBreaker && !(ob.label && ob.label.toUpperCase().includes('BRK'));
    const isInvalidInViewport = (ob: SmcOrderBlock) =>
      ob.hasFvgImbalance === false || (ob.mitigationState === 'INVALIDATED' && ob.endIndex <= endIdx);
    const isMitigatedInViewport = (ob: SmcOrderBlock) =>
      !isInvalidInViewport(ob) && ob.isMitigated && ob.endIndex <= endIdx;
    const dedupeVerticalZones = <T extends { topPrice: number; bottomPrice: number }>(zones: T[]): T[] => {
      const kept: T[] = [];
      for (const z of zones) {
        const zH = Math.max(1e-6, Math.abs(z.topPrice - z.bottomPrice));
        const overlapsExisting = kept.some((k) => {
          const ov = Math.min(z.topPrice, k.topPrice) - Math.max(z.bottomPrice, k.bottomPrice);
          return ov > zH * 0.45;
        });
        if (!overlapsExisting) kept.push(z);
      }
      return kept;
    };

    // Valid institutional OB: Opposite candle + BOS/CHoCH break (rule score >= 2) or targeted setup
    const passesObCriteria = (ob: SmcOrderBlock) =>
      isTargetZone(ob) || ob.hasBosBreak === true || (ob.perfectObRulesPassed ?? 0) >= 2;

    const allCandidateDemand = (showDemandBlocks ? smcData.orderBlocks : [])
      .filter((ob) =>
        ob.isBullish &&
        isNotBreakerOb(ob) &&
        !isInvalidInViewport(ob) &&
        !isMitigatedInViewport(ob) &&
        !ob.isMitigated &&
        ob.startIndex <= endIdx &&
        (ob.startIndex >= startIdx || isTargetZone(ob)) &&
        passesObCriteria(ob) &&
        ob.topPrice >= pMin &&
        ob.bottomPrice <= pMax
      );
    const unmitigatedDemand = dedupeVerticalZones(
      sortZonesByProximity(allCandidateDemand)
    ).slice(0, maxObPerSide);
    const showInvalidObs = smcCfg.showInvalidObs === true;
    const invalidDemand = (showDemandBlocks && showInvalidObs ? smcData.orderBlocks : [])
      .filter((ob) =>
        ob.isBullish &&
        isNotBreakerOb(ob) &&
        isInvalidInViewport(ob) &&
        ob.startIndex >= startIdx &&
        ob.startIndex <= endIdx &&
        ob.topPrice >= pMin &&
        ob.bottomPrice <= pMax
      )
      .slice(-maxInvalidObPerSide);
    const demandBlocks = [...unmitigatedDemand, ...invalidDemand];

    const allCandidateSupply = (showSupplyBlocks ? smcData.orderBlocks : [])
      .filter((ob) =>
        !ob.isBullish &&
        isNotBreakerOb(ob) &&
        !isInvalidInViewport(ob) &&
        !isMitigatedInViewport(ob) &&
        !ob.isMitigated &&
        ob.startIndex <= endIdx &&
        (ob.startIndex >= startIdx || isTargetZone(ob)) &&
        passesObCriteria(ob) &&
        ob.topPrice >= pMin &&
        ob.bottomPrice <= pMax
      );
    const unmitigatedSupply = dedupeVerticalZones(
      sortZonesByProximity(allCandidateSupply)
    ).slice(0, maxObPerSide);
    const invalidSupply = (showSupplyBlocks && showInvalidObs ? smcData.orderBlocks : [])
      .filter((ob) =>
        !ob.isBullish &&
        isNotBreakerOb(ob) &&
        isInvalidInViewport(ob) &&
        ob.startIndex >= startIdx &&
        ob.startIndex <= endIdx &&
        ob.topPrice >= pMin &&
        ob.bottomPrice <= pMax
      )
      .slice(-maxInvalidObPerSide);
    const supplyBlocks = [...unmitigatedSupply, ...invalidSupply];

    // Breaker Blocks (+BRK Support & -BRK Resistance) — ONLY rendered when "Breakers & Inverse FVG" toggle is explicitly ON
    const shouldCheckBreakers = smcCfg.showBreakers === true && (smcCfg.showBullishBreakers === true || smcCfg.showBearishBreakers === true);
    const allCandidateBreakers = (shouldCheckBreakers ? smcData.breakers : []).filter((brk) => {
      if (smcCfg.showBreakers !== true) return false;
      if (brk.isBullish && smcCfg.showBullishBreakers !== true) return false;
      if (!brk.isBullish && smcCfg.showBearishBreakers !== true) return false;
      if (brk.isMitigated || brk.mitigationState === 'INVALIDATED') return false;
      if (brk.startIndex > endIdx) return false;
      if (brk.startIndex < startIdx && !isTargetZone(brk)) return false;
      if (brk.topPrice < pMin || brk.bottomPrice > pMax) return false;
      return true;
    });
    const bullBreakers = dedupeVerticalZones(sortZonesByProximity(allCandidateBreakers.filter(b => b.isBullish))).slice(0, 3);
    const bearBreakers = dedupeVerticalZones(sortZonesByProximity(allCandidateBreakers.filter(b => !b.isBullish))).slice(0, 3);
    const breakerBlocks = [...bullBreakers, ...bearBreakers];

    const blocksToRender = [...demandBlocks, ...supplyBlocks, ...breakerBlocks];

    // Collision-free zone badge placer shared across OB, Breaker, FVG, and IFVG tags
    const placedZoneBadges: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const resolveZoneBadgeY = (bx: number, preferredY: number, tw: number, th: number): number => {
      const minY = 4 * dpr;
      const maxY = Math.max(minY, chartH - volReservedH - th - 4 * dpr);
      const step = th + 2 * dpr;
      const overlaps = (y: number) =>
        placedZoneBadges.some(
          (r) => bx < r.x2 + 2 * dpr && bx + tw + 2 * dpr > r.x1 && y < r.y2 + 1 * dpr && y + th + 1 * dpr > r.y1
        );
      let candidate = Math.max(minY, Math.min(maxY, preferredY));
      if (overlaps(candidate)) {
        for (let slot = 1; slot <= 5; slot++) {
          const down = candidate + slot * step;
          if (down <= maxY && !overlaps(down)) {
            candidate = down;
            break;
          }
          const up = candidate - slot * step;
          if (up >= minY && !overlaps(up)) {
            candidate = up;
            break;
          }
        }
      }
      placedZoneBadges.push({ x1: bx, y1: candidate, x2: bx + tw, y2: candidate + th });
      return candidate;
    };

    for (const ob of blocksToRender) {
      const rawLs = ob.startIndex - startIdx;
      const rightLimitX = Math.min(chartW - 55 * dpr, Math.max(0, (candles.length - 1 - startIdx) * candleW - 4 * dpr));
      const maxZoneW = Math.max(candleW * 16, chartW * 0.28);
      const isInvalidOb = !ob.isBreaker && isInvalidInViewport(ob);
      const isMitInView = !ob.isBreaker && isMitigatedInViewport(ob);
      let lx: number;
      let rx: number;
      if (isInvalidOb || isMitInView) {
        const ls = Math.max(0, rawLs);
        const le = Math.min(visCnt, Math.max(ls, ob.endIndex - startIdx));
        lx = ls * candleW;
        rx = Math.min(rightLimitX, le * candleW + candleW, lx + maxZoneW);
      } else if (rawLs < 0) {
        // Off-screen historical active OB: render as a clean compact right-side price zone instead of carpeting all candles from x=0
        const compactW = Math.min(chartW * 0.22, Math.max(96 * dpr, candleW * 12));
        rx = rightLimitX;
        lx = Math.max(8 * dpr, rx - compactW);
      } else {
        // Active OB originated inside viewport: anchor cleanly at formation candle with bounded institutional width (never floods every candle)
        lx = rawLs * candleW;
        rx = Math.min(rightLimitX, lx + maxZoneW);
      }
      const bw = Math.max(candleW * 1.5, rx - lx);
      const yT = priceToY(ob.topPrice);
      const yB = priceToY(ob.bottomPrice);
      const bTop = Math.min(yT, yB);
      const bH = Math.max(Math.abs(yT - yB), 3 * dpr);
      if (bTop + bH < 0 || bTop > chartH - volReservedH || rx < 0 || lx > chartW) continue;

      const isTarget = isTargetZone(ob);
      const customBullOb = smcCfg.colors?.bullOb || '#0284C7';
      const customBearOb = smcCfg.colors?.bearOb || '#EF4444';
      let obColor = ob.isBullish ? customBullOb : customBearOb;
      let obBg = isTarget
        ? hexToRgbaStr(obColor, 0.12)
        : hexToRgbaStr(obColor, 0.035);
      let obBorder = isTarget
        ? hexToRgbaStr(obColor, 0.85)
        : hexToRgbaStr(obColor, 0.35);

      if (isInvalidOb) {
        obColor = '#DC2626';
        obBg = isDark ? 'rgba(245, 158, 11, 0.06)' : 'rgba(220, 38, 38, 0.045)';
        obBorder = 'rgba(220, 38, 38, 0.55)';
      } else if (ob.isBreaker) {
        obColor = ob.isBullish ? '#059669' : '#DC2626';
        obBg = isTarget
          ? (ob.isBullish ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)')
          : (ob.isBullish ? 'rgba(16, 185, 129, 0.04)' : 'rgba(239, 68, 68, 0.04)');
        obBorder = isTarget
          ? (ob.isBullish ? 'rgba(16, 185, 129, 0.85)' : 'rgba(239, 68, 68, 0.85)')
          : (ob.isBullish ? 'rgba(16, 185, 129, 0.40)' : 'rgba(239, 68, 68, 0.40)');
      }

      // Keep active-in-viewport Order Blocks at full 100% opacity; Invalid OBs clearly marked at 0.72
      const alpha = isInvalidOb ? 0.72 : isMitInView ? 0.55 : 1.0;

      ctx.save();
      ctx.globalAlpha = alpha;

      ctx.fillStyle = isInvalidOb
        ? obBg
        : isMitInView
        ? (ob.isBullish ? (isDark ? 'rgba(2, 132, 199, 0.04)' : 'rgba(2, 132, 199, 0.025)') : (isDark ? 'rgba(239, 68, 68, 0.04)' : 'rgba(239, 68, 68, 0.025)'))
        : obBg;
      ctx.fillRect(lx, bTop, bw, bH);
      if (ob.isBreaker || isMitInView || isInvalidOb) {
        ctx.setLineDash(isInvalidOb ? [3 * dpr, 3 * dpr] : [5 * dpr, 3 * dpr]);
      }
      ctx.strokeStyle = isInvalidOb
        ? obBorder
        : isMitInView
        ? (ob.isBullish ? 'rgba(2, 132, 199, 0.30)' : 'rgba(239, 68, 68, 0.30)')
        : obBorder;
      ctx.lineWidth = isTarget ? 1.4 * dpr : 0.8 * dpr;
      ctx.strokeRect(lx, bTop, bw, bH);
      if (ob.isBreaker || isMitInView || isInvalidOb) {
        ctx.setLineDash([]);
      }

      // Mean Threshold (50% MT / CE) — Midpoint magnet midline
      const mtPrice = (ob.topPrice + ob.bottomPrice) / 2;
      if (smcCfg.showFvgMidpoint && !isInvalidOb && mtPrice >= pMin && mtPrice <= pMax) {
        const yMt = priceToY(mtPrice);
        ctx.setLineDash([4 * dpr, 3 * dpr]);
        ctx.strokeStyle = ob.isBreaker ? (ob.isBullish ? 'rgba(16, 185, 129, 0.6)' : 'rgba(239, 68, 68, 0.6)') : (ob.isBullish ? 'rgba(2, 132, 199, 0.6)' : 'rgba(239, 68, 68, 0.6)');
        ctx.lineWidth = 0.8 * dpr;
        ctx.beginPath();
        ctx.moveTo(lx, yMt);
        ctx.lineTo(lx + bw, yMt);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Institutional corner micro badge (Clean: +OB / -OB / +BRK / -BRK / ✗ INV OB)
      const baseTag = isInvalidOb
        ? (ob.invalidReason === 'CONSOLIDATION_NO_SWEEP'
            ? '✗ INV OB (Chop)'
            : ob.hasFvgImbalance === false
              ? '✗ INV OB (No Gap)'
              : '✗ INV OB')
        : ob.isBreaker
        ? (ob.isBullish ? '+BRK' : '-BRK')
        : (ob.isBullish ? '+OB' : '-OB');
      const priceSpan = `${formatPrice(ob.bottomPrice, options.symbol)} - ${formatPrice(ob.topPrice, options.symbol)}`;
      const text = !isInvalidOb && bw > 90 * dpr ? `${baseTag} · ${priceSpan}` : baseTag;

      ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
      const tm = ctx.measureText(text);
      const tw = tm.width + 6 * dpr;
      const th = 12 * dpr;

      const badgeX = Math.max(4 * dpr, leftProfileMargin, Math.min(chartW - tw - 4 * dpr, lx + 2 * dpr));
      const badgeY = resolveZoneBadgeY(badgeX, bTop + 2 * dpr, tw, th);
      const obFont = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
      const obAlpha = ctx.globalAlpha;
      foregroundSmcCallbacks.push(() => {
        ctx.save();
        ctx.globalAlpha = obAlpha;
        ctx.font = obFont;
        ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.90)' : 'rgba(255, 255, 255, 0.92)';
        ctx.fillRect(badgeX, badgeY, tw, th);
        ctx.strokeStyle = obBorder;
        ctx.lineWidth = 0.8 * dpr;
        ctx.strokeRect(badgeX, badgeY, tw, th);

        ctx.fillStyle = obColor;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, badgeX + 3 * dpr, badgeY + th / 2);
        ctx.restore();
      });

      // Register into Smart Annotation Manager for hover telemetry
      sam.registerInteractiveZone({
        id: ob.id || `ob-${ob.startIndex}`,
        type: ob.isBreaker ? 'BREAKER' : 'OB',
        x1: lx,
        x2: rx,
        y1: bTop,
        y2: bTop + bH,
        title: `${ob.isBreaker ? (ob.isBullish ? 'Bullish Breaker (+BRK)' : 'Bearish Breaker (-BRK)') : (ob.isBullish ? 'Bullish Demand Order Block (+OB)' : 'Bearish Supply Order Block (-OB)')}`,
        subtitle: `${ob.isMitigated ? 'Mitigated / Tested' : 'Active Institutional Order Block'}`,
        details: [
          `Range: ₹${ob.bottomPrice.toFixed(2)} - ₹${ob.topPrice.toFixed(2)} (${Math.abs(ob.topPrice - ob.bottomPrice).toFixed(1)} pts)`,
          `50% MT: ₹${((ob.topPrice + ob.bottomPrice) / 2).toFixed(2)}`,
          `Formed: Bar #${ob.startIndex} (${lastBarIdx - ob.startIndex} bars ago)`,
        ],
      });

      ctx.restore();
    }

    // 5. Fair Value Gaps (FVG) & Inverse FVGs (IFVG) — Unmitigated active gaps only (mitigated FVG rendering permanently removed)
    const fvgBaseQuota = 8;

    const inWindowFvgs = smcData.fvgs.filter((fvg) => {
      if (fvg.isBullish && smcCfg.showBullishSetups === false) return false;
      if (!fvg.isBullish && smcCfg.showBearishSetups === false) return false;
      if (fvg.isMitigated || fvg.isInvalidated) return false;
      if (fvg.isInverse) {
        if (smcCfg.showBullishIfvg !== true && smcCfg.showBearishIfvg !== true) return false;
        if (fvg.isBullish && smcCfg.showBullishIfvg !== true) return false;
        if (!fvg.isBullish && smcCfg.showBearishIfvg !== true) return false;
      } else {
        if (smcCfg.showBullishFvg !== true && smcCfg.showBearishFvg !== true) return false;
        if (fvg.isBullish && smcCfg.showBullishFvg !== true) return false;
        if (!fvg.isBullish && smcCfg.showBearishFvg !== true) return false;
      }
      if (fvg.startIndex > endIdx) return false;
      if (fvg.startIndex < startIdx && !isTargetZone(fvg)) return false;
      if (fvg.topPrice < pMin || fvg.bottomPrice > pMax) return false;
      return true;
    });

    const getFvgGroup = (filterFn: (f: SmcFvg) => boolean) => {
      const candidates = inWindowFvgs.filter(filterFn);
      return sortZonesByProximity(candidates).slice(0, fvgBaseQuota);
    };

    const bullishFvgs = getFvgGroup((f) => f.isBullish && !f.isInverse);
    const bearishFvgs = getFvgGroup((f) => !f.isBullish && !f.isInverse);
    const bullishIfvgs = getFvgGroup((f) => f.isBullish && Boolean(f.isInverse));
    const bearishIfvgs = getFvgGroup((f) => !f.isBullish && Boolean(f.isInverse));

    const fvgsToRender = [...bullishFvgs, ...bearishFvgs, ...bullishIfvgs, ...bearishIfvgs];

    for (const fvg of fvgsToRender) {
      const isMit = fvg.isMitigated || fvg.isInvalidated;
      const rawLs = fvg.startIndex - startIdx;
      const rightLimitX = Math.min(chartW - 55 * dpr, Math.max(0, (candles.length - 1 - startIdx) * candleW - 4 * dpr));
      let lx: number;
      let rx: number;
      if (isMit) {
        const ls = Math.max(0, rawLs);
        const le = Math.min(visCnt, Math.max(ls, fvg.endIndex - startIdx));
        lx = ls * candleW;
        rx = Math.min(rightLimitX, le * candleW + candleW);
      } else if (rawLs < 0) {
        const compactW = Math.min(chartW * 0.20, Math.max(88 * dpr, candleW * 10));
        rx = rightLimitX;
        lx = Math.max(8 * dpr, rx - compactW);
      } else {
        lx = rawLs * candleW;
        const maxZoneW = Math.max(candleW * 14, chartW * 0.26);
        rx = Math.min(rightLimitX, lx + maxZoneW);
      }
      const bw = Math.max(candleW * 1.5, rx - lx);
      const yT = priceToY(fvg.topPrice);
      const yB = priceToY(fvg.bottomPrice);
      const bTop = Math.min(yT, yB);
      const bH = Math.max(Math.abs(yT - yB), 2 * dpr);
      if (bTop + bH < 0 || bTop > chartH - volReservedH || rx < 0 || lx > chartW) continue;
      const customBullFvg = smcCfg.colors?.bullFvg || '#10B981';
      const customBearFvg = smcCfg.colors?.bearFvg || '#F43F5E';
      const fvgHex = fvg.isInverse
        ? (fvg.isBullish ? '#06B6D4' : '#A855F7')
        : (fvg.isBullish ? customBullFvg : customBearFvg);
      const fa = isMit ? (isDark ? 0.025 : 0.02) : (fvg.isInverse ? 0.04 : 0.035);
      const ba = isMit ? 0.25 : (fvg.isInverse ? 0.45 : 0.35);

      // Keep active unmitigated FVGs at full 100% opacity
      const alpha = isMit ? 0.45 : 1.0;

      ctx.save();
      ctx.globalAlpha = alpha;

      ctx.fillStyle = hexToRgbaStr(fvgHex, fa);
      ctx.fillRect(lx, bTop, bw, bH);
      if (fvg.isInverse || isMit) {
        ctx.setLineDash([4 * dpr, 3 * dpr]);
      }
      ctx.strokeStyle = hexToRgbaStr(fvgHex, ba);
      ctx.lineWidth = (fvg.isInverse ? 1.0 : 0.8) * dpr;
      ctx.strokeRect(lx, bTop, bw, bH);
      if (fvg.isInverse || isMit) {
        ctx.setLineDash([]);
      }

      // Consequent Encroachment (50% Midline / CE) — Subtle dashed line
      if (smcCfg.showFvgMidpoint && fvg.cePrice) {
        const yCe = priceToY(fvg.cePrice);
        ctx.setLineDash([4 * dpr, 3 * dpr]);
        ctx.strokeStyle = hexToRgbaStr(fvgHex, 0.6);
        ctx.lineWidth = 0.8 * dpr;
        ctx.beginPath();
        ctx.moveTo(lx, yCe);
        ctx.lineTo(lx + bw, yCe);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Corner micro tag: +FVG / -FVG / +IFVG / -IFVG
      const tag = fvg.isInverse
        ? (fvg.isBullish ? '+IFVG' : '-IFVG')
        : (fvg.isBullish ? '+FVG' : '-FVG');

      ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
      const tm = ctx.measureText(tag);
      const tw = tm.width + 6 * dpr;
      const th = 12 * dpr;

      const badgeX = Math.max(4 * dpr, leftProfileMargin, Math.min(chartW - tw - 4 * dpr, lx + 2 * dpr));
      const badgeY = resolveZoneBadgeY(badgeX, bTop + 2 * dpr, tw, th);
      const fvgFont = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
      const fvgAlpha = ctx.globalAlpha;
      const fvgStroke = hexToRgbaStr(fvgHex, isMit ? 0.35 : 0.50);
      const fvgTextColor = fvg.isInverse
        ? (fvg.isBullish ? '#0891B2' : '#9333EA')
        : fvgHex;
      foregroundSmcCallbacks.push(() => {
        ctx.save();
        ctx.globalAlpha = fvgAlpha;
        ctx.font = fvgFont;
        ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.90)' : 'rgba(255, 255, 255, 0.92)';
        ctx.fillRect(badgeX, badgeY, tw, th);
        ctx.strokeStyle = fvgStroke;
        ctx.lineWidth = 0.8 * dpr;
        ctx.strokeRect(badgeX, badgeY, tw, th);

        ctx.fillStyle = fvgTextColor;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, badgeX + 3 * dpr, badgeY + th / 2);
        ctx.restore();
      });

      // Register interactive hover zone
      sam.registerInteractiveZone({
        id: fvg.id || `fvg-${fvg.startIndex}`,
        type: fvg.isInverse ? 'IFVG' : 'FVG',
        x1: lx,
        x2: rx,
        y1: bTop,
        y2: bTop + bH,
        title: `${fvg.isInverse ? (fvg.isBullish ? 'Bullish Inverse FVG (+IFVG)' : 'Bearish Inverse FVG (-IFVG)') : (fvg.isBullish ? 'Bullish Fair Value Gap (+FVG)' : 'Bearish Fair Value Gap (-FVG)')}`,
        subtitle: `${isMit ? 'Mitigated / Infilled' : 'Active Liquidity Imbalance'}`,
        details: [
          `Imbalance: ₹${fvg.bottomPrice.toFixed(2)} - ₹${fvg.topPrice.toFixed(2)} (${Math.abs(fvg.topPrice - fvg.bottomPrice).toFixed(1)} pts)`,
          `50% CE: ₹${fvg.cePrice.toFixed(2)}`,
          `Formed: Bar #${fvg.startIndex}`,
        ],
      });

      ctx.restore();
    }

    // 6. Market Structure Breaks (BOS / CHoCH) — Multi-Anchor & Forward Projection
    // Direct toggle precedence: showBos, showChoch, showBullishStructure, showBearishStructure govern directly
    const inWindowBreaks = smcData.structureBreaks.filter((sb) => {
      const isBos = sb.breakType === 'BOS';
      const isChoch = sb.breakType === 'CHoCH' || sb.breakType === 'MSS';
      if (isBos && smcCfg.showBos !== true) return false;
      if (isChoch && smcCfg.showChoch !== true) return false;
      if (smcCfg.showBos !== true && smcCfg.showChoch !== true) return false;

      // Respect Major Structure Only / Internal Market Structure across all interface modes,
      // but NEVER hide a CHoCH / MSS (even a minor one) so every subsequent BOS has a visible trend shift.
      if (!isChoch && (smcCfg.showMajorStructureOnly ?? isCleanMode) && !smcCfg.showInternalStructure && sb.significance === 'MINOR') {
        return false;
      }

      // Include any breaks where the breakout candle or swing origin is visible in the viewport
      const isInWindow = (sb.candleIndex >= startIdx - 5 && sb.candleIndex <= endIdx) ||
                         (sb.swingIndex >= startIdx && sb.swingIndex <= endIdx);
      if (!isInWindow) return false;

      // Price must be reasonably close to visible price bounds
      const pMargin = (pMax - pMin) * 0.35;
      if (sb.price < pMin - pMargin || sb.price > pMax + pMargin) return false;
      return true;
    });

    // Display structure breaks across the ENTIRE visible viewport (never drop left-side history)
    // NEVER thin out CHoCH / MSS breaks: preserve all CHoCH first, only stride-thin BOS if > maxBreaks.
    const maxBreaks = 80;
    let breaksToRender = inWindowBreaks;
    if (inWindowBreaks.length > maxBreaks) {
      const chochBreaks = inWindowBreaks.filter((sb) => sb.breakType === 'CHoCH' || sb.breakType === 'MSS');
      const bosBreaks = inWindowBreaks.filter((sb) => sb.breakType !== 'CHoCH' && sb.breakType !== 'MSS');
      const bosBudget = Math.max(0, maxBreaks - chochBreaks.length);
      let keptBos = bosBreaks;
      if (bosBreaks.length > bosBudget) {
        keptBos = [];
        if (bosBudget > 0) {
          const step = bosBreaks.length / bosBudget;
          for (let bi = 0; bi < bosBudget; bi++) {
            keptBos.push(bosBreaks[Math.floor(bi * step)]);
          }
        }
      }
      breaksToRender = [...chochBreaks, ...keptBos].sort((a, b) => a.candleIndex - b.candleIndex);
    }

    const placedBreakBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

    for (let sbi = 0; sbi < breaksToRender.length; sbi++) {
      const sb = breaksToRender[sbi];
      const isLatestBreak = sbi === breaksToRender.length - 1;
      const isChoch = sb.breakType === 'CHoCH' || sb.breakType === 'MSS';
      const isMinorChoch = isChoch && sb.significance === 'MINOR';
      const y = Math.max(14 * dpr, Math.min(chartH - 14 * dpr, priceToY(sb.price)));
      const color = sb.isBullish
        ? (smcCfg.colors?.bullStructure || '#059669')
        : (smcCfg.colors?.bearStructure || '#DC2626');

      // Start at the actual broken swing point; terminate STRICTLY at the breakout candle
      const rawX1 = (sb.swingIndex - startIdx) * candleW + candleW / 2;
      const rawX2 = (sb.candleIndex - startIdx) * candleW + candleW / 2;
      const startX = rawX1;
      const x1 = Math.max(0, Math.min(chartW, startX));
      const x2 = Math.max(0, Math.min(chartW, rawX2));

      // Keep historical breaks clearly readable across the full chart history; render minor CHoCH slightly softer
      const baseAlpha = enableHistoricalFading
        ? Math.max(0.85, sam.computeHistoricalAlpha(sb.candleIndex, lastBarIdx, visMode))
        : (isLatestBreak ? 1.0 : 0.85);
      const alpha = isMinorChoch && !isLatestBreak ? Math.min(baseAlpha, 0.72) : baseAlpha;

      ctx.save();
      ctx.globalAlpha = alpha;

      // 1. Broken swing segment: from origin swing to breakout candle (stops cleanly at breakout)
      if (x2 > x1) {
        if (isMinorChoch && !isLatestBreak) {
          ctx.setLineDash([3 * dpr, 2 * dpr]);
          ctx.lineWidth = 0.95 * dpr;
        } else if (isLatestBreak || isChoch) {
          ctx.setLineDash([]);
          ctx.lineWidth = 1.3 * dpr;
        } else {
          ctx.setLineDash([4 * dpr, 3 * dpr]);
          ctx.lineWidth = 0.8 * dpr;
        }
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Subtle vertical ticks at swing origin and break candle
        ctx.beginPath();
        ctx.moveTo(x1, y - 3 * dpr);
        ctx.lineTo(x1, y + 3 * dpr);
        ctx.moveTo(x2, y - 3 * dpr);
        ctx.lineTo(x2, y + 3 * dpr);
        ctx.stroke();
      }

      // 2. Badge label: Prominent badge for latest break / major CHoCH, slightly compact for minor CHoCH
      const midX = (x2 > x1 && (x1 + x2) / 2 > 35 * dpr)
        ? Math.max(35 * dpr, Math.min(chartW - 35 * dpr, (x1 + x2) / 2))
        : Math.max(35 * dpr, Math.min(chartW - 35 * dpr, Math.max(x2, 40 * dpr)));

      const text = sb.type || (sb.isBullish ? `+${sb.breakType}` : `-${sb.breakType}`);
      const fontSize = isMinorChoch && !isLatestBreak ? 6.8 * dpr : 7.5 * dpr;
      ctx.font = `bold ${fontSize}px "JetBrains Mono",monospace`;
      const tm = ctx.measureText(text);
      const tw = tm.width + (isMinorChoch && !isLatestBreak ? 6 * dpr : 8 * dpr);
      const th = isMinorChoch && !isLatestBreak ? 11.5 * dpr : 13 * dpr;
      let badgeY = y - th / 2;

      const minBadgeY = 4 * dpr;
      const maxBadgeY = chartH - volReservedH - th - 4 * dpr;
      const bx1 = midX - tw / 2;
      const bx2 = midX + tw / 2;
      const collidesBreakBox = (candY: number) =>
        placedBreakBoxes.some(
          (b) => bx1 < b.x2 + 2 * dpr && bx2 > b.x1 - 2 * dpr && candY < b.y2 + 2 * dpr && candY + th > b.y1 - 2 * dpr
        );

      let placedBySam = false;
      if (enableCollisionControl) {
        const placement = sam.tryPlaceLabel({
          x: bx1,
          y: badgeY,
          w: tw,
          h: th,
          priority: isChoch ? (isMinorChoch ? 65 : 75) : 50,
        });
        if (placement.placed) {
          badgeY = placement.y;
          placedBySam = true;
        }
      }

      // Deterministic vertical nudge fallback so overlapping structure labels always separate cleanly
      if (!placedBySam || collidesBreakBox(badgeY)) {
        const stepY = th + 2.5 * dpr;
        const preferDir = sb.isBullish ? -1 : 1;
        for (let k = 1; k <= 6; k++) {
          const candA = Math.max(minBadgeY, Math.min(maxBadgeY, badgeY + preferDir * k * stepY));
          if (!collidesBreakBox(candA)) {
            badgeY = candA;
            break;
          }
          const candB = Math.max(minBadgeY, Math.min(maxBadgeY, badgeY - preferDir * k * stepY));
          if (!collidesBreakBox(candB)) {
            badgeY = candB;
            break;
          }
        }
      }

      const sbMidX = midX;
      const sbBadgeY = Math.max(minBadgeY, Math.min(maxBadgeY, badgeY));
      placedBreakBoxes.push({ x1: bx1, y1: sbBadgeY, x2: bx2, y2: sbBadgeY + th });
      const sbW = tw;
      const sbH = th;
      const sbText = text;
      const sbFont = `bold ${fontSize}px "JetBrains Mono",monospace`;
      const sbAlpha = ctx.globalAlpha;
      const sbBg = hexToRgbaStr(color, isMinorChoch && !isLatestBreak ? 0.78 : isChoch ? 0.95 : 0.88);
      foregroundSmcCallbacks.push(() => {
        ctx.save();
        ctx.globalAlpha = sbAlpha;
        ctx.font = sbFont;
        ctx.fillStyle = sbBg;
        ctx.fillRect(sbMidX - sbW / 2, sbBadgeY, sbW, sbH);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 0.8 * dpr;
        ctx.strokeRect(sbMidX - sbW / 2, sbBadgeY, sbW, sbH);

        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sbText, sbMidX, sbBadgeY + sbH / 2);
        ctx.restore();
      });

      ctx.restore();
    }

    // 7. Liquidity Levels & 7b. Equal Highs / Equal Lows:
    // Equal High / Equal Low toggle was removed from the SMC filter — never render EQH/EQL or standalone liquidity-level lines.
    // Liquidity Sweeps is governed exclusively by `showSweeps === true` in Section 8 below.

    // 8. Liquidity Sweeps (SSL & BSL) — Strictly gated on `showSweeps === true` and never renders removed EQH/EQL sweep tags
    const shouldRenderSweeps = smcCfg.showSweeps === true;
    if (shouldRenderSweeps && smcData.sweeps) {
      const visibleSweeps = smcData.sweeps.filter((sw) => {
        if (smcCfg.showSweeps !== true) return false;
        if (sw.isHighSweep && smcCfg.showBslSweeps === false) return false;
        if (!sw.isHighSweep && smcCfg.showSslSweeps === false) return false;
        const upperLbl = (sw.label || '').toUpperCase();
        if (upperLbl.includes('EQH') || upperLbl.includes('EQL')) return false;
        return sw.candleIndex >= startIdx - 5 && sw.candleIndex <= endIdx;
      });

      // Cluster adjacent sweeps to eliminate stacked repeated badges
      const aggregatedSweeps = sam.aggregateSweeps(visibleSweeps, 2);
      const sweepsToRender = aggregatedSweeps.slice(-80);

      for (const sw of sweepsToRender) {
        const li = sw.candleIndex - startIdx;
        const rawX = li * candleW + candleW / 2;
        const xSweep = Math.max(25 * dpr, Math.min(chartW - 25 * dpr, rawX));
        const yWick = Math.max(18 * dpr, Math.min(chartH - 18 * dpr, priceToY(sw.price)));
        const yLevel = sw.sweptLevelPrice ? Math.max(18 * dpr, Math.min(chartH - 18 * dpr, priceToY(sw.sweptLevelPrice))) : yWick;
        const isHigh = sw.isHighSweep;
        const color = isHigh
          ? (smcCfg.colors?.bearSweep || '#DC2626')
          : (smcCfg.colors?.bullSweep || '#059669');
        const label = sw.label;

        // Keep historical liquidity sweeps clearly readable across the full chart history
        const alpha = enableHistoricalFading
          ? Math.max(0.85, sam.computeHistoricalAlpha(sw.candleIndex, lastBarIdx, visMode))
          : 1.0;

        ctx.save();
        ctx.globalAlpha = alpha;

        // In non-clean mode or when explicitly requested, draw swept level horizontal ray
        if (!isCleanMode) {
          const originBar = Math.max(0, li - 16);
          const xOrigin = Math.max(0, originBar * candleW);
          ctx.setLineDash([3 * dpr, 3 * dpr]);
          ctx.strokeStyle = isHigh ? 'rgba(239, 68, 68, 0.50)' : 'rgba(16, 185, 129, 0.50)';
          ctx.lineWidth = 0.8 * dpr;
          ctx.beginPath();
          ctx.moveTo(xOrigin, yLevel);
          ctx.lineTo(xSweep, yLevel);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Discrete wick-anchored chevron glyph (▼ for high sweep / ▲ for low sweep)
        ctx.fillStyle = color;
        ctx.beginPath();
        if (isHigh) {
          ctx.moveTo(xSweep, yWick - 2 * dpr);
          ctx.lineTo(xSweep - 3.5 * dpr, yWick - 6 * dpr);
          ctx.lineTo(xSweep + 3.5 * dpr, yWick - 6 * dpr);
        } else {
          ctx.moveTo(xSweep, yWick + 2 * dpr);
          ctx.lineTo(xSweep - 3.5 * dpr, yWick + 6 * dpr);
          ctx.lineTo(xSweep + 3.5 * dpr, yWick + 6 * dpr);
        }
        ctx.closePath();
        ctx.fill();

        // Discrete clean sweep badge near the rejection wick
        ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
        const tm = ctx.measureText(label);
        const tw = tm.width + 8 * dpr;
        const th = 12 * dpr;
        let badgeY = isHigh ? yWick - th - 7 * dpr : yWick + 7 * dpr;

        if (enableCollisionControl) {
          const placement = sam.tryPlaceLabel({
            x: xSweep - tw / 2,
            y: badgeY,
            w: tw,
            h: th,
            priority: 60,
          });
          if (!placement.placed) {
            ctx.restore();
            continue;
          }
          badgeY = placement.y;
        }
        badgeY = Math.max(20 * dpr, Math.min(chartH - volReservedH - th - 6 * dpr, badgeY));
        const swX = xSweep;
        const swY = badgeY;
        const swW = tw;
        const swH = th;
        const swLabel = label;
        const swBg = hexToRgbaStr(color, 0.92);
        const swFont = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
        const swAlpha = ctx.globalAlpha;
        foregroundSmcCallbacks.push(() => {
          ctx.save();
          ctx.globalAlpha = swAlpha;
          ctx.font = swFont;
          ctx.fillStyle = swBg;
          ctx.fillRect(swX - swW / 2, swY, swW, swH);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 0.8 * dpr;
          ctx.strokeRect(swX - swW / 2, swY, swW, swH);

          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(swLabel, swX, swY + swH / 2);
          ctx.restore();
        });
        ctx.restore();
      }
    }

    // 9. Session Levels (PDH, PDL) — Anchored cleanly to recent candles, stops before active price beacon
    if (smcCfg.showPdhPdl && smcData.sessionLevels) {
      const { pdh, pdl } = smcData.sessionLevels;
      const pdStartX = isCleanMode ? Math.max(0, lastCandleX - 220 * dpr) : 0;
      const pdStopX = isCleanMode ? Math.min(chartW - 65 * dpr, lastCandleX - 16 * dpr) : chartW;
      const pdColor = smcCfg.colors?.pdhPdl || '#2563EB';
      ctx.save();
      if (pdh && pdh > 0) {
        const yPdh = priceToY(pdh);
        if (yPdh >= -20 && yPdh <= chartH + 20) {
          const clampedY = Math.max(10 * dpr, Math.min(chartH - 10 * dpr, yPdh));
          ctx.setLineDash([6 * dpr, 4 * dpr]);
          ctx.strokeStyle = hexToRgbaStr(pdColor, 0.85);
          ctx.lineWidth = 1.3 * dpr;
          ctx.beginPath();
          ctx.moveTo(pdStartX, clampedY);
          ctx.lineTo(pdStopX, clampedY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = `bold ${8.5 * dpr}px "JetBrains Mono",monospace`;
          ctx.fillStyle = pdColor;
          ctx.textAlign = 'left';
          ctx.fillText(`PDH: ${formatPrice(pdh, options.symbol)}`, pdStartX + 8 * dpr, clampedY - 3 * dpr);
        }
      }
      if (pdl && pdl > 0) {
        const yPdl = priceToY(pdl);
        if (yPdl >= -20 && yPdl <= chartH + 20) {
          const clampedY = Math.max(10 * dpr, Math.min(chartH - 10 * dpr, yPdl));
          ctx.setLineDash([6 * dpr, 4 * dpr]);
          ctx.strokeStyle = hexToRgbaStr(pdColor, 0.85);
          ctx.lineWidth = 1.3 * dpr;
          ctx.beginPath();
          ctx.moveTo(pdStartX, clampedY);
          ctx.lineTo(pdStopX, clampedY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = `bold ${8.5 * dpr}px "JetBrains Mono",monospace`;
          ctx.fillStyle = pdColor;
          ctx.textAlign = 'left';
          ctx.fillText(`PDL: ${formatPrice(pdl, options.symbol)}`, pdStartX + 8 * dpr, clampedY + 11 * dpr);
        }
      }
      ctx.restore();
    }

    // 9b. Previous Week High & Low (PWH, PWL) — Anchored cleanly to recent candles, stops before active price beacon
    if (smcCfg.showPwhPwl && smcData.sessionLevels) {
      const { pwh, pwl } = smcData.sessionLevels;
      const pwStartX = isCleanMode ? Math.max(0, lastCandleX - 220 * dpr) : 0;
      const pwStopX = isCleanMode ? Math.min(chartW - 65 * dpr, lastCandleX - 16 * dpr) : chartW;
      ctx.save();
      if (pwh && pwh > 0) {
        const yPwh = priceToY(pwh);
        if (yPwh >= -20 && yPwh <= chartH + 20) {
          const clampedY = Math.max(10 * dpr, Math.min(chartH - 10 * dpr, yPwh));
          ctx.setLineDash([8 * dpr, 4 * dpr]);
          ctx.strokeStyle = '#6366F1'; // Indigo
          ctx.lineWidth = 1.4 * dpr;
          ctx.beginPath();
          ctx.moveTo(pwStartX, clampedY);
          ctx.lineTo(pwStopX, clampedY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = `bold ${8.5 * dpr}px "JetBrains Mono",monospace`;
          ctx.fillStyle = '#4F46E5';
          ctx.textAlign = 'left';
          ctx.fillText(`PWH: ${formatPrice(pwh, options.symbol)}`, pwStartX + 8 * dpr, clampedY - 4 * dpr);
        }
      }
      if (pwl && pwl > 0) {
        const yPwl = priceToY(pwl);
        if (yPwl >= -20 && yPwl <= chartH + 20) {
          const clampedY = Math.max(10 * dpr, Math.min(chartH - 10 * dpr, yPwl));
          ctx.setLineDash([8 * dpr, 4 * dpr]);
          ctx.strokeStyle = '#6366F1'; // Indigo
          ctx.lineWidth = 1.4 * dpr;
          ctx.beginPath();
          ctx.moveTo(pwStartX, clampedY);
          ctx.lineTo(pwStopX, clampedY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = `bold ${8.5 * dpr}px "JetBrains Mono",monospace`;
          ctx.fillStyle = '#4F46E5';
          ctx.textAlign = 'left';
          ctx.fillText(`PWL: ${formatPrice(pwl, options.symbol)}`, pwStartX + 8 * dpr, clampedY + 12 * dpr);
        }
      }
      ctx.restore();
    }

    // 10. Confirmed Directional SMC Setups (strictly governed by "SMC Trade Brackets" toggle: showBullishConfluence / showBearishConfluence; auto-suppressed when MI-007 owns the bracket)
    const showTradeBrackets = Boolean(smcCfg.showBullishConfluence === true || smcCfg.showBearishConfluence === true);
    const mi007OwnsBracket = Boolean(options.showMi007 && options.mi007Config?.showSmc !== false && options.mi007Data?.activeSetup?.isTradeable);
    if (showTradeBrackets && !mi007OwnsBracket && (smcData.confirmedSetups || smcData.allSetups || smcData.rejectedSetups)) {
      const terminalClose = candles[candles.length - 1]?.close ?? 0;
      const barIntervalMs = inferCandleIntervalMs(candles);
      const isIntradayChart = barIntervalMs > 0 && barIntervalMs <= 3_600_000;
      const latestDayKey =
        isIntradayChart && candles.length > 0
          ? getSmcTradingDayKey(candles[candles.length - 1].openTime, options.symbol)
          : '';
      let firstTodayIdx = 0;
      if (isIntradayChart && latestDayKey) {
        for (let i = candles.length - 1; i >= 0; i--) {
          if (getSmcTradingDayKey(candles[i].openTime, options.symbol) === latestDayKey) {
            firstTodayIdx = i;
          } else {
            break;
          }
        }
      }

      const isSlViolatedByPrice = (s: SmcConfirmedSetup) => {
        if (terminalClose <= 0 || s.status === 'TARGET_HIT') return false;
        return s.direction === 'BULLISH'
          ? terminalClose < s.stopLoss
          : terminalClose > s.stopLoss;
      };

      const isActiveSetup = (s: SmcConfirmedSetup) =>
        (s.qualityScore ?? 0) >= 60 &&
        !s.isRejectedPermanently &&
        !s.retestFailed &&
        !isSlViolatedByPrice(s) &&
        s.signalState !== 'REJECTED' &&
        s.signalState !== 'RETEST_FAILED' &&
        s.signalState !== 'INVALIDATED' &&
        s.actionTier !== 'REJECT' &&
        (lastBarIdx - s.candleIndex <= 80) &&
        (terminalClose <= 0 || Math.abs(s.entryPrice - terminalClose) / terminalClose <= 0.15) &&
        (s.status === 'CONFIRMED' || s.status === 'RETESTING' || s.status === 'ENTRY_ZONE_REACHED' || s.status === 'PENDING' || s.status === 'TARGET_HIT');

      let setupsToRender: SmcConfirmedSetup[] = [];

      // If deep-linked with a specific setup from SMC Scanner, only render if it is an accepted (>= 70) setup
      if (options.targetSmcSetup && isActiveSetup(options.targetSmcSetup)) {
        setupsToRender.push(options.targetSmcSetup);
      } else if (options.targetSetupId) {
        const targeted = (smcData.confirmedSetups || []).find((s) => s.id === options.targetSetupId)
          || (smcData.allSetups || []).find((s) => s.id === options.targetSetupId);
        if (targeted && isActiveSetup(targeted)) {
          const isTargetBull = targeted.direction === 'BULLISH';
          if ((isTargetBull && isBullishMaster) || (!isTargetBull && isBearishMaster)) {
            setupsToRender.push(targeted);
          }
        }
      }

      if (setupsToRender.length === 0) {
        // Select active setups that were formed within the visible/recent history
        const lastBarIdx = candles.length - 1;
        const rankSetup = (a: SmcConfirmedSetup, b: SmcConfirmedSetup) => {
          const aApproved = (a.qualityScore ?? 0) >= 70 ? 1 : 0;
          const bApproved = (b.qualityScore ?? 0) >= 70 ? 1 : 0;
          if (aApproved !== bApproved) return bApproved - aApproved;
          const aValidState = !a.retestFailed && a.signalState !== 'RETEST_FAILED' && a.signalState !== 'MISSED_ENTRY' && a.signalState !== 'EXPIRED' && a.signalState !== 'INVALIDATED' && a.signalState !== 'REJECTED' ? 1 : 0;
          const bValidState = !b.retestFailed && b.signalState !== 'RETEST_FAILED' && b.signalState !== 'MISSED_ENTRY' && b.signalState !== 'EXPIRED' && b.signalState !== 'INVALIDATED' && b.signalState !== 'REJECTED' ? 1 : 0;
          if (aValidState !== bValidState) return bValidState - aValidState;
          const stateScore = (stState?: string) =>
            stState === 'EXECUTED' ? 5 :
            stState === 'ENTRY_READY' ? 4 :
            stState === 'REJECTION_CONFIRMED' || stState === 'RETEST_CONFIRMED' ? 3 :
            stState === 'RETEST_TOUCHED' ? 2 :
            stState === 'CONDITIONAL_SETUP' ? 1 : 0;
          const aExec = stateScore(a.signalState);
          const bExec = stateScore(b.signalState);
          if (aExec !== bExec) return bExec - aExec;
          const aHasBos = a.validatingBreak ? 1 : 0;
          const bHasBos = b.validatingBreak ? 1 : 0;
          if (aHasBos !== bHasBos) return bHasBos - aHasBos;
          return (b.qualityScore ?? 0) - (a.qualityScore ?? 0);
        };

        const activeBullish = (smcData.confirmedSetups || [])
          .filter((s) => s.direction === 'BULLISH' && isActiveSetup(s) && s.setupType !== 'SESSION_LIQUIDITY' && Boolean(smcCfg.showBullishConfluence) && isBullishMaster && (lastBarIdx - s.candleIndex <= 60))
          .sort(rankSetup)[0];

        const activeBearish = (smcData.confirmedSetups || [])
          .filter((s) => s.direction === 'BEARISH' && isActiveSetup(s) && s.setupType !== 'SESSION_LIQUIDITY' && Boolean(smcCfg.showBearishConfluence) && isBearishMaster && (lastBarIdx - s.candleIndex <= 60))
          .sort(rankSetup)[0];

        if (activeBullish && activeBearish) {
          if (smcData.htfBias === 'BULLISH') {
            setupsToRender = [activeBullish];
          } else if (smcData.htfBias === 'BEARISH') {
            setupsToRender = [activeBearish];
          } else if (activeBullish.qualityScore !== activeBearish.qualityScore) {
            setupsToRender = [activeBullish.qualityScore > activeBearish.qualityScore ? activeBullish : activeBearish];
          } else {
            setupsToRender = [activeBullish.candleIndex >= activeBearish.candleIndex ? activeBullish : activeBearish];
          }
        } else if (activeBullish) {
          setupsToRender = [activeBullish];
        } else if (activeBearish) {
          setupsToRender = [activeBearish];
        }

        // Fallback 1: only show a very recent completed TARGET_HIT setup (<= 15 bars) if no opposing break occurred since
        // Never resurrect EXPIRED, MISSED_ENTRY, PENDING, or INVALIDATED setups from setupHistory
        if (setupsToRender.length === 0) {
          const candidatePool = [
            ...(smcData.confirmedSetups || []),
            ...(smcData.setupHistory || []),
          ];
          const recentCompleted = candidatePool
            .filter((s) =>
              !isSlViolatedByPrice(s) &&
              (s.qualityScore ?? 0) >= 60 &&
              !s.isRejectedPermanently &&
              !s.retestFailed &&
              s.status === 'TARGET_HIT' &&
              Boolean(s.isEntryLocked || s.rejectionConfirmed || s.confirmedOrderFill) &&
              s.signalState !== 'INVALIDATED' &&
              s.signalState !== 'RETEST_FAILED' &&
              s.signalState !== 'MISSED_ENTRY' &&
              s.signalState !== 'EXPIRED' &&
              s.actionTier !== 'REJECT' &&
              (lastBarIdx - s.candleIndex <= 15) &&
              !(smcData.structureBreaks || []).some((sb) => sb.candleIndex > s.candleIndex && sb.isBullish !== (s.direction === 'BULLISH') && (sb.breakType === 'CHoCH' || sb.structureType === 'EXTERNAL')) &&
              ((s.direction === 'BULLISH' && Boolean(smcCfg.showBullishConfluence) && isBullishMaster) ||
               (s.direction === 'BEARISH' && Boolean(smcCfg.showBearishConfluence) && isBearishMaster))
            )
            .sort((a, b) => b.candleIndex - a.candleIndex)[0];
          if (recentCompleted) {
            setupsToRender = [recentCompleted];
          }
        }

        // Fallback 2: if SMC Trade Brackets is explicitly ON and no pre-packaged setup matched, synthesize a live structural Trade Bracket aligned with the LATEST confirmed structure break
        if (setupsToRender.length === 0 && candles.length >= 10) {
          const lastC = candles[lastBarIdx];
          const refClose = lastC.close;
          const avgRange =
            candles.slice(-14).reduce((acc, c) => acc + Math.max(c.high - c.low, c.close * 0.002), 0) /
            Math.min(14, candles.length);
          const allowBull = smcCfg.showBullishConfluence === true && isBullishMaster;
          const allowBear = smcCfg.showBearishConfluence === true && isBearishMaster;
          const latestAnyBrk = [...(smcData.structureBreaks || [])]
            .sort((a, b) => b.candleIndex - a.candleIndex)[0];
          const latestAllowedBrk = [...(smcData.structureBreaks || [])]
            .filter((sb) => (sb.isBullish && allowBull) || (!sb.isBullish && allowBear))
            .sort((a, b) => b.candleIndex - a.candleIndex)[0];
          // Strictly respect the latest market structure direction (e.g. if latest CHoCH is bearish, never synthesize a stale bullish setup)
          const isBullSynth = !allowBear
            ? true
            : !allowBull
            ? false
            : latestAnyBrk
            ? latestAnyBrk.isBullish
            : latestAllowedBrk
            ? latestAllowedBrk.isBullish
            : smcData.htfBias !== 'BEARISH';
          const latestOb = [...(smcData.orderBlocks || [])]
            .filter((ob) =>
              !ob.isMitigated &&
              !ob.isBreaker &&
              ob.mitigationState !== 'INVALIDATED' &&
              ob.isBullish === isBullSynth &&
              (lastBarIdx - ob.startIndex <= 35) &&
              Math.abs((ob.topPrice + ob.bottomPrice) / 2 - refClose) <= refClose * 0.05
            )
            .sort((a, b) => b.startIndex - a.startIndex)[0];
          const anchorIdx = Math.max(startIdx, Math.max(0, lastBarIdx - 12));
          let entryP = latestOb ? (latestOb.topPrice + latestOb.bottomPrice) / 2 : refClose;
          let obStructBound = latestOb ? (isBullSynth ? latestOb.bottomPrice : latestOb.topPrice) : entryP;
          if (latestOb) {
            const winStart = Math.max(0, latestOb.startIndex - 3);
            const winEnd = Math.min(lastBarIdx, latestOb.startIndex + 3);
            for (let k = winStart; k <= winEnd; k++) {
              const c = candles[k];
              if (!c) continue;
              if (isBullSynth && c.low < obStructBound && (entryP - c.low) <= avgRange * 4.5) {
                obStructBound = c.low;
              } else if (!isBullSynth && c.high > obStructBound && (c.high - entryP) <= avgRange * 4.5) {
                obStructBound = c.high;
              }
            }
          }
          let slP = latestOb
            ? (isBullSynth ? obStructBound - avgRange * 0.35 : obStructBound + avgRange * 0.35)
            : (isBullSynth ? entryP - avgRange * 1.5 : entryP + avgRange * 1.5);
          // Never emit a synthesized bracket whose SL is already violated by current price
          if ((isBullSynth && refClose <= slP) || (!isBullSynth && refClose >= slP)) {
            entryP = refClose;
            slP = isBullSynth ? entryP - avgRange * 1.5 : entryP + avgRange * 1.5;
          }
          const riskP = Math.max(Math.abs(entryP - slP), avgRange * 0.5);
          const tp1P = isBullSynth ? entryP + riskP * 2.0 : entryP - riskP * 2.0;
          const tp2P = isBullSynth ? entryP + riskP * 3.0 : entryP - riskP * 3.0;
          setupsToRender = [
            {
              id: `synth_bracket_${anchorIdx}`,
              name: isBullSynth ? 'Bullish SMC Trade Setup' : 'Bearish SMC Trade Setup',
              setupType: latestOb ? 'OB_RETEST' : 'BOS_CONTINUATION',
              direction: isBullSynth ? 'BULLISH' : 'BEARISH',
              candleIndex: anchorIdx,
              time: candles[anchorIdx]?.openTime ?? lastC.openTime,
              entryPrice: entryP,
              stopLoss: slP,
              targetPrice: tp1P,
              targetPrice2: tp2P,
              riskReward: 2.0,
              status: 'CONFIRMED',
              lifecycleState: 'CONFIRMED',
              retestCount: 1,
              description: 'Active SMC Trade Bracket',
              formationTime: candles[anchorIdx]?.openTime ?? lastC.openTime,
              confirmationTime: candles[anchorIdx]?.openTime ?? lastC.openTime,
              qualityScore: 78,
              confluenceTier: 'HIGH',
              institutionalClass: isBullSynth ? 'Bullish Institutional Setup' : 'Bearish Institutional Setup',
              confluenceBreakdown: {
                htfAlignment: 16,
                liquidityConfirmation: 12,
                marketStructure: 14,
                orderBlockValidity: 14,
                fvgConfluence: 8,
                displacementStrength: 8,
                premiumDiscount: 6,
                volumeConfirmation: 0,
              },
              signalState: 'CONDITIONAL_SETUP',
              actionTier: 'CONDITIONAL_SETUP',
              entryBasis: latestOb ? 'OB 50%' : 'Structure Level',
              invalidationBasis: latestOb ? 'OB Distal' : 'Structure Swing',
              tp1Source: '2.0R',
              tp2Source: '3.0R',
            },
          ];
        }
      }

      for (const st of setupsToRender) {
        const isBull = st.direction === 'BULLISH';
        const isSynthLiveBracket = Boolean(st.id && st.id.startsWith('synth_bracket_'));
        const stDayKey = isIntradayChart
          ? getSmcTradingDayKey(candles[st.candleIndex]?.openTime ?? st.time, options.symbol)
          : '';
        // RR-005 / RR-006: Reproduce smcEngine's exact independent TP1 / TP2 / SL lifecycle on closed bars
        const maxLifespan = SMC_TRADE_LIFESPAN_BARS;
        let endCandleIdx = Math.min(candles.length - 1, st.candleIndex + maxLifespan);
        let isTradeOver = false;
        let tp1Reached = Boolean(st.tp1Hit);
        let tp2Reached = Boolean(st.tp2Hit);
        let tradeOutcome = tp2Reached ? 'TP2 HIT' : tp1Reached ? 'TP1 HIT' : 'ACTIVE';

        for (let ci = st.candleIndex + 1; !isSynthLiveBracket && ci < candles.length; ci++) {
          const c = candles[ci];
          if (!c || !isCandleClosed(c, barIntervalMs)) break;
          if (isIntradayChart && stDayKey && getSmcTradingDayKey(c.openTime, options.symbol) !== stDayKey) {
            endCandleIdx = Math.max(st.candleIndex, ci - 1);
            isTradeOver = true;
            tradeOutcome = tp1Reached ? 'TP1 HIT' : 'EXPIRED';
            break;
          }

          const slTouched = isBull
            ? (c.low <= st.stopLoss || c.close <= st.stopLoss)
            : (c.high >= st.stopLoss || c.close >= st.stopLoss);
          const tp1Touched = isBull ? c.high >= st.targetPrice : c.low <= st.targetPrice;
          const tp2Touched = (st.targetPrice2 && st.targetPrice2 > 0)
            ? (isBull ? c.high >= st.targetPrice2 : c.low <= st.targetPrice2)
            : false;

          // Resolve same-candle TP & SL conflict using LTF data when available
          if (slTouched && (tp1Touched || tp2Touched)) {
            const nextOpen = candles[ci + 1]?.openTime ?? (c.openTime + barIntervalMs);
            const resolved = resolveSameBarTpSlOrder(
              c,
              nextOpen,
              isBull,
              st.stopLoss,
              tp1Reached && st.targetPrice2 ? st.targetPrice2 : st.targetPrice,
              smcCfg.ltfCandles
            );
            if (resolved.order === 'TP_FIRST') {
              if (tp2Touched) {
                tp1Reached = true;
                tp2Reached = true;
                endCandleIdx = ci;
                isTradeOver = true;
                tradeOutcome = 'TP2 HIT';
                break;
              }
              if (tp1Touched && !tp1Reached) {
                tp1Reached = true;
                endCandleIdx = ci;
                isTradeOver = true;
                tradeOutcome = 'TP1 BANKED • EXITED';
                break;
              }
            }
          }

          if (slTouched) {
            endCandleIdx = ci;
            isTradeOver = true;
            tradeOutcome = tp1Reached ? 'TP1 BANKED • EXITED' : 'SL HIT';
            break;
          }

          if (tp1Touched && !tp1Reached) {
            tp1Reached = true;
            tradeOutcome = 'TP1 HIT';
            if (!st.targetPrice2 || st.targetPrice2 <= 0) {
              endCandleIdx = ci;
              isTradeOver = true;
              break;
            }
          }

          if (tp2Touched && !tp2Reached) {
            tp2Reached = true;
            endCandleIdx = ci;
            isTradeOver = true;
            tradeOutcome = 'TP2 HIT';
            break;
          }

          if (ci - st.candleIndex >= maxLifespan && !tp1Reached) {
            endCandleIdx = ci;
            isTradeOver = true;
            tradeOutcome = 'EXPIRED';
            break;
          }
        }

        // Show concluded trades within the visible viewport (bounded to endCandleIdx) so the chart isn't left blank after TP1/SL hit

        // If trade concluded prior to the visible viewport start, don't draw it
        if (isTradeOver && endCandleIdx < startIdx) {
          continue;
        }

        const lastCandleIdx = Math.min(endIdx - 1, candles.length - 1);
        const currentCandleX = (lastCandleIdx - startIdx) * candleW + candleW / 2;
        const maxRightX = chartW - 2 * dpr;

        // Lock bracket start strictly at the setup/breakout candle (st.candleIndex)
        const bracketStartIdx = st.candleIndex;
        const startX = (bracketStartIdx - startIdx) * candleW + candleW / 2;
        // Dynamic horizontal bracket expansion: extend cleanly to the latest live candle
        const endX = Math.max(
          (endCandleIdx - startIdx) * candleW + candleW / 2,
          currentCandleX + candleW * 0.5
        );

        const minBracketW = Math.max(36 * dpr, candleW * 2);
        const x = Math.max(8 * dpr, Math.min(startX, maxRightX - minBracketW));
        const rightBound = Math.min(maxRightX, Math.max(x + minBracketW, endX));
        const boxW = rightBound - x;

        const yEntry = priceToY(st.entryPrice);
        const ySL = priceToY(st.stopLoss);
        const yTP = priceToY(st.targetPrice);

        // Obtain current price level for collision prevention
        const lastC = candles[Math.min(endIdx - 1, candles.length - 1)];
        const curPrice = options.currentPriceOverride && options.currentPriceOverride > 0
          ? options.currentPriceOverride
          : (lastC ? lastC.close : 0);
        const yCur = curPrice > 0 ? priceToY(curPrice) : -999;

        ctx.save();
        // Keep live/open setups at full 100% opacity; only soften setups that actually hit SL or TP2
        if ((tradeOutcome === 'SL HIT' || tradeOutcome === 'TP2 HIT') && enableHistoricalFading) {
          ctx.globalAlpha = 0.75;
        }

        // 1. Take Profit (Reward) Zone (Entry to TP1) — Subtle green shaded region (clamped to viewport)
        const tpTopRaw = Math.min(yEntry, yTP);
        const tpBotRaw = Math.max(yEntry, yTP);
        const tpTop = Math.max(0, tpTopRaw);
        const tpBot = Math.min(chartH, tpBotRaw);
        const tpH = Math.max(tpBot - tpTop, 2 * dpr);
        if (tpBot > 0 && tpTop < chartH) {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
          ctx.fillRect(x, tpTop, boxW, tpH);
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.50)';
          ctx.lineWidth = 1 * dpr;
          ctx.setLineDash([4 * dpr, 3 * dpr]);
          ctx.strokeRect(x, tpTop, boxW, tpH);
          ctx.setLineDash([]);
        }

        // 2. Stop Loss (Risk) Zone (Entry to SL) — Subtle red shaded region (clamped to viewport)
        const slTopRaw = Math.min(yEntry, ySL);
        const slBotRaw = Math.max(yEntry, ySL);
        const slTop = Math.max(0, slTopRaw);
        const slBot = Math.min(chartH, slBotRaw);
        const slH = Math.max(slBot - slTop, 2 * dpr);
        if (slBot > 0 && slTop < chartH) {
          ctx.fillStyle = 'rgba(244, 63, 94, 0.08)';
          ctx.fillRect(x, slTop, boxW, slH);
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.50)';
          ctx.lineWidth = 1 * dpr;
          ctx.setLineDash([4 * dpr, 3 * dpr]);
          ctx.strokeRect(x, slTop, boxW, slH);
          ctx.setLineDash([]);
        }

        // 3. Entry Line (Thin Neutral Line - institutional hierarchy)
        ctx.strokeStyle = isDark ? '#94A3B8' : '#64748B';
        ctx.lineWidth = 1.2 * dpr;
        ctx.beginPath();
        ctx.moveTo(x, yEntry);
        ctx.lineTo(x + boxW, yEntry);
        ctx.stroke();

        // 3b. Validating Structural Break Line (Confirmed Swing -> Break Candle) — only show when BOS/CHoCH is enabled
        let vbRect: { x: number; y: number; w: number; h: number } | null = null;
        if ((smcCfg.showBos === true || smcCfg.showChoch === true) && st.validatingBreak && st.validatingBreak.swingIndex !== undefined && st.validatingBreak.price > 0) {
          const vb = st.validatingBreak;
          const yVb = Math.max(12 * dpr, Math.min(chartH - 12 * dpr, priceToY(vb.price)));
          const xSw = Math.max(4 * dpr, Math.min(maxRightX, (vb.swingIndex! - startIdx) * candleW + candleW / 2));
          const xBrk = Math.max(4 * dpr, Math.min(maxRightX, (vb.candleIndex - startIdx) * candleW + candleW / 2));
          if (xBrk > xSw) {
            const vbColor = isBull ? '#059669' : '#DC2626';
            ctx.save();
            ctx.setLineDash([4 * dpr, 2 * dpr]);
            ctx.strokeStyle = vbColor;
            ctx.lineWidth = 1.3 * dpr;
            ctx.beginPath();
            ctx.moveTo(xSw, yVb);
            ctx.lineTo(xBrk, yVb);
            ctx.moveTo(xSw, yVb - 3.5 * dpr);
            ctx.lineTo(xSw, yVb + 3.5 * dpr);
            ctx.moveTo(xBrk, yVb - 3.5 * dpr);
            ctx.lineTo(xBrk, yVb + 3.5 * dpr);
            ctx.stroke();
            ctx.setLineDash([]);

            const vbLabel = `${vb.breakType} ${isBull ? '↑' : '↓'} ${formatPrice(vb.price, options.symbol)}`;
            const vbFont = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
            ctx.font = vbFont;
            const vbTm = ctx.measureText(vbLabel);
            const vbW = vbTm.width + 8 * dpr;
            const vbH = 12 * dpr;
            const vbMidX = Math.max(8 * dpr, leftProfileMargin, Math.min(maxRightX - vbW, (xSw + xBrk) / 2 - vbW / 2));
            const vbBoxY = Math.max(4 * dpr, Math.min(chartH - volReservedH - vbH - 4 * dpr, isBull ? yVb - vbH - 3 * dpr : yVb + 3 * dpr));
            vbRect = { x: vbMidX, y: vbBoxY, w: vbW, h: vbH };
            const vbBg = isBull ? 'rgba(5, 150, 105, 0.92)' : 'rgba(220, 38, 38, 0.92)';
            foregroundSmcCallbacks.push(() => {
              ctx.save();
              ctx.font = vbFont;
              ctx.fillStyle = vbBg;
              ctx.fillRect(vbMidX, vbBoxY, vbW, vbH);
              ctx.fillStyle = '#FFFFFF';
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.fillText(vbLabel, vbMidX + 4 * dpr, vbBoxY + vbH / 2);
              ctx.restore();
            });
            ctx.restore();
          }
        }

        // 4. TP1 & TP2 Extension Lines & Clamped Badges (Always visible inside [20*dpr, chartH - volReservedH - 20*dpr])
        const maxBracketY = chartH - volReservedH;
        let finalTpY = Math.max(22 * dpr, Math.min(maxBracketY - 22 * dpr, yTP));
        let finalTp2Y = (st.targetPrice2 && st.targetPrice2 > 0)
          ? Math.max(8 * dpr, Math.min(maxBracketY - 8 * dpr, priceToY(st.targetPrice2)))
          : -999;
        const hasTp2 = st.targetPrice2 !== undefined && st.targetPrice2 > 0 && Math.abs(st.targetPrice2 - st.targetPrice) > 1e-6;

        if (hasTp2) {
          // Guarantee clean vertical separation between TP1 (14px) and TP2 (12px) badges (at least 20 * dpr center-to-center)
          const minTpGap = 20 * dpr;
          if (Math.abs(finalTp2Y - finalTpY) < minTpGap) {
            if (isBull) {
              finalTp2Y = Math.max(8 * dpr, finalTpY - minTpGap);
              if (Math.abs(finalTp2Y - finalTpY) < minTpGap) {
                finalTpY = Math.min(maxBracketY - 22 * dpr, finalTp2Y + minTpGap);
              }
            } else {
              finalTp2Y = Math.min(maxBracketY - 8 * dpr, finalTpY + minTpGap);
              if (Math.abs(finalTp2Y - finalTpY) < minTpGap) {
                finalTpY = Math.max(22 * dpr, finalTp2Y - minTpGap);
              }
            }
          }

          const trueTp2Y = priceToY(st.targetPrice2!);
          if (trueTp2Y >= 0 && trueTp2Y <= maxBracketY) {
            ctx.setLineDash([3 * dpr, 3 * dpr]);
            ctx.strokeStyle = 'rgba(5, 150, 105, 0.75)';
            ctx.lineWidth = 1 * dpr;
            ctx.beginPath();
            ctx.moveTo(x, trueTp2Y);
            ctx.lineTo(x + boxW, trueTp2Y);
            if (Math.abs(finalTp2Y - trueTp2Y) >= 2 * dpr) {
              ctx.moveTo(x + boxW, trueTp2Y);
              ctx.lineTo(x + boxW, finalTp2Y);
            }
            ctx.stroke();
            ctx.setLineDash([]);
          }

          // TP2 Badge (Compact institutional label on right edge of bracket)
          const actualRiskDist2 = Math.max(1e-9, Math.abs(st.entryPrice - st.stopLoss));
          const tp2Rr = (Math.abs(st.targetPrice2! - st.entryPrice) / actualRiskDist2).toFixed(1);
          const tp2Font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
          ctx.font = tp2Font;
          const tp2Text = `TP2 ${formatPrice(st.targetPrice2!, options.symbol)} (1:${tp2Rr})`;
          const tp2Tm = ctx.measureText(tp2Text);
          const tp2Rx = x + boxW;
          const tp2Y = finalTp2Y;
          const tp2W = tp2Tm.width;
          foregroundSmcCallbacks.push(() => {
            ctx.save();
            ctx.font = tp2Font;
            ctx.fillStyle = 'rgba(5, 150, 105, 0.94)';
            ctx.fillRect(tp2Rx - tp2W - 6 * dpr, tp2Y - 6 * dpr, tp2W + 6 * dpr, 12 * dpr);
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillText(tp2Text, tp2Rx - 3 * dpr, tp2Y);
            ctx.restore();
          });
        }

        // 5. Distinct Non-Overlapping Price Badges (Entry + Basis, SL + Risk %, TP1, TP2, Signal Status)
        const bracketBadgeFont = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
        ctx.font = bracketBadgeFont;

        // TP1 Badge (Compact institutional label)
        const actualRiskDist1 = Math.max(1e-9, Math.abs(st.entryPrice - st.stopLoss));
        const tp1Rr = (Math.abs(st.targetPrice - st.entryPrice) / actualRiskDist1).toFixed(1);
        const tpText = `TP1 ${formatPrice(st.targetPrice, options.symbol)} (1:${tp1Rr})`;
        const tpTm = ctx.measureText(tpText);
        const tp1Rx = x + boxW;
        const tp1Y = finalTpY;
        const tp1W = tpTm.width;
        foregroundSmcCallbacks.push(() => {
          ctx.save();
          ctx.font = bracketBadgeFont;
          ctx.fillStyle = 'rgba(16, 185, 129, 0.94)';
          ctx.fillRect(tp1Rx - tp1W - 8 * dpr, tp1Y - 7 * dpr, tp1W + 8 * dpr, 14 * dpr);
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(tpText, tp1Rx - 4 * dpr, tp1Y);
          ctx.restore();
        });

        // SL Badge (Compact institutional label on right edge of bracket)
        const riskPerUnit = Math.abs(st.entryPrice - st.stopLoss);
        const riskPct = ((riskPerUnit / Math.max(1e-9, st.entryPrice)) * 100).toFixed(2);
        const slText = `SL ${formatPrice(st.stopLoss, options.symbol)} (-${riskPct}%)`;
        const slTm = ctx.measureText(slText);
        let slOffset = 0;
        if (Math.abs(ySL - yEntry) < 18 * dpr) {
          slOffset += isBull ? 10 * dpr : -10 * dpr;
        }
        if (yCur > 0 && Math.abs((ySL + slOffset) - yCur) < 14 * dpr) {
          slOffset += isBull ? 12 * dpr : -12 * dpr;
        }
        let finalSlY = Math.max(8 * dpr, Math.min(maxBracketY - 8 * dpr, ySL + slOffset));
        const slRx = x + boxW;
        const slW = slTm.width;
        foregroundSmcCallbacks.push(() => {
          ctx.save();
          ctx.font = bracketBadgeFont;
          ctx.fillStyle = 'rgba(244, 63, 94, 0.94)';
          ctx.fillRect(slRx - slW - 8 * dpr, finalSlY - 7 * dpr, slW + 8 * dpr, 14 * dpr);
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(slText, slRx - 4 * dpr, finalSlY);
          ctx.restore();
        });

        // Entry Badge (Compact institutional label; clearly separated from break badge & SL)
        const entryPrefix = st.isEntryLocked ? 'ENTRY' : 'WAIT ENTRY';
        const entryText = `${entryPrefix} ${formatPrice(st.entryPrice, options.symbol)}`;
        const entryTm = ctx.measureText(entryText);
        const entryBadgeW = entryTm.width + 8 * dpr;
        const entryBadgeH = 14 * dpr;
        let entryBadgeY = yEntry - entryBadgeH / 2;
        if (yCur > 0 && Math.abs(yEntry - yCur) < 14 * dpr) {
          entryBadgeY += isBull ? -10 * dpr : 10 * dpr;
        }
        const entryBadgeX = boxW < 170 * dpr
          ? Math.max(4 * dpr, leftProfileMargin, x - entryBadgeW - 4 * dpr)
          : Math.max(leftProfileMargin, x + 4 * dpr);

        // Prevent Entry Badge from overlapping the CHoCH/BOS structural break badge (vbRect)
        if (vbRect) {
          const xOverlap = entryBadgeX < vbRect.x + vbRect.w + 4 * dpr && entryBadgeX + entryBadgeW + 4 * dpr > vbRect.x;
          const yOverlap = entryBadgeY < vbRect.y + vbRect.h + 3 * dpr && entryBadgeY + entryBadgeH + 3 * dpr > vbRect.y;
          if (xOverlap && yOverlap) {
            const aboveY = vbRect.y - entryBadgeH - 4 * dpr;
            const belowY = vbRect.y + vbRect.h + 4 * dpr;
            entryBadgeY = isBull
              ? (belowY + entryBadgeH <= maxBracketY - 4 * dpr ? belowY : aboveY)
              : (aboveY >= 24 * dpr ? aboveY : belowY);
          }
        }
        entryBadgeY = Math.max(4 * dpr, Math.min(maxBracketY - entryBadgeH - 4 * dpr, entryBadgeY));

        foregroundSmcCallbacks.push(() => {
          ctx.save();
          ctx.font = bracketBadgeFont;
          ctx.fillStyle = isDark ? 'rgba(30, 41, 59, 0.96)' : 'rgba(241, 245, 249, 0.96)';
          ctx.fillRect(entryBadgeX, entryBadgeY, entryBadgeW, entryBadgeH);
          ctx.strokeStyle = isDark ? '#64748B' : '#94A3B8';
          ctx.lineWidth = 1 * dpr;
          ctx.strokeRect(entryBadgeX, entryBadgeY, entryBadgeW, entryBadgeH);
          ctx.fillStyle = isDark ? '#E2E8F0' : '#334155';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(entryText, entryBadgeX + 4 * dpr, entryBadgeY + entryBadgeH / 2);
          ctx.restore();
        });

        // 6. Advanced SMC Header Signal Pill (Direction + Setup + Actual R:R + Setup Quality Score)
        const shortName = st.name
          .replace(/ \(Bullish\)| \(Bearish\)|Bullish |Bearish /g, '')
          .replace('Breaker Block Role Reversal', 'Breaker')
          .replace('Supply Order Block Retest', 'Supply OB')
          .replace('Demand Order Block Retest', 'Demand OB')
          .replace('BOS Trend Continuation', 'BOS Continuation')
          .replace('Trend Continuation', 'BOS')
          .replace('CHoCH Structural Reversal', 'CHoCH Reversal')
          .replace('MSS Structural Reversal', 'MSS Reversal')
          .replace('Structural Reversal', 'CHoCH')
          .replace('Multi-Timeframe SMC Alignment', 'MTF')
          .replace('50% CE Retracement', 'FVG CE')
          .replace('Dealing Range ', '')
          .replace('Liquidity Pool ', '')
          .replace('Power of Three ', '');
        const rrLabel = `1:${tp1Rr}`;
        const bosLabel = st.validatingBreak
          ? ` • ${st.validatingBreak.breakType} @ ${formatPrice(st.validatingBreak.price, options.symbol)}`
          : '';
        const tierText = (st.actionTier || (st.qualityScore && st.qualityScore < 70 ? 'REJECT' : 'CONDITIONAL_SETUP')).replace(/_/g, ' ');
        const scoreLabel = st.qualityScore ? ` • Quality ${Math.round(st.qualityScore)}/100 (${tierText})` : '';
        // Separate RETEST TOUCHED, RETEST FAILED, REJECTION CONFIRMED, and ENTRY READY into independent states;
        // if live price has recovered above short entry (or dropped below long entry / BOS), rejection is not holding.
        const isBreakSetup = st.setupType === 'BOS_CONTINUATION' || st.setupType === 'CHOCH_REVERSAL';
        const bosHoldRef = isBreakSetup && st.validatingBreak
          ? (isBull ? Math.max(st.entryPrice, st.validatingBreak.price) : Math.min(st.entryPrice, st.validatingBreak.price))
          : st.entryPrice;
        const priceRecoveredAgainstEntry = curPrice > 0 && (isBull ? curPrice < bosHoldRef : curPrice > bosHoldRef);
        const hasVerifiedRejection = Boolean(st.rejectionConfirmed && !st.retestFailed && (st.retestCount ?? 0) > 0 && !priceRecoveredAgainstEntry);
        const hasRetestTouch = Boolean(st.retestTouched || priceRecoveredAgainstEntry);
        const effectiveSignalState =
          st.retestFailed || st.signalState === 'RETEST_FAILED'
            ? 'RETEST_FAILED'
            : priceRecoveredAgainstEntry && hasRetestTouch
            ? 'RETEST_BELOW_BOS'
            : hasVerifiedRejection
            ? (options.isMarketOpen === false || st.signalState !== 'ENTRY_READY' ? 'REJECTION_CONFIRMED' : 'ENTRY_READY')
            : hasRetestTouch
            ? 'RETEST_TOUCHED'
            : (st.signalState === 'RETEST_CONFIRMED' || st.signalState === 'REJECTION_CONFIRMED' || st.signalState === 'ENTRY_READY')
            ? 'CONDITIONAL_SETUP'
            : (st.signalState || 'CONDITIONAL_SETUP');
        const lastCandle = candles[candles.length - 1];
        const liveHigh = Math.max(lastCandle?.high ?? 0, curPrice > 0 ? curPrice : 0);
        const liveLow = Math.min(lastCandle?.low ?? Infinity, curPrice > 0 ? curPrice : Infinity);
        const liveTp2Hit = Boolean(
          hasTp2 &&
          st.targetPrice2 != null &&
          (isBull ? liveHigh >= st.targetPrice2 : liveLow <= st.targetPrice2)
        );
        const liveTp1Hit = Boolean(
          isBull ? liveHigh >= st.targetPrice : liveLow <= st.targetPrice
        );
        // A target only counts as hit after a confirmed entry (closed rejection / locked entry / real fill),
        // matching the backtester. A bare zone touch that runs to target is a MISSED ENTRY, not a win.
        const hadConfirmedEntry = Boolean(st.rejectionConfirmed || st.isEntryLocked || st.confirmedOrderFill);
        const anyTp2Hit = st.status === 'EXITED' || st.tp2Hit || liveTp2Hit;
        const anyTp1Hit = st.status === 'TARGET_HIT' || st.tp1Hit || liveTp1Hit;
        const rawStatus =
          anyTp2Hit && hadConfirmedEntry
            ? 'TP2_HIT'
            : anyTp1Hit && hadConfirmedEntry
            ? 'TP1_HIT'
            : (anyTp1Hit || anyTp2Hit) && !hadConfirmedEntry
            ? 'MISSED_ENTRY'
            : isTradeOver && st.confirmedOrderFill
            ? tradeOutcome
            : effectiveSignalState;
        const statusLabel =
          rawStatus === 'TP2_HIT'
            ? 'TP2 HIT ✓'
            : rawStatus === 'TP1_HIT'
            ? 'TP1 HIT ✓'
            : rawStatus === 'RETEST_FAILED'
            ? 'RETEST FAILED'
            : rawStatus === 'RETEST_BELOW_BOS'
            ? (isBull ? 'BELOW BOS' : 'ABOVE BOS')
            : rawStatus === 'RETEST_TOUCHED'
            ? 'RETEST TOUCHED'
            : rawStatus === 'CONDITIONAL_SETUP'
            ? 'AWAITING RETEST'
            : rawStatus.replace(/_/g, ' ');
        const headerTag = `${isBull ? '▲ LONG' : '▼ SHORT'} · ${shortName} · ${rrLabel}${st.qualityScore ? ` · Q${Math.round(st.qualityScore)}` : ''} · ${statusLabel}`;
        ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
        const tm = ctx.measureText(headerTag);
        const tw = tm.width + 10 * dpr;
        const th = 14 * dpr;

        const topBadgeTop = Math.min(finalTpY - 7 * dpr, hasTp2 ? finalTp2Y - 6 * dpr : finalTpY - 7 * dpr, finalSlY - 7 * dpr);
        const botBadgeBottom = Math.max(finalTpY + 7 * dpr, hasTp2 ? finalTp2Y + 6 * dpr : finalTpY + 7 * dpr, finalSlY + 7 * dpr);
        const maxPillY = chartH - volReservedH - th - 6 * dpr;
        let badgeY = topBadgeTop > th + 10 * dpr
          ? Math.min(maxPillY, topBadgeTop - th - 6 * dpr)
          : Math.min(maxPillY, botBadgeBottom + 6 * dpr);
        // Ensure Header Pill never overlaps the SL badge when SL is near the top edge
        if (badgeY + th > topBadgeTop - 4 * dpr && badgeY < botBadgeBottom + 4 * dpr) {
          badgeY = Math.max(4 * dpr, topBadgeTop - th - 6 * dpr);
        }
        const hdrOverlapsSl = badgeY + th + 3 * dpr > finalSlY - 7 * dpr && badgeY - 3 * dpr < finalSlY + 7 * dpr;
        if (hdrOverlapsSl) {
          const shiftedSlY = badgeY + th + 11 * dpr;
          if (shiftedSlY + 7 * dpr <= maxBracketY - 4 * dpr) {
            finalSlY = shiftedSlY;
          }
        }
        const badgeX = Math.max(8 * dpr, leftProfileMargin, Math.min(chartW - tw - 70 * dpr, x + boxW - tw));
        const hdrBg = isBull ? 'rgba(5, 150, 105, 0.96)' : 'rgba(220, 38, 38, 0.96)';
        const hdrFont = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
        foregroundSmcCallbacks.push(() => {
          ctx.save();
          ctx.font = hdrFont;
          ctx.fillStyle = hdrBg;
          ctx.fillRect(badgeX, badgeY, tw, th);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1 * dpr;
          ctx.strokeRect(badgeX, badgeY, tw, th);

          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(headerTag, badgeX + 5 * dpr, badgeY + th / 2);
          ctx.restore();
        });
        ctx.restore();
      }
    }

    // 11. Right Price-Axis Non-Overlapping Label Management (Smart Annotation Engine)
    if (enableCollisionControl) {
      const axisBadges = sam.layoutPriceBadges(14 * dpr, chartH - volReservedH - 18 * dpr, 13 * dpr, curPriceY, isCleanMode ? 3 : 5);
      if (axisBadges.length > 0) {
        foregroundSmcCallbacks.push(() => {
          for (const badge of axisBadges) {
            ctx.save();
            ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
            const tm = ctx.measureText(badge.text);
            const bw = tm.width + 8 * dpr;
            const bh = 13 * dpr;
            const bx = chartW - bw - 3 * dpr;
            const by = badge.y;

            ctx.fillStyle = badge.bg;
            ctx.fillRect(bx, by, bw, bh);
            ctx.strokeStyle = badge.border;
            ctx.lineWidth = 0.8 * dpr;
            ctx.strokeRect(bx, by, bw, bh);

            ctx.fillStyle = badge.color;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(badge.text, bx + bw / 2, by + bh / 2);
            ctx.restore();
          }
        });
      }
    }
  }


  // ── LAYER 4: Volume Overlay (behind candles - quiet opacity & anchored baseline divider) ──
  if (options.showVolume && !options.showVolumePanel) {
    const volHeightRatio = 0.10; // 10% of canvas height (clean institutional proportion)
    const volH = chartH * volHeightRatio;
    const volDividerY = Math.floor(chartH - volH) + 0.5; // razor-sharp 1px baseline line

    ctx.save();
    // 1px anchored baseline divider across volume pane
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.06)';
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(0, volDividerY);
    ctx.lineTo(chartW, volDividerY);
    ctx.stroke();
    ctx.restore();

    const volGap = Math.max(1 * dpr, Math.min(3 * dpr, candleW * 0.20));
    const volBodyW = Math.max(1 * dpr, candleW - volGap);

    // Compute minV and maxV across viewport
    let minV = Infinity;
    let maxV = -Infinity;
    const volValues: number[] = [];

    for (let i = safeStart; i < safeEnd; i++) {
      const c = candles[i];
      const rawV = (c.volume && c.volume > 0) ? c.volume : 0;
      volValues.push(rawV);
      if (rawV > 0) {
        if (rawV < minV) minV = rawV;
        if (rawV > maxV) maxV = rawV;
      }
    }

    const hasRealVolumeVariation = maxV > 0 && Number.isFinite(minV) && ((maxV - minV) / Math.max(1, maxV) >= 0.08);

    // If volume is absent, constant, or flat (e.g. index/forex feeds with identical dummy volumes), derive realistic tick-volume proxy from candle range & momentum
    let effectiveVolumes: number[] = [];
    let effectiveMaxV = maxV;

    if (hasRealVolumeVariation) {
      effectiveVolumes = volValues;
      const sortedPositive = volValues.filter(v => v > 0).sort((a, b) => a - b);
      if (sortedPositive.length > 0) {
        const p90Idx = Math.floor(sortedPositive.length * 0.90);
        const p90V = sortedPositive[p90Idx] || maxV;
        // Clip extreme auction/closing spikes so normal intraday bars remain clearly legible
        effectiveMaxV = maxV > p90V * 2.5 ? p90V * 2.2 : maxV;
      }
    } else {
      let maxTickV = 0.0001;
      for (let i = safeStart; i < safeEnd; i++) {
        const c = candles[i];
        const body = Math.abs(c.close - c.open);
        const range = Math.max(c.high - c.low, body, c.close * 0.0004);
        const wick = range - body;
        const timeSeed = Math.abs(Math.sin((c.openTime / 3600000) * 1.5 + (c.openTime % 86400000) * 0.0001));
        const tickVol = ((body * 1.3 + wick * 0.7) / Math.max(0.0001, c.close) * 10000) * (0.65 + timeSeed * 0.70);
        effectiveVolumes.push(tickVol);
        if (tickVol > maxTickV) maxTickV = tickVol;
      }
      const sortedTicks = [...effectiveVolumes].sort((a, b) => a - b);
      const p90Tick = sortedTicks[Math.floor(sortedTicks.length * 0.90)] || maxTickV;
      effectiveMaxV = maxTickV > p90Tick * 2.5 ? p90Tick * 2.2 : maxTickV;
    }

    for (let i = safeStart; i < safeEnd; i++) {
      const li = i - startIdx;
      const x = Math.round(li * candleW + (candleW - volBodyW) / 2);
      const c = candles[i];
      const val = effectiveVolumes[i - safeStart] ?? 0;
      if (val <= 0) continue;

      const ratio = effectiveMaxV > 0 ? Math.max(0, Math.min(1.0, val / effectiveMaxV)) : 0;
      const barH = Math.max(2 * dpr, Math.round((0.08 + ratio * 0.84) * volH));
      const bTop = Math.round(chartH - barH);
      const bull = c.close >= c.open;
      ctx.fillStyle = bull
        ? (isDark ? 'rgba(38, 166, 154, 0.38)' : 'rgba(8, 153, 129, 0.32)')
        : (isDark ? 'rgba(239, 83, 80, 0.38)' : 'rgba(242, 54, 69, 0.32)');
      ctx.fillRect(x, bTop, Math.max(1, Math.round(volBodyW)), barH);
    }
  }

  // ── LAYER 4.5: Order Flow Footprint Canvas ───────────────────────────
  const isOrderFlowActive = Boolean(
    (options.showOrderFlow || options.orderFlowConfig?.enabled) &&
    options.orderFlowData &&
    options.orderFlowData.footprints.length > 0
  );

  if (isOrderFlowActive && options.orderFlowData && options.orderFlowConfig) {
    renderOrderFlowFootprint({
      ctx,
      candles,
      footprints: options.orderFlowData.footprints,
      activeZones: options.orderFlowData.activeZones,
      signals: options.orderFlowData.signals,
      config: {
        ...options.orderFlowConfig,
        dataSource: options.orderFlowData.dataSource,
      },
      priceToY,
      safeStart,
      safeEnd,
      startIdx,
      candleW,
      chartW,
      chartH,
      dpr,
      isDark,
      tickSize: options.orderFlowData.tickSizeUsed || 1.0,
    });
  }

  // ── LAYER 5: Candles ──────────────────────────────────────────────────
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, chartW, chartH); ctx.clip();

  const haCandles = options.chartType === 'HEIKIN_ASHI' ? toHeikinAshi(candles) : candles;
  const drawCandles = options.chartType === 'HEIKIN_ASHI' ? haCandles : candles;

  const activeLineColor = options.candleColors?.lineColor || LINE_COLOR;

  if (options.chartType === 'LINE') {
    ctx.beginPath(); let started = false;
    for (let i = safeStart; i < safeEnd; i++) {
      const x = (i-startIdx)*candleW + candleW/2, y = priceToY(candles[i].close);
      if (!started) { ctx.moveTo(x,y); started=true; } else ctx.lineTo(x,y);
    }
    ctx.strokeStyle = activeLineColor; ctx.lineWidth = 1.5*dpr; ctx.stroke();
  } else if (options.chartType === 'AREA') {
    const pts: {x:number;y:number}[] = [];
    for (let i = safeStart; i < safeEnd; i++) {
      pts.push({ x: (i-startIdx)*candleW+candleW/2, y: priceToY(candles[i].close) });
    }
    if (pts.length > 1) {
      // Fill
      ctx.beginPath(); ctx.moveTo(pts[0].x, chartH);
      pts.forEach(p => ctx.lineTo(p.x, p.y));
      ctx.lineTo(pts[pts.length-1].x, chartH); ctx.closePath();
      ctx.fillStyle = 'rgba(66,165,245,0.12)'; ctx.fill();
      // Line
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      pts.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
      ctx.strokeStyle = activeLineColor; ctx.lineWidth = 1.5*dpr; ctx.stroke();
    }
  } else if (!isOrderFlowActive || (candleW / dpr < 8)) {
    // Candlestick, Hollow, Heikin-Ashi (standard rendering when footprint is off or ultra-condensed)
    const candleGap = Math.max(1.5 * dpr, Math.min(3 * dpr, candleW * 0.25));
    const bodyW = Math.max(1 * dpr, candleW - candleGap);
    const wickW = Math.max(1 * dpr, 1);
    const isHollow = options.chartType === 'HOLLOW_CANDLE';
    for (let i = safeStart; i < Math.min(safeEnd, drawCandles.length); i++) {
      const li = i - startIdx;
      const c = drawCandles[i];
      const isLastBar = i === drawCandles.length - 1;
      const isDislocated = (isLastBar && c.close > 0 && options.currentPriceOverride && options.currentPriceOverride > 0)
        ? Math.abs(options.currentPriceOverride - c.close) / c.close > 0.25
        : false;
      const effectiveClose = (isLastBar && options.currentPriceOverride && options.currentPriceOverride > 0 && !isDislocated)
        ? options.currentPriceOverride
        : c.close;
      const effectiveHigh = isLastBar ? Math.max(c.high, effectiveClose) : c.high;
      const effectiveLow = isLastBar ? Math.min(c.low, effectiveClose) : c.low;

      // Use actual OHLC values directly — data sanitization is handled upstream
      const barClose = effectiveClose;
      const barOpen = c.open;
      const barHigh = effectiveHigh;
      const barLow = effectiveLow;

      const isOriginalBear = (c.close < c.open);
      const bull = isOriginalBear ? false : (barClose >= barOpen);
      const customColors = options.candleColors;
      const color = bull
        ? (customColors?.bullBody || themeColors.bull)
        : (customColors?.bearBody || themeColors.bear);
      const wickColor = bull
        ? (customColors?.bullWick || color)
        : (customColors?.bearWick || color);
      const strokeColor = customColors
        ? wickColor
        : (bull ? themeColors.strokeBull : themeColors.strokeBear);
      const cx = li * candleW + candleW / 2;
      const hY = priceToY(barHigh), lY = priceToY(barLow);
      const oY = priceToY(barOpen), cY = priceToY(barClose);
      const bTop = Math.min(oY, cY), bBot = Math.max(oY, cY);
      const rawBodyH = bBot - bTop;
      const minBodyH = Math.max(2.5 * dpr, 2.5);
      const bH = Math.max(rawBodyH, minBodyH);
      const midY = (oY + cY) / 2;
      const renderTop = rawBodyH < minBodyH ? midY - minBodyH / 2 : bTop;

      // Sub-Pixel Line Drawing: +0.5px offset centers 1px wick on physical pixel row for razor sharpness
      const wickX = Math.floor(cx) + 0.5;
      ctx.strokeStyle = wickColor;
      ctx.lineWidth = wickW;
      ctx.beginPath();
      ctx.moveTo(wickX, Math.round(hY));
      ctx.lineTo(wickX, Math.round(lY));
      ctx.stroke();

      // Body (crisp rectangular institutional fill with subtle definition outer stroke)
      const bLeft = Math.round(cx - bodyW / 2);
      const rTop = Math.round(renderTop);
      const bWidth = Math.max(1, Math.round(bodyW));
      const bHeight = Math.max(1, Math.round(bH));
      if (isHollow && bull) {
        ctx.fillStyle = themeColors.bg;
        ctx.fillRect(bLeft, rTop, bWidth, bHeight);
        ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.2 * dpr, 1);
        ctx.strokeRect(bLeft, rTop, bWidth, bHeight);
      } else {
        ctx.fillStyle = color;
        ctx.fillRect(bLeft, rTop, bWidth, bHeight);
        // Subtle 1px outer stroke for high visual definition (supports MT4 Black-on-White hollow/light bodies)
        if (bWidth >= 2 * dpr && bHeight >= 2 * dpr) {
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 1 * dpr;
          ctx.strokeRect(bLeft + 0.5 * dpr, rTop + 0.5 * dpr, bWidth - 1 * dpr, bHeight - 1 * dpr);
        }
      }

      // Active Bar Highlight & Glow: Commercial terminal outline & close level pulse
      if (isLastBar) {
        ctx.save();
        // 1. Subtle 1px outline with soft glow on active forming candle body
        ctx.shadowColor = color;
        ctx.shadowBlur = 5 * dpr;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2 * dpr;
        ctx.strokeRect(bLeft - 0.5 * dpr, rTop - 0.5 * dpr, bWidth + 1 * dpr, bHeight + 1 * dpr);
        ctx.restore();

        // 2. Subtle glow and 1px live tick highlight on active close level
        ctx.save();
        const closeY = Math.round(cY) + 0.5;
        // Soft luminous glow on close level
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 3 * dpr;
        ctx.beginPath();
        ctx.moveTo(bLeft - 2 * dpr, closeY);
        ctx.lineTo(bLeft + bWidth + 2 * dpr, closeY);
        ctx.stroke();

        // Crisp 1px close tick marker indicating live stream update
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1 * dpr;
        ctx.beginPath();
        ctx.moveTo(bLeft - 1 * dpr, closeY);
        ctx.lineTo(bLeft + bWidth + 1 * dpr, closeY);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  ctx.restore();

  // ── LAYER 6: Current Price Line ───────────────────────────────────────
  if (candles.length > 0) {
    const lastC = candles[Math.min(endIdx-1, candles.length-1)];
    const curPrice = options.currentPriceOverride && options.currentPriceOverride > 0 ? options.currentPriceOverride : lastC.close;
    const bull = curPrice >= lastC.open;
    const accent = bull ? themeColors.bull : themeColors.bear;
    const rawY = priceToY(curPrice);
    const clY = Math.max(2, Math.min(chartH - 2, rawY));

    // Dotted active tracker line across to price scale (TradingView standard)
    ctx.save();
    const lineY = Math.floor(clY) + 0.5;
    ctx.setLineDash([2 * dpr, 4 * dpr]);
    ctx.strokeStyle = bull ? themeColors.bull : themeColors.bear;
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(0, lineY);
    ctx.lineTo(chartW, lineY);
    ctx.stroke();
    ctx.restore();

    // Pill badge on right axis
    const prStr = formatPrice(curPrice, options.symbol);
    ctx.font = `bold ${11.5 * dpr}px ${TV_FONT_STACK}`;
    const tm = ctx.measureText(prStr);
    const padH = 6 * dpr, padV = 3.5 * dpr, dotR = 2.5 * dpr;
    const bW = Math.max(tm.width + padH * 2 + 10 * dpr, W - chartW - 4 * dpr);
    const bH2 = Math.round(11.5 * dpr + padV * 2);
    const bL = Math.round(chartW + 2 * dpr);
    const bT = Math.round(clY - bH2 / 2);
    // Pill bg
    ctx.fillStyle = accent;
    ctx.beginPath();
    const cr = 3.5 * dpr;
    ctx.moveTo(bL + cr, bT); ctx.lineTo(bL + bW - cr, bT); ctx.arcTo(bL + bW, bT, bL + bW, bT + cr, cr);
    ctx.lineTo(bL + bW, bT + bH2 - cr); ctx.arcTo(bL + bW, bT + bH2, bL + bW - cr, bT + bH2, cr);
    ctx.lineTo(bL + cr, bT + bH2); ctx.arcTo(bL, bT + bH2, bL, bT + bH2 - cr, cr);
    ctx.lineTo(bL, bT + cr); ctx.arcTo(bL, bT, bL + cr, bT, cr);
    ctx.closePath(); ctx.fill();
    // Live dot
    const txtColor = '#FFFFFF';
    ctx.fillStyle = txtColor;
    ctx.beginPath(); ctx.arc(bL + padH + dotR, Math.round(bT + bH2 / 2), dotR, 0, Math.PI * 2); ctx.fill();
    // Price text (high contrast bold white)
    ctx.fillStyle = txtColor;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(prStr, bL + padH + dotR * 2 + 3 * dpr, Math.round(bT + bH2 / 2));

    // ── Real-time Candle Countdown Timer (Clean stacked container with boundary clamping) ──
    const isMarketClosed = options.isMarketOpen === false;
    if (isMarketClosed) {
      // Market is closed: show a clean static CLOSED badge, never tick or show countdown
      const closedBadgeStr = 'CLOSED';
      const tPadV = 2.5 * dpr;
      const tH = Math.round(9 * dpr + tPadV * 2);
      const tW = bW;
      const tL = bL;
      const marginGap = Math.round(3 * dpr);
      let tT = bT + bH2 + marginGap;
      if (tT + tH > chartH - 8 * dpr) {
        tT = bT - tH - marginGap;
      }
      if (tT >= 2 * dpr && tT + tH <= H) {
        ctx.save();
        ctx.fillStyle = 'rgba(71, 85, 105, 0.90)';
        ctx.beginPath();
        const tcr = 3 * dpr;
        ctx.moveTo(tL + tcr, tT);
        ctx.lineTo(tL + tW - tcr, tT);
        ctx.arcTo(tL + tW, tT, tL + tW, tT + tcr, tcr);
        ctx.lineTo(tL + tW, tT + tH - tcr);
        ctx.arcTo(tL + tW, tT + tH, tL + tW - tcr, tT + tH, tcr);
        ctx.lineTo(tL + tcr, tT + tH);
        ctx.arcTo(tL, tT + tH, tL, tT + tH - tcr, tcr);
        ctx.lineTo(tL, tT + tcr);
        ctx.arcTo(tL, tT, tL + tcr, tT, tcr);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
        ctx.font = `700 ${8.5 * dpr}px ${TV_FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(closedBadgeStr, tL + tW / 2, tT + tH / 2);
        ctx.restore();
      }
    } else {
      const TF_DURATIONS: Record<string, number> = {
        '1M': 60_000,
        '5M': 300_000,
        '15M': 900_000,
        '30M': 1_800_000,
        '1H': 3_600_000,
        '4H': 14_400_000,
        '1D': 86_400_000,
        '1W': 604_800_000,
        'MONTH': 2_592_000_000,
      };
      const upperTf = options.timeframe.toUpperCase();
      const durKey = upperTf === '1M' && isDailyOrHigher ? 'MONTH' : upperTf;
      const barDuration = TF_DURATIONS[durKey] || (isDailyOrHigher ? 86_400_000 : 3_600_000);
      const nextClose = lastC.openTime + barDuration;
      const now = Date.now();
      const remainingMs = Math.max(0, nextClose - now);

      const totSecs = Math.floor(remainingMs / 1000);
      const cdDays = Math.floor(totSecs / 86400);
      const cdHours = Math.floor((totSecs % 86400) / 3600);
      const cdMins = Math.floor((totSecs % 3600) / 60);
      const cdSecs = totSecs % 60;

      let timerText = '';
      if (cdDays > 0) {
        timerText = `${cdDays}d ${cdHours}h`;
      } else if (cdHours > 0) {
        timerText = `${String(cdHours).padStart(2, '0')}:${String(cdMins).padStart(2, '0')}:${String(cdSecs).padStart(2, '0')}`;
      } else {
        timerText = `${String(cdMins).padStart(2, '0')}:${String(cdSecs).padStart(2, '0')}`;
      }

      const timerBadgeStr = `⏱ ${timerText}`;
      const tPadV = 2.5 * dpr;
      const tH = Math.round(9 * dpr + tPadV * 2);
      const tW = bW; // Perfectly matches width of price pill for clean vertical stacking
      const tL = bL;

      // Position 3px below price pill, or flip 3px above if near bottom scale
      const marginGap = Math.round(3 * dpr);
      let tT = bT + bH2 + marginGap;
      if (tT + tH > chartH - 8 * dpr) {
        tT = bT - tH - marginGap;
      }

      if (tT >= 2 * dpr && tT + tH <= H) {
        ctx.save();
        // Subtle deep slate pill
        ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
        ctx.beginPath();
        const tcr = 3 * dpr;
        ctx.moveTo(tL + tcr, tT);
        ctx.lineTo(tL + tW - tcr, tT);
        ctx.arcTo(tL + tW, tT, tL + tW, tT + tcr, tcr);
        ctx.lineTo(tL + tW, tT + tH - tcr);
        ctx.arcTo(tL + tW, tT + tH, tL + tW - tcr, tT + tH, tcr);
        ctx.lineTo(tL + tcr, tT + tH);
        ctx.arcTo(tL, tT + tH, tL, tT + tH - tcr, tcr);
        ctx.lineTo(tL, tT + tcr);
        ctx.arcTo(tL, tT, tL + tcr, tT, tcr);
        ctx.closePath();
        ctx.fill();

        // Clean muted tabular typography for countdown
        ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
        ctx.font = `600 ${9.5 * dpr}px ${TV_FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(timerBadgeStr, tL + tW / 2, tT + tH / 2);
        ctx.restore();
      }
    }
  }

  // ── LAYER 6.5: User Drawings (Extended Suite matching Android DrawingLayer) ──
  const allDrawings = [...(options.drawings || [])];
  if (options.activeDrawing && !options.skipCrosshair) allDrawings.push(options.activeDrawing);

  if (allDrawings.length > 0) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, chartW, chartH); ctx.clip();

    // Helper to calculate X coordinate for a drawing point with time-anchor fallback
    const getPointX = (pt: { index: number; time?: number }) => {
      const idx = resolveDrawingPointIndex(pt, candles);
      return (idx - startIdx) * candleW + candleW / 2;
    };

    const applyDrawingLineStyle = (style?: 'solid' | 'dashed' | 'dotted') => {
      if (style === 'dashed') ctx.setLineDash([6 * dpr, 4 * dpr]);
      else if (style === 'dotted') ctx.setLineDash([2 * dpr, 2 * dpr]);
      else ctx.setLineDash([]);
    };

    const drawToolLabel = (
      labelText: string | undefined,
      leftX: number,
      rightX: number,
      yPos: number,
      labelColor: string,
      align?: 'left' | 'center' | 'right',
      fontSize?: number
    ) => {
      if (!labelText || !labelText.trim()) return;
      const effAlign = align || 'left';
      const minBound = Math.max(6 * dpr, Math.min(leftX, rightX));
      const maxBound = Math.min(chartW - 6 * dpr, Math.max(leftX, rightX));
      const xPos =
        effAlign === 'right'
          ? maxBound - 6 * dpr
          : effAlign === 'center'
          ? (minBound + maxBound) / 2
          : minBound + 6 * dpr;
      ctx.save();
      ctx.font = `bold ${(fontSize || 11) * dpr}px "JetBrains Mono",monospace`;
      ctx.fillStyle = labelColor;
      ctx.textAlign = effAlign;
      ctx.textBaseline = 'bottom';
      ctx.fillText(labelText, xPos, Math.max((fontSize || 11) * dpr + 4 * dpr, yPos));
      ctx.restore();
    };

    const isDrawingVisibleOnTimeframe = (item: { visibilityIntervals?: string[] }, tf?: string): boolean => {
      if (!Array.isArray(item.visibilityIntervals)) return true;
      if (item.visibilityIntervals.length === 0) return false;
      const activeTf = (tf || options.timeframe || '15m').trim();
      const lowerSet = new Set(item.visibilityIntervals.map((v: string) => v.toLowerCase()));
      // Exact match (case-insensitive, distinguishing '1m' minutes vs '1M' monthly)
      if (activeTf === '1M') {
        return lowerSet.has('1mth') || lowerSet.has('1mo') || lowerSet.has('1w');
      }
      if (lowerSet.has(activeTf.toLowerCase())) return true;
      // Group match for minute / hour / day / week intervals
      const tfLow = activeTf.toLowerCase();
      if (tfLow.endsWith('s')) return lowerSet.has('1s') || lowerSet.has('5s') || lowerSet.has('15s');
      if (tfLow.endsWith('m')) return lowerSet.has('1m') || lowerSet.has('3m') || lowerSet.has('5m') || lowerSet.has('15m') || lowerSet.has('30m');
      if (tfLow.endsWith('h')) return lowerSet.has('1h') || lowerSet.has('2h') || lowerSet.has('4h');
      if (tfLow.endsWith('d')) return lowerSet.has('1d');
      if (tfLow.endsWith('w')) return lowerSet.has('1w');
      return true;
    };

    for (const item of allDrawings) {
      if (item.hidden || !item.points || item.points.length === 0) continue;
      if (item !== options.activeDrawing && !isDrawingVisibleOnTimeframe(item, options.timeframe)) continue;
      const p1 = item.points[0];
      const x1 = getPointX(p1);
      const y1 = priceToY(p1.price);
      const color = item.color || '#2563EB';

      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = (item.lineWidth || 2) * dpr;

      if (item.tool === 'HORIZONTAL') {
        ctx.save();
        applyDrawingLineStyle(item.lineStyle);
        ctx.beginPath(); ctx.moveTo(0, y1); ctx.lineTo(chartW, y1); ctx.stroke();
        ctx.restore();
        const label = item.text ? `${item.text}: ${formatPrice(p1.price)}` : `H-Line: ${formatPrice(p1.price)}`;
        drawToolLabel(label, 0, chartW, y1 - 5 * dpr, color, item.textAlign || 'left', item.fontSize || 11);
      } else if (item.tool === 'HORIZONTAL_RAY') {
        ctx.save();
        applyDrawingLineStyle(item.lineStyle);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(chartW, y1); ctx.stroke();
        ctx.restore();
        const label = item.text ? `${item.text}: ${formatPrice(p1.price)}` : `H-Ray: ${formatPrice(p1.price)}`;
        drawToolLabel(label, x1, chartW, y1 - 5 * dpr, color, item.textAlign || 'left', item.fontSize || 11);
      } else if (item.tool === 'VERTICAL_LINE') {
        ctx.save();
        applyDrawingLineStyle(item.lineStyle);
        ctx.beginPath(); ctx.moveTo(x1, 0); ctx.lineTo(x1, chartH); ctx.stroke();
        ctx.restore();
        const cTime = candles[Math.min(Math.max(0, p1.index), candles.length - 1)]?.openTime;
        if (cTime) {
          const tText = formatCrosshairTime(cTime, isDailyOrHigher);
          ctx.font = `bold ${10.5 * dpr}px "JetBrains Mono",monospace`;
          ctx.fillText(tText, Math.max(4 * dpr, x1 - 35 * dpr), 15 * dpr);
        }
        drawToolLabel(item.text, Math.max(0, x1 - 80 * dpr), Math.min(chartW, x1 + 80 * dpr), 32 * dpr, color, item.textAlign || 'center', item.fontSize);
      } else if (item.tool === 'CROSS_LINE') {
        ctx.save();
        applyDrawingLineStyle(item.lineStyle);
        ctx.beginPath(); ctx.moveTo(0, y1); ctx.lineTo(chartW, y1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x1, 0); ctx.lineTo(x1, chartH); ctx.stroke();
        ctx.restore();
        const crossLabel = item.text ? `${item.text} (${formatPrice(p1.price)})` : `+ ${formatPrice(p1.price)}`;
        drawToolLabel(crossLabel, item.text ? 0 : x1, chartW, y1 - 5 * dpr, color, item.textAlign || 'left', item.fontSize || 10.5);
      } else if (item.tool === 'TEXT') {
        const textContent = item.text || 'Annotation';
        const lines = textContent.split('\n');
        ctx.font = `bold ${11.5 * dpr}px "JetBrains Mono",monospace`;
        const lineH = 16 * dpr;
        let maxW = 0;
        for (const l of lines) {
          maxW = Math.max(maxW, ctx.measureText(l).width);
        }
        const bW = maxW + 14 * dpr;
        const bH = lines.length * lineH + 8 * dpr;
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x1, y1 - bH, bW, bH, 4 * dpr);
        } else {
          ctx.rect(x1, y1 - bH, bW, bH);
        }
        ctx.fill();
        ctx.strokeStyle = color || '#3B82F6';
        ctx.lineWidth = 1 * dpr;
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        lines.forEach((l, li) => {
          ctx.fillText(l, x1 + 7 * dpr, y1 - bH + 5 * dpr + li * lineH);
        });
        ctx.restore();
      } else if (item.tool === 'ANCHORED_TEXT') {
        const textContent = item.text || 'Note';
        const lines = textContent.split('\n');
        ctx.font = `bold ${11.5 * dpr}px "JetBrains Mono",monospace`;
        const lineH = 16 * dpr;
        let maxW = 0;
        for (const l of lines) {
          maxW = Math.max(maxW, ctx.measureText(l).width);
        }
        const bW = maxW + 14 * dpr;
        const bH = lines.length * lineH + 8 * dpr;
        ctx.save();
        ctx.beginPath(); ctx.arc(x1, y1, 4 * dpr, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + 14 * dpr, y1 - 14 * dpr); ctx.stroke();
        ctx.fillStyle = '#0F172A';
        const bx = x1 + 14 * dpr;
        const by = y1 - 14 * dpr - bH / 2;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(bx, by, bW, bH, 4 * dpr);
        } else {
          ctx.rect(bx, by, bW, bH);
        }
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1 * dpr;
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        lines.forEach((l, li) => {
          ctx.fillText(l, bx + 7 * dpr, by + 4 * dpr + li * lineH);
        });
        ctx.restore();
      } else if (item.tool === 'PRICE_LABEL') {
        const priceStr = formatPrice(p1.price);
        ctx.font = `bold ${11.5 * dpr}px "JetBrains Mono",monospace`;
        const tm = ctx.measureText(priceStr);
        const bW = tm.width + 16 * dpr, bH = 20 * dpr;
        ctx.save();
        ctx.fillStyle = color || '#2563EB';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 + 8 * dpr, y1 - bH / 2);
        ctx.lineTo(x1 + 8 * dpr + bW, y1 - bH / 2);
        ctx.lineTo(x1 + 8 * dpr + bW, y1 + bH / 2);
        ctx.lineTo(x1 + 8 * dpr, y1 + bH / 2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(priceStr, x1 + 12 * dpr, y1);
        ctx.restore();
      } else if (item.tool === 'ARROW_UP') {
        ctx.save();
        ctx.fillStyle = '#10B981';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - 6 * dpr, y1 + 10 * dpr);
        ctx.lineTo(x1 - 2.5 * dpr, y1 + 10 * dpr);
        ctx.lineTo(x1 - 2.5 * dpr, y1 + 18 * dpr);
        ctx.lineTo(x1 + 2.5 * dpr, y1 + 18 * dpr);
        ctx.lineTo(x1 + 2.5 * dpr, y1 + 10 * dpr);
        ctx.lineTo(x1 + 6 * dpr, y1 + 10 * dpr);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (item.tool === 'ARROW_DOWN') {
        ctx.save();
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - 6 * dpr, y1 - 10 * dpr);
        ctx.lineTo(x1 - 2.5 * dpr, y1 - 10 * dpr);
        ctx.lineTo(x1 - 2.5 * dpr, y1 - 18 * dpr);
        ctx.lineTo(x1 + 2.5 * dpr, y1 - 18 * dpr);
        ctx.lineTo(x1 + 2.5 * dpr, y1 - 10 * dpr);
        ctx.lineTo(x1 + 6 * dpr, y1 - 10 * dpr);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (item.tool === 'FLAG') {
        ctx.save();
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.5 * dpr;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1, y1 - 20 * dpr); ctx.stroke();
        ctx.fillStyle = color || '#EF4444';
        ctx.beginPath();
        ctx.moveTo(x1, y1 - 20 * dpr);
        ctx.lineTo(x1 + 13 * dpr, y1 - 15 * dpr);
        ctx.lineTo(x1, y1 - 10 * dpr);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (item.tool === 'BRUSH') {
        if (item.points.length > 1) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          for (let k = 1; k < item.points.length; k++) {
            const pk = item.points[k];
            ctx.lineTo(getPointX(pk), priceToY(pk.price));
          }
          ctx.stroke();
          ctx.restore();
        }
      } else if (item.tool === 'HIGHLIGHTER') {
        if (item.points.length > 1) {
          ctx.save();
          ctx.strokeStyle = color ? `${color}35` : 'rgba(250, 204, 21, 0.35)';
          ctx.lineWidth = 14 * dpr;
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          for (let k = 1; k < item.points.length; k++) {
            const pk = item.points[k];
            ctx.lineTo(getPointX(pk), priceToY(pk.price));
          }
          ctx.stroke();
          ctx.restore();
        }
      } else if (item.tool === 'POLYLINE') {
        if (item.points.length > 1) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          for (let k = 1; k < item.points.length; k++) {
            const pk = item.points[k];
            ctx.lineTo(getPointX(pk), priceToY(pk.price));
          }
          ctx.stroke();
          for (const pt of item.points) {
            ctx.beginPath(); ctx.arc(getPointX(pt), priceToY(pt.price), 3 * dpr, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
      } else if (item.tool === 'PIVOT_POINTS') {
        const cIdx = resolveDrawingPointIndex(p1, candles);
        const candle = candles[cIdx] || candles[Math.min(Math.max(0, p1.index), candles.length - 1)];
        const high = candle ? candle.high : (item.points[1] ? Math.max(p1.price, item.points[1].price) : p1.price * 1.008);
        const low = candle ? candle.low : (item.points[1] ? Math.min(p1.price, item.points[1].price) : p1.price * 0.992);
        const close = candle ? candle.close : p1.price;
        const range = Math.max(0.05, high - low);
        const pivot = (high + low + close) / 3;

        const minX = x1;
        const maxX = Math.max(x1 + 60 * dpr, chartW);

        // Standard Floor Pivot Levels (P, R1, R2, R3, S1, S2, S3)
        const r1 = 2 * pivot - low;
        const r2 = pivot + range;
        const r3 = high + 2 * (pivot - low);
        const s1 = 2 * pivot - high;
        const s2 = pivot - range;
        const s3 = low - 2 * (high - pivot);

        const pivotLevels = [
          { id: 'R3', lvl: r3,    color: '#DC2626', label: 'R3' },
          { id: 'R2', lvl: r2,    color: '#EF4444', label: 'R2' },
          { id: 'R1', lvl: r1,    color: '#FB923C', label: 'R1' },
          { id: 'P',  lvl: pivot, color: '#EAB308', label: 'P (Pivot)' },
          { id: 'S1', lvl: s1,    color: '#34D399', label: 'S1' },
          { id: 'S2', lvl: s2,    color: '#10B981', label: 'S2' },
          { id: 'S3', lvl: s3,    color: '#059669', label: 'S3' },
        ];

        // Soft central equilibrium band between R1 and S1
        const yR1 = priceToY(r1);
        const yS1 = priceToY(s1);
        ctx.save();
        ctx.fillStyle = 'rgba(234, 179, 8, 0.07)';
        ctx.fillRect(minX, Math.min(yR1, yS1), maxX - minX, Math.abs(yS1 - yR1));
        ctx.restore();

        for (const pl of pivotLevels) {
          if (pl.lvl >= pMin && pl.lvl <= pMax) {
            const ly = priceToY(pl.lvl);
            ctx.save();
            ctx.strokeStyle = pl.color;
            ctx.lineWidth = pl.id === 'P' ? 1.8 * dpr : 1 * dpr;
            ctx.setLineDash(pl.id === 'P' ? [] : [4 * dpr, 3 * dpr]);
            ctx.beginPath();
            ctx.moveTo(minX, ly);
            ctx.lineTo(maxX, ly);
            ctx.stroke();
            ctx.restore();

            // Level label badge
            ctx.save();
            ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
            ctx.fillStyle = pl.color;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'bottom';
            ctx.fillText(`${pl.label}: ${formatPrice(pl.lvl)}`, minX + 6 * dpr, ly - 3 * dpr);
            ctx.restore();
          }
        }
      } else if (item.points.length >= 2) {
        const p2 = item.points[1];
        const x2 = getPointX(p2);
        const y2 = priceToY(p2.price);

        if (item.tool === 'TRENDLINE') {
          if (item.lineStyle === 'dashed') ctx.setLineDash([6 * dpr, 4 * dpr]);
          else if (item.lineStyle === 'dotted') ctx.setLineDash([2 * dpr, 2 * dpr]);
          else ctx.setLineDash([]);

          let startX = x1, startY = y1, endX = x2, endY = y2;
          const dx = x2 - x1, dy = y2 - y1;
          const hyp = Math.hypot(dx, dy);
          if (hyp > 0.001) {
            const factor = Math.max(chartW, chartH) * 2 / hyp;
            if (item.extendLeft) {
              startX = x1 - dx * factor;
              startY = y1 - dy * factor;
            }
            if (item.extendRight) {
              endX = x2 + dx * factor;
              endY = y2 + dy * factor;
            }
          }
          ctx.beginPath(); ctx.moveTo(startX, startY); ctx.lineTo(endX, endY); ctx.stroke();
          ctx.setLineDash([]);

          if (item.text) {
            const effAlign = item.textAlign || 'center';
            const leftPt = x1 <= x2 ? { x: x1, y: y1 } : { x: x2, y: y2 };
            const rightPt = x1 <= x2 ? { x: x2, y: y2 } : { x: x1, y: y1 };
            const lblY =
              effAlign === 'left'
                ? leftPt.y - 6 * dpr
                : effAlign === 'right'
                ? rightPt.y - 6 * dpr
                : (y1 + y2) / 2 - 6 * dpr;
            drawToolLabel(item.text, leftPt.x, rightPt.x, lblY, item.color || '#2563EB', effAlign, item.fontSize);
          }

          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'RAY') {
          if (item.lineStyle === 'dashed') ctx.setLineDash([6 * dpr, 4 * dpr]);
          else if (item.lineStyle === 'dotted') ctx.setLineDash([2 * dpr, 2 * dpr]);
          else ctx.setLineDash([]);
          const dx = x2 - x1, dy = y2 - y1;
          const len = Math.hypot(dx, dy);
          if (len > 0) {
            const factor = Math.max(chartW, chartH) * 3 / len;
            const rayX = x1 + dx * factor;
            const rayY = y1 + dy * factor;
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(rayX, rayY); ctx.stroke();
          }
          ctx.setLineDash([]);
          drawToolLabel(item.text, Math.min(x1, x2), Math.max(x1, x2, chartW - 20 * dpr), (y1 + y2) / 2 - 6 * dpr, color, item.textAlign || 'left', item.fontSize);
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'EXTENDED_LINE') {
          if (item.lineStyle === 'dashed') ctx.setLineDash([6 * dpr, 4 * dpr]);
          else if (item.lineStyle === 'dotted') ctx.setLineDash([2 * dpr, 2 * dpr]);
          else ctx.setLineDash([]);
          const dx = x2 - x1, dy = y2 - y1;
          if (Math.abs(dx) > 0.001) {
            const slope = dy / dx;
            const yAt0 = y1 - x1 * slope;
            const yAtW = y1 + (chartW - x1) * slope;
            ctx.beginPath(); ctx.moveTo(0, yAt0); ctx.lineTo(chartW, yAtW); ctx.stroke();
          } else {
            ctx.beginPath(); ctx.moveTo(x1, 0); ctx.lineTo(x1, chartH); ctx.stroke();
          }
          ctx.setLineDash([]);
          drawToolLabel(item.text, 0, chartW, (y1 + y2) / 2 - 6 * dpr, color, item.textAlign || 'center', item.fontSize);
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'CHANNEL') {
          const p3 = item.points[2] || { price: p1.price + (pMax - pMin) * 0.04, index: p1.index };
          const x3 = getPointX(p3);
          const y3 = priceToY(p3.price);
          const yBaseAtX3 = Math.abs(x2 - x1) > 0.001 ? y1 + ((x3 - x1) / (x2 - x1)) * (y2 - y1) : y1;
          const dyOffset = y3 - yBaseAtX3;
          const y1p = y1 + dyOffset;
          const y2p = y2 + dyOffset;
          const y1m = (y1 + y1p) / 2;
          const y2m = (y2 + y2p) / 2;

          // Shaded fill between rails
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x2, y2p); ctx.lineTo(x1, y1p); ctx.closePath();
          ctx.fillStyle = item.fillColor || 'rgba(37, 99, 235, 0.08)';
          ctx.fill();

          // Rails (honor user lineStyle: solid / dashed / dotted)
          applyDrawingLineStyle(item.lineStyle);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x1, y1p); ctx.lineTo(x2, y2p); ctx.stroke();

          // 50% Dashed Midline
          ctx.setLineDash([4 * dpr, 4 * dpr]);
          ctx.beginPath(); ctx.moveTo(x1, y1m); ctx.lineTo(x2, y2m); ctx.stroke();
          ctx.restore();

          drawToolLabel(item.text, Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2, y1p, y2p) - 6 * dpr, color, item.textAlign || 'center', item.fontSize);

          // Anchors
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x3, y3, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'RECTANGLE') {
          const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
          const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
          ctx.fillStyle = item.color ? `${item.color}22` : 'rgba(37, 99, 235, 0.12)';
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeRect(rx, ry, rw, rh);
        } else if (item.tool === 'CIRCLE') {
          const r = Math.hypot(x2 - x1, y2 - y1);
          ctx.save();
          ctx.beginPath();
          ctx.arc(x1, y1, r, 0, Math.PI * 2);
          ctx.fillStyle = item.color ? `${item.color}1A` : 'rgba(37, 99, 235, 0.10)';
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          // Anchors: Center point (p1) and radius perimeter handle (p2)
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'RISK_REWARD_LONG') {
          const entryP = p1.price;
          const stopP = p2.price < entryP ? p2.price : entryP * 0.98;
          const risk = entryP - stopP;
          const ratio = item.riskRewardRatio || 2.0;
          const targetP = item.targetPrice || (entryP + risk * ratio);
          const boxW = Math.max(90 * dpr, Math.abs(x2 - x1) || 120 * dpr);
          const boxLeft = Math.min(x1, x2);

          const yEntry = priceToY(entryP);
          const yStop = priceToY(stopP);
          const yTarget = priceToY(targetP);

          ctx.save();
          // Target Box (Green)
          ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
          ctx.fillRect(boxLeft, yTarget, boxW, yEntry - yTarget);
          ctx.strokeStyle = '#10B981';
          ctx.strokeRect(boxLeft, yTarget, boxW, yEntry - yTarget);

          // Stop Box (Red)
          ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
          ctx.fillRect(boxLeft, yEntry, boxW, yStop - yEntry);
          ctx.strokeStyle = '#EF4444';
          ctx.strokeRect(boxLeft, yEntry, boxW, yStop - yEntry);

          // Entry line
          ctx.strokeStyle = '#64748B';
          ctx.lineWidth = 1 * dpr;
          ctx.beginPath(); ctx.moveTo(boxLeft, yEntry); ctx.lineTo(boxLeft + boxW, yEntry); ctx.stroke();

          const gainPct = ((targetP - entryP) / entryP) * 100;
          const lossPct = ((entryP - stopP) / entryP) * 100;
          const labelTxt = `LONG 1:${ratio.toFixed(1)} | Target +${gainPct.toFixed(1)}% | Stop -${lossPct.toFixed(1)}%`;
          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(boxLeft, Math.max(0, yTarget - 16 * dpr), boxW, 15 * dpr);
          ctx.fillStyle = '#10B981';
          ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(labelTxt, boxLeft + 4 * dpr, Math.max(8 * dpr, yTarget - 8 * dpr));
          ctx.restore();
        } else if (item.tool === 'RISK_REWARD_SHORT') {
          const entryP = p1.price;
          const stopP = p2.price > entryP ? p2.price : entryP * 1.02;
          const risk = stopP - entryP;
          const ratio = item.riskRewardRatio || 2.0;
          const targetP = item.targetPrice || (entryP - risk * ratio);
          const boxW = Math.max(90 * dpr, Math.abs(x2 - x1) || 120 * dpr);
          const boxLeft = Math.min(x1, x2);

          const yEntry = priceToY(entryP);
          const yStop = priceToY(stopP);
          const yTarget = priceToY(targetP);

          ctx.save();
          // Stop Box (Red on top)
          ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
          ctx.fillRect(boxLeft, yStop, boxW, yEntry - yStop);
          ctx.strokeStyle = '#EF4444';
          ctx.strokeRect(boxLeft, yStop, boxW, yEntry - yStop);

          // Target Box (Green on bottom)
          ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
          ctx.fillRect(boxLeft, yEntry, boxW, yTarget - yEntry);
          ctx.strokeStyle = '#10B981';
          ctx.strokeRect(boxLeft, yEntry, boxW, yTarget - yEntry);

          // Entry line
          ctx.strokeStyle = '#64748B';
          ctx.lineWidth = 1 * dpr;
          ctx.beginPath(); ctx.moveTo(boxLeft, yEntry); ctx.lineTo(boxLeft + boxW, yEntry); ctx.stroke();

          const gainPct = ((entryP - targetP) / entryP) * 100;
          const lossPct = ((stopP - entryP) / entryP) * 100;
          const labelTxt = `SHORT 1:${ratio.toFixed(1)} | Target +${gainPct.toFixed(1)}% | Stop -${lossPct.toFixed(1)}%`;
          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(boxLeft, Math.max(0, yStop - 16 * dpr), boxW, 15 * dpr);
          ctx.fillStyle = '#EF4444';
          ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(labelTxt, boxLeft + 4 * dpr, Math.max(8 * dpr, yStop - 8 * dpr));
          ctx.restore();
        } else if (item.tool === 'CALLOUT') {
          ctx.save();
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          const angle = Math.atan2(y1 - y2, x1 - x2);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 - 10 * dpr * Math.cos(angle - Math.PI / 6), y1 - 10 * dpr * Math.sin(angle - Math.PI / 6));
          ctx.lineTo(x1 - 10 * dpr * Math.cos(angle + Math.PI / 6), y1 - 10 * dpr * Math.sin(angle + Math.PI / 6));
          ctx.closePath(); ctx.fill();

          const txt = item.text || 'Key Level';
          const lines = txt.split('\n');
          ctx.font = `bold ${10.5 * dpr}px "JetBrains Mono",monospace`;
          const lineH = 15 * dpr;
          let maxW = 0;
          for (const l of lines) {
            maxW = Math.max(maxW, ctx.measureText(l).width);
          }
          const bw = maxW + 14 * dpr;
          const bh = lines.length * lineH + 6 * dpr;
          ctx.fillStyle = '#0F172A';
          const bx = x2;
          const by = y2 - bh / 2;
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(bx, by, bw, bh, 4 * dpr);
          } else {
            ctx.rect(bx, by, bw, bh);
          }
          ctx.fill();
          ctx.strokeStyle = item.color || '#0284C7';
          ctx.lineWidth = 1 * dpr;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'left'; ctx.textBaseline = 'top';
          lines.forEach((l, li) => {
            ctx.fillText(l, bx + 7 * dpr, by + 3 * dpr + li * lineH);
          });
          ctx.restore();
        } else if (item.tool === 'FIBONACCI') {
          const levels = (item.fibLevels && item.fibLevels.length > 0)
            ? item.fibLevels.filter(f => f.enabled !== false).map(f => ({
                lvl: f.lvl,
                color: f.color,
                label: f.label || `${(f.lvl * 100).toFixed(1)}%`,
              }))
            : [
                { lvl: 0.0,   color: '#EF4444', label: '0.0%' },
                { lvl: 0.236, color: '#F97316', label: '23.6%' },
                { lvl: 0.382, color: '#F59E0B', label: '38.2%' },
                { lvl: 0.5,   color: '#10B981', label: '50.0%' },
                { lvl: 0.618, color: '#06B6D4', label: '61.8%' },
                { lvl: 0.786, color: '#8B5CF6', label: '78.6%' },
                { lvl: 1.0,   color: '#EF4444', label: '100.0%' },
                { lvl: 1.272, color: '#EC4899', label: '127.2%' },
              ];
          const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
          const drawMinX = item.extendLeft ? 0 : minX;
          const drawMaxX = item.extendRight ? chartW : maxX;
          const isReversed = Boolean((item as any).reverse);
          const ratioOf = (lvl: number) => (isReversed ? lvl : 1 - lvl);

          // FB3: Golden pocket / OTE zone fill (0.618 - 0.786), drawn only when both levels are enabled
          const has618 = levels.some((f) => Math.abs(f.lvl - 0.618) < 0.005);
          const has786 = levels.some((f) => Math.abs(f.lvl - 0.786) < 0.005);
          if (has618 && has786) {
            const y618 = y1 + (y2 - y1) * ratioOf(0.618);
            const y786 = y1 + (y2 - y1) * ratioOf(0.786);
            ctx.save();
            ctx.fillStyle = item.fillColor || 'rgba(16, 185, 129, 0.10)';
            ctx.fillRect(drawMinX, Math.min(y618, y786), drawMaxX - drawMinX, Math.abs(y786 - y618));
            ctx.restore();
          }

          for (const itemFib of levels) {
            const r = ratioOf(itemFib.lvl);
            const ly = y1 + (y2 - y1) * r;
            const pVal = p1.price + (p2.price - p1.price) * r;
            if (pVal <= 0) continue;
            ctx.save();
            ctx.strokeStyle = itemFib.color;
            applyDrawingLineStyle(item.lineStyle);
            ctx.beginPath(); ctx.moveTo(drawMinX, ly); ctx.lineTo(drawMaxX, ly); ctx.stroke();
            ctx.restore();
            ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
            ctx.fillStyle = itemFib.color;
            ctx.fillText(`${itemFib.label} (${formatPrice(pVal)})`, drawMinX + 4 * dpr, ly - 3 * dpr);
          }
          drawToolLabel(item.text, drawMinX, drawMaxX, Math.min(y1, y2) - 8 * dpr, color, item.textAlign || 'left', item.fontSize);
        } else if (item.tool === 'FIBONACCI_EXTENSION') {
          const p3 = item.points[2] || p2;
          const baseRange = p2.price - p1.price;
          const extLevels = (item.fibLevels && item.fibLevels.length > 0)
            ? item.fibLevels.filter(f => f.enabled !== false).map(f => ({
                lvl: f.lvl,
                color: f.color,
                label: f.label || `${f.lvl} Ext`,
              }))
            : [
                { lvl: 0.0,   color: '#64748B', label: '0.0 (Base)' },
                { lvl: 0.618, color: '#0284C7', label: '0.618 Target' },
                { lvl: 1.0,   color: '#10B981', label: '1.0 Target' },
                { lvl: 1.272, color: '#8B5CF6', label: '1.272 Ext' },
                { lvl: 1.618, color: '#F59E0B', label: '1.618 Golden Ext' },
                { lvl: 2.618, color: '#EF4444', label: '2.618 Ultra Ext' },
              ];
          const minX = item.extendLeft ? 0 : Math.min(x1, x2);
          const maxX = item.extendRight !== false ? chartW : Math.max(x1, x2);
          for (const ext of extLevels) {
            const targetP = p3.price + baseRange * ext.lvl;
            if (targetP > 0 && targetP >= pMin && targetP <= pMax) {
              const ly = priceToY(targetP);
              ctx.save();
              ctx.strokeStyle = ext.color;
              applyDrawingLineStyle(item.lineStyle);
              ctx.beginPath(); ctx.moveTo(minX, ly); ctx.lineTo(maxX, ly); ctx.stroke();
              ctx.restore();
              ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
              ctx.fillStyle = ext.color;
              ctx.fillText(`${ext.label}: ${formatPrice(targetP)}`, minX + 6 * dpr, ly - 3 * dpr);
            }
          }
          drawToolLabel(item.text, minX, maxX, Math.min(y1, y2) - 8 * dpr, color, item.textAlign || 'left', item.fontSize);
        } else if (item.tool === 'MEASURE') {
          const deltaPrice = p2.price - p1.price;
          const pct = p1.price !== 0 ? (deltaPrice / p1.price) * 100 : 0;
          const bars = Math.abs(p2.index - p1.index);
          const isBull = deltaPrice >= 0;
          const measureColor = isBull ? BULL : BEAR;

          const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
          const rw = Math.max(Math.abs(x2 - x1), 1);
          const rh = Math.max(Math.abs(y2 - y1), 1);

          ctx.save();
          ctx.fillStyle = isBull ? 'rgba(0, 163, 92, 0.12)' : 'rgba(225, 29, 72, 0.12)';
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeStyle = measureColor;
          ctx.lineWidth = 1 * dpr;
          ctx.strokeRect(rx, ry, rw, rh);

          // Diagonal arrow guideline
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();

          // Central badge
          const sign = isBull ? '+' : '';
          const infoStr = `${sign}${formatPrice(deltaPrice)} (${sign}${pct.toFixed(2)}%) | ${bars} bars`;
          ctx.font = `bold ${8.5 * dpr}px "JetBrains Mono",monospace`;
          const tm = ctx.measureText(infoStr);
          const bW = tm.width + 10 * dpr, bH = 14 * dpr;
          const bX = rx + rw / 2 - bW / 2;
          const bY = ry + rh / 2 - bH / 2;

          ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
          ctx.beginPath();
          const cr = 3 * dpr;
          ctx.moveTo(bX + cr, bY); ctx.lineTo(bX + bW - cr, bY); ctx.arcTo(bX + bW, bY, bX + bW, bY + cr, cr);
          ctx.lineTo(bX + bW, bY + bH - cr); ctx.arcTo(bX + bW, bY + bH, bX + bW - cr, bY + bH, cr);
          ctx.lineTo(bX + cr, bY + bH); ctx.arcTo(bX, bY + bH, bX, bY + bH - cr, cr);
          ctx.lineTo(bX, bY + cr); ctx.arcTo(bX, bY, bX + cr, bY, cr);
          ctx.closePath(); ctx.fill();

          ctx.fillStyle = measureColor;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(infoStr, bX + bW / 2, bY + bH / 2);
          ctx.restore();
        } else if (item.tool === 'INFO_LINE') {
          ctx.save();
          applyDrawingLineStyle(item.lineStyle);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.restore();
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          const dP = p2.price - p1.price;
          const pct = p1.price !== 0 ? (dP / p1.price) * 100 : 0;
          const bars = Math.abs(p2.index - p1.index);
          const angle = Math.round(Math.atan2(-(y2 - y1), x2 - x1) * 180 / Math.PI);
          const sign = dP >= 0 ? '+' : '';
          const info = `${sign}${formatPrice(dP)} (${sign}${pct.toFixed(1)}%) | ${bars}b | ${angle}°`;
          const midX = (x1 + x2) / 2, midY = (y1 + y2) / 2;
          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          const tm = ctx.measureText(info);
          ctx.save();
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(midX - tm.width / 2 - 4 * dpr, midY - 14 * dpr, tm.width + 8 * dpr, 13 * dpr);
          ctx.fillStyle = dP >= 0 ? '#10B981' : '#EF4444';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(info, midX, midY - 7.5 * dpr);
          ctx.restore();
          drawToolLabel(item.text, Math.min(x1, x2), Math.max(x1, x2), midY - 18 * dpr, color, item.textAlign || 'center', item.fontSize);
        } else if (item.tool === 'TREND_ANGLE') {
          ctx.save();
          applyDrawingLineStyle(item.lineStyle);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.restore();
          ctx.save();
          ctx.setLineDash([3 * dpr, 3 * dpr]);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y1); ctx.stroke();
          ctx.restore();
          const angle = Math.round(Math.atan2(-(y2 - y1), x2 - x1) * 180 / Math.PI);
          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          ctx.save();
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(x1 + 8 * dpr, y1 - 12 * dpr, 36 * dpr, 13 * dpr);
          ctx.fillStyle = '#22D3EE';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(`${angle}°`, x1 + 26 * dpr, y1 - 5.5 * dpr);
          ctx.restore();
          drawToolLabel(item.text, Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2) - 8 * dpr, color, item.textAlign || 'center', item.fontSize);
          // Anchors: Origin (p1) and angle terminal endpoint (p2)
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'DISJOINT_CHANNEL') {
          const p3 = item.points[2] || { price: p2.price, index: p2.index };
          const x3 = getPointX(p3);
          const y3 = priceToY(p3.price);
          ctx.save();
          applyDrawingLineStyle(item.lineStyle);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x1, y1 + (y3 - y2)); ctx.lineTo(x3, y3); ctx.stroke();
          ctx.restore();
          ctx.save();
          ctx.fillStyle = item.fillColor || 'rgba(37, 99, 235, 0.08)';
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x1, y1 + (y3 - y2)); ctx.closePath();
          ctx.fill();
          ctx.restore();
          drawToolLabel(item.text, Math.min(x1, x2, x3), Math.max(x1, x2, x3), Math.min(y1, y2, y3) - 6 * dpr, color, item.textAlign || 'center', item.fontSize);
          // Anchors
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x3, y3, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'ROTATED_RECTANGLE') {
          const p3 = item.points[2] || { price: p1.price + (pMax - pMin) * 0.03, index: p1.index };
          const x3 = getPointX(p3), y3 = priceToY(p3.price);
          const yBaseAtX3 = Math.abs(x2 - x1) > 0.001 ? y1 + ((x3 - x1) / (x2 - x1)) * (y2 - y1) : y1;
          const offY = y3 - yBaseAtX3;
          ctx.save();
          ctx.fillStyle = color ? `${color}1F` : 'rgba(37, 99, 235, 0.12)';
          ctx.beginPath();
          ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x2, y2 + offY); ctx.lineTo(x1, y1 + offY);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.restore();
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x3, y3, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'ELLIPSE') {
          const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
          const rx = Math.max(1, Math.abs(x2 - x1) / 2);
          const ry = Math.max(1, Math.abs(y2 - y1) / 2);
          ctx.save();
          ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          ctx.fillStyle = color ? `${color}1A` : 'rgba(37, 99, 235, 0.10)';
          ctx.fill(); ctx.stroke();
          ctx.restore();
        } else if (item.tool === 'TRIANGLE') {
          const p3 = item.points[2] || { price: (p1.price + p2.price) / 2, index: Math.round((p1.index + p2.index) / 2) };
          const x3 = getPointX(p3), y3 = priceToY(p3.price);
          ctx.save();
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath();
          ctx.fillStyle = color ? `${color}1F` : 'rgba(168, 85, 247, 0.12)';
          ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x3, y3, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        } else if (item.tool === 'CURVE') {
          const p3 = item.points[2] || p2;
          const x3 = getPointX(p3), y3 = priceToY(p3.price);
          ctx.save();
          ctx.beginPath(); ctx.moveTo(x1, y1);
          ctx.quadraticCurveTo(x2, y2, x3, y3);
          ctx.stroke();
          ctx.restore();
        } else if (item.tool === 'FIB_CHANNEL') {
          const p3 = item.points[2] || { price: p1.price + (pMax - pMin) * 0.05, index: p1.index };
          const x3 = getPointX(p3), y3 = priceToY(p3.price);
          const yBaseAtX3 = Math.abs(x2 - x1) > 0.001 ? y1 + ((x3 - x1) / (x2 - x1)) * (y2 - y1) : y1;
          const baseDy = y3 - yBaseAtX3;
          const channelLevels = (item.fibLevels && item.fibLevels.length > 0)
            ? item.fibLevels
                .filter((f) => f.enabled !== false)
                .map((f) => ({ lvl: f.lvl, color: f.color || color, label: f.label || `${f.lvl}` }))
            : [
                { lvl: 0, color, label: '0' },
                { lvl: 0.382, color, label: '0.382' },
                { lvl: 0.5, color, label: '0.5' },
                { lvl: 0.618, color, label: '0.618' },
                { lvl: 1.0, color, label: '1.0' },
                { lvl: 1.618, color, label: '1.618' },
                { lvl: 2.618, color, label: '2.618' },
              ];
          ctx.save();
          for (const lv of channelLevels) {
            const off = baseDy * lv.lvl;
            ctx.strokeStyle = lv.color;
            ctx.fillStyle = lv.color;
            applyDrawingLineStyle(item.lineStyle);
            ctx.beginPath(); ctx.moveTo(x1, y1 + off); ctx.lineTo(x2, y2 + off); ctx.stroke();
            ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
            ctx.fillText(lv.label, x2 + 4 * dpr, y2 + off);
          }
          ctx.restore();
          drawToolLabel(item.text, Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2, y3) - 8 * dpr, color, item.textAlign || 'left', item.fontSize);
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x3, y3, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'FIB_TIME_ZONE') {
          const fibSeq = [1, 2, 3, 5, 8, 13, 21, 34, 55];
          const dxIdx = Math.max(1, Math.abs(p2.index - p1.index));
          ctx.save();
          ctx.setLineDash([3 * dpr, 3 * dpr]);
          for (const f of fibSeq) {
            const targetIdx = p1.index + f * dxIdx;
            if (targetIdx >= startIdx && targetIdx <= endIdx) {
              const fx = (targetIdx - startIdx) * candleW + candleW / 2;
              ctx.beginPath(); ctx.moveTo(fx, 0); ctx.lineTo(fx, chartH); ctx.stroke();
              ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono",monospace`;
              ctx.fillText(`${f}`, fx + 2 * dpr, 14 * dpr);
            }
          }
          ctx.restore();
        } else if (item.tool === 'GANN_BOX') {
          const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
          const minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
          const w = maxX - minX, h = maxY - minY;
          ctx.save();
          ctx.strokeRect(minX, minY, w, h);
          ctx.setLineDash([2 * dpr, 2 * dpr]);
          for (const r of [0.25, 0.5, 0.75]) {
            ctx.beginPath(); ctx.moveTo(minX + w * r, minY); ctx.lineTo(minX + w * r, maxY); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(minX, minY + h * r); ctx.lineTo(maxX, minY + h * r); ctx.stroke();
          }
          ctx.beginPath(); ctx.moveTo(minX, minY); ctx.lineTo(maxX, maxY); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(minX, maxY); ctx.lineTo(maxX, minY); ctx.stroke();
          ctx.restore();
        } else if (item.tool === 'GANN_FAN') {
          const slopes = [
            { label: '1/8', s: 0.125 }, { label: '1/4', s: 0.25 }, { label: '1/3', s: 0.333 },
            { label: '1/2', s: 0.5 }, { label: '1/1', s: 1.0 }, { label: '2/1', s: 2.0 },
            { label: '3/1', s: 3.0 }, { label: '4/1', s: 4.0 }, { label: '8/1', s: 8.0 }
          ];
          const dx = x2 - x1, baseDy = y2 - y1;
          ctx.save();
          for (const sl of slopes) {
            ctx.beginPath(); ctx.moveTo(x1, y1);
            ctx.lineTo(x1 + dx * 2, y1 + baseDy * sl.s * 2);
            ctx.stroke();
          }
          ctx.restore();
        } else if (item.tool === 'PRICE_RANGE') {
          const dP = p2.price - p1.price;
          const pct = p1.price !== 0 ? (dP / p1.price) * 100 : 0;
          const isUp = dP >= 0;
          const col = isUp ? '#10B981' : '#EF4444';
          ctx.save();
          ctx.strokeStyle = col; ctx.fillStyle = col;
          ctx.lineWidth = 1.5 * dpr;
          ctx.beginPath(); ctx.moveTo(x1 - 10 * dpr, y1); ctx.lineTo(x1 + 10 * dpr, y1); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1, y2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x1 - 10 * dpr, y2); ctx.lineTo(x1 + 10 * dpr, y2); ctx.stroke();
          const midY = (y1 + y2) / 2;
          const txt = `${isUp ? '+' : ''}${formatPrice(dP)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`;
          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          const tm = ctx.measureText(txt);
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(x1 + 6 * dpr, midY - 8 * dpr, tm.width + 8 * dpr, 15 * dpr);
          ctx.fillStyle = col;
          ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(txt, x1 + 10 * dpr, midY);
          ctx.restore();
        } else if (item.tool === 'DATE_RANGE') {
          const bars = Math.abs(p2.index - p1.index);
          const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
          ctx.save();
          ctx.strokeStyle = '#0284C7'; ctx.fillStyle = '#0284C7';
          ctx.lineWidth = 1.5 * dpr;
          ctx.beginPath(); ctx.moveTo(minX, y1 - 10 * dpr); ctx.lineTo(minX, y1 + 10 * dpr); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(minX, y1); ctx.lineTo(maxX, y1); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(maxX, y1 - 10 * dpr); ctx.lineTo(maxX, y1 + 10 * dpr); ctx.stroke();
          const midX = (minX + maxX) / 2;
          const txt = `${bars} bars`;
          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          const tm = ctx.measureText(txt);
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(midX - tm.width / 2 - 4 * dpr, y1 - 16 * dpr, tm.width + 8 * dpr, 14 * dpr);
          ctx.fillStyle = '#38BDF8';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(txt, midX, y1 - 9 * dpr);
          ctx.restore();
        } else if (item.tool === 'HEAD_AND_SHOULDERS') {
          const labels = ['LS', 'Head', 'RS', 'NL1', 'NL2'];
          ctx.save();
          ctx.beginPath(); ctx.moveTo(x1, y1);
          for (let k = 1; k < Math.min(item.points.length, 3); k++) {
            ctx.lineTo(getPointX(item.points[k]), priceToY(item.points[k].price));
          }
          ctx.stroke();
          if (item.points.length >= 5) {
            const x4 = getPointX(item.points[3]), y4 = priceToY(item.points[3].price);
            const x5 = getPointX(item.points[4]), y5 = priceToY(item.points[4].price);
            ctx.setLineDash([4 * dpr, 3 * dpr]);
            ctx.beginPath(); ctx.moveTo(x4, y4); ctx.lineTo(x5, y5); ctx.stroke();
          }
          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          item.points.forEach((pt, idx) => {
            const px = getPointX(pt), py = priceToY(pt.price);
            ctx.beginPath(); ctx.arc(px, py, 4 * dpr, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(labels[idx] || `${idx + 1}`, px + 6 * dpr, py - 6 * dpr);
          });
          ctx.restore();
        } else if (item.tool === 'ELLIOTT_IMPULSE') {
          const waveLabels = ['(1)', '(2)', '(3)', '(4)', '(5)'];
          ctx.save();
          ctx.beginPath(); ctx.moveTo(x1, y1);
          for (let k = 1; k < item.points.length; k++) {
            ctx.lineTo(getPointX(item.points[k]), priceToY(item.points[k].price));
          }
          ctx.stroke();
          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          item.points.forEach((pt, idx) => {
            const px = getPointX(pt), py = priceToY(pt.price);
            ctx.beginPath(); ctx.arc(px, py, 8 * dpr, 0, Math.PI * 2);
            ctx.fillStyle = '#0F172A'; ctx.fill();
            ctx.strokeStyle = color; ctx.stroke();
            ctx.fillStyle = '#F59E0B'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(waveLabels[idx] || `${idx + 1}`, px, py);
          });
          ctx.restore();
        } else if (item.tool === 'ELLIOTT_CORRECTION') {
          const waveLabels = ['(A)', '(B)', '(C)'];
          ctx.save();
          ctx.beginPath(); ctx.moveTo(x1, y1);
          for (let k = 1; k < item.points.length; k++) {
            ctx.lineTo(getPointX(item.points[k]), priceToY(item.points[k].price));
          }
          ctx.stroke();
          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          item.points.forEach((pt, idx) => {
            const px = getPointX(pt), py = priceToY(pt.price);
            ctx.beginPath(); ctx.arc(px, py, 8 * dpr, 0, Math.PI * 2);
            ctx.fillStyle = '#0F172A'; ctx.fill();
            ctx.strokeStyle = color; ctx.stroke();
            ctx.fillStyle = '#38BDF8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(waveLabels[idx] || `(${String.fromCharCode(65 + idx)})`, px, py);
          });
          ctx.restore();
        } else if (item.tool === 'XABCD_PATTERN') {
          const harmLabels = ['X', 'A', 'B', 'C', 'D'];
          ctx.save();
          ctx.beginPath(); ctx.moveTo(x1, y1);
          for (let k = 1; k < item.points.length; k++) {
            ctx.lineTo(getPointX(item.points[k]), priceToY(item.points[k].price));
          }
          ctx.stroke();
          if (item.points.length >= 3) {
            const xA = getPointX(item.points[1]), yA = priceToY(item.points[1].price);
            const xB = getPointX(item.points[2]), yB = priceToY(item.points[2].price);
            ctx.fillStyle = 'rgba(234, 179, 8, 0.12)';
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(xA, yA); ctx.lineTo(xB, yB); ctx.closePath();
            ctx.fill();
          }
          if (item.points.length >= 5) {
            const xB = getPointX(item.points[2]), yB = priceToY(item.points[2].price);
            const xC = getPointX(item.points[3]), yC = priceToY(item.points[3].price);
            const xD = getPointX(item.points[4]), yD = priceToY(item.points[4].price);
            ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
            ctx.beginPath(); ctx.moveTo(xB, yB); ctx.lineTo(xC, yC); ctx.lineTo(xD, yD); ctx.closePath();
            ctx.fill();
          }
          ctx.font = `bold ${8.5 * dpr}px "JetBrains Mono",monospace`;
          item.points.forEach((pt, idx) => {
            const px = getPointX(pt), py = priceToY(pt.price);
            ctx.beginPath(); ctx.arc(px, py, 4 * dpr, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(harmLabels[idx] || `${idx}`, px + 6 * dpr, py - 6 * dpr);
          });
          ctx.restore();
        } else if (item.tool === 'ABCD_PATTERN') {
          const abcdLabels = ['A', 'B', 'C', 'D'];
          ctx.save();
          ctx.beginPath(); ctx.moveTo(x1, y1);
          for (let k = 1; k < item.points.length; k++) {
            ctx.lineTo(getPointX(item.points[k]), priceToY(item.points[k].price));
          }
          ctx.stroke();
          ctx.font = `bold ${8.5 * dpr}px "JetBrains Mono",monospace`;
          item.points.forEach((pt, idx) => {
            const px = getPointX(pt), py = priceToY(pt.price);
            ctx.beginPath(); ctx.arc(px, py, 4 * dpr, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(abcdLabels[idx] || `${idx}`, px + 6 * dpr, py - 6 * dpr);
          });
          ctx.restore();
        } else if (item.tool === 'BARS_PATTERN') {
          // BARS PATTERN: Select historical candle sequence, copy and reposition with scaling, delta measurements & projection
          const idx1 = resolveDrawingPointIndex(p1, candles);
          const idx2 = resolveDrawingPointIndex(p2, candles);
          const startSeqIdx = Math.min(idx1, idx2);
          const endSeqIdx = Math.max(idx1, idx2);
          const numBars = Math.max(1, endSeqIdx - startSeqIdx + 1);

          const srcX1 = getPointX(p1);
          const srcX2 = getPointX(p2);
          const minSrcX = Math.min(srcX1, srcX2) - candleW * 0.4;
          const maxSrcX = Math.max(srcX1, srcX2) + candleW * 0.4;

          // Find high/low of source candle sequence
          let srcHigh = -Infinity, srcLow = Infinity;
          for (let bi = Math.max(0, startSeqIdx); bi <= Math.min(candles.length - 1, endSeqIdx); bi++) {
            const c = candles[bi];
            if (c) {
              if (c.high > srcHigh) srcHigh = c.high;
              if (c.low < srcLow) srcLow = c.low;
            }
          }
          if (!isFinite(srcHigh)) srcHigh = Math.max(p1.price, p2.price);
          if (!isFinite(srcLow)) srcLow = Math.min(p1.price, p2.price);

          const yTop = priceToY(srcHigh);
          const yBottom = priceToY(srcLow);
          const srcBoxW = Math.max(candleW, maxSrcX - minSrcX);
          const srcBoxH = Math.max(16 * dpr, yBottom - yTop);

          ctx.save();
          // 1. Source Pattern Selection Box
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 1.5 * dpr;
          ctx.setLineDash([4 * dpr, 3 * dpr]);
          ctx.strokeRect(minSrcX, yTop, srcBoxW, srcBoxH);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
          ctx.fillRect(minSrcX, yTop, srcBoxW, srcBoxH);

          // Source pattern header pill
          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(minSrcX, Math.max(0, yTop - 14 * dpr), 125 * dpr, 13 * dpr);
          ctx.fillStyle = '#38BDF8';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(`PATTERN: ${numBars} BARS`, minSrcX + 5 * dpr, Math.max(6 * dpr, yTop - 7.5 * dpr));

          // 2. Projected Ghost Sequence extending forward from endSeqIdx
          const priceShift = p2.price - p1.price;
          const projStartIdx = endSeqIdx + 1;
          const projEndIdx = projStartIdx + numBars - 1;

          // Render cloned ghost candles
          for (let step = 0; step < numBars; step++) {
            const srcCandle = candles[startSeqIdx + step];
            if (!srcCandle) continue;

            const targetIdx = projStartIdx + step;
            const targetX = (targetIdx - startIdx) * candleW + candleW / 2;
            if (targetX < -candleW || targetX > chartW + candleW) continue;

            const shiftedOpen = srcCandle.open + priceShift;
            const shiftedClose = srcCandle.close + priceShift;
            const shiftedHigh = srcCandle.high + priceShift;
            const shiftedLow = srcCandle.low + priceShift;

            const isBullBar = shiftedClose >= shiftedOpen;
            const barYOpen = priceToY(shiftedOpen);
            const barYClose = priceToY(shiftedClose);
            const barYHigh = priceToY(shiftedHigh);
            const barYLow = priceToY(shiftedLow);

            const bodyTop = Math.min(barYOpen, barYClose);
            const bodyHeight = Math.max(1.5 * dpr, Math.abs(barYClose - barYOpen));
            const barWidth = Math.max(2 * dpr, candleW * 0.7);

            // Wick
            ctx.setLineDash([]);
            ctx.strokeStyle = isBullBar ? 'rgba(52, 211, 153, 0.6)' : 'rgba(248, 113, 113, 0.6)';
            ctx.lineWidth = 1 * dpr;
            ctx.beginPath();
            ctx.moveTo(targetX, barYHigh);
            ctx.lineTo(targetX, barYLow);
            ctx.stroke();

            // Ghost Candle Body (translucent dashed rectangle)
            ctx.fillStyle = isBullBar ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.22)';
            ctx.fillRect(targetX - barWidth / 2, bodyTop, barWidth, bodyHeight);
            ctx.strokeStyle = isBullBar ? '#10B981' : '#EF4444';
            ctx.setLineDash([2 * dpr, 2 * dpr]);
            ctx.strokeRect(targetX - barWidth / 2, bodyTop, barWidth, bodyHeight);
          }

          // 3. Projection Measurement Badge
          const deltaPrice = priceShift;
          const deltaPct = p1.price !== 0 ? (deltaPrice / p1.price) * 100 : 0;
          const sign = deltaPrice >= 0 ? '+' : '';
          const badgeText = `PROJECTION: ${sign}${formatPrice(deltaPrice)} (${sign}${deltaPct.toFixed(2)}%) | ${numBars} BARS`;
          const badgeW = ctx.measureText(badgeText).width + 12 * dpr;
          const projStartX = (projStartIdx - startIdx) * candleW + candleW / 2;
          const projEndX = (projEndIdx - startIdx) * candleW + candleW / 2;
          const badgeX = Math.max(6 * dpr, (projStartX + projEndX) / 2 - badgeW / 2);
          const badgeY = Math.min(yTop, yBottom) - 20 * dpr;

          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.fillRect(badgeX, Math.max(6 * dpr, badgeY), badgeW, 16 * dpr);
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 1 * dpr;
          ctx.strokeRect(badgeX, Math.max(6 * dpr, badgeY), badgeW, 16 * dpr);

          ctx.fillStyle = '#38BDF8';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, badgeX + 6 * dpr, Math.max(6 * dpr, badgeY) + 8 * dpr);
          ctx.restore();

        } else if (item.tool === 'GHOST_FEED') {
          // GHOST FEED: Manually draw hypothetical future candle scenarios (bullish/bearish path)
          // Display hypothetical price movement separately from actual market data
          // Institutional disclaimer: never treated as real-time prices or AI predictions
          const idx1 = resolveDrawingPointIndex(p1, candles);
          const idx2 = resolveDrawingPointIndex(p2, candles);
          const totalSteps = Math.max(4, Math.min(40, Math.abs(idx2 - idx1) || 10));
          const isBull = p2.price >= p1.price;
          const deltaP = p2.price - p1.price;
          const pct = p1.price !== 0 ? (deltaP / p1.price) * 100 : 0;

          ctx.save();
          // Draw projected guideline ray
          ctx.strokeStyle = isBull ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)';
          ctx.lineWidth = 1.5 * dpr;
          ctx.setLineDash([4 * dpr, 4 * dpr]);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          // Generate hypothetical candle sequence along vector
          const minIdx = Math.min(idx1, idx2);
          const stepPrice = deltaP / totalSteps;
          const barW = Math.max(3 * dpr, candleW * 0.75);

          for (let step = 0; step < totalSteps; step++) {
            const currentIdx = minIdx + step;
            const cx = (currentIdx - startIdx) * candleW + candleW / 2;
            if (cx < -candleW || cx > chartW + candleW) continue;

            const baseP = p1.price + stepPrice * step;
            // Introduce realistic price action wave motion (impulse vs pullback)
            const wave = Math.sin((step / totalSteps) * Math.PI * 3) * (Math.abs(deltaP) * 0.12);
            const openP = baseP + wave;
            // 75% direction aligned, 25% retracement candles
            const isRetracement = step % 4 === 2;
            const barDelta = (Math.abs(stepPrice) * 0.85 + Math.abs(deltaP) * 0.03) * (isBull ? (isRetracement ? -0.5 : 1) : (isRetracement ? 0.5 : -1));
            const closeP = openP + barDelta;
            const highP = Math.max(openP, closeP) + Math.abs(barDelta) * 0.35;
            const lowP = Math.min(openP, closeP) - Math.abs(barDelta) * 0.35;

            const isStepBull = closeP >= openP;
            const barYOpen = priceToY(openP);
            const barYClose = priceToY(closeP);
            const barYHigh = priceToY(highP);
            const barYLow = priceToY(lowP);
            const bodyTop = Math.min(barYOpen, barYClose);
            const bodyH = Math.max(2 * dpr, Math.abs(barYClose - barYOpen));

            // Wick
            ctx.setLineDash([]);
            ctx.strokeStyle = isStepBull ? 'rgba(52, 211, 153, 0.7)' : 'rgba(248, 113, 113, 0.7)';
            ctx.lineWidth = 1 * dpr;
            ctx.beginPath();
            ctx.moveTo(cx, barYHigh);
            ctx.lineTo(cx, barYLow);
            ctx.stroke();

            // Ghost Body
            ctx.fillStyle = isStepBull ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.28)';
            ctx.fillRect(cx - barW / 2, bodyTop, barW, bodyH);
            ctx.strokeStyle = isStepBull ? '#10B981' : '#EF4444';
            ctx.setLineDash([2 * dpr, 2 * dpr]);
            ctx.strokeRect(cx - barW / 2, bodyTop, barW, bodyH);
          }

          // Regulatory / Institutional Disclaimer Pill
          ctx.setLineDash([]);
          const sign = deltaP >= 0 ? '+' : '';
          const scenarioText = `GHOST FEED: HYPOTHETICAL SCENARIO (${sign}${formatPrice(deltaP)} | ${sign}${pct.toFixed(2)}%)`;
          const disclaimText = `NON-REAL MARKET DATA | FOR PATH PLANNING ONLY`;

          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          const sW = Math.max(ctx.measureText(scenarioText).width, ctx.measureText(disclaimText).width) + 16 * dpr;
          const sH = 26 * dpr;
          const sX = Math.max(6 * dpr, Math.min(chartW - sW - 6 * dpr, (x1 + x2) / 2 - sW / 2));
          const sY = Math.max(6 * dpr, Math.min(y1, y2) - sH - 8 * dpr);

          ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
          ctx.fillRect(sX, sY, sW, sH);
          ctx.strokeStyle = isBull ? '#10B981' : '#EF4444';
          ctx.lineWidth = 1 * dpr;
          ctx.strokeRect(sX, sY, sW, sH);

          ctx.fillStyle = isBull ? '#34D399' : '#F87171';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(scenarioText, sX + 6 * dpr, sY + 4 * dpr);

          ctx.font = `normal ${6.5 * dpr}px "JetBrains Mono",monospace`;
          ctx.fillStyle = '#94A3B8';
          ctx.fillText(disclaimText, sX + 6 * dpr, sY + 15 * dpr);

          ctx.restore();
        }
      }

      // Selection Highlight Anchors (TradingView Circular Rings)
      if (options.selectedDrawingId && options.selectedDrawingId === item.id && !options.skipCrosshair) {
        ctx.save();
        for (const pt of item.points) {
          const px = getPointX(pt);
          const py = priceToY(pt.price);
          // Outer white circular ring with TradingView blue border
          ctx.beginPath();
          ctx.arc(px, py, 6 * dpr, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.lineWidth = 2 * dpr;
          ctx.strokeStyle = '#2563EB';
          ctx.stroke();

          // Inner blue center dot
          ctx.beginPath();
          ctx.arc(px, py, 2 * dpr, 0, Math.PI * 2);
          ctx.fillStyle = '#2563EB';
          ctx.fill();
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }


  // ── LAYER 7: Indicator Overlays ───────────────────────────────────────
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, chartW, chartH); ctx.clip();
  for (const cfg of (options.indicators || [])) {
    if (!cfg.enabled || !isOverlay(cfg.type)) continue;
    const result = options.indicatorResults?.get ? options.indicatorResults.get(cfg.id || cfg.type) : undefined;
    if (!result) continue;

    function drawLine(vals: (number|null)[], color: string, sw: number) {
      if (!vals || vals.length === 0) return;
      ctx.beginPath();
      let s = false;
      let lastPoint: { x: number; y: number } | null = null;
      const loopStart = Math.max(0, startIdx - 1);
      const loopEnd = Math.min(vals.length, endIdx + 1);
      for (let i = loopStart; i < loopEnd; i++) {
        const v = vals[i];
        if (v === null || v === undefined || typeof v !== 'number' || !Number.isFinite(v)) {
          s = false;
          continue;
        }
        const x = (i - startIdx) * candleW + candleW / 2;
        const y = priceToY(v);
        if (!s) { ctx.moveTo(x, y); s = true; } else { ctx.lineTo(x, y); }
        if (i < endIdx) lastPoint = { x, y };
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = sw * dpr;
      ctx.stroke();

      // Continuous edge-to-edge extension and live bead at rightmost active candle
      if (lastPoint && endIdx >= vals.length) {
        ctx.beginPath();
        ctx.moveTo(lastPoint.x, lastPoint.y);
        ctx.lineTo(Math.min(chartW, lastPoint.x + candleW / 2), lastPoint.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = sw * dpr;
        ctx.stroke();

        ctx.save();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(lastPoint.x, lastPoint.y, (sw + 1.2) * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1.2 * dpr;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawBandFill(upper: (number|null)[], lower: (number|null)[], color: string) {
      if (!upper || !lower) return;
      const ups: {x:number;y:number}[] = [], lows: {x:number;y:number}[] = [];
      const loopStart = Math.max(0, startIdx - 1);
      const loopEnd = Math.min(Math.min(upper.length, lower.length), endIdx + 1);
      for (let i = loopStart; i < loopEnd; i++) {
        const u = upper[i], l = lower[i];
        if (u === null || l === null || typeof u !== 'number' || typeof l !== 'number' || !Number.isFinite(u) || !Number.isFinite(l)) continue;
        const x = (i - startIdx) * candleW + candleW / 2;
        ups.push({ x, y: priceToY(u) });
        lows.push({ x, y: priceToY(l) });
      }
      if (ups.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(ups[0].x, ups[0].y);
      ups.forEach(p => ctx.lineTo(p.x, p.y));
      for (let i = lows.length - 1; i >= 0; i--) ctx.lineTo(lows[i].x, lows[i].y);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }

    switch (cfg.type) {
      case 'SMA': case 'EMA': case 'VWAP':
        drawLine(result as (number|null)[], cfg.color, 1.8); break;
      case 'BOLLINGER_BANDS': {
        const bb = result as BollingerResult;
        drawLine(bb.upper, cfg.color+'B3', 1.2);
        drawLine(bb.middle, cfg.color, 1.6);
        drawLine(bb.lower, cfg.color+'B3', 1.2);
        drawBandFill(bb.upper, bb.lower, cfg.color+'14');
        break;
      }
      case 'SUPERTREND': {
        const st = result as SupertrendResult;
        let path: {x:number;y:number}[] = [];
        let curBull: boolean|null = null;
        let lastPoint: { x: number; y: number } | null = null;
        const loopStart = Math.max(0, startIdx - 1);
        const loopEnd = Math.min(st.values.length, endIdx + 1);
        for (let i = loopStart; i < loopEnd; i++) {
          const v = st.values[i], d = st.directions[i];
          if (v === null || d === null || typeof v !== 'number' || !Number.isFinite(v)) continue;
          const x = (i - startIdx) * candleW + candleW / 2;
          const y = priceToY(v);
          if (curBull !== null && curBull !== d) {
            ctx.beginPath();
            path.forEach((p, j) => j === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
            ctx.strokeStyle = curBull ? BULL : BEAR;
            ctx.lineWidth = 2 * dpr;
            ctx.stroke();
            path = [{ x, y }];
          } else {
            path.push({ x, y });
          }
          curBull = d;
          if (i < endIdx) lastPoint = { x, y };
        }
        if (path.length > 0) {
          ctx.beginPath();
          path.forEach((p, j) => j === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
          ctx.strokeStyle = curBull ? BULL : BEAR;
          ctx.lineWidth = 2 * dpr;
          ctx.stroke();
        }
        if (lastPoint && endIdx >= st.values.length) {
          ctx.beginPath();
          ctx.moveTo(lastPoint.x, lastPoint.y);
          ctx.lineTo(Math.min(chartW, lastPoint.x + candleW / 2), lastPoint.y);
          ctx.strokeStyle = curBull ? BULL : BEAR;
          ctx.lineWidth = 2 * dpr;
          ctx.stroke();

          ctx.save();
          ctx.fillStyle = curBull ? BULL : BEAR;
          ctx.beginPath();
          ctx.arc(lastPoint.x, lastPoint.y, 3 * dpr, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 1.2 * dpr;
          ctx.strokeStyle = '#FFFFFF';
          ctx.stroke();
          ctx.restore();
        }
        break;
      }
      case 'ICHIMOKU': {
        const ich = result as IchimokuResult;
        drawLine(ich.tenkanSen, '#2196F3', 1.2);
        drawLine(ich.kijunSen, '#FF5722', 1.2);
        drawLine(ich.chikouSpan, 'rgba(76,175,80,0.6)', 1.2);
        drawBandFill(ich.senkouSpanA, ich.senkouSpanB, 'rgba(38,166,154,0.12)');
        drawLine(ich.senkouSpanA, 'rgba(0,230,118,0.6)', 1.2);
        drawLine(ich.senkouSpanB, 'rgba(255,23,68,0.6)', 1.2);
        break;
      }
      case 'PARABOLIC_SAR': {
        const sarVals = result as (number|null)[];
        for (let i = safeStart; i < Math.min(safeEnd, sarVals.length); i++) {
          const v = sarVals[i]; if (v === null) continue;
          const x = (i-startIdx)*candleW+candleW/2, y = priceToY(v);
          ctx.fillStyle = cfg.color; ctx.beginPath(); ctx.arc(x, y, 2*dpr, 0, Math.PI*2); ctx.fill();
        }
        break;
      }
      case 'EMA_RIBBON': {
        const rib = result as { ema20: (number|null)[]; ema50: (number|null)[]; ema100: (number|null)[]; ema200: (number|null)[] };
        drawBandFill(rib.ema20, rib.ema50, 'rgba(59, 130, 246, 0.08)');
        drawLine(rib.ema20, '#3B82F6', 1.5);
        drawLine(rib.ema50, '#10B981', 1.5);
        drawLine(rib.ema100, '#F59E0B', 1.5);
        drawLine(rib.ema200, '#EF4444', 1.8);
        break;
      }
      case 'PIVOT_POINTS': {
        const pvt = result as {
          pivot: (number|null)[];
          r1: (number|null)[];
          r2: (number|null)[];
          r3: (number|null)[];
          s1: (number|null)[];
          s2: (number|null)[];
          s3: (number|null)[];
        };
        drawLine(pvt.pivot, '#EAB308', 1.4);
        drawLine(pvt.r1, '#FB923C', 1.2);
        drawLine(pvt.r2, '#EF4444', 1.2);
        drawLine(pvt.r3, '#B91C1C', 1.2);
        drawLine(pvt.s1, '#34D399', 1.2);
        drawLine(pvt.s2, '#10B981', 1.2);
        drawLine(pvt.s3, '#059669', 1.2);
        break;
      }
      case 'DONCHIAN': {
        const don = result as { upper: (number|null)[]; middle: (number|null)[]; lower: (number|null)[] };
        drawBandFill(don.upper, don.lower, 'rgba(6, 182, 212, 0.08)');
        drawLine(don.upper, '#06B6D4', 1.3);
        drawLine(don.middle, '#0EA5E9', 1.0);
        drawLine(don.lower, '#06B6D4', 1.3);
        break;
      }
      case 'HMA': {
        drawLine(result as (number|null)[], cfg.color || '#A855F7', 2.0);
        break;
      }
    }
  }
  ctx.restore();

  // Price scale tags for active overlay indicators (TradingView institutional parity)
  if (endIdx >= candles.length && !options.skipCrosshair) {
    for (const cfg of (options.indicators || [])) {
      if (!cfg.enabled || !isOverlay(cfg.type)) continue;
      const result = options.indicatorResults?.get ? options.indicatorResults.get(cfg.id || cfg.type) : undefined;
      if (!result) continue;
      let lastVal: number | null = null;
      if (Array.isArray(result)) {
        lastVal = (result as (number | null)[])[Math.min(endIdx - 1, result.length - 1)];
      } else if (cfg.type === 'BOLLINGER_BANDS') {
        const bb = result as BollingerResult;
        lastVal = bb.middle[Math.min(endIdx - 1, bb.middle.length - 1)];
      } else if (cfg.type === 'SUPERTREND') {
        const st = result as SupertrendResult;
        lastVal = st.values[Math.min(endIdx - 1, st.values.length - 1)];
      } else if (cfg.type === 'ICHIMOKU') {
        const ich = result as IchimokuResult;
        lastVal = ich.kijunSen[Math.min(endIdx - 1, ich.kijunSen.length - 1)];
      } else if (cfg.type === 'DONCHIAN') {
        const don = result as { upper: (number|null)[]; middle: (number|null)[]; lower: (number|null)[] };
        lastVal = don.middle[Math.min(endIdx - 1, don.middle.length - 1)];
      } else if (cfg.type === 'PIVOT_POINTS') {
        const pvt = result as { pivot: (number|null)[]; r1: (number|null)[]; r2: (number|null)[]; r3: (number|null)[]; s1: (number|null)[]; s2: (number|null)[]; s3: (number|null)[] };
        lastVal = pvt.pivot[Math.min(endIdx - 1, pvt.pivot.length - 1)];
      } else if (cfg.type === 'EMA_RIBBON') {
        const rib = result as { ema20: (number|null)[]; ema50: (number|null)[]; ema100: (number|null)[]; ema200: (number|null)[] };
        lastVal = rib.ema20[Math.min(endIdx - 1, rib.ema20.length - 1)];
      }
      if (lastVal !== null && lastVal !== undefined && typeof lastVal === 'number' && Number.isFinite(lastVal) && lastVal >= pMin && lastVal <= pMax) {
        const tagY = priceToY(lastVal);
        const tagText = `${formatPrice(lastVal)}`;
        ctx.save();
        ctx.font = `bold ${10.5 * dpr}px "JetBrains Mono",monospace`;
        const tw = ctx.measureText(tagText).width;
        const bw = Math.min(W - chartW - 2 * dpr, tw + 10 * dpr);
        const bh = 17 * dpr;
        const bx = chartW + 1 * dpr;
        const by = Math.max(1, Math.min(chartH - bh, tagY - bh / 2));
        ctx.fillStyle = cfg.color;
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagText, bx + 5 * dpr, by + bh / 2);
        ctx.restore();
      }
    }
  }

  // ── LAYER 7.5: Institutional F&O Overlay (Dealer Walls: CW, PW, Gamma Flip, Max Pain) ──
  if (options.showFnoOverlay && options.fnoLevels && options.fnoLevels.enabled) {
    const fno = options.fnoLevels;
    const fnoDash = [5 * dpr, 4 * dpr];

    function drawFnoLevel(price: number | undefined, color: string, label: string, gex?: number) {
      if (price === undefined || price < pMin || price > pMax) return;
      const y = priceToY(price);

      ctx.save();
      ctx.setLineDash(fnoDash);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.3 * dpr;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(chartW, y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Format level text with GEX badge if available
      let fullText = `${label}: ${formatPrice(price)}`;
      if (gex !== undefined && gex !== null) {
        const gexStr = Math.abs(gex) >= 1e9 ? `${(gex / 1e9).toFixed(1)}B` : Math.abs(gex) >= 1e6 ? `${(gex / 1e6).toFixed(1)}M` : `${gex.toFixed(0)}`;
        fullText = `${label}: ${formatPrice(price)} (${gexStr} GEX)`;
      }

      ctx.font = `900 ${8 * dpr}px "JetBrains Mono",monospace`;
      const tm = ctx.measureText(fullText);
      const bW = tm.width + 12 * dpr;
      const bH = 13 * dpr;
      const bX = chartW - bW - 6 * dpr;
      const bY = y - bH - 2 * dpr;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)'; // Dark Slate pill
      ctx.beginPath();
      const cr = 3 * dpr;
      ctx.moveTo(bX + cr, bY); ctx.lineTo(bX + bW - cr, bY); ctx.arcTo(bX + bW, bY, bX + bW, bY + cr, cr);
      ctx.lineTo(bX + bW, bY + bH - cr); ctx.arcTo(bX + bW, bY + bH, bX + bW - cr, bY + bH, cr);
      ctx.lineTo(bX + cr, bY + bH); ctx.arcTo(bX, bY + bH, bX, bY + bH - cr, cr);
      ctx.lineTo(bX, bY + cr); ctx.arcTo(bX, bY, bX + cr, bY, cr);
      ctx.closePath();
      ctx.fill();

      // Color indicator stripe on the left of badge
      ctx.fillStyle = color;
      ctx.fillRect(bX + 2.5 * dpr, bY + 2.5 * dpr, 2.5 * dpr, bH - 5 * dpr);

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fullText, bX + 8 * dpr, bY + bH / 2);
      ctx.restore();
    }

    // Call Wall (Red #FF1744)
    drawFnoLevel(fno.callWall, '#FF1744', 'CW', fno.callWallGex);
    // Put Wall (Green #00A35C)
    drawFnoLevel(fno.putWall, '#00A35C', 'PW', fno.putWallGex);
    // Gamma Flip (Gold / Amber #D97706)
    drawFnoLevel(fno.gammaFlip, '#D97706', 'γ-Flip');
    // Max Pain (Purple #9333EA)
    drawFnoLevel(fno.maxPain, '#9333EA', 'Max Pain');
  }

  // ── Strategy Payoff Overlay (Max Profit/Loss Zones, Breakevens, Strategy Name — Android parity) ──
  if (options.strategyOverlay && options.strategyOverlay.enabled) {
    const strat = options.strategyOverlay;

    // 1. Max Profit Zone (Translucent Green)
    if (strat.maxProfitZone) {
      const zLow = Math.max(pMin, strat.maxProfitZone.low);
      const zHigh = Math.min(pMax, strat.maxProfitZone.high);
      if (zHigh > zLow) {
        const yTop = priceToY(zHigh);
        const yBot = priceToY(zLow);
        const bH = Math.max(Math.abs(yBot - yTop), 2);
        ctx.save();
        ctx.fillStyle = 'rgba(0, 163, 92, 0.12)';
        ctx.fillRect(0, yTop, chartW, bH);
        ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
        ctx.fillStyle = 'rgba(0, 163, 92, 0.85)';
        ctx.textAlign = 'right';
        ctx.fillText('MAX PROFIT ZONE', chartW - 8 * dpr, yTop + 10 * dpr);
        ctx.restore();
      }
    }

    // 2. Max Loss Zone (Translucent Red)
    if (strat.maxLossZone) {
      const zLow = Math.max(pMin, strat.maxLossZone.low);
      const zHigh = Math.min(pMax, strat.maxLossZone.high);
      if (zHigh > zLow) {
        const yTop = priceToY(zHigh);
        const yBot = priceToY(zLow);
        const bH = Math.max(Math.abs(yBot - yTop), 2);
        ctx.save();
        ctx.fillStyle = 'rgba(225, 29, 72, 0.12)';
        ctx.fillRect(0, yTop, chartW, bH);
        ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
        ctx.fillStyle = 'rgba(225, 29, 72, 0.85)';
        ctx.textAlign = 'right';
        ctx.fillText('MAX LOSS ZONE', chartW - 8 * dpr, yTop + 10 * dpr);
        ctx.restore();
      }
    }

    // 3. Breakeven Points (Yellow Dotted Lines)
    if (strat.breakevenPoints && strat.breakevenPoints.length > 0) {
      for (const be of strat.breakevenPoints) {
        if (be >= pMin && be <= pMax) {
          const beY = priceToY(be);
          ctx.save();
          ctx.setLineDash([3 * dpr, 3 * dpr]);
          ctx.strokeStyle = '#EAB308';
          ctx.lineWidth = 1.2 * dpr;
          ctx.beginPath(); ctx.moveTo(0, beY); ctx.lineTo(chartW, beY); ctx.stroke();
          ctx.setLineDash([]);

          // Badge
          const beTxt = `BE: ${formatPrice(be)}`;
          ctx.font = `900 ${8 * dpr}px "JetBrains Mono",monospace`;
          const tm = ctx.measureText(beTxt);
          const bW = tm.width + 8 * dpr, bH = 12 * dpr;
          const bX = chartW - bW - 6 * dpr;
          const bY = beY - bH / 2;
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(bX, bY, bW, bH);
          ctx.fillStyle = '#EAB308';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(beTxt, bX + bW / 2, beY);
          ctx.restore();
        }
      }
    }

    // 4. Strategy Watermark in top-left
    if (strat.strategyName) {
      ctx.save();
      ctx.font = `900 ${9.5 * dpr}px "JetBrains Mono",monospace`;
      ctx.fillStyle = 'rgba(2, 132, 199, 0.75)';
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(`STRATEGY: ${strat.strategyName.toUpperCase()}`, 12 * dpr, 28 * dpr);
      ctx.restore();
    }
  }

  // ── LAYER 7.6: MI-007 — Institutional SMC + Volume Profile + Fibonacci Strategy ──
  if (options.showMi007 && options.mi007Data) {
    renderMi007Overlay({
      ctx,
      data: options.mi007Data,
      config: options.mi007Config,
      hudCollapsed: Boolean(options.mi007HudCollapsed),
      candles,
      startIdx,
      endIdx,
      chartW,
      chartH,
      candleW,
      dpr,
      isDark,
      priceToY,
      formatPrice: (p: number) => formatPrice(p, options.symbol),
    });
  }

  // ── LAYER 7.7: Standalone 3-Point Trend-Based Fibonacci Extension ──
  if (options.showTrendFibo && options.trendFiboData) {
    renderTrendFiboOverlay({
      ctx,
      trendFibo: options.trendFiboData,
      startIdx,
      chartW,
      chartH,
      candleW,
      dpr,
      isDark,
      priceToY,
      formatPrice: (p: number) => formatPrice(p, options.symbol),
    });
  }


  // ── LAYER 7.8: Foreground SMC Labels & HUD Pills (always crisp above Volume, Candles & Fibo) ──
  if (foregroundSmcCallbacks.length > 0) {
    for (let i = 0; i < foregroundSmcCallbacks.length; i++) {
      foregroundSmcCallbacks[i]();
    }
  }

  // ── LAYER 8 & 9: Sub-panels ───────────────────────────────────────────
  let panelOffset = chartH + BM;
  const pH = totalPanels > 0 ? panelH / totalPanels : 0;

  // Volume Panel
  if (hasVolPanel) {
    // Bg
    ctx.fillStyle = themeColors.panelBg; ctx.fillRect(0, panelOffset, chartW+RM, pH);
    // Separator
    ctx.strokeStyle = themeColors.panelSep; ctx.lineWidth = 1*dpr;
    ctx.beginPath(); ctx.moveTo(0, panelOffset); ctx.lineTo(chartW+RM, panelOffset); ctx.stroke();

    // 20-period Volume MA calculation with adaptive warmup
    const volMa20Values: (number | null)[] = [];
    for (let i = 0; i < candles.length; i++) {
      const effP = Math.min(20, i + 1);
      let s = 0;
      for (let j = i - effP + 1; j <= i; j++) s += candles[j].volume;
      volMa20Values.push(s / effP);
    }

    // Find max vol (including volume MA)
    let maxV = 0;
    for (let i = safeStart; i < safeEnd; i++) {
      maxV = Math.max(maxV, candles[i].volume || 0);
      const maV = volMa20Values[i];
      if (maV !== null && maV !== undefined && maV > maxV) maxV = maV;
    }
    if (maxV <= 0) {
      for (let i = safeStart; i < safeEnd; i++) {
        const c = candles[i];
        maxV = Math.max(maxV, Math.max(c.high - c.low, c.close * 0.0005));
      }
    }

    // Label with Volume MA readout
    const lastC = candles[Math.min(endIdx-1, candles.length-1)];
    const lastMa = volMa20Values[Math.min(endIdx - 1, volMa20Values.length - 1)];
    const volTxt = lastC && lastC.volume > 0 ? `Vol ${formatVolume(lastC.volume)}` : 'Vol';
    const maTxt = lastMa !== null && lastMa !== undefined ? ` | MA(20) ${formatVolume(lastMa)}` : '';
    ctx.font = `bold ${10.5*dpr}px "JetBrains Mono",monospace`; ctx.fillStyle = VOL_LABEL;
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(`${volTxt}${maTxt}`, 4*dpr, panelOffset+3*dpr);

    // Max vol label right
    if (maxV > 0) {
      ctx.font = `bold ${9.5*dpr}px "JetBrains Mono",monospace`; ctx.fillStyle = VOL_AXIS; ctx.textAlign = 'left';
      ctx.fillText(formatVolume(maxV), chartW+4*dpr, panelOffset+3*dpr);
      ctx.fillText('0', chartW+4*dpr, panelOffset+pH-12*dpr);
    }
    // Bars
    if (maxV > 0) {
      const topPad = 12*dpr;
      const avH = Math.max(1, pH - topPad - 2*dpr);
      const bw = (candleW * 0.72);
      for (let i = safeStart; i < safeEnd; i++) {
        const li = i - startIdx;
        const x = Math.round(li * candleW + (candleW - bw) / 2);
        const c = candles[i];
        const v = (c.volume && c.volume > 0) ? c.volume : Math.max(c.high - c.low, c.close * 0.0005);
        const barH = Math.max(1.5, Math.round((v / maxV) * avH));
        const bT = Math.round(panelOffset + pH - barH);
        ctx.fillStyle = c.close >= c.open ? 'rgba(8, 153, 129, 0.32)' : 'rgba(242, 54, 69, 0.32)';
        ctx.fillRect(x, bT, Math.round(bw), barH);
      }

      // Draw Volume MA 20 Curve (Amber/Orange line on top of volume bars)
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, panelOffset, chartW, pH);
      ctx.clip();
      ctx.beginPath();
      let startedMa = false;
      for (let i = safeStart; i < Math.min(safeEnd, volMa20Values.length); i++) {
        const v = volMa20Values[i];
        if (v === null) { startedMa = false; continue; }
        const li = i - startIdx;
        const x = li * candleW + candleW / 2;
        const y = panelOffset + pH - Math.max(1, (v / maxV) * avH);
        if (!startedMa) { ctx.moveTo(x, y); startedMa = true; } else { ctx.lineTo(x, y); }
      }
      ctx.strokeStyle = '#FFB74D'; // Amber/Orange
      ctx.lineWidth = 1.4 * dpr;
      ctx.stroke();
      ctx.restore();
    }
    panelOffset += pH;
  }


  // Indicator Panels
  for (const cfg of panelInds) {
    const result = options.indicatorResults?.get ? options.indicatorResults.get(cfg.id || cfg.type) : undefined;
    // Panel bg + separator
    ctx.fillStyle = themeColors.panelBg; ctx.fillRect(0, panelOffset, chartW+RM, pH);
    ctx.strokeStyle = themeColors.panelSep; ctx.lineWidth = 1*dpr;
    ctx.beginPath(); ctx.moveTo(0, panelOffset); ctx.lineTo(chartW+RM, panelOffset); ctx.stroke();
    // Label with live value
    const baseLabel = formatIndicatorBadgeLabel(cfg);
    let valSnippet = '';
    if (result) {
      if (cfg.type === 'RSI') {
        const rsiArr = result as (number|null)[];
        const lv = rsiArr[Math.min(endIdx - 1, rsiArr.length - 1)];
        if (lv !== null && lv !== undefined) valSnippet = `: ${lv.toFixed(1)}`;
      } else if (cfg.type === 'MACD') {
        const mR = result as MACDResult;
        const li = Math.min(endIdx - 1, mR.macdLine.length - 1);
        const lm = mR.macdLine[li], ls = mR.signalLine[li], lh = mR.histogram[li];
        if (lm !== null && lm !== undefined) valSnippet = `: ${lm.toFixed(2)} / Sig ${ls?.toFixed(2) ?? '-'} / Hist ${lh?.toFixed(2) ?? '-'}`;
      } else if (cfg.type === 'STOCHASTIC') {
        const stR = result as StochasticResult;
        const li = Math.min(endIdx - 1, stR.kLine.length - 1);
        const lk = stR.kLine[li], ld = stR.dLine[li];
        if (lk !== null && lk !== undefined) valSnippet = `: %K ${lk.toFixed(1)} / %D ${ld?.toFixed(1) ?? '-'}`;
      } else if (Array.isArray(result)) {
        const arr = result as (number|null)[];
        const lv = arr[Math.min(endIdx - 1, arr.length - 1)];
        if (lv !== null && lv !== undefined) valSnippet = `: ${formatPrice(lv)}`;
      }
    }

    ctx.font = `bold ${11*dpr}px "JetBrains Mono",monospace`; ctx.fillStyle = cfg.color;
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(`${baseLabel}${valSnippet}`, 4*dpr, panelOffset+3*dpr);

    if (!result) {
      ctx.font = `${11*dpr}px sans-serif`; ctx.fillStyle = '#94A3B8';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Calculating...', chartW/2, panelOffset+pH/2);
      panelOffset += pH; continue;
    }

    const padding = 6*dpr;
    const dH = Math.max(10, pH - padding*2);
    const dT = panelOffset + padding;

    function drawPanelLine(vals: (number|null)[], minV: number, range: number, color: string, sw=1.2) {
      if (!vals || vals.length === 0) return;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, panelOffset, chartW, pH); ctx.clip();
      ctx.beginPath(); let s = false;
      let lastPoint: { x: number; y: number } | null = null;
      const loopStart = Math.max(0, startIdx - 1);
      const loopEnd = Math.min(vals.length, endIdx + 1);
      for (let i = loopStart; i < loopEnd; i++) {
        const v = vals[i];
        if (v === null || v === undefined || typeof v !== 'number' || !Number.isFinite(v)) {
          s = false;
          continue;
        }
        const li = i - startIdx;
        const x = li * candleW + candleW / 2;
        const y = dT + dH * (1 - (v - minV) / (range || 1));
        if (!s) { ctx.moveTo(x, y); s = true; } else { ctx.lineTo(x, y); }
        if (i < endIdx) lastPoint = { x, y };
      }
      ctx.strokeStyle = color; ctx.lineWidth = sw * dpr; ctx.stroke();

      if (lastPoint && endIdx >= vals.length) {
        ctx.beginPath();
        ctx.moveTo(lastPoint.x, lastPoint.y);
        ctx.lineTo(Math.min(chartW, lastPoint.x + candleW / 2), lastPoint.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = sw * dpr;
        ctx.stroke();

        ctx.save();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(lastPoint.x, lastPoint.y, (sw + 1.2) * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1 * dpr;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    switch (cfg.type) {
      case 'RSI': {
        const vals = result as (number|null)[];
        const ob = dT + dH * (1 - 70/100), os = dT + dH * (1 - 30/100), mid = dT + dH * 0.5;
        ctx.save(); ctx.setLineDash([3*dpr,3*dpr]); ctx.lineWidth=0.8*dpr;
        ctx.strokeStyle='rgba(225,29,72,0.45)'; ctx.beginPath(); ctx.moveTo(0,ob); ctx.lineTo(chartW,ob); ctx.stroke();
        ctx.strokeStyle='rgba(0,163,92,0.45)'; ctx.beginPath(); ctx.moveTo(0,os); ctx.lineTo(chartW,os); ctx.stroke();
        ctx.strokeStyle='#CBD5E1'; ctx.beginPath(); ctx.moveTo(0,mid); ctx.lineTo(chartW,mid); ctx.stroke();
        ctx.setLineDash([]); ctx.restore();
        // Level labels on right axis
        ctx.font=`bold ${9.5*dpr}px "JetBrains Mono",monospace`; ctx.fillStyle='#64748B'; ctx.textAlign='left'; ctx.textBaseline='middle';
        ctx.fillText('70', chartW+4*dpr, ob); ctx.fillText('30', chartW+4*dpr, os);
        drawPanelLine(vals, 0, 100, cfg.color, 1.5);
        break;
      }
      case 'MACD': {
        const m = result as MACDResult;
        let minV = Infinity, maxV = -Infinity;
        for (let i = startIdx; i < Math.min(endIdx, m.macdLine.length); i++) {
          [m.macdLine[i], m.signalLine[i], m.histogram[i]].forEach(v => { if (v!==null) { minV=Math.min(minV,v); maxV=Math.max(maxV,v); } });
        }
        if (minV >= maxV) break;
        const range = maxV - minV;
        const zeroY = dT + dH * (1 - (0-minV)/range);
        ctx.save(); ctx.setLineDash([3*dpr,3*dpr]); ctx.strokeStyle='#CBD5E1'; ctx.lineWidth=0.8*dpr;
        ctx.beginPath(); ctx.moveTo(0,zeroY); ctx.lineTo(chartW,zeroY); ctx.stroke();
        ctx.setLineDash([]); ctx.restore();
        // Histogram
        const barW = candleW * 0.5;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, panelOffset, chartW, pH); ctx.clip();
        for (let i = startIdx; i < Math.min(endIdx, m.histogram.length); i++) {
          const v = m.histogram[i]; if (v===null) continue;
          const li = i-startIdx; const x = li*candleW+(candleW-barW)/2;
          const barY = dT + dH * (1 - (v-minV)/range);
          const top = Math.min(barY, zeroY), h = Math.abs(barY - zeroY);
          ctx.fillStyle = v >= 0 ? 'rgba(0,163,92,0.6)' : 'rgba(225,29,72,0.6)';
          ctx.fillRect(x, top, barW, h);
        }
        ctx.restore();
        drawPanelLine(m.macdLine, minV, range, cfg.color, 1.2);
        drawPanelLine(m.signalLine, minV, range, cfg.tertiaryColor, 1.2);
        break;
      }
      case 'STOCHASTIC': {
        const st = result as StochasticResult;
        const y80 = dT+dH*(1-80/100), y20 = dT+dH*(1-20/100);
        ctx.save(); ctx.setLineDash([3*dpr,3*dpr]); ctx.lineWidth=0.5*dpr;
        ctx.strokeStyle='rgba(225,29,72,0.35)'; ctx.beginPath(); ctx.moveTo(0,y80); ctx.lineTo(chartW,y80); ctx.stroke();
        ctx.strokeStyle='rgba(0,163,92,0.35)'; ctx.beginPath(); ctx.moveTo(0,y20); ctx.lineTo(chartW,y20); ctx.stroke();
        ctx.setLineDash([]); ctx.restore();
        ctx.font = `bold ${9.5*dpr}px "JetBrains Mono",monospace`; ctx.fillStyle = '#64748B'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText('80', chartW + 4 * dpr, y80); ctx.fillText('20', chartW + 4 * dpr, y20);
        drawPanelLine(st.kLine, 0, 100, cfg.color, 1.2);
        drawPanelLine(st.dLine, 0, 100, cfg.secondaryColor, 1.2);
        break;
      }
      case 'CVD': {
        const cvd = result as CvdResult;
        let minV=Infinity, maxV=-Infinity;
        for (let i = startIdx; i < Math.min(endIdx, cvd.cvdLine.length); i++) {
          const v = cvd.cvdLine[i]; if (v!==null) { minV=Math.min(minV,v); maxV=Math.max(maxV,v); }
        }
        if (minV>=maxV) break;
        minV=Math.min(minV,0); maxV=Math.max(maxV,0);
        const range = maxV - minV; if (range<=0) break;
        const zeroY = dT+dH*(1-(0-minV)/range);
        ctx.save(); ctx.setLineDash([3*dpr,3*dpr]); ctx.strokeStyle='#CBD5E1'; ctx.lineWidth=0.8*dpr;
        ctx.beginPath(); ctx.moveTo(0,zeroY); ctx.lineTo(chartW,zeroY); ctx.stroke();
        ctx.setLineDash([]); ctx.restore();
        // Delta bars
        const barW = candleW*0.45;
        let maxDelta = 1;
        for (let i = startIdx; i < Math.min(endIdx, cvd.deltaBars.length); i++) { const v=cvd.deltaBars[i]; if(v!==null) maxDelta=Math.max(maxDelta,Math.abs(v)); }
        const maxBarH = dH * 0.25;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, panelOffset, chartW, pH); ctx.clip();
        for (let i = startIdx; i < Math.min(endIdx, cvd.deltaBars.length); i++) {
          const d = cvd.deltaBars[i]; if(d===null) continue;
          const li=i-startIdx; const x=li*candleW+(candleW-barW)/2;
          const bH3 = Math.max(1, Math.abs(d)/maxDelta * maxBarH);
          ctx.fillStyle = d>=0 ? 'rgba(0,163,92,0.5)' : 'rgba(225,29,72,0.5)';
          ctx.fillRect(x, d>=0?zeroY-bH3:zeroY, barW, bH3);
        }
        ctx.restore();
        drawPanelLine(cvd.cvdLine, minV, range, cfg.color, 1.5);
        break;
      }
      case 'CMF': {
        const vals = result as (number|null)[];
        const zeroY = dT + dH * 0.5;
        ctx.save(); ctx.setLineDash([3*dpr,3*dpr]); ctx.strokeStyle='#CBD5E1'; ctx.lineWidth=0.8*dpr;
        ctx.beginPath(); ctx.moveTo(0,zeroY); ctx.lineTo(chartW,zeroY); ctx.stroke();
        ctx.setLineDash([]); ctx.restore();
        drawPanelLine(vals, -0.5, 1.0, cfg.color, 1.4);
        break;
      }
      default: {
        // Generic line panel (ATR, OBV, CCI, Williams R, MFI, ADX)
        const vals = (cfg.type === 'ADX' ? (result as AdxResult).adx : result) as (number|null)[];
        let minV=Infinity, maxV=-Infinity;
        for (let i = startIdx; i < Math.min(endIdx, vals.length); i++) { const v=vals[i]; if(v!==null) { minV=Math.min(minV,v); maxV=Math.max(maxV,v); } }
        if (minV>=maxV) break;
        drawPanelLine(vals, minV, maxV-minV, cfg.color, 1);
        // ADX: also draw +DI and -DI
        if (cfg.type === 'ADX') {
          const adxR = result as AdxResult;
          drawPanelLine(adxR.plusDI, minV, maxV-minV, BULL, 0.8);
          drawPanelLine(adxR.minusDI, minV, maxV-minV, BEAR, 0.8);
        }
        break;
      }
    }
    panelOffset += pH;
  }

  // ── LAYER 10: Crosshair ───────────────────────────────────────────────
  if (crosshair && !options.skipCrosshair) {
    const cx = Math.max(0, Math.min(chartW, crosshair.x));
    const cy = Math.max(0, Math.min(H, crosshair.y));
    ctx.save();
    ctx.setLineDash([4 * dpr, 3 * dpr]);
    ctx.strokeStyle = CROSSHAIR_COLOR;
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(chartW, cy); ctx.stroke();
    ctx.setLineDash([]);

    // Precision reticle dot at intersection
    if (cy <= chartH) {
      ctx.beginPath();
      ctx.arc(cx, cy, 3 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = '#2563EB';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.2 * dpr;
      ctx.stroke();
    }

    // Price label on right (only when inside main chart)
    if (cy <= chartH) {
      const price = pMax - (cy / chartH) * pRange;
      const pTxt = formatPrice(price, options.symbol);
      ctx.font = `600 ${11.5 * dpr}px ${TV_FONT_STACK}`;
      const pMeas = ctx.measureText(pTxt);
      const pLW = Math.min(W - chartW, pMeas.width + 16 * dpr);
      const pLH = 20 * dpr;
      const pX = W - pLW;
      const clampedCy = Math.max(pLH / 2 + 2 * dpr, Math.min(chartH - pLH / 2 - 2 * dpr, cy));
      ctx.fillStyle = LABEL_BG;
      ctx.fillRect(pX, clampedCy - pLH / 2, pLW, pLH);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pTxt, pX + pLW / 2, clampedCy);
    }
    // Time label on bottom
    const cidx = startIdx + Math.floor(cx / candleW);
    if (cidx >= 0 && cidx < candles.length) {
      const c = candles[cidx];
      const ts = c.openTime;
      const tStr = formatCrosshairTime(ts, isDailyOrHigher);
      ctx.font = `600 ${11 * dpr}px ${TV_FONT_STACK}`;
      const tMeas = ctx.measureText(tStr);
      const tLW = tMeas.width + 16 * dpr;
      const tLH = 22 * dpr;
      const tLX = Math.min(Math.max(0, cx - tLW / 2), chartW - tLW);
      ctx.fillStyle = LABEL_BG;
      ctx.fillRect(tLX, chartH + (BM - tLH) / 2, tLW, tLH);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tStr, tLX + tLW / 2, chartH + BM / 2);
    }
    ctx.restore();
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// DUAL-CANVAS OVERLAY RENDERER (60-120 FPS Crosshair, Magnet & Active Previews)
// ═══════════════════════════════════════════════════════════════════════════

export function renderOverlay(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  options: ChartOptions,
  view: ViewState,
  crosshair: Crosshair | null,
  dpr: number,
  magnetReticle?: MagnetReticle | null
) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  ctx.clearRect(0, 0, W, H);

  const RM = CHART_RIGHT_MARGIN * dpr;
  const BM = CHART_BOTTOM_MARGIN * dpr;

  const panelInds = (options.indicators || []).filter(i => !isOverlay(i.type) && i.enabled);
  const hasVolPanel = options.showVolumePanel;
  const totalPanels = panelInds.length + (hasVolPanel ? 1 : 0);
  const panelH = calculateDynamicPanelHeight(H, totalPanels, dpr);
  const chartH = H - panelH - BM;
  const chartW = W - RM;

  const { startIdx, endIdx } = view;
  const visCnt = endIdx - startIdx;
  if (visCnt <= 0 || candles.length === 0) return;

  const candleW = chartW / visCnt;
  const safeStart = Math.max(0, startIdx);
  const safeEnd = Math.min(endIdx, candles.length);

  const { pMin, pMax, pRange } = computeChartPriceBounds(
    candles,
    startIdx,
    endIdx,
    options.currentPriceOverride,
    options.scaleState?.priceOffset || 0,
    options.scaleState?.priceScaleRatio || 1.0
  );

  function priceToY(p: number): number { return chartH - ((p - pMin) / pRange * chartH); }

  const getPointX = (pt: { index: number; time?: number }) => {
    const idx = resolveDrawingPointIndex(pt, candles);
    return (idx - startIdx) * candleW + candleW / 2;
  };

  // 1. Draw Active In-Progress Rubber-Band Drawing
  if (options.activeDrawing) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, chartW, chartH); ctx.clip();
    const item = options.activeDrawing;
    const color = item.color || '#2563EB';
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = (item.lineWidth || 2) * dpr;

    if (item.points.length > 0) {
      const p1 = item.points[0];
      const x1 = getPointX(p1);
      const y1 = priceToY(p1.price);

      const applyPreviewDash = (style?: 'solid' | 'dashed' | 'dotted') => {
        if (style === 'dashed') ctx.setLineDash([6 * dpr, 4 * dpr]);
        else if (style === 'dotted') ctx.setLineDash([2 * dpr, 2 * dpr]);
        else ctx.setLineDash([]);
      };

      if (item.tool === 'HORIZONTAL') {
        applyPreviewDash(item.lineStyle);
        ctx.beginPath(); ctx.moveTo(0, y1); ctx.lineTo(chartW, y1); ctx.stroke();
      } else if (item.tool === 'HORIZONTAL_RAY') {
        applyPreviewDash(item.lineStyle);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(chartW, y1); ctx.stroke();
      } else if (item.tool === 'VERTICAL_LINE') {
        applyPreviewDash(item.lineStyle);
        ctx.beginPath(); ctx.moveTo(x1, 0); ctx.lineTo(x1, chartH); ctx.stroke();
      } else if (item.tool === 'CROSS_LINE') {
        applyPreviewDash(item.lineStyle);
        ctx.beginPath(); ctx.moveTo(0, y1); ctx.lineTo(chartW, y1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x1, 0); ctx.lineTo(x1, chartH); ctx.stroke();
      } else if (item.tool === 'PIVOT_POINTS') {
        ctx.setLineDash([4 * dpr, 3 * dpr]);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(chartW, y1); ctx.stroke();
        ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
      } else if (item.tool === 'BRUSH') {
        if (item.points.length > 1) {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          for (let k = 1; k < item.points.length; k++) {
            ctx.lineTo(getPointX(item.points[k]), priceToY(item.points[k].price));
          }
          ctx.stroke();
        }
      } else if (item.points.length >= 2) {
        const p2 = item.points[1];
        const x2 = getPointX(p2);
        const y2 = priceToY(p2.price);

        if (item.tool === 'TRENDLINE' || item.tool === 'CALLOUT') {
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'RAY') {
          const dx = x2 - x1, dy = y2 - y1;
          const len = Math.hypot(dx, dy);
          if (len > 0) {
            const factor = Math.max(chartW, chartH) * 3 / len;
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + dx * factor, y1 + dy * factor); ctx.stroke();
          }
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'EXTENDED_LINE') {
          const dx = x2 - x1, dy = y2 - y1;
          if (Math.abs(dx) > 0.001) {
            const slope = dy / dx;
            ctx.beginPath(); ctx.moveTo(0, y1 - x1 * slope); ctx.lineTo(chartW, y1 + (chartW - x1) * slope); ctx.stroke();
          } else {
            ctx.beginPath(); ctx.moveTo(x1, 0); ctx.lineTo(x1, chartH); ctx.stroke();
          }
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'FIB_CHANNEL') {
          if (item.points.length >= 3) {
            const p3 = item.points[2];
            const x3 = getPointX(p3), y3 = priceToY(p3.price);
            const yBaseAtX3 = Math.abs(x2 - x1) > 0.001 ? y1 + ((x3 - x1) / (x2 - x1)) * (y2 - y1) : y1;
            const baseDy = y3 - yBaseAtX3;
            const fibRatios = [0, 0.382, 0.5, 0.618, 1.0, 1.618];
            ctx.save();
            for (const r of fibRatios) {
              const off = baseDy * r;
              ctx.setLineDash(r === 0 || r === 1.0 ? [] : [3 * dpr, 3 * dpr]);
              ctx.beginPath(); ctx.moveTo(x1, y1 + off); ctx.lineTo(x2, y2 + off); ctx.stroke();
            }
            ctx.restore();
            ctx.beginPath(); ctx.arc(x3, y3, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          } else {
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          }
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'CHANNEL') {
          if (item.points.length >= 3) {
            const p3 = item.points[2];
            const x3 = getPointX(p3), y3 = priceToY(p3.price);
            const yBaseAtX3 = Math.abs(x2 - x1) > 0.001 ? y1 + ((x3 - x1) / (x2 - x1)) * (y2 - y1) : y1;
            const dyOffset = y3 - yBaseAtX3;
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(x1, y1 + dyOffset); ctx.lineTo(x2, y2 + dyOffset); ctx.stroke();
            ctx.beginPath(); ctx.arc(x3, y3, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          } else {
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          }
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'RECTANGLE') {
          const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
          const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
          ctx.fillStyle = item.color ? `${item.color}22` : 'rgba(37, 99, 235, 0.12)';
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeRect(rx, ry, rw, rh);
        } else if (item.tool === 'CIRCLE') {
          const r = Math.hypot(x2 - x1, y2 - y1);
          ctx.beginPath(); ctx.arc(x1, y1, r, 0, Math.PI * 2);
          ctx.fillStyle = item.color ? `${item.color}1A` : 'rgba(37, 99, 235, 0.10)';
          ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'INFO_LINE') {
          applyPreviewDash(item.lineStyle);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'DISJOINT_CHANNEL') {
          applyPreviewDash(item.lineStyle);
          if (item.points.length >= 3) {
            const p3 = item.points[2];
            const x3 = getPointX(p3), y3 = priceToY(p3.price);
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(x1, y1 + (y3 - y2)); ctx.lineTo(x3, y3); ctx.stroke();
            ctx.setLineDash([]);
            ctx.beginPath(); ctx.arc(x3, y3, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          } else {
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else if (item.tool === 'TREND_ANGLE') {
          applyPreviewDash(item.lineStyle);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.save();
          ctx.setLineDash([3 * dpr, 3 * dpr]);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y1); ctx.stroke();
          ctx.restore();
          const angle = Math.round(Math.atan2(-(y2 - y1), x2 - x1) * 180 / Math.PI);
          ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
          ctx.save();
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(x1 + 8 * dpr, y1 - 12 * dpr, 36 * dpr, 13 * dpr);
          ctx.fillStyle = '#22D3EE';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(`${angle}°`, x1 + 26 * dpr, y1 - 5.5 * dpr);
          ctx.restore();
          ctx.beginPath(); ctx.arc(x1, y1, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x2, y2, 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
        } else {
          applyPreviewDash(item.lineStyle);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    ctx.restore();
  }

  // 2. Draw Selected Drawing Anchor Rings & Selection Outline
  if (options.selectedDrawingId && options.drawings) {
    const sel = options.drawings.find(d => d.id === options.selectedDrawingId);
    if (sel && !sel.hidden && sel.points) {
      ctx.save();
      for (const pt of sel.points) {
        const px = getPointX(pt);
        const py = priceToY(pt.price);
        // Outer circular ring with TradingView blue border and white fill
        ctx.beginPath();
        ctx.arc(px, py, 6 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 2 * dpr;
        ctx.strokeStyle = '#2563EB';
        ctx.stroke();

        // Inner blue center dot
        ctx.beginPath();
        ctx.arc(px, py, 2 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = '#2563EB';
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 3. Draw Smart Magnet Snap Reticle
  const reticle = magnetReticle || options.magnetReticle;
  if (reticle) {
    const rx = reticle.x * dpr;
    const ry = reticle.y * dpr;
    ctx.save();
    ctx.beginPath();
    ctx.arc(rx, ry, 7.5 * dpr, 0, Math.PI * 2);
    ctx.strokeStyle = '#06B6D4';
    ctx.lineWidth = 1.8 * dpr;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(rx - 10 * dpr, ry); ctx.lineTo(rx + 10 * dpr, ry);
    ctx.moveTo(rx, ry - 10 * dpr); ctx.lineTo(rx, ry + 10 * dpr);
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.65)';
    ctx.lineWidth = 1 * dpr;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(rx, ry, 2.5 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = '#06B6D4';
    ctx.fill();

    const badgeText = `${reticle.type[0]} ${formatPrice(reticle.price)}`;
    ctx.font = `bold ${8 * dpr}px "JetBrains Mono",monospace`;
    const m = ctx.measureText(badgeText);
    const bw = m.width + 6 * dpr, bh = 13 * dpr;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(rx + 8 * dpr, ry - bh / 2, bw, bh);
    ctx.fillStyle = '#22D3EE';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, rx + 11 * dpr, ry);
    ctx.restore();
  }

  // 4. Draw Crosshair & Coordinate Badges (skip crosshair lines in clean Arrow pointer mode)
  if (crosshair) {
    const themeColors = getChartThemeColors();
    const cx = Math.max(0, Math.min(chartW, crosshair.x));
    const cy = Math.max(0, Math.min(H, crosshair.y));
    ctx.save();
    if (options.cursorMode !== 'arrow') {
      ctx.setLineDash([4 * dpr, 3 * dpr]);
      ctx.strokeStyle = themeColors.crosshairColor;
      ctx.lineWidth = 1 * dpr;
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(chartW, cy); ctx.stroke();
      ctx.setLineDash([]);
    }

    if (cy <= chartH) {
      if (options.cursorMode !== 'arrow') {
        ctx.beginPath();
        ctx.arc(cx, cy, 3 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = '#2563EB';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.2 * dpr;
        ctx.stroke();
      }

      const price = pMax - (cy / chartH) * pRange;
      const pTxt = formatPrice(price, options.symbol);
      ctx.font = `600 ${11.5 * dpr}px ${TV_FONT_STACK}`;
      const pMeas = ctx.measureText(pTxt);
      const pLW = Math.min(W - chartW, pMeas.width + 16 * dpr);
      const pLH = 20 * dpr;
      const pX = W - pLW;
      const clampedCy = Math.max(pLH / 2 + 2 * dpr, Math.min(chartH - pLH / 2 - 2 * dpr, cy));
      ctx.fillStyle = LABEL_BG;
      ctx.fillRect(pX, clampedCy - pLH / 2, pLW, pLH);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pTxt, pX + pLW / 2, clampedCy);
    }

    const firstMs = candles.length > 0 ? candles[0].openTime : 0;
    const lastMs = candles.length > 0 ? candles[candles.length - 1].openTime : 0;
    const avgDur = candles.length > 1 ? Math.abs(lastMs - firstMs) / (candles.length - 1) : 86400000;
    const tf = options.timeframe.toUpperCase();
    const isDailyOrHigher = ['1D','D','1W','W','1M','M'].includes(tf) || avgDur >= 20 * 3600000;

    const cidx = startIdx + Math.floor(cx / candleW);
    if (cidx >= 0 && cidx < candles.length) {
      const c = candles[cidx];
      const ts = c.openTime;
      const tStr = formatCrosshairTime(ts, isDailyOrHigher);
      ctx.font = `600 ${11 * dpr}px ${TV_FONT_STACK}`;
      const tMeas = ctx.measureText(tStr);
      const tLW = tMeas.width + 16 * dpr;
      const tLH = 22 * dpr;
      const tLX = Math.min(Math.max(0, cx - tLW / 2), chartW - tLW);
      ctx.fillStyle = LABEL_BG;
      ctx.fillRect(tLX, chartH + (BM - tLH) / 2, tLW, tLH);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tStr, tLX + tLW / 2, chartH + BM / 2);
    }
    ctx.restore();

    // ═════════════════════════════════════════════════════════════════════════
    // 5. INTERACTIVE SMC HUD (OB, Breaker, FVG, IFVG, BOS/CHoCH, Sweeps) & MAGNIFIER (120 FPS)
    // ═════════════════════════════════════════════════════════════════════════
    interface HoveredSmcInfo {
      type:
        | 'BULL_OB' | 'BEAR_OB'
        | 'BULL_BRK' | 'BEAR_BRK'
        | 'BULL_FVG' | 'BEAR_FVG'
        | 'BULL_IFVG' | 'BEAR_IFVG'
        | 'BULL_BREAK' | 'BEAR_BREAK'
        | 'BULL_SWEEP' | 'BEAR_SWEEP';
      title: string;
      topPrice: number;
      bottomPrice: number;
      midpointPrice: number;
      spread: number;
      spreadPct: number;
      volumeRatio?: number;
      status: string;
      badgeLabel: string;
      isMitigated: boolean;
      isInvalid?: boolean;
      validityNote?: string;
      extraLabel?: string;
      extraValue?: string;
      barTime?: number;
    }

    let hoveredOB: HoveredSmcInfo | null = null;

    // Check ALL SMC elements (OB, Breaker, FVG, IFVG, BOS/CHoCH, Liquidity Sweeps)
    const mi007WantsSmcOverlay = Boolean(options.showMi007 && options.mi007Config?.showSmc !== false);
    const standaloneSmcOverlay = options.smcConfig !== undefined
      ? Boolean(options.smcConfig?.enabled)
      : Boolean(options.showSmcOverlay);
    const isSmcOverlayVisible = standaloneSmcOverlay || mi007WantsSmcOverlay;
    const smcData = (options.showMi007 && options.mi007Data?.smc)
      ? options.mi007Data.smc
      : (options.smcData ?? null);
    if (isSmcOverlayVisible && smcData) {
      const overlaySmcCfg = options.smcConfig || DEFAULT_SMC_CONFIG;
      const allowBullObHover = overlaySmcCfg.showBullishOb === true;
      const allowBearObHover = overlaySmcCfg.showBearishOb === true;
      const allowBreakerHover = overlaySmcCfg.showBreakers === true;
      const candidateObs = (allowBullObHover || allowBearObHover)
        ? (smcData.orderBlocks || []).filter((ob) =>
            !ob.isBreaker &&
            ((ob.isBullish && allowBullObHover) || (!ob.isBullish && allowBearObHover)) &&
            (!ob.isMitigated || ob.mitigationState === 'INVALIDATED')
          )
        : [];
      const candidateBrks = allowBreakerHover
        ? (smcData.breakers || []).filter((brk) =>
            (!brk.isMitigated || brk.mitigationState === 'INVALIDATED') &&
            ((brk.isBullish && overlaySmcCfg.showBullishBreakers !== false) ||
              (!brk.isBullish && overlaySmcCfg.showBearishBreakers !== false))
          )
        : [];
      const allBlocks = [...candidateObs, ...candidateBrks];
      for (const ob of allBlocks) {
        if (ob.endIndex < startIdx || ob.startIndex > endIdx) continue;
        const lx = Math.max(0, ob.startIndex - startIdx) * candleW;
        const rx = ob.isMitigated || ob.mitigationState === 'INVALIDATED'
          ? Math.min(visCnt, ob.endIndex - startIdx) * candleW + candleW
          : chartW;
        const yT = priceToY(ob.topPrice);
        const yB = priceToY(ob.bottomPrice);
        const topY = Math.min(yT, yB);
        const botY = Math.max(yT, yB);

        if (cx >= lx - 8 * dpr && cx <= rx + 8 * dpr && cy >= topY - 8 * dpr && cy <= botY + 8 * dpr) {
          const midPrice = (ob.topPrice + ob.bottomPrice) / 2;
          const spread = Math.abs(ob.topPrice - ob.bottomPrice);
          const spreadPct = midPrice > 0 ? (spread / midPrice) * 100 : 0;
          const d = candles[ob.startIndex];
          const isClosedBeyond = ob.mitigationState === 'INVALIDATED';
          const missingGap = !ob.isBreaker && ob.hasFvgImbalance === false;
          const isInvalid = isClosedBeyond || missingGap;
          if (!ob.isBreaker && isInvalid && overlaySmcCfg.showInvalidObs !== true) continue;
          const badgeLabel = ob.isBreaker
            ? (isClosedBeyond ? 'INVALID BRK' : ob.isMitigated ? 'MITIGATED' : 'ACTIVE BRK')
            : (isInvalid ? 'INVALID OB' : ob.isMitigated ? 'MITIGATED' : 'VALID OB');
          const validityNote = ob.isBreaker
            ? (isClosedBeyond ? 'Invalidated by Close' : ob.isMitigated ? 'Tested Breaker' : 'Valid Breaker Flip')
            : (isClosedBeyond ? 'Invalid OB: Closed Beyond' : missingGap ? 'Invalid OB: No FVG Gap' : ob.isMitigated ? 'Mitigated (Tested)' : 'Valid OB (FVG Gap ✓)');
          hoveredOB = {
            type: ob.isBreaker
              ? (ob.isBullish ? 'BULL_BRK' : 'BEAR_BRK')
              : (ob.isBullish ? 'BULL_OB' : 'BEAR_OB'),
            title: ob.isBreaker
              ? (ob.isBullish ? '+BRK Bullish Breaker' : '-BRK Bearish Breaker')
              : (ob.isBullish ? 'Bullish Order Block (+OB)' : 'Bearish Order Block (-OB)'),
            topPrice: ob.topPrice,
            bottomPrice: ob.bottomPrice,
            midpointPrice: midPrice,
            spread,
            spreadPct,
            volumeRatio: ob.volumeRatio,
            status: validityNote,
            badgeLabel,
            isMitigated: ob.isMitigated,
            isInvalid,
            validityNote,
            barTime: d?.openTime,
          };
          break;
        }
      }

      // Check FVGs & Inverse FVGs (IFVG)
      if (!hoveredOB && smcData.fvgs && smcData.fvgs.length > 0) {
        const allowBullFvg = overlaySmcCfg.showBullishFvg === true;
        const allowBearFvg = overlaySmcCfg.showBearishFvg === true;
        const allowBullIfvg = overlaySmcCfg.showBullishIfvg === true;
        const allowBearIfvg = overlaySmcCfg.showBearishIfvg === true;
        for (const fvg of smcData.fvgs) {
          if (fvg.isInverse) {
            if (fvg.isBullish && !allowBullIfvg) continue;
            if (!fvg.isBullish && !allowBearIfvg) continue;
          } else {
            if (fvg.isBullish && !allowBullFvg) continue;
            if (!fvg.isBullish && !allowBearFvg) continue;
          }
          const isMit = fvg.isMitigated || fvg.isInvalidated;
          if (isMit) continue;
          if (fvg.endIndex < startIdx || fvg.startIndex > endIdx) continue;
          const lx = Math.max(0, fvg.startIndex - startIdx) * candleW;
          const rx = isMit
            ? Math.min(visCnt, fvg.endIndex - startIdx) * candleW + candleW
            : chartW;
          const yT = priceToY(fvg.topPrice);
          const yB = priceToY(fvg.bottomPrice);
          const topY = Math.min(yT, yB);
          const botY = Math.max(yT, yB);

          if (cx >= lx - 8 * dpr && cx <= rx + 8 * dpr && cy >= topY - 8 * dpr && cy <= botY + 8 * dpr) {
            const midPrice = fvg.cePrice || (fvg.topPrice + fvg.bottomPrice) / 2;
            const spread = Math.abs(fvg.topPrice - fvg.bottomPrice);
            const spreadPct = midPrice > 0 ? (spread / midPrice) * 100 : 0;
            const cPrev = candles[fvg.startIndex - 1];
            const cNext = candles[fvg.startIndex + 1];
            const wickOverlap = Boolean(
              cPrev && cNext && (fvg.isBullish ? cNext.low <= cPrev.high : cNext.high >= cPrev.low)
            );
            const isClosedThrough = Boolean(fvg.isInvalidated || fvg.state === 'INVALIDATED');
            const isInvalid = isClosedThrough || (!fvg.isInverse && wickOverlap);
            const badgeLabel = fvg.isInverse
              ? (isClosedThrough ? 'INVALID IFVG' : 'ACTIVE IFVG')
              : (isInvalid ? 'INVALID FVG' : fvg.isMitigated ? 'MITIGATED' : 'VALID FVG');
            const validityNote = fvg.isInverse
              ? (isClosedThrough ? 'Invalidated IFVG' : 'Active Inverse FVG')
              : (isClosedThrough ? 'Invalid FVG: Closed Through' : wickOverlap ? 'Invalid FVG: Wick Overlap' : fvg.isMitigated ? 'Mitigated / Filled' : 'Valid Wick Gap (3-Bar ✓)');
            hoveredOB = {
              type: fvg.isInverse
                ? (fvg.isBullish ? 'BULL_IFVG' : 'BEAR_IFVG')
                : (fvg.isBullish ? 'BULL_FVG' : 'BEAR_FVG'),
              title: fvg.isInverse
                ? (fvg.isBullish ? 'Bullish Inverse FVG (+IFVG)' : 'Bearish Inverse FVG (-IFVG)')
                : (fvg.isBullish ? 'Bullish Fair Value Gap (+FVG)' : 'Bearish Fair Value Gap (-FVG)'),
              topPrice: fvg.topPrice,
              bottomPrice: fvg.bottomPrice,
              midpointPrice: midPrice,
              spread,
              spreadPct,
              status: validityNote,
              badgeLabel,
              isMitigated: Boolean(fvg.isMitigated),
              isInvalid,
              validityNote,
              barTime: candles[fvg.startIndex]?.openTime,
            };
            break;
          }
        }
      }

      // Check Structure Breaks (BOS / CHoCH)
      if (!hoveredOB && smcData.structureBreaks && (overlaySmcCfg.showBos || overlaySmcCfg.showChoch)) {
        for (const sb of smcData.structureBreaks) {
          if (sb.breakType === 'BOS' && !overlaySmcCfg.showBos) continue;
          if (sb.breakType !== 'BOS' && !overlaySmcCfg.showChoch) continue;
          if (sb.candleIndex < startIdx || sb.swingIndex > endIdx) continue;
          const x1 = Math.max(0, (sb.swingIndex - startIdx) * candleW + candleW / 2);
          const x2 = Math.min(chartW, (sb.candleIndex - startIdx) * candleW + candleW / 2);
          const y = priceToY(sb.price);
          if (cx >= Math.min(x1, x2) - 10 * dpr && cx <= Math.max(x1, x2) + 10 * dpr && Math.abs(cy - y) <= 10 * dpr) {
            const prot = sb.protectedSwingPrice ?? sb.price;
            const spread = Math.abs(sb.price - prot);
            hoveredOB = {
              type: sb.isBullish ? 'BULL_BREAK' : 'BEAR_BREAK',
              title: sb.breakType === 'CHoCH'
                ? (sb.isBullish ? 'Bullish CHoCH ↑ (Reversal)' : 'Bearish CHoCH ↓ (Reversal)')
                : (sb.isBullish ? 'Bullish BOS ↑ (Continuation)' : 'Bearish BOS ↓ (Continuation)'),
              topPrice: Math.max(sb.price, prot),
              bottomPrice: Math.min(sb.price, prot),
              midpointPrice: sb.price,
              spread,
              spreadPct: sb.price > 0 ? (spread / sb.price) * 100 : 0,
              status: 'Confirmed Candle Close',
              badgeLabel: sb.breakType === 'CHoCH' ? 'CHoCH' : 'BOS',
              isMitigated: false,
              isInvalid: false,
              validityNote: 'Confirmed Close Break ✓',
              extraLabel: 'BREAK LEVEL:',
              extraValue: `₹ ${formatPrice(sb.price, options.symbol)}`,
              barTime: sb.time,
            };
            break;
          }
        }
      }

      // Check Liquidity Sweeps (BSL / SSL)
      if (!hoveredOB && smcData.sweeps && overlaySmcCfg.showSweeps === true) {
        for (const sw of smcData.sweeps) {
          if (sw.candleIndex < startIdx || sw.candleIndex > endIdx) continue;
          const sx = (sw.candleIndex - startIdx) * candleW + candleW / 2;
          const sy = priceToY(sw.price);
          if (Math.abs(cx - sx) <= 18 * dpr && Math.abs(cy - sy) <= 18 * dpr) {
            const lvl = sw.sweptLevelPrice ?? sw.price;
            const spread = Math.abs(sw.price - lvl);
            hoveredOB = {
              type: sw.isHighSweep ? 'BEAR_SWEEP' : 'BULL_SWEEP',
              title: sw.isHighSweep ? 'Buy-Side Liquidity Sweep (BSL)' : 'Sell-Side Liquidity Sweep (SSL)',
              topPrice: Math.max(sw.price, lvl),
              bottomPrice: Math.min(sw.price, lvl),
              midpointPrice: lvl,
              spread,
              spreadPct: lvl > 0 ? (spread / lvl) * 100 : 0,
              status: sw.isHighSweep ? 'Stop Hunt Above High' : 'Stop Hunt Below Low',
              badgeLabel: sw.isHighSweep ? 'BSL SWEEP' : 'SSL SWEEP',
              isMitigated: false,
              isInvalid: false,
              validityNote: sw.isHighSweep ? 'Bearish Reversal Liquidity ✓' : 'Bullish Reversal Liquidity ✓',
              extraLabel: 'SWEPT LEVEL:',
              extraValue: `₹ ${formatPrice(lvl, options.symbol)}`,
              barTime: candles[sw.candleIndex]?.openTime,
            };
            break;
          }
        }
      }
    }

    const isOrderFlowActive = Boolean(
      (options.showOrderFlow || options.orderFlowConfig?.enabled)
    );
    const isSmcActive = Boolean(
      (options.showSmcOverlay || options.smcConfig?.enabled)
    );
    const isCursorOnChart = cx >= 0 && cx <= chartW && cy >= 0 && cy <= chartH;

    const isMagnifierEnabled = Boolean(options.showMagnifier);
    const shouldShowMagnifier = isMagnifierEnabled && isCursorOnChart;

    const isOrderFlowHover = isOrderFlowActive && isCursorOnChart;

    if (shouldShowMagnifier && cy <= chartH) {
      const lensRadius = isOrderFlowHover ? Math.round(117 * dpr) : Math.round(98 * dpr);
      const zoom = isOrderFlowHover ? 2.5 : 2.25;

      // Position lens centered on cursor so it moves freely all the way to every edge (up/down/left/right)
      const lensX = Math.max(2 * dpr, Math.min(chartW - 2 * dpr, cx));
      const lensY = Math.max(2 * dpr, Math.min(chartH - 2 * dpr, cy));

      const isDarkGlass = getChartThemeColors().isDark;

      ctx.save();

      // Subtle optical glass drop shadow (no colored bezel)
      ctx.shadowColor = isDarkGlass ? 'rgba(0, 0, 0, 0.55)' : 'rgba(15, 23, 42, 0.24)';
      ctx.shadowBlur = 18 * dpr;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 5 * dpr;
      ctx.beginPath();
      ctx.arc(lensX, lensY, lensRadius, 0, Math.PI * 2);
      ctx.fillStyle = isDarkGlass ? '#0F172A' : '#FFFFFF';
      ctx.fill();
      ctx.restore();

      // Optical Magnification from mainCanvas
      ctx.save();
      ctx.beginPath();
      ctx.arc(lensX, lensY, lensRadius, 0, Math.PI * 2);
      ctx.clip();

      if (options.mainCanvas) {
        ctx.fillStyle = getChartThemeColors().isDark ? '#0F172A' : '#FFFFFF';
        ctx.fillRect(lensX - lensRadius, lensY - lensRadius, lensRadius * 2, lensRadius * 2);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const sDim = (lensRadius * 2) / zoom;
        const rawSx = cx - sDim / 2;
        const rawSy = cy - sDim / 2;
        const srcX = Math.max(0, rawSx);
        const srcY = Math.max(0, rawSy);
        const srcR = Math.min(options.mainCanvas.width, rawSx + sDim);
        const srcB = Math.min(options.mainCanvas.height, rawSy + sDim);
        const srcW = srcR - srcX;
        const srcH = srcB - srcY;
        if (srcW > 0 && srcH > 0) {
          const dstX = (lensX - lensRadius) + (srcX - rawSx) * zoom;
          const dstY = (lensY - lensRadius) + (srcY - rawSy) * zoom;
          ctx.drawImage(
            options.mainCanvas,
            srcX, srcY, srcW, srcH,
            dstX, dstY, srcW * zoom, srcH * zoom
          );
        }
      } else {
        const bgGrad = ctx.createRadialGradient(lensX, lensY, 0, lensX, lensY, lensRadius);
        bgGrad.addColorStop(0, '#1E293B');
        bgGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(lensX - lensRadius, lensY - lensRadius, lensRadius * 2, lensRadius * 2);
      }

      // ── High-Contrast Vector Footprint Overlay Inside Loupe ─────────────
      if (isOrderFlowHover && options.orderFlowData && options.orderFlowData.footprints.length > 0) {
        const ofData = options.orderFlowData;
        const tickSize = ofData.tickSizeUsed || 1.0;
        const minChartX = cx - lensRadius / zoom;
        const maxChartX = cx + lensRadius / zoom;
        const cStart = Math.max(0, startIdx + Math.floor(minChartX / candleW));
        const cEnd = Math.min(candles.length - 1, startIdx + Math.ceil(maxChartX / candleW));

        for (let ci = cStart; ci <= cEnd; ci++) {
          const fp = ofData.footprints[ci] || ofData.footprints.find(f => f.candleIndex === ci);
          if (!fp || !fp.sortedLevels || fp.sortedLevels.length === 0) continue;

          const candleCenterX = (ci - startIdx) * candleW + candleW / 2;
          const mMidX = lensX + (candleCenterX - cx) * zoom;
          const mCandleW = Math.max(54 * dpr, (candleW - 2 * dpr) * zoom);
          const mHalfW = mCandleW / 2;
          const mBarLeft = mMidX - mHalfW;

          for (let li = 0; li < fp.sortedLevels.length; li++) {
            const lvl = fp.sortedLevels[li];
            const lvlY = priceToY(lvl.price);
            const mLvlY = lensY + (lvlY - cy) * zoom;

            // Clip levels outside lens vertically
            if (mLvlY < lensY - lensRadius - 10 * dpr || mLvlY > lensY + lensRadius + 10 * dpr) continue;

            const topY = priceToY(lvl.price + tickSize / 2);
            const botY = priceToY(lvl.price - tickSize / 2);
            const rawH = Math.abs(botY - topY);
            const mCellH = Math.max(14 * dpr, rawH * zoom);
            const mCellY = mLvlY - mCellH / 2;

            // Row background pill
            if (lvl.isPoc) {
              ctx.fillStyle = 'rgba(245, 158, 11, 0.42)';
              ctx.fillRect(mBarLeft, mCellY, mCandleW, mCellH);
              ctx.strokeStyle = '#F59E0B';
              ctx.lineWidth = 1.2 * dpr;
              ctx.strokeRect(mBarLeft, mCellY, mCandleW, mCellH);
            } else if (lvl.hasBuyImbalance) {
              ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
              ctx.fillRect(mBarLeft, mCellY, mHalfW, mCellH);
              ctx.fillStyle = 'rgba(16, 185, 129, 0.50)';
              ctx.fillRect(mMidX, mCellY, mHalfW, mCellH);
            } else if (lvl.hasSellImbalance) {
              ctx.fillStyle = 'rgba(239, 68, 68, 0.50)';
              ctx.fillRect(mBarLeft, mCellY, mHalfW, mCellH);
              ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
              ctx.fillRect(mMidX, mCellY, mHalfW, mCellH);
            } else {
              ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
              ctx.fillRect(mBarLeft, mCellY, mCandleW, mCellH);
            }

            // Cell border divider
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
            ctx.lineWidth = 0.6 * dpr;
            ctx.strokeRect(mBarLeft, mCellY, mCandleW, mCellH);

            // Center vertical divider
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
            ctx.beginPath();
            ctx.moveTo(mMidX, mCellY);
            ctx.lineTo(mMidX, mCellY + mCellH);
            ctx.stroke();

            // Font for bid/ask
            const fontPx = Math.max(8.5 * dpr, Math.min(10.5 * dpr, mCellH * 0.70));
            ctx.font = `bold ${fontPx}px "JetBrains Mono", monospace`;
            ctx.textBaseline = 'middle';

            // Bid text (left side)
            ctx.textAlign = 'right';
            ctx.fillStyle = lvl.hasSellImbalance ? '#FF6B6B' : '#FCA5A5';
            ctx.fillText(formatVol(lvl.bidVolume), mMidX - 4 * dpr, mLvlY);

            // Ask text (right side)
            ctx.textAlign = 'left';
            ctx.fillStyle = lvl.hasBuyImbalance ? '#34D399' : '#86EFAC';
            ctx.fillText(formatVol(lvl.askVolume), mMidX + 4 * dpr, mLvlY);
          }

          // Delta header pill at candle top
          const mHighY = lensY + (priceToY(fp.high) - cy) * zoom;
          if (mHighY >= lensY - lensRadius + 8 * dpr && mHighY <= lensY + lensRadius - 8 * dpr) {
            const isPos = fp.totalDelta >= 0;
            const deltaStr = `Δ ${isPos ? '+' : ''}${formatVol(fp.totalDelta)}`;
            ctx.font = `bold ${8.5 * dpr}px "JetBrains Mono", monospace`;
            const mText = ctx.measureText(deltaStr);
            const pillW = mText.width + 8 * dpr;
            const pillH = 13 * dpr;
            ctx.fillStyle = isPos ? 'rgba(16, 185, 129, 0.92)' : 'rgba(239, 68, 68, 0.92)';
            ctx.fillRect(mMidX - pillW / 2, mHighY - pillH - 2 * dpr, pillW, pillH);
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(deltaStr, mMidX, mHighY - pillH / 2 - 2 * dpr);
          }
        }
      }

      // Convex Glass Gradient Overlay (subtle optical glass curvature)
      const glassGrad = ctx.createRadialGradient(lensX, lensY, 0, lensX, lensY, lensRadius);
      glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.03)');
      glassGrad.addColorStop(0.82, 'rgba(255, 255, 255, 0.01)');
      glassGrad.addColorStop(1, isDarkGlass ? 'rgba(0, 0, 0, 0.24)' : 'rgba(15, 23, 42, 0.14)');
      ctx.fillStyle = glassGrad;
      ctx.fillRect(lensX - lensRadius, lensY - lensRadius, lensRadius * 2, lensRadius * 2);

      // Glass specular reflection highlight (upper reflection crescent arc)
      ctx.beginPath();
      ctx.ellipse(lensX, lensY - lensRadius * 0.45, lensRadius * 0.62, lensRadius * 0.22, 0, Math.PI, 0);
      ctx.fillStyle = isDarkGlass ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.22)';
      ctx.fill();

      // Precision Reticle / Crosshair inside the lens (neutral glass tone)
      ctx.strokeStyle = isDarkGlass ? 'rgba(226, 232, 240, 0.55)' : 'rgba(71, 85, 105, 0.50)';
      ctx.lineWidth = 1 * dpr;
      ctx.setLineDash([3 * dpr, 3 * dpr]);
      ctx.beginPath();
      ctx.moveTo(lensX - 24 * dpr, lensY); ctx.lineTo(lensX + 24 * dpr, lensY);
      ctx.moveTo(lensX, lensY - 24 * dpr); ctx.lineTo(lensX, lensY + 24 * dpr);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(lensX, lensY, 3.5 * dpr, 0, Math.PI * 2);
      ctx.strokeStyle = isDarkGlass ? 'rgba(226, 232, 240, 0.75)' : 'rgba(51, 65, 85, 0.65)';
      ctx.lineWidth = 1.1 * dpr;
      ctx.stroke();

      ctx.restore();

      // Hairline pure glass edge (no blue bezel ring)
      ctx.save();
      ctx.strokeStyle = isDarkGlass ? 'rgba(226, 232, 240, 0.24)' : 'rgba(100, 116, 139, 0.30)';
      ctx.lineWidth = 1 * dpr;
      ctx.beginPath();
      ctx.arc(lensX, lensY, lensRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Loupe Badge Tag (clean monochrome glass pill)
      const zoomPill = isOrderFlowHover
          ? '🔍 2.5× ORDER FLOW'
          : '🔍 2.25× LOUPE';
      ctx.font = `bold ${8 * dpr}px "JetBrains Mono", monospace`;
      const zm = ctx.measureText(zoomPill);
      const zpw = zm.width + 10 * dpr;
      const zph = 14 * dpr;
      const zpx = lensX - zpw / 2;
      const zpy = lensY + lensRadius - zph / 2;
      ctx.fillStyle = isDarkGlass ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.92)';
      ctx.fillRect(zpx, zpy, zpw, zph);
      ctx.strokeStyle = isDarkGlass ? 'rgba(226, 232, 240, 0.25)' : 'rgba(100, 116, 139, 0.32)';
      ctx.lineWidth = 1 * dpr;
      ctx.strokeRect(zpx, zpy, zpw, zph);
      ctx.fillStyle = isDarkGlass ? '#E2E8F0' : '#334155';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(zoomPill, lensX, zpy + zph / 2);
      ctx.restore();

      // ── Magnified Numbers HUD Card (All SMC Elements + Valid/Invalid OB & FVG Status) ──
      if (hoveredOB) {
        ctx.save();
        const cardW = 248 * dpr;
        const cardH = 128 * dpr;

        // Position HUD card to the right or flip to the left, keeping it well above bottom edge / volume pane
        let cardX = lensX + lensRadius + 14 * dpr;
        if (cardX + cardW > chartW - 10 * dpr) {
          cardX = lensX - lensRadius - cardW - 14 * dpr;
        }
        if (cardX < 10 * dpr) cardX = 10 * dpr;
        const hudBottomLimit = Math.max(14 * dpr, chartH - cardH - 42 * dpr);
        const cardY = Math.max(14 * dpr, Math.min(hudBottomLimit, lensY - cardH / 2));

        // Card Drop Shadow & Background
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 16 * dpr;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 4 * dpr;

        const isBull = hoveredOB.type.includes('BULL');
        const isInvalid = Boolean(hoveredOB.isInvalid);
        const accentCol = isInvalid ? '#EF4444' : (isBull ? '#10B981' : '#EF4444');
        const accentBg = isInvalid ? 'rgba(239, 68, 68, 0.22)' : (isBull ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)');

        ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(cardX, cardY, cardW, cardH, 8 * dpr);
        } else {
          ctx.rect(cardX, cardY, cardW, cardH);
        }
        ctx.fill();
        ctx.restore();

        // Card Border with Accent
        ctx.save();
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 1.2 * dpr;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(cardX, cardY, cardW, cardH, 8 * dpr);
        } else {
          ctx.rect(cardX, cardY, cardW, cardH);
        }
        ctx.stroke();

        // Card Header
        ctx.fillStyle = accentBg;
        ctx.fillRect(cardX + 1, cardY + 1, cardW - 2, 24 * dpr);

        ctx.font = `bold ${8.5 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillStyle = accentCol;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`● ${hoveredOB.title}`, cardX + 9 * dpr, cardY + 12 * dpr);

        // Status Badge at top right (VALID OB / INVALID OB / VALID FVG / INVALID FVG / MITIGATED / BOS / CHoCH / SWEEP)
        const statLabel = hoveredOB.badgeLabel || (isInvalid ? 'INVALID' : hoveredOB.isMitigated ? 'MITIGATED' : 'ACTIVE');
        ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono", monospace`;
        const stm = ctx.measureText(statLabel);
        const sbw = stm.width + 8 * dpr;
        const sbh = 13 * dpr;
        const sbx = cardX + cardW - sbw - 8 * dpr;
        const sby = cardY + 5.5 * dpr;
        ctx.fillStyle = isInvalid
          ? 'rgba(239, 68, 68, 0.30)'
          : hoveredOB.isMitigated
          ? 'rgba(245, 158, 11, 0.25)'
          : 'rgba(16, 185, 129, 0.25)';
        ctx.fillRect(sbx, sby, sbw, sbh);
        ctx.fillStyle = isInvalid ? '#FCA5A5' : hoveredOB.isMitigated ? '#FBBF24' : '#34D399';
        ctx.textAlign = 'center';
        ctx.fillText(statLabel, sbx + sbw / 2, sby + sbh / 2);

        // Card Grid Rows
        const rowY0 = cardY + 38 * dpr;
        const rowSpacing = 17.5 * dpr;

        const drawMetricRow = (label: string, value: string, valCol: string, rowIdx: number) => {
          const ry = rowY0 + rowIdx * rowSpacing;
          ctx.font = `600 ${8.5 * dpr}px "JetBrains Mono", monospace`;
          ctx.fillStyle = '#94A3B8';
          ctx.textAlign = 'left';
          ctx.fillText(label, cardX + 10 * dpr, ry);

          ctx.font = `bold ${10 * dpr}px "JetBrains Mono", monospace`;
          ctx.fillStyle = valCol;
          ctx.textAlign = 'right';
          ctx.fillText(value, cardX + cardW - 10 * dpr, ry);
        };

        drawMetricRow('TOP PRICE:', `₹ ${formatPrice(hoveredOB.topPrice, options.symbol)}`, isBull ? '#34D399' : '#F87171', 0);
        drawMetricRow('BOTTOM PRICE:', `₹ ${formatPrice(hoveredOB.bottomPrice, options.symbol)}`, isBull ? '#6EE7B7' : '#FCA5A5', 1);
        drawMetricRow(
          hoveredOB.extraLabel || '50% MT / CE:',
          hoveredOB.extraValue || `₹ ${formatPrice(hoveredOB.midpointPrice, options.symbol)}`,
          '#FBBF24',
          2
        );
        drawMetricRow('ZONE SPREAD:', `${formatPrice(hoveredOB.spread, options.symbol)} pts (${hoveredOB.spreadPct.toFixed(2)}%)`, '#38BDF8', 3);
        drawMetricRow(
          'VALIDATION:',
          hoveredOB.validityNote || hoveredOB.status,
          isInvalid ? '#F87171' : hoveredOB.isMitigated ? '#FBBF24' : '#34D399',
          4
        );

        ctx.restore();
      } else if (isOrderFlowHover) {
        ctx.save();
        const candleIndex = startIdx + Math.floor(cx / candleW);
        const hoveredCandle = (candleIndex >= 0 && candleIndex < candles.length) ? candles[candleIndex] : null;
        let hoveredFp = options.orderFlowData?.footprints ? (options.orderFlowData.footprints[candleIndex] || null) : null;
        if (!hoveredFp && options.orderFlowData?.footprints) {
          hoveredFp = options.orderFlowData.footprints.find(f => f.candleIndex === candleIndex) || null;
        }
        const cursorPrice = pMin + Math.max(0, Math.min(1, (chartH - cy) / chartH)) * pRange;

        let closestLvl: import('./orderflow/types').PriceLevelFootprint | null = null;
        if (hoveredFp?.sortedLevels && hoveredFp.sortedLevels.length > 0) {
          let minD = Infinity;
          for (const lvl of hoveredFp.sortedLevels) {
            const d = Math.abs(lvl.price - cursorPrice);
            if (d < minD) {
              minD = d;
              closestLvl = lvl;
            }
          }
        }

        const cardW = 250 * dpr;
        const cardH = 132 * dpr;

        // Position HUD card to the right or flip to the left
        let cardX = lensX + lensRadius + 14 * dpr;
        if (cardX + cardW > chartW - 10 * dpr) {
          cardX = lensX - lensRadius - cardW - 14 * dpr;
        }
        if (cardX < 10 * dpr) cardX = 10 * dpr;
        const hudBottomLimitFp = Math.max(14 * dpr, chartH - cardH - 42 * dpr);
        const cardY = Math.max(14 * dpr, Math.min(hudBottomLimitFp, lensY - cardH / 2));

        const isPositiveDelta = hoveredFp
          ? hoveredFp.totalDelta >= 0
          : (hoveredCandle ? hoveredCandle.close >= hoveredCandle.open : true);
        const accentCol = isPositiveDelta ? '#10B981' : '#EF4444';
        const accentBg = isPositiveDelta ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)';

        // Card Drop Shadow & Background
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 16 * dpr;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 4 * dpr;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(cardX, cardY, cardW, cardH, 8 * dpr);
        } else {
          ctx.rect(cardX, cardY, cardW, cardH);
        }
        ctx.fill();
        ctx.restore();

        // Card Border with Accent
        ctx.save();
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 1.2 * dpr;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(cardX, cardY, cardW, cardH, 8 * dpr);
        } else {
          ctx.rect(cardX, cardY, cardW, cardH);
        }
        ctx.stroke();

        // Card Header Bar
        ctx.fillStyle = accentBg;
        ctx.fillRect(cardX + 1, cardY + 1, cardW - 2, 24 * dpr);

        ctx.font = `bold ${9 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillStyle = accentCol;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('● ORDER FLOW FOOTPRINT', cardX + 10 * dpr, cardY + 12 * dpr);

        // Delta Badge at top right
        const deltaVal = hoveredFp?.totalDelta ?? 0;
        const deltaLabel = `DELTA: ${deltaVal >= 0 ? '+' : ''}${deltaVal.toLocaleString()}`;
        ctx.font = `bold ${7.5 * dpr}px "JetBrains Mono", monospace`;
        const dtm = ctx.measureText(deltaLabel);
        const dbw = dtm.width + 8 * dpr;
        const dbh = 13 * dpr;
        const dbx = cardX + cardW - dbw - 8 * dpr;
        const dby = cardY + 5.5 * dpr;
        ctx.fillStyle = deltaVal >= 0 ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)';
        ctx.fillRect(dbx, dby, dbw, dbh);
        ctx.fillStyle = deltaVal >= 0 ? '#34D399' : '#F87171';
        ctx.textAlign = 'center';
        ctx.fillText(deltaLabel, dbx + dbw / 2, dby + dbh / 2);

        // Metric Rows
        const rowY0 = cardY + 38 * dpr;
        const rowSpacing = 17 * dpr;

        const drawOfRow = (label: string, value: string, valCol: string, rowIdx: number) => {
          const ry = rowY0 + rowIdx * rowSpacing;
          ctx.font = `600 ${8.5 * dpr}px "JetBrains Mono", monospace`;
          ctx.fillStyle = '#94A3B8';
          ctx.textAlign = 'left';
          ctx.fillText(label, cardX + 10 * dpr, ry);

          ctx.font = `bold ${10 * dpr}px "JetBrains Mono", monospace`;
          ctx.fillStyle = valCol;
          ctx.textAlign = 'right';
          ctx.fillText(value, cardX + cardW - 10 * dpr, ry);
        };

        const tickPrice = closestLvl ? closestLvl.price : cursorPrice;
        drawOfRow('HOVERED LEVEL:', `₹ ${formatPrice(tickPrice)}`, '#38BDF8', 0);

        if (closestLvl) {
          drawOfRow('BID × ASK VOL:', `${closestLvl.bidVolume.toLocaleString()} × ${closestLvl.askVolume.toLocaleString()}`, '#E2E8F0', 1);
          const lvlDeltaStr = `${closestLvl.delta >= 0 ? '+' : ''}${closestLvl.delta.toLocaleString()}`;
          drawOfRow('LEVEL DELTA:', lvlDeltaStr, closestLvl.delta >= 0 ? '#34D399' : '#F87171', 2);
        } else if (hoveredCandle) {
          drawOfRow('CANDLE CLOSE:', `₹ ${formatPrice(hoveredCandle.close)}`, isPositiveDelta ? '#34D399' : '#F87171', 1);
          drawOfRow('VOLUME:', `${hoveredCandle.volume.toLocaleString()} shares`, '#E2E8F0', 2);
        }

        if (hoveredFp) {
          drawOfRow('POC PRICE:', `₹ ${formatPrice(hoveredFp.pocPrice)}`, '#FBBF24', 3);
          let dynLabel = 'Standard Order Flow';
          let dynCol = '#94A3B8';
          if (closestLvl?.hasBuyImbalance) {
            dynLabel = `BUY IMBALANCE (${closestLvl.imbalanceRatio.toFixed(1)}×)`;
            dynCol = '#34D399';
          } else if (closestLvl?.hasSellImbalance) {
            dynLabel = `SELL IMBALANCE (${closestLvl.imbalanceRatio.toFixed(1)}×)`;
            dynCol = '#F87171';
          } else if (hoveredFp.absorption) {
            dynLabel = `${hoveredFp.absorption.isBullish ? 'BULL' : 'BEAR'} ABSORPTION`;
            dynCol = '#FBBF24';
          } else if (closestLvl?.isPoc) {
            dynLabel = 'POINT OF CONTROL (POC)';
            dynCol = '#FBBF24';
          } else if (hoveredFp.cumDelta) {
            dynLabel = `CVD: ${hoveredFp.cumDelta >= 0 ? '+' : ''}${hoveredFp.cumDelta.toLocaleString()}`;
            dynCol = hoveredFp.cumDelta >= 0 ? '#34D399' : '#F87171';
          }
          drawOfRow('FLOW STATUS:', dynLabel, dynCol, 4);
        } else {
          drawOfRow('FLOW STATUS:', 'Analyzing Flow...', '#94A3B8', 3);
        }

        ctx.restore();
      }
    }
  }
}
