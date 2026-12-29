// ═══════════════════════════════════════════════════════════════════════════
// MI-007 CANONICAL STRATEGY RULES (SHARED BY CHART ENGINE & BACKTESTER)
// ═══════════════════════════════════════════════════════════════════════════
// Single source of truth for eligibility filters, chop/volatility gates,
// stop-width ATR caps, anti-chasing guards, minimum score, and TP1 partial
// exit / breakeven parameters so Chart (mi007Engine.ts) and Backtester
// (mi007Backtest.ts) never diverge.

import { Candle } from '../types';

export interface Mi007StrategyRulesConfig {
  /** Minimum MI-007 confluence score for chart tradeable gate (locked spec: >= 60). */
  minScore: number;
  /** Default minimum MI-007 confluence score for institutional backtest runs (Tier 2A: >= 74). */
  defaultBacktestMinScore: number;
  /** Ultra-selective MI-007 confluence score preset (Tier 3: >= 82, requires institutional catalyst). */
  ultraSelectiveMinScore: number;
  /** Minimum standalone SMC setup qualityScore for backtest execution (default: 78). */
  minSmcQuality: number;
  /** Minimum Risk-to-Reward ratio required for execution (locked spec: >= 2.0). */
  minRiskReward: number;
  /** Causal MTF non-opposition gate: block entries strictly opposing HTF bias. */
  mtfNonOpposition: boolean;
  /** Positive Dual-HTF alignment: require both internal HTF and resampled MTF bias to confirm direction. */
  requireDualHtfAlignment: boolean;
  /** Causal chop filter: minimum 20-bar directional efficiency (locked spec: 0.18). */
  minEfficiency20: number;
  /** Lookback bars for directional efficiency calculation. */
  efficiencyLookback: number;
  /** Causal extreme-volatility blow-off cap: max ATR / 60-bar avg ATR ratio. */
  maxAtrRatio: number;
  /** Lookback bars for rolling average ATR baseline. */
  atrRatioLookback: number;
  /** Structural minimum stop-loss clamp in ATR multiples (chart engine). */
  minStopAtr: number;
  /** Minimum stop-loss distance in ATR multiples for backtester fill protection. */
  atrStopFloor: number;
  /** Maximum structural stop-loss distance in ATR multiples (shared cap). */
  maxStopAtr: number;
  /** Anti-chasing guard: max ATR distance entry may sit past current close in trade direction. */
  chasingAtrTolerance: number;
  /** Max ATR distance entry may sit from current close before considered stale. */
  maxEntryDistanceAtr: number;
  /** Max percentage distance entry may sit from current close before considered stale. */
  maxEntryDistancePct: number;
  /** Institutional TP1 scaling: bank tp1PartialPct at tp1RR and trail remainder to fee-covered breakeven. */
  enableTp1Breakeven: boolean;
  /** First partial take-profit R-multiple when enableTp1Breakeven is true. */
  tp1RR: number;
  /** Fraction of position scaled out at TP1 when enableTp1Breakeven is true. */
  tp1PartialPct: number;
  /** Fee-covered breakeven offset in R multiples locked on the remaining runner after TP1 hits. */
  tp1BreakevenOffsetR: number;
  /** Cost-aware stop floor multiple of round-trip cost rate. */
  costStopFloorMult: number;
  /** SMA period for causal medium-term trend-alignment check. */
  smaTrendPeriod: number;
  /** SMA period for causal Stage-2 / Stage-4 macro regime check. */
  smaMacroPeriod: number;
}

export const MI007_STRATEGY_RULES: Readonly<Mi007StrategyRulesConfig> = Object.freeze({
  minScore: 60,
  defaultBacktestMinScore: 74,
  ultraSelectiveMinScore: 82,
  minSmcQuality: 78,
  minRiskReward: 2.0,
  mtfNonOpposition: true,
  requireDualHtfAlignment: true,
  minEfficiency20: 0.18,
  efficiencyLookback: 20,
  maxAtrRatio: 1.35,
  atrRatioLookback: 60,
  minStopAtr: 0.65,
  atrStopFloor: 1.0,
  maxStopAtr: 2.2,
  chasingAtrTolerance: 0.10,
  maxEntryDistanceAtr: 4.5,
  maxEntryDistancePct: 0.12,
  enableTp1Breakeven: true,
  tp1RR: 0.65,
  tp1PartialPct: 0.60,
  tp1BreakevenOffsetR: 0.08,
  costStopFloorMult: 5.5,
  smaTrendPeriod: 50,
  smaMacroPeriod: 150,
});

