// ─── Institutional Black-Scholes & American CRR Analytical Engine ────────────
// High-precision European (Generalized BSM) & American (CRR Binomial) Option Pricing,
// 1st/2nd-Order Greeks, and Implied Volatility Solver.

import { Greeks, OptionType } from './fnoTypes';

const INV_SQRT_2PI = 0.3989422804014327; // 1 / sqrt(2 * PI)
const INV_SQRT_2 = 0.7071067811865475; // 1 / sqrt(2)

/**
 * High-precision complementary error function erfc(x) using Cody's rational
 * Chebyshev approximation (W. J. Cody, Math. Comp. 23 (1969), 631-637).
 * Achieves ~1e-15 relative accuracy across the full double-precision domain,
 * including deep tails.
 */
function erfcCody(x: number): number {
  const z = Math.abs(x);
  if (z === 0) return 1.0;

  let res: number;
  if (z <= 0.46875) {
    const z2 = z * z;
    const num =
      ((((1.85777706184603153e-1 * z2 + 3.16112374387056560e00) * z2 +
        1.13864154151050156e02) * z2 +
        3.77485237685302021e02) * z2 +
        3.20937758913846947e03);
    const den =
      ((((1.0 * z2 + 2.36012909523441209e01) * z2 +
        2.44024637934444173e02) * z2 +
        1.28261652607737228e03) * z2 +
        2.84423683343917062e03);
    const erfVal = z * (num / den);
    return x >= 0 ? 1.0 - erfVal : 1.0 + erfVal;
  } else if (z <= 4.0) {
    const num =
      (((((((2.15311535474403846e-8 * z + 5.64188496988670089e-1) * z +
        8.88314979438837594e00) * z +
        6.61191906371416295e01) * z +
        2.98635138197400131e02) * z +
        8.81952221241769090e02) * z +
        1.71204761263407058e03) * z +
        2.05107837782607147e03) * z +
      1.23033935479799725e03;
    const den =
      (((((((1.0 * z + 1.57449261107098347e01) * z +
        1.17693950891312499e02) * z +
        5.37181101862009858e02) * z +
        1.62138957456669019e03) * z +
        3.29079923573345963e03) * z +
        4.36261909014324716e03) * z +
        3.43936767414372164e03) * z +
      1.23033935480374942e03;
    const zsq = Math.floor(z * 16.0) / 16.0;
    const del = (z - zsq) * (z + zsq);
    res = Math.exp(-zsq * zsq) * Math.exp(-del) * (num / den);
  } else {
    if (z >= 26.543) {
      res = 0.0;
    } else {
      const invZ2 = 1.0 / (z * z);
      const num =
        ((((1.63153871373020978e-2 * invZ2 + 3.05326634961232344e-1) * invZ2 +
          3.60344899949804439e-1) * invZ2 +
          1.25781726111229246e-1) * invZ2 +
          1.60837851487422766e-2) * invZ2 +
        6.58749161529837803e-4;
      const den =
        ((((1.0 * invZ2 + 2.56852019228982242e00) * invZ2 +
          1.87295284992346047e00) * invZ2 +
          5.27905102951428412e-1) * invZ2 +
          6.05183413124413191e-2) * invZ2 +
        2.33520497626869185e-3;
      const zsq = Math.floor(z * 16.0) / 16.0;
      const del = (z - zsq) * (z + zsq);
      res = Math.exp(-zsq * zsq) * Math.exp(-del) * ((INV_SQRT_2PI * Math.SQRT2 - invZ2 * (num / den)) / z);
    }
  }

  return x >= 0 ? res : 2.0 - res;
}

// High-precision Cumulative Standard Normal Distribution (~1e-15 accuracy)
export function cdfNormal(x: number): number {
  if (x <= -38.0) return 0.0;
  if (x >= 38.0) return 1.0;
  return 0.5 * erfcCody(-x * INV_SQRT_2);
}

// Probability Density Function of standard normal distribution
export function pdfNormal(x: number): number {
  return INV_SQRT_2PI * Math.exp(-0.5 * x * x);
}

