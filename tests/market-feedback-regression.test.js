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


test('realized volatility cools after an isolated extreme close instead of remaining pinned',()=>{
 const app=read('app.js');
 const start=app.indexOf('function updateCompanyRealizedVolatility(x,dayNumber){');
 const end=app.indexOf('\nfunction stockMarketPhaseScore(x){',start);
 assert.ok(start>=0&&end>start,'realized volatility updater exists');
 const source=app.slice(start,end);
 const updater=new Function('ensureStockMarketBehavior','isCompanyPriceFrozen','financeClamp','s',
  source+';return updateCompanyRealizedVolatility;')(
  x=>x.marketBehavior,()=>false,(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):lo)),{day:10}
 );
 const base=.47,longRun=base*base/240;
 const stock={annualVolatility:base,dynamicAnnualVolatility:.98,dayOpen:100,price:100*Math.exp(-.02),
  marketBehavior:{dailyVariance:longRun*3.25}};
 updater(stock,10);
 const afterShock=stock.dynamicAnnualVolatility;
 for(let day=11;day<=16;day++){
  stock.dayOpen=stock.price;
  stock.price=stock.dayOpen*1.001;
  updater(stock,day);
 }
 assert.ok(afterShock<=base*1.85);
 assert.ok(stock.dynamicAnnualVolatility<afterShock);
 assert.ok(stock.dynamicAnnualVolatility>.08);
});

test('downtrends and uptrends require two confirmed contrary closes to change phase',()=>{
 const app=read('app.js');
 const start=app.indexOf('function updateStockMarketBehaviorDaily(x,dayNumber){');
 const end=app.indexOf('\nfunction ensureSectorCapitalRotation(){',start);
 assert.ok(start>=0&&end>start,'daily market behavior updater exists');
 const source=app.slice(start,end);
 const updater=new Function('ensureStockMarketBehavior','isCompanyPriceFrozen','financeClamp',
  'stockMarketPhaseScore','beginStockMarketPhase','recordFalseBreakoutNews','s',
  source+';return updateStockMarketBehaviorDaily;')(
   x=>x.marketBehavior,()=>false,(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):lo)),
   ()=>-.10,(x,phase,day)=>{x.marketBehavior.phase=phase;x.marketBehavior.phaseStartDay=day;x.marketBehavior.phaseTicksRemaining=2730;x.marketBehavior.phaseSignalDirection=0;x.marketBehavior.phaseSignalStreak=0;},
   ()=>{}, {day:20}
  );
 const down={price:102,lastDailyClose:100,marketBehavior:{phase:'downtrend',lastDailyClose:100,phaseTicksRemaining:4000,rangeAnchor:100,rangeWidth:.05,phaseSignalDirection:0,phaseSignalStreak:0},avgDailyVolume:1000,volumeToday:1000,institutionalNetFlowToday:0,currentDailyKline:{}};
 updater(down,20);
 assert.equal(down.marketBehavior.phase,'downtrend');
 assert.equal(down.marketBehavior.phaseSignalStreak,1);
 down.price=104.04;
 updater(down,21);
 assert.equal(down.marketBehavior.phase,'accumulation');

 const up={price:98,lastDailyClose:100,marketBehavior:{phase:'uptrend',lastDailyClose:100,phaseTicksRemaining:4000,rangeAnchor:100,rangeWidth:.05,phaseSignalDirection:0,phaseSignalStreak:0},avgDailyVolume:1000,volumeToday:1000,institutionalNetFlowToday:0,currentDailyKline:{}};
 updater(up,20);
 assert.equal(up.marketBehavior.phase,'uptrend');
 assert.equal(up.marketBehavior.phaseSignalStreak,1);
 up.price=96.04;
 // A sufficiently negative score makes the confirmed trend reversal decisive.
 const downscoreUpdater=new Function('ensureStockMarketBehavior','isCompanyPriceFrozen','financeClamp',
  'stockMarketPhaseScore','beginStockMarketPhase','recordFalseBreakoutNews','s',
  source+';return updateStockMarketBehaviorDaily;')(
   x=>x.marketBehavior,()=>false,(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):lo)),
   ()=>-.50,(x,phase,day)=>{x.marketBehavior.phase=phase;x.marketBehavior.phaseStartDay=day;x.marketBehavior.phaseTicksRemaining=2730;x.marketBehavior.phaseSignalDirection=0;x.marketBehavior.phaseSignalStreak=0;},
   ()=>{}, {day:21}
  );
 downscoreUpdater(up,21);
 assert.equal(up.marketBehavior.phase,'downtrend');
});


