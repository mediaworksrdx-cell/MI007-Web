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
const {
  calculateBSPrice,
  calculateBSGreeksUnrounded,
  calculateAmericanPrice,
  cdfNormal,
  solveImpliedVolatility,
} = require('../lib/fno/blackScholes');

const { calibrateFnoRegime } = require('../lib/fno/regimeCalibrator');

let passed = 0;
const total = 22;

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

// 7. F10: Centralized BSM config, updated RBI/Fed rates, stock & index dividend yields, and Put-Call Parity
run('F10 Centralized BSM config, updated rates (5.5%/3.9%), dividend yields, and Put-Call Parity', () => {
  const idxParams = getBsmPricingParams('NIFTY 50', 'INDIA');
  const eqParams = getBsmPricingParams('RELIANCE', 'INDIA');
  const usIdxParams = getBsmPricingParams('SPX', 'USA');
  const usEqParams = getBsmPricingParams('AAPL', 'USA');
  assert.strictEqual(idxParams.riskFreeRate, 0.055);
  assert.strictEqual(idxParams.dividendYield, 0.012);
  assert.strictEqual(idxParams.exerciseStyle, 'EUROPEAN');
  assert.strictEqual(eqParams.dividendYield, 0.004);
  assert.strictEqual(eqParams.exerciseStyle, 'EUROPEAN');
  assert.strictEqual(usIdxParams.riskFreeRate, 0.039);
  assert.strictEqual(usIdxParams.exerciseStyle, 'EUROPEAN');
  assert.strictEqual(usEqParams.exerciseStyle, 'AMERICAN');

  const ch = generateOptionChain('NIFTY 50');
  assert.strictEqual(ch.provenance?.dividendYield, 0.012);

  // Put-Call Parity: C - P = S*e^(-qT) - K*e^(-rT)
  const S = 25000, K = 25000, T = 30 / 365, r = 0.055, q = 0.012, sigma = 0.15;
  const c = calculateBSPrice('CE', { spot: S, strike: K, timeYears: T, rate: r, dividendYield: q, volatility: sigma });
  const p = calculateBSPrice('PE', { spot: S, strike: K, timeYears: T, rate: r, dividendYield: q, volatility: sigma });
  const lhs = c - p;
  const rhs = S * Math.exp(-q * T) - K * Math.exp(-r * T);
  assert.ok(Math.abs(lhs - rhs) < 1e-10, `Put-Call Parity violated: ${lhs} vs ${rhs}`);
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

// 10. Color sign & numerical derivative parity (-dGamma/dT / 365)
run('BSM Color has correct sign (+ for ATM) and matches numerical -dGamma/dT', () => {
  const S = 25000, K = 25000, T = 15 / 365, r = 0.055, q = 0.012, sigma = 0.16;
  const g = calculateBSGreeksUnrounded('CE', { spot: S, strike: K, timeYears: T, rate: r, dividendYield: q, volatility: sigma });
  const h = 1e-6;
  const gPlus = calculateBSGreeksUnrounded('CE', { spot: S, strike: K, timeYears: T + h, rate: r, dividendYield: q, volatility: sigma }).gamma;
  const gMinus = calculateBSGreeksUnrounded('CE', { spot: S, strike: K, timeYears: T - h, rate: r, dividendYield: q, volatility: sigma }).gamma;
  const numColor = -((gPlus - gMinus) / (2 * h)) / 365.0;
  assert.ok(g.color > 0, `Expected positive ATM color as expiry approaches, got ${g.color}`);
  assert.ok(Math.abs(g.color - numColor) < 1e-8, `Color mismatch: analytical=${g.color} vs numerical=${numColor}`);
});

// 11. No 53-minute expiry cliff (smooth pricing down to T=1e-9)
run('No 53-minute expiry cliff (ATM NIFTY at 0.8h stays continuous with 0.9h)', () => {
  const p09 = calculateBSPrice('CE', { spot: 25000, strike: 25000, timeYears: 0.9 / 8760, rate: 0.055, dividendYield: 0.012, volatility: 0.15 });
  const p08 = calculateBSPrice('CE', { spot: 25000, strike: 25000, timeYears: 0.8 / 8760, rate: 0.055, dividendYield: 0.012, volatility: 0.15 });
  assert.ok(p09 > 10 && p08 > 10, `Expected smooth intraday ATM prices (>10), got p09=${p09.toFixed(2)}, p08=${p08.toFixed(2)}`);
  assert.ok(p08 < p09 && p09 - p08 < 2.0, `Unexpected cliff between 0.9h (${p09}) and 0.8h (${p08})`);
});

// 12. High-precision Cody CDF & dividend-aware IV solver
run('High-precision CDF (deep tail) & dividend-aware solveImpliedVolatility', () => {
  assert.strictEqual(cdfNormal(0), 0.5);
  // True Phi(-6) = 9.865876450376946e-10
  const tailRelErr = Math.abs(cdfNormal(-6) - 9.865876450376946e-10) / 9.865876450376946e-10;
  assert.ok(tailRelErr < 1e-8, `Deep tail CDF relative error too high: ${tailRelErr}`);

  const trueVol = 0.22;
  const price = calculateBSPrice('CE', { spot: 25000, strike: 25200, timeYears: 45 / 365, rate: 0.055, dividendYield: 0.03, volatility: trueVol });
  const solved = solveImpliedVolatility(price, 'CE', 25000, 25200, 45 / 365, 0.055, 0.03);
  assert.ok(Math.abs(solved - trueVol) < 1e-5, `IV solver missed true 0.22 with q=3%: got ${solved}`);
  assert.ok(Number.isNaN(solveImpliedVolatility(-5, 'CE', 25000, 25000, 30 / 365)), 'Invalid price must return NaN');
});

// 13. Fractional time-to-expiry per market (15:30 IST vs 16:00 ET)
run('Fractional TTE per market (6h left = 0.25d on NSE; USA closes 16:00 ET)', () => {
  // 09:30 IST on expiry day -> exactly 6 hours (0.25 days) before 15:30 IST close
  const refIst = Date.parse('29 DEC 2026 09:30:00 GMT+0530');
  const dteIndia = parseExpiryDaysToExpiry('29 DEC 2026', refIst, 'INDIA');
  assert.ok(Math.abs(dteIndia - 0.25) < 1e-5, `Expected 0.25d at 09:30 IST, got ${dteIndia}`);

  // 10:00 EST (GMT-0500) on expiry day -> exactly 6 hours (0.25 days) before 16:00 EST close
  const refEst = Date.parse('18 DEC 2026 10:00:00 GMT-0500');
  const dteUsa = parseExpiryDaysToExpiry('18 DEC 2026', refEst, 'USA');
  assert.ok(Math.abs(dteUsa - 0.25) < 1e-5, `Expected 0.25d at 10:00 EST, got ${dteUsa}`);
});

// 14. American CRR pricer captures early-exercise premium on ITM US stock puts
run('American CRR pricer prices ITM US stock puts above European BSM', () => {
  const params = { spot: 100, strike: 130, timeYears: 1.0, rate: 0.039, dividendYield: 0.0, volatility: 0.25 };
  const euroPut = calculateBSPrice('PE', { ...params, exerciseStyle: 'EUROPEAN' });
  const amerPut = calculateAmericanPrice('PE', params);
  assert.ok(amerPut >= 30.0, `American ITM put must be >= intrinsic (30), got ${amerPut}`);
  assert.ok(amerPut > euroPut * 1.03, `Expected American ITM put (${amerPut.toFixed(2)}) > European (${euroPut.toFixed(2)}) by >3%`);

  // Non-dividend American call equals European call
  const euroCall = calculateBSPrice('CE', { ...params, exerciseStyle: 'EUROPEAN' });
  const amerCall = calculateAmericanPrice('CE', params);
  assert.ok(Math.abs(amerCall - euroCall) < 1e-6, `Non-dividend American call should equal European call`);
});

// 15. American CRR tree-node gamma is smooth & accurate (no 0.150 oscillation on 1-year ATM put)
run('American CRR tree-node gamma is accurate (1-year ATM put ~0.016-0.035, no node-spacing spike)', () => {
  const params = { spot: 100, strike: 100, timeYears: 1.0, rate: 0.039, dividendYield: 0.0, volatility: 0.25 };
  const euroG = calculateBSGreeksUnrounded('PE', { ...params, exerciseStyle: 'EUROPEAN' });
  const amerG = calculateBSGreeksUnrounded('PE', { ...params, exerciseStyle: 'AMERICAN' });
  // True 1-year ATM American put gamma (~0.016-0.018 at S=100, sigma=25%) must be close to European (~0.0157), never 0.150!
  assert.ok(amerG.gamma > 0 && amerG.gamma < euroG.gamma * 1.35, `American gamma spiked: amer=${amerG.gamma} vs euro=${euroG.gamma}`);
  assert.ok(amerG.gamma > euroG.gamma * 0.85, `American gamma too low: amer=${amerG.gamma} vs euro=${euroG.gamma}`);
});

// 16. US ETFs (SPY, QQQ, DIA, IWM) resolve as USA market with American style & US dividend yields
run('US ETFs (SPY, QQQ, DIA, IWM) resolve as USA market with American style & US dividend yields', () => {
  const spy = findFnoInstrument('SPY');
  assert.strictEqual(spy.market, 'USA', `Expected SPY market=USA, got ${spy.market}`);
  assert.strictEqual(spy.lotSize, 100);
  const spyParams = getBsmPricingParams(spy.symbol, spy.market);
  assert.strictEqual(spyParams.riskFreeRate, 0.039);
  assert.strictEqual(spyParams.dividendYield, 0.0125);
  assert.strictEqual(spyParams.exerciseStyle, 'AMERICAN');

  const qqq = findFnoInstrument('QQQ');
  assert.strictEqual(qqq.market, 'USA');
  assert.strictEqual(getBsmPricingParams(qqq.symbol, qqq.market).dividendYield, 0.006);
});

// 17. Per-stock baseline IV & 1/sqrt(T) time-scaled OTM skew
run('Per-stock baseline IV (NVDA=46%, TSLA=54%, RELIANCE=22%) & 1/sqrt(T) OTM skew steepening', () => {
  assert.strictEqual(getBsmPricingParams('NVDA', 'USA').defaultBaseIv, 0.46);
  assert.strictEqual(getBsmPricingParams('TSLA', 'USA').defaultBaseIv, 0.54);
  assert.strictEqual(getBsmPricingParams('RELIANCE', 'INDIA').defaultBaseIv, 0.22);

  const nifty = findFnoInstrument('NIFTY 50');
  const nearChain = generateOptionChain('NIFTY 50', nifty.expiries[0], 25000);
  const farChain = generateOptionChain('NIFTY 50', nifty.expiries[nifty.expiries.length - 1], 25000);
  // Compare deep OTM put (~5% below ATM) IV: near-term expiry must have steeper wing than far-term
  const nearOtmPut = nearChain.strikes.find((s) => s.strike <= 24500);
  const farOtmPut = farChain.strikes.find((s) => s.strike === nearOtmPut.strike);
  assert.ok(nearOtmPut && farOtmPut, 'Expected matching OTM strike in near & far chains');
  assert.ok(
    nearOtmPut.put.impliedVolatility > farOtmPut.put.impliedVolatility,
    `Expected near-term OTM put IV (${nearOtmPut.put.impliedVolatility}) > far-term (${farOtmPut.put.impliedVolatility})`
  );
});

// 18. Dynamic US stock lookup via marketHint='USA' never falls back to NIFTY 50
run('Dynamic US stock lookup (PLTR, USA) gets USA market, 3.9% rate & American style', () => {
  const pltr = findFnoInstrument('PLTR', 'USA');
  assert.strictEqual(pltr.symbol, 'PLTR');
  assert.strictEqual(pltr.market, 'USA');
  assert.strictEqual(pltr.lotSize, 100);
  const p = getBsmPricingParams(pltr.symbol, pltr.market);
  assert.strictEqual(p.riskFreeRate, 0.039);
  assert.strictEqual(p.exerciseStyle, 'AMERICAN');
  assert.strictEqual(p.defaultBaseIv, 0.26);
});

// 19. Option daily CHNG matches direction of live underlying change (down day -> red calls, green puts)
run('Option CHNG uses exact BSM revaluation from liveChange (down day -> negative CE, positive PE)', () => {
  const ch = generateOptionChain('NIFTY 50', undefined, 25670, 0.161, -223.25);
  const atm = ch.strikes.find((s) => s.isATM);
  assert.ok(atm, 'Expected ATM strike');
  assert.ok(atm.call.change < -100, `Expected negative ATM call change on -223pt drop, got ${atm.call.change}`);
  // Magnitude depends on DTE (1-day theta is included in the revaluation), so assert direction only.
  assert.ok(atm.put.change > 0, `Expected positive ATM put change on -223pt drop, got ${atm.put.change}`);
});

// 20. 30-day VIX term-structure scaling discounts short-dated weekly ATM IV (<21 DTE) vs monthly
run('VIX term-structure scaling trims 30d VIX on weekly (<21 DTE) while keeping monthly at full VIX', () => {
  const nifty = findFnoInstrument('NIFTY 50');
  const weekly = generateOptionChain('NIFTY 50', nifty.expiries[0], 25670, 0.161, -223.25);
  const monthly = generateOptionChain('NIFTY 50', nifty.expiries[1], 25670, 0.161, -223.25);
  const wAtm = weekly.strikes.find((s) => s.isATM);
  const mAtm = monthly.strikes.find((s) => s.isATM);
  assert.ok(wAtm && mAtm);
  assert.ok(
    wAtm.call.impliedVolatility < mAtm.call.impliedVolatility,
    `Expected weekly ATM IV (${wAtm.call.impliedVolatility}%) < monthly (${mAtm.call.impliedVolatility}%) under 30d VIX`
  );
});

// 21. Universal Market-Regime Calibrator across INDIA, USA, and UAE
run('Universal Regime Calibrator adapts basis & skew across INDIA, USA, and UAE', () => {
  for (const mkt of ['INDIA', 'USA', 'UAE']) {
    const calm = calibrateFnoRegime({
      symbol: mkt === 'INDIA' ? 'NIFTY 50' : mkt === 'USA' ? 'SPX' : 'DFMGI',
      market: mkt,
      spot: 1000,
      spotDailyChange: 0,
      daysToExpiry: 6,
      baseRiskFreeRate: mkt === 'INDIA' ? 0.055 : 0.039,
      baseDividendYield: 0.012,
      baseIv: 0.16,
      isIndex: true,
      hasLiveVixAnchor: false,
    });
    const selloff = calibrateFnoRegime({
      symbol: mkt === 'INDIA' ? 'NIFTY 50' : mkt === 'USA' ? 'SPX' : 'DFMGI',
      market: mkt,
      spot: 985,
      spotDailyChange: -15,
      daysToExpiry: 6,
      baseRiskFreeRate: mkt === 'INDIA' ? 0.055 : 0.039,
      baseDividendYield: 0.012,
      baseIv: 0.16,
      isIndex: true,
      hasLiveVixAnchor: false,
    });
    const monthly = calibrateFnoRegime({
      symbol: mkt === 'INDIA' ? 'NIFTY 50' : mkt === 'USA' ? 'SPX' : 'DFMGI',
      market: mkt,
      spot: 985,
      spotDailyChange: -15,
      daysToExpiry: 30,
      baseRiskFreeRate: mkt === 'INDIA' ? 0.055 : 0.039,
      baseDividendYield: 0.012,
      baseIv: 0.16,
      isIndex: true,
      hasLiveVixAnchor: false,
    });
    assert.strictEqual(calm.regime, 'CALM');
    assert.strictEqual(calm.effectiveDividendYield, 0.012, `${mkt} calm day must preserve base q`);
    assert.ok(selloff.effectiveDividendYield > calm.effectiveDividendYield, `${mkt} selloff must compress short-dated forward`);
    assert.strictEqual(monthly.effectiveDividendYield, 0.012, `${mkt} >=21 DTE must keep base carry`);
  }
});

// 22. Selloff regime calibration narrows Call/Put split while keeping straddle & parity intact
run('Selloff regime narrows NIFTY weekly Call/Put split vs calm without breaking straddle', () => {
  const nifty = findFnoInstrument('NIFTY 50');
  const calmCh = generateOptionChain('NIFTY 50', nifty.expiries[0], 25670, 0.161, 0);
  const sellCh = generateOptionChain('NIFTY 50', nifty.expiries[0], 25670, 0.161, -223.25);
  const cAtm = calmCh.strikes.find((s) => s.isATM);
  const sAtm = sellCh.strikes.find((s) => s.isATM);
  assert.ok(cAtm && sAtm);
  assert.ok(sAtm.call.ltp < cAtm.call.ltp, 'Selloff must lower weekly Call forward bias');
  assert.ok(sAtm.put.ltp > cAtm.put.ltp, 'Selloff must raise weekly Put forward bias');
  const calmStraddle = cAtm.call.ltp + cAtm.put.ltp;
  const sellStraddle = sAtm.call.ltp + sAtm.put.ltp;
  assert.ok(Math.abs(sellStraddle - calmStraddle) < 5.0, `Straddle should remain consistent: ${sellStraddle} vs ${calmStraddle}`);
});

console.log(`\nALL ${passed}/${total} F&O AUDIT REGRESSION TESTS PASSED!`);