export type ExerciseStyle = 'EUROPEAN' | 'AMERICAN';

export interface BSParams {
  spot: number; // S
  strike: number; // K
  timeYears: number; // T (in years, e.g. 7 days = 7 / 365)
  rate?: number; // Risk-free rate (e.g. 0.055 for 5.50% India RBI repo)
  volatility: number; // sigma (e.g. 0.15 for 15%)
  dividendYield?: number; // q (e.g. 0.012 for 1.2%)
  exerciseStyle?: ExerciseStyle; // 'EUROPEAN' (default) or 'AMERICAN' (US equities/ETFs)
}

interface AmericanTreeResult {
  price: number;
  delta: number;
  gamma: number;
  theta: number;
}

/**
 * Evaluates an American option via Cox-Ross-Rubinstein (CRR) binomial tree and
 * extracts smooth price, delta, gamma, and theta directly from tree nodes at
 * steps 0, 1, and 2 (eliminating finite-difference bump vs. node-spacing noise).
 */
function evaluateAmericanTree(
  type: OptionType,
  params: BSParams,
  steps = 100
): AmericanTreeResult {
  const { spot: S, strike: K, timeYears: T, volatility: sigma } = params;
  const r = params.rate ?? 0.055;
  const q = params.dividendYield ?? 0.0;

  if (S <= 0 || K <= 0) {
    return { price: 0, delta: 0, gamma: 0, theta: 0 };
  }

  const intrinsic = type === 'CE' ? Math.max(0, S - K) : Math.max(0, K - S);
  if (T <= 1e-9 || sigma <= 1e-9) {
    const dfS = Math.exp(-q * T);
    const dfK = Math.exp(-r * T);
    const europeanBound = type === 'CE' ? Math.max(0, S * dfS - K * dfK) : Math.max(0, K * dfK - S * dfS);
    const isITM = type === 'CE' ? S > K : K > S;
    return {
      price: Math.max(intrinsic, europeanBound),
      delta: type === 'CE' ? (isITM ? 1 : 0) : (isITM ? -1 : 0),
      gamma: 0,
      theta: 0,
    };
  }

  const N = Math.max(25, Math.min(250, Math.floor(steps)));
  const dt = T / N;
  const u = Math.exp(sigma * Math.sqrt(dt));
  const d = 1.0 / u;
  const disc = Math.exp(-r * dt);
  const growth = Math.exp((r - q) * dt);
  const p = (growth - d) / (u - d);

  // Guard against degenerate parameters where p falls outside (0, 1)
  if (!Number.isFinite(p) || p <= 0 || p >= 1) {
    const euroPrice = calculateEuropeanBSPrice(type, params);
    const euroG = calculateBSGreeksUnrounded(type, { ...params, exerciseStyle: 'EUROPEAN' });
    return {
      price: Math.max(intrinsic, euroPrice),
      delta: euroG.delta,
      gamma: euroG.gamma,
      theta: euroG.theta,
    };
  }

  const values = new Float64Array(N + 1);
  const u2 = u * u;
  let stepBase = S * Math.pow(d, N);
  let st = stepBase;
  for (let i = 0; i <= N; i++) {
    values[i] = type === 'CE' ? Math.max(0, st - K) : Math.max(0, K - st);
    st *= u2;
  }

  let v2_0 = 0;
  let v2_1 = 0;
  let v2_2 = 0;
  let v1_0 = 0;
  let v1_1 = 0;

  for (let step = N - 1; step >= 0; step--) {
    stepBase *= u; // S * d^step
    st = stepBase;
    for (let i = 0; i <= step; i++) {
      const hold = disc * (p * values[i + 1] + (1.0 - p) * values[i]);
      const ex = type === 'CE' ? Math.max(0, st - K) : Math.max(0, K - st);
      values[i] = hold > ex ? hold : ex;
      st *= u2;
    }
    if (step === 2) {
      v2_0 = values[0];
      v2_1 = values[1];
      v2_2 = values[2];
    } else if (step === 1) {
      v1_0 = values[0];
      v1_1 = values[1];
    }
  }

  const v0 = values[0];
  const su = S * u;
  const sd = S * d;
  const su2 = S * u * u;
  const sd2 = S * d * d;

  const delta = (v1_1 - v1_0) / (su - sd);
  const deltaUp = (v2_2 - v2_1) / (su2 - S);
  const deltaDn = (v2_1 - v2_0) / (S - sd2);
  const gamma = Math.max(0, (deltaUp - deltaDn) / (0.5 * (su2 - sd2)));
  const theta = (v2_1 - v0) / (2.0 * dt * 365.0);

  return { price: v0, delta, gamma, theta };
}

