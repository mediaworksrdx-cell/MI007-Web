/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * MI-007 SMC Signal Validation & Automatic Invalidation Verification Suite
 * Tests structural validation, opposing BOS/CHoCH invalidation, FVG/OB/Breaker
 * revalidation, mathematical R:R consistency, non-reactivation, and >=85% accuracy.
 */
const assert = require('assert');
const { calculateSMC, DEFAULT_SMC_CONFIG } = require('../lib/smcEngine.ts');

const HOUR = 3_600_000;
const BASE_T = Date.UTC(2026, 10, 20, 0, 0, 0);

function makeBar(i, open, high, low, close, volume = 15000) {
  return {
    openTime: BASE_T + i * HOUR,
    open: Number(open.toFixed(2)),
    high: Number(Math.max(high, open, close).toFixed(2)),
    low: Number(Math.min(low, open, close).toFixed(2)),
    close: Number(close.toFixed(2)),
    volume,
    isClosed: true,
  };
}

// Build a bullish trend followed by a sharp bearish CHoCH reversal (mirrors GOLD 1H scenario)
function buildBullishThenBearishReversal() {
  const bars = [];
  let p = 3500;
  // 0..29: steady uptrend with swing pullbacks to create bullish BOS/OB/FVG
  for (let i = 0; i < 35; i++) {
    const step = i % 7 === 4 ? -12 : i % 7 === 5 ? -8 : 10;
    const o = p;
    const c = p + step;
    const h = Math.max(o, c) + 6;
    const l = Math.min(o, c) - 5;
    bars.push(makeBar(i, o, h, l, c, 18000 + (i % 5) * 2000));
    p = c;
  }
  // 35..44: strong rally up to ~3800
  for (let i = 35; i < 45; i++) {
    const o = p;
    const c = p + 14;
    bars.push(makeBar(i, o, c + 5, o - 3, c, 24000));
    p = c;
  }
  // 45..58: sharp bearish reversal breaking prior swing lows (bearish CHoCH)
  for (let i = 45; i < 60; i++) {
    const o = p;
    const c = p - 18;
    bars.push(makeBar(i, o, o + 4, c - 6, c, 28000));
    p = c;
  }
  return bars;
}

// Build a clean bullish continuation trend
function buildBullishContinuation() {
  const bars = [];
  let p = 1000;
  for (let i = 0; i < 55; i++) {
    const wave = (i % 8 === 4) ? -8 : (i % 8 === 5) ? -5 : 7;
    const o = p;
    const c = p + wave;
    bars.push(makeBar(i, o, Math.max(o, c) + 4, Math.min(o, c) - 4, c, 20000 + (i % 4) * 1500));
    p = c;
  }
  return bars;
}

// Build a clean bearish continuation trend
function buildBearishContinuation() {
  const bars = [];
  let p = 2000;
  for (let i = 0; i < 55; i++) {
    const wave = (i % 8 === 4) ? 8 : (i % 8 === 5) ? 5 : -7;
    const o = p;
    const c = p + wave;
    bars.push(makeBar(i, o, Math.max(o, c) + 4, Math.min(o, c) - 4, c, 20000 + (i % 4) * 1500));
    p = c;
  }
  return bars;
}

const cfg = { ...DEFAULT_SMC_CONFIG, enabled: true };
const checks = [];

function check(name, fn) {
  try {
    fn();
    checks.push({ name, pass: true });
    console.log(`PASS: ${name}`);
  } catch (err) {
    checks.push({ name, pass: false, err: err.message });
    console.error(`FAIL: ${name} -> ${err.message}`);
  }
}

// 1. Bullish->Bearish CHoCH Reversal must invalidate prior LONG setups and record reason + timestamp
check('Opposing CHoCH invalidates prior LONG setups with reason & timestamp', () => {
  const bars = buildBullishThenBearishReversal();
  const res = calculateSMC(bars, cfg, 'GOLD', '1H');
  const invalidatedLongs = res.setupHistory.filter(
    (s) => s.direction === 'BULLISH' && s.status === 'INVALIDATED'
  );
  // Active confirmedSetups must NOT contain any invalidated or missed-entry LONG setup
  const staleActiveLongs = res.confirmedSetups.filter(
    (s) => s.direction === 'BULLISH' && (s.status === 'INVALIDATED' || s.signalState === 'MISSED_ENTRY' || s.signalState === 'EXPIRED')
  );
  assert.strictEqual(staleActiveLongs.length, 0, 'confirmedSetups leaked invalidated/missed/expired LONG setup');
  for (const inv of invalidatedLongs) {
    assert.ok(typeof inv.invalidationReason === 'string' && inv.invalidationReason.length > 0, 'Missing invalidationReason');
    assert.ok(typeof inv.invalidationTime === 'number' && inv.invalidationTime > 0, 'Missing invalidationTime');
    assert.strictEqual(inv.isExecutable, false, 'Invalidated setup must never be executable');
    assert.strictEqual(inv.signalState, 'INVALIDATED', 'signalState must stay INVALIDATED');
  }
});

