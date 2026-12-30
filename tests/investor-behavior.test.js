'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'investor-behavior.js'), 'utf8');
const sandbox = { window: {} };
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
  assert.ok(result.retailCapitalExitRatio > 0.02, `ratio=${result.retailCapitalExitRatio}; panic=${result.retailPanic}; margin=${result.retailMarginStress}`);
  assert.ok(result.retailParticipationMultiplier < 1);
  assert.ok(sawDistressNews);
  assert.ok(result.institutionalCareerRisk > 0.4);
  assert.ok(result.institutionalSellMultiplier > 1);
});

test('panic, margin and institutional risk unwind after a sustained rebound without erasing prior exits', () => {
  const stock = { price: 100, retailLongShares: 500000, annualVolatility: 0.65 };
  Behavior.process(stock, input({ price: 100 }));
  let stressed;
  for (let i = 0; i < 400; i++) {
    stressed = Behavior.process(stock, input({
      day: 2, price: 68, dayMove: -0.08, weekMove: -0.32,
      relativeVolume: 2.8, marketFlowPressure: -0.85,
      retailSignal: -0.9, institutionalSignal: -0.6,
      valuationSignal: -0.8, qualitySignal: 0.1, cashFlowSignal: -0.1,
      macroRiskSignal: -0.8, rumorPressure: 0.85,
      liquidityStress: 1.8, annualVolatility: 0.85,
      borrowRate: 0.18, tickVolume: 10000
    }));
  }
  const panicAtStress = stressed.retailPanic;
  const careerRiskAtStress = stressed.institutionalCareerRisk;
  const exitsAtStress = stressed.retailCapitalExitRatio;

  let recovery;
  for (let i = 0; i < 45; i++) {
    recovery = Behavior.process(stock, input({
      day: 3, price: 72, dayMove: 0.02, weekMove: 0.04,
      relativeVolume: 1.5, marketFlowPressure: 0.45,
      retailSignal: 0.55, institutionalSignal: 0.35,
      valuationSignal: -0.25, qualitySignal: 0.1, cashFlowSignal: 0,
      macroRiskSignal: -0.15, rumorPressure: 0,
      liquidityStress: 0.2, annualVolatility: 0.55,
      borrowRate: 0.09, tickVolume: 10000
    }));
  }

  assert.ok(panicAtStress > 0.8);
  assert.ok(recovery.recoverySignal >= 0.30);
  assert.ok(recovery.retailPanic < panicAtStress * 0.55);
  assert.ok(recovery.institutionalCareerRisk < careerRiskAtStress * 0.70);
  assert.ok(recovery.institutionalSellMultiplier < stressed.institutionalSellMultiplier);
  assert.ok(recovery.retailCapitalExitRatio > 0);
  assert.ok(recovery.retailCapitalExitRatio >= exitsAtStress * 0.90);
});

test('self-test covers calm conditions and a leveraged retail stress event', () => {
  const result = Behavior.selfTest();
  assert.equal(result.ok, true);
  assert.ok(result.stressPanic > result.calmPanic);
  assert.ok(result.forcedRetailSellShares > 0);
  assert.ok(result.retailCapitalExitRatio > 0);
});



test('investor portfolio cohorts retain distinct cost bases and recognize underwater positions', () => {
  const result = Behavior.cohortSelfTest();
  assert.equal(result.ok, true);
  assert.equal(result.cohortCount, 10);
  assert.ok(result.basisDispersion > 1);
  assert.equal(result.mixedActions, true);
  assert.equal(result.nonNegative, true);
  assert.equal(result.ownershipMatches, true);
  assert.ok(result.retailUnderwaterPct > 0);
  assert.ok(result.institutionalUnderwaterPct > 0);
});