/**
 * Prices an American option via Cox-Ross-Rubinstein (CRR) binomial tree with
 * early exercise check at every node.
 */
export function calculateAmericanPrice(
  type: OptionType,
  params: BSParams,
  steps = 100
): number {
  const q = params.dividendYield ?? 0.0;
  // American call on a non-dividend-paying stock equals European call
  if (type === 'CE' && q <= 1e-12) {
    return calculateEuropeanBSPrice(type, params);
  }
  return evaluateAmericanTree(type, params, steps).price;
}

function calculateEuropeanBSPrice(
  type: OptionType,
  params: BSParams
): number {
  const { spot: S, strike: K, timeYears: T, volatility: sigma } = params;
  const r = params.rate ?? 0.055;
  const q = params.dividendYield ?? 0.0;

  if (S <= 0 || K <= 0) {
    return 0;
  }

  const dfS = Math.exp(-q * T);
  const dfK = Math.exp(-r * T);

  if (T <= 1e-9 || sigma <= 1e-9) {
    // At expiration or zero volatility: discounted intrinsic boundary value
    return type === 'CE' ? Math.max(0, S * dfS - K * dfK) : Math.max(0, K * dfK - S * dfS);
  }

  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r - q + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;

  if (type === 'CE') {
    return S * dfS * cdfNormal(d1) - K * dfK * cdfNormal(d2);
  } else {
    return K * dfK * cdfNormal(-d2) - S * dfS * cdfNormal(-d1);
  }
}

/**
 * Calculates theoretical option price.
 * Uses Generalized Black-Scholes-Merton for European options (default) and
 * Cox-Ross-Rubinstein binomial tree when `exerciseStyle === 'AMERICAN'`.
 */
export function calculateBSPrice(
  type: OptionType,
  params: BSParams
): number {
  if (params.exerciseStyle === 'AMERICAN') {
    return calculateAmericanPrice(type, params);
  }
  return calculateEuropeanBSPrice(type, params);
}

/**
 * Calculates full double-precision first-order and second-order analytical Greeks
 * under Generalized Black-Scholes-Merton (continuous dividend yield q, risk-free rate r).
 * For American options (`exerciseStyle === 'AMERICAN'`), 1st-order Greeks (delta, gamma,
 * theta, vega, rho) are computed via central finite differences on the CRR pricer.
 *
 * Units & Sign Conventions:
 * - delta: dV / dS (per 1.0 spot change)
 * - gamma: d^2V / dS^2 (per 1.0 spot change)
 * - theta: -(dV / dT) / 365 (option value change per 1 calendar day passage of time)
 * - vega:  (dV / dSigma) / 100 (option value change per +1% [+0.01] IV change)
 * - rho:   (dV / dr) / 100 (option value change per +1% [+0.01] interest rate change)
 * - vanna: (dDelta / dSigma) / 100 (Delta change per +1% [+0.01] IV change)
 * - charm: -(dDelta / dT) / 365 (Delta change per 1 calendar day passage of time)
 * - vomma: (dVega / dSigma) / 100 (Vega change per +1% [+0.01] IV change; Volga)
 * - color: -(dGamma / dT) / 365 (Gamma change per 1 calendar day passage of time)
 */
