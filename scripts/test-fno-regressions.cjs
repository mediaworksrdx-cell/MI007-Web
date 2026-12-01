'use strict';

const assert = require('assert');
const {
  SUPPORTED_FNO_INSTRUMENTS,
  findFnoInstrument,
  generateOptionChain,
  getFuturesTermStructure,
  parseExpiryDaysToExpiry,
  convertZerodhaToFnoInstrument,
  calculateNSEMonthlyExpiryDate,
} = require('../lib/fno/fnoDataService');
const { getBsmPricingParams } = require('../lib/fno/fnoConfig');
const { calculateBSPrice } = require('../lib/fno/blackScholes');

let passed = 0;
const total = 8;

function run(label, fn) {
  fn();
  passed++;
  console.log(`PASS [${passed}/${total}] ${label}`);
}

// 1. F1: Dynamic IST expiries + NSE Tuesday / BSE Thursday + holiday shift
run('F1 Dynamic IST expiries & holiday shift (no stale 26 NOV 2026)', () => {
  for (const inst of SUPPORTED_FNO_INSTRUMENTS) {
    assert.ok(inst.expiries.length >= 3, `${inst.symbol} must have >= 3 expiries`);
    assert.ok(!inst.expiries.includes('26 NOV 2026'), `${inst.symbol} still has stale 26 NOV 2026`);
    assert.ok(!inst.expiries.includes('20 NOV 2026'), `${inst.symbol} still has stale 20 NOV 2026`);
    assert.ok(parseExpiryDaysToExpiry(inst.currentExpiry) > 0, `${inst.symbol} currentExpiry must be in the future`);
  }
  // 26 Jan 2027 is Republic Day (Tuesday) -> must shift back to Monday 25 JAN 2027
  const jan2027 = calculateNSEMonthlyExpiryDate(2027, 0, 2);
  assert.strictEqual(jan2027, '25 JAN 2027', `Expected Republic Day shift to 25 JAN 2027, got ${jan2027}`);
});

// 2. F2: Index lot sizes
run('F2 Index lot sizes (NIFTY=65, FINNIFTY=60)', () => {
  const nifty = findFnoInstrument('NIFTY 50');
  const finnifty = findFnoInstrument('FINNIFTY');
  assert.strictEqual(nifty.lotSize, 65, `Expected NIFTY lotSize 65, got ${nifty.lotSize}`);
  assert.strictEqual(finnifty.lotSize, 60, `Expected FINNIFTY lotSize 60, got ${finnifty.lotSize}`);
});

// 3. F3: Expired chains return empty strikes & null OI stats
run('F3 Expired chain returns empty strikes & null PCR/MaxPain/OI walls', () => {
  const expired = generateOptionChain('NIFTY 50', '26 NOV 2026', 25000);
  assert.strictEqual(expired.isExpired, true);
  assert.strictEqual(expired.strikes.length, 0);
  assert.strictEqual(expired.pcr, null);
  assert.strictEqual(expired.maxPain, null);
  assert.strictEqual(expired.highestCallOIStrike, null);
  assert.strictEqual(expired.highestPutOIStrike, null);
});

// 4. F4: Active chain accumulates OI/Volume and computes real PCR
run('F4 Active chain accumulates OI & volume and computes exact PCR', () => {
  const ch = generateOptionChain('NIFTY 50');
  assert.ok(ch.strikes.length >= 21, 'Expected active strikes');
  assert.ok(ch.totalCallOI > 0, 'totalCallOI must be > 0');
  assert.ok(ch.totalPutOI > 0, 'totalPutOI must be > 0');
  assert.ok(ch.totalCallVolume > 0, 'totalCallVolume must be > 0');
  assert.ok(ch.totalPutVolume > 0, 'totalPutVolume must be > 0');
  assert.ok(ch.pcr !== null && ch.pcr !== 1.0, `Expected real PCR != 1.00, got ${ch.pcr}`);
  const expectedPcr = Math.round((ch.totalPutOI / ch.totalCallOI) * 100) / 100;
  assert.strictEqual(ch.pcr, expectedPcr);
});

