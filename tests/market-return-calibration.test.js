'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'prototype', 'market-return-calibration.js'), 'utf8');
const sandbox = {};
vm.runInNewContext(source, sandbox, { filename: 'market-return-calibration.js' });
const Calibration = sandbox.MarketReturnCalibration;
test('bull and bear regime starts are moderate with a limited downside asymmetry', () => {
  const bull = Calibration.marketCycleParameters(true, 1, 1);
  const bear = Calibration.marketCycleParameters(false, 1, 1);
  assert.equal(bull.initialMove, 0.008);
  assert.equal(bear.initialMove, -0.014);
  assert.ok(bull.driftPerTick > 0 && bull.driftPerTick <= 0.0000033);
  assert.ok(bear.driftPerTick < 0 && bear.driftPerTick >= -0.0000029);
});
test('systemic market-cycle shocks scale by stock beta', () => {
  const baseMove = 0.008;
  const lowBeta = Calibration.marketCycleLogReturn(baseMove, 0.5);
  const marketBeta = Calibration.marketCycleLogReturn(baseMove, 1);
  const highBeta = Calibration.marketCycleLogReturn(baseMove, 2);
  assert.ok(lowBeta > 0 && lowBeta < marketBeta && marketBeta < highBeta);
  const downsideLowBeta = Calibration.marketCycleLogReturn(-0.014, 0.5);
  const downsideHighBeta = Calibration.marketCycleLogReturn(-0.014, 2);
  assert.ok(downsideLowBeta < 0 && downsideHighBeta < downsideLowBeta);
  assert.equal(Calibration.marketCycleLogReturn(baseMove, 1), Math.log1p(baseMove));
});
test('down markets retain a volatility premium without overwhelming up markets', () => {
  const up = Calibration.phaseVolatilityMultiplier('uptrend');
  const down = Calibration.phaseVolatilityMultiplier('downtrend');
  assert.ok(down > up);
  assert.ok(down / up < 1.2);
  assert.equal(Calibration.phaseVolatilityMultiplier('range'), 0.84);
});
test('ordinary overnight gaps are bounded by accumulated volatility', () => {
  const oneSession = Calibration.overnightVarianceContribution(1, 0.25, 0.82) * 82;
  const routineGap = Calibration.boundedOvernightMove(0.18, 0, oneSession);
  assert.ok(routineGap > 0);
  assert.ok(routineGap < 0.10);
});
test('material off-hours events retain real gap impact but cannot compound without limit', () => {
  const variance = Calibration.overnightVarianceContribution(1.2, 0.35, 1.35) * 90;
  const eventGap = Calibration.boundedOvernightMove(0.22, 0.20, variance);
  const extremeGap = Calibration.boundedOvernightMove(1.1, 1.1, variance);
  assert.ok(Math.abs(eventGap - 0.22) < 1e-9);
  assert.equal(extremeGap, 0.55);
  assert.equal(Calibration.boundedOvernightMove(-1.1, -1.1, variance), -0.55);
});
test('weekend risk budget is wider than a normal overnight session', () => {
  const session = Calibration.overnightVarianceContribution(1, 0.25, 0.82) * 82;
  const weekend = Calibration.overnightVarianceContribution(1, 0.25, 1.35) * 270;
  assert.ok(weekend > session);
});
test('module self-test passes all calibration invariants', () => {
  const result = Calibration.selfTest();
  assert.equal(result.ok, true);
  assert.equal(result.checks.betaScalesSystemicShock, true);
});


test('historical sector shocks are residuals, not a second copy of the common market shock', () => {
  for (const [marketMove, sectorTotal] of [[-0.16, -0.22], [-0.12, -0.08], [0.06, 0.18], [0.04, -0.05]]) {
    const residual = Calibration.residualMarketEventMove(sectorTotal, marketMove);
    const combined = (1 + marketMove) * (1 + residual) - 1;
    assert.ok(Math.abs(combined - sectorTotal) < 1e-10);
  }
});

test('two consecutive Level 3 halts require a fresh 20 percent fall from each prior close', () => {
  const firstDayDrop = Calibration.marketCircuitDeclinePct(80, 100);
  const secondDayDrop = Calibration.marketCircuitDeclinePct(64, 80);
  const cumulativeDrop = (64 / 100 - 1) * 100;
  assert.ok(Math.abs(firstDayDrop - 20) < 1e-9);
  assert.ok(Math.abs(secondDayDrop - 20) < 1e-9);
  assert.equal(cumulativeDrop, -36);
});