export function calculateBSGreeksUnrounded(
  type: OptionType,
  params: BSParams
): Required<Greeks> {
  const { spot: S, strike: K, timeYears: T, volatility: sigma } = params;
  const r = params.rate ?? 0.055;
  const q = params.dividendYield ?? 0.0;

  if (S <= 0 || K <= 0) {
    return { delta: 0, gamma: 0, theta: 0, vega: 0, rho: 0, vanna: 0, charm: 0, vomma: 0, speed: 0, zomma: 0, color: 0 };
  }

  if (T <= 1e-9 || sigma <= 1e-9) {
    const isITM = type === 'CE' ? S > K : K > S;
    return {
      delta: type === 'CE' ? (isITM ? 1 : 0) : (isITM ? -1 : 0),
      gamma: 0,
      theta: 0,
      vega: 0,
      rho: 0,
      vanna: 0,
      charm: 0,
      vomma: 0,
      speed: 0,
      zomma: 0,
      color: 0,
    };
  }

  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r - q + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;

  const dfS = Math.exp(-q * T);
  const dfK = Math.exp(-r * T);
  const pdfD1 = pdfNormal(d1);

  // 1st-Order Greeks (European BSM analytical)
  let delta = type === 'CE' ? dfS * cdfNormal(d1) : -dfS * cdfNormal(-d1);
  let gamma = (dfS * pdfD1) / (S * sigma * sqrtT);

  const term1 = (-S * dfS * pdfD1 * sigma) / (2 * sqrtT);
  let thetaAnnual: number;
  if (type === 'CE') {
    thetaAnnual = term1 - r * K * dfK * cdfNormal(d2) + q * S * dfS * cdfNormal(d1);
  } else {
    thetaAnnual = term1 + r * K * dfK * cdfNormal(-d2) - q * S * dfS * cdfNormal(-d1);
  }
  let theta = thetaAnnual / 365.0;
  let vega = (S * dfS * sqrtT * pdfD1) / 100.0;
  let rho = type === 'CE'
    ? (K * T * dfK * cdfNormal(d2)) / 100.0
    : (-K * T * dfK * cdfNormal(-d2)) / 100.0;

  // 2nd-Order Greeks (European BSM analytical)
  const vanna = (-dfS * pdfD1 * d2) / (100.0 * sigma);
  const dd1_dT = (2 * (r - q) * T - d2 * sigma * sqrtT) / (2 * T * sigma * sqrtT);
  const charmAnnual = type === 'CE'
    ? q * dfS * cdfNormal(d1) - dfS * pdfD1 * dd1_dT
    : -q * dfS * cdfNormal(-d1) - dfS * pdfD1 * dd1_dT;
  const charm = charmAnnual / 365.0;
  const vomma = (vega * d1 * d2) / (100.0 * sigma);
  const speed = -(gamma / S) * (d1 / (sigma * sqrtT) + 1.0);
  const zomma = (gamma * (d1 * d2 - 1.0)) / (100.0 * sigma);

  // Color: -dGamma / dT per 1 calendar day passage of time (positive for ATM as expiry nears)
  const colorAnnual = gamma * (
    q +
    ((r - q) * d1) / (sigma * sqrtT) +
    (1.0 - d1 * d2) / (2.0 * T)
  );
  const color = colorAnnual / 365.0;

  // For American options (where early exercise is possible: puts, or calls with q > 0),
  // extract smooth delta, gamma, and theta directly from the CRR tree nodes (steps 0..2),
  // and compute vega & rho via central finite differences.
  if (params.exerciseStyle === 'AMERICAN' && (type === 'PE' || q > 1e-12)) {
    const tree = evaluateAmericanTree(type, params, 100);
    delta = tree.delta;
    gamma = tree.gamma;
    theta = tree.theta;

    const dSig = 0.005;
    const pVup = calculateAmericanPrice(type, { ...params, volatility: sigma + dSig }, 80);
    const pVdn = calculateAmericanPrice(type, { ...params, volatility: Math.max(1e-4, sigma - dSig) }, 80);
    vega = (pVup - pVdn) / (2 * dSig * 100.0);

    const dR = 0.001;
    const pRup = calculateAmericanPrice(type, { ...params, rate: r + dR }, 80);
    const pRdn = calculateAmericanPrice(type, { ...params, rate: r - dR }, 80);
    rho = (pRup - pRdn) / (2 * dR * 100.0);
  }

  return {
    delta,
    gamma,
    theta,
    vega,
    rho,
    vanna,
    charm,
    vomma,
    speed,
    zomma,
    color,
  };
}

