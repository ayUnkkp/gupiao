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

function makeMarketBehaviorUpdater(score){
 const app=read('app.js');
 const start=app.indexOf('function updateStockMarketBehaviorDaily(x,dayNumber){');
 const end=app.indexOf('\nfunction ensureSectorCapitalRotation(){',start);
 assert.ok(start>=0&&end>start,'daily market behavior updater exists');
 const source=app.slice(start,end);
 return new Function('ensureStockMarketBehavior','isCompanyPriceFrozen','financeClamp',
  'stockMarketPhaseScore','beginStockMarketPhase','recordFalseBreakoutNews','s',
  source+';return updateStockMarketBehaviorDaily;')(
  x=>x.marketBehavior,()=>false,(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):lo)),
  ()=>score,(x,phase,day)=>{
   x.marketBehavior.phase=phase;x.marketBehavior.phaseStartDay=day;
   x.marketBehavior.phaseTicksRemaining=2730;
   x.marketBehavior.phaseSignalDirection=0;x.marketBehavior.phaseSignalStreak=0;
   x.marketBehavior.breakoutDirection=0;x.marketBehavior.breakoutStreak=0;x.marketBehavior.breakoutLastDay=0;
  },()=>{}, {day:20}
 );
}
function trendStock(phase,price=100){
 return {price,marketBehavior:{phase,lastDailyClose:100,phaseTicksRemaining:4000,rangeAnchor:100,rangeWidth:.05,phaseSignalDirection:0,phaseSignalStreak:0,falseBreakoutTicks:0,falseBreakoutDirection:0},avgDailyVolume:1000,volumeToday:1000,institutionalNetFlowToday:0,currentDailyKline:{}};
}
test('neutral evidence cannot approve both a recovery and a deterioration',()=>{
 const updater=makeMarketBehaviorUpdater(-.10);
 const stock=trendStock('downtrend',100.8);
 updater(stock,20);
 assert.equal(stock.marketBehavior.phase,'downtrend');
 assert.equal(stock.marketBehavior.phaseSignalStreak,0);
 stock.price=101.6064;
 updater(stock,21);
 assert.equal(stock.marketBehavior.phase,'downtrend');
 assert.equal(stock.marketBehavior.phaseSignalStreak,0);
});
test('a moderate downtrend recovery needs three consecutive closes and positive evidence',()=>{
 const updater=makeMarketBehaviorUpdater(.50);
 const stock=trendStock('downtrend',100.7);
 updater(stock,20);
 assert.equal(stock.marketBehavior.phase,'downtrend');
 assert.equal(stock.marketBehavior.phaseSignalStreak,1);
 stock.price=101.4049;
 updater(stock,21);
 assert.equal(stock.marketBehavior.phase,'downtrend');
 assert.equal(stock.marketBehavior.phaseSignalStreak,2);
 stock.price=102.1147;
 updater(stock,22);
 assert.equal(stock.marketBehavior.phase,'uptrend');
});
test('a strong uptrend reversal requires a structural pullback below the medium-term average',()=>{
 const updater=makeMarketBehaviorUpdater(-.90);
 const stock=trendStock('uptrend',110);
 stock.annualVolatility=.25;
 stock.marketBehavior.dailyVariance=.25*.25/240;
 stock.dailyHistory=Array.from({length:20},(_,i)=>109.5+i*.025);
 stock.marketBehavior.lastDailyClose=110;
 stock.price=107.7;
 updater(stock,20);
 assert.equal(stock.marketBehavior.phase,'uptrend');
 assert.equal(stock.marketBehavior.phaseSignalStreak,0);
 stock.dailyHistory.push(stock.price);
 stock.marketBehavior.lastDailyClose=stock.price;
 stock.price=103.5;
 updater(stock,21);
 assert.equal(stock.marketBehavior.phase,'uptrend');
 assert.equal(stock.marketBehavior.phaseSignalStreak,1);
 stock.dailyHistory.push(stock.price);
 stock.marketBehavior.lastDailyClose=stock.price;
 stock.price=101.5;
 updater(stock,22);
 assert.equal(stock.marketBehavior.phase,'downtrend');
});
test('false-breakout pressure fades within 36 quotes instead of leaning on price for two sessions',()=>{
 const app=read('app.js');
 const start=app.indexOf('function stockMarketPhaseDrift(x,b){');
 const end=app.indexOf('\n\n// Multiple persistent overlays',start);
 assert.ok(start>=0&&end>start,'stock phase drift helper exists');
 const drift=new Function('financeClamp',app.slice(start,end)+';return stockMarketPhaseDrift;')(
  (v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):lo))
 );
 const stock={price:100};
 const behavior={phase:'range',rangeAnchor:100,rangeWidth:.05,falseBreakoutTicks:36,falseBreakoutDirection:1};
 let accumulated=0;
 for(let i=0;i<36;i++)accumulated+=drift(stock,behavior);
 assert.equal(behavior.falseBreakoutTicks,0);
 assert.ok(accumulated<-.0001&&accumulated>-.0003, String(accumulated));
 assert.ok(drift(stock,behavior)>-.000001);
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


