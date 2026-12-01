'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const {
  getSupportedFnoInstruments,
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
const total = 9;

function run(label, fn) {
  fn();
  passed++;
  console.log(`PASS [${passed}/${total}] ${label}`);
}

// 1. F1: Dynamic IST expiries + NSE Tuesday / BSE Thursday + holiday shift + zero stale literals
run('F1 Dynamic IST expiries (NSE Tue / BSE Thu), holiday shift, 0 stale literals', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'fno', 'fnoDataService.ts'), 'utf8');
  assert.strictEqual((src.match(/2[067] NOV 2026/g) || []).length, 0, 'Found stale NOV 2026 expiry literal in fnoDataService.ts');

  for (const inst of getSupportedFnoInstruments()) {
    assert.ok(inst.expiries.length >= 3, `${inst.symbol} must have >= 3 expiries`);
    assert.ok(parseExpiryDaysToExpiry(inst.currentExpiry) > 0, `${inst.symbol} currentExpiry must be in the future`);
  }
  // Check NSE expiries land on Tuesday (2) or Monday (1) if shifted off holiday
  const nifty = findFnoInstrument('NIFTY 50');
  for (const exp of nifty.expiries) {
    const dow = new Date(`${exp} 12:00:00 GMT+0530`).getUTCDay();
    assert.ok(dow === 2 || dow === 1, `Expected NIFTY expiry ${exp} on Tue/Mon, got dow=${dow}`);
  }
  // Check BSE SENSEX expiries land on Thursday (4) or Wednesday (3) if shifted off holiday
  const sensex = findFnoInstrument('SENSEX');
  for (const exp of sensex.expiries) {
    const dow = new Date(`${exp} 12:00:00 GMT+0530`).getUTCDay();
    assert.ok(dow === 4 || dow === 3, `Expected SENSEX expiry ${exp} on Thu/Wed, got dow=${dow}`);
  }
  // 26 Jan 2027 is Republic Day (Tuesday) -> must shift back to Monday 25 JAN 2027
  const jan2027 = calculateNSEMonthlyExpiryDate(2027, 0, 2);
  assert.strictEqual(jan2027, '25 JAN 2027', `Expected Republic Day shift to 25 JAN 2027, got ${jan2027}`);
});

// 2. F2: Index & catalog stock lot sizes
run('F2 Index & NSE stock lot sizes (NIFTY=65, FINNIFTY=60, RELIANCE=250)', () => {
  const nifty = findFnoInstrument('NIFTY 50');
  const finnifty = findFnoInstrument('FINNIFTY');
  const relianceFromCatalog = convertZerodhaToFnoInstrument({
    symbol: 'RELIANCE',
    name: 'Reliance Industries',
    exchange: 'NSE',
    token: 738561,
  });
  assert.strictEqual(nifty.lotSize, 65, `Expected NIFTY lotSize 65, got ${nifty.lotSize}`);
  assert.strictEqual(finnifty.lotSize, 60, `Expected FINNIFTY lotSize 60, got ${finnifty.lotSize}`);
  assert.strictEqual(relianceFromCatalog.lotSize, 250);
  assert.strictEqual(relianceFromCatalog.lotSizeEstimated, false);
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

// 4. F4: Active chain accumulates OI/Volume, computes real PCR, and has distinct Call/Put walls
run('F4 Active chain accumulates OI & volume, exact PCR, distinct Call/Put walls', () => {
  const ch = generateOptionChain('NIFTY 50');
  assert.ok(ch.strikes.length >= 21, 'Expected active strikes');
  assert.ok(ch.totalCallOI > 0, 'totalCallOI must be > 0');
  assert.ok(ch.totalPutOI > 0, 'totalPutOI must be > 0');
  assert.ok(ch.totalCallVolume > 0, 'totalCallVolume must be > 0');
  assert.ok(ch.totalPutVolume > 0, 'totalPutVolume must be > 0');
  assert.ok(ch.pcr !== null && ch.pcr !== 1.0, `Expected real PCR != 1.00, got ${ch.pcr}`);
  assert.ok(
    ch.highestCallOIStrike !== null &&
      ch.highestPutOIStrike !== null &&
      ch.highestCallOIStrike !== ch.highestPutOIStrike,
    `Expected distinct Call (${ch.highestCallOIStrike}) and Put (${ch.highestPutOIStrike}) OI walls`
  );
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

// 9. F10 (Item 3): Live India VIX / CBOE VIX anchor shifts ATM IV & marks LIVE_VIX_ANCHORED_SKEW
run('F10 Live VIX anchor shifts ATM IV and records LIVE_VIX_ANCHORED_SKEW provenance', () => {
  const baseChain = generateOptionChain('NIFTY 50', undefined, 25000);
  const vixChain = generateOptionChain('NIFTY 50', undefined, 25000, 0.24);
  assert.strictEqual(baseChain.provenance?.ivSurfaceSource, 'PARAMETRIC_SKEW_MODEL');
  assert.strictEqual(vixChain.provenance?.ivSurfaceSource, 'LIVE_VIX_ANCHORED_SKEW');
  const atmBase = baseChain.strikes.find((s) => s.isATM);
  const atmVix = vixChain.strikes.find((s) => s.isATM);
  assert.ok(atmBase && atmVix);
  assert.ok(atmVix.call.impliedVolatility > atmBase.call.impliedVolatility + 5, 'VIX 24% must raise ATM IV above baseline');
  assert.ok(atmVix.call.ltp > atmBase.call.ltp, 'Higher VIX must raise ATM option theoretical price');
});

console.log(`\nALL ${passed}/${total} F&O AUDIT REGRESSION TESTS PASSED!`);