test('historical crisis headlines create an immediate weighted index shock', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const start = app.indexOf('function triggerHistoricalMarketEvent()');
  assert.ok(start >= 0);
  const end = app.indexOf('\nfunction eventChancePerSimYear', start);
  const block = app.slice(start, end);
  assert.match(block, /applySystemicMarketNewsShock\(marketMove,e,'historical_market_news'\)/);
  assert.match(block, /宽基指数实际变化/);
  assert.doesNotMatch(block, /queueEventPricePath\(s,'marketPriceShocks'/);
  assert.match(app, /跨市场保证金追缴引发系统性流动性冻结/);
});

test('market circuit breaker stores the exact index and previous-close reference for audit', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /s\.marketCircuitReferenceIndex=Math\.max\(1,Number\(s\.lastRegularIndexClose\)\|\|s\.indexDayOpen\)/);
  assert.match(app, /referenceIndex:circuitReference,triggerIndex:Math\.max\(1,Number\(s\.index\)\|\|1\),declinePct:indexDeclinePct/);
  assert.match(app, /s\.lastRegularIndexCloseDay=closedDay/);
});

test('market-wide circuit breakers honor the NYSE level thresholds and once-per-level rule', () => {
  assert.equal(Calibration.marketCircuitDecision(0.0699, 0, 100, 273, false), 0);
  assert.equal(Calibration.marketCircuitDecision(0.07, 0, 100, 273, false), 1);
  assert.equal(Calibration.marketCircuitDecision(0.08, 1, 120, 273, false), 1);
  assert.equal(Calibration.marketCircuitDecision(0.13, 1, 120, 273, false), 2);
  assert.equal(Calibration.marketCircuitDecision(0.15, 2, 120, 273, false), 2);
  assert.equal(Calibration.marketCircuitDecision(0.20, 2, 270, 273, false), 3);
});

test('Level 1 and 2 stop triggering after 3:25 p.m. ET, including early-close sessions', () => {
  // 273 ticks: the fixed 3:25 p.m. ET cutoff maps to tick 249.
  // Early-close sessions end at 1:00 p.m. ET, so every regular-session tick is eligible.
  assert.equal(Calibration.marketCircuitDecision(0.07, 0, 248, 273, false), 1);
  assert.equal(Calibration.marketCircuitDecision(0.07, 0, 249, 273, false), 0);
  assert.equal(Calibration.marketCircuitDecision(0.13, 1, 145, 147, true), 2);
  assert.equal(Calibration.marketCircuitDecision(0.13, 1, 146, 147, true), 2);
  assert.equal(Calibration.marketCircuitDecision(0.13, 1, 147, 147, true), 1);
  assert.equal(Calibration.marketCircuitDecision(0.20, 0, 146, 147, true), 3);
});


test('random systemic news shocks match the weighted index target without making every stock identical', () => {
  const holdings = [
    { id: 'defensive', price: 100, shares: 60, beta: 0.65, sectorTilt: 0.025, noise: 0.002 },
    { id: 'cyclical', price: 50, shares: 80, beta: 1.8, sectorTilt: -0.018, noise: -0.001 }
  ];
  const allocation = Calibration.allocateSystemicMarketShock(holdings, -0.14);
  const weight = holdings.reduce((sum, row) => sum + row.price * row.shares, 0);
  const gross = allocation.reduce((sum, row, i) => sum + holdings[i].price * holdings[i].shares * Math.exp(row.logReturn), 0) / weight;
  assert.ok(Math.abs(gross - 0.86) < 1e-10);
  assert.notEqual(allocation[0].logReturn, allocation[1].logReturn);
});


