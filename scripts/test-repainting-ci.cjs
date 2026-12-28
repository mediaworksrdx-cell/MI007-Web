#!/usr/bin/env node
'use strict';

// Register TypeScript CJS loader so `node scripts/test-repainting-ci.cjs` runs standalone in CI.
require('./ts-loader.cjs');

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const { calculateSMC, DEFAULT_SMC_CONFIG } = require(path.resolve('lib/smcEngine.ts'));
const { analyzeMi007Strategy } = require(path.resolve('lib/mi007/mi007Engine.ts'));
const { runMi007Backtest } = require(path.resolve('lib/mi007/mi007Backtest.ts'));
const { MI007_STRATEGY_RULES } = require(path.resolve('lib/mi007/strategyRules.ts'));

const HISTORY_DIR = path.resolve('public/data/history-5y');
const TEST_SYMBOLS = ['AAPL', 'BTC', 'RELIANCE', 'GOLD', 'NIFTY'];

function loadHistory(symbol, maxBars = 200) {
  const filePath = path.join(HISTORY_DIR, `${symbol}.json`);
  assert.ok(fs.existsSync(filePath), `Missing historical dataset: ${filePath}`);
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  assert.ok(Array.isArray(raw) && raw.length >= maxBars, `${symbol} requires >= ${maxBars} bars`);
  return raw.slice(0, maxBars).map((c) => ({
    openTime: Number(c.openTime),
    open: Number(c.open),
    high: Number(c.high),
    low: Number(c.low),
    close: Number(c.close),
    volume: Number(c.volume ?? 0),
    isClosed: true,
  }));
}

function buildPrefixLengths(totalBars) {
  const lens = new Set();
  // Dense 1-bar walk-forward window (tests immediate next-bar repainting)
  for (let k = 120; k <= Math.min(155, totalBars); k += 1) lens.add(k);
  // Wide stride across the full 200-bar dataset
  for (let k = 100; k <= totalBars; k += 5) lens.add(k);
  lens.add(totalBars);
  return [...lens].sort((a, b) => a - b);
}

let totalSwingChecks = 0;
let totalBreakChecks = 0;
let totalSmcLockedChecks = 0;
let totalMi007FrozenChecks = 0;

let swingMutations = 0;
let breakMutations = 0;
let smcLockedMutations = 0;
let mi007FrozenMutations = 0;

const failureSamples = [];
function recordFailure(msg) {
  if (failureSamples.length < 20) failureSamples.push(msg);
}

