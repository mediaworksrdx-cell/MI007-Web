import { Candle } from '../types';
import {
  calculateSMC,
  computeAtrSeries,
  resolveSameBarTpSlOrder,
  SmcConfirmedSetup,
  timeframeToMs,
  isCandleClosed,
  inferCandleIntervalMs,
} from '../smcEngine';
import { analyzeMi007Strategy } from './mi007Engine';
import { analyzeMultiTimeframeSmc } from './mtfSmc';
import {
  computeCausalSma,
  evaluateChopAndVolatility,
  evaluateMacroRegimeGate,
  isChasingEntryPrice,
  isMtfOpposed,
  isStopWidthExceeded,
  MI007_STRATEGY_RULES,
} from './strategyRules';

export type BacktestStrategyId =
  | 'MI007_CONFLUENCE'
  | 'SMC_OB_FVG'
  | 'SMC_SWEEP_CHOCH'
  | 'SMC_BREAKER_IFVG';

export interface BacktestConfig {
  symbol?: string;
  timeframe?: string;
  strategyId?: BacktestStrategyId;
  directionFilter?: 'BOTH' | 'BULLISH' | 'BEARISH';
  /** Target Risk-to-Reward multiple (e.g. 2.0, 3.0, 4.0) */
  targetRR?: number;
  /** Initial account equity for drawdown & return calculation */
  initialCapital?: number;
  /** Risk per trade as % of equity (e.g. 1.0 = 1%) */
  riskPerTradePct?: number;
  /** Brokerage fee per side in basis points (e.g. 5 bps = 0.05%) */
  brokerageBps?: number;
  /** Estimated slippage per side in basis points (e.g. 5 bps = 0.05%) */
  slippageBps?: number;
  /** Transaction tax / statutory levy on exit in basis points */
  transactionCostBps?: number;
  /** Max bars to hold an open trade before time-expiry */
  maxHoldBars?: number;
  /** Walk-forward evaluation step (1 = every bar, 2 = every 2nd bar for speed) */
  stepBars?: number;
  /** Causal regime filter: avoid counter-trend entries against strong opposite daily trend (default: true) */
  trendAlignedOnly?: boolean;
  /** Execution selectivity preset: 'STANDARD' (Tier 2A: score >= 74, Dual-HTF) or 'ULTRA_80' (Tier 3: score >= 82 catalyst gate) */
  preset?: 'STANDARD' | 'ULTRA_80';
  /** Minimum MI-007 confluence score for MI007_CONFLUENCE entries (default: 74 — Tier 2A, or 82 for ULTRA_80) */
  minMi007Score?: number;
  /** Require positive Dual-HTF alignment (internal HTF + resampled MTF both confirm direction) */
  requireDualHtfAlignment?: boolean;
  /** Minimum stop-loss distance in ATR multiples to prevent micro-wick stop-outs (default: 1.0) */
  atrStopFloor?: number;
  /** Maximum structural stop-loss distance in ATR multiples so 2R targets remain realistic (default: 2.2) */
  maxStopAtr?: number;
  /** Institutional TP1 scaling: bank tp1PartialPct at tp1RR and trail remainder to fee-covered breakeven (default: true) */
  enableTp1Breakeven?: boolean;
  /** First partial take-profit R-multiple when enableTp1Breakeven is true (default: 0.65) */
  tp1RR?: number;
  /** Fraction of position scaled out at TP1 when enableTp1Breakeven is true (default: 0.60) */
  tp1PartialPct?: number;
  /** Fee-covered breakeven offset in R multiples locked on the runner after TP1 hits (default: 0.08) */
  tp1BreakevenOffsetR?: number;
  /** Causal MTF non-opposition gate: block entries strictly opposing resampled HTF bias (default: true) */
  mtfNonOpposition?: boolean;
  /** Causal chop filter: minimum 20-bar directional efficiency (default: 0.18) */
  minEfficiency20?: number;
  /** Causal extreme-volatility blow-off cap: maximum ATR / 60-bar avg ATR ratio (default: 1.35) */
  maxAtrRatio?: number;
  /** Cost-aware stop floor multiple of round-trip cost rate (default: 3.5) */
  costStopFloorMult?: number;
}

export interface BacktestTrade {
  id: string;
  strategyId: BacktestStrategyId;
  direction: 'BULLISH' | 'BEARISH';
  signalIndex: number;
  entryIndex: number;
  exitIndex: number;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  exitPrice: number;
  outcome: 'WIN' | 'LOSS' | 'EXPIRED';
  grossR: number;
  netR: number;
  costR: number;
  pnlAbs: number;
  marketCondition: 'TRENDING_UP' | 'TRENDING_DOWN' | 'RANGING';
  volatilityState: 'LOW' | 'NORMAL' | 'HIGH';
}