test('shared market returns retain modest momentum with calibrated long-run variance', () => {
  const calm = Calibration.marketDailyReturnStep(0, 0, 0.063, 0.195, 240, 0, 0, 'range');
  const positiveCarry = Calibration.marketDailyReturnStep(0.02, 0, 0.063, 0.195, 240, calm.nextVariance, 0, 'range');
  const negativeCarry = Calibration.marketDailyReturnStep(-0.02, 0, 0.063, 0.195, 240, calm.nextVariance, 0, 'range');
  assert.ok(positiveCarry.logReturn > calm.logReturn);
  assert.ok(calm.logReturn > negativeCarry.logReturn);
  assert.ok(Math.abs(positiveCarry.logReturn - calm.logReturn) < calm.dailySigma * 0.3);
  assert.ok(Math.abs(
    calm.stationaryDailySigma * calm.stationaryDailySigma * (1 + calm.rho) / (1 - calm.rho) -
    calm.dailySigma * calm.dailySigma
  ) < 1e-12);
  assert.equal(positiveCarry.rho, 0.12);
  assert.equal(typeof positiveCarry.nextVariance, 'number');
  assert.equal(typeof positiveCarry.nextShock, 'number');
});

function seededNormalFactory() {
  let state = 0x5eed1234;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state + 1) / 4294967297;
  };
  return () => {
    const u = Math.max(1e-12, random());
    const v = random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
}

test('daily direction follows the signed shock instead of a hard-coded up-day quota', () => {
  const up = Calibration.marketDailyReturnStep(0, 1, 0.063, 0.195, 240, 0, 0, 'range');
  const down = Calibration.marketDailyReturnStep(0, -1, 0.063, 0.195, 240, 0, 0, 'range');
  assert.ok(up.logReturn > down.logReturn);
  assert.equal(Object.hasOwn(up, 'upProbability'), false);
  assert.equal(Object.hasOwn(up, 'isUp'), false);
});

test('volatility clusters and negative shocks raise subsequent risk more than positive shocks', () => {
  const calm = Calibration.marketDailyReturnStep(0, 0, 0.063, 0.195, 240, 0, 0, 'range');
  const afterPositive = Calibration.marketDailyReturnStep(0, 0, 0.063, 0.195, 240, calm.nextVariance, 3, 'range');
  const afterNegative = Calibration.marketDailyReturnStep(0, 0, 0.063, 0.195, 240, calm.nextVariance, -3, 'range');
  assert.ok(afterPositive.conditionalSigma > calm.conditionalSigma);
  assert.ok(afterNegative.conditionalSigma > afterPositive.conditionalSigma);
});

test('bull, range and bear regimes change volatility without forcing daily direction', () => {
  const bull = Calibration.marketDailyReturnStep(0, 0, 0.063, 0.195, 240, 0, 0, 'bull');
  const range = Calibration.marketDailyReturnStep(0, 0, 0.063, 0.195, 240, 0, 0, 'range');
  const bear = Calibration.marketDailyReturnStep(0, 0, 0.063, 0.195, 240, 0, 0, 'bear');
  assert.ok(bull.conditionalSigma < range.conditionalSigma);
  assert.ok(range.conditionalSigma < bear.conditionalSigma);
  assert.ok(bull.logReturn > bear.logReturn);
});

test('long-run simulated market returns have plausible breadth and volatility without reversal quotas', () => {
  const normal = seededNormalFactory();
  const count = 120000;
  const returns = [];
  let momentum = 0, variance = 0, priorShock = 0, upDays = 0;
  for (let i = 0; i < count; i++) {
    const step = Calibration.marketDailyReturnStep(
      momentum, normal(), 0.063, 0.195, 240, variance, priorShock, 'range'
    );
    returns.push(step.logReturn);
    if (step.logReturn > 0) upDays++;
    momentum = step.nextMomentum;
    variance = step.nextVariance;
    priorShock = step.nextShock;
  }
  const upShare = upDays / count;
  const mean = returns.reduce((sum, value) => sum + value, 0) / count;
  const varianceOfReturns = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (count - 1);
  const observedDailySigma = Math.sqrt(varianceOfReturns);
  assert.ok(upShare > 0.47 && upShare < 0.53, 'positive-day share should emerge naturally near half, not be fixed at 53%');
  assert.ok(observedDailySigma > 0.008 && observedDailySigma < 0.015, 'daily volatility should remain in a plausible range');
  assert.ok(mean > 0.00005 && mean < 0.00030, 'long-run log drift should remain close to the configured return target');
  assert.ok(Math.max(...returns.slice(0, 5000)) > 0.025);
  assert.ok(Math.min(...returns.slice(0, 5000)) < -0.025);
});