/**
 * Calculates complete first-order and second-order analytical Greeks (rounded for contract/UI consumption).
 */
export function calculateBSGreeks(
  type: OptionType,
  params: BSParams
): Greeks {
  const raw = calculateBSGreeksUnrounded(type, params);

  return {
    delta: Math.round(raw.delta * 1000) / 1000,
    gamma: Math.round(raw.gamma * 1000000) / 1000000,
    theta: Math.round(raw.theta * 100) / 100,
    vega: Math.round(raw.vega * 100) / 100,
    rho: Math.round(raw.rho * 100) / 100,
    vanna: Math.round(raw.vanna * 10000) / 10000,
    charm: Math.round(raw.charm * 10000) / 10000,
    vomma: Math.round(raw.vomma * 10000) / 10000,
    speed: Math.round(raw.speed * 1000000000) / 1000000000,
    zomma: Math.round(raw.zomma * 1000000) / 1000000,
    color: Math.round(raw.color * 1000000) / 1000000,
  };
}

/**
 * Solves European Implied Volatility given market LTP using Newton-Raphson
 * with bisection fallback. Accounts for continuous dividend yield `q` and
 * returns `NaN` for invalid or arbitrage-violating inputs.
 */
export function solveImpliedVolatility(
  marketPrice: number,
  type: OptionType,
  spot: number,
  strike: number,
  timeYears: number,
  rate = 0.055,
  dividendYield = 0.0
): number {
  if (
    !Number.isFinite(marketPrice) ||
    !Number.isFinite(spot) ||
    !Number.isFinite(strike) ||
    !Number.isFinite(timeYears) ||
    marketPrice <= 0 ||
    spot <= 0 ||
    strike <= 0 ||
    timeYears <= 1e-9
  ) {
    return NaN;
  }

  const dfS = Math.exp(-dividendYield * timeYears);
  const dfK = Math.exp(-rate * timeYears);
  const lowerBound = type === 'CE'
    ? Math.max(0, spot * dfS - strike * dfK)
    : Math.max(0, strike * dfK - spot * dfS);
  const upperBound = type === 'CE' ? spot * dfS : strike * dfK;

  if (marketPrice <= lowerBound + 1e-12 || marketPrice >= upperBound - 1e-12) {
    return NaN;
  }

  let vol = 0.20; // Initial guess: 20%
  const maxIterations = 50;
  const precision = 1e-7;
  const sqrtT = Math.sqrt(timeYears);

  for (let i = 0; i < maxIterations; i++) {
    const p = calculateEuropeanBSPrice(type, {
      spot,
      strike,
      timeYears,
      rate,
      dividendYield,
      volatility: vol,
    });
    const diff = p - marketPrice;
    if (Math.abs(diff) < precision) {
      return Math.max(0.0001, Math.min(vol, 5.0));
    }

    const d1 = (Math.log(spot / strike) + (rate - dividendYield + 0.5 * vol * vol) * timeYears) / (vol * sqrtT);
    const vega = spot * dfS * sqrtT * pdfNormal(d1);

    if (Math.abs(vega) < 1e-10) {
      break; // Vega too small, switch to bisection
    }

    vol = vol - diff / vega;
    if (!Number.isFinite(vol) || vol <= 1e-5 || vol > 5.0) {
      break;
    }
  }

  // Bisection Fallback
  let low = 1e-4;
  let high = 5.0;
  let mid = (low + high) / 2;
  for (let i = 0; i < 60; i++) {
    mid = (low + high) / 2;
    const p = calculateEuropeanBSPrice(type, {
      spot,
      strike,
      timeYears,
      rate,
      dividendYield,
      volatility: mid,
    });
    if (Math.abs(p - marketPrice) < precision) {
      return mid;
    }
    if (p > marketPrice) {
      high = mid;
    } else {
      low = mid;
    }
  }

  return mid;
}
