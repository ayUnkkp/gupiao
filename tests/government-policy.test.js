'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=()=>fs.readFileSync(path.join(__dirname,'..','prototype','government-policy-core.js'),'utf8');
function load(){
 const sandbox={window:{},console};
 vm.runInNewContext(source(),sandbox);
 return sandbox.GovernmentPolicyCore;
}
test('healthy markets do not trigger automatic government intervention',()=>{
 const api=load(),state={day:1,simDate:'2015-01-02',economy:{policyRate:4.25,inflation:2.4,gdpGrowth:2.1,unemployment:5.2,creditSpread:.9,bankStress:7,marketConfidence:65,publicDebtRatio:98,supplyChainPressure:12,energyPriceIndex:100,foodPriceIndex:100},bank:{externalDeposits:100000000}};
 const bridge=api.createAdapter({state,bankMetrics:()=>({capitalAdequacyRatio:12.8,liquidityCoverageRatio:2500}),onPolicyEvent:()=>{}});
 assert.equal(bridge.onTick().action,null);
});
test('systemic bank stress opens a temporary funded liquidity facility, not a free capital grant',()=>{
 const api=load(),events=[],state={day:6,simDate:'2015-01-09',economy:{policyRate:4.25,inflation:2.5,gdpGrowth:-1.7,unemployment:8.7,creditSpread:4.8,bankStress:82,marketConfidence:31,publicDebtRatio:108,supplyChainPressure:22,energyPriceIndex:104,foodPriceIndex:105},bank:{externalDeposits:100000000,cashReserves:2000000,wholesaleFunding:2000000},globalCrisis:{active:{id:'credit'}}};
 const bridge=api.createAdapter({state,bankMetrics:()=>({capitalAdequacyRatio:8.2,liquidityCoverageRatio:82,riskWeightedAssets:80000000}),onPolicyEvent:e=>events.push(e)});
 const result=bridge.onTick();
 assert.equal(result.action,'liquidity-facility');
 assert.ok(state.bank.cashReserves>2000000);
 assert.ok(state.bank.wholesaleFunding>2000000);
 assert.ok(state.governmentPolicy.fedLiquidityOutstanding>0);
 assert.equal(state.economy.bankStress,77);
 assert.equal(state.economy.creditSpread,4.68);
 assert.equal(state.economy.marketConfidence,31.6);
 assert.equal(state.bank.governmentCapitalSupport,undefined);
 assert.ok(events[0].crossAsset.vixPoints<0);
});
test('severe undercapitalization receives Treasury capital with a recorded fiscal cost',()=>{
 const api=load(),events=[],state={day:15,economy:{policyRate:4,inflation:2.2,gdpGrowth:-2,unemployment:9,creditSpread:5,bankStress:90,marketConfidence:25,publicDebtRatio:110},bank:{externalDeposits:100000000,cashReserves:500000,wholesaleFunding:2000000},globalCrisis:{active:{id:'credit'}}};
 const bridge=api.createAdapter({state,bankMetrics:()=>({capitalAdequacyRatio:4.2,liquidityCoverageRatio:65,riskWeightedAssets:80000000}),onPolicyEvent:e=>events.push(e)});
 const result=bridge.onTick();
 assert.equal(result.action,'bank-recapitalization');
 assert.ok(state.bank.governmentCapitalSupport>0);
 assert.ok(state.economy.publicDebtRatio>110);
 assert.ok(events[0].detail.includes('资本'));
});
test('high inflation blocks broad fiscal stimulus and discretionary rate cuts',()=>{
 const api=load(),state={day:20,economy:{policyRate:4.25,inflation:7.2,gdpGrowth:-2.3,unemployment:10,creditSpread:2,bankStress:20,marketConfidence:30,publicDebtRatio:100,supplyChainPressure:20,energyPriceIndex:100,foodPriceIndex:100,fiscalImpulse:0},bank:{externalDeposits:100000000},globalCrisis:{active:null}};
 const bridge=api.createAdapter({state,bankMetrics:()=>({capitalAdequacyRatio:12,liquidityCoverageRatio:500}),onPolicyEvent:()=>{}});
 assert.equal(bridge.onTick().action,null);
 assert.equal(state.economy.policyRate,4.25);
 assert.equal(state.economy.fiscalImpulse,0);
});
test('high inflation with contained bank stress triggers a measured rate hike',()=>{
 const api=load(),events=[],state={day:21,economy:{policyRate:3.0,inflation:7.8,gdpGrowth:1.6,unemployment:4.7,creditSpread:1.1,bankStress:12,marketConfidence:58,publicDebtRatio:98,supplyChainPressure:14,energyPriceIndex:100,foodPriceIndex:100,fiscalImpulse:0},bank:{externalDeposits:100000000},globalCrisis:{active:null}};
 const bridge=api.createAdapter({state,bankMetrics:()=>({capitalAdequacyRatio:12.4,liquidityCoverageRatio:700}),onPolicyEvent:e=>events.push(e)});
 const result=bridge.onTick();
 assert.equal(result.action,'rate-hike');
 assert.equal(state.economy.policyRate,3.5);
 assert.equal(state.economy.marketConfidence,57.75);
 assert.ok(events[0].crossAsset.yieldsBps['2Y']>0);
 assert.ok(events[0].sectors['房地产']<0);
});
test('oil reserve release has a finite inventory and stops at its safety floor',()=>{
 const api=load(),state={day:35,economy:{policyRate:4.25,inflation:5.1,gdpGrowth:1,unemployment:5.2,creditSpread:1,bankStress:10,marketConfidence:61,publicDebtRatio:98,supplyChainPressure:66,energyPriceIndex:166,foodPriceIndex:105,fiscalImpulse:0},bank:{externalDeposits:100000000},globalCrisis:{active:null}};
 const bridge=api.createAdapter({state,bankMetrics:()=>({capitalAdequacyRatio:12,liquidityCoverageRatio:800}),onPolicyEvent:()=>{}});
 const first=bridge.onTick();
 assert.equal(first.action,'energy-reserve-release');
 assert.ok(state.governmentPolicy.energyReserveReleasedBarrels>0);
 assert.ok(state.governmentPolicy.strategicOilReserveBarrels>=150000000);
 const exhausted={day:36,economy:Object.assign({},state.economy,{energyPriceIndex:166}),bank:{externalDeposits:100000000},governmentPolicy:{strategicOilReserveBarrels:150000000},globalCrisis:{active:null}};
 const exhaustedBridge=api.createAdapter({state:exhausted,bankMetrics:()=>({capitalAdequacyRatio:12,liquidityCoverageRatio:800}),onPolicyEvent:()=>{}});
 assert.equal(exhaustedBridge.onTick().action,null);
});
test('USDA food assistance records fiscal cost and reduces food-price pressure modestly',()=>{
 const api=load(),events=[],state={day:40,economy:{policyRate:4.25,inflation:5.1,gdpGrowth:1,unemployment:5.2,creditSpread:1,bankStress:10,marketConfidence:61,publicDebtRatio:98,supplyChainPressure:66,energyPriceIndex:100,foodPriceIndex:145,fiscalImpulse:0},bank:{externalDeposits:100000000},globalCrisis:{active:null}};
 const bridge=api.createAdapter({state,bankMetrics:()=>({capitalAdequacyRatio:12,liquidityCoverageRatio:800}),onPolicyEvent:e=>events.push(e)});
 const result=bridge.onTick();
 assert.equal(result.action,'food-market-support');
 assert.ok(state.governmentPolicy.foodSupportOutlays>0);
 assert.ok(state.economy.foodPriceIndex<145);
 assert.ok(state.economy.publicDebtRatio>98);
 assert.ok(events[0].detail.includes('财政成本'));
});
test('deep recession fiscal response transmits to equity sectors and duration yields',()=>{
 const api=load(),events=[],state={day:30,economy:{policyRate:1.5,inflation:2.2,gdpGrowth:-2.1,unemployment:9.2,creditSpread:2.2,bankStress:28,marketConfidence:35,publicDebtRatio:104,supplyChainPressure:18,energyPriceIndex:100,foodPriceIndex:100,fiscalImpulse:0},bank:{externalDeposits:100000000},globalCrisis:{active:{id:'pandemic'}}};
 const bridge=api.createAdapter({state,bankMetrics:()=>({capitalAdequacyRatio:11,liquidityCoverageRatio:450}),onPolicyEvent:e=>events.push(e)});
 const result=bridge.onTick();
 assert.equal(result.action,'fiscal-stimulus');
 assert.ok(state.economy.gdpGrowth>-2.1);
 assert.ok(events[0].sectors['建筑']>0);
 assert.ok(events[0].crossAsset.yieldsBps['10Y']>0);
});
test('the app sends existing FDIC resolutions to macro and futures engines exactly once',()=>{
 const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
 const start=app.indexOf('function processGovernmentBankResolution(){');
 const end=app.indexOf('if(window.FuturesMarketUI&&futuresMarketBridge){',start);
 assert.ok(start>=0&&end>start,'FDIC cross-asset dispatcher exists');
 const helper=app.slice(start,end);
 const api=load(),state={day:12,simDate:'2015-01-19',economy:{bankStress:7,creditSpread:.9,marketConfidence:65},bank:{insuranceLimit:250000,lastResolutionDay:12,lastResolutionType:'insured_deposit_payout',lastUninsuredRecovery:.64},stocks:[{id:1,sector:'金融',price:100},{id:2,sector:'能源',price:80}],governmentPolicy:{history:[],lastActionDay:{},interventionCount:0}};
 const queued=[],macroEvents=[],futureEvents=[];
 const dispatch=new Function('s','simulationClock','queueEventPricePath','macroMarketBridge','futuresMarketBridge','isCompanyPriceFrozen','window',helper+';return processGovernmentBankResolution();');
 const macro={onMacroEvent:event=>macroEvents.push(event)},futures={onMacroEvent:event=>futureEvents.push(event)},browser={GovernmentPolicyCore:api};
 const first=dispatch(state,()=>({date:'2015-01-19'}),(target,field,move,tier)=>queued.push({target,field,move,tier}),macro,futures,()=>false,browser);
 const second=dispatch(state,()=>({date:'2015-01-19'}),(target,field,move,tier)=>queued.push({target,field,move,tier}),macro,futures,()=>false,browser);
 assert.equal(first,true);
 assert.equal(second,false);
 assert.equal(macroEvents.length,1);
 assert.equal(futureEvents.length,1);
 assert.ok(macroEvents[0].crossAsset.vixPoints>0);
 assert.ok(macroEvents[0].crossAsset.yieldsBps['10Y']<0);
 assert.equal(queued.filter(item=>item.target===state).length,1);
 assert.equal(state.governmentPolicy.interventionCount,1);
 assert.equal(state.governmentPolicy.lastEvaluatedDay,12);
 assert.equal(state.economy.bankStress,10.5);
 assert.equal(state.economy.creditSpread,1.22);
 assert.equal(state.economy.marketConfidence,63.2);
 assert.equal(state.economy.bankStress,10.5);
 assert.equal(state.economy.creditSpread,1.22);
 assert.equal(state.economy.marketConfidence,63.2);
});
test('strategic reserve response changes macro prices and queues commodity futures shocks',()=>{
 const api=load(),events=[],state={day:35,economy:{policyRate:4.25,inflation:5.1,gdpGrowth:1,unemployment:5.2,creditSpread:1,bankStress:10,marketConfidence:61,publicDebtRatio:98,supplyChainPressure:66,energyPriceIndex:166,foodPriceIndex:105,fiscalImpulse:0},bank:{externalDeposits:100000000},globalCrisis:{active:null}};
 const bridge=api.createAdapter({state,bankMetrics:()=>({capitalAdequacyRatio:12,liquidityCoverageRatio:800}),onPolicyEvent:e=>events.push(e)});
 const result=bridge.onTick();
 assert.equal(result.action,'energy-reserve-release');
 assert.ok(state.economy.energyPriceIndex<166);
 assert.ok(state.governmentPolicy.energyReserveReleasedBarrels>0);
 assert.ok(events[0].crossAsset.crudePct<0);
});


