'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'investor-behavior.js'), 'utf8');
const sandbox = { window: { bankRates: () => ({ margin: 12 }) } };
vm.runInNewContext(source, sandbox, { filename: 'investor-behavior.js' });
const Behavior = sandbox.window.MarketParticipantBehavior;

function input(overrides = {}) {
  return {
    day: 1,
    price: 100,
    dayMove: 0,
    weekMove: 0,
    relativeVolume: 1,
    rumorPressure: 0,
    liquidityStress: 0,
    macroRiskSignal: 0,
    marketFlowPressure: 0,
    valuationSignal: 0.2,
    qualitySignal: 0.2,
    cashFlowSignal: 0.1,
    retailSignal: 0,
    institutionalSignal: 0,
    annualVolatility: 0.25,
    borrowRate: 0.07,
    tickVolume: 10000,
    spreadBps: 8,
    sessionProgress: 0.5,
    ...overrides
  };
}

test('investor behavior is an aggregate cohort state, not per-person accounts', () => {
  const stock = { price: 100, retailLongShares: 400000, institutionalLongShares: 300000 };
  const result = Behavior.process(stock, input());

  assert.ok(stock.investorBehavior);
  assert.ok(stock.investorBehavior.retail);
  assert.ok(stock.investorBehavior.institutions);
  assert.equal(Array.isArray(stock.retailAccounts), false);
  assert.equal(Array.isArray(stock.investorBehavior.accounts), false);
  assert.ok(Number.isFinite(result.retailSignalDelta));
  assert.ok(Number.isFinite(result.institutionalSignalDelta));
});

test('rising prices and elevated turnover create retail FOMO and trend chasing', () => {
  const stock = { price: 100, retailLongShares: 400000 };
  let result;
  for (let i = 0; i < 35; i++) {
    result = Behavior.process(stock, input({
      price: 108,
      dayMove: 0.075,
      weekMove: 0.16,
      relativeVolume: 2.4,
      marketFlowPressure: 0.65,
      retailSignal: 0.85,
      institutionalSignal: 0.5
    }));
  }

  assert.ok(result.retailFomo > 0.35);
  assert.ok(result.retailSignalDelta > 0);
  assert.ok(result.institutionalTrendChasing > 0);
  assert.ok(result.institutionalBuyMultiplier > 1);
});

test('sharp drawdown causes panic, margin pressure, forced retail selling and capital exits', () => {
  const stock = { price: 100, retailLongShares: 500000, annualVolatility: 0.65 };
  Behavior.process(stock, input({ price: 100 }));
  let result;
  let sawDistressNews = false;
  for (let i = 0; i < 400; i++) {
    result = Behavior.process(stock, input({
      day: 2,
      price: 68,
      dayMove: -0.08,
      weekMove: -0.32,
      relativeVolume: 2.8,
      marketFlowPressure: -0.85,
      retailSignal: -0.9,
      institutionalSignal: -0.6,
      valuationSignal: -0.8,
      qualitySignal: 0.1,
      cashFlowSignal: -0.1,
      macroRiskSignal: -0.8,
      rumorPressure: 0.85,
      liquidityStress: 1.8,
      annualVolatility: 0.85,
      borrowRate: 0.18,
      tickVolume: 10000
    }));
    sawDistressNews = sawDistressNews || result.distressNews;
  }

  assert.ok(result.retailPanic > 0.8);
  assert.ok(result.forcedRetailSellShares > 0);
  assert.ok(result.retailCapitalExitRatio > 0.02);
  assert.ok(result.retailParticipationMultiplier < 1);
  assert.ok(sawDistressNews);
  assert.ok(result.institutionalCareerRisk > 0.4);
  assert.ok(result.institutionalSellMultiplier > 1);
});

test('self-test covers calm conditions and a leveraged retail stress event', () => {
  const result = Behavior.selfTest();
  assert.equal(result.ok, true);
  assert.ok(result.stressPanic > result.calmPanic);
  assert.ok(result.forcedRetailSellShares > 0);
  assert.ok(result.retailCapitalExitRatio > 0);
});

test('sentiment creates a bounded market valuation premium without changing intrinsic value', () => {
  const stock = {
    price: 100,
    fin: { valuation: { targetPrice: 100 } },
    retailLongShares: 400000
  };
  let result;
  for (let i = 0; i < 120; i++) {
    result = Behavior.process(stock, input({
      price: 112,
      dayMove: 0.055,
      weekMove: 0.18,
      relativeVolume: 2.2,
      marketFlowPressure: 0.82,
      retailSignal: 0.9,
      institutionalSignal: 0.65,
      valuationSignal: -0.11
    }));
  }

  assert.ok(result.marketValuationPremium > 0);
  assert.ok(result.marketValuationPremium <= 0.16);
  assert.ok(result.marketValuationPremiumPct > 0);
  assert.equal(stock.fin.valuation.targetPrice, 100);
});

test('panic creates a valuation discount while keeping its effect bounded', () => {
  const stock = { price: 100, retailLongShares: 500000 };
  let result;
  for (let i = 0; i < 120; i++) {
    result = Behavior.process(stock, input({
      day: 2,
      price: 70,
      dayMove: -0.075,
      weekMove: -0.28,
      relativeVolume: 2.7,
      marketFlowPressure: -0.9,
      retailSignal: -0.95,
      institutionalSignal: -0.65,
      valuationSignal: 0.3,
      macroRiskSignal: -0.8,
      liquidityStress: 1.2
    }));
  }

  assert.ok(result.marketValuationPremium < 0);
  assert.ok(result.marketValuationPremium >= -0.16);
  assert.ok(result.marketValuationPremiumPct < 0);
});

test('leveraged retail funding stress uses bank margin rates, not short stock-borrow fees', () => {
  const lowFunding = { price: 100, retailLongShares: 500000 };
  const highFunding = { price: 100, retailLongShares: 500000 };
  let lowResult;
  let highResult;
  for (let i = 0; i < 100; i++) {
    lowResult = Behavior.process(lowFunding, input({
      marginRate: 0.05,
      borrowRate: 0.35
    }));
    highResult = Behavior.process(highFunding, input({
      marginRate: 0.22,
      borrowRate: 0.05
    }));
  }

  assert.ok(highResult.retailMarginStress > lowResult.retailMarginStress);
  assert.equal(lowResult.retailMarginFinancingRate, 0.05);
  assert.equal(highResult.retailMarginFinancingRate, 0.22);
  assert.equal(Behavior.process({ price: 100 }, input()).retailMarginFinancingRate, 0.12);
});