test('legacy aggregate holdings migrate into strategy portfolios without resetting ownership', () => {
  const stock = {
    price: 100,
    day: 8,
    retailLongShares: 180000,
    institutionalLongShares: 260000,
    freeFloatShares: 1000000,
    sharesOutstanding: 1200000
  };
  const flow = Behavior.tradeCohorts(stock, input({
    day: 8,
    price: 100,
    tickVolume: 6000,
    floatShares: 1000000,
    valuationSignal: 0.3,
    qualitySignal: 0.4,
    cashFlowSignal: 0.2
  }));
  const cohorts = stock.marketParticipantCohorts;
  assert.equal(cohorts.retail.length, 6);
  assert.equal(cohorts.institutions.length, 4);
  assert.ok(Math.abs(cohorts.retail.reduce((sum, item) => sum + item.shares, 0) - stock.retailLongShares) < 1e-6);
  assert.ok(Math.abs(cohorts.institutions.reduce((sum, item) => sum + item.shares, 0) - stock.institutionalLongShares) < 1e-6);
  assert.ok(Math.abs(stock.retailLongShares - 180000) < 5000);
  assert.ok(Math.abs(stock.institutionalLongShares - 260000) < 5000);
  assert.ok(Number.isFinite(flow.retailNet));
  assert.ok(Number.isFinite(flow.institutionalNet));
  assert.ok(stock.retailAverageCost > 0);
  assert.ok(stock.institutionalAverageCost > 0);
});

test('market sentiment reprices the traded market without rewriting fundamental value', () => {
  const stock = {
    price: 100,
    fin: { valuation: { targetPrice: 125 } }
  };
  let result;
  for (let i = 0; i < 120; i++) {
    result = Behavior.process(stock, input({
      day: 2,
      price: 112,
      dayMove: 0.035,
      weekMove: 0.12,
      relativeVolume: 1.9,
      marketFlowPressure: 0.75,
      retailSignal: 0.85,
      institutionalSignal: 0.70,
      valuationSignal: -0.08,
      macroRiskSignal: 0.20
    }));
  }

  assert.ok(result.marketSentimentPremium > 0.05);
  assert.ok(result.marketSentimentPremium <= 0.20);
  assert.ok(result.institutionalSellMultiplier > 1);
  assert.equal(stock.price, 100);
  assert.equal(stock.fin.valuation.targetPrice, 125);
});

test('sentiment premium fades during calm trading instead of remaining permanently stretched', () => {
  const stock = { price: 100 };
  let result;
  for (let i = 0; i < 120; i++) {
    result = Behavior.process(stock, input({
      price: 112,
      dayMove: 0.035,
      weekMove: 0.12,
      relativeVolume: 1.9,
      marketFlowPressure: 0.75,
      retailSignal: 0.85,
      institutionalSignal: 0.70,
      macroRiskSignal: 0.20
    }));
  }
  const elevatedPremium = result.marketSentimentPremium;

  for (let i = 0; i < 180; i++) {
    result = Behavior.process(stock, input({
      day: 2,
      price: 112,
      dayMove: 0,
      weekMove: 0,
      relativeVolume: 1,
      marketFlowPressure: 0,
      retailSignal: 0,
      institutionalSignal: 0,
      macroRiskSignal: 0,
      liquidityStress: 0,
      annualVolatility: 0.20
    }));
  }

  assert.ok(elevatedPremium > 0.05);
  assert.ok(result.marketSentimentPremium < elevatedPremium * 0.35);
});

test('legacy saved behavior state migrates without discarding existing investor history', () => {
  const stock = {
    price: 100,
    investorBehavior: {
      version: '1.0.0',
      lastDay: 4,
      retail: {
        sentiment: 0.2, fomo: 0.3, panic: 0.31, herding: -0.1,
        referencePeak: 120, leverageExposure: 0.22, marginStress: 0.4,
        capitalExitRatio: 0.03, lastDistressNewsDay: 3
      },
      institutions: {
        trendChasing: 0.1, herding: -0.2, careerRisk: 0.3,
        fundamentalBelief: 0.25, redemptionPressure: 0.15
      }
    }
  };

  Behavior.ensureState(stock);

  assert.equal(stock.investorBehavior.version, '1.8.0');
  assert.equal(stock.investorBehavior.retail.panic, 0.31);
  assert.equal(stock.investorBehavior.institutions.redemptionPressure, 0.15);
  assert.equal(stock.investorBehavior.pricing.sentimentPremium, 0);
});