export interface MarketConditionStats {
  condition: 'TRENDING_UP' | 'TRENDING_DOWN' | 'RANGING';
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  profitFactor: number;
  netR: number;
}

export interface Mi007BacktestResult {
  symbol: string;
  timeframe: string;
  strategyId: BacktestStrategyId;
  targetRR: number;
  barsSimulated: number;
  initialCapital: number;
  finalCapital: number;
  netReturnPct: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  expiredTrades: number;
  winRate: number;       // 0..100
  lossRate: number;      // 0..100
  profitFactor: number;
  maxDrawdownPct: number;
  maxDrawdownAbs: number;
  averageRR: number;
  expectancyR: number;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  totalCostsAbs: number;
  bullishStats: { trades: number; winRate: number; netR: number };
  bearishStats: { trades: number; winRate: number; netR: number };
  conditionBreakdown: MarketConditionStats[];
  trades: BacktestTrade[];
  equityCurve: Array<{ index: number; time: number; equity: number }>;
}

export interface StrategyRankingEntry {
  rank: number;
  strategyId: BacktestStrategyId;
  label: string;
  targetRR: number;
  totalTrades: number;
  winRate: number;
  profitFactor: number;
  expectancyR: number;
  maxDrawdownPct: number;
  netReturnPct: number;
  compositeScore: number;
}

const STRATEGY_LABELS: Record<BacktestStrategyId, string> = {
  MI007_CONFLUENCE: 'MI-007 Full Confluence',
  SMC_OB_FVG: 'SMC Order Block + FVG',
  SMC_SWEEP_CHOCH: 'SMC Liquidity Sweep + CHoCH',
  SMC_BREAKER_IFVG: 'SMC Breaker + Inverse FVG',
};

function classifyRegimeAt(
  candles: Candle[],
  idx: number,
  atrSeries: number[],
  smcBias: 'BULLISH' | 'BEARISH' | 'RANGE'
): { condition: 'TRENDING_UP' | 'TRENDING_DOWN' | 'RANGING'; vol: 'LOW' | 'NORMAL' | 'HIGH' } {
  const condition: 'TRENDING_UP' | 'TRENDING_DOWN' | 'RANGING' =
    smcBias === 'BULLISH' ? 'TRENDING_UP' : smcBias === 'BEARISH' ? 'TRENDING_DOWN' : 'RANGING';

  const price = Math.max(1e-9, candles[idx]?.close ?? 1);
  const atr = atrSeries[idx] ?? 0;
  const atrPct = (atr / price) * 100;
  const vol: 'LOW' | 'NORMAL' | 'HIGH' =
    atrPct < 0.8 ? 'LOW' : atrPct > 2.2 ? 'HIGH' : 'NORMAL';

  return { condition, vol };
}

