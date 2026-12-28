'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadBrowserModule(relativePath, globalName) {
  const source = fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
  const sandbox = {};
  vm.runInNewContext(source, sandbox, { filename: relativePath });
  return sandbox[globalName];
}

const Participants = loadBrowserModule('prototype/options-market-participants.js', 'OptionsMarketParticipants');
const OptionsCore = loadBrowserModule('prototype/equity-options-core.js', 'EquityOptionsCore');

function makeStock(overrides = {}) {
  return {
    id: 'OPT-TEST',
    ticker: 'OPT',
    name: 'Option Test',
    price: 100,
    avgDailyVolume: 1_000_000,
    freeFloatShares: 10_000_000,
    sharesOutstanding: 12_000_000,
    retailLongShares: 500_000,
    institutionalLongShares: 1_500_000,
    annualVolatility: 0.30,
    dynamicAnnualVolatility: 0.30,
    ...overrides
  };
}

const expiries = [
  { date: '2027-01-08', days: 11 },
  { date: '2027-01-15', days: 18 },
  { date: '2027-01-22', days: 25 },
  { date: '2027-01-29', days: 32 },
  { date: '2027-02-05', days: 39 }
];

function adapterFor(stock, quoteLog = []) {
  return {
    expirations: () => expiries,
    quote: (stockId, type, strike, expiryDate) => {
      quoteLog.push({ stockId, type, strike, expiryDate });
      const days = expiries.find(x => x.date === expiryDate)?.days || 11;
      const callDelta = Math.max(0.12, Math.min(0.90, 0.47 - (strike / stock.price - 1) * 2.4 - days * 0.0007));
      const putDelta = -Math.max(0.12, Math.min(0.90, 0.42 + (1 - strike / stock.price) * 2.2 - days * 0.0005));
      return {
        delta: type === 'call' ? callDelta : putDelta,
        gamma: 0.014 + (days < 15 ? 0.004 : 0),
        iv: 0.34,
        mid: 2,
        bid: 1.90,
        ask: 2.10
      };
    }
  };
}

function input(overrides = {}) {
  return {
    day: 1,
    price: 100,
    adv: 1_000_000,
    tickVolume: 3000,
    retailShares: 500_000,
    institutionalShares: 1_500_000,
    retailFomo: 0,
    retailPanic: 0,
    macroRiskSignal: 0,
    liquidityStress: 0,
    annualVolatility: 0.30,
    valuationSignal: 0,
    institutionalTrendChasing: 0,
    institutionalCareerRisk: 0,
    phase: 'continuous',
    ...overrides
  };
}

test('option participants are aggregate cohorts, not individual accounts', () => {
  const stock = makeStock();
  const result = Participants.process(stock, input(), adapterFor(stock));

  assert.ok(stock.optionMarketParticipants);
  assert.equal(Array.isArray(stock.optionMarketParticipants.accounts), false);
  assert.equal(Array.isArray(stock.optionMarketParticipants.investors), false);
  assert.ok(result.openInterest > 0);
  assert.ok(result.optionVolume > 0);
  assert.ok(Number.isFinite(result.dealerGammaExposure));
});

test('retail FOMO creates call demand and dealer share buying', () => {
  const stock = makeStock({ institutionalLongShares: 0 });
  const result = Participants.process(stock, input({
    institutionalShares: 0,
    retailFomo: 1.5,
    retailPanic: 0,
    retailShares: 2_000_000
  }), adapterFor(stock));

  assert.ok(result.retailCallDemand > 0);
  assert.ok(result.customerDeltaShares > 0);
  assert.ok(result.deltaHedgeShares > 0);
  assert.ok(result.dealerHedgeShares > 0);
});

test('institutional protective puts and retail panic create put skew and dealer share selling', () => {
  const stock = makeStock();
  const adapter = adapterFor(stock);
  const calm = Participants.process(stock, input(), adapter);
  const stressed = Participants.process(stock, input({
    day: 2,
    price: 88,
    retailPanic: 1.5,
    macroRiskSignal: -0.9,
    liquidityStress: 1.7,
    annualVolatility: 0.85,
    institutionalCareerRisk: 1.1
  }), adapter);

  assert.ok(stressed.putOpenInterest > calm.putOpenInterest);
  assert.ok(stressed.putCallRatio > calm.putCallRatio);
  assert.ok(stressed.putSkewPremium > calm.putSkewPremium);
  assert.ok(stressed.deltaHedgeShares < 0);
  assert.ok(stressed.dealerGammaExposure < 0);
});

test('retail near-term and institutional longer-dated hedges use different expiries', () => {
  const stock = makeStock();
  const quoteLog = [];
  Participants.process(stock, input(), adapterFor(stock, quoteLog));

  assert.ok(quoteLog.some(q => q.expiryDate === expiries[0].date));
  assert.ok(quoteLog.some(q => q.expiryDate === expiries[4].date));
});

test('signed dealer inventory survives state re-entry and can be reduced by hedging', () => {
  const stock = makeStock();
  const adapter = adapterFor(stock);
  const stress = Participants.process(stock, input({
    retailPanic: 1.4,
    macroRiskSignal: -0.9,
    liquidityStress: 1.6,
    annualVolatility: 0.90
  }), adapter);

  assert.ok(stress.dealerHedgeShares < 0);
  Participants.ensureState(stock);
  assert.ok(stock.optionMarketParticipants.dealerHedgeShares < 0);

  const recovery = Participants.process(stock, input({
    day: 2,
    price: 104,
    retailFomo: 0.5,
    retailPanic: 0,
    macroRiskSignal: 0.15,
    liquidityStress: 0.1,
    annualVolatility: 0.24
  }), adapter);
  assert.ok(Number.isFinite(recovery.deltaHedgeShares));
  assert.ok(Number.isFinite(stock.optionMarketParticipants.dealerHedgeShares));
});

test('option quote IV includes synthetic option demand and downside skew', () => {
  const stock = makeStock();
  const baseState = {
    stocks: [stock],
    day: 1,
    simDate: '2026-12-28',
    economy: { policyRate: 4.25 }
  };
  const cleanAdapter = OptionsCore.createAdapter({ state: baseState, clock: () => ({ date: '2026-12-28' }) });
  const clean = cleanAdapter.quote(stock.id, 'put', 95, '2027-01-08');

  stock.optionMarketParticipants = {
    retailCallContracts: 1200,
    retailPutContracts: 1600,
    institutionalPutContracts: 8000,
    institutionalCoveredCallContracts: 500,
    optionVolumeToday: 900,
    dealerGammaExposure: -1200,
    dealerHedgeShares: -25000,
    putCallRatio: 8,
    ivDemandPremium: 0.035,
    putSkewPremium: 0.045
  };
  const stressed = cleanAdapter.quote(stock.id, 'put', 95, '2027-01-08');
  const call = cleanAdapter.quote(stock.id, 'call', 105, '2027-01-08');

  assert.ok(stressed.iv > clean.iv);
  assert.ok(stressed.demandIvPremium > 0);
  assert.ok(stressed.putSkewDemand > 0);
  assert.ok(stressed.openInterest > 0);
  assert.ok(stressed.dealerHedgeShares < 0);
  assert.ok(call.iv < stressed.iv);
});