for (const symbol of TEST_SYMBOLS) {
  const candles = loadHistory(symbol, 200);
  const prefixes = buildPrefixLengths(candles.length);

  const seenSwings = new Map();
  const seenBreaks = new Map();
  const seenSmcLocked = new Map();
  const seenMi007Frozen = new Map();

  for (const k of prefixes) {
    const slice = candles.slice(0, k);

    // 1. SMC Walk-Forward Repainting Audit
    const smc = calculateSMC(slice, { ...DEFAULT_SMC_CONFIG, enabled: true }, symbol, '1D');

    // 1a. Confirmed Swings (must NEVER disappear or mutate index/price/type/confirmationTime)
    const curSwingMap = new Map();
    for (const sw of smc.swings) {
      const key = `${sw.index}|${sw.isHigh ? 'H' : 'L'}|${sw.significance || 'MAJOR'}`;
      curSwingMap.set(key, sw);
    }
    for (const [key, prev] of seenSwings.entries()) {
      totalSwingChecks++;
      const cur = curSwingMap.get(key);
      if (!cur) {
        swingMutations++;
        recordFailure(`[${symbol} k=${k}] Confirmed swing disappeared: ${key}`);
      } else if (
        cur.index !== prev.index ||
        cur.price !== prev.price ||
        cur.type !== prev.type ||
        cur.isHigh !== prev.isHigh ||
        cur.formationTime !== prev.formationTime ||
        cur.confirmationTime !== prev.confirmationTime
      ) {
        swingMutations++;
        recordFailure(
          `[${symbol} k=${k}] Confirmed swing mutated ${key}: prev=${JSON.stringify(prev)} cur=${JSON.stringify(cur)}`
        );
      }
    }
    for (const [key, sw] of curSwingMap.entries()) {
      if (!seenSwings.has(key)) {
        seenSwings.set(key, {
          index: sw.index,
          price: sw.price,
          type: sw.type,
          isHigh: sw.isHigh,
          formationTime: sw.formationTime,
          confirmationTime: sw.confirmationTime,
        });
      }
    }

    // 1b. Confirmed BOS / CHoCH Structure Breaks (must NEVER disappear or mutate)
    const curBreakMap = new Map();
    for (const brk of smc.structureBreaks) {
      const key = `${brk.candleIndex}|${brk.isBullish ? 'B' : 'S'}|${brk.structureType || 'EXTERNAL'}`;
      curBreakMap.set(key, brk);
    }
    for (const [key, prev] of seenBreaks.entries()) {
      totalBreakChecks++;
      const cur = curBreakMap.get(key);
      if (!cur) {
        breakMutations++;
        recordFailure(`[${symbol} k=${k}] Confirmed structure break disappeared: ${key}`);
      } else if (
        cur.candleIndex !== prev.candleIndex ||
        cur.price !== prev.price ||
        cur.isBullish !== prev.isBullish ||
        cur.breakType !== prev.breakType ||
        cur.type !== prev.type ||
        cur.swingIndex !== prev.swingIndex ||
        cur.confirmationTime !== prev.confirmationTime
      ) {
        breakMutations++;
        recordFailure(
          `[${symbol} k=${k}] Confirmed structure break mutated ${key}: prev=${JSON.stringify(prev)} cur=${JSON.stringify(cur)}`
        );
      }
    }
    for (const [key, brk] of curBreakMap.entries()) {
      if (!seenBreaks.has(key)) {
        seenBreaks.set(key, {
          candleIndex: brk.candleIndex,
          price: brk.price,
          isBullish: brk.isBullish,
          breakType: brk.breakType,
          type: brk.type,
          swingIndex: brk.swingIndex,
          confirmationTime: brk.confirmationTime,
        });
      }
    }

    // 1c. Frozen SMC ENTRY_READY / isEntryLocked Setups
    const allSmcSetups = [...(smc.allSetups || []), ...(smc.setupHistory || [])];
    const curSetupById = new Map();
    for (const s of allSmcSetups) {
      if (s && s.id && !curSetupById.has(s.id)) curSetupById.set(s.id, s);
    }
    for (const [id, prev] of seenSmcLocked.entries()) {
      const cur = curSetupById.get(id);
      if (!cur) continue;
      totalSmcLockedChecks++;
      if (
        cur.entryPrice !== prev.entryPrice ||
        cur.stopLoss !== prev.stopLoss ||
        cur.targetPrice !== prev.targetPrice ||
        cur.targetPrice2 !== prev.targetPrice2 ||
        cur.direction !== prev.direction ||
        cur.candleIndex !== prev.candleIndex
      ) {
        smcLockedMutations++;
        recordFailure(
          `[${symbol} k=${k}] Frozen SMC setup mutated ${id}: prev=${JSON.stringify(prev)} cur=${JSON.stringify({
            entryPrice: cur.entryPrice,
            stopLoss: cur.stopLoss,
            targetPrice: cur.targetPrice,
            targetPrice2: cur.targetPrice2,
            direction: cur.direction,
            candleIndex: cur.candleIndex,
          })}`
        );
      }
    }
    for (const s of allSmcSetups) {
      if (s && s.id && (s.isEntryLocked || s.signalState === 'ENTRY_READY') && !seenSmcLocked.has(s.id)) {
        seenSmcLocked.set(s.id, {
          entryPrice: s.entryPrice,
          stopLoss: s.stopLoss,
          targetPrice: s.targetPrice,
          targetPrice2: s.targetPrice2,
          direction: s.direction,
          candleIndex: s.candleIndex,
        });
      }
    }

    // 2. MI-007 Walk-Forward Frozen ACTIVE Setup Audit
    const mi = analyzeMi007Strategy(slice, { symbol, timeframe: '1D' });
    if (mi && mi.activeSetup) {
      const st = mi.activeSetup;
      assert.strictEqual(
        st.status === 'ACTIVE',
        st.isTradeable,
        `[${symbol} k=${k}] status/isTradeable parity broken: status=${st.status} isTradeable=${st.isTradeable}`
      );
      if (seenMi007Frozen.has(st.id)) {
        totalMi007FrozenChecks++;
        const prev = seenMi007Frozen.get(st.id);
        if (
          st.entryPrice !== prev.entryPrice ||
          st.stopLoss !== prev.stopLoss ||
          st.target1 !== prev.target1 ||
          st.target2 !== prev.target2 ||
          st.direction !== prev.direction ||
          st.candleIndex !== prev.candleIndex
        ) {
          mi007FrozenMutations++;
          recordFailure(
            `[${symbol} k=${k}] Frozen MI-007 ACTIVE setup mutated ${st.id}: prev=${JSON.stringify(prev)} cur=${JSON.stringify({
              entryPrice: st.entryPrice,
              stopLoss: st.stopLoss,
              target1: st.target1,
              target2: st.target2,
              direction: st.direction,
              candleIndex: st.candleIndex,
            })}`
          );
        }
      } else if (st.status === 'ACTIVE' && st.isTradeable) {
        seenMi007Frozen.set(st.id, {
          entryPrice: st.entryPrice,
          stopLoss: st.stopLoss,
          target1: st.target1,
          target2: st.target2,
          direction: st.direction,
          candleIndex: st.candleIndex,
        });
      }
    }
  }

  console.log(
    `[REPAINT-CI] ${symbol}: swings=${seenSwings.size}, breaks=${seenBreaks.size}, smcLocked=${seenSmcLocked.size}, mi007Frozen=${seenMi007Frozen.size}`
  );
}

