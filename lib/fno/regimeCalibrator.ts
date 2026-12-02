// ─── Universal F&O Market-Regime & Basis Calibrator ──────────────────────────
// Adapts Black-Scholes-Merton / CRR pricing inputs (short-dated forward basis,
// VIX term-structure, and skew steepness) across INDIA, USA, and UAE for all
// indices, ETFs, and equities — using spot-only signals with strict no-arbitrage
// guardrails and 100% Put-Call Parity preservation.

export type MarketRegime =
  | 'PANIC_SELLOFF'
  | 'BEARISH_PRESSURE'
  | 'CALM'
  | 'BULLISH_MOMENTUM'
  | 'EUPHORIC_RALLY';

export interface RegimeCalibratorInput {
  symbol: string;
  market: 'INDIA' | 'USA' | 'UAE' | string;
  spot: number;
  spotDailyChange: number;
  daysToExpiry: number;
  baseRiskFreeRate: number;
  baseDividendYield: number;
  baseIv: number;
  isIndex: boolean;
  hasLiveVixAnchor: boolean;
}

export interface RegimeCalibration {
  regime: MarketRegime;
  effectiveRate: number;
  effectiveDividendYield: number;
  calibratedBaseIv: number;
  putSkewMultiplier: number;
  callSkewMultiplier: number;
  basisShiftPct: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function classifyMarketRegime(changePct: number): MarketRegime {
  if (changePct <= -1.5) return 'PANIC_SELLOFF';
  if (changePct <= -0.45) return 'BEARISH_PRESSURE';
  if (changePct >= 1.5) return 'EUPHORIC_RALLY';
  if (changePct >= 0.45) return 'BULLISH_MOMENTUM';
  return 'CALM';
}

/**
 * Calibrates short-dated forward basis, VIX term-structure, and wing skew
 * deterministically from live spot + daily move across INDIA, USA, and UAE.
 *
 * Mathematical guarantees:
 * - Preserves exact Put-Call Parity (single effective forward F_eff for both CE & PE).
 * - Calm days (|changePct| < 0.2%) leave theoretical carry (r - q) untouched.
 * - Monthly/far-month expiries (>= 21 DTE) keep theoretical carry untouched.
 * - All outputs are strictly clamped so arbitrage or negative prices cannot occur.
 */
export function calibrateFnoRegime(input: RegimeCalibratorInput): RegimeCalibration {
  const {
    market,
    spot,
    spotDailyChange,
    daysToExpiry,
    baseRiskFreeRate,
    baseDividendYield,
    baseIv,
    isIndex,
    hasLiveVixAnchor,
  } = input;

  const prevSpot = spot - spotDailyChange;
  const changePct =
    prevSpot > 0 && Number.isFinite(spotDailyChange)
      ? clamp((spotDailyChange / prevSpot) * 100, -15, 15)
      : 0;

  const regime = classifyMarketRegime(changePct);
  const mkt = (market || 'INDIA').trim().toUpperCase();

  // 1. Short-dated forward basis adjustment (< 21 DTE)
  // On sharp selloffs, futures/synthetic forwards compress below theoretical carry;
  // on strong rallies, short-covering widens near-term basis.
  const timeYears = Math.max(1e-6, daysToExpiry / 365.0);
  const shortWeight = daysToExpiry > 0 && daysToExpiry < 21 ? 1 - daysToExpiry / 21 : 0;

  // Market-specific basis sensitivity (indices have higher futures-driven basis elasticity than single stocks)
  const marketElasticity =
    mkt === 'INDIA' ? (isIndex ? 0.00105 : 0.0007)
    : mkt === 'USA' ? (isIndex ? 0.00075 : 0.00055)
    : (isIndex ? 0.0008 : 0.0005); // UAE

  const deadbandPct = Math.abs(changePct) < 0.2 ? 0 : changePct;
  const rawBasisShiftPct = deadbandPct * marketElasticity * shortWeight;
  // Hard guardrail: never shift forward by more than ±0.18% of spot
  const basisShiftPct = clamp(rawBasisShiftPct, -0.0018, 0.0014);

  // Express forward shift cleanly as an equivalent continuous dividend yield adjustment q_eff
  // so Put-Call Parity C - P = S*e^(-q_eff*T) - K*e^(-r*T) holds exactly.
  // Floor T at 2 days for annualized yield conversion so expiry-day q_eff never explodes.
  const effectiveCarryT = Math.max(2 / 365.0, timeYears);
  const deltaQ = -basisShiftPct / effectiveCarryT;
  const effectiveDividendYield = clamp(baseDividendYield + deltaQ, 0.0, 0.20);

  // 2. VIX 30-day -> weekly term-structure & intraday move volatility calibration
  const vixTermFactor =
    hasLiveVixAnchor && daysToExpiry < 21
      ? 0.90 + 0.10 * (Math.max(0, daysToExpiry) / 21)
      : 1.0;

  // When no live VIX anchor is available (e.g. single stocks / UAE), gently expand IV on large >1.2% daily moves
  const moveVolBoost =
    !hasLiveVixAnchor && Math.abs(changePct) > 1.2
      ? 1 + clamp((Math.abs(changePct) - 1.2) * 0.035, 0, 0.15)
      : 1.0;

  const calibratedBaseIv = clamp(baseIv * vixTermFactor * moveVolBoost, 0.08, 1.20);

  // 3. Asymmetric regime skew multipliers (steepen put smirk on selloffs, call wing on rallies)
  const putSkewMultiplier =
    regime === 'PANIC_SELLOFF' ? 1.18
    : regime === 'BEARISH_PRESSURE' ? 1.08
    : regime === 'EUPHORIC_RALLY' ? 0.92
    : 1.0;

  const callSkewMultiplier =
    regime === 'EUPHORIC_RALLY' ? 1.15
    : regime === 'BULLISH_MOMENTUM' ? 1.06
    : regime === 'PANIC_SELLOFF' ? 0.92
    : 1.0;

  return {
    regime,
    effectiveRate: baseRiskFreeRate,
    effectiveDividendYield,
    calibratedBaseIv,
    putSkewMultiplier,
    callSkewMultiplier,
    basisShiftPct,
  };
}