test('stock trend phases have multi-week windows and longer bull legs',()=>{
 const app=read('app.js');
 const start=app.indexOf('function stockMarketPhaseDays(phase){');
 const end=app.indexOf('\nfunction ensureStockMarketBehavior(',start);
 assert.ok(start>=0&&end>start,'trend duration helper exists');
 const minimum=new Function('Math',app.slice(start,end)+';return stockMarketPhaseDays;')({random:()=>0,floor:Math.floor});
 const maximum=new Function('Math',app.slice(start,end)+';return stockMarketPhaseDays;')({random:()=>0.999999,floor:Math.floor});
 assert.equal(minimum('uptrend'),18);
 assert.equal(minimum('downtrend'),12);
 assert.equal(maximum('uptrend'),48);
 assert.equal(maximum('downtrend'),30);
 assert.ok(minimum('uptrend')>minimum('range'));
});

test('range regime dampens extremes gently rather than mechanically erasing a rally',()=>{
 const app=read('app.js');
 const start=app.indexOf('function stockMarketPhaseDrift(x,b){');
 const end=app.indexOf('\n\n// Multiple persistent overlays',start);
 assert.ok(start>=0&&end>start,'stock phase drift helper exists');
 const drift=new Function('financeClamp',app.slice(start,end)+';return stockMarketPhaseDrift;')(
  (v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):lo))
 );
 const stock={price:120};
 const behavior={phase:'range',rangeAnchor:100,rangeWidth:.05,falseBreakoutTicks:0,falseBreakoutDirection:0};
 const pullback=drift(stock,behavior);
 assert.ok(pullback<0,'a stretched range should still exert mild restoring pressure');
 assert.ok(pullback>-.000006,'range pressure must not dominate a sustained positive move');
 assert.ok(Math.abs(drift({price:100},{...behavior,rangeAnchor:100}))<1e-12);
});

test('individual trend scoring includes medium-term price persistence and symmetric economic-cycle input',()=>{
 const app=read('app.js');
 const start=app.indexOf('function stockMarketPhaseScore(x){');
 const end=app.indexOf('\nfunction beginStockMarketPhase(',start);
 assert.ok(start>=0&&end>start,'trend score helper exists');
 const score=new Function('financeClamp','investorCompanyQuality','getSectorCapitalRotationSignal','s',
  app.slice(start,end)+';return stockMarketPhaseScore;')(
   (v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):lo)),
   ()=>50,()=>0,{marketRegime:null,economy:null}
  );
 const rising=Array.from({length:20},(_,i)=>100+i);
 const falling=Array.from({length:20},(_,i)=>120-i);
 const risingScore=score({price:120,dailyHistory:rising,fin:{valuation:{targetPrice:120}}});
 const fallingScore=score({price:100,dailyHistory:falling,fin:{valuation:{targetPrice:100}}});
 assert.ok(risingScore>0.15, String(risingScore));
 assert.ok(fallingScore<-.15, String(fallingScore));
 const expansion=score({price:100,dailyHistory:[100],fin:{valuation:{targetPrice:100}}});
 const recessionScore=new Function('financeClamp','investorCompanyQuality','getSectorCapitalRotationSignal','s',
  app.slice(start,end)+';return stockMarketPhaseScore;')(
   (v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):lo)),
   ()=>50,()=>0,{marketRegime:null,economy:{cycle:'recession'}}
  )({price:100,dailyHistory:[100],fin:{valuation:{targetPrice:100}}});
 const expansionScore=new Function('financeClamp','investorCompanyQuality','getSectorCapitalRotationSignal','s',
  app.slice(start,end)+';return stockMarketPhaseScore;')(
   (v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):lo)),
   ()=>50,()=>0,{marketRegime:null,economy:{cycle:'expansion'}}
  )({price:100,dailyHistory:[100],fin:{valuation:{targetPrice:100}}});
 assert.ok(Math.abs((expansionScore-recessionScore)-0.16)<1e-9);
});