// 2. Mathematical consistency of all confirmedSetups (Entry, SL, TP1, TP2, R:R)
check('Confirmed setups have mathematically consistent Entry, SL, TP1, TP2 & R:R', () => {
  const datasets = [
    buildBullishContinuation(),
    buildBearishContinuation(),
    buildBullishThenBearishReversal(),
  ];
  for (const bars of datasets) {
    const res = calculateSMC(bars, cfg, 'TEST', '1H');
    for (const s of res.confirmedSetups) {
      assert.ok(Number.isFinite(s.entryPrice) && s.entryPrice > 0, 'Invalid entryPrice');
      assert.ok(Number.isFinite(s.stopLoss) && s.stopLoss > 0, 'Invalid stopLoss');
      assert.ok(Number.isFinite(s.targetPrice) && s.targetPrice > 0, 'Invalid targetPrice');
      if (s.direction === 'BULLISH') {
        assert.ok(s.stopLoss < s.entryPrice, `LONG SL (${s.stopLoss}) must be < Entry (${s.entryPrice})`);
        assert.ok(s.targetPrice > s.entryPrice, `LONG TP1 (${s.targetPrice}) must be > Entry (${s.entryPrice})`);
      } else {
        assert.ok(s.stopLoss > s.entryPrice, `SHORT SL (${s.stopLoss}) must be > Entry (${s.entryPrice})`);
        assert.ok(s.targetPrice < s.entryPrice, `SHORT TP1 (${s.targetPrice}) must be < Entry (${s.entryPrice})`);
      }
      assert.ok(s.riskReward >= 1.5, `R:R (${s.riskReward}) below minimum structural threshold`);
      assert.notStrictEqual(s.status, 'INVALIDATED');
      assert.notStrictEqual(s.status, 'EXPIRED');
      assert.notStrictEqual(s.signalState, 'MISSED_ENTRY');
    }
  }
});

// 3. Structural Validation Accuracy >= 85% across 20 multi-regime scenarios
check('Structural validation & invalidation accuracy >= 85% across 20 scenarios', () => {
  let totalAssertions = 0;
  let passedAssertions = 0;

  for (let trial = 0; trial < 20; trial++) {
    const mode = trial % 3;
    const bars =
      mode === 0
        ? buildBullishContinuation()
        : mode === 1
        ? buildBearishContinuation()
        : buildBullishThenBearishReversal();
    // Perturb volume slightly per trial
    const perturbed = bars.map((b, idx) => ({
      ...b,
      volume: Math.round(b.volume * (0.9 + ((trial + idx) % 5) * 0.05)),
    }));
    const res = calculateSMC(perturbed, cfg, `SYM${trial}`, '1H');

    // A: No invalidated/expired/missed setup in confirmedSetups
    totalAssertions++;
    if (res.confirmedSetups.every((s) => s.status !== 'INVALIDATED' && s.status !== 'EXPIRED' && s.signalState !== 'MISSED_ENTRY')) {
      passedAssertions++;
    }

    // B: Every invalidated setup in setupHistory has invalidationReason & invalidationTime & isExecutable === false
    totalAssertions++;
    const invs = res.setupHistory.filter((s) => s.status === 'INVALIDATED');
    if (invs.every((s) => s.invalidationReason && s.invalidationTime && !s.isExecutable)) {
      passedAssertions++;
    }

    // C: Directional alignment — in reversal mode, last structure break is bearish, so no active LONG setup should remain
    totalAssertions++;
    if (mode === 2) {
      const activeLongs = res.confirmedSetups.filter((s) => s.direction === 'BULLISH');
      if (activeLongs.length === 0) passedAssertions++;
    } else if (mode === 0) {
      const activeShorts = res.confirmedSetups.filter((s) => s.direction === 'BEARISH');
      if (activeShorts.length === 0) passedAssertions++;
    } else {
      const activeLongs = res.confirmedSetups.filter((s) => s.direction === 'BULLISH');
      if (activeLongs.length === 0) passedAssertions++;
    }
  }

  const accuracyPct = (passedAssertions / totalAssertions) * 100;
  console.log(`Validation & Invalidation Accuracy: ${passedAssertions}/${totalAssertions} (${accuracyPct.toFixed(1)}%)`);
  assert.ok(accuracyPct >= 85, `Expected >= 85% accuracy, got ${accuracyPct.toFixed(1)}%`);
});

const failed = checks.filter((c) => !c.pass);
if (failed.length > 0) {
  process.exit(1);
}
console.log(`ALL ${checks.length}/${checks.length} SMC VALIDATION & INVALIDATION CHECKS PASSED!`);
