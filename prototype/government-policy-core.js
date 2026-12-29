(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.GovernmentPolicyCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const VERSION=3;
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):0));
 const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
 const map=v=>v&&typeof v==='object'?v:{};
 function applyMacroImpact(state,delta){
  const target=state&&typeof state==='object'?state:{},e=target.economy&&typeof target.economy==='object'?target.economy:(target.economy={}),d=map(delta);
  const additive={growth:['gdpGrowth',-8,10],inflation:['inflation',-1.5,18],unemployment:['unemployment',1.5,25],credit:['creditSpread',.4,10],bank:['bankStress',0,100],confidence:['marketConfidence',0,100],supply:['supplyChainPressure',0,100],health:['healthSystemPressure',0,100],fiscalImpulse:['fiscalImpulse',0,4]};
  Object.keys(additive).forEach(key=>{
   if(!Number.isFinite(Number(d[key])))return;
   const [field,min,max]=additive[key],fallback=field==='gdpGrowth'?2:field==='inflation'?2.4:field==='unemployment'?5.2:0;
   e[field]=clamp(num(e[field],fallback)+Number(d[key]),min,max);
  });
  [['energy','energyPriceIndex'],['food','foodPriceIndex']].forEach(([key,field])=>{
   if(!Number.isFinite(Number(d[key])))return;
   e[field]=clamp(num(e[field],100)*(1+Number(d[key])/100),35,400);
  });
  return e;
 }
 function createAdapter(options){
  const opt=options||{},state=opt.state||{};
  const clock=typeof opt.clock==='function'?opt.clock:()=>({date:String(state.simDate||''),day:num(state.day,1)});
  const bankMetrics=typeof opt.bankMetrics==='function'?opt.bankMetrics:()=>map(state.bank);
  const emit=typeof opt.onPolicyEvent==='function'?opt.onPolicyEvent:()=>{};
  function ensure(){
   const p=state.governmentPolicy&&typeof state.governmentPolicy==='object'?state.governmentPolicy:{};
   state.governmentPolicy=Object.assign({
    version:VERSION,lastEvaluatedDay:0,lastAccrualDay:0,lastActionDay:{},
    history:[],fedLiquidityOutstanding:0,fedLiquidityInterestPaid:0,
    treasuryCapitalSupport:0,fiscalProgramBalance:0,assetPurchaseBalance:0,
    energyReserveReleases:0,foodReserveReleases:0,foodSupportOutlays:0,
    strategicOilReserveBarrels:650000000,energyReserveReleasedBarrels:0,interventionCount:0
   },p);
   const x=state.governmentPolicy;
   x.version=VERSION;
   const activationClock=clock()||{};
   if(!(num(x.effectiveFromDay,0)>0)){
    x.effectiveFromDay=Math.max(1,Math.floor(num(state.day,1)));
    x.effectiveFromDate=String(activationClock.date||state.simDate||'');
   }else{
    x.effectiveFromDay=Math.max(1,Math.floor(num(x.effectiveFromDay,1)));
    if(!x.effectiveFromDate)x.effectiveFromDate=String(activationClock.date||state.simDate||'');
   }
   x.lastActionDay=map(x.lastActionDay);
   if(!Array.isArray(x.history))x.history=[];
   ['fedLiquidityOutstanding','fedLiquidityInterestPaid','treasuryCapitalSupport','fiscalProgramBalance','assetPurchaseBalance','energyReserveReleases','foodReserveReleases','foodSupportOutlays','energyReserveReleasedBarrels','interventionCount'].forEach(k=>x[k]=Math.max(0,num(x[k])));
   x.strategicOilReserveBarrels=clamp(num(x.strategicOilReserveBarrels,650000000),0,700000000);
   return x;
  }
  function cooldown(p,id,days,day){return day-num(p.lastActionDay[id],-100000)>=days;}
  function activeCrisis(){
   const active=state.globalCrisis&&state.globalCrisis.active;
   if(!active)return '';
   return String(active.id||active.type||'');
  }
  function record(p,event,day){
   const row=Object.assign({day,date:String((clock()||{}).date||state.simDate||''),id:event.id,authority:event.authority,type:event.type},event);
   p.history.unshift(row);if(p.history.length>100)p.history.length=100;
   p.interventionCount++;
   const cooldownKey=({ 'bank-recapitalization':'treasuryCapital','liquidity-facility':'fedLiquidity','rate-cut':'fedRateCut','rate-hike':'fedRateHike','asset-purchases':'fedAssetPurchases','fiscal-stimulus':'treasuryFiscal','energy-reserve-release':'energyReserveRelease','food-market-support':'foodReserveRelease' })[event.type]||event.type;
   p.lastActionDay[cooldownKey]=day;
   emit(row);
   return row;
  }
  function debtRatioIncrease(amount){
   const e=map(state.economy),b=map(state.bank);
   const gdp=Math.max(1,num(e.nominalGDP,num(e.annualGDP,num(b.externalDeposits)*8)));
   return clamp(amount/gdp*100,0,.8);
  }
  function applyBase(event,macroDelta){applyMacroImpact(state,macroDelta);return event;}
  function accrueFacility(p,day){
   const b=state.bank;if(!b)return;
   const prior=num(p.lastAccrualDay,day);
   const elapsed=Math.max(0,Math.min(30,day-prior));
   if(elapsed>0&&p.fedLiquidityOutstanding>0){
    const annualRate=clamp(num(b.fedLiquidityRate,5.25),0,20)/100;
    const interest=p.fedLiquidityOutstanding*annualRate*elapsed/252;
    p.fedLiquidityOutstanding+=interest;b.fedLiquidityOutstanding=p.fedLiquidityOutstanding;
    p.fedLiquidityInterestPaid+=interest;
    b.wholesaleFunding=Math.max(0,num(b.wholesaleFunding)+interest);
   }
   p.lastAccrualDay=day;
   if(p.fedLiquidityOutstanding>0){
    const metrics=map(bankMetrics()),e=map(state.economy);
    if(num(e.bankStress)<34&&num(e.creditSpread)<1.8&&num(metrics.liquidityCoverageRatio,0)>180&&day-num(p.lastActionDay.fedLiquidity,-100000)>25){
     const cashFloor=Math.max(1000000,num(b.externalDeposits)*.025);
     const repay=Math.min(p.fedLiquidityOutstanding,Math.max(0,num(b.cashReserves)-cashFloor),p.fedLiquidityOutstanding*.035);
     if(repay>0){
      p.fedLiquidityOutstanding-=repay;b.fedLiquidityOutstanding=p.fedLiquidityOutstanding;
      b.cashReserves=Math.max(0,num(b.cashReserves)-repay);
      b.wholesaleFunding=Math.max(0,num(b.wholesaleFunding)-repay);
      p.lastFacilityRepaymentDay=day;
     }
    }
   }
  }
  function policyEvent(id,authority,type,title,detail,values){
   return Object.assign({id,authority,type,title,detail,market:0,macro:{},sectors:{},crossAsset:{halfLifeDays:6,vixPoints:0,yieldsBps:{}}},values||{});
  }
  function candidates(day,p,metrics){
   const e=map(state.economy),b=map(state.bank),active=activeCrisis();
   const lcr=num(metrics.liquidityCoverageRatio,2500),capital=num(metrics.capitalAdequacyRatio,12.8);
   const bankStress=num(e.bankStress),spread=num(e.creditSpread),growth=num(e.gdpGrowth),unemployment=num(e.unemployment);
   const inflation=num(e.inflation),confidence=num(e.marketConfidence),supply=num(e.supplyChainPressure);
   const energy=num(e.energyPriceIndex,100),food=num(e.foodPriceIndex,100);
   const rows=[];
   // A Treasury recapitalization is reserved for an undercapitalized systemic bank, not an ordinary weak lender.
   if(capital<6.5&&bankStress>=62&&['credit','sovereign',''].includes(active)&&cooldown(p,'treasuryCapital',90,day)){
    const rwa=Math.max(1000000,num(metrics.riskWeightedAssets,num(b.commercialLoanBook)+num(b.retailLoanBook)+num(b.securities)*.2));
    const targetCapital=8.5;
    const amount=clamp(rwa*(targetCapital/100-Math.max(0,capital)/100),1000000,Math.max(1000000,num(b.externalDeposits)*.12));
    rows.push({priority:1,run:()=>{
     b.cashReserves=Math.max(0,num(b.cashReserves))+amount;
     b.governmentCapitalSupport=Math.max(0,num(b.governmentCapitalSupport))+amount;
     p.treasuryCapitalSupport+=amount;
     e.publicDebtRatio=clamp(num(e.publicDebtRatio,98)+debtRatioIncrease(amount),20,250);
     return policyEvent('treasury-bank-recapitalization','US Treasury / Congress','bank-recapitalization','财政部批准系统重要性银行资本支持',
      '银行资本充足率已跌破审慎阈值，且系统性信用压力仍高。财政部通过有条件的资本注入恢复资本缓冲；资金计入公共财政负担，附带资产质量审查、分红与高管薪酬限制及后续退出安排。该措施不是无条件兜底。',
      {market:.002,macro:{bank:-7,credit:-.18,confidence:1.2},sectors:{'金融':.006},crossAsset:{halfLifeDays:9,vixPoints:-1.6,yieldsBps:{'2Y':-2,'5Y':-1,'10Y':1},goldPct:.1,btcPct:.25}});
    }});
   }
   const systemicBankStress=bankStress>=68||(spread>=3.8&&bankStress>=52)||(['credit','sovereign'].includes(active)&&bankStress>=42);
   const facilityDeposits=Math.max(1000000,num(b.externalDeposits));
   const facilityRoom=Math.max(0,facilityDeposits*.32-num(p.fedLiquidityOutstanding));
   if(systemicBankStress&&(lcr<145||capital<8.5||spread>=5)&&facilityRoom>=1000000&&cooldown(p,'fedLiquidity',14,day)){
    const deposits=facilityDeposits;
    const gap=clamp((155-lcr)/155,.04,.32);
    const amount=Math.min(facilityRoom,clamp(deposits*gap,1000000,deposits*.32));
    rows.push({priority:2,run:()=>{
     b.cashReserves=Math.max(0,num(b.cashReserves))+amount;
     b.wholesaleFunding=Math.max(0,num(b.wholesaleFunding))+amount;
     b.fedLiquidityOutstanding=Math.max(0,num(b.fedLiquidityOutstanding))+amount;
     b.fedLiquidityRate=clamp(num(e.policyRate,4.25)+1.0,.25,15);
     p.fedLiquidityOutstanding+=amount;b.fedLiquidityOutstanding=p.fedLiquidityOutstanding;
     return policyEvent('federal-reserve-liquidity-facility','Federal Reserve','liquidity-facility','美联储启动临时银行流动性工具',
      '银行融资市场和短期流动性指标达到压力阈值，美联储向符合条件的机构提供有抵押、计息并设有到期安排的临时融资。该工具补充流动性，不直接弥补资不抵债，也不承诺维持股票价格；使用余额及利息会随系统压力缓解逐步偿还。',
      {market:.0015,macro:{bank:-5,credit:-.12,confidence:.6},sectors:{'金融':.003},crossAsset:{halfLifeDays:7,vixPoints:-1.1,yieldsBps:{'3M':-3,'1Y':-2,'2Y':-1},goldPct:-.08,btcPct:.2,ethPct:.15,altcoinPct:.12}});
    }});
   }
   const supplyShockInflation=supply>=38&&(energy>=135||food>=130);
   const rateHikeAllowed=inflation>=5.0&&unemployment<=7.8&&bankStress<66&&spread<4.5&&
    !supplyShockInflation&&(growth>-1.2||inflation>=7.5)&&num(e.policyRate,4.25)<Math.min(15,inflation+1.5)&&cooldown(p,'fedRateHike',28,day);
   if(rateHikeAllowed){
    rows.push({priority:3,run:()=>{
     const before=num(e.policyRate,4.25),hike=Math.min(inflation>=7.5?.50:.25,15-before);
     e.policyRate=clamp(before+hike,.05,15);e.lastPolicyChangeDay=day;
     return policyEvent('federal-reserve-rate-hike','Federal Reserve / FOMC','rate-hike','美联储提高联邦基金目标利率',
      '通胀持续明显高于目标，且银行压力与信用利差尚未达到阻止紧缩的程度。美联储将政策利率上调 '+hike.toFixed(2)+' 个百分点以抑制需求与通胀预期。若通胀主要来自能源或食品供给冲击，模型不会仅凭价格飙升机械加息；融资成本上升会压制利率敏感行业，短端收益率通常先行上行。',
      {market:-.0018,macro:{confidence:-.25,credit:.035},sectors:{'房地产':-.0035,'科技':-.002,'建筑':-.0015,'公用事业':-.0012,'金融':-.0005},
       crossAsset:{halfLifeDays:9,vixPoints:.25,yieldsBps:{'3M':22,'1Y':19,'2Y':16,'5Y':9,'10Y':4},goldPct:-.3,silverPct:-.18,btcPct:-.38,ethPct:-.42,altcoinPct:-.5}});
    }});
   }
   const rateAllowed=inflation<=3.0&&growth<=.5&&unemployment>=6.8&&num(e.policyRate,4.25)>.35;
   if(rateAllowed&&!state.globalCrisis?.active&&cooldown(p,'fedRateCut',28,day)){
    rows.push({priority:3,run:()=>{
     const before=num(e.policyRate,4.25),cut=Math.min(.25,before-.05);
     e.policyRate=clamp(before-cut,.05,15);e.lastPolicyChangeDay=day;
     return policyEvent('federal-reserve-rate-cut','Federal Reserve / FOMC','rate-cut','美联储下调联邦基金目标利率',
      '经济增长、就业和通胀数据共同满足宽松条件，美联储将政策利率下调 '+cut.toFixed(2)+' 个百分点。较低的短端利率会影响融资成本和收益率曲线，但对长期国债、美元资产和股票的影响仍取决于通胀预期、期限溢价与市场对衰退的判断。',
      {market:.0025,macro:{confidence:.7},sectors:{'房地产':.003,'公用事业':.002,'科技':.0015},crossAsset:{halfLifeDays:10,vixPoints:-.9,yieldsBps:{'3M':-25,'1Y':-18,'2Y':-13,'5Y':-7,'10Y':-3},goldPct:.35,silverPct:.18,btcPct:.35,ethPct:.28,altcoinPct:.22}});
    }});
   }
   const assetPurchaseCap=Math.max(10000000,num(b.externalDeposits,100000000)*.15);
   if(num(e.policyRate,.5)<=.55&&growth<=.2&&unemployment>=7.0&&inflation<=2.6&&confidence<=48&&p.assetPurchaseBalance<assetPurchaseCap&&cooldown(p,'fedAssetPurchases',35,day)){
    const purchase=Math.min(assetPurchaseCap-p.assetPurchaseBalance,clamp(num(b.externalDeposits,100000000)*.025,2500000,12000000));
    rows.push({priority:4,run:()=>{
     p.assetPurchaseBalance+=purchase;
     return policyEvent('federal-reserve-asset-purchases','Federal Reserve / FOMC','asset-purchases','美联储扩大国债资产购买计划',
      '政策利率已接近有效下限，增长和就业仍弱、通胀低于限制水平，美联储扩大国债购买以缓解期限溢价和市场流动性压力。购买规模记入政策资产负债表代理值；长期收益率可能下降，但不会保证风险资产上涨。',
      {market:.003,macro:{confidence:1.3},sectors:{'房地产':.002,'公用事业':.0015,'科技':.001},crossAsset:{halfLifeDays:12,vixPoints:-1.4,yieldsBps:{'2Y':-5,'5Y':-12,'10Y':-17},goldPct:.55,silverPct:.25,btcPct:.35,ethPct:.3,altcoinPct:.25}});
    }});
   }
   if(growth<=-.8&&unemployment>=7.2&&confidence<=47&&inflation<=3.8&&num(e.fiscalImpulse)<1.8&&num(e.publicDebtRatio,98)<185&&cooldown(p,'treasuryFiscal',35,day)){
    const amount=clamp(num(b.externalDeposits,100000000)*.018,1500000,9000000);
    rows.push({priority:5,run:()=>{
     p.fiscalProgramBalance+=amount;
     e.fiscalImpulse=clamp(num(e.fiscalImpulse)+.16,0,4);
     e.publicDebtRatio=clamp(num(e.publicDebtRatio,98)+Math.max(.05,debtRatioIncrease(amount)),20,250);
     return policyEvent('treasury-fiscal-stabilization','US Treasury / Congress','fiscal-stimulus','财政部与国会推出有针对性的经济稳定方案',
      '经济进入深度放缓且就业、信心同时恶化，通胀条件允许时，政府扩大失业支持、州与地方转移支付及基础设施项目。财政支出逐步落地，短期需求得到缓冲，但公共债务和未来融资需求上升，项目执行也存在时滞。',
      {market:.0035,macro:{growth:.10,unemployment:-.045,confidence:1.4},sectors:{'建筑':.005,'工业':.0035,'交通':.003,'医疗':.002,'消费':.0025,'零售':.0018},crossAsset:{halfLifeDays:12,vixPoints:-.65,yieldsBps:{'2Y':2,'5Y':5,'10Y':8},copperPct:.25,cornPct:.12,goldPct:.12,btcPct:.15}});
    }});
   }
   const oilReserve=Math.max(0,num(p.strategicOilReserveBarrels,650000000));
   if(energy>=140&&supply>=38&&inflation>=3.5&&oilReserve>150000000&&cooldown(p,'energyReserveRelease',25,day)){
    rows.push({priority:6,run:()=>{
     const releaseBarrels=Math.min(Math.max(0,oilReserve-150000000),Math.max(4000000,Math.min(9000000,oilReserve*.012)));
     const scale=clamp(releaseBarrels/7800000,.25,1.2);
     p.strategicOilReserveBarrels=Math.max(150000000,oilReserve-releaseBarrels);
     p.energyReserveReleasedBarrels+=releaseBarrels;p.energyReserveReleases++;
     return policyEvent('strategic-petroleum-reserve-release','US Department of Energy','energy-reserve-release','能源部授权释放战略石油储备',
      '能源价格、供应链压力和通胀同时处于高位，能源部释放有限数量的战略石油储备以缓和短期供应缺口。本次约释放 '+(releaseBarrels/1000000).toFixed(1)+' 百万桶；库存下降至模型安全下限后停止自动释放。储备投放不能替代新增产能，也无法完全抵消长期地缘冲突或运输中断。',
      {market:.001*scale,macro:{energy:-1.1*scale,supply:-.7*scale,inflation:-.025*scale},sectors:{'能源':-.0015*scale,'交通':.0015*scale,'工业':.0008*scale,'消费':.0008*scale},crossAsset:{halfLifeDays:5,vixPoints:-.2*scale,yieldsBps:{'5Y':-1*scale,'10Y':-1*scale},crudePct:-.85*scale,naturalGasPct:-.08*scale}});
    }});
   }
   const foodSupportCap=Math.max(5000000,num(b.externalDeposits,100000000)*.08);
   if(food>=130&&supply>=34&&inflation>=3.5&&p.foodSupportOutlays<foodSupportCap&&cooldown(p,'foodReserveRelease',28,day)){
    rows.push({priority:7,run:()=>{
     const supportCost=Math.min(foodSupportCap-p.foodSupportOutlays,clamp(num(b.externalDeposits,100000000)*.002,250000,2000000));
     p.foodSupportOutlays+=supportCost;p.fiscalProgramBalance+=supportCost;p.foodReserveReleases++;
     e.publicDebtRatio=clamp(num(e.publicDebtRatio,98)+debtRatioIncrease(supportCost),20,250);
     return policyEvent('usda-food-market-support','USDA','food-market-support','农业部扩大定向食品援助并协调农产品供应',
      '食品价格、供应链压力和通胀同时处于高位，农业部扩大面向低收入家庭的食品援助，并协调农产品采购、运输和临时物流支持。本方案有明确财政成本，能够缓和家庭食品负担和局部供应瓶颈，但不能凭空增加农业产量。',
      {market:.0004,macro:{food:-.45,inflation:-.02,supply:-.2},sectors:{'农业':.0002,'消费':.0008,'零售':.0004},crossAsset:{halfLifeDays:5,vixPoints:-.08,yieldsBps:{'5Y':.5},cornPct:-.35}});
    }});
   }
   return rows;
  }
  function onTick(){
   const p=ensure(),day=Math.max(1,Math.floor(num(state.day,1)));
   if(day<p.effectiveFromDay)return {skipped:'before-effective-date'};
   if(day<=num(p.lastEvaluatedDay))return {skipped:'already-evaluated'};
   p.lastEvaluatedDay=day;
   accrueFacility(p,day);
   const metrics=map(bankMetrics());
   const rows=candidates(day,p,metrics).sort((a,b)=>a.priority-b.priority);
   if(!rows.length)return {evaluated:true,action:null};
   const row=rows[0],event=row.run();
   applyBase(event,event.macro);
   event.date=String((clock()||{}).date||state.simDate||'');
   event.day=day;
   event.createdAtTick=num(state.dayTicks);
   record(p,event,day);
   return {evaluated:true,action:event.type,event};
  }
  function dashboard(){
   const p=ensure(),metrics=map(bankMetrics()),e=map(state.economy);
   return {version:VERSION,effectiveFromDay:p.effectiveFromDay,effectiveFromDate:p.effectiveFromDate,
    interventionCount:p.interventionCount,lastEvaluatedDay:p.lastEvaluatedDay,
    lastActions:Object.assign({},p.lastActionDay),fedLiquidityOutstanding:p.fedLiquidityOutstanding,
    treasuryCapitalSupport:p.treasuryCapitalSupport,fiscalProgramBalance:p.fiscalProgramBalance,
    assetPurchaseBalance:p.assetPurchaseBalance,strategicOilReserveBarrels:p.strategicOilReserveBarrels,
    energyReserveReleasedBarrels:p.energyReserveReleasedBarrels,foodSupportOutlays:p.foodSupportOutlays,
    capitalAdequacyRatio:num(metrics.capitalAdequacyRatio),
    liquidityCoverageRatio:num(metrics.liquidityCoverageRatio),bankStress:num(e.bankStress),
    history:p.history.slice(0,20)};
  }
  function selfTest(){
   const healthy={day:1,simDate:'2015-01-02',economy:{policyRate:4.25,inflation:2.4,gdpGrowth:2.1,unemployment:5.2,creditSpread:.9,bankStress:7,marketConfidence:65,publicDebtRatio:98,supplyChainPressure:12,energyPriceIndex:100,foodPriceIndex:100,fiscalImpulse:0},bank:{externalDeposits:100000000,cashReserves:12000000,wholesaleFunding:2000000},globalCrisis:{active:null}};
   const healthyBridge=createAdapter({state:healthy,bankMetrics:()=>({capitalAdequacyRatio:12.8,liquidityCoverageRatio:2500}),onPolicyEvent:()=>{}});
   const quiet=healthyBridge.onTick();
   const duplicate=healthyBridge.onTick();
   const stress={day:8,simDate:'2015-01-13',economy:{policyRate:4.25,inflation:2.5,gdpGrowth:-1.7,unemployment:8.7,creditSpread:4.8,bankStress:82,marketConfidence:31,publicDebtRatio:108,supplyChainPressure:22,energyPriceIndex:104,foodPriceIndex:105,fiscalImpulse:0},bank:{externalDeposits:100000000,cashReserves:2000000,wholesaleFunding:2000000},globalCrisis:{active:{id:'credit'}}};
   const events=[];
   const stressedBridge=createAdapter({state:stress,bankMetrics:()=>({capitalAdequacyRatio:8.2,liquidityCoverageRatio:82,riskWeightedAssets:80000000}),onPolicyEvent:e=>events.push(e)});
   const rescue=stressedBridge.onTick();
   const rateBlocked=stress.economy.policyRate===4.25;
   const bankFacility=rescue.action==='liquidity-facility'&&stress.bank.cashReserves>2000000&&stress.bank.wholesaleFunding>2000000;
   const energyStress={day:9,economy:{policyRate:4.25,inflation:5.1,gdpGrowth:1,unemployment:5.2,creditSpread:1,bankStress:10,marketConfidence:61,publicDebtRatio:98,supplyChainPressure:66,energyPriceIndex:166,foodPriceIndex:105,fiscalImpulse:0},bank:{externalDeposits:100000000},globalCrisis:{active:null}};
   const energyEvents=[];
   const energyBridge=createAdapter({state:energyStress,bankMetrics:()=>({capitalAdequacyRatio:12,liquidityCoverageRatio:800}),onPolicyEvent:e=>energyEvents.push(e)});
   const energyAction=energyBridge.onTick();
   const reserveLinked=energyAction.action==='energy-reserve-release'&&energyStress.economy.energyPriceIndex<166&&energyEvents[0].crossAsset.crudePct<0;
   return {ok:quiet.action===null&&duplicate.skipped==='already-evaluated'&&bankFacility&&rateBlocked&&reserveLinked,
    checks:{healthyMarketNoIntervention:quiet.action===null,dailyEvaluationIdempotent:duplicate.skipped==='already-evaluated',
     systemicBankLiquidityFacility:bankFacility,highInflationBlocksRateCut:rateBlocked,strategicReserveMovesEnergyAndOil:reserveLinked}};
  }
  return {VERSION,ensure,onTick,dashboard,selfTest};
 }
 return {VERSION,createAdapter,applyMacroImpact};
});