test('legacy save activates government policy at its current simulation date without replaying prior days',()=>{
 const api=load(),state={day:9,simDate:'2015-01-13',economy:{policyRate:4.25,inflation:2.5,gdpGrowth:-1.7,unemployment:8.7,creditSpread:4.8,bankStress:82,marketConfidence:31,publicDebtRatio:108,supplyChainPressure:22,energyPriceIndex:104,foodPriceIndex:105},bank:{externalDeposits:100000000,cashReserves:2000000},globalCrisis:{active:{id:'credit'}},governmentPolicy:{version:2,lastEvaluatedDay:9,lastAccrualDay:9,history:[{day:6,type:'legacy-history'}],interventionCount:0}};
 const bridge=api.createAdapter({state,bankMetrics:()=>({capitalAdequacyRatio:8.2,liquidityCoverageRatio:82,riskWeightedAssets:80000000}),onPolicyEvent:()=>{}});
 const result=bridge.onTick(),dashboard=bridge.dashboard();
 assert.equal(result.skipped,'already-evaluated');
 assert.equal(dashboard.effectiveFromDay,9);
 assert.equal(dashboard.effectiveFromDate,'2015-01-13');
 assert.equal(state.governmentPolicy.history.length,1);
 assert.equal(state.governmentPolicy.history[0].type,'legacy-history');
});

test('policy cannot act before its explicit effective simulation day',()=>{
 const api=load(),state={day:7,simDate:'2015-01-09',economy:{policyRate:4.25,inflation:2.5,gdpGrowth:-2,unemployment:9,creditSpread:5,bankStress:90,marketConfidence:25,publicDebtRatio:110,supplyChainPressure:22,energyPriceIndex:104,foodPriceIndex:105},bank:{externalDeposits:100000000,cashReserves:500000},globalCrisis:{active:{id:'credit'}},governmentPolicy:{effectiveFromDay:9,effectiveFromDate:'2015-01-13',lastEvaluatedDay:0,lastAccrualDay:0,history:[],interventionCount:0}};
 const bridge=api.createAdapter({state,bankMetrics:()=>({capitalAdequacyRatio:4.2,liquidityCoverageRatio:65,riskWeightedAssets:80000000}),onPolicyEvent:()=>{}});
 const before=state.economy.bankStress;
 const result=bridge.onTick();
 assert.equal(result.skipped,'before-effective-date');
 assert.equal(state.economy.bankStress,before);
 assert.equal(state.governmentPolicy.lastEvaluatedDay,0);
 assert.equal(state.governmentPolicy.history.length,0);
});