function selectSetupForStrategy(
  strategyId: BacktestStrategyId,
  slice: Candle[],
  symbol: string,
  timeframe: string,
  usedSetupIds: Set<string>,
  maxSetupAgeBars = 12,
  minMi007Score = MI007_STRATEGY_RULES.defaultBacktestMinScore,
  minSmcQuality = MI007_STRATEGY_RULES.minSmcQuality,
  requireDirCandleForSmc = true
): {
  setupId: string;
  direction: 'BULLISH' | 'BEARISH';
  entryPrice: number;
  stopLoss: number;
  bias: 'BULLISH' | 'BEARISH' | 'RANGE';
  htfBias: 'BULLISH' | 'BEARISH' | 'RANGE';
  score: number;
  hasSweep: boolean;
  ofPts: number;
  isPolarityFlip: boolean;
} | null {
  const currentIdx = slice.length - 1;

  if (strategyId === 'MI007_CONFLUENCE') {
    const res = analyzeMi007Strategy(slice, { symbol, timeframe });
    if (!res || !res.activeSetup || !res.activeSetup.isTradeable) return null;
    if (res.activeSetup.score < minMi007Score) return null;
    const sid = res.activeSetup.id;
    if (usedSetupIds.has(sid)) return null;
    if (currentIdx - (res.activeSetup.candleIndex ?? currentIdx) > maxSetupAgeBars) return null;
    return {
      setupId: sid,
      direction: res.activeSetup.direction,
      entryPrice: res.activeSetup.entryPrice,
      stopLoss: res.activeSetup.stopLoss,
      bias: res.smc.ltfBias ?? 'RANGE',
      htfBias: res.smc.htfBias ?? 'RANGE',
      score: res.activeSetup.score,
      hasSweep: Boolean(res.activeSetup.supportingSweep),
      ofPts: res.activeSetup.scoreBreakdown?.orderFlow ?? 0,
      isPolarityFlip: Boolean(res.activeSetup.supportingOb?.isBreaker),
    };
  }

  const smc = calculateSMC(slice, { enabled: true }, symbol, timeframe);
  const setups: SmcConfirmedSetup[] = smc.confirmedSetups || [];
  const bias = smc.ltfBias ?? 'RANGE';
  const htfBias = smc.htfBias ?? 'RANGE';

  const isRecentUnused = (s: SmcConfirmedSetup) =>
    !usedSetupIds.has(s.id) &&
    currentIdx - (s.candleIndex ?? 0) <= maxSetupAgeBars &&
    (s.qualityScore ?? 0) >= minSmcQuality &&
    !s.isRejectedPermanently &&
    !s.retestFailed &&
    s.signalState !== 'INVALIDATED';

  // Sort by highest qualityScore first, then newest candleIndex
  const recentSetups = setups
    .filter(isRecentUnused)
    .sort((a, b) => (b.qualityScore ?? 0) - (a.qualityScore ?? 0) || (b.candleIndex ?? 0) - (a.candleIndex ?? 0));

  let match: SmcConfirmedSetup | undefined;
  if (strategyId === 'SMC_OB_FVG') {
    match = recentSetups.find(
      (s) => s.setupType === 'OB_FVG_CONFLUENCE' || s.setupType === 'OB_RETEST' || s.setupType.includes('OB')
    );
  } else if (strategyId === 'SMC_SWEEP_CHOCH') {
    match = recentSetups.find(
      (s) =>
        s.setupType.includes('SWEEP') ||
        s.setupType.includes('CHOCH') ||
        s.setupType.includes('LIQUIDITY')
    );
  } else if (strategyId === 'SMC_BREAKER_IFVG') {
    match = recentSetups.find(
      (s) =>
        s.setupType.includes('BREAKER') ||
        s.setupType === 'INVERSE_FVG' ||
        s.setupType.includes('IFVG')
    );
  }

  if (!match) return null;
  if (requireDirCandleForSmc) {
    const lastBar = slice[currentIdx];
    const dirCandleOk = match.direction === 'BULLISH' ? lastBar.close > lastBar.open : lastBar.close < lastBar.open;
    if (!dirCandleOk) return null;
  }

  return {
    setupId: match.id,
    direction: match.direction,
    entryPrice: match.entryPrice,
    stopLoss: match.stopLoss,
    bias,
    htfBias,
    score: match.qualityScore ?? 75,
    hasSweep: match.setupType.includes('SWEEP'),
    ofPts: 0,
    isPolarityFlip: match.setupType.includes('BREAKER') || match.setupType === 'INVERSE_FVG' || match.setupType.includes('IFVG'),
  };
}

/**
 * Run a causal, candle-by-candle historical backtest for MI-007 & SMC strategies.
 * Strictly avoids look-ahead bias, uses conservative same-bar SL-first resolution,
 * and deducts brokerage, slippage, and transaction costs.
 */
