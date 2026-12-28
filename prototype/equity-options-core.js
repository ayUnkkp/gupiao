(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.EquityOptionsCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const VERSION=1,CONTRACT_MULTIPLIER=100;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):0));
  const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
  const roundCent=v=>Math.round(Math.max(0,num(v))*100)/100;
  const isoDate=d=>d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0');
  const dateObject=s=>new Date(String(s||'')+'T00:00:00Z');
  const normalPdf=x=>Math.exp(-.5*x*x)/Math.sqrt(2*Math.PI);
  function normalCdf(x){
    const sign=x<0?-1:1,z=Math.abs(x)/Math.sqrt(2),t=1/(1+.3275911*z);
    const erf=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-z*z);
    return .5*(1+sign*erf);
  }
  function blackScholes(spot,strike,years,rate,vol,type,dividendYield){
    const s=Math.max(.000001,num(spot)),k=Math.max(.000001,num(strike)),t=Math.max(1e-8,num(years)),r=clamp(rate,-.05,.30),sigma=clamp(vol,.05,3),q=clamp(dividendYield,0,.15);
    const rootT=Math.sqrt(t),d1=(Math.log(s/k)+(r-q+.5*sigma*sigma)*t)/(sigma*rootT),d2=d1-sigma*rootT;
    const discS=Math.exp(-q*t),discK=Math.exp(-r*t),pdf=normalPdf(d1);
    const call=s*discS*normalCdf(d1)-k*discK*normalCdf(d2);
    const put=k*discK*normalCdf(-d2)-s*discS*normalCdf(-d1);
    const callDelta=discS*normalCdf(d1),putDelta=discS*(normalCdf(d1)-1);
    const gamma=discS*pdf/(s*sigma*rootT),vega=s*discS*pdf*rootT/100;
    const callTheta=(-s*discS*pdf*sigma/(2*rootT)-r*k*discK*normalCdf(d2)+q*s*discS*normalCdf(d1))/365;
    const putTheta=(-s*discS*pdf*sigma/(2*rootT)+r*k*discK*normalCdf(-d2)-q*s*discS*normalCdf(-d1))/365;
    return {
      price:Math.max(0,type==='call'?call:put),
      delta:type==='call'?callDelta:putDelta,
      gamma,thetaPerDay:type==='call'?callTheta:putTheta,vega,
      d1,d2
    };
  }
  function createAdapter(options){
    const opt=options||{},state=opt.state||{};
    const feeFn=typeof opt.fee==='function'?opt.fee:(gross=>Math.max(1,Math.abs(gross)*.0008));
    const clockFn=typeof opt.clock==='function'?opt.clock:(()=>({date:String(state.simDate||'2015-01-01')}));
    const sessionFn=typeof opt.marketSession==='function'?opt.marketSession:(()=>({trading:true,continuous:true,phase:'regular'}));
    const closedDateFn=typeof opt.isMarketClosedDate==='function'?opt.isMarketClosedDate:(()=>false);
    const upcomingEventsFn=typeof opt.getUpcomingEvents==='function'?opt.getUpcomingEvents:(()=>[]);
    const dividendInfoFn=typeof opt.getDividendInfo==='function'?opt.getDividendInfo:(()=>({}));
    const frozenFn=typeof opt.isPriceFrozen==='function'?opt.isPriceFrozen:(x=>['restructuring','liquidated','acquired'].includes(String(x&&x.corporate&&x.corporate.status||'')));
    const splitRatioFn=stock=>{const c=stock&&stock.corporate||{};return Math.max(.0000001,num(c.forwardSplitCumulativeRatio,1))/Math.max(.0000001,num(c.reverseSplitCumulativeRatio,1));};
    const stocks=()=>Array.isArray(state.stocks)?state.stocks:[];
    const findStock=id=>stocks().find(x=>String(x&&x.id)===String(id))||null;
    const today=()=>String((clockFn()||{}).date||'2015-01-01');
    const ensure=()=>{
      if(!Array.isArray(state.optionPositions))state.optionPositions=[];
      if(!Array.isArray(state.optionTrades))state.optionTrades=[];
      if(!Number.isFinite(Number(state.nextOptionTradeId)))state.nextOptionTradeId=1;
      state.optionPositions.forEach(p=>{
        p.contracts=Math.max(0,Math.floor(num(p.contracts)));
        p.costBasis=Math.max(0,num(p.costBasis,num(p.avgPremium)*p.contracts*CONTRACT_MULTIPLIER));
        p.avgPremium=p.contracts>0?p.costBasis/(p.contracts*CONTRACT_MULTIPLIER):0;
        p.multiplier=Math.max(.0001,num(p.multiplier,CONTRACT_MULTIPLIER));
        p.costBasis=Math.max(0,num(p.costBasis,num(p.avgPremium)*p.contracts*p.multiplier));
        p.avgPremium=p.contracts>0?p.costBasis/(p.contracts*p.multiplier):0;
        p.marketPrice=Math.max(0,num(p.marketPrice,p.avgPremium));
        p.lastUnderlyingPrice=Math.max(.01,num(p.lastUnderlyingPrice,.01));
        if(!Number.isFinite(Number(p.splitRatio))){const stock=findStock(p.stockId);p.splitRatio=stock?splitRatioFn(stock):1;}
        p.id=p.id||String(p.stockId)+'|'+p.type+'|'+Number(p.strike).toFixed(2)+'|'+p.expiryDate;
      });
      state.optionPositions=state.optionPositions.filter(p=>p&&p.contracts>0&&p.stockId!==undefined);
      return state.optionPositions;
    };
    function getExpirations(){
      const start=dateObject(today());
      if(!Number.isFinite(start.getTime()))return [];
      const rows=[],seen=new Set();
      for(let offset=1;rows.length<5&&offset<=42;offset++){
        const d=new Date(start);d.setUTCDate(d.getUTCDate()+offset);
        if(d.getUTCDay()!==5)continue;
        let expiry=d;
        if(closedDateFn(isoDate(expiry))){expiry=new Date(expiry);expiry.setUTCDate(expiry.getUTCDate()-1);while([0,6].includes(expiry.getUTCDay())||closedDateFn(isoDate(expiry)))expiry.setUTCDate(expiry.getUTCDate()-1);}
        const iso=isoDate(expiry);if(seen.has(iso)||iso<=today())continue;seen.add(iso);
        const days=Math.max(1,Math.round((expiry.getTime()-start.getTime())/86400000));
        rows.push({date:iso,days,label:iso+' · '+days+' 天'});
      }
      return rows;
    }
    function strikeStep(spot){
      return spot<25?.5:spot<100?1:spot<200?2.5:spot<500?5:10;
    }
    function eventTierWeight(tier){
      return ({routine:.018,sporadic:.042,major:.082,windfall:.072,policy:.105,historical:.145,speculative:.125,rumor:.078})[String(tier||'')]||0;
    }
    function dateAgeDays(value,now){
      const a=dateObject(value),b=dateObject(now);
      return Number.isFinite(a.getTime())&&Number.isFinite(b.getTime())?Math.max(0,Math.round((b.getTime()-a.getTime())/86400000)):99;
    }
    function newsEventWeight(item){
      const text=String((item&&item.level)||'')+' '+String((item&&item.kind)||'')+' '+String((item&&item.title)||'');
      if(/历史级|系统性危机|金融危机|战争爆发|主权违约/.test(text))return .12;
      if(/重大|并购|收购|破产保护|清算|监管调查|诉讼判决|FDA|临床试验|产品召回|数据泄露|网络攻击|重大合同|重大订单/.test(text))return .075;
      if(/时代性突破|技术突破|科技突破|新品发布|新产品|产品发布|战略合作|产能扩张/.test(text))return .06;
      if(/政策|央行|利率决议|关税|出口管制|制裁|选举/.test(text))return .065;
      if(/财报|季度财报|earnings/.test(text))return .025;
      if(/偶发/.test(text))return .035;
      if(/日常/.test(text))return .012;
      return .02;
    }
    function macroVolatilityRisk(sourceState){
      const source=sourceState&&typeof sourceState==='object'?sourceState:state;
      const macro=source.macroMarket||{},instruments=macro.instruments||{},e=source.economy||{};
      const vix=instruments.MM_VIX||{},vixLevel=clamp(num(vix.price,19),8,140),vixChange=num(vix.change,0);
      const credit=clamp((num(e.creditSpread,.9)-1.5)*.008,0,.06);
      const bank=clamp((num(e.bankStress,7)-20)*.00065,0,.052);
      const confidence=clamp((55-num(e.marketConfidence,65))*.00055,0,.03);
      const crisis=clamp(num(source.globalCrisis&&source.globalCrisis.active&&source.globalCrisis.active.severity)*.05,0,.06);
      const vixLevelPremium=clamp((vixLevel-22)*.0015,0,.105);
      const vixJumpPremium=clamp((vixChange-8)*.00055,0,.04);
      const premium=clamp(vixLevelPremium+vixJumpPremium+credit+bank+confidence+crisis,0,.24);
      const signals=[];
      if(vixLevel>=25||vixChange>=15)signals.push('VIX市场波动上升');
      if(credit>.004)signals.push('信用利差扩大');
      if(bank>.004)signals.push('银行压力升高');
      if(confidence>.004)signals.push('市场信心下降');
      if(crisis>.004)signals.push('系统性危机风险');
      return {premium,signals,vixLevel,vixChange,components:{vixLevelPremium,vixJumpPremium,credit,bank,confidence,crisis}};
    }
    function discountedCashDividendPv(events,rate,currentDate){
      const todayDate=dateObject(currentDate);
      if(!Number.isFinite(todayDate.getTime())||!Array.isArray(events))return 0;
      const r=clamp(rate,-.05,.30);
      return events.reduce((sum,event)=>{
        const exDate=dateObject(event&&event.date);
        if(!Number.isFinite(exDate.getTime()))return sum;
        const days=Math.max(0,(exDate.getTime()-todayDate.getTime())/86400000);
        return sum+Math.max(0,num(event&&event.perShare))*Math.exp(-r*days/365);
      },0);
    }
    function eventRiskFor(stock,days,expiryDate){
      const signals=[],day=Math.max(1,num(state.day,1)),termTradingDays=Math.max(1,days*5/7);
      let premium=0;
      const add=(value,label)=>{if(value>.004){premium+=value;if(label&&!signals.includes(label))signals.push(label);}};
      const activeShock=(target,scale,labelPrefix,field)=>{
        const list=Array.isArray(target&&target[field||'eventPriceShocks'])?target[field||'eventPriceShocks']:[];
        list.forEach(shock=>{
          const tier=String(shock&&shock.tier||'routine'),base=eventTierWeight(tier)*scale;
          const followTotal=Math.max(1,num(shock.followTotal,1)),recoveryTotal=Math.max(1,num(shock.recoveryTotal,1));
          const factor=num(shock.followLeft)>0?.65+.35*clamp(num(shock.followLeft)/followTotal,0,1):
            num(shock.recoveryLeft)>0?.30*clamp(num(shock.recoveryLeft)/recoveryTotal,0,1):0;
          add(base*factor,labelPrefix+({routine:'日常',sporadic:'偶发',major:'重大',windfall:'主题',policy:'政策',historical:'历史级',speculative:'投机',rumor:'传闻'}[tier]||'市场')+'事件');
        });
      };
      activeShock(stock,.9,'个股','eventPriceShocks');
      activeShock(state,.55,'市场','marketPriceShocks');
      const rumor=clamp(num(stock.rumorPressure),0,1);
      add(rumor*.065,'公司传闻');
      const stockNews=Array.isArray(stock.news)?stock.news:[];
      stockNews.slice(0,18).forEach(item=>{
        const age=Number.isFinite(Number(item&&item.simDay))?Math.max(0,day-num(item.simDay)):dateAgeDays(item&&item.simDate,today());
        if(String(item&&item.kind)==='earnings'){
          if(age<=1&&!signals.includes('最新财报已公布 · 财报预期溢价释放'))signals.push('最新财报已公布 · 财报预期溢价释放');
          return;
        }
        if(age>4)return;
        const decay=[1,.66,.38,.20,.08][age]||0;
        const title=String(item&&item.title||item&&item.level||'公司事件').slice(0,36);
        add(newsEventWeight(item)*decay,'公司消息 · '+title);
      });
      const sectorNews=Array.isArray(state.sectorNews)?state.sectorNews:[];
      sectorNews.slice(0,30).forEach(item=>{
        if(String(item&&item.sector)!==String(stock.sector||''))return;
        const age=Number.isFinite(Number(item&&item.simDay))?Math.max(0,day-num(item.simDay)):dateAgeDays(item&&item.simDate,today());
        if(age>3)return;
        const decay=[1,.60,.32,.14][age]||0;
        const title=String(item&&item.title||item&&item.level||'行业事件').slice(0,36);
        add(newsEventWeight(item)*decay*.65,'行业事件 · '+title);
      });
      const marketNews=Array.isArray(state.marketNews)?state.marketNews:[];
      marketNews.slice(0,24).forEach(item=>{
        if(item&&item.scope&&item.scope!=='market')return;
        const age=Number.isFinite(Number(item&&item.simDay))?Math.max(0,day-num(item.simDay)):dateAgeDays(item&&item.simDate,today());
        if(age>2)return;
        const decay=[1,.55,.25][age]||0;
        const title=String(item&&item.title||item&&item.level||'宏观事件').slice(0,36);
        add(newsEventWeight(item)*decay*.45,'宏观事件 · '+title);
      });
      const upcoming=upcomingEventsFn(stock,expiryDate)||[];
      upcoming.slice(0,12).forEach(event=>{
        const eventDate=dateObject(event&&event.date),currentDate=dateObject(today());
        const daysUntil=Number.isFinite(eventDate.getTime())?Math.round((eventDate.getTime()-currentDate.getTime())/86400000*5/7):Infinity;
        if(daysUntil<=0||daysUntil>termTradingDays)return;
        const sectorMatch=!!(event.sectors&&Object.prototype.hasOwnProperty.call(event.sectors,String(stock.sector||'')));
        const companyMatch=!!event.ticker&&String(event.ticker)===String(stock.ticker);
        const macroEvent=!!event.market||!!event.macro||Number.isFinite(Number(event.policyRate));
        if(!sectorMatch&&!companyMatch&&!macroEvent)return;
        const tier=String(event.tier||'sporadic'),base=eventTierWeight(tier);
        const proximity=daysUntil<=1?.82:daysUntil<=3?.62:daysUntil<=5?.43:daysUntil<=10?.25:.12;
        const relevance=companyMatch?1:sectorMatch?1:macroEvent?.32:0;
        add(base*proximity*relevance,'即将发生 · '+String(event.title||'市场事件')+' · '+Math.ceil(daysUntil)+' 个交易日');
      });
      const fin=stock.fin||{},daysSettled=num(fin.daysSettled),nextQuarter=num(fin.nextQuarterAt);
      const daysToEarnings=nextQuarter>0?nextQuarter-daysSettled:Infinity;
      let earningsPremium=0;
      if(daysToEarnings>0&&daysToEarnings<=termTradingDays){
        earningsPremium=daysToEarnings<=2?.14:daysToEarnings<=5?.11:daysToEarnings<=10?.075:.045;
        const companyRisk=clamp(num(fin.distressDays)/30,0,1);
        earningsPremium*=1+companyRisk*.22;
        add(earningsPremium,'财报公布前风险 · '+Math.ceil(daysToEarnings)+' 个交易日');
      }
      premium=clamp(premium,0,.42);
      return {premium,signals,daysToEarnings:Number.isFinite(daysToEarnings)?daysToEarnings:null,earningsPremium};
    }
    function optionIv(stock,type,strike,spot,days,expiryDate){
      const base=clamp(num(stock.dynamicAnnualVolatility,num(stock.annualVolatility,.30)),.10,1.20);
      const moneyness=Math.log(Math.max(.01,strike)/Math.max(.01,spot));
      const skew=type==='put'?Math.max(0,moneyness)*.22:Math.max(0,-moneyness)*.10;
      const termAdjustment=days<=7?.035:days>=90?-.015:0;
      const macroRisk=macroVolatilityRisk();
      const eventRisk=eventRiskFor(stock,days,expiryDate);
      const optionMarket=stock.optionMarketParticipants||{};
      const demandIvPremium=clamp(num(optionMarket.ivDemandPremium),0,.08);
      const putSkewDemand=type==='put'?clamp(num(optionMarket.putSkewPremium),0,.12):0;
      return {base,iv:clamp(base+skew+termAdjustment+macroRisk.premium+eventRisk.premium+demandIvPremium+putSkewDemand,.10,1.80),eventRisk,macroRisk,macroRiskPremium:macroRisk.premium,demandIvPremium,putSkewDemand,skew,termAdjustment,marketStress:macroRisk.premium};
    }
    function contractId(stockId,type,strike,expiryDate,multiplier){
      const base=String(stockId)+'|'+type+'|'+Number(strike).toFixed(2)+'|'+expiryDate;
      return Math.abs(num(multiplier,CONTRACT_MULTIPLIER)-CONTRACT_MULTIPLIER)<.000001?base:base+'|'+Number(multiplier).toFixed(4);
    }
    function applySplitAdjustment(position,stock){
      if(!position||!stock)return position;
      const currentRatio=splitRatioFn(stock),previousRatio=Math.max(.0000001,num(position.splitRatio,currentRatio));
      const factor=currentRatio/previousRatio;
      if(Math.abs(factor-1)<.0000001)return position;
      position.strike=Math.max(.0001,Number(position.strike)/factor);
      position.multiplier=Math.max(.0001,num(position.multiplier,CONTRACT_MULTIPLIER)*factor);
      position.avgPremium=position.contracts>0?Math.max(0,num(position.costBasis))/(position.contracts*position.multiplier):0;
      position.splitRatio=currentRatio;
      position.id=contractId(position.stockId,position.type,position.strike,position.expiryDate,position.multiplier);
      position.lastUnderlyingPrice=Math.max(.01,num(stock.price,position.lastUnderlyingPrice));
      return position;
    }
    function quote(stockId,type,strike,expiryDate,multiplier){
      const stock=findStock(stockId);
      if(!stock||!['call','put'].includes(type))return null;
      const spot=Math.max(.01,num(stock.price,.01)),k=Math.max(.01,num(strike,.01));
      const exp=dateObject(expiryDate),now=dateObject(today());
      if(!Number.isFinite(exp.getTime())||!Number.isFinite(now.getTime())||exp.getTime()<now.getTime())return null;
      const days=Math.max(0,Math.round((exp.getTime()-now.getTime())/86400000));
      const t=Math.max(.0001,days/365),ivResult=optionIv(stock,type,k,spot,Math.max(1,days),expiryDate),iv=ivResult.iv,deliverable=Math.max(.0001,num(multiplier,CONTRACT_MULTIPLIER));
      const rate=clamp(num(state.economy&&state.economy.policyRate,4.25)/100,0,.20);
      const dividendInfo=dividendInfoFn(stock,expiryDate)||{},dividendEvents=Array.isArray(dividendInfo.expectedDividendEvents)?dividendInfo.expectedDividendEvents:[];
      const expectedDividendTotal=dividendEvents.reduce((sum,event)=>sum+Math.max(0,num(event&&event.perShare)),0);
      const expectedDividendPv=discountedCashDividendPv(dividendEvents,rate,today());
      const dividendAdjustedSpot=Math.max(.01,spot-Math.min(expectedDividendPv,spot*.80));
      const dividendYield=clamp(expectedDividendTotal/Math.max(.01,spot)/t,0,1.5);
      const greeks=blackScholes(dividendAdjustedSpot,k,t,rate,iv,type,0);
      const intrinsic=type==='call'?Math.max(0,spot-k):Math.max(0,k-spot);
      // Keep the American-style intrinsic-value lower bound; discrete dividends reduce time value,
      // while this floor approximates (but does not fully model) early exercise before ex-dividend.
      const mid=roundCent(Math.max(intrinsic,greeks.price));
      const adv=Math.max(1000,num(stock.avgDailyVolume,100000));
      const liquidityPenalty=clamp(20000/adv,0,.06);
      const spreadRate=clamp(.015+.055/(1+days/14)+liquidityPenalty,.02,.13);
      const halfSpread=Math.max(.01,mid*spreadRate/2);
      const bid=roundCent(Math.max(0,mid-halfSpread));
      const ask=roundCent(mid+halfSpread);
      const id=contractId(stock.id,type,k,expiryDate,deliverable);
      const historyMap=state.optionQuoteHistory&&typeof state.optionQuoteHistory==='object'?state.optionQuoteHistory:(state.optionQuoteHistory={});
      const history=Array.isArray(historyMap[id])?historyMap[id]:(historyMap[id]=[]);
      const sampleKey=[today(),num(state.day),String(state.sessionPhase||''),num(state.dayTicks),num(state.sessionTicks)].join('|');
      const prior=history[history.length-1];
      if(!prior||prior.key!==sampleKey){
        history.push({key:sampleKey,price:mid});
        if(history.length>60)history.splice(0,history.length-60);
      }else prior.price=mid;
      return {
        id,history:history.map(point=>num(point&&point.price)).filter(value=>value>=0),
        stockId:stock.id,ticker:stock.ticker,name:stock.name,sector:stock.sector,
        type,strike:k,expiryDate,daysRemaining:days,spot,iv,baseIv:ivResult.base,eventIvPremium:ivResult.eventRisk.premium,macroIvPremium:ivResult.macroRiskPremium,macroRiskSignals:ivResult.macroRisk.signals,eventSignals:ivResult.eventRisk.signals,daysToEarnings:ivResult.eventRisk.daysToEarnings,dividendYield,nextExDate:dividendInfo.nextExDate||null,nextDividendPerShare:Math.max(0,num(dividendInfo.nextDividendPerShare)),dividendSource:String(dividendInfo.dividendSource||'暂无可用分红记录'),expectedDividendTotal,expectedDividendPv,dividendAdjustedSpot,iv,mid,bid,ask,
        intrinsic:roundCent(intrinsic),timeValue:roundCent(Math.max(0,mid-intrinsic)),
        delta:greeks.delta,gamma:greeks.gamma,thetaPerDay:greeks.thetaPerDay,vega:greeks.vega,
        multiplier:deliverable,spreadRate,
        openInterest:Math.max(0,num(stock.optionMarketParticipants&&(type==='call'
          ?stock.optionMarketParticipants.retailCallContracts+stock.optionMarketParticipants.institutionalCoveredCallContracts
          :stock.optionMarketParticipants.retailPutContracts+stock.optionMarketParticipants.institutionalPutContracts))),
        marketVolume:Math.max(0,num(stock.optionMarketParticipants&&stock.optionMarketParticipants.optionVolumeToday)),
        dealerGammaExposure:num(stock.optionMarketParticipants&&stock.optionMarketParticipants.dealerGammaExposure),
        dealerHedgeShares:num(stock.optionMarketParticipants&&stock.optionMarketParticipants.dealerHedgeShares),
        putCallRatio:num(stock.optionMarketParticipants&&stock.optionMarketParticipants.putCallRatio,1),
        demandIvPremium:ivResult.demandIvPremium,putSkewDemand:ivResult.putSkewDemand,
        tradable:!frozenFn(stock)
      };
    }
    function chain(stockId,expiryDate){
      const stock=findStock(stockId);if(!stock)return [];
      const spot=Math.max(.01,num(stock.price,.01)),step=strikeStep(spot);
      const center=Math.round(spot/step)*step,rows=[];
      for(let i=-5;i<=5;i++){
        const strike=Math.max(step,Math.round((center+i*step)*100)/100);
        rows.push({
          strike,
          call:quote(stockId,'call',strike,expiryDate),
          put:quote(stockId,'put',strike,expiryDate)
        });
      }
      return rows;
    }
    function getPosition(id){return ensure().find(p=>p.id===id)||null;}
    function positionRows(){
      return ensure().map(p=>{
        const stock=findStock(p.stockId);
        if(stock)applySplitAdjustment(p,stock);
        const q=quote(p.stockId,p.type,p.strike,p.expiryDate,p.multiplier);
        const marketPrice=q?q.mid:Math.max(0,num(p.marketPrice));
        const marketValue=marketPrice*num(p.multiplier,CONTRACT_MULTIPLIER)*p.contracts;
        const costBasis=Math.max(0,num(p.costBasis));
        return Object.assign({},p,{
          ticker:stock?stock.ticker:p.ticker,name:stock?stock.name:p.name,
          spot:stock?num(stock.price):num(p.lastUnderlyingPrice),
          marketPrice,marketValue,costBasis,unrealizedPnl:marketValue-costBasis,
          delta:q?q.delta:0,iv:q?q.iv:num(p.iv),eventIvPremium:q?q.eventIvPremium:0,macroIvPremium:q?q.macroIvPremium:0,macroRiskSignals:q?q.macroRiskSignals:[],eventSignals:q?q.eventSignals:[],daysRemaining:q?q.daysRemaining:0
        });
      });
    }
    function portfolioContributions(){
      const rows=positionRows();
      return {
        longValue:rows.reduce((sum,p)=>sum+p.marketValue,0),
        marketValue:rows.reduce((sum,p)=>sum+p.marketValue,0),
        costBasis:rows.reduce((sum,p)=>sum+p.costBasis,0),
        unrealizedPnl:rows.reduce((sum,p)=>sum+p.unrealizedPnl,0),
        openContracts:rows.reduce((sum,p)=>sum+p.contracts,0),
        positions:rows
      };
    }
    function canTrade(stock){
      const session=sessionFn()||{};
      if(state.bankrupt)return '账户已破产，交易权限已冻结。';
      if(!session.trading||session.calendarClosed)return '当前市场休市，期权订单无法成交。';
      if(!session.continuous)return '期权只在正常连续交易时段接受模拟成交。';
      if(num(state.marketHaltTicks)>0||state.marketResumePending)return '全市场暂停撮合期间无法交易期权。';
      if(!stock||frozenFn(stock))return '该股票当前不可交易，无法建立新的期权仓位。';
      if((Number(stock.haltTicks)||0)>0||stock.luldResumePending)return '标的股票临时停牌或正在重新撮合，期权暂不可交易。';
      return '';
    }
    function recordTrade(row){
      state.optionTrades.unshift(Object.assign({
        id:state.nextOptionTradeId++,time:(clockFn()||{}).label||today(),
        date:today()
      },row));
      state.optionTrades=state.optionTrades.slice(0,240);
    }
    function buy(contractId,quantity){
      ensure();
      const p=String(contractId||'').split('|');
      if(p.length!==4&&p.length!==5)return {ok:false,error:'期权合约代码无效。'};
      const stock=findStock(p[0]),type=p[1],strike=Number(p[2]),expiry=p[3],requestedMultiplier=p.length===5?Math.max(.0001,num(p[4],CONTRACT_MULTIPLIER)):CONTRACT_MULTIPLIER;
      const problem=canTrade(stock);if(problem)return {ok:false,error:problem};
      const q=Math.floor(num(quantity));
      if(q<1||q>1000)return {ok:false,error:'合约数量须为 1 至 1,000 张。'};
      const contract=quote(p[0],type,strike,expiry,requestedMultiplier);
      if(!contract||!contract.tradable)return {ok:false,error:'期权合约当前不可报价。'};
      const price=contract.ask,gross=price*contract.multiplier*q,commission=Math.max(0,num(feeFn(gross)));
      if(gross+commission>num(state.cash))return {ok:false,error:'可用现金不足。买入期权需要支付全部权利金和手续费，不提供期权杠杆。'};
      const old=getPosition(contract.id);
      if(old){
        old.contracts+=q;old.costBasis+=gross+commission;
        old.avgPremium=old.costBasis/(old.contracts*num(old.multiplier,contract.multiplier));
        old.marketPrice=contract.mid;old.lastUnderlyingPrice=contract.spot;
      }else{
        state.optionPositions.push({
          id:contract.id,stockId:stock.id,ticker:stock.ticker,name:stock.name,
          type,strike,expiryDate:expiry,multiplier:contract.multiplier,splitRatio:splitRatioFn(stock),
          contracts:q,costBasis:gross+commission,avgPremium:(gross+commission)/(q*contract.multiplier),
          marketPrice:contract.mid,lastUnderlyingPrice:contract.spot,iv:contract.iv,
          openedDate:today(),openedDay:num(state.day,1)
        });
      }
      state.cash-=gross+commission;
      recordTrade({action:'买入开仓',contractId:contract.id,ticker:stock.ticker,name:stock.name,type,strike,expiryDate:expiry,contracts:q,premium:price,multiplier:CONTRACT_MULTIPLIER,notional:gross,commission,total:gross+commission});
      return {ok:true,contract,contracts:q,premium:price,total:gross+commission};
    }
    function close(contractId,quantity){
      ensure();
      const p=getPosition(contractId);if(!p)return {ok:false,error:'没有找到对应的期权持仓。'};
      const stock=findStock(p.stockId);if(stock)applySplitAdjustment(p,stock);
      const problem=canTrade(stock);if(problem)return {ok:false,error:problem};
      const q=Math.floor(num(quantity,p.contracts));
      if(q<1||q>p.contracts)return {ok:false,error:'平仓张数超过当前持仓。'};
      const contract=quote(p.stockId,p.type,p.strike,p.expiryDate,p.multiplier);
      if(!contract)return {ok:false,error:'期权已到期或无法报价。'};
      const price=contract.bid,gross=price*num(p.multiplier,CONTRACT_MULTIPLIER)*q,commission=Math.max(0,num(feeFn(gross)));
      const allocatedCost=p.costBasis*(q/Math.max(1,p.contracts)),net=gross-commission,realized=net-allocatedCost;
      state.cash+=net;
      p.contracts-=q;p.costBasis=Math.max(0,p.costBasis-allocatedCost);
      p.avgPremium=p.contracts>0?p.costBasis/(p.contracts*num(p.multiplier,CONTRACT_MULTIPLIER)):0;
      if(p.contracts<=0)state.optionPositions=state.optionPositions.filter(x=>x.id!==p.id);
      recordTrade({action:'卖出平仓',contractId:p.id,ticker:p.ticker,name:p.name,type:p.type,strike:p.strike,expiryDate:p.expiryDate,contracts:q,premium:price,multiplier:num(p.multiplier,CONTRACT_MULTIPLIER),notional:gross,commission,total:net,realizedPnl:realized});
      return {ok:true,contracts:q,premium:price,proceeds:net,realizedPnl:realized};
    }
    function onTick(){
      ensure();
      const date=today(),session=sessionFn()||{};
      const expired=[];
      state.optionPositions.forEach(p=>{
        const stock=findStock(p.stockId);
        if(stock){applySplitAdjustment(p,stock);p.lastUnderlyingPrice=Math.max(.01,num(stock.price,p.lastUnderlyingPrice));}
        const q=quote(p.stockId,p.type,p.strike,p.expiryDate,p.multiplier);
        if(q){p.marketPrice=q.mid;p.iv=q.iv;}
        const terminated=!!(stock&&stock.corporate&&['acquired','liquidated'].includes(String(stock.corporate.status||'')));
        const due=terminated||date>p.expiryDate||(date===p.expiryDate&&['afterhours','overnight','weekend','holiday'].includes(session.phase));
        if(due)expired.push(p);
      });
      expired.forEach(p=>{
        const stock=findStock(p.stockId),spot=Math.max(.01,num(stock&&stock.price,p.lastUnderlyingPrice));
        const intrinsic=p.type==='call'?Math.max(0,spot-p.strike):Math.max(0,p.strike-spot);
        const payout=roundCent(intrinsic*num(p.multiplier,CONTRACT_MULTIPLIER)*p.contracts);
        const cost=Math.max(0,num(p.costBasis));
        state.cash+=payout;
        recordTrade({action:'到期现金结算',contractId:p.id,ticker:p.ticker,name:p.name,type:p.type,strike:p.strike,expiryDate:p.expiryDate,contracts:p.contracts,premium:intrinsic,multiplier:num(p.multiplier,CONTRACT_MULTIPLIER),notional:payout,commission:0,total:payout,realizedPnl:payout-cost,settlementSpot:spot});
        state.optionPositions=state.optionPositions.filter(x=>x.id!==p.id);
      });
      return {marked:state.optionPositions.length,expired:expired.length};
    }
    function selfTest(){
      const c=blackScholes(100,100,30/365,.04,.25,'call',0);
      const p=blackScholes(100,100,30/365,.04,.25,'put',0);
      const parity=Math.abs((c.price-p.price)-(100-100*Math.exp(-.04*30/365)))<.02;
      const callIntrinsic=blackScholes(120,100,.0001,.04,.25,'call',0).price>19.9;
      const putIntrinsic=blackScholes(80,100,.0001,.04,.25,'put',0).price>19.9;
      const noNegativeGreeks=Number.isFinite(c.delta+c.gamma+c.thetaPerDay+c.vega)&&c.delta>0&&c.delta<1&&c.gamma>0&&c.vega>0;
      const quietRisk=macroVolatilityRisk({economy:{creditSpread:.9,bankStress:7,marketConfidence:65},macroMarket:{instruments:{MM_VIX:{price:17,change:0}}}});
      const stressedRisk=macroVolatilityRisk({economy:{creditSpread:4.5,bankStress:80,marketConfidence:15},globalCrisis:{active:{severity:.9}},macroMarket:{instruments:{MM_VIX:{price:65,change:28}}}});
      const macroVolatilityFeedback=stressedRisk.premium>quietRisk.premium&&stressedRisk.signals.length>=3;
      const noDividendCall=blackScholes(100,100,90/365,.04,.25,'call',0),withDividendCall=blackScholes(100,100,90/365,.04,.25,'call',.04);
      const noDividendPut=blackScholes(100,100,90/365,.04,.25,'put',0),withDividendPut=blackScholes(100,100,90/365,.04,.25,'put',.04);
      const dividendYieldFeedback=withDividendCall.price<noDividendCall.price&&withDividendPut.price>noDividendPut.price;
      const testExDate=new Date(today()+'T00:00:00Z');testExDate.setUTCDate(testExDate.getUTCDate()+30);
      const discountedDividend=discountedCashDividendPv([{date:isoDate(testExDate),perShare:1}],.04,today());
      const discreteDividendDiscount=discountedDividend>0&&discountedDividend<1;
      return {ok:parity&&callIntrinsic&&putIntrinsic&&noNegativeGreeks&&macroVolatilityFeedback&&dividendYieldFeedback&&discreteDividendDiscount,checks:{putCallParity:parity,callIntrinsicAtExpiry:callIntrinsic,putIntrinsicAtExpiry:putIntrinsic,finiteGreeks:noNegativeGreeks,macroVolatilityFeedback,dividendYieldFeedback,discreteDividendDiscount}};
    }
    return {version:VERSION,ensure,stocks,expirations:getExpirations,quote,chain,positionRows,portfolioContributions,buy,close,onTick,selfTest};
  }
  return {VERSION,CONTRACT_MULTIPLIER,createAdapter,blackScholes,normalCdf};
});