// 3. Backtester Execution Integrity Gate (Item 7: entry slippage on stops + no entry-bar TP profit)
{
  const btcCandles = loadHistory('BTC', 260);
  const bt = runMi007Backtest(btcCandles, {
    symbol: 'BTC',
    timeframe: '1D',
    strategyId: 'SMC_OB_FVG',
    slippageBps: 25,
    brokerageBps: 5,
    transactionCostBps: 3,
    stepBars: 1,
    trendAlignedOnly: false,
    minEfficiency20: 0,
    maxAtrRatio: 10,
    maxStopAtr: 4.0,
  });
  for (const t of bt.trades) {
    if (t.outcome === 'WIN') {
      assert.ok(
        t.exitIndex > t.entryIndex,
        `Backtest WIN trade ${t.id} must NOT exit on entry bar (entryIndex=${t.entryIndex}, exitIndex=${t.exitIndex})`
      );
    }
    if (t.outcome === 'LOSS') {
      assert.ok(
        t.grossR < -1.0,
        `Backtest LOSS trade ${t.id} with slippageBps=25 must have grossR < -1.0 (got ${t.grossR})`
      );
    }
  }
  assert.strictEqual(MI007_STRATEGY_RULES.minEfficiency20, 0.18, 'Canonical chop threshold must be 0.18');
  console.log(
    `[REPAINT-CI] Backtest integrity verified on BTC (${bt.totalTrades} trades: 0 entry-bar wins, all losses reflect entry slippage)`
  );
}

if (failureSamples.length > 0) {
  console.error('\nREPAINTING FAILURES DETECTED:');
  for (const f of failureSamples) console.error('  -', f);
}

assert.strictEqual(swingMutations, 0, `Expected 0 confirmed swing mutations, got ${swingMutations}`);
assert.strictEqual(breakMutations, 0, `Expected 0 confirmed BOS/CHoCH mutations, got ${breakMutations}`);
assert.strictEqual(smcLockedMutations, 0, `Expected 0 frozen SMC setup mutations, got ${smcLockedMutations}`);
assert.strictEqual(mi007FrozenMutations, 0, `Expected 0 frozen MI-007 ACTIVE setup mutations, got ${mi007FrozenMutations}`);

console.log(
  `\nPASS: Repainting CI Gate — 0 mutations across ${TEST_SYMBOLS.length} symbols ` +
    `(swings=${totalSwingChecks}, breaks=${totalBreakChecks}, smcLocked=${totalSmcLockedChecks}, mi007Frozen=${totalMi007FrozenChecks})`
);
