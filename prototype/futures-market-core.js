/* Futures Market Core — continuous front-month contracts, daily variation margin,
 * shared player cash, collateral and trade ledger. Futures are cash-settled in
 * this simulator; no physical delivery is attempted. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.FuturesMarketCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const VERSION=3;
 const participantEngine=()=>typeof root!=='undefined'&&root.CrossAssetMarketParticipants?root.CrossAssetMarketParticipants:null;
 const FUTURES=[
  {id:'ES',ticker:'ES',name:'E-mini 标普500期货',group:'股指',unit:'指数点',multiplier:50,tickSize:.25,seed:2050,annualVol:.205,initialMargin:.10,maintenance:.075,spreadBps:1.6,fee:2.25,quarterly:true,expiryRule:'quarterly',rollYield:.001},
  {id:'NQ',ticker:'NQ',name:'E-mini 纳斯达克100期货',group:'股指',unit:'指数点',multiplier:20,tickSize:.25,seed:4200,annualVol:.275,initialMargin:.12,maintenance:.09,spreadBps:2.1,fee:2.25,quarterly:true,expiryRule:'quarterly',rollYield:.0015},
  {id:'CL',ticker:'CL',name:'WTI 轻质低硫原油期货',group:'能源',unit:'桶',multiplier:1000,tickSize:.01,seed:52.7,annualVol:.43,initialMargin:.14,maintenance:.105,spreadBps:4,fee:2.5,quarterly:false,expiryRule:'cl',rollYield:.012},
  {id:'GC',ticker:'GC',name:'COMEX 黄金期货',group:'贵金属',unit:'金衡盎司',multiplier:100,tickSize:.1,seed:1184,annualVol:.17,initialMargin:.09,maintenance:.0675,spreadBps:2.4,fee:2.5,quarterly:false,expiryRule:'third-last-business-day',rollYield:.003},
  {id:'SI',ticker:'SI',name:'COMEX 白银期货',group:'贵金属',unit:'金衡盎司',multiplier:5000,tickSize:.005,seed:15.7,annualVol:.34,initialMargin:.15,maintenance:.1125,spreadBps:5,fee:2.5,quarterly:false,expiryRule:'third-last-business-day',rollYield:.006},
  {id:'NG',ticker:'NG',name:'Henry Hub 天然气期货',group:'能源',unit:'MMBtu',multiplier:10000,tickSize:.001,seed:2.95,annualVol:.68,initialMargin:.20,maintenance:.15,spreadBps:8,fee:2.5,quarterly:false,expiryRule:'ng',rollYield:.025},
  {id:'HG',ticker:'HG',name:'COMEX 铜期货',group:'工业金属',unit:'磅',multiplier:25000,tickSize:.0005,seed:2.85,annualVol:.30,initialMargin:.12,maintenance:.09,spreadBps:5,fee:2.5,quarterly:false,expiryRule:'third-last-business-day',rollYield:.008},
  {id:'ZC',ticker:'ZC',name:'玉米期货',group:'农产品',unit:'蒲式耳',multiplier:5000,tickSize:.0025,seed:3.85,annualVol:.27,initialMargin:.13,maintenance:.0975,spreadBps:5,fee:1.5,quarterly:false,expiryRule:'corn',rollYield:.004,sessionType:'grains'}
 ];
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):0));
 const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
 const map=v=>v&&typeof v==='object'?v:{};
 const MONTH_CODES={1:'F',2:'G',3:'H',4:'J',5:'K',6:'M',7:'N',8:'Q',9:'U',10:'V',11:'X',12:'Z'};
 const iso=d=>d.toISOString().slice(0,10);
 function thirdFriday(year,monthIndex){
  const first=new Date(Date.UTC(year,monthIndex,1)),offset=(5-first.getUTCDay()+7)%7;
  return new Date(Date.UTC(year,monthIndex,1+offset+14));
 }
 function isBusinessDay(date,isHoliday){
  const day=date.getUTCDay();
  return day!==0&&day!==6&&!(typeof isHoliday==='function'&&isHoliday(iso(date)));
 }
 function shiftBusinessDays(date,amount,isHoliday){
  const d=new Date(date.getTime()),direction=amount<0?-1:1;
  let left=Math.abs(Math.trunc(amount));
  while(left>0){
   d.setUTCDate(d.getUTCDate()+direction);
   if(isBusinessDay(d,isHoliday))left--;
  }
  while(!isBusinessDay(d,isHoliday))d.setUTCDate(d.getUTCDate()+direction);
  return d;
 }
 function thirdLastBusinessDay(year,monthIndex,isHoliday){
  const d=new Date(Date.UTC(year,monthIndex+1,0));
  while(!isBusinessDay(d,isHoliday))d.setUTCDate(d.getUTCDate()-1);
  return shiftBusinessDays(d,-2,isHoliday);
 }
 function previousBusinessDay(date,isHoliday){
  let d=new Date(date.getTime());
  do{d.setUTCDate(d.getUTCDate()-1);}while(!isBusinessDay(d,isHoliday));
  return d;
 }
 function expiryFor(date,spec,isHoliday){
  const now=new Date(String(date||'2015-01-01')+'T00:00:00Z');
  if(!Number.isFinite(now.getTime()))return {expiryDate:'2015-01-16',contractMonth:'2015-01'};
  const rule=String(spec&&spec.expiryRule|| (spec&&spec.quarterly?'quarterly':'third-last-business-day'));
  const listedMonths=rule==='corn'?[3,5,7,9,12]:null;
  const leadDays=Math.max(1,num(spec&&spec.rollLeadDays,5));
  for(let offset=0;offset<40;offset++){
   const first=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+offset,1));
   const month=first.getUTCMonth()+1,year=first.getUTCFullYear();
   if(rule==='quarterly'&&![3,6,9,12].includes(month))continue;
   if(listedMonths&&!listedMonths.includes(month))continue;
   let lastTrade;
   if(rule==='quarterly'){
    lastTrade=thirdFriday(year,first.getUTCMonth());
    while(!isBusinessDay(lastTrade,isHoliday))lastTrade.setUTCDate(lastTrade.getUTCDate()-1);
   }
   else if(rule==='cl'){
    const priorMonth=new Date(Date.UTC(year,first.getUTCMonth()-1,25));
    lastTrade=shiftBusinessDays(priorMonth,isBusinessDay(priorMonth,isHoliday)?-3:-4,isHoliday);
   }else if(rule==='ng'){
    lastTrade=shiftBusinessDays(first,-3,isHoliday);
   }else if(rule==='corn'){
    lastTrade=previousBusinessDay(new Date(Date.UTC(year,first.getUTCMonth(),15)),isHoliday);
   }else lastTrade=thirdLastBusinessDay(year,first.getUTCMonth(),isHoliday);
   const days=(lastTrade.getTime()-now.getTime())/86400000;
   if(days>leadDays){
    const contractMonth=String(year)+'-'+String(month).padStart(2,'0');
    return {expiryDate:iso(lastTrade),contractMonth};
   }
  }
  return {expiryDate:'2015-01-16',contractMonth:'2015-01'};
 }
 function contractCode(contractMonth){
  const parts=String(contractMonth||'2015-01').split('-'),month=Number(parts[1])||1,year=Number(parts[0])||2015;
  return MONTH_CODES[month]+String(year).slice(-2);
 }
 function createAdapter(options){
  const opt=options||{},state=opt.state||{},clock=typeof opt.clock==='function'?opt.clock:()=>({date:'2015-01-01',label:'2015-01-01'});
  const session=typeof opt.marketSession==='function'?opt.marketSession:()=>({phase:state.sessionPhase||'regular'});
  const reservedCashFn=typeof opt.reservedCash==='function'?opt.reservedCash:()=>0;
  const isHolidayFn=typeof opt.isHoliday==='function'?opt.isHoliday:()=>false;
  function market(){
   if(!state.futuresMarket||typeof state.futuresMarket!=='object'||Number(state.futuresMarket.version)!==VERSION){
    state.futuresMarket=Object.assign({version:VERSION,instruments:{},lastTickKey:'',lastIndex:num(state.index,1000),lastEnergy:100,lastIndustrial:100,lastFood:100,lastInflation:2.4,lastPolicy:4.25,lastRealYield:0,lastPendingOvernightIndex:0,lastClockTimestamp:null,pendingEventReturns:{},pendingEventMoves:{},eventKeys:[],sectorMarks:{},lastSettlementDay:0,turnover:0},state.futuresMarket||{},{version:VERSION});
   }
   state.futuresMarket.instruments=map(state.futuresMarket.instruments);
   state.futuresMarket.pendingEventReturns=map(state.futuresMarket.pendingEventReturns);
   state.futuresMarket.pendingEventMoves=map(state.futuresMarket.pendingEventMoves);
   state.futuresMarket.sectorMarks=map(state.futuresMarket.sectorMarks);
   if(!Array.isArray(state.futuresMarket.eventKeys))state.futuresMarket.eventKeys=[];
   return state.futuresMarket;
  }
  function impliedCarryAnnual(spec,date){
   const e=state.economy||{},yieldMap=state.macroMarket&&state.macroMarket.lastYields||{};
   const funding=Math.max(0,num(yieldMap['3M'],num(e.policyRate,2)))/100;
   const supply=clamp((num(e.supplyChainPressure,12)-12)/40,-.5,1.5);
   const growth=clamp((num(e.gdpGrowth,2)-2)/8,-1,1);
   const industrial=clamp((num(e.industrialProductionIndex,100)-100)/30,-1,1);
   const food=clamp((num(e.foodPriceIndex,100)-100)/40,-1,1);
   const agricultural=clamp((num(e.agriculturalPressure,50)-50)/50,-1,1);
   const month=new Date(String(date||'2015-01-01')+'T00:00:00Z').getUTCMonth()+1;
   const winter=Math.cos((month-1)/12*Math.PI*2);
   if(spec.id==='ES')return clamp(funding-.015,-.04,.15);
   if(spec.id==='NQ')return clamp(funding-.007,-.04,.15);
   if(spec.id==='CL')return clamp(funding+.035-supply*.09,-.12,.18);
   if(spec.id==='NG')return clamp(funding+.055-supply*.08-winter*.045,-.12,.22);
   if(spec.id==='GC')return clamp(funding+.002,-.04,.15);
   if(spec.id==='SI')return clamp(funding+.004-industrial*.006,-.04,.18);
   if(spec.id==='HG')return clamp(funding+.012-growth*.022-industrial*.014,-.08,.18);
   if(spec.id==='ZC')return clamp(funding+.03-food*.012-agricultural*.055,-.10,.18);
   return clamp(num(spec.rollYield,.01),-.10,.18);
  }
  function applyRollToPosition(spec,a,nextContract,date,m){
   const p=state.futuresPositions[spec.id];
   const oldMonth=a.contractMonth,oldExpiry=a.expiryDate,oldCode=a.contractCode,oldPrice=num(a.price,spec.seed);
   const carryAnnual=impliedCarryAnnual(spec,date);
   let fee=0,spreadCost=0,marginDelta=0,settledVariation=0;
   if(p&&Math.abs(num(p.contracts))>0){
    const qty=Math.abs(num(p.contracts)),notional=oldPrice*spec.multiplier*qty;
    settledVariation=num(p.dailyVariation);
    if(Math.abs(settledVariation)>0){
     state.cash=num(state.cash)+settledVariation;
     p.collateral=num(p.collateral)-settledVariation;
     state.futuresCollateral=num(state.futuresCollateral)-settledVariation;
    }
    p.dailyVariation=0;
    fee=2*qty*num(spec.fee,1.5);
    spreadCost=notional*num(spec.spreadBps,0)/10000;
    state.cash-=fee+spreadCost;
    const rates=marginRates(spec),newRequired=oldPrice*spec.multiplier*qty*rates.initial;
    marginDelta=newRequired-num(p.initialMargin);
    if(marginDelta>0){
     const available=Math.max(0,num(state.cash)-Math.max(0,num(reservedCashFn())));
     const posted=Math.min(marginDelta,available);
     state.cash-=posted;p.collateral=num(p.collateral)+posted;state.futuresCollateral=num(state.futuresCollateral)+posted;
    }else if(marginDelta<0){
     const release=Math.min(-marginDelta,num(p.collateral));
     state.cash+=release;p.collateral=num(p.collateral)-release;state.futuresCollateral=num(state.futuresCollateral)-release;
    }
    p.initialMargin=newRequired;p.marginRate=rates.initial;p.marginStress=rates.stress;
    p.lastMark=oldPrice;p.lastSettlementPrice=oldPrice;
    p.rollCount=num(p.rollCount)+1;p.lastRollDate=date;
   }
   a.contractMonth=nextContract.contractMonth;a.expiryDate=nextContract.expiryDate;
   a.contractCode=contractCode(nextContract.contractMonth);
   a.rollCount=num(a.rollCount)+1;a.rollBasisAnnual=carryAnnual;
   a.lastRoll={from:oldMonth,to:a.contractMonth,oldCode,toCode:a.contractCode,oldExpiry,toExpiry:a.expiryDate,
    date,carryAnnual,rollFee:fee,spreadCost,settledVariation,marginDelta};
   if(p&&Math.abs(num(p.contracts))>0){
    recordTrade({side:'期货自动展期',ticker:a.ticker,name:a.name,instrumentId:a.id,q:Math.abs(num(p.contracts)),unit:'张',
     fromContract:oldCode,toContract:a.contractCode,fromExpiry:oldExpiry,toExpiry:a.expiryDate,
     carryAnnual,fee,spreadCost,settledVariation,marginDelta,price:oldPrice,
     total:oldPrice*spec.multiplier*Math.abs(num(p.contracts)),time:(clock()||{}).label||date});
   }
   return a.lastRoll;
  }
  function ensure(){
   const m=market(),date=String((clock()||{}).date||'2015-01-01');
   if(!state.futuresPositions||typeof state.futuresPositions!=='object')state.futuresPositions={};
   if(!Number.isFinite(Number(state.futuresCollateral)))state.futuresCollateral=0;
   FUTURES.forEach(spec=>{
    let a=m.instruments[spec.id];
    const nextContract=expiryFor(date,spec,isHolidayFn);
    if(!a){
     a=Object.assign({},spec,{price:spec.seed,prev:spec.seed,prevClose:spec.seed,change:0,history:[spec.seed],historyDates:[date],historyDatesVersion:1,
      createdAtDate:date,createdAtDay:num(state.day,1),lastDate:date,expiryDate:nextContract.expiryDate,contractMonth:nextContract.contractMonth,contractCode:contractCode(nextContract.contractMonth),rollCount:0,factorMarks:{}});
     m.instruments[spec.id]=a;
    }else{
     Object.assign(a,spec);
     if(!(num(a.price)>0))a.price=spec.seed;
     if(!Array.isArray(a.history))a.history=[a.price];
     if(a.historyDatesVersion!==1||!Array.isArray(a.historyDates)||a.historyDates.length!==a.history.length||!a.historyDates.every(Boolean)){
      const savedDates=Array.isArray(state.simulatedDayDates)?state.simulatedDayDates:[];
      const closeDates=savedDates.slice(-a.history.length);
      if(closeDates.length<a.history.length){
       const missing=a.history.length-closeDates.length;
       const anchor=Date.parse(String(closeDates[0]||date)+'T00:00:00Z');
       const prefix=[];
       for(let i=missing;i>0;i--){
        const stamp=(Number.isFinite(anchor)?anchor:Date.parse(date+'T00:00:00Z'))-i*86400000;
        prefix.push(new Date(stamp).toISOString().slice(0,10));
       }
       a.historyDates=[...prefix,...closeDates];
      }else a.historyDates=closeDates;
      a.historyDates=a.historyDates.slice(-a.history.length);
      a.historyDatesVersion=1;
     }
     if(!a.createdAtDate)a.createdAtDate=String(a.historyDates[0]||date);
     if(!a.contractMonth){
      // Migration from the earlier generic third-Friday calendar: preserve marks and positions.
      a.contractMonth=nextContract.contractMonth;a.expiryDate=nextContract.expiryDate;
      a.contractRuleMigratedAt=date;
     }else if(nextContract.contractMonth!==a.contractMonth){
      applyRollToPosition(spec,a,nextContract,date,m);
     }else a.expiryDate=nextContract.expiryDate;
    }
    a.contractCode=contractCode(a.contractMonth);
   });
   return m;
  }
    function isContractOpen(spec,date){
   const d=new Date(String(date||'')+'T00:00:00Z');
   if(!Number.isFinite(d.getTime()))return false;
   const weekday=d.getUTCDay(),clockState=clock()||{},time=String(clockState.time||'12:00');
   const sessionInfo=session()||{};
   if(weekday===6||sessionInfo.phase==='holiday'||state.sessionPhase==='holiday'||isHolidayFn(date))return false;
   if(spec&&spec.sessionType==='grains'){
    if(weekday===0)return time>='20:00';
    if(weekday===5)return time<'08:45'||(time>='09:30'&&time<'14:20');
    if(weekday>=1&&weekday<=4)return time<'08:45'||(time>='09:30'&&time<'14:20')||time>='20:00';
    return false;
   }
   if(weekday===0)return time>='18:00';
   if(weekday===5)return time<'17:00';
   if(weekday>=1&&weekday<=4)return time<'17:00'||time>='18:00';
   return false;
  }
  function isOpen(date){
   return FUTURES.some(spec=>isContractOpen(spec,date));
  }
  function marginRates(spec){
   const e=state.economy||{},macro=state.macroMarket||{},assets=macro.instruments||{};
   const vix=num(assets.MM_VIX&&assets.MM_VIX.price,19);
   const crypto=assets.MM_CRYPTO_BTC,btcChange=num(crypto&&crypto.change);
   const crisis=state.globalCrisis&&state.globalCrisis.active?num(state.globalCrisis.active.severity):0;
   const creditStress=clamp((num(e.creditSpread,.9)-.8)/5,0,1);
   const bankStress=clamp(num(e.bankStress,7)/100,0,1);
   const volStress=clamp((vix-18)/55,0,1);
   const confidenceStress=clamp((55-num(e.marketConfidence,65))/55,0,1);
   const cryptoStress=clamp(Math.max(0,-btcChange-5)/35,0,.5);
   const stress=clamp(creditStress*.20+bankStress*.16+volStress*.24+confidenceStress*.18+clamp(crisis,0,1)*.16+cryptoStress*.06,0,.85);
   const initial=clamp(spec.initialMargin*(1+stress),spec.initialMargin,.65);
   const maintenance=clamp(spec.maintenance*(1+stress*1.15),spec.maintenance,initial*.92);
   return {stress,initial,maintenance};
  }
  function quote(id){
   ensure();const a=market().instruments[String(id||'')];if(!a)return null;
   const rates=marginRates(a),tickSize=Math.max(.0000001,num(a.tickSize,.01));
   const clockState=clock()||{},date=String(clockState.date||'');
   const sessionOpen=isContractOpen(a,date),risk=marginRates(a);
   let liquidityMultiplier=1;
   if(a.sessionType==='grains'&&sessionOpen)liquidityMultiplier=.92;
   const stressSpread=clamp(1+risk.stress*1.35,1,2.15),effectiveSpreadBps=num(a.spreadBps)*liquidityMultiplier*stressSpread;
   const half=Math.max(tickSize/2,a.price*effectiveSpreadBps/20000);
   const bid=Math.max(tickSize,Math.floor((a.price-half)/tickSize+1e-9)*tickSize);
   const ask=Math.ceil((a.price+half)/tickSize-1e-9)*tickSize;
   return Object.assign({},a,{bid,ask,spreadBps:effectiveSpreadBps,notional:a.price*a.multiplier,
    initialMargin:rates.initial,maintenance:rates.maintenance,marginStress:rates.stress,
    initialMarginRate:rates.initial,maintenanceMarginRate:rates.maintenance,carryAnnual:impliedCarryAnnual(a,String((clock()||{}).date||'')),
    initialMarginPerContract:a.price*a.multiplier*rates.initial,
    maintenancePerContract:a.price*a.multiplier*rates.maintenance,
    tradable:!!sessionOpen});
  }
  function instruments(){
   ensure();return FUTURES.map(x=>{
    const a=quote(x.id);if(!a)return null;
    a.history=Array.isArray(a.history)?a.history.slice():[];
    a.historyDates=Array.isArray(a.historyDates)?a.historyDates.slice():[];
    a.intradayHistory=Array.isArray(a.intradayHistory)?a.intradayHistory.slice():[];
    a.lastSessionHistory=Array.isArray(a.lastSessionHistory)?a.lastSessionHistory.slice():[];
    a.intradaySessions=ensureIntradaySessionStorage(a).map(v=>Object.assign({},v,{prices:v.prices.slice()}));
    return a;
   }).filter(Boolean);
  }
  function positions(){
   ensure();
   return Object.values(state.futuresPositions).filter(p=>p&&Math.abs(num(p.contracts))>0).map(p=>{
    const a=market().instruments[p.id];if(!a)return null;
    const q=quote(p.id),signed=num(p.contracts),qty=Math.abs(signed);
    return {id:p.id,ticker:a.ticker,name:a.name,group:a.group,unit:a.unit,contracts:signed,quantity:qty,
     direction:signed>0?'多头':'空头',price:a.price,avgEntry:num(p.avgEntry),notional:qty*a.price*a.multiplier,
     unrealizedPnl:(a.price-num(p.lastSettlementPrice,num(p.avgEntry)))*a.multiplier*signed,totalPnl:num(p.cumulativePnl)+(a.price-num(p.lastSettlementPrice,num(p.avgEntry)))*a.multiplier*signed,
     lastSettlementPrice:num(p.lastSettlementPrice,num(p.avgEntry)),collateral:num(p.collateral),
     initialMargin:num(p.initialMargin),maintenanceMargin:q.maintenancePerContract*qty,initialMarginRate:q.initialMargin,maintenanceMarginRate:q.maintenance,marginStress:q.marginStress,
     cumulativePnl:num(p.cumulativePnl),expiryDate:a.expiryDate,contractCode:a.contractCode,rollCount:num(a.rollCount)};
   }).filter(Boolean);
  }
  function portfolioContributions(){
   const rows=positions();
   return {collateral:num(state.futuresCollateral),notional:rows.reduce((v,p)=>v+p.notional,0),
    maintenanceMargin:rows.reduce((v,p)=>v+p.maintenanceMargin,0),
    unrealizedPnl:rows.reduce((v,p)=>v+num(p.totalPnl,p.unrealizedPnl),0),sessionPnl:rows.reduce((v,p)=>v+p.unrealizedPnl,0),
    cumulativePnl:rows.reduce((v,p)=>v+p.cumulativePnl,0),positions:rows.length};
  }
  function executeOrder(order){
   ensure();const o=order||{},id=String(o.instrumentId||o.id||''),q=quote(id),a=market().instruments[id];
   if(!a||!q)return {ok:false,error:'找不到该期货合约。'};
   const date=String((clock()||{}).date||'');
   if(!q.tradable)return {ok:false,error:a.sessionType==='grains'?'玉米期货当前不在芝加哥谷物交易时段。':'CME Globex 当前处于周末、维护或假日休市时段。'};
   const n=Math.floor(num(o.quantity));
   if(n<1||n>1000)return {ok:false,error:'合约张数须为 1 至 1,000 张。'};
   const action=String(o.side||o.action||'').toLowerCase();
   const pos=state.futuresPositions[id]||null,commission=n*num(a.fee,1.5);
   if(action==='long'||action==='short'){
    const sign=action==='long'?1:-1;
    if(pos&&Math.sign(num(pos.contracts))!==sign)return {ok:false,error:'已有相反方向仓位，请先平仓后再反向开仓。'};
    if(state.bankrupt)return {ok:false,error:'账户已破产，期货交易权限被冻结。'};
    const fill=sign>0?q.ask:q.bid,notional=fill*a.multiplier*n,margin=q.initialMarginPerContract*n;
    if(margin+commission>num(state.cash)-Math.max(0,num(reservedCashFn())))return {ok:false,error:'可用现金不足；需扣除现有股票和宏观资产空头保证金预留。'};
    const next=pos||{id,contracts:0,avgEntry:0,lastMark:fill,initialMargin:0,collateral:0,cumulativePnl:0,openedAt:date};
    const oldQty=Math.abs(num(next.contracts)),newQty=oldQty+n;
    next.avgEntry=(num(next.avgEntry)*oldQty+fill*n)/newQty;
    next.contracts=num(next.contracts)+sign*n;
    next.lastMark=(num(next.lastMark,fill)*oldQty+fill*n)/newQty;
    next.lastSettlementPrice=(num(next.lastSettlementPrice,fill)*oldQty+fill*n)/newQty;
    next.initialMargin+=margin;next.collateral+=margin;
    next.marginRate=q.initialMargin;next.marginStress=q.marginStress;
    state.cash-=margin+commission;state.futuresCollateral=num(state.futuresCollateral)+margin;
    state.futuresPositions[id]=next;
    const row={side:sign>0?'期货开多':'期货开空',ticker:a.ticker,name:a.name,instrumentId:id,q:n,unit:'张',
      contractCode:a.contractCode,expiryDate:a.expiryDate,price:fill,total:notional,fee:commission,margin,
      marginRate:q.initialMargin,marginStress:q.marginStress,time:(clock()||{}).label||date};
    recordTrade(row);return {ok:true,action,instrument:q,quantity:n,price:fill,notional,margin,fee:commission,cash:state.cash};
   }
   if(action==='close'){
    if(!pos||Math.abs(num(pos.contracts))<n)return {ok:false,error:'期货持仓张数不足，无法平仓。'};
    const sign=Math.sign(num(pos.contracts)),fill=sign>0?q.bid:q.ask,ratio=n/Math.abs(num(pos.contracts));
    const collateralRelease=num(pos.collateral)*ratio,initialRelease=num(pos.initialMargin)*ratio;
    const executionAdjustment=(fill-a.price)*a.multiplier*sign*n;
    const realized=collateralRelease-initialRelease+executionAdjustment,fee=commission;
    state.cash+=collateralRelease+executionAdjustment-fee;state.futuresCollateral=num(state.futuresCollateral)-collateralRelease;
    pos.contracts-=sign*n;pos.collateral-=collateralRelease;pos.initialMargin-=initialRelease;pos.cumulativePnl*=1-ratio;pos.dailyVariation=num(pos.dailyVariation)*(1-ratio);
    const row={side:'期货平仓',ticker:a.ticker,name:a.name,instrumentId:id,q:n,unit:'张',
      contractCode:a.contractCode,expiryDate:a.expiryDate,price:fill,total:fill*a.multiplier*n,fee,realizedPnl:realized-fee,
      executionCost:executionAdjustment,time:(clock()||{}).label||date};
    recordTrade(row);
    if(Math.abs(num(pos.contracts))<1e-8)delete state.futuresPositions[id];
    return {ok:true,action,instrument:q,quantity:n,price:fill,realizedPnl:realized-fee,fee,cash:state.cash};
   }
   return {ok:false,error:'请选择开多、开空或平仓。'};
  }
  function recordTrade(row){
   state.trades=Array.isArray(state.trades)?state.trades:[];
   state.trades.unshift(row);if(state.trades.length>500)state.trades.length=500;
  }
  function liquidateToMaintenance(){
   ensure();const closed=[],date=String((clock()||{}).date||'');
   Object.values(state.futuresPositions).slice().forEach(p=>{
    if(!p||!Math.abs(num(p.contracts)))return;
    const a=market().instruments[p.id],q=quote(p.id),qty=Math.abs(num(p.contracts));
    if(!a||!q||!q.tradable)return;
    const required=q.maintenancePerContract*qty;
    if(num(p.collateral)>required)return;
    const sign=Math.sign(num(p.contracts)),fill=sign>0?q.bid:q.ask,fee=qty*num(a.fee,1.5),release=num(p.collateral);
    const executionAdjustment=(fill-a.price)*a.multiplier*sign*qty;
    const realized=release-num(p.initialMargin)+executionAdjustment-fee;
    state.cash+=release+executionAdjustment-fee;state.futuresCollateral=num(state.futuresCollateral)-release;
    recordTrade({side:'期货维持保证金强平',ticker:a.ticker,name:a.name,instrumentId:a.id,q:qty,unit:'张',
      contractCode:a.contractCode,expiryDate:a.expiryDate,price:fill,total:fill*a.multiplier*qty,fee,
      executionCost:executionAdjustment,realizedPnl:realized,maintenanceRate:q.maintenance,
      time:(clock()||{}).label||date});
    delete state.futuresPositions[a.id];closed.push(a.ticker+' '+qty+' 张');
   });
   return closed;
  }
  function onMacroEvent(event){
   ensure();const ev=event||{},cross=map(ev.crossAsset),macro=map(ev.macro),sectors=map(ev.sectors),m=market();
   const key=String(ev.date||'')+'|'+String(ev.title||'macro-event');
   if(m.eventKeys.includes(key))return {queued:false,duplicate:true};
   const vixPoints=clamp(num(cross.vixPoints),-20,45),yields=map(cross.yieldsBps);
   const marketMove=clamp(num(ev.market),-.45,.45);
   const cryptoShock=clamp(num(cross.btcPct)/100*.55+num(cross.ethPct)/100*.25+num(cross.altcoinPct)/100*.20+num(cross.cryptoPct)/100*.35,-.12,.12);
   const tech=num(sectors['科技'])+num(sectors['半导体']),energy=num(sectors['能源']),industrial=num(sectors['工业']),agri=num(sectors['农业']);
   const direct=(name)=>num(cross[name])/100;
   const rates10=num(yields['10Y']),rates2=num(yields['2Y']);
   const returns={
    ES:marketMove*.92-vixPoints*.00035+cryptoShock*.09,
    NQ:marketMove*1.08+tech*.20-vixPoints*.00042-rates2*.000045+cryptoShock*.16,
    CL:direct('crudePct')+num(macro.energy)/100*.32+energy*.32+num(macro.supply)*.00018,
    NG:direct('naturalGasPct')+num(macro.energy)/100*.38+energy*.24+num(macro.supply)*.00023,
    GC:direct('goldPct')-rates10*.000075+vixPoints*.00023+num(macro.inflation)*.00065,
    SI:direct('silverPct')-rates10*.000055+vixPoints*.00016+industrial*.08,
    HG:direct('copperPct')+industrial*.24+num(macro.growth)*.0008+num(macro.supply)*.00008,
    ZC:direct('cornPct')+agri*.22+num(macro.inflation)*.00035
   };
   Object.keys(returns).forEach(ticker=>{
    const value=clamp(returns[ticker],-.18,.18);
    m.pendingEventReturns[ticker]=clamp(num(m.pendingEventReturns[ticker])+value,-.24,.24);
   });
   m.eventKeys.push(key);if(m.eventKeys.length>160)m.eventKeys.splice(0,m.eventKeys.length-160);
   return {queued:true,returns};
  }
  function sectorReturn(sectors){
   const m=market(),rows=Object.values(map(state.macroMarket&&state.macroMarket.instruments));
   const matched=rows.filter(a=>a&&a.class==='sector-etf'&&sectors.includes(String(a.sector||''))&&num(a.price)>0);
   if(!matched.length)return 0;
   let weighted=0,total=0;
   matched.forEach(a=>{
    const id=String(a.id),price=num(a.price),prior=num(m.sectorMarks[id],price);
    const ret=price/Math.max(.000001,prior)-1;
    const weight=Math.max(1,num(a.marketCap,num(a.weight,1)));
    weighted+=clamp(ret,-.25,.25)*weight;total+=weight;
    m.sectorMarks[id]=price;
   });
   return weighted/Math.max(1,total);
  }
  function settleContract(spec,date){
   const m=market(),a=m.instruments[spec.id],p=state.futuresPositions[spec.id];
   if(!a)return null;
   const day=num(state.day,1),variation=p?num(p.dailyVariation):0;
   if(p&&Math.abs(variation)>0){
    state.cash=num(state.cash)+variation;
    p.collateral=num(p.collateral)-variation;
    state.futuresCollateral=num(state.futuresCollateral)-variation;
   }
   if(p){
    p.dailyVariation=0;p.lastSettlementPrice=num(a.price,p.lastMark);
    p.settlementDay=day;p.lastMark=num(a.price,p.lastMark);
   }
   a.settlementPrice=num(a.price);a.settlementDate=date;
   if(Math.abs(variation)>0){
    if(!Array.isArray(state.futuresSettlementHistory))state.futuresSettlementHistory=[];
    state.futuresSettlementHistory.unshift({date,day,ticker:a.ticker,contractCode:a.contractCode,expiryDate:a.expiryDate,
      contracts:p?num(p.contracts):0,settlementPrice:a.settlementPrice,variation,collateral:num(p&&p.collateral),time:(clock()||{}).label||date});
    if(state.futuresSettlementHistory.length>500)state.futuresSettlementHistory.length=500;
   }
   return {id:spec.id,variation,settlementPrice:a.settlementPrice};
  }
  function shouldSettleAtSessionClose(spec,clockState){
   const time=String(clockState&&clockState.time||'');
   if(spec.sessionType==='grains')return time>='14:20';
   return time>='17:00';
  }
  function ensureIntradaySessionStorage(a){
   if(!a)return [];
   if(!Array.isArray(a.intradaySessions))a.intradaySessions=[];
   if(a.intradaySessionsVersion!==1){
    const legacy=[];
    if(Array.isArray(a.lastSessionHistory)&&a.lastSessionHistory.length&&a.lastSessionHistoryDate){
     legacy.push({date:String(a.lastSessionHistoryDate),prices:a.lastSessionHistory.map(Number).filter(v=>v>0),complete:true,current:false});
    }
    if(Array.isArray(a.intradayHistory)&&a.intradayHistory.length&&a.intradayHistoryDate){
     legacy.push({date:String(a.intradayHistoryDate),prices:a.intradayHistory.map(Number).filter(v=>v>0),complete:false,current:true});
    }
    legacy.forEach(item=>{
     if(!item.prices.length)return;
     const existing=a.intradaySessions.findIndex(v=>v&&String(v.date)===item.date);
     if(existing>=0)a.intradaySessions[existing]=item;else a.intradaySessions.push(item);
    });
    a.intradaySessionsVersion=1;
   }
   a.intradaySessions=a.intradaySessions.filter(v=>v&&v.date&&Array.isArray(v.prices)&&v.prices.length)
    .sort((x,y)=>String(x.date).localeCompare(String(y.date))).slice(-7);
   return a.intradaySessions;
  }
  function saveIntradaySession(a,date,prices,complete){
   if(!a||!date||!Array.isArray(prices)||!prices.length)return;
   const sessions=ensureIntradaySessionStorage(a),values=prices.map(Number).filter(v=>Number.isFinite(v)&&v>0);
   if(!values.length)return;
   const row={date:String(date),prices:values.slice(-900),complete:!!complete,current:!complete};
   const index=sessions.findIndex(v=>String(v.date)===String(date));
   if(index>=0)sessions[index]=row;else sessions.push(row);
   sessions.sort((x,y)=>String(x.date).localeCompare(String(y.date)));
   if(sessions.length>7)sessions.splice(0,sessions.length-7);
   a.intradaySessionsVersion=1;
  }
  function recordIntradayPrice(a,date,key){
   if(!a||!(num(a.price)>0)||!date)return;
   ensureIntradaySessionStorage(a);
   if(String(a.intradayHistoryDate||'')!==String(date)){
    const prior=Array.isArray(a.intradayHistory)?a.intradayHistory:[];
    const priorDate=String(a.intradayHistoryDate||'');
    if(prior.length){
     a.lastSessionHistory=prior.slice(-900);
     a.lastSessionHistoryDate=priorDate;
     if(priorDate)saveIntradaySession(a,priorDate,prior,true);
    }
    a.intradayHistory=[];
    const opening=num(a.prev,num(a.price));
    if(opening>0)a.intradayHistory.push(opening);
    a.intradayHistoryDate=String(date);
    a.lastIntradayTickKey='';
   }
   if(String(a.lastIntradayTickKey||'')!==String(key||'')){
    if(!Array.isArray(a.intradayHistory))a.intradayHistory=[];
    a.intradayHistory.push(num(a.price));
    if(a.intradayHistory.length>900)a.intradayHistory.splice(0,a.intradayHistory.length-900);
    a.lastIntradayTickKey=String(key||'');
   }
   saveIntradaySession(a,String(date),a.intradayHistory,false);
  }
  function onTick(){
   ensure();const clockState=clock()||{},date=String(clockState.date||''),m=market();
   const key=[num(state.day,1),num(state.calendarDay,0),String(state.sessionPhase||''),num(state.dayTicks,0),num(state.sessionTicks,0),String(clockState.time||'')].join('|');
   if(m.lastTickKey===key)return {skipped:'duplicate-tick'};
   m.lastTickKey=key;
   const timestamp=num(clockState.timestamp,NaN),e=state.economy||{};
   const noise=()=>{let u=0,v=0;while(!u)u=Math.random();while(!v)v=Math.random();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);};
   const pendingOvernight=num(state.pendingOvernightIndexLogReturn);
   const index=Math.max(1,num(state.index,1000)*Math.exp(clamp(pendingOvernight,-1.5,1.5)));
   const energy=num(e.energyPriceIndex,100),industrial=num(e.industrialProductionIndex,100),food=num(e.foodPriceIndex,100);
   const confidence=num(e.marketConfidence,65),riskOff=clamp((50-confidence)/50,0,1.2);
   const realYield=num(state.macroMarket&&state.macroMarket.lastYields&&state.macroMarket.lastYields['10Y'],num(e.policyRate,4.25)) - num(e.inflation,2.4);
   const techReturn=sectorReturn(['科技','半导体']),energySectorReturn=sectorReturn(['能源']),industrialSectorReturn=sectorReturn(['工业','材料']),agriSectorReturn=sectorReturn(['农业']);
   const macroCrypto=state.macroMarket&&state.macroMarket.instruments&&state.macroMarket.instruments.MM_CRYPTO_BTC;
   const cryptoTickReturn=num(macroCrypto&&macroCrypto.lastReturn);
   const dateObj=new Date(date+'T00:00:00Z'),month=dateObj.getUTCMonth()+1;
   const winterDemand=Math.cos((month-1)/12*Math.PI*2);
   const updated=[];
   FUTURES.forEach(spec=>{
    const a=m.instruments[spec.id];if(!a)return;
    const open=isContractOpen(spec,date),wasOpen=a.lastSessionOpen===true;
    const priorTime=num(a.lastClockTimestamp,timestamp),elapsed=Number.isFinite(timestamp)?Math.max(0,timestamp-priorTime):0;
    let dtYears=0,dtDays=Number.isFinite(timestamp)?elapsed/(24*60*60*1000):1/(273*24);
    if(Number.isFinite(timestamp)){
     const annualOpenHours=spec.sessionType==='grains'?17.6:23;
     if(a.lastSessionOpen===true)dtYears=elapsed/(252*annualOpenHours*60*60*1000);
     a.lastClockTimestamp=timestamp;a.lastSessionOpen=open;
    }else dtYears=open?1/(252*273):0;
    dtYears=clamp(dtYears,0,0.0025);dtDays=clamp(dtDays,0,.25);
    const halfLife=clamp(num(spec.eventHalfLifeDays,4),.5,20);
    const remainingBefore=clamp(num(m.pendingEventReturns[spec.id]),-.24,.24);
    const remainingAfter=remainingBefore*Math.exp(-Math.LN2*dtDays/halfLife);
    const eventDelta=remainingBefore-remainingAfter;
    m.pendingEventReturns[spec.id]=remainingAfter;
    m.pendingEventMoves[spec.id]=clamp(num(m.pendingEventMoves[spec.id])+eventDelta,-.24,.24);
    const carryAnnual=impliedCarryAnnual(spec,date);
    a.pendingCarryLogReturn=clamp(num(a.pendingCarryLogReturn)-carryAnnual*dtDays/365.25,-.08,.08);
    if(!open){if(wasOpen&&shouldSettleAtSessionClose(spec,clockState))settleContract(spec,date);return;}
    const carryImpulse=num(a.pendingCarryLogReturn);
    a.pendingCarryLogReturn=0;a.carryAnnual=carryAnnual;
    const marks=map(a.factorMarks);
    if(!a.factorMarks||!Object.keys(marks).length){
     a.factorMarks={index,energy,industrial,food,realYield,pendingOvernight,cryptoReturn:cryptoTickReturn};
    }
    const fm=a.factorMarks;
    const indexReturn=index/Math.max(1,num(fm.index,index))-1;
    const energyReturn=energy/Math.max(1,num(fm.energy,energy))-1;
    const industrialReturn=industrial/Math.max(1,num(fm.industrial,industrial))-1;
    const foodReturn=food/Math.max(1,num(fm.food,food))-1;
    const realYieldChange=realYield-num(fm.realYield,realYield);
    const cryptoReturn=cryptoTickReturn-num(fm.cryptoReturn,cryptoTickReturn);
    let driver=0;
    if(spec.id==='ES')driver=indexReturn*.92+cryptoReturn*.025;
    else if(spec.id==='NQ')driver=indexReturn*1.10+techReturn*.22+industrialSectorReturn*.04+cryptoReturn*.055;
    else if(spec.id==='CL')driver=clamp(energyReturn*.42+energySectorReturn*.10+(num(e.supplyChainPressure,12)-12)*.0000015+(num(e.gdpGrowth,2)-2)*.00004,-.025,.025);
    else if(spec.id==='GC')driver=-realYieldChange*.0065+num(e.inflation,2.4)*.0000008+riskOff*.000028;
    else if(spec.id==='SI')driver=-realYieldChange*.0042+industrialReturn*.20+industrialSectorReturn*.08+riskOff*.000018;
    else if(spec.id==='NG')driver=clamp(energyReturn*.50+(num(e.supplyChainPressure,12)-12)*.0000018+winterDemand*.000018,-.03,.03);
    else if(spec.id==='HG')driver=industrialReturn*.32+industrialSectorReturn*.16+(num(e.gdpGrowth,2)-2)*.00008;
    else if(spec.id==='ZC')driver=foodReturn*.48+agriSectorReturn*.12+(num(e.agriculturalPressure,0)-50)*.0000007+num(e.inflation,2.4)*.00000025;
    const driftImpulse=num(m.pendingEventMoves[spec.id]);
    m.pendingEventMoves[spec.id]=0;
    const stressVol=marginRates(spec).stress,annualVol=spec.annualVol*clamp(1+stressVol*(spec.group==='能源'?1.35:.95),1,2.35);
    const stochastic=annualVol*Math.sqrt(Math.max(0,dtYears))*noise();
    const old=Math.max(.0001,num(a.price,spec.seed)),participant=participantEngine(),participantFlow=participant?participant.apply(state,a,driver+driftImpulse+stochastic,'future',spec):null,rawMove=clamp(driver+driftImpulse+carryImpulse+stochastic+(participantFlow?participantFlow.returnImpulse:0),-.12,.12);a.participantFlow=participantFlow?participantFlow.flow:0;a.participantOpenInterest=participantFlow?participantFlow.openInterest:0;a.participantVolumeMultiplier=participantFlow?participantFlow.volumeMultiplier:1;
    const tickSize=Math.max(.0000001,num(spec.tickSize,.01));
    a.prev=old;a.price=Math.max(tickSize,Math.round(old*Math.exp(rawMove)/tickSize)*tickSize);
    if(!Array.isArray(a.history))a.history=[];
    if(!Array.isArray(a.historyDates))a.historyDates=[];
    if(a.lastDate!==date){
     a.prevClose=old;a.lastDate=date;
     a.history.push(a.price);a.historyDates.push(date);
     if(a.history.length>12001){a.history.splice(0,a.history.length-12001);a.historyDates.splice(0,a.historyDates.length-12001);}
    }else if(a.history.length){
     a.history[a.history.length-1]=a.price;
     if(a.historyDates.length)a.historyDates[a.historyDates.length-1]=date;
     else a.historyDates.push(date);
    }else{
     a.history.push(a.price);a.historyDates.push(date);
    }
    a.change=(a.price/Math.max(.0001,num(a.prevClose,a.price))-1)*100;a.lastReturn=a.price/old-1;
    a.factorMarks={index,energy,industrial,food,realYield,pendingOvernight,cryptoReturn:cryptoTickReturn};
    recordIntradayPrice(a,date,key);
    if(Math.abs(driftImpulse)>0)updated.push(spec.id);
    // Calendar-time event decay runs through weekends and maintenance; accumulated impulse is applied at next open.
   });
   Object.values(state.futuresPositions).forEach(p=>{
    const a=m.instruments[p.id];if(!a)return;
    const variation=(num(a.price)-num(p.lastMark,a.price))*a.multiplier*num(p.contracts);
    p.collateral+=variation;p.cumulativePnl=num(p.cumulativePnl)+variation;
    p.dailyVariation=num(p.dailyVariation)+variation;
    state.futuresCollateral=num(state.futuresCollateral)+variation;p.lastMark=a.price;
   });
   m.lastIndex=index;m.lastEnergy=energy;m.lastIndustrial=industrial;m.lastFood=food;
   m.lastInflation=num(e.inflation,2.4);m.lastPolicy=num(e.policyRate,4.25);m.lastRealYield=realYield;m.turnover++;
   const liquidated=liquidateToMaintenance();
   return {updated:true,liquidated,eventImpulses:updated};
  }
  function onMarketClose(dayNumber){
   ensure();const m=market(),day=num(dayNumber,num(state.day,1));
   if(num(m.lastSettlementDay)===day)return {skipped:'duplicate-settlement'};
   const settled=[];
   Object.values(state.futuresPositions).forEach(p=>{
    if(!p||!Math.abs(num(p.contracts)))return;
    const variation=num(p.dailyVariation);
    if(Math.abs(variation)>0){
     state.cash+=variation;
     p.collateral-=variation;
     state.futuresCollateral=num(state.futuresCollateral)-variation;
    }
    p.dailyVariation=0;
    p.lastSettlementPrice=num(m.instruments[p.id]&&m.instruments[p.id].price,p.lastMark);
    p.settlementDay=day;
    settled.push(p.id);
   });
   FUTURES.forEach(spec=>{
    const a=m.instruments[spec.id];if(!a)return;
    a.settlementPrice=a.price;a.settlementDate=(clock()||{}).date||null;
   });
   m.lastSettlementDay=day;
   const liquidated=liquidateToMaintenance();
   return {settled,liquidated};
  }
  function settlements(limit){
   ensure();
   const rows=Array.isArray(state.futuresSettlementHistory)?state.futuresSettlementHistory:[];
   return rows.slice(0,Math.max(1,Math.min(100,Math.floor(num(limit,20))))).map(row=>Object.assign({},row));
  }
  function dashboard(){
   const rows=positions(),contrib=portfolioContributions();
   return {cash:num(state.cash),collateral:contrib.collateral,notional:contrib.notional,maintenance:contrib.maintenanceMargin,
    positions:rows.length,contracts:rows.reduce((v,p)=>v+p.quantity,0),unrealizedPnl:contrib.unrealizedPnl,marketOpen:isOpen((clock()||{}).date)};
  }
  function selfTest(){
   const makeState=()=>({cash:100000,index:2050,day:1,calendarDay:4,sessionPhase:'regular',
    economy:{policyRate:4.25,inflation:2.4,gdpGrowth:2.1,unemployment:5.2,marketConfidence:65,
     creditSpread:.9,bankStress:7,energyPriceIndex:100,industrialProductionIndex:100,foodPriceIndex:100,supplyChainPressure:12},
    macroMarket:{lastYields:{'10Y':4.3},instruments:{MM_VIX:{price:19},MM_CRYPTO_BTC:{change:0}}},
    futuresPositions:{},futuresCollateral:0,trades:[]});
   let now={date:'2015-01-05',time:'16:58',timestamp:Date.parse('2015-01-05T21:58:00Z'),label:'2015-01-05 16:58'};
   const fixture=makeState();
   const bridge=createAdapter({state:fixture,clock:()=>now,marketSession:()=>({phase:fixture.sessionPhase,trading:true,continuous:true}),isHoliday:d=>d==='2015-01-19'});
   const contracts=bridge.instruments(),by=ticker=>contracts.find(v=>v.ticker===ticker);
   const contractCodes=by('ES')&&by('ES').contractCode==='H15'&&by('NQ').contractCode==='H15'&&
    by('CL').contractCode==='G15'&&by('GC').contractCode==='F15'&&by('NG').contractCode==='G15'&&
    by('HG').contractCode==='F15'&&by('ZC').contractCode==='H15';
   const expiryRules=by('ES').expiryDate==='2015-03-20'&&by('CL').expiryDate==='2015-01-20'&&
    by('GC').expiryDate==='2015-01-28'&&by('ZC').expiryDate==='2015-03-13';
   bridge.onTick(); // establish pre-event and pre-move factor marks
   const before=fixture.cash,long=bridge.executeOrder({id:'ES',side:'long',quantity:1});
   const marginFunded=long.ok&&fixture.cash<before&&fixture.futuresCollateral>0&&fixture.futuresPositions.ES.contracts===1;
   fixture.index*=1.01;
   now={date:'2015-01-05',time:'16:59',timestamp:Date.parse('2015-01-05T21:59:00Z'),label:'2015-01-05 16:59'};
   bridge.onTick();
   const p=fixture.futuresPositions.ES,variation=p&&num(p.dailyVariation);
   const variationMarked=!!p&&Number.isFinite(variation)&&Math.abs(variation)>.01;
   const beforeSettlementEquity=fixture.cash+fixture.futuresCollateral,cumulativeBeforeSettlement=fixture.futuresPositions.ES.cumulativePnl;
   now={date:'2015-01-05',time:'17:00',timestamp:Date.parse('2015-01-05T22:00:00Z'),label:'2015-01-05 17:00'};
   const closeTick=bridge.onTick(),afterSettlementEquity=fixture.cash+fixture.futuresCollateral;
   const dailySettlement=closeTick.updated&&Math.abs(afterSettlementEquity-beforeSettlementEquity)<.01&&
    fixture.futuresPositions.ES.dailyVariation===0&&fixture.futuresPositions.ES.lastSettlementPrice===fixture.futuresMarket.instruments.ES.price&&fixture.futuresPositions.ES.cumulativePnl===cumulativeBeforeSettlement&&Math.abs(bridge.portfolioContributions().unrealizedPnl-cumulativeBeforeSettlement)<.01;
   now={date:'2015-01-06',time:'12:00',timestamp:Date.parse('2015-01-06T17:00:00Z'),label:'2015-01-06 12:00'};
   const close=bridge.executeOrder({id:'ES',side:'close',quantity:1});
   const closed=close.ok&&!fixture.futuresPositions.ES&&fixture.futuresCollateral===0;
   // Check contract-specific trading windows, including Sunday reopening despite the equity-weekend flag.
   fixture.sessionPhase='weekend';
   now={date:'2015-01-11',time:'17:59',timestamp:Date.parse('2015-01-11T22:59:00Z'),label:'Sunday'};
   const sundayBefore=bridge.isContractOpen(by('ES'),'2015-01-11')===false;
   now={date:'2015-01-11',time:'18:00',timestamp:Date.parse('2015-01-11T23:00:00Z'),label:'Sunday'};
   const sundayOpen=bridge.isContractOpen(by('ES'),'2015-01-11')===true;
   now={date:'2015-01-11',time:'20:00',timestamp:Date.parse('2015-01-12T01:00:00Z'),label:'Sunday'};
   const cornSundayOpen=bridge.isContractOpen(by('ZC'),'2015-01-11')===true;
   now={date:'2015-01-12',time:'08:45',timestamp:Date.parse('2015-01-12T13:45:00Z'),label:'Monday'};
   const cornPause=bridge.isContractOpen(by('ZC'),'2015-01-12')===false;
   now={date:'2015-01-12',time:'09:30',timestamp:Date.parse('2015-01-12T14:30:00Z'),label:'Monday'};
   const cornReopen=bridge.isContractOpen(by('ZC'),'2015-01-12')===true;
   now={date:'2015-01-19',time:'12:00',timestamp:Date.parse('2015-01-19T17:00:00Z'),label:'Holiday'};
   const holidayClosed=bridge.isContractOpen(by('ES'),'2015-01-19')===false;
   const sessionRules=sundayBefore&&sundayOpen&&cornSundayOpen&&cornPause&&cornReopen&&holidayClosed;
   // A changing VIX, credit spread, bank stress and crypto shock raise the margin schedule.
   const baseMargin=bridge.quote('ES').initialMargin;
   fixture.economy.creditSpread=4.5;fixture.economy.bankStress=80;fixture.economy.marketConfidence=15;
   fixture.globalCrisis={active:{severity:.9}};fixture.macroMarket.instruments.MM_VIX.price=80;fixture.macroMarket.instruments.MM_CRYPTO_BTC.change=-25;
   const stressedMargin=bridge.quote('ES').initialMargin;
   const dynamicMargin=stressedMargin>baseMargin;
   const event=bridge.onMacroEvent({date:'2020-03-16',title:'Self-test systemic event',market:-.08,
    macro:{growth:-2,inflation:-.4,energy:.1},sectors:{'科技':-.08,'能源':-.06},
    crossAsset:{vixPoints:18,yieldsBps:{'2Y':18,'10Y':25},halfLifeDays:4}});
   const eventLinked=event.queued&&num(fixture.futuresMarket.pendingEventReturns.ES)<0&&
    num(fixture.futuresMarket.pendingEventReturns.GC)>0&&num(fixture.futuresMarket.pendingEventReturns.CL)!==0;
   fixture.futuresMarket.pendingEventReturns={};
   const cryptoEvent=bridge.onMacroEvent({date:'2020-03-17',title:'Self-test crypto contagion',market:0,macro:{},sectors:{},
    crossAsset:{btcPct:-5,ethPct:-6,altcoinPct:-7,vixPoints:0,halfLifeDays:4}});
   const cryptoEventTransmission=cryptoEvent.queued&&num(fixture.futuresMarket.pendingEventReturns.ES)<0&&
    num(fixture.futuresMarket.pendingEventReturns.NQ)<num(fixture.futuresMarket.pendingEventReturns.ES);
   // Partial closes must leave only the remaining contracts' daily variation in the ledger.
   const partialState=makeState();
   let partialNow={date:'2015-01-05',time:'12:00',timestamp:Date.parse('2015-01-05T17:00:00Z'),label:'12:00'};
   const partialBridge=createAdapter({state:partialState,clock:()=>partialNow,marketSession:()=>({phase:'regular',trading:true}),isHoliday:()=>false});
   partialBridge.ensure();partialBridge.onTick();
   const partialOpen=partialBridge.executeOrder({id:'ES',side:'long',quantity:2});
   partialState.index*=1.02;
   partialNow={date:'2015-01-05',time:'12:01',timestamp:Date.parse('2015-01-05T17:01:00Z'),label:'12:01'};
   partialBridge.onTick();
   const varBefore=num(partialState.futuresPositions.ES&&partialState.futuresPositions.ES.dailyVariation);
   const partialClose=partialBridge.executeOrder({id:'ES',side:'close',quantity:1});
   const varAfter=num(partialState.futuresPositions.ES&&partialState.futuresPositions.ES.dailyVariation);
   const partialVariation=partialOpen.ok&&partialClose.ok&&Math.abs(varAfter-varBefore*.5)<.02;
   const gapState=makeState();gapState.pendingOvernightIndexLogReturn=0;gapState.sessionPhase='overnight';
   let gapNow={date:'2015-01-06',time:'02:00',timestamp:Date.parse('2015-01-06T07:00:00Z'),label:'02:00'};
   const gapBridge=createAdapter({state:gapState,clock:()=>gapNow,marketSession:()=>({phase:'overnight',trading:true}),isHoliday:()=>false});
   gapBridge.ensure();gapBridge.onTick();const gapBefore=gapBridge.quote('ES').price;
   gapState.pendingOvernightIndexLogReturn=-.08;
   gapNow={date:'2015-01-06',time:'02:15',timestamp:Date.parse('2015-01-06T07:15:00Z'),label:'02:15'};
   gapBridge.onTick();const gapDuring=gapBridge.quote('ES').price;
   gapState.index*=Math.exp(-.08);gapState.pendingOvernightIndexLogReturn=0;
   gapNow={date:'2015-01-06',time:'04:00',timestamp:Date.parse('2015-01-06T09:00:00Z'),label:'04:00'};
   gapBridge.onTick();const gapAfterCatchup=gapBridge.quote('ES').price;
   const signedOvernightGap=gapDuring<gapBefore;
   const overnightCatchupNotDoubleCounted=Math.abs(gapAfterCatchup/gapDuring-1)<.01;
   const checks={contractCodes,expiryRules,marginFunded,variationMarked,dailySettlement,closed,sessionRules,dynamicMargin,eventLinked,cryptoEventTransmission,partialVariation,signedOvernightGap,overnightCatchupNotDoubleCounted};
   return {ok:Object.values(checks).every(Boolean),checks};
  }
  return {version:VERSION,ensure,instruments,quote,positions,settlements,portfolioContributions,executeOrder,onTick,onMacroEvent,onMarketClose,liquidateToMaintenance,dashboard,isOpen,isContractOpen,selfTest};
 }
 return {VERSION,createAdapter};
});