export type CanonicalBias = 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'RANGE';

/**
 * Causal directional efficiency over `lookback` closed bars ending at `idx`:
 * |close[idx] - close[idx - lookback]| / sum(|close[k] - close[k-1]|).
 * Returns 1 when insufficient history exists (< lookback bars).
 */
export function computeEfficiency20(
  candles: Candle[],
  idx: number,
  lookback: number = MI007_STRATEGY_RULES.efficiencyLookback
): number {
  if (idx < lookback || idx >= candles.length) return 1;
  const netMove = Math.abs(candles[idx].close - candles[idx - lookback].close);
  let pathLen = 0;
  for (let k = idx - lookback + 1; k <= idx; k++) {
    pathLen += Math.abs(candles[k].close - candles[k - 1].close);
  }
  return pathLen > 0 ? netMove / pathLen : 0;
}

/**
 * Causal ATR blow-off ratio at `idx`: atr[idx] / avg(atr[idx - lookback .. idx]).
 */
export function computeAtrRatio(
  atrSeries: number[],
  idx: number,
  fallbackAtr: number,
  lookback: number = MI007_STRATEGY_RULES.atrRatioLookback
): number {
  const currentAtr = atrSeries[idx] > 0 ? atrSeries[idx] : fallbackAtr;
  if (currentAtr <= 0) return 1;
  const start = Math.max(0, idx - lookback);
  let sum = 0;
  let count = 0;
  for (let k = start; k <= idx && k < atrSeries.length; k++) {
    const v = atrSeries[k];
    if (v > 0) {
      sum += v;
      count++;
    }
  }
  const avgAtr = count > 0 ? sum / count : currentAtr;
  return avgAtr > 0 ? currentAtr / avgAtr : 1;
}

/**
 * Shared chop & extreme-volatility gate used identically by Chart and Backtest.
 */
export function evaluateChopAndVolatility(
  candles: Candle[],
  atrSeries: number[],
  idx: number,
  opts?: {
    minEfficiency20?: number;
    maxAtrRatio?: number;
    fallbackAtr?: number;
  }
): {
  efficiency20: number;
  atrRatio: number;
  isChop: boolean;
  isExtremeVol: boolean;
  blocked: boolean;
} {
  const minEff = opts?.minEfficiency20 ?? MI007_STRATEGY_RULES.minEfficiency20;
  const maxRatio = opts?.maxAtrRatio ?? MI007_STRATEGY_RULES.maxAtrRatio;
  const fallbackAtr =
    opts?.fallbackAtr ?? (candles[idx]?.close ? candles[idx].close * 0.004 : 1);

  const efficiency20 = computeEfficiency20(candles, idx, MI007_STRATEGY_RULES.efficiencyLookback);
  const atrRatio = computeAtrRatio(atrSeries, idx, fallbackAtr, MI007_STRATEGY_RULES.atrRatioLookback);

  const isChop = minEff > 0 && idx >= MI007_STRATEGY_RULES.efficiencyLookback && efficiency20 < minEff;
  const isExtremeVol = maxRatio > 0 && atrRatio >= maxRatio;

  return {
    efficiency20,
    atrRatio,
    isChop,
    isExtremeVol,
    blocked: isChop || isExtremeVol,
  };
}

/**
 * Causal MTF non-opposition check: returns true if the setup direction strictly opposes HTF bias.
 */
export function isMtfOpposed(
  direction: 'BULLISH' | 'BEARISH',
  htfBias: CanonicalBias | undefined
): boolean {
  if (!htfBias || htfBias === 'NEUTRAL' || htfBias === 'RANGE') return false;
  return (direction === 'BULLISH' && htfBias === 'BEARISH') ||
    (direction === 'BEARISH' && htfBias === 'BULLISH');
}

