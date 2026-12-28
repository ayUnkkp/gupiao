'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Participants=require('../prototype/cross-asset-market-participants.js');
const Macro=require('../prototype/macro-market-core.js');
const Futures=require('../prototype/futures-market-core.js');

function state(){
 return {
  day:1,calendarDay:1,dayTicks:1,sessionTicks:1,sessionPhase:'regular',
  index:1000,stocks:[],
  economy:{policyRate:4.25,inflation:2.4,gdpGrowth:2.1,unemployment:5.2,creditSpread:.9,bankStress:7,marketConfidence:65,supplyChainPressure:12,energyPriceIndex:100,industrialProductionIndex:100,foodPriceIndex:100},
  macroMarket:{version:2,instruments:{MM_VIX:{id:'MM_VIX',ticker:'VIX',class:'volatility-index',price:19,prevClose:19},MM_INDEX:{id:'MM_INDEX',ticker:'MKT',class:'equity-index',price:100,prevClose:100},MM_TBILL:{id:'MM_TBILL',ticker:'TBIL',class:'bond',price:100,prevClose:100},MM_UST10:{id:'MM_UST10',ticker:'UST10',class:'bond',price:100,prevClose:100},MM_UST20:{id:'MM_UST20',ticker:'UST20',class:'bond',price:100,prevClose:100},MM_VOL_ETP:{id:'MM_VOL_ETP',ticker:'VOL',class:'volatility-etp',price:100,prevClose:100}},lastYields:{'3M':4.1,'10Y':4.2},lastIndexMark:1000,lastMarketDay:1},
  futuresMarket:{version:3,instruments:{ES:{id:'ES',ticker:'ES',price:5000,change:0},NQ:{id:'NQ',ticker:'NQ',price:18000,change:0}},lastTickKey:''}
 };
}

test('aggregate participant cohorts react to risk-on and risk-off regimes',()=>{
 const s=state(),equity={id:'MM_INDEX',class:'equity-index',ticker:'MKT'};
 const calm=Participants.apply(s,equity,.01,'macro');
 s.economy.marketConfidence=22;s.economy.creditSpread=4;s.economy.bankStress=25;s.macroMarket.instruments.MM_VIX.price=72;
 const stressed=Participants.apply(s,equity,-.08,'macro');
 assert.ok(stressed.retailPanic>calm.retailPanic);
 assert.ok(stressed.institutionalRisk>calm.institutionalRisk);
 assert.ok(stressed.openInterest>calm.openInterest);
 assert.ok(Number.isFinite(stressed.returnImpulse));
});

test('different macro asset classes receive distinct participant positioning',()=>{
 const s=state();
 const equity=Participants.apply(s,s.macroMarket.instruments.MM_INDEX,.01,'macro');
 const bond=Participants.apply(s,s.macroMarket.instruments.MM_UST10,-.01,'macro');
 const vol=Participants.apply(s,s.macroMarket.instruments.MM_VOL_ETP,.02,'macro');
 assert.ok(equity.openInterest>0&&bond.openInterest>0&&vol.openInterest>0);
 assert.notEqual(equity.returnImpulse,bond.returnImpulse);
 assert.ok(Participants.snapshot(s).assets>=3);
});

test('futures positioning distinguishes equity index, energy, metals and agriculture',()=>{
 const s=state();
 const specs=[
  {id:'ES',group:'股指'},{id:'CL',group:'能源'},{id:'GC',group:'贵金属'},
  {id:'HG',group:'工业金属'},{id:'ZC',group:'农产品'}
 ];
 const results=specs.map(spec=>Participants.apply(s,{id:spec.id,class:'future'},.01,'future',spec));
 assert.ok(results.every(x=>Number.isFinite(x.returnImpulse)&&x.openInterest>0));
 assert.ok(new Set(results.map(x=>x.returnImpulse)).size>1);
});

test('market participant state is persistent and daily volume can reset without erasing positioning',()=>{
 const s=state(),asset=s.macroMarket.instruments.MM_INDEX;
 Participants.apply(s,asset,.01,'macro');
 const oi=Participants.snapshot(s).openInterest;
 Participants.resetDay(s,2);
 assert.equal(Participants.snapshot(s).openInterest,oi);
 assert.equal(Participants.snapshot(s).assets,1);
});

test('macro and futures adapters remain loadable with cross-asset participant engine',()=>{
 const s=state();
 const macro=Macro.createAdapter({state:s,clock:()=>({date:'2026-12-28',time:'10:00',tradeDate:'2026-12-28'}),marketSession:()=>({phase:'regular',trading:true,continuous:true})});
 const futures=Futures.createAdapter({state:s,clock:()=>({date:'2026-12-28',time:'10:00',timestamp:Date.parse('2026-12-28T10:00:00Z')}),marketSession:()=>({phase:'regular',trading:true,continuous:true})});
 assert.equal(typeof macro.onMarketTick,'function');
 assert.equal(typeof macro.onCryptoTick,'function');
 assert.equal(typeof futures.onTick,'function');
});