// 5. F5 & F6: Theoretical futures cost-of-carry formula & label
run('F5 & F6 Theoretical futures term structure & annualized cost of carry', () => {
  const fut = getFuturesTermStructure('NIFTY 50', 25000);
  assert.strictEqual(fut.isTheoretical, true);
  assert.strictEqual(fut.contracts.length, 3);
  for (const c of fut.contracts) {
    assert.strictEqual(c.isTheoretical, true);
    assert.ok((c.daysToExpiry || 0) > 0, `${c.expiry} must have daysToExpiry > 0`);
    const recomputed = ((c.ltp - fut.spotPrice) / fut.spotPrice) * (365 / c.daysToExpiry) * 100;
    assert.ok(
      Math.abs((c.annualizedCarryPct || 0) - recomputed) < 0.05,
      `Carry mismatch on ${c.expiry}: got ${c.annualizedCarryPct}, expected ~${recomputed.toFixed(2)}`
    );
  }
});

// 6. F9: No hash-fabricated prices for unknown tickers
run('F9 Unknown ticker returns spotPrice=0 & feedUnavailable=true (no hash prices)', () => {
  const unknown = convertZerodhaToFnoInstrument({
    symbol: 'UNLISTED_FAKE_TICKER_XYZ',
    name: 'Unlisted Test Co',
    exchange: 'NSE',
    token: 999999,
  });
  assert.strictEqual(unknown.spotPrice, 0);
  assert.strictEqual(unknown.feedUnavailable, true);
  assert.strictEqual(unknown.change, 0);
  assert.strictEqual(unknown.changePct, 0);
});

// 7. F10: Centralized BSM config, index dividend yield q, and Put-Call Parity
run('F10 Centralized BSM config, index dividend yield q=1.2%, and Put-Call Parity', () => {
  const idxParams = getBsmPricingParams('NIFTY 50', 'INDIA');
  const eqParams = getBsmPricingParams('RELIANCE', 'INDIA');
  assert.strictEqual(idxParams.riskFreeRate, 0.068);
  assert.strictEqual(idxParams.dividendYield, 0.012);
  assert.strictEqual(eqParams.dividendYield, 0.0);

  const ch = generateOptionChain('NIFTY 50');
  assert.strictEqual(ch.provenance?.dividendYield, 0.012);

  // Put-Call Parity: C - P = S*e^(-qT) - K*e^(-rT)
  const S = 25000, K = 25000, T = 30 / 365, r = 0.068, q = 0.012, sigma = 0.15;
  const c = calculateBSPrice('CE', { spot: S, strike: K, timeYears: T, rate: r, dividendYield: q, volatility: sigma });
  const p = calculateBSPrice('PE', { spot: S, strike: K, timeYears: T, rate: r, dividendYield: q, volatility: sigma });
  const lhs = c - p;
  const rhs = S * Math.exp(-q * T) - K * Math.exp(-r * T);
  assert.ok(Math.abs(lhs - rhs) < 1e-4, `Put-Call Parity violated: ${lhs} vs ${rhs}`);
});

// 8. F13: parseExpiryDaysToExpiry returns 0 on invalid strings (no silent 13/48/76 fallbacks)
run('F13 parseExpiryDaysToExpiry has no silent hardcoded fallbacks', () => {
  assert.strictEqual(parseExpiryDaysToExpiry(''), 0);
  assert.strictEqual(parseExpiryDaysToExpiry('INVALID'), 0);
  assert.strictEqual(parseExpiryDaysToExpiry('NOV'), 0);
  assert.strictEqual(parseExpiryDaysToExpiry('DEC'), 0);
  assert.strictEqual(parseExpiryDaysToExpiry('JAN'), 0);
});

console.log(`\nALL ${passed}/${total} F&O AUDIT REGRESSION TESTS PASSED!`);