/**
 * Shared anti-chasing guard: rejects entries placed ahead of current close in the trade direction
 * beyond `tolerance * atr`.
 */
export function isChasingEntryPrice(
  direction: 'BULLISH' | 'BEARISH',
  entryPrice: number,
  closePrice: number,
  atr: number,
  tolerance: number = MI007_STRATEGY_RULES.chasingAtrTolerance
): boolean {
  if (direction === 'BULLISH') {
    return entryPrice > closePrice + atr * tolerance;
  }
  return entryPrice < closePrice - atr * tolerance;
}

/**
 * Causal simple moving average over `period` closed bars ending at `idx`.
 */
export function computeCausalSma(candles: Candle[], idx: number, period: number): number {
  const len = Math.min(period, idx + 1);
  if (len <= 0 || idx < 0 || idx >= candles.length) return candles[Math.max(0, Math.min(idx, candles.length - 1))]?.close ?? 0;
  let sum = 0;
  for (let k = idx - len + 1; k <= idx; k++) {
    sum += candles[k].close;
  }
  return sum / len;
}

/**
 * Shared Stage-2 Macro Uptrend (Long) / Stage-4 Macro Bear (Short) causal regime gate.
 * Eliminates bull-market pullback short traps while permitting shorts in confirmed crash/bear regimes,
 * and filters out Stage-3 sideways/declining distribution traps on longs.
 */
export function evaluateMacroRegimeGate(input: {
  direction: 'BULLISH' | 'BEARISH';
  candles: Candle[];
  idx: number;
  atr: number;
  htfBias: CanonicalBias;
  mtfBias: CanonicalBias;
  isMi007: boolean;
  score: number;
  hasSweep?: boolean;
  ofPts?: number;
  isPolarityFlip?: boolean;
}): { allowed: boolean; reason?: string } {
  const { direction, candles, idx, atr, htfBias, mtfBias, isMi007, score, hasSweep, ofPts, isPolarityFlip } = input;
  const closeNow = candles[idx]?.close ?? 0;
  const sma50 = computeCausalSma(candles, idx, MI007_STRATEGY_RULES.smaTrendPeriod);
  const sma50Prev5 = idx >= MI007_STRATEGY_RULES.smaTrendPeriod + 5
    ? computeCausalSma(candles, idx - 5, MI007_STRATEGY_RULES.smaTrendPeriod)
    : sma50;
  const sma150 = computeCausalSma(candles, idx, MI007_STRATEGY_RULES.smaMacroPeriod);

  if (direction === 'BULLISH') {
    const okBull = (closeNow > sma150 || sma50 >= sma150 * 0.99) && sma50 >= sma50Prev5;
    return okBull
      ? { allowed: true }
      : { allowed: false, reason: 'Blocked: failed Stage-2 macro uptrend alignment (SMA50/SMA150)' };
  }

  const sma150Prev10 = computeCausalSma(candles, Math.max(0, idx - 10), MI007_STRATEGY_RULES.smaMacroPeriod);
  const sma50Prev10 = computeCausalSma(candles, Math.max(0, idx - 10), MI007_STRATEGY_RULES.smaTrendPeriod);
  const sma150Slope10 = sma150Prev10 > 0 ? (sma150 - sma150Prev10) / sma150Prev10 : 0;
  const sma50Slope10 = sma50Prev10 > 0 ? (sma50 - sma50Prev10) / sma50Prev10 : 0;
  const distSma50Atr = atr > 0 ? (closeNow - sma50) / atr : 0;

  const catalystOk = isMi007
    ? score >= 84 && Boolean(hasSweep) && (ofPts ?? 0) === 10
    : Boolean(isPolarityFlip) && score >= 82;

  const okBear =
    closeNow < sma150 &&
    sma50 < sma150 * 0.92 &&
    sma50Slope10 < 0 &&
    sma150Slope10 < -0.005 &&
    htfBias === 'BEARISH' &&
    mtfBias === 'BEARISH' &&
    catalystOk &&
    distSma50Atr >= -3.0;

  return okBear
    ? { allowed: true }
    : { allowed: false, reason: 'Blocked: short requires confirmed Stage-4 macro bear regime & catalyst' };
}

