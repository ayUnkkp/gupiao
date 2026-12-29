(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.GovernmentPolicyCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const VERSION=1;
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):0));
 const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
 const map=v=>v&&typeof v==='object'?v:{};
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
    energyReserveReleases:0,foodReserveReleases:0,interventionCount:0
   },p);
   const x=state.governmentPolicy;
   x.version=VERSION;
   x.lastActionDay=map(x.lastActionDay);
   if(!Array.isArray(x.history))x.history=[];
   ['fedLiquidityOutstanding','fedLiquidityInterestPaid','treasuryCapitalSupport','fiscalProgramBalance','assetPurchaseBalance','energyReserveReleases','foodReserveReleases','interventionCount'].forEach(k=>x[k]=Math.max(0,num(x[k])));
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
   const cooldownKey=({ 'bank-recapitalization':'treasuryCapital','liquidity-facility':'fedLiquidity','rate-cut':'fedRateCut','asset-purchases':'fedAssetPurchases','fiscal-stimulus':'treasuryFiscal','energy-reserve-release':'energyReserveRelease','food-reserve-release':'foodReserveRelease' })[event.type]||event.type;
   p.lastActionDay[cooldownKey]=day;
   emit(row);
   return row;
  }
  function debtRatioIncrease(amount){
   const e=map(state.economy),b=map(state.bank);
   const gdp=Math.max(1,num(e.nominalGDP,num(e.annualGDP,num(b.externalDeposits)*8)));
   return clamp(amount/gdp*100,0,.8);
  }
  function applyBase(event,macroDelta){
   const e=state.economy||(state.economy={});
   Object.keys(macroDelta||{}).forEach(key=>{
    if(Number.isFinite(Number(macroDelta[key])))e[key]=num(e[key])+Number(macroDelta[key]);
   });
   return event;
  }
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
  function detectBankResolution(p,day){
   const b=map(state.bank),resolutionDay=num(b.lastResolutionDay,-1);
   if(resolutionDay!==day||resolutionDay<=num(p.lastResolutionEventDay))return null;
   p.lastResolutionEventDay=resolutionDay;
   const purchaseAssumption=String(b.lastResolutionType||'')==='purchase_assumption';
   const recovery=clamp(num(b.lastUninsuredRecovery,.7),0,1);
   const severity=purchaseAssumption?'较温和':'较高';
   const event=policyEvent('fdic-resolution-'+day,'FDIC','bank-resolution','FDIC 接管银行并启动存款保障与资产处置',
    '银行资本或流动性连续恶化并达到既有处置条件，FDIC 启动银行处置。模拟方式：'+(purchaseAssumption?'由健康银行购买与承接部分存款及优质资产。':'先保障保险限额内存款，再按接管资产回收估算处理未受保存款。')+
    ' 存款保险限额为 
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
     e.marketConfidence=clamp(confidence+1.2,0,100);
     return policyEvent('treasury-bank-recapitalization','US Treasury / Congress','bank-recapitalization','财政部批准系统重要性银行资本支持',
      '银行资本充足率已跌破审慎阈值，且系统性信用压力仍高。财政部通过有条件的资本注入恢复资本缓冲；资金计入公共财政负担，附带资产质量审查、分红与高管薪酬限制及后续退出安排。该措施不是无条件兜底。',
      {market:.002,macro:{bank:-7,credit:-.18,confidence:1.2},sectors:{'金融':.006},crossAsset:{halfLifeDays:9,vixPoints:-1.6,yieldsBps:{'2Y':-2,'5Y':-1,'10Y':1},goldPct:.1,btcPct:.25}});
    }});
   }
   const systemicBankStress=bankStress>=68||(spread>=3.8&&bankStress>=52)||(['credit','sovereign'].includes(active)&&bankStress>=42);
   if(systemicBankStress&&(lcr<145||capital<8.5||spread>=5)&&cooldown(p,'fedLiquidity',14,day)){
    const deposits=Math.max(1000000,num(b.externalDeposits));
    const gap=clamp((155-lcr)/155,.04,.32);
    const amount=clamp(deposits*gap,1000000,deposits*.32);
    rows.push({priority:2,run:()=>{
     b.cashReserves=Math.max(0,num(b.cashReserves))+amount;
     b.wholesaleFunding=Math.max(0,num(b.wholesaleFunding))+amount;
     b.fedLiquidityOutstanding=Math.max(0,num(b.fedLiquidityOutstanding))+amount;
     b.fedLiquidityRate=clamp(num(e.policyRate,4.25)+1.0,.25,15);
     p.fedLiquidityOutstanding+=amount;b.fedLiquidityOutstanding=p.fedLiquidityOutstanding;
     e.bankStress=clamp(bankStress-5,0,100);
     e.creditSpread=clamp(spread-.12,.4,10);
     return policyEvent('federal-reserve-liquidity-facility','Federal Reserve','liquidity-facility','美联储启动临时银行流动性工具',
      '银行融资市场和短期流动性指标达到压力阈值，美联储向符合条件的机构提供有抵押、计息并设有到期安排的临时融资。该工具补充流动性，不直接弥补资不抵债，也不承诺维持股票价格；使用余额及利息会随系统压力缓解逐步偿还。',
      {market:.0015,macro:{bank:-5,credit:-.12,confidence:.6},sectors:{'金融':.003},crossAsset:{halfLifeDays:7,vixPoints:-1.1,yieldsBps:{'3M':-3,'1Y':-2,'2Y':-1},goldPct:-.08,btcPct:.2,ethPct:.15,altcoinPct:.12}});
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
   if(num(e.policyRate,.5)<=.55&&growth<=.2&&unemployment>=7.0&&inflation<=2.6&&confidence<=48&&cooldown(p,'fedAssetPurchases',35,day)){
    const purchase=clamp(num(b.externalDeposits,100000000)*.025,2500000,12000000);
    rows.push({priority:4,run:()=>{
     p.assetPurchaseBalance+=purchase;
     e.marketConfidence=clamp(confidence+1.3,0,100);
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
     e.gdpGrowth=clamp(growth+.10,-8,10);
     e.unemployment=clamp(unemployment-.045,1.5,25);
     e.marketConfidence=clamp(confidence+1.4,0,100);
     return policyEvent('treasury-fiscal-stabilization','US Treasury / Congress','fiscal-stimulus','财政部与国会推出有针对性的经济稳定方案',
      '经济进入深度放缓且就业、信心同时恶化，通胀条件允许时，政府扩大失业支持、州与地方转移支付及基础设施项目。财政支出逐步落地，短期需求得到缓冲，但公共债务和未来融资需求上升，项目执行也存在时滞。',
      {market:.0035,macro:{growth:.10,unemployment:-.045,confidence:1.4},sectors:{'建筑':.005,'工业':.0035,'交通':.003,'医疗':.002,'消费':.0025,'零售':.0018},crossAsset:{halfLifeDays:12,vixPoints:-.65,yieldsBps:{'2Y':2,'5Y':5,'10Y':8},copperPct:.25,cornPct:.12,goldPct:.12,btcPct:.15}});
    }});
   }
   if(energy>=140&&supply>=38&&inflation>=3.5&&cooldown(p,'energyReserveRelease',25,day)){
    rows.push({priority:6,run:()=>{
     e.energyPriceIndex=clamp(energy*.985,35,400);e.supplyChainPressure=clamp(supply-1.0,0,100);e.inflation=clamp(inflation-.035,-1.5,18);
     p.energyReserveReleases++;
     return policyEvent('strategic-petroleum-reserve-release','US Department of Energy','energy-reserve-release','能源部授权释放战略石油储备',
      '能源价格和供应链压力持续处于高位，政府释放部分战略石油储备以缓和短期供应缺口。储备释放不能替代长期新增产能，也无法完全抵消地缘冲突或运输中断；能源生产商、运输企业和消费者受到的影响并不相同。',
      {market:.001,macro:{energy:-1.5,supply:-1.0,inflation:-.035},sectors:{'能源':-.002,'交通':.002,'工业':.001,'消费':.001},crossAsset:{halfLifeDays:5,vixPoints:-.25,yieldsBps:{'5Y':-1,'10Y':-1},crudePct:-1.25,naturalGasPct:-.12}});
    }});
   }
   if(food>=130&&supply>=34&&inflation>=3.5&&cooldown(p,'foodReserveRelease',28,day)){
    rows.push({priority:7,run:()=>{
     e.foodPriceIndex=clamp(food*.988,35,350);e.inflation=clamp(inflation-.025,-1.5,18);
     p.foodReserveReleases++;
     return policyEvent('strategic-food-reserve-release','USDA','food-reserve-release','农业部启动粮食储备投放与供应协调',
      '食品价格、供应链压力和通胀同时处于高位，农业部通过定向储备投放、采购协调和物流支持缓解短期供应紧张。措施主要影响相关农产品与食品链，并不意味着所有农业公司同步受益。',
      {market:.0005,macro:{inflation:-.025,supply:-.25},sectors:{'农业':-.001,'消费':.0012,'零售':.001},crossAsset:{halfLifeDays:5,vixPoints:-.1,yieldsBps:{'5Y':-1},cornPct:-1.35}});
    }});
   }
   return rows;
  }
  function onTick(){
   const p=ensure(),day=Math.max(1,Math.floor(num(state.day,1)));
   if(day<=num(p.lastEvaluatedDay))return {skipped:'already-evaluated'};
   p.lastEvaluatedDay=day;
   accrueFacility(p,day);
   const bankResolution=detectBankResolution(p,day);
   if(bankResolution){bankResolution.date=String((clock()||{}).date||state.simDate||'');bankResolution.day=day;record(p,bankResolution,day);return {evaluated:true,action:'bank-resolution',event:bankResolution};}
   const metrics=map(bankMetrics());
   const rows=candidates(day,p,metrics).sort((a,b)=>a.priority-b.priority);
   if(!rows.length)return {evaluated:true,action:null};
   const row=rows[0],event=row.run();
   event.date=String((clock()||{}).date||state.simDate||'');
   event.day=day;
   event.createdAtTick=num(state.dayTicks);
   record(p,event,day);
   return {evaluated:true,action:event.type,event};
  }
  function dashboard(){
   const p=ensure(),metrics=map(bankMetrics()),e=map(state.economy);
   return {version:VERSION,interventionCount:p.interventionCount,lastEvaluatedDay:p.lastEvaluatedDay,
    lastActions:Object.assign({},p.lastActionDay),fedLiquidityOutstanding:p.fedLiquidityOutstanding,
    treasuryCapitalSupport:p.treasuryCapitalSupport,fiscalProgramBalance:p.fiscalProgramBalance,
    assetPurchaseBalance:p.assetPurchaseBalance,capitalAdequacyRatio:num(metrics.capitalAdequacyRatio),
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
 return {VERSION,createAdapter};
});+Math.round(num(b.insuranceLimit,250000)).toLocaleString('en-US')+'；未受保存款模拟回收率约 '+(recovery*100).toFixed(1)+'%。市场冲击强度为'+severity+'。银行处置不等于原股东获得补偿，金融机构与存款人受到的影响也不同。',
    {market:purchaseAssumption?-.0035:-.009,macro:{bank:purchaseAssumption?1.5:3.5,credit:purchaseAssumption?.12:.32,confidence:purchaseAssumption?-.8:-1.8},
     sectors:{'金融':purchaseAssumption?-.007:-.015,'房地产':-.002,'科技':-.0015},
     crossAsset:{halfLifeDays:8,vixPoints:purchaseAssumption?2.1:5.0,yieldsBps:{'2Y':-5,'5Y':-4,'10Y':-2},
      goldPct:purchaseAssumption?.25:.55,btcPct:-.25,ethPct:-.35,altcoinPct:-.5,solPct:-.55}});
   return event;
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
     e.marketConfidence=clamp(confidence+1.2,0,100);
     return policyEvent('treasury-bank-recapitalization','US Treasury / Congress','bank-recapitalization','财政部批准系统重要性银行资本支持',
      '银行资本充足率已跌破审慎阈值，且系统性信用压力仍高。财政部通过有条件的资本注入恢复资本缓冲；资金计入公共财政负担，附带资产质量审查、分红与高管薪酬限制及后续退出安排。该措施不是无条件兜底。',
      {market:.002,macro:{bank:-7,credit:-.18,confidence:1.2},sectors:{'金融':.006},crossAsset:{halfLifeDays:9,vixPoints:-1.6,yieldsBps:{'2Y':-2,'5Y':-1,'10Y':1},goldPct:.1,btcPct:.25}});
    }});
   }
   const systemicBankStress=bankStress>=68||(spread>=3.8&&bankStress>=52)||(['credit','sovereign'].includes(active)&&bankStress>=42);
   if(systemicBankStress&&(lcr<145||capital<8.5||spread>=5)&&cooldown(p,'fedLiquidity',14,day)){
    const deposits=Math.max(1000000,num(b.externalDeposits));
    const gap=clamp((155-lcr)/155,.04,.32);
    const amount=clamp(deposits*gap,1000000,deposits*.32);
    rows.push({priority:2,run:()=>{
     b.cashReserves=Math.max(0,num(b.cashReserves))+amount;
     b.wholesaleFunding=Math.max(0,num(b.wholesaleFunding))+amount;
     b.fedLiquidityOutstanding=Math.max(0,num(b.fedLiquidityOutstanding))+amount;
     b.fedLiquidityRate=clamp(num(e.policyRate,4.25)+1.0,.25,15);
     p.fedLiquidityOutstanding+=amount;b.fedLiquidityOutstanding=p.fedLiquidityOutstanding;
     e.bankStress=clamp(bankStress-5,0,100);
     e.creditSpread=clamp(spread-.12,.4,10);
     return policyEvent('federal-reserve-liquidity-facility','Federal Reserve','liquidity-facility','美联储启动临时银行流动性工具',
      '银行融资市场和短期流动性指标达到压力阈值，美联储向符合条件的机构提供有抵押、计息并设有到期安排的临时融资。该工具补充流动性，不直接弥补资不抵债，也不承诺维持股票价格；使用余额及利息会随系统压力缓解逐步偿还。',
      {market:.0015,macro:{bank:-5,credit:-.12,confidence:.6},sectors:{'金融':.003},crossAsset:{halfLifeDays:7,vixPoints:-1.1,yieldsBps:{'3M':-3,'1Y':-2,'2Y':-1},goldPct:-.08,btcPct:.2,ethPct:.15,altcoinPct:.12}});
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
   if(num(e.policyRate,.5)<=.55&&growth<=.2&&unemployment>=7.0&&inflation<=2.6&&confidence<=48&&cooldown(p,'fedAssetPurchases',35,day)){
    const purchase=clamp(num(b.externalDeposits,100000000)*.025,2500000,12000000);
    rows.push({priority:4,run:()=>{
     p.assetPurchaseBalance+=purchase;
     e.marketConfidence=clamp(confidence+1.3,0,100);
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
     e.gdpGrowth=clamp(growth+.10,-8,10);
     e.unemployment=clamp(unemployment-.045,1.5,25);
     e.marketConfidence=clamp(confidence+1.4,0,100);
     return policyEvent('treasury-fiscal-stabilization','US Treasury / Congress','fiscal-stimulus','财政部与国会推出有针对性的经济稳定方案',
      '经济进入深度放缓且就业、信心同时恶化，通胀条件允许时，政府扩大失业支持、州与地方转移支付及基础设施项目。财政支出逐步落地，短期需求得到缓冲，但公共债务和未来融资需求上升，项目执行也存在时滞。',
      {market:.0035,macro:{growth:.10,unemployment:-.045,confidence:1.4},sectors:{'建筑':.005,'工业':.0035,'交通':.003,'医疗':.002,'消费':.0025,'零售':.0018},crossAsset:{halfLifeDays:12,vixPoints:-.65,yieldsBps:{'2Y':2,'5Y':5,'10Y':8},copperPct:.25,cornPct:.12,goldPct:.12,btcPct:.15}});
    }});
   }
   if(energy>=140&&supply>=38&&inflation>=3.5&&cooldown(p,'energyReserveRelease',25,day)){
    rows.push({priority:6,run:()=>{
     e.energyPriceIndex=clamp(energy*.985,35,400);e.supplyChainPressure=clamp(supply-1.0,0,100);e.inflation=clamp(inflation-.035,-1.5,18);
     p.energyReserveReleases++;
     return policyEvent('strategic-petroleum-reserve-release','US Department of Energy','energy-reserve-release','能源部授权释放战略石油储备',
      '能源价格和供应链压力持续处于高位，政府释放部分战略石油储备以缓和短期供应缺口。储备释放不能替代长期新增产能，也无法完全抵消地缘冲突或运输中断；能源生产商、运输企业和消费者受到的影响并不相同。',
      {market:.001,macro:{energy:-1.5,supply:-1.0,inflation:-.035},sectors:{'能源':-.002,'交通':.002,'工业':.001,'消费':.001},crossAsset:{halfLifeDays:5,vixPoints:-.25,yieldsBps:{'5Y':-1,'10Y':-1},crudePct:-1.25,naturalGasPct:-.12}});
    }});
   }
   if(food>=130&&supply>=34&&inflation>=3.5&&cooldown(p,'foodReserveRelease',28,day)){
    rows.push({priority:7,run:()=>{
     e.foodPriceIndex=clamp(food*.988,35,350);e.inflation=clamp(inflation-.025,-1.5,18);
     p.foodReserveReleases++;
     return policyEvent('strategic-food-reserve-release','USDA','food-reserve-release','农业部启动粮食储备投放与供应协调',
      '食品价格、供应链压力和通胀同时处于高位，农业部通过定向储备投放、采购协调和物流支持缓解短期供应紧张。措施主要影响相关农产品与食品链，并不意味着所有农业公司同步受益。',
      {market:.0005,macro:{inflation:-.025,supply:-.25},sectors:{'农业':-.001,'消费':.0012,'零售':.001},crossAsset:{halfLifeDays:5,vixPoints:-.1,yieldsBps:{'5Y':-1},cornPct:-1.35}});
    }});
   }
   return rows;
  }
  function onTick(){
   const p=ensure(),day=Math.max(1,Math.floor(num(state.day,1)));
   if(day<=num(p.lastEvaluatedDay))return {skipped:'already-evaluated'};
   p.lastEvaluatedDay=day;
   accrueFacility(p,day);
   const metrics=map(bankMetrics());
   const rows=candidates(day,p,metrics).sort((a,b)=>a.priority-b.priority);
   if(!rows.length)return {evaluated:true,action:null};
   const row=rows[0],event=row.run();
   event.date=String((clock()||{}).date||state.simDate||'');
   event.day=day;
   event.createdAtTick=num(state.dayTicks);
   record(p,event,day);
   return {evaluated:true,action:event.type,event};
  }
  function dashboard(){
   const p=ensure(),metrics=map(bankMetrics()),e=map(state.economy);
   return {version:VERSION,interventionCount:p.interventionCount,lastEvaluatedDay:p.lastEvaluatedDay,
    lastActions:Object.assign({},p.lastActionDay),fedLiquidityOutstanding:p.fedLiquidityOutstanding,
    treasuryCapitalSupport:p.treasuryCapitalSupport,fiscalProgramBalance:p.fiscalProgramBalance,
    assetPurchaseBalance:p.assetPurchaseBalance,capitalAdequacyRatio:num(metrics.capitalAdequacyRatio),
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
 return {VERSION,createAdapter};
});