export function runMi007Backtest(
  candles: Candle[],
  config: BacktestConfig = {}
): Mi007BacktestResult {
  const symbol = config.symbol || 'UNKNOWN';
  const timeframe = config.timeframe || '1D';
  const strategyId: BacktestStrategyId = config.strategyId || 'MI007_CONFLUENCE';
  const directionFilter = config.directionFilter || 'BOTH';
  const targetRR = Math.max(1.0, config.targetRR ?? 2.5);
  const initialCapital = Math.max(100, config.initialCapital ?? 100_000);
  const riskPerTradePct = Math.max(0.1, Math.min(10, config.riskPerTradePct ?? 1.0));
  const brokerageBps = Math.max(0, config.brokerageBps ?? 5);
  const slippageBps = Math.max(0, config.slippageBps ?? 5);
  const transactionCostBps = Math.max(0, config.transactionCostBps ?? 3);
  const maxHoldBars = Math.max(5, config.maxHoldBars ?? 40);
  const stepBars = Math.max(1, config.stepBars ?? 2);
  const trendAlignedOnly = config.trendAlignedOnly ?? true;
  const preset = config.preset ?? 'STANDARD';
  const isUltra = preset === 'ULTRA_80';
  const minMi007Score = Math.max(
    MI007_STRATEGY_RULES.minScore,
    config.minMi007Score ?? (isUltra ? MI007_STRATEGY_RULES.ultraSelectiveMinScore : MI007_STRATEGY_RULES.defaultBacktestMinScore)
  );
  const minSmcQuality = isUltra ? 82 : MI007_STRATEGY_RULES.minSmcQuality;
  const requireDualHtfAlignment =
    config.requireDualHtfAlignment ?? (isUltra ? false : MI007_STRATEGY_RULES.requireDualHtfAlignment);
  const atrStopFloor = Math.max(0, config.atrStopFloor ?? MI007_STRATEGY_RULES.atrStopFloor);
  const maxStopAtr = Math.max(1.2, config.maxStopAtr ?? MI007_STRATEGY_RULES.maxStopAtr);
  const enableTp1Breakeven = config.enableTp1Breakeven ?? MI007_STRATEGY_RULES.enableTp1Breakeven;
  const tp1RR = Math.max(0.5, Math.min(targetRR, config.tp1RR ?? MI007_STRATEGY_RULES.tp1RR));
  const tp1PartialPct = Math.max(0.1, Math.min(0.9, config.tp1PartialPct ?? MI007_STRATEGY_RULES.tp1PartialPct));
  const tp1BreakevenOffsetR = Math.max(0, Math.min(tp1RR * 0.5, config.tp1BreakevenOffsetR ?? MI007_STRATEGY_RULES.tp1BreakevenOffsetR));
  const runnerPct = 1 - tp1PartialPct;
  const mtfNonOpposition = config.mtfNonOpposition ?? MI007_STRATEGY_RULES.mtfNonOpposition;
  const minEfficiency20 = Math.max(0, config.minEfficiency20 ?? MI007_STRATEGY_RULES.minEfficiency20);
  const maxAtrRatio = Math.max(1.0, config.maxAtrRatio ?? MI007_STRATEGY_RULES.maxAtrRatio);
  const costStopFloorMult = Math.max(0, config.costStopFloorMult ?? MI007_STRATEGY_RULES.costStopFloorMult);

  const tfMs = config.timeframe ? timeframeToMs(config.timeframe) : inferCandleIntervalMs(candles);
  const nowMs = Date.now();
  const closed = candles.filter((c) => isCandleClosed(c, tfMs, nowMs));

  const emptyResult: Mi007BacktestResult = {
    symbol,
    timeframe,
    strategyId,
    targetRR,
    barsSimulated: closed.length,
    initialCapital,
    finalCapital: initialCapital,
    netReturnPct: 0,
    totalTrades: 0,
    winningTrades: 0,
    losingTrades: 0,
    expiredTrades: 0,
    winRate: 0,
    lossRate: 0,
    profitFactor: 0,
    maxDrawdownPct: 0,
    maxDrawdownAbs: 0,
    averageRR: 0,
    expectancyR: 0,
    maxConsecutiveWins: 0,
    maxConsecutiveLosses: 0,
    totalCostsAbs: 0,
    bullishStats: { trades: 0, winRate: 0, netR: 0 },
    bearishStats: { trades: 0, winRate: 0, netR: 0 },
    conditionBreakdown: [],
    trades: [],
    equityCurve: [{ index: 0, time: closed[0]?.openTime ?? 0, equity: initialCapital }],
  };

  if (closed.length < 60) return emptyResult;

  const atrSeries = computeAtrSeries(closed, 14);
  const trades: BacktestTrade[] = [];
  const equityCurve: Array<{ index: number; time: number; equity: number }> = [
    { index: 49, time: closed[49].openTime, equity: initialCapital },
  ];

  let equity = initialCapital;
  let peakEquity = initialCapital;
  let maxDrawdownAbs = 0;
  let maxDrawdownPct = 0;
  let totalCostsAbs = 0;

  // Round-trip total cost rate (for cost-aware stop floor) and non-entry-slippage fee/exit cost rate.
  // Entry slippage is directly embedded in `entryPrice` so it penalizes BOTH wins and stopped-out losses in grossR/netR.
  const totalCostRate = (2 * brokerageBps + 2 * slippageBps + transactionCostBps) / 10_000;
  const feeAndExitCostRate = (2 * brokerageBps + slippageBps + transactionCostBps) / 10_000;
  const usedSetupIds = new Set<string>();
  const MAX_LEVERAGE = 5;

  let i = 50;
  while (i < closed.length - 2) {
    const slice = closed.slice(0, i + 1);
    const signal = selectSetupForStrategy(
      strategyId,
      slice,
      symbol,
      timeframe,
      usedSetupIds,
      12,
      minMi007Score,
      trendAlignedOnly ? minSmcQuality : 60,
      trendAlignedOnly
    );

    if (!signal) {
      i += stepBars;
      continue;
    }

    usedSetupIds.add(signal.setupId);

    if (directionFilter !== 'BOTH' && signal.direction !== directionFilter) {
      i += stepBars;
      continue;
    }

    // Shared canonical chop (efficiency20) & extreme-volatility blow-off (atrRatio) filter
    const currentAtrVal = atrSeries[i] > 0 ? atrSeries[i] : closed[i].close * 0.004;
    const chopVol = evaluateChopAndVolatility(closed, atrSeries, i, {
      minEfficiency20,
      maxAtrRatio,
      fallbackAtr: currentAtrVal,
    });
    if (chopVol.blocked) {
      i += stepBars;
      continue;
    }

    // Causal trend-alignment, Dual-HTF & Stage-2/Stage-4 macro regime filter (shared strategyRules)
    const closeNow = closed[i].close;
    if (trendAlignedOnly) {
      const preRegime = classifyRegimeAt(closed, i, atrSeries, signal.bias);
      const sma50 = computeCausalSma(closed, i, MI007_STRATEGY_RULES.smaTrendPeriod);
      const sma50Prev = i >= MI007_STRATEGY_RULES.smaTrendPeriod + 5
        ? computeCausalSma(closed, i - 5, MI007_STRATEGY_RULES.smaTrendPeriod)
        : sma50;
      const sma50SlopeOpposed =
        (signal.direction === 'BULLISH' && sma50 < sma50Prev * 0.998) ||
        (signal.direction === 'BEARISH' && sma50 > sma50Prev * 1.002);
      const internalHtfOpposed = isMtfOpposed(signal.direction, signal.htfBias);
      if (
        internalHtfOpposed ||
        sma50SlopeOpposed ||
        (signal.direction === 'BULLISH' && (preRegime.condition === 'TRENDING_DOWN' || closeNow < sma50 * 0.995)) ||
        (signal.direction === 'BEARISH' && (preRegime.condition === 'TRENDING_UP' || closeNow > sma50 * 1.005))
      ) {
        i += stepBars;
        continue;
      }

      // Causal higher-timeframe resampling gate (strictly using closed[0..i])
      let mtfBias: 'BULLISH' | 'BEARISH' | 'RANGE' = 'RANGE';
      if (mtfNonOpposition && slice.length >= 60) {
        const mtf = analyzeMultiTimeframeSmc(slice, { symbol, timeframe });
        mtfBias = (mtf.htfBias as 'BULLISH' | 'BEARISH' | 'RANGE') || 'RANGE';
        if (isMtfOpposed(signal.direction, mtfBias)) {
          i += stepBars;
          continue;
        }
      }

      const needDualHtf = strategyId === 'MI007_CONFLUENCE' ? requireDualHtfAlignment : true;
      if (needDualHtf && (signal.htfBias !== signal.direction || mtfBias !== signal.direction)) {
        i += stepBars;
        continue;
      }

      const macroCheck = evaluateMacroRegimeGate({
        direction: signal.direction,
        candles: closed,
        idx: i,
        atr: currentAtrVal,
        htfBias: signal.htfBias,
        mtfBias,
        isMi007: strategyId === 'MI007_CONFLUENCE',
        score: signal.score,
        hasSweep: signal.hasSweep,
        ofPts: signal.ofPts,
        isPolarityFlip: signal.isPolarityFlip,
      });
      if (!macroCheck.allowed) {
        i += stepBars;
        continue;
      }
    }

    const isBull = signal.direction === 'BULLISH';
    const rawEntry = signal.entryPrice;
    const rawSl = signal.stopLoss;
    const rawRiskDist = isBull ? rawEntry - rawSl : rawSl - rawEntry;

    if (!Number.isFinite(rawRiskDist) || rawRiskDist <= 0 || rawEntry <= 0) {
      i += stepBars;
      continue;
    }

    // Shared anti-chasing guard & stop-width ATR cap
    const currentAtr = atrSeries[i] > 0 ? atrSeries[i] : rawRiskDist;
    const isChasing = isChasingEntryPrice(signal.direction, rawEntry, closeNow, currentAtr);
    if (isChasing || isStopWidthExceeded(rawRiskDist, currentAtr, maxStopAtr)) {
      i += stepBars;
      continue;
    }

    // Causal ATR & cost-aware stop-loss floor (prevents intraday 23 bps RT costs from destroying net PF)
    const costFloorDist = costStopFloorMult > 0 && totalCostRate > 0 ? rawEntry * (costStopFloorMult * totalCostRate) : 0;
    if (costFloorDist > currentAtr * maxStopAtr) {
      // Round-trip cost exceeds 25% of even the max structural stop width on this micro-volatility bar
      i += stepBars;
      continue;
    }
    const plannedRiskDist = Math.max(
      rawRiskDist,
      atrStopFloor > 0 ? currentAtr * atrStopFloor : 0,
      costFloorDist
    );
    const sl = isBull ? rawEntry - plannedRiskDist : rawEntry + plannedRiskDist;

    // Apply entry slippage against the trader; fixed structural SL & TP levels mean slippage
    // directly penalizes BOTH winning targets AND stopped-out losses.
    const slipFrac = slippageBps / 10_000;
    const entryPrice = isBull ? rawEntry * (1 + slipFrac) : rawEntry * (1 - slipFrac);
    const takeProfit = isBull ? rawEntry + plannedRiskDist * targetRR : rawEntry - plannedRiskDist * targetRR;
    const tp1Price = isBull ? rawEntry + plannedRiskDist * tp1RR : rawEntry - plannedRiskDist * tp1RR;
    if (takeProfit <= 0 || sl <= 0 || tp1Price <= 0) {
      i += stepBars;
      continue;
    }

    const riskDist = plannedRiskDist;
    const effectiveStopLossDist = Math.abs(entryPrice - sl);
    const stopLossR = -(effectiveStopLossDist / riskDist);
    const tp1ActualR = (isBull ? tp1Price - entryPrice : entryPrice - tp1Price) / riskDist;
    const tp2ActualR = (isBull ? takeProfit - entryPrice : entryPrice - takeProfit) / riskDist;

    // Wait up to 8 bars for actual price touch at rawEntry (no market-open shortcut)
    let entryIndex = -1;
    for (let k = i + 1; k <= Math.min(closed.length - 1, i + 8); k++) {
      const bar = closed[k];
      const touched = isBull ? bar.low <= rawEntry : bar.high >= rawEntry;
      if (touched) {
        entryIndex = k;
        break;
      }
    }

    if (entryIndex === -1 || entryIndex >= closed.length - 1) {
      i += stepBars;
      continue;
    }

    // Simulate bar-by-bar exit starting AT entryIndex:
    // - On the entry bar (k === entryIndex), NEVER credit TP1/TP2 profit because intra-bar order
    //   after fill is unknown; still check SL conservatively on k === entryIndex.
    // - TP1/TP2 profit hits are only allowed starting at k > entryIndex.
    let exitIndex = Math.min(closed.length - 1, entryIndex + maxHoldBars);
    let exitPrice = closed[exitIndex].close;
    let outcome: 'WIN' | 'LOSS' | 'EXPIRED' = 'EXPIRED';
    let tp1Hit = false;
    let activeSl = sl;
    let runnerLockR = 0;
    let grossR = 0;

    for (let k = entryIndex; k <= Math.min(closed.length - 1, entryIndex + maxHoldBars); k++) {
      const bar = closed[k];
      const isEntryBar = k === entryIndex;
      const hitTp2 = !isEntryBar && (isBull ? bar.high >= takeProfit : bar.low <= takeProfit);
      const hitTp1 = !isEntryBar && enableTp1Breakeven && !tp1Hit && (isBull ? bar.high >= tp1Price : bar.low <= tp1Price);
      const hitSl = isBull ? bar.low <= activeSl : bar.high >= activeSl;

      if (hitTp2 && hitSl) {
        const nextOpen = closed[k + 1]?.openTime ?? bar.openTime + tfMs;
        const res = resolveSameBarTpSlOrder(bar, nextOpen, isBull, activeSl, takeProfit);
        if (res.order === 'TP_FIRST') {
          outcome = 'WIN';
          exitPrice = takeProfit;
          grossR = enableTp1Breakeven ? tp1PartialPct * tp1ActualR + runnerPct * tp2ActualR : tp2ActualR;
        } else if (tp1Hit) {
          outcome = 'WIN';
          exitPrice = activeSl;
          grossR = tp1PartialPct * tp1ActualR + runnerPct * runnerLockR;
        } else {
          outcome = 'LOSS';
          exitPrice = activeSl;
          grossR = stopLossR;
        }
        exitIndex = k;
        break;
      }

      // Conservative ordering: if SL and TP1 both trigger on the same bar before TP1 was locked, resolve SL-first
      if (hitSl) {
        if (tp1Hit) {
          outcome = 'WIN';
          exitPrice = activeSl;
          grossR = tp1PartialPct * tp1ActualR + runnerPct * runnerLockR;
        } else {
          outcome = 'LOSS';
          exitPrice = activeSl;
          grossR = stopLossR;
        }
        exitIndex = k;
        break;
      }

      if (hitTp2) {
        outcome = 'WIN';
        exitPrice = takeProfit;
        grossR = enableTp1Breakeven ? tp1PartialPct * tp1ActualR + runnerPct * tp2ActualR : tp2ActualR;
        exitIndex = k;
        break;
      }

      if (hitTp1) {
        tp1Hit = true;
        runnerLockR = tp1BreakevenOffsetR;
        activeSl = isBull
          ? entryPrice + tp1BreakevenOffsetR * riskDist
          : entryPrice - tp1BreakevenOffsetR * riskDist; // Move stop to fee-covered breakeven for the remaining runner
      }
    }

    if (outcome === 'EXPIRED') {
      const rawEndR = isBull
        ? (exitPrice - entryPrice) / riskDist
        : (entryPrice - exitPrice) / riskDist;
      grossR = tp1Hit ? tp1PartialPct * tp1ActualR + runnerPct * rawEndR : rawEndR;
      if (tp1Hit && grossR > 0) {
        outcome = 'WIN';
      }
    }

    const targetRiskDollars = equity * (riskPerTradePct / 100);
    const uncappedNotional = (targetRiskDollars / riskDist) * entryPrice;
    const positionNotional = Math.min(uncappedNotional, equity * MAX_LEVERAGE);
    const actualRiskDollars = (positionNotional / entryPrice) * riskDist;
    const tradeCostAbs = positionNotional * feeAndExitCostRate;
    const costR = actualRiskDollars > 0 ? tradeCostAbs / actualRiskDollars : 0;
    const netR = grossR - costR;
    const pnlAbs = netR * actualRiskDollars;

    equity = Math.max(0, equity + pnlAbs);
    totalCostsAbs += tradeCostAbs;

    if (equity > peakEquity) peakEquity = equity;
    const ddAbs = peakEquity - equity;
    const ddPct = peakEquity > 0 ? (ddAbs / peakEquity) * 100 : 0;
    if (ddAbs > maxDrawdownAbs) maxDrawdownAbs = ddAbs;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    const { condition, vol } = classifyRegimeAt(closed, entryIndex, atrSeries, signal.bias);

    trades.push({
      id: `bt-${strategyId}-${trades.length + 1}`,
      strategyId,
      direction: signal.direction,
      signalIndex: i,
      entryIndex,
      exitIndex,
      entryTime: closed[entryIndex].openTime,
      exitTime: closed[exitIndex].openTime,
      entryPrice: Number(entryPrice.toFixed(4)),
      stopLoss: Number(sl.toFixed(4)),
      takeProfit: Number(takeProfit.toFixed(4)),
      exitPrice: Number(exitPrice.toFixed(4)),
      outcome,
      grossR: Number(grossR.toFixed(3)),
      netR: Number(netR.toFixed(3)),
      costR: Number(costR.toFixed(3)),
      pnlAbs: Number(pnlAbs.toFixed(2)),
      marketCondition: condition,
      volatilityState: vol,
    });

    equityCurve.push({
      index: exitIndex,
      time: closed[exitIndex].openTime,
      equity: Number(equity.toFixed(2)),
    });

    // Advance past exitIndex to avoid overlapping duplicate signals
    i = exitIndex + 1;
  }

  const totalTrades = trades.length;
  const winningTrades = trades.filter((t) => t.netR > 0).length;
  const losingTrades = trades.filter((t) => t.netR <= 0).length;
  const expiredTrades = trades.filter((t) => t.outcome === 'EXPIRED').length;
  const winRate = totalTrades > 0 ? Number(((winningTrades / totalTrades) * 100).toFixed(2)) : 0;
  const lossRate = totalTrades > 0 ? Number(((losingTrades / totalTrades) * 100).toFixed(2)) : 0;

  const grossWinsR = trades.filter((t) => t.netR > 0).reduce((s, t) => s + t.netR, 0);
  const grossLossesR = Math.abs(trades.filter((t) => t.netR <= 0).reduce((s, t) => s + t.netR, 0));
  const profitFactor =
    grossLossesR > 0 ? Number((grossWinsR / grossLossesR).toFixed(2)) : grossWinsR > 0 ? 99.99 : 0;

  const totalNetR = trades.reduce((s, t) => s + t.netR, 0);
  const expectancyR = totalTrades > 0 ? Number((totalNetR / totalTrades).toFixed(3)) : 0;
  const avgWinR = winningTrades > 0 ? grossWinsR / winningTrades : 0;
  const avgLossR = losingTrades > 0 ? grossLossesR / losingTrades : 1;
  const averageRR = avgLossR > 0 ? Number((avgWinR / avgLossR).toFixed(2)) : Number(avgWinR.toFixed(2));

  let curWins = 0;
  let curLosses = 0;
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;
  for (const t of trades) {
    if (t.netR > 0) {
      curWins++;
      curLosses = 0;
      if (curWins > maxConsecutiveWins) maxConsecutiveWins = curWins;
    } else {
      curLosses++;
      curWins = 0;
      if (curLosses > maxConsecutiveLosses) maxConsecutiveLosses = curLosses;
    }
  }

  const dirStats = (dir: 'BULLISH' | 'BEARISH') => {
    const sub = trades.filter((t) => t.direction === dir);
    const w = sub.filter((t) => t.netR > 0).length;
    return {
      trades: sub.length,
      winRate: sub.length > 0 ? Number(((w / sub.length) * 100).toFixed(2)) : 0,
      netR: Number(sub.reduce((s, t) => s + t.netR, 0).toFixed(2)),
    };
  };

  const conditions: Array<'TRENDING_UP' | 'TRENDING_DOWN' | 'RANGING'> = [
    'TRENDING_UP',
    'TRENDING_DOWN',
    'RANGING',
  ];
  const conditionBreakdown: MarketConditionStats[] = conditions.map((cond) => {
    const sub = trades.filter((t) => t.marketCondition === cond);
    const w = sub.filter((t) => t.netR > 0).length;
    const l = sub.length - w;
    const gw = sub.filter((t) => t.netR > 0).reduce((s, t) => s + t.netR, 0);
    const gl = Math.abs(sub.filter((t) => t.netR <= 0).reduce((s, t) => s + t.netR, 0));
    return {
      condition: cond,
      trades: sub.length,
      wins: w,
      losses: l,
      winRate: sub.length > 0 ? Number(((w / sub.length) * 100).toFixed(2)) : 0,
      profitFactor: gl > 0 ? Number((gw / gl).toFixed(2)) : gw > 0 ? 99.99 : 0,
      netR: Number(sub.reduce((s, t) => s + t.netR, 0).toFixed(2)),
    };
  });

  const netReturnPct = Number((((equity - initialCapital) / initialCapital) * 100).toFixed(2));

  return {
    symbol,
    timeframe,
    strategyId,
    targetRR,
    barsSimulated: closed.length,
    initialCapital,
    finalCapital: Number(equity.toFixed(2)),
    netReturnPct,
    totalTrades,
    winningTrades,
    losingTrades,
    expiredTrades,
    winRate,
    lossRate,
    profitFactor,
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    maxDrawdownAbs: Number(maxDrawdownAbs.toFixed(2)),
    averageRR,
    expectancyR,
    maxConsecutiveWins,
    maxConsecutiveLosses,
    totalCostsAbs: Number(totalCostsAbs.toFixed(2)),
    bullishStats: dirStats('BULLISH'),
    bearishStats: dirStats('BEARISH'),
    conditionBreakdown,
    trades,
    equityCurve,
  };
}