test('a modest two-session rebound can end a stale downtrend without forcing a one-day reversal',()=>{
 const app=read('app.js');
 const start=app.indexOf('function updateStockMarketBehaviorDaily(x,dayNumber){');
 const end=app.indexOf('\nfunction ensureSectorCapitalRotation(){',start);
 const source=app.slice(start,end);
 const updater=new Function('ensureStockMarketBehavior','isCompanyPriceFrozen','financeClamp',
  'stockMarketPhaseScore','beginStockMarketPhase','recordFalseBreakoutNews','s',
  source+';return updateStockMarketBehaviorDaily;')(
  x=>x.marketBehavior,()=>false,(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):lo)),
  ()=>-.35,(x,phase,day)=>{x.marketBehavior.phase=phase;x.marketBehavior.phaseStartDay=day;x.marketBehavior.phaseTicksRemaining=2730;x.marketBehavior.phaseSignalDirection=0;x.marketBehavior.phaseSignalStreak=0;},
  ()=>{}, {day:30}
 );
 const stock={price:100.5,marketBehavior:{phase:'downtrend',lastDailyClose:100,phaseTicksRemaining:3500,rangeAnchor:100,rangeWidth:.05,phaseSignalDirection:0,phaseSignalStreak:0},avgDailyVolume:1000,volumeToday:1000,institutionalNetFlowToday:0,currentDailyKline:{}};
 updater(stock,30);
 assert.equal(stock.marketBehavior.phase,'downtrend');
 assert.equal(stock.marketBehavior.phaseSignalStreak,1);
 stock.price=101.0025;
 updater(stock,31);
 assert.equal(stock.marketBehavior.phase,'accumulation');
});

test('capital that exited during a crash can re-enter after sustained stabilization', () => {
  const sandbox = { window: {}, console };
  vm.runInNewContext(read('investor-behavior.js'), sandbox);
  const result = sandbox.window.MarketParticipantBehavior.selfTest();
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.capitalExitReentersAfterStabilization, true);
  assert.ok(result.recoveryCapitalExitRatio < 0.40);
  assert.ok(result.recoveryCapitalExitRatio > 0);
});

test('systemic crisis drift is applied to stock prices and becomes positive in recovery', () => {
  const app = read('app.js');
  assert.match(app, /bankMacroSectorDriftPerTick\(x\.sector\),\s*crisisMarketDriftPerTick\(\),\s*crisisSectorDriftPerTick\(x\.sector\)/);
  const start = app.indexOf('function crisisMarketDriftPerTick(){');
  const end = app.indexOf('\nfunction crisisSectorDriftPerTick(', start);
  assert.ok(start >= 0 && end > start);
  const drift = new Function('s', app.slice(start, end) + ';return crisisMarketDriftPerTick;')({
    globalCrisis: { active: { severity: 0.8, phase: 'recovery' } }
  });
  assert.ok(drift() > 0);
  assert.ok(drift() < 0.000002);
});

test('systemic crisis risk premium falls as crisis advances into recovery', () => {
  const sandbox = { module: { exports: {} }, console };
  vm.runInNewContext(read('prototype/macro-market-core.js'), sandbox);
  const createAdapter = sandbox.module.exports.createAdapter;
  const state = {
    economy: {
      policyRate: 4.25, inflation: 2.4, gdpGrowth: 2.1, unemployment: 5.2,
      creditSpread: 0.9, bankStress: 7, marketConfidence: 65,
      supplyChainPressure: 12, energyPriceIndex: 100, foodPriceIndex: 100
    },
    globalCrisis: { active: { severity: 0.8, phase: 'acute' } }
  };
  const adapter = createAdapter({ state });
  const acuteStress = adapter.marketStress();
  state.globalCrisis.active.phase = 'stabilization';
  const stabilizationStress = adapter.marketStress();
  state.globalCrisis.active.phase = 'recovery';
  const recoveryStress = adapter.marketStress();
  assert.ok(acuteStress > stabilizationStress);
  assert.ok(stabilizationStress > recoveryStress);
});