/**
 * Shared stop-width ATR cap guard: rejects over-wide structural stops so 2R targets remain realistic.
 */
export function isStopWidthExceeded(
  riskDist: number,
  atr: number,
  maxStopAtr: number = MI007_STRATEGY_RULES.maxStopAtr
): boolean {
  if (!Number.isFinite(riskDist) || riskDist <= 0 || atr <= 0) return true;
  return riskDist > atr * maxStopAtr;
}

export interface SharedEligibilityInput {
  direction: 'BULLISH' | 'BEARISH';
  candles: Candle[];
  atrSeries: number[];
  idx: number;
  entryPrice: number;
  stopLoss: number;
  htfBias?: CanonicalBias;
  score?: number;
  minScore?: number;
  minEfficiency20?: number;
  maxAtrRatio?: number;
  maxStopAtr?: number;
  mtfNonOpposition?: boolean;
  chasingAtrTolerance?: number;
}

export interface SharedEligibilityResult {
  eligible: boolean;
  efficiency20: number;
  atrRatio: number;
  isChop: boolean;
  isExtremeVol: boolean;
  mtfOpposed: boolean;
  isChasing: boolean;
  stopTooWide: boolean;
  scoreTooLow: boolean;
  reasons: string[];
}

/**
 * Unified canonical eligibility evaluation shared by Chart (`mi007Engine.ts`)
 * and Backtest (`mi007Backtest.ts`).
 */
export function evaluateSharedEligibility(input: SharedEligibilityInput): SharedEligibilityResult {
  const {
    direction,
    candles,
    atrSeries,
    idx,
    entryPrice,
    stopLoss,
    htfBias,
    score,
    minScore = MI007_STRATEGY_RULES.minScore,
    minEfficiency20 = MI007_STRATEGY_RULES.minEfficiency20,
    maxAtrRatio = MI007_STRATEGY_RULES.maxAtrRatio,
    maxStopAtr = MI007_STRATEGY_RULES.maxStopAtr,
    mtfNonOpposition = MI007_STRATEGY_RULES.mtfNonOpposition,
    chasingAtrTolerance = MI007_STRATEGY_RULES.chasingAtrTolerance,
  } = input;

  const closeNow = candles[idx]?.close ?? entryPrice;
  const atr = atrSeries[idx] > 0 ? atrSeries[idx] : Math.max(1e-9, closeNow * 0.004);
  const riskDist = Math.abs(entryPrice - stopLoss);

  const chopVol = evaluateChopAndVolatility(candles, atrSeries, idx, {
    minEfficiency20,
    maxAtrRatio,
    fallbackAtr: atr,
  });
  const mtfOpposed = mtfNonOpposition && isMtfOpposed(direction, htfBias);
  const isChasing = isChasingEntryPrice(direction, entryPrice, closeNow, atr, chasingAtrTolerance);
  const stopTooWide = isStopWidthExceeded(riskDist, atr, maxStopAtr);
  const scoreTooLow = typeof score === 'number' && score < minScore;

  const reasons: string[] = [];
  if (scoreTooLow) reasons.push(`score ${score} < ${minScore}`);
  if (mtfOpposed) reasons.push(`MTF bias ${htfBias} opposes ${direction}`);
  if (chopVol.isChop) reasons.push(`chop efficiency20=${chopVol.efficiency20.toFixed(2)} < ${minEfficiency20}`);
  if (chopVol.isExtremeVol) reasons.push(`extreme vol atrRatio=${chopVol.atrRatio.toFixed(2)} >= ${maxAtrRatio}`);
  if (isChasing) reasons.push('chasing entry beyond close tolerance');
  if (stopTooWide) reasons.push(`stop width ${(riskDist / atr).toFixed(2)} ATR > ${maxStopAtr} ATR`);

  return {
    eligible: reasons.length === 0,
    efficiency20: chopVol.efficiency20,
    atrRatio: chopVol.atrRatio,
    isChop: chopVol.isChop,
    isExtremeVol: chopVol.isExtremeVol,
    mtfOpposed,
    isChasing,
    stopTooWide,
    scoreTooLow,
    reasons,
  };
}
