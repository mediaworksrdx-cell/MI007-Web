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
  /** Default minimum MI-007 confluence score for institutional backtest runs (Valid setup >= 70). */
  defaultBacktestMinScore: number;
  /** Minimum Risk-to-Reward ratio required for execution (locked spec: >= 2.0). */
  minRiskReward: number;
  /** Causal MTF non-opposition gate: block entries strictly opposing HTF bias. */
  mtfNonOpposition: boolean;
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
  /** Institutional TP1 scaling: bank tp1PartialPct at tp1RR and trail remainder to breakeven. */
  enableTp1Breakeven: boolean;
  /** First partial take-profit R-multiple when enableTp1Breakeven is true. */
  tp1RR: number;
  /** Fraction of position scaled out at TP1 when enableTp1Breakeven is true. */
  tp1PartialPct: number;
  /** Cost-aware stop floor multiple of round-trip cost rate. */
  costStopFloorMult: number;
  /** SMA period for causal trend-alignment check. */
  smaTrendPeriod: number;
}

export const MI007_STRATEGY_RULES: Readonly<Mi007StrategyRulesConfig> = Object.freeze({
  minScore: 60,
  defaultBacktestMinScore: 70,
  minRiskReward: 2.0,
  mtfNonOpposition: true,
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
  tp1RR: 0.80,
  tp1PartialPct: 0.60,
  costStopFloorMult: 3.5,
  smaTrendPeriod: 50,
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
