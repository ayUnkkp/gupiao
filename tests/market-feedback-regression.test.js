'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('background gross turnover does not become a one-sided market order', () => {
  const sandbox = { window: {}, console };
  vm.runInNewContext(read('microstructure.js'), sandbox);
  const result = sandbox.window.MarketMicrostructure.selfTest();
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.balancedDriftPct, 0);
  assert.ok(result.sellDriftPct > -2, JSON.stringify(result));
  assert.equal(result.directionalVolumeBelowGross, true);
});

test('investor behavior adapts over time instead of saturating within a few quotes', () => {
  const sandbox = { window: {}, console };
  vm.runInNewContext(read('investor-behavior.js'), sandbox);
  const result = sandbox.window.MarketParticipantBehavior.selfTest();
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.ok(result.burstPanicAfter20Quotes < 1);
  assert.ok(result.stressPanic > result.calmPanic);
});

test('legacy Level-3 circuit events are backfilled into consecutive-day history', () => {
  const app = read('app.js');
  const start = app.indexOf('function ensureMarketCircuitHistory(){');
  const end = app.indexOf('\nfunction enforceMarketWideCircuitBreaker(){', start);
  assert.ok(start >= 0 && end > start, 'circuit history migration helper exists');
  const helper = app.slice(start, end);
  const state = {
    marketCircuitHistory: [{ day: 6, date: '2015-01-08', time: '11:12', level: 3, declinePct: 20.4 }],
    simulatedDayDates: ['2015-01-02', '2015-01-05', '2015-01-06', '2015-01-07'],
    day: 6,
    news: [
      { level: '市场熔断', title: '美国市场触发三级熔断', simDate: '2015-01-06', simTime: '12:05', detail: '指数较前收下跌达到 20%' },
      { level: '市场熔断', title: '美国市场触发三级熔断', simDate: '2015-01-07', simTime: '11:09', detail: '指数较前收下跌达到 20%' }
    ],
    marketNews: []
  };
  const rows = new Function('s', 'simulationClock', helper + 'return ensureMarketCircuitHistory();')(state, () => ({ date: '2015-01-08' }));
  assert.deepEqual(rows.map(row => row.day), [4, 5, 6]);
  assert.equal(rows[1].consecutiveAfterLevel3, true);
  assert.equal(rows[2].consecutiveAfterLevel3, true);
  assert.equal(rows[0].thresholdOnly, true);
});

test('option dealer hedge is not counted twice in core price-flow drift', () => {
  const app = read('app.js');
  assert.match(app, /const nonOptionNetDemand=institutionalNet\+retailNet\+voluntaryCover\+forcedCover-shortOpen/);
  assert.match(app, /flowDrift=financeClamp\(nonOptionNormalized\*/);
  assert.match(app, /optionHedgeDrift=financeClamp\(/);
});