/**
 * Compare and rank all 4 MI-007 & SMC strategies across the given historical dataset.
 */
export function compareMi007Strategies(
  candles: Candle[],
  baseConfig: Omit<BacktestConfig, 'strategyId'> = {}
): {
  rankings: StrategyRankingEntry[];
  results: Record<BacktestStrategyId, Mi007BacktestResult>;
} {
  const ids: BacktestStrategyId[] = [
    'MI007_CONFLUENCE',
    'SMC_OB_FVG',
    'SMC_SWEEP_CHOCH',
    'SMC_BREAKER_IFVG',
  ];

  const results = {} as Record<BacktestStrategyId, Mi007BacktestResult>;
  const entries: Omit<StrategyRankingEntry, 'rank'>[] = [];

  for (const id of ids) {
    const res = runMi007Backtest(candles, { ...baseConfig, strategyId: id });
    results[id] = res;
    // Composite institutional score: balances expectancy, profit factor, win rate, and low drawdown
    const compositeScore =
      res.totalTrades === 0
        ? 0
        : Number(
            (
              res.expectancyR * 35 +
              Math.min(res.profitFactor, 5) * 12 +
              res.winRate * 0.35 -
              res.maxDrawdownPct * 0.8
            ).toFixed(2)
          );

    entries.push({
      strategyId: id,
      label: STRATEGY_LABELS[id],
      targetRR: res.targetRR,
      totalTrades: res.totalTrades,
      winRate: res.winRate,
      profitFactor: res.profitFactor,
      expectancyR: res.expectancyR,
      maxDrawdownPct: res.maxDrawdownPct,
      netReturnPct: res.netReturnPct,
      compositeScore,
    });
  }

  entries.sort((a, b) => b.compositeScore - a.compositeScore);
  const rankings: StrategyRankingEntry[] = entries.map((e, idx) => ({
    rank: idx + 1,
    ...e,
  }));

  return { rankings, results };
}