test('bull regime lasts longer and its calibrated drift can sustain a multi-week advance',()=>{
 const source=read('prototype/market-return-calibration.js');
 const sandbox={};
 vm.runInNewContext(source,sandbox);
 const bull=sandbox.MarketReturnCalibration.marketCycleParameters(true,0.5,0.5);
 const bear=sandbox.MarketReturnCalibration.marketCycleParameters(false,0.5,0.5);
 assert.ok(bull.driftPerTick>0.000002);
 assert.ok(bull.driftPerTick<0.0000035);
 assert.ok(bear.driftPerTick<0);
 assert.ok(Math.abs(bear.driftPerTick)<0.0000031);
 const bullDays=30+Math.floor(0.5*41);
 const bearDays=15+Math.floor(0.5*31);
 assert.ok(bullDays>bearDays);
});


test('a recent high far below the long-term peak is not treated as an automatic trend top',()=>{
 const updater=makeMarketBehaviorUpdater(-.90);
 const stock=trendStock('uptrend',100);
 stock.annualVolatility=.25;
 stock.marketBehavior.dailyVariance=.25*.25/240;
 stock.marketBehavior.lastDailyClose=100;
 stock.dailyHistory=Array.from({length:20},(_,i)=>98+i*.10);
 stock.longHistory=[180,175,160,140,120,105,95,98,99];
 for(let day=20;day<23;day++){
  stock.price*=.994;
  updater(stock,day);
  stock.dailyHistory.push(stock.price);
  stock.marketBehavior.lastDailyClose=stock.price;
 }
 assert.equal(stock.marketBehavior.phase,'uptrend');
 assert.equal(stock.marketBehavior.phaseSignalStreak,0);
});

test('range breakouts need confirmation instead of a random rejection vote',()=>{
 const updater=makeMarketBehaviorUpdater(.25);
 const stock=trendStock('range',106);
 stock.marketBehavior.rangeAnchor=100;
 stock.marketBehavior.rangeWidth=.05;
 stock.marketBehavior.breakoutDirection=0;
 stock.marketBehavior.breakoutStreak=0;
 stock.marketBehavior.breakoutLastDay=0;
 stock.dailyHistory=[100,101,102,103,104];
 stock.currentDailyKline={high:106,low:99};
 updater(stock,20);
 assert.equal(stock.marketBehavior.phase,'range');
 assert.equal(stock.marketBehavior.breakoutDirection,1);
 assert.equal(stock.marketBehavior.breakoutStreak,1);
 assert.equal(stock.marketBehavior.falseBreakoutTicks,0);
 stock.dailyHistory.push(stock.price);
 stock.marketBehavior.lastDailyClose=stock.price;
 stock.price=108;
 stock.currentDailyKline={high:108,low:105};
 updater(stock,21);
 assert.equal(stock.marketBehavior.phase,'uptrend');
 assert.equal(stock.marketBehavior.breakoutStreak,0);
});

test('one intraday upper wick without a pending breakout does not create automatic sell pressure',()=>{
 const updater=makeMarketBehaviorUpdater(.15);
 const stock=trendStock('range',104);
 stock.marketBehavior.rangeAnchor=100;
 stock.marketBehavior.rangeWidth=.05;
 stock.currentDailyKline={high:106,low:100};
 stock.marketBehavior.breakoutDirection=0;
 stock.marketBehavior.breakoutStreak=0;
 stock.volumeToday=1000;
 stock.avgDailyVolume=1000;
 updater(stock,20);
 assert.equal(stock.marketBehavior.falseBreakoutTicks,0);
 assert.equal(stock.marketBehavior.breakoutDirection,0);
});


test('a deeply discounted stock can leave a downtrend after a confirmed rebound from its trough',()=>{
 const updater=makeMarketBehaviorUpdater(-0.02);
 const stock=trendStock('downtrend',63);
 stock.marketBehavior.lastDailyClose=62;
 stock.marketBehavior.dailyVariance=.25*.25/240;
 stock.dailyHistory=[100,94,88,82,76,70,65,60,60.5,61,62];
 stock.longHistory=[100,94,88,82,76,70,65,60,60.5,61,62];
 stock.investorBehavior={retail:{referencePeak:100}};
 stock.fin={valuation:{targetPrice:90}};
 stock.institutionalNetFlowToday=0;
 updater(stock,20);
 assert.equal(stock.marketBehavior.phase,'downtrend');
 assert.equal(stock.marketBehavior.phaseSignalStreak,1);
 stock.dailyHistory.push(stock.price);
 stock.marketBehavior.lastDailyClose=stock.price;
 stock.price=64.5;
 updater(stock,21);
 assert.equal(stock.marketBehavior.phase,'downtrend');
 assert.equal(stock.marketBehavior.phaseSignalStreak,2);
 stock.dailyHistory.push(stock.price);
 stock.marketBehavior.lastDailyClose=stock.price;
 stock.price=65.5;
 updater(stock,22);
 assert.equal(stock.marketBehavior.phase,'accumulation');
});
