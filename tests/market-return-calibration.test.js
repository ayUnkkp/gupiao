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
  assert.ok(bull.driftPerTick > 0 && bull.driftPerTick <= 0.000003);
  assert.ok(bear.driftPerTick < 0 && bear.driftPerTick >= -0.0000038);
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