test('deep drawdown memory stops generating fresh panic after the tape stabilizes', () => {
  const stock = { price: 100, retailLongShares: 500000, annualVolatility: 0.65 };
  Behavior.process(stock, input({ price: 100 }));
  let stressed;
  for (let i = 0; i < 400; i++) {
    stressed = Behavior.process(stock, input({
      day: 2, price: 68, dayMove: -0.08, weekMove: -0.32,
      relativeVolume: 2.8, marketFlowPressure: -0.85,
      retailSignal: -0.9, institutionalSignal: -0.6,
      valuationSignal: -0.8, qualitySignal: 0.1, cashFlowSignal: -0.1,
      macroRiskSignal: -0.8, rumorPressure: 0.85,
      liquidityStress: 1.8, annualVolatility: 0.85,
      borrowRate: 0.18, tickVolume: 10000
    }));
  }
  const panicAtStress = stressed.retailPanic;
  const marginAtStress = stressed.retailMarginStress;
  const exitsAtStress = stressed.retailCapitalExitRatio;

  let stable;
  for (let i = 0; i < 273; i++) {
    stable = Behavior.process(stock, input({
      day: 3, price: 68, dayMove: 0, weekMove: 0,
      relativeVolume: 1, marketFlowPressure: 0,
      retailSignal: 0, institutionalSignal: 0,
      valuationSignal: -0.8, qualitySignal: 0.1, cashFlowSignal: -0.1,
      macroRiskSignal: 0, rumorPressure: 0,
      liquidityStress: 0.1, annualVolatility: 0.25,
      borrowRate: 0.07, tickVolume: 10000
    }));
  }

  assert.ok(panicAtStress > 0.8);
  assert.ok(stable.stabilitySignal > 0.8);
  assert.ok(stable.retailPanic < panicAtStress * 0.35);
  assert.ok(stable.retailMarginStress < marginAtStress * 0.65);
  assert.ok(stable.forcedRetailSellShares < stressed.forcedRetailSellShares);
  assert.ok(stable.retailCapitalExitRatio >= exitsAtStress * 0.99);
});


test('extreme drawdowns do not make defensive holders sell indiscriminately when fundamentals remain intact', () => {
  const stock = {
    price: 20,
    day: 21,
    retailLongShares: 600000,
    institutionalLongShares: 400000,
    freeFloatShares: 2000000,
    sharesOutstanding: 2500000
  };
  const cohorts = Behavior.ensurePortfolioCohorts(stock);
  cohorts.retail.forEach(row => { row.avgCost = 100; });
  cohorts.institutions.forEach(row => { row.avgCost = 100; });

  const result = Behavior.tradeCohorts(stock, input({
    day: 21,
    price: 20,
    dayMove: -0.015,
    weekMove: -0.65,
    valuationSignal: 0.45,
    qualitySignal: 0.35,
    cashFlowSignal: 0.25,
    macroRiskSignal: 0.05,
    liquidityStress: 0.20,
    marketFlowPressure: -0.10,
    retailSignal: -0.10,
    institutionalSignal: -0.05,
    retailPanic: 0.25,
    retailMarginStress: 0.15,
    institutionalRedemptionPressure: 0.10,
    retailCapitalExitRatio: 0.05,
    retailBuyMultiplier: 1,
    retailSellMultiplier: 1,
    institutionalBuyMultiplier: 1,
    institutionalSellMultiplier: 1,
    forcedRetailSellShares: 0,
    tickVolume: 20000,
    floatShares: 2000000
  }));

  const retail = Object.fromEntries(cohorts.retail.map(row => [row.id, row]));
  const institutions = Object.fromEntries(cohorts.institutions.map(row => [row.id, row]));
  const passiveSellRate = retail.passive.lastSellShares / (20000 * 0.22 * 0.20 * 2.15);
  const momentumSellRate = retail.momentum.lastSellShares / (20000 * 0.16 * 0.50 * 2.15);
  const indexSellRate = institutions.index.lastSellShares / (20000 * 0.30 * 0.12 * 2.15);
  const riskSellRate = institutions.risk.lastSellShares / (20000 * 0.22 * 0.38 * 2.15);

  assert.ok(passiveSellRate < momentumSellRate, `passive=${passiveSellRate}, momentum=${momentumSellRate}`);
  assert.ok(indexSellRate < riskSellRate, `index=${indexSellRate}, risk=${riskSellRate}`);
  assert.ok(retail.value.lastBuyShares > 0 || institutions.fundamental.lastBuyShares > 0);
  assert.ok(result.retailSummary.shares >= 0);
  assert.ok(result.institutionSummary.shares >= 0);
});


