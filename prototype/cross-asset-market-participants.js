/* Cross-asset participant cohorts: aggregate flows, not individual accounts.
 * Adds bounded flow pressure to existing macro-asset and futures pricing drivers. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.CrossAssetMarketParticipants=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const VERSION=1,clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):0));
 const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
 const map=v=>v&&typeof v==='object'?v:{};
 function regime(state){
  const e=map(state&&state.economy),macro=map(state&&state.macroMarket),instruments=map(macro.instruments);
  const vix=num(instruments.MM_VIX&&instruments.MM_VIX.price,19);
  const confidence=num(e.marketConfidence,65),credit=num(e.creditSpread,.9),bank=num(e.bankStress,7);
  const fear=clamp((vix-18)/48+(60-confidence)/100+Math.max(0,credit-1)*.08+Math.max(0,bank-8)*.012,0,1.35);
  const growth=clamp((num(e.gdpGrowth,2)-2)/5,-1,1);
  const inflation=clamp((num(e.inflation,2.4)-2)/5,-.5,1.2);
  const realYield=num(macro.lastYields&&macro.lastYields['10Y'],num(e.policyRate,4.25))-num(e.inflation,2.4);
  return {fear,riskOn:clamp(1-fear,0,1),growth,inflation,realYield,confidence};
 }
 function assetBias(asset,r){
  const c=String(asset&&asset.class||''),kind=String(asset&&asset.kind||''),ticker=String(asset&&asset.ticker||'').toUpperCase();
  if(c==='crypto-spot')return .00011*(r.riskOn-.45)-r.fear*.00010-r.realYield*.000012;
  if(c==='equity-index'||c==='sector-etf')return .000085*(r.riskOn-.45)+r.growth*.000035;
  if(c==='bond')return .00010*r.fear-r.inflation*.000035-r.realYield*.000018;
  if(c==='volatility-etp')return .00014*r.fear-.00008;
  if(c==='volatility-index')return .00004*r.fear;
  return 0;
 }
 function futureBias(spec,r){
  const group=String(spec&&spec.group||'');
  if(group==='股指')return .00007*(r.riskOn-.45)+r.growth*.00003;
  if(group==='能源')return r.growth*.000025+r.inflation*.000018;
  if(group==='贵金属')return r.fear*.000045-r.realYield*.000009;
  if(group==='工业金属')return r.growth*.000045-r.fear*.000018;
  if(group==='农产品')return r.inflation*.000025;
  return 0;
 }
 function ensure(state){
  if(!state||typeof state!=='object')return null;
  let p=state.crossAssetParticipants;
  if(!p||typeof p!=='object'||Number(p.version)!==VERSION){
   p={version:VERSION,assets:{},lastDay:0,totalFlow:0};state.crossAssetParticipants=p;
  }
  p.assets=map(p.assets);
  return p;
 }
 function apply(state,asset,baseReturn,kind,spec){
  const root=ensure(state);if(!root||!asset)return {returnImpulse:0,volumeMultiplier:1,flow:0,openInterest:0};
  const id=String(asset.id||asset.ticker||spec&&spec.id||'UNKNOWN');
  const cohort=root.assets[id]||(root.assets[id]={retailMomentum:0,institutionalRisk:0,trend:0,inventory:0,openInterest:0,lastFlow:0,volume:0});
  const r=regime(state),move=clamp(baseReturn,-.25,.25),previousTrend=num(cohort.trend);
  const momentum=clamp(previousTrend*.88+move*.12,-.15,.15);
  const stress=r.fear,retailFomo=clamp(Math.max(0,momentum)*7+r.riskOn*.20,0,1.25);
  const retailPanic=clamp(Math.max(0,-momentum)*7+stress*.62,0,1.5);
  const institutionalRisk=clamp(stress*.72+Math.max(0,-r.growth)*.16,0,1.2);
  const bias=kind==='future'?futureBias(spec,r):assetBias(asset,r);
  const targetFlow=clamp(bias+retailFomo*.000018-retailPanic*.000024-institutionalRisk*.000016,-.00011,.00011);
  const inventory=num(cohort.inventory)*.94+targetFlow*.06;
  const impact=clamp(inventory*.24,-.000035,.000035);
  const flow=clamp((retailFomo-retailPanic)*.10+institutionalRisk*.08,-.20,.20);
  cohort.retailMomentum=retailFomo-retailPanic;
  cohort.institutionalRisk=institutionalRisk;
  cohort.trend=clamp(momentum*.82+move*.18,-.20,.20);
  cohort.inventory=inventory;
  cohort.lastFlow=flow;
  cohort.openInterest=Math.max(0,num(cohort.openInterest)*.999+Math.abs(flow)*100);
  cohort.volume=Math.max(0,num(cohort.volume)*.94+Math.abs(flow)*1000);
  root.totalFlow=clamp(num(root.totalFlow)*.98+flow,-10,10);
  return {returnImpulse:impact,volumeMultiplier:clamp(1+Math.abs(flow)*1.8,1,1.36),flow,openInterest:cohort.openInterest,retailFomo,retailPanic,institutionalRisk,regime:r};
 }
 function resetDay(state,day){
  const root=ensure(state);if(!root)return;
  if(num(root.lastDay)!==num(day)){Object.values(root.assets).forEach(x=>{x.volume=0;});root.lastDay=num(day);}
 }
 function snapshot(state){
  const root=ensure(state);if(!root)return {version:VERSION,assets:0,totalFlow:0};
  const rows=Object.values(root.assets);
  return {version:VERSION,assets:rows.length,totalFlow:num(root.totalFlow),
   retailMomentum:rows.reduce((s,x)=>s+num(x.retailMomentum),0),
   institutionalRisk:rows.reduce((s,x)=>s+num(x.institutionalRisk),0),
   openInterest:rows.reduce((s,x)=>s+num(x.openInterest),0),
   volume:rows.reduce((s,x)=>s+num(x.volume),0)};
 }
 function selfTest(){
  const state={economy:{policyRate:4.25,inflation:2.4,gdpGrowth:2.1,marketConfidence:65,creditSpread:.9,bankStress:7},macroMarket:{instruments:{MM_VIX:{price:19}},lastYields:{'10Y':4.2}}};
  const equity={id:'MM_INDEX',class:'equity-index',ticker:'MKT'},bond={id:'MM_UST10',class:'bond',ticker:'UST10'};
  const a=apply(state,equity,.01,'macro'),b=apply(state,bond,-.01,'macro');
  state.economy.marketConfidence=25;state.macroMarket.instruments.MM_VIX.price=65;
  const stressed=apply(state,equity,-.08,'macro');
  return {ok:a.volumeMultiplier>=1&&b.openInterest>0&&stressed.retailPanic>0&&stressed.institutionalRisk>a.institutionalRisk&&Number.isFinite(stressed.returnImpulse),a,b,stressed};
 }
 return {VERSION,ensure,apply,resetDay,snapshot,selfTest};
});
