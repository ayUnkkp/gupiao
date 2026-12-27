/* Futures Market Core — continuous front-month contracts, daily variation margin,
 * shared player cash, collateral and trade ledger. Futures are cash-settled in
 * this simulator; no physical delivery is attempted. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.FuturesMarketCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const VERSION=2;
 const FUTURES=[
  {id:'ES',ticker:'ES',name:'E-mini 标普500期货',group:'股指',unit:'指数点',multiplier:50,tickSize:.25,seed:2050,annualVol:.205,initialMargin:.10,maintenance:.075,spreadBps:1.6,fee:2.25,quarterly:true,rollYield:.001},
  {id:'NQ',ticker:'NQ',name:'E-mini 纳斯达克100期货',group:'股指',unit:'指数点',multiplier:20,tickSize:.25,seed:4200,annualVol:.275,initialMargin:.12,maintenance:.09,spreadBps:2.1,fee:2.25,quarterly:true,rollYield:.0015},
  {id:'CL',ticker:'CL',name:'WTI 轻质低硫原油期货',group:'能源',unit:'桶',multiplier:1000,tickSize:.01,seed:52.7,annualVol:.43,initialMargin:.14,maintenance:.105,spreadBps:4,fee:2.5,quarterly:false,rollYield:.012},
  {id:'GC',ticker:'GC',name:'COMEX 黄金期货',group:'贵金属',unit:'金衡盎司',multiplier:100,tickSize:.1,seed:1184,annualVol:.17,initialMargin:.09,maintenance:.0675,spreadBps:2.4,fee:2.5,quarterly:false,rollYield:.003},
  {id:'SI',ticker:'SI',name:'COMEX 白银期货',group:'贵金属',unit:'金衡盎司',multiplier:5000,tickSize:.005,seed:15.7,annualVol:.34,initialMargin:.15,maintenance:.1125,spreadBps:5,fee:2.5,quarterly:false,rollYield:.006},
  {id:'NG',ticker:'NG',name:'Henry Hub 天然气期货',group:'能源',unit:'MMBtu',multiplier:10000,tickSize:.001,seed:2.95,annualVol:.68,initialMargin:.20,maintenance:.15,spreadBps:8,fee:2.5,quarterly:false,rollYield:.025},
  {id:'HG',ticker:'HG',name:'COMEX 铜期货',group:'工业金属',unit:'磅',multiplier:25000,tickSize:.0005,seed:2.85,annualVol:.30,initialMargin:.12,maintenance:.09,spreadBps:5,fee:2.5,quarterly:false,rollYield:.008},
  {id:'ZC',ticker:'ZC',name:'玉米期货',group:'农产品',unit:'蒲式耳',multiplier:5000,tickSize:.0025,seed:3.85,annualVol:.27,initialMargin:.13,maintenance:.0975,spreadBps:5,fee:1.5,quarterly:false,rollYield:.004,sessionType:'grains'}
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
 function expiryFor(date,quarterly){
  const now=new Date(String(date||'2015-01-01')+'T00:00:00Z');
  if(!Number.isFinite(now.getTime()))return '2015-01-16';
  for(let offset=0;offset<30;offset++){
   const d=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+offset,1));
   const month=d.getUTCMonth()+1;
   if(quarterly&&![3,6,9,12].includes(month))continue;
   const expiry=thirdFriday(d.getUTCFullYear(),d.getUTCMonth());
   const days=(expiry.getTime()-now.getTime())/86400000;
   if(days>5)return iso(expiry);
  }
  return '2015-01-16';
 }
 function contractCode(expiry){
  const d=new Date(expiry+'T00:00:00Z'),month=d.getUTCMonth()+1;
  return MONTH_CODES[month]+String(d.getUTCFullYear()).slice(-2);
 }
 function createAdapter(options){
  const opt=options||{},state=opt.state||{},clock=typeof opt.clock==='function'?opt.clock:()=>({date:'2015-01-01',label:'2015-01-01'});
  const session=typeof opt.marketSession==='function'?opt.marketSession:()=>({phase:state.sessionPhase||'regular'});
  const reservedCashFn=typeof opt.reservedCash==='function'?opt.reservedCash:()=>0;
  function market(){
   if(!state.futuresMarket||typeof state.futuresMarket!=='object'||Number(state.futuresMarket.version)!==VERSION){
    state.futuresMarket=Object.assign({version:VERSION,instruments:{},lastTickKey:'',lastIndex:num(state.index,1000),lastEnergy:100,lastIndustrial:100,lastFood:100,lastInflation:2.4,lastPolicy:4.25,lastRealYield:0,lastPendingOvernightIndex:0,lastClockTimestamp:null,pendingEventReturns:{},eventKeys:[],lastSettlementDay:0,turnover:0},state.futuresMarket||{},{version:VERSION});
   }
   state.futuresMarket.instruments=map(state.futuresMarket.instruments);
   state.futuresMarket.pendingEventReturns=map(state.futuresMarket.pendingEventReturns);
   if(!Array.isArray(state.futuresMarket.eventKeys))state.futuresMarket.eventKeys=[];
   return state.futuresMarket;
  }
  function ensure(){
   const m=market(),date=String((clock()||{}).date||'2015-01-01');
   if(!state.futuresPositions||typeof state.futuresPositions!=='object')state.futuresPositions={};
   if(!Number.isFinite(Number(state.futuresCollateral)))state.futuresCollateral=0;
   FUTURES.forEach(spec=>{
    let a=m.instruments[spec.id];
    if(!a){
     a=Object.assign({},spec,{price:spec.seed,prev:spec.seed,prevClose:spec.seed,change:0,history:[spec.seed],lastDate:date,expiryDate:expiryFor(date,spec.quarterly),rollCount:0});
     m.instruments[spec.id]=a;
    }else{
     Object.assign(a,spec);
     if(!(num(a.price)>0))a.price=spec.seed;
     if(!Array.isArray(a.history))a.history=[a.price];
     const nextExpiry=expiryFor(date,spec.quarterly);
     if(nextExpiry!==a.expiryDate){
      const oldExpiry=a.expiryDate;
      a.price=Math.max(.0001,a.price*Math.exp(spec.rollYield/12));
      a.prev=a.price;a.expiryDate=nextExpiry;a.rollCount=num(a.rollCount)+1;
      a.lastRoll={from:oldExpiry,to:nextExpiry,date};
     }
    }
    a.contractCode=contractCode(a.expiryDate);
   });
   return m;
  }
  function isContractOpen(spec,date){
   const d=new Date(String(date||'')+'T00:00:00Z');
   if(!Number.isFinite(d.getTime()))return false;
   const weekday=d.getUTCDay(),clockState=clock()||{},time=String(clockState.time||'12:00');
   const sessionInfo=session()||{};
   if(weekday===6||sessionInfo.phase==='holiday'||sessionInfo.calendarClosed||state.sessionPhase==='holiday')return false;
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
   const sessionOpen=isContractOpen(a,date);
   let liquidityMultiplier=1;
   if(a.sessionType==='grains'&&sessionOpen)liquidityMultiplier=.92;
   const half=Math.max(tickSize/2,a.price*num(a.spreadBps)/20000*liquidityMultiplier);
   const bid=Math.max(tickSize,Math.floor((a.price-half)/tickSize+1e-9)*tickSize);
   const ask=Math.ceil((a.price+half)/tickSize-1e-9)*tickSize;
   return Object.assign({},a,{bid,ask,notional:a.price*a.multiplier,
    initialMargin:rates.initial,maintenance:rates.maintenance,marginStress:rates.stress,
    initialMarginRate:rates.initial,maintenanceMarginRate:rates.maintenance,
    initialMarginPerContract:a.price*a.multiplier*rates.initial,
    maintenancePerContract:a.price*a.multiplier*rates.maintenance,
    tradable:!!sessionOpen});
  }
  function instruments(){
   ensure();return FUTURES.map(x=>quote(x.id)).filter(Boolean);
  }
  function positions(){
   ensure();
   return Object.values(state.futuresPositions).filter(p=>p&&Math.abs(num(p.contracts))>0).map(p=>{
    const a=market().instruments[p.id];if(!a)return null;
    const q=quote(p.id),signed=num(p.contracts),qty=Math.abs(signed);
    return {id:p.id,ticker:a.ticker,name:a.name,group:a.group,unit:a.unit,contracts:signed,quantity:qty,
     direction:signed>0?'多头':'空头',price:a.price,avgEntry:num(p.avgEntry),notional:qty*a.price*a.multiplier,
     unrealizedPnl:(a.price-num(p.avgEntry))*a.multiplier*signed,collateral:num(p.collateral),
     initialMargin:num(p.initialMargin),maintenanceMargin:q.maintenancePerContract*qty,
     cumulativePnl:num(p.cumulativePnl),expiryDate:a.expiryDate,contractCode:a.contractCode,rollCount:num(a.rollCount)};
   }).filter(Boolean);
  }
  function portfolioContributions(){
   const rows=positions();
   return {collateral:num(state.futuresCollateral),notional:rows.reduce((v,p)=>v+p.notional,0),
    maintenanceMargin:rows.reduce((v,p)=>v+p.maintenanceMargin,0),unrealizedPnl:rows.reduce((v,p)=>v+p.unrealizedPnl,0),
    positions:rows.length};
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
    next.lastMark=fill;next.initialMargin+=margin;next.collateral+=margin;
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
    pos.contracts-=sign*n;pos.collateral-=collateralRelease;pos.initialMargin-=initialRelease;pos.cumulativePnl*=1-ratio;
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
  function onTick(){
   ensure();const date=String((clock()||{}).date||''),m=market();
   if(!isOpen(date))return {skipped:'futures-weekend-close'};
   const key=[num(state.day,1),num(state.calendarDay,0),String(state.sessionPhase||''),num(state.dayTicks,0),num(state.sessionTicks,0)].join('|');
   if(m.lastTickKey===key)return {skipped:'duplicate-tick'};
   m.lastTickKey=key;
   const e=state.economy||{},noise=()=>{let u=0,v=0;while(!u)u=Math.random();while(!v)v=Math.random();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);};
   const index=Math.max(1,num(state.index,1000)),indexReturn=m.lastIndex>0?index/m.lastIndex-1:0;
   const energy=num(e.energyPriceIndex,100),industrial=num(e.industrialProductionIndex,100),food=num(e.foodPriceIndex,100);
   const energyReturn=energy/Math.max(1,num(m.lastEnergy,energy))-1;
   const industrialReturn=industrial/Math.max(1,num(m.lastIndustrial,industrial))-1;
   const foodReturn=food/Math.max(1,num(m.lastFood,food))-1;
   const inflationChange=num(e.inflation,2.4)-num(m.lastInflation,2.4),policyChange=num(e.policyRate,4.25)-num(m.lastPolicy,4.25);
   const confidence=num(e.marketConfidence,65),riskOff=clamp((50-confidence)/50,0,1.2);
   const dateObj=new Date(date+'T00:00:00Z'),season=Math.sin((dateObj.getUTCMonth()+1)/12*Math.PI*2);
   const tickYear=252*273;
   FUTURES.forEach(spec=>{
    const a=m.instruments[spec.id],vol=spec.annualVol,sigma=vol/Math.sqrt(tickYear),z=noise();
    let driver=0;
    if(spec.id==='ES')driver=indexReturn*.96;
    else if(spec.id==='NQ')driver=indexReturn*1.12+Math.max(-.002,Math.min(.002,industrialReturn*.12));
    else if(spec.id==='CL')driver=clamp(energyReturn*.55+(num(e.supplyChainPressure,12)-12)*.000002,-.018,.018);
    else if(spec.id==='GC')driver=-policyChange*.0018+inflationChange*.00065+riskOff*.000035;
    else if(spec.id==='SI')driver=-policyChange*.0012+inflationChange*.00055+riskOff*.00002+industrialReturn*.25;
    else if(spec.id==='NG')driver=clamp(energyReturn*.75+season*.000012,-.025,.025);
    else if(spec.id==='HG')driver=industrialReturn*.42+(num(e.gdpGrowth,2)-2)*.0000015;
    else if(spec.id==='ZC')driver=foodReturn*.62+inflationChange*.0004;
    const move=clamp(driver+sigma*z,-.10,.10),old=Math.max(.0001,num(a.price,spec.seed));
    const tickSize=Math.max(.0000001,num(spec.tickSize,.01));
    a.prev=old;a.price=Math.max(tickSize,Math.round(old*Math.exp(move)/tickSize)*tickSize);
    if(a.lastDate!==date){
     a.prevClose=old;a.lastDate=date;
     if(!Array.isArray(a.history))a.history=[];
     a.history.push(a.price);if(a.history.length>1200)a.history.splice(0,a.history.length-1200);
    }else if(Array.isArray(a.history)&&a.history.length)a.history[a.history.length-1]=a.price;
    a.change=(a.price/Math.max(.0001,num(a.prevClose,a.price))-1)*100;a.lastReturn=a.price/old-1;
   });
   Object.values(state.futuresPositions).forEach(p=>{
    const a=m.instruments[p.id];if(!a)return;
    const variation=(num(a.price)-num(p.lastMark,a.price))*a.multiplier*num(p.contracts);
    p.collateral+=variation;p.cumulativePnl=num(p.cumulativePnl)+variation;
    state.futuresCollateral=num(state.futuresCollateral)+variation;p.lastMark=a.price;
   });
   m.lastIndex=index;m.lastEnergy=energy;m.lastIndustrial=industrial;m.lastFood=food;
   m.lastInflation=num(e.inflation,2.4);m.lastPolicy=num(e.policyRate,4.25);m.turnover++;
   const liquidated=liquidateToMaintenance();
   return {updated:true,liquidated};
  }
  function dashboard(){
   const rows=positions(),contrib=portfolioContributions();
   return {cash:num(state.cash),collateral:contrib.collateral,notional:contrib.notional,maintenance:contrib.maintenanceMargin,
    positions:rows.length,contracts:rows.reduce((v,p)=>v+p.quantity,0),unrealizedPnl:contrib.unrealizedPnl,marketOpen:isOpen((clock()||{}).date)};
  }
  function selfTest(){
   const fixture={cash:100000,day:1,index:2050,sessionPhase:'regular',economy:{policyRate:4.25,inflation:2.4,gdpGrowth:2.1,unemployment:5.2,marketConfidence:65,energyPriceIndex:100,industrialProductionIndex:100,foodPriceIndex:100,supplyChainPressure:12},futuresPositions:{},futuresCollateral:0,trades:[]};
   const bridge=createAdapter({state:fixture,clock:()=>({date:'2015-01-05',label:'2015-01-05'})});
   const before=fixture.cash,long=bridge.executeOrder({id:'ES',side:'long',quantity:1});
   const marginFunded=long.ok&&fixture.cash<before&&fixture.futuresCollateral>0&&fixture.futuresPositions.ES.contracts===1;
   fixture.day++;fixture.index*=1.01;bridge.onTick();
   const variation=fixture.futuresPositions.ES&&fixture.futuresPositions.ES.cumulativePnl!==0;
   const close=bridge.executeOrder({id:'ES',side:'close',quantity:1});
   const closed=close.ok&&!fixture.futuresPositions.ES&&fixture.futuresCollateral===0;
   return {ok:marginFunded&&variation&&closed,checks:{marginFunded,variation,closed}};
  }
  return {version:VERSION,ensure,instruments,quote,positions,portfolioContributions,executeOrder,onTick,liquidateToMaintenance,dashboard,isOpen,selfTest};
 }
 return {VERSION,createAdapter};
});