test('persistent drawdown from the reference peak keeps value buyers active after the one-week crash window fades', () => {
  const stock = {
    price: 60,
    retailLongShares: 520000,
    institutionalLongShares: 740000,
    freeFloatShares: 1000000,
    sharesOutstanding: 1200000,
    investorBehavior: {
      version: Behavior.version,
      lastDay: 17,
      retail: { referencePeak: 100, leverageExposure: 0.24, marginStress: 1.05, capitalExitRatio: 0.45 },
      institutions: {},
      pricing: {}
    }
  };
  const result = Behavior.tradeCohorts(stock, {
    day: 17,
    price: 60,
    tickVolume: 12000,
    dayMove: -0.01,
    weekMove: -0.06,
    valuationSignal: 0.80,
    qualitySignal: 0.55,
    cashFlowSignal: 0.20,
    macroRiskSignal: -0.20,
    liquidityStress: 0.55,
    marketFlowPressure: -0.18,
    retailSignal: -0.15,
    institutionalSignal: -0.20,
    retailPanic: 0.70,
    retailMarginStress: 1.05,
    retailCapitalExitRatio: 0.45,
    institutionalRedemptionPressure: 0.25,
    forcedRetailSellShares: 250,
    retailBuyMultiplier: 0.85,
    retailSellMultiplier: 1.20,
    institutionalBuyMultiplier: 0.98,
    institutionalSellMultiplier: 1.15,
    floatShares: 1000000
  });
  assert.equal(result.deepDrawdown, true);
  assert.equal(result.defensiveDeepDrawdown, true);
  assert.ok(result.referenceDrawdown <= -0.35);
  assert.ok(result.retailBuys > 0);
  assert.ok(result.institutionalBuys > 0);
});

test('elevated but unchanged margin stress does not keep adding new capital exits on every quote', () => {
  const stock = {
    price: 60,
    retailLongShares: 500000,
    annualVolatility: 0.25,
    investorBehavior: {
      version: Behavior.version,
      lastDay: 2,
      retail: {
        referencePeak: 100,
        panic: 0.75,
        marginStress: 1.10,
        leverageExposure: 0.08,
        capitalExitRatio: 0.55,
        capitalReentryStableTicks: 0,
        lastCapitalExitMarginStress: 1.10
      },
      institutions: {},
      pricing: {}
    }
  };
  const before = stock.investorBehavior.retail.capitalExitRatio;
  let result;
  for (let i = 0; i < 80; i++) {
    result = Behavior.process(stock, input({
      day: 3,
      price: 60,
      dayMove: 0,
      weekMove: 0,
      relativeVolume: 1,
      marketFlowPressure: 0,
      retailSignal: 0,
      institutionalSignal: 0,
      valuationSignal: 0.5,
      qualitySignal: 0.4,
      cashFlowSignal: 0.1,
      macroRiskSignal: 0,
      liquidityStress: 0
    }));
  }
  assert.ok(stock.investorBehavior.retail.capitalExitRatio <= before + 1e-10);
  assert.equal(stock.investorBehavior.retail.lastCapitalExitMarginStress, stock.investorBehavior.retail.marginStress);
});

test('value-supported recovery can gradually restore participation before margin stress is fully normalized', () => {
  const stock = {
    price: 60,
    retailLongShares: 500000,
    annualVolatility: 0.25,
    investorBehavior: {
      version: Behavior.version,
      lastDay: 2,
      retail: {
        referencePeak: 100,
        panic: 1.15,
        marginStress: 0.95,
        leverageExposure: 0.08,
        capitalExitRatio: 0.65,
        capitalReentryStableTicks: 0,
        lastCapitalExitMarginStress: 0.95
      },
      institutions: {},
      pricing: {}
    }
  };
  const before = stock.investorBehavior.retail.capitalExitRatio;
  let sawValueRecovery = false;
  for (let i = 0; i < 300; i++) {
    const result = Behavior.process(stock, input({
      day: 3,
      price: 60,
      dayMove: -0.005,
      weekMove: -0.06,
      relativeVolume: 1,
      marketFlowPressure: -0.10,
      retailSignal: -0.10,
      institutionalSignal: -0.10,
      valuationSignal: 0.75,
      qualitySignal: 0.45,
      cashFlowSignal: 0.15,
      macroRiskSignal: -0.20,
      liquidityStress: 0.35
    }));
    sawValueRecovery = sawValueRecovery || result.retailCapitalReentryMode === 'value-support';
  }
  assert.equal(sawValueRecovery, true);
  assert.ok(stock.investorBehavior.retail.capitalExitRatio < before);
});
