/* Macro Market Core — integration-first prototype.
 * Reads the host simulator's canonical state (s.economy, s.index, s.stocks,
 * s.sectorCapitalRotation) and never applies a second equity-market shock.
 * UMD: browser global MacroMarketCore, CommonJS module.exports for tests.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.MacroMarketCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const VERSION=2;
  const participantEngine=()=>typeof root!=='undefined'&&root.CrossAssetMarketParticipants?root.CrossAssetMarketParticipants:null;
  const DEFAULT_ECONOMY={policyRate:4.25,targetInflation:2,inflation:2.4,gdpGrowth:2.1,unemployment:5.2,creditSpread:.9,bankStress:7,marketConfidence:65,supplyChainPressure:12,energyPriceIndex:100,publicDebtRatio:98,cycle:'moderate'};
  const KNOWN_SECTOR_TICKERS={'科技':'TECH','半导体':'CHIP','金融':'FIN','能源':'ENRG','工业':'IND','汽车':'AUTO','医疗':'HLTH','消费':'CONS','零售':'RTL','电商':'ECOM','建筑':'BUILD','交通':'TRANS','农业':'AGRI','水务':'WATER','传媒':'MEDIA','房地产':'REIT','材料':'MAT','公用事业':'UTIL'};
  function sectorTicker(sector){
    const value=String(sector||'未分类'),known=KNOWN_SECTOR_TICKERS[value];
    if(known)return 'SEC-'+known;
    let hash=2166136261;
    for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619);}
    return 'SEC-'+(hash>>>0).toString(36).toUpperCase().padStart(6,'0').slice(-6);
  }
  const BASE_ASSET_CATALOG_VERSION=2;
  const BASE_ASSETS=[
    {id:'MM_INDEX',ticker:'MKT',name:'全市场宽基 ETF',kind:'宽基指数',class:'equity-index',seed:100,tradable:true,spreadBps:7},
    {id:'MM_VIX',ticker:'VIX',name:'市场波动率指数',kind:'波动率指标',class:'volatility-index',seed:19,tradable:false,spreadBps:0},
    {id:'MM_VOL_ETP',ticker:'VOL',name:'波动率 ETP（模拟）',kind:'波动率工具',class:'volatility-etp',seed:100,tradable:true,spreadBps:38},
    {id:'MM_TBILL',ticker:'TBIL',name:'短期国债 ETF',kind:'国债 ETF',class:'bond',maturity:'3M',duration:.24,convexity:.1,seed:100,tradable:true,spreadBps:4},
    {id:'MM_UST10',ticker:'UST10',name:'10 年期国债 ETF',kind:'国债 ETF',class:'bond',maturity:'10Y',duration:8.2,convexity:75,seed:100,tradable:true,spreadBps:6},
    {id:'MM_UST20',ticker:'UST20',name:'长期国债 ETF',kind:'国债 ETF',class:'bond',maturity:'20Y',duration:14.1,convexity:225,seed:100,tradable:true,spreadBps:8},
    {id:'MM_CRYPTO_BTC',ticker:'BTC',name:'比特币',kind:'加密货币',class:'crypto-spot',listedFrom:'2009-01-03',seed:314,annualVolatility:.72,dailyLiquidityUsd:4000000000,tradable:true,spreadBps:28,precision:6},
    {id:'MM_CRYPTO_LTC',ticker:'LTC',name:'莱特币',kind:'加密货币',class:'crypto-spot',listedFrom:'2011-10-13',seed:2.25,annualVolatility:1.02,dailyLiquidityUsd:180000000,tradable:true,spreadBps:55,precision:6},
    {id:'MM_CRYPTO_XRP',ticker:'XRP',name:'XRP',kind:'加密货币',class:'crypto-spot',listedFrom:'2013-01-01',seed:.024,annualVolatility:1.15,dailyLiquidityUsd:850000000,tradable:true,spreadBps:65,precision:8},
    {id:'MM_CRYPTO_DOGE',ticker:'DOGE',name:'狗狗币',kind:'加密货币',class:'crypto-spot',listedFrom:'2013-12-06',seed:.00018,annualVolatility:1.45,dailyLiquidityUsd:450000000,tradable:true,spreadBps:95,precision:8},
    {id:'MM_CRYPTO_ETH',ticker:'ETH',name:'以太坊',kind:'加密货币',class:'crypto-spot',listedFrom:'2015-08-07',seed:2.8,annualVolatility:1.05,dailyLiquidityUsd:2600000000,tradable:true,spreadBps:38,precision:6},
    {id:'MM_CRYPTO_BCH',ticker:'BCH',name:'比特币现金',kind:'加密货币',class:'crypto-spot',listedFrom:'2017-08-01',seed:280,annualVolatility:1.15,dailyLiquidityUsd:120000000,tradable:true,spreadBps:60,precision:6},
    {id:'MM_CRYPTO_ADA',ticker:'ADA',name:'Cardano',kind:'加密货币',class:'crypto-spot',listedFrom:'2017-10-01',seed:.025,annualVolatility:1.25,dailyLiquidityUsd:160000000,tradable:true,spreadBps:70,precision:8},
    {id:'MM_CRYPTO_BNB',ticker:'BNB',name:'币安币',kind:'加密货币',class:'crypto-spot',listedFrom:'2017-07-14',seed:.15,annualVolatility:1.12,dailyLiquidityUsd:900000000,tradable:true,spreadBps:55,precision:6},
    {id:'MM_CRYPTO_SOL',ticker:'SOL',name:'Solana',kind:'加密货币',class:'crypto-spot',listedFrom:'2020-04-10',seed:.72,annualVolatility:1.35,dailyLiquidityUsd:700000000,tradable:true,spreadBps:75,precision:6}
  ];
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(n))?Number(n):0));
  const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
  const safeMap=v=>v&&typeof v==='object'?v:{};
  const sectorToken=sector=>'S'+Array.from(String(sector||'未分类')).map(ch=>ch.codePointAt(0).toString(16)).join('_');
  const log=(v)=>Math.log(Math.max(1e-9,Number(v)||1));
  const expReturn=(sum)=>Math.exp(clamp(sum,-4.6,4.0));
  function createAdapter(options){
    const opt=options||{},state=opt.state||{};
    const feeFn=typeof opt.fee==='function'?opt.fee:(gross=>Math.max(.01,Math.abs(gross)*.0005));
    const clockFn=typeof opt.clock==='function'?opt.clock:(()=>({label:String(state.simDate||state.day||''),date:String(state.simDate||'')}));
    const sessionFn=typeof opt.marketSession==='function'?opt.marketSession:(()=>({phase:state.sessionPhase||'regular',trading:(state.sessionPhase||'regular')==='regular',continuous:(state.sessionPhase||'regular')==='regular'}));
    const clampFn=typeof opt.clamp==='function'?opt.clamp:clamp;
    const frozenFn=typeof opt.isPriceFrozen==='function'?opt.isPriceFrozen:(x=>['restructuring','liquidated','acquired'].includes(String(x&&x.corporate&&x.corporate.status||'')));
    function isActiveConstituent(x){try{return !!x&&!!x.sector&&!frozenFn(x);}catch(_){return !!x&&!!x.sector;}}
    function econ(){
      if(!state.economy||typeof state.economy!=='object')state.economy=Object.assign({},DEFAULT_ECONOMY);
      return state.economy;
    }
    function macro(){
      if(!state.macroMarket||typeof state.macroMarket!=='object'||Number(state.macroMarket.version)!==VERSION){
        const old=state.macroMarket&&typeof state.macroMarket==='object'?state.macroMarket:{};
        state.macroMarket=Object.assign({version:VERSION,instruments:{},stockMarks:{},marketReturns:[],intradayReturns:[],overnightReturns:[],lastMarketDay:null,lastTickKey:null,lastIndexMark:null,lastVix:19,lastYields:null,lastCloseDay:0,turnover:0,realizedVol:19,universeSyncKey:'',eventShocks:[],cryptoEventShocks:[],lastCryptoTimestamp:null,lastCryptoIndex:null,lastCryptoRealYield:null,lastCryptoNQMark:null,lastCryptoVixMark:null,lastCryptoEnergyIndex:null,lastCryptoIndustrialIndex:null,lastCryptoSectorMarks:{}},old,{version:VERSION});
      }
      const m=state.macroMarket;
      m.instruments=safeMap(m.instruments);m.stockMarks=safeMap(m.stockMarks);
      if(!Array.isArray(m.marketReturns))m.marketReturns=[];
      if(!Array.isArray(m.intradayReturns))m.intradayReturns=[];
      if(!Array.isArray(m.overnightReturns))m.overnightReturns=[];
      if(!Array.isArray(m.eventShocks))m.eventShocks=[];
      if(!Array.isArray(m.cryptoEventShocks))m.cryptoEventShocks=[];
      m.lastCryptoSectorMarks=safeMap(m.lastCryptoSectorMarks);
      if(m.lastMarketDay===undefined)m.lastMarketDay=null;
      if(typeof m.universeSyncKey!=='string')m.universeSyncKey='';
      return m;
    }
    function sectorNames(){
      const names=new Set();
      (Array.isArray(state.stocks)?state.stocks:[]).forEach(x=>{if(isActiveConstituent(x))names.add(String(x.sector));});
      return Array.from(names).sort((a,b)=>a.localeCompare(b,'zh-CN'));
    }
    function dateIsoFromOrdinal(ordinal){
      return new Date(Math.round(Number(ordinal))*86400000).toISOString().slice(0,10);
    }
    function dateOrdinal(value){
      const match=String(value||'').match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
      if(!match)return NaN;
      const time=Date.UTC(Number(match[1]),Number(match[2])-1,Number(match[3]));
      return Number.isFinite(time)?time/86400000:NaN;
    }
    function dateRange(startDate,endDate){
      const start=dateOrdinal(startDate),end=dateOrdinal(endDate),out=[];
      if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return out;
      for(let day=start;day<=end;day++)out.push(dateIsoFromOrdinal(day));
      return out;
    }
    function simulatedCloseDatesFor(a,count){
      const saved=Array.isArray(state.simulatedDayDates)?state.simulatedDayDates:[];
      const size=Math.max(0,Math.floor(num(count)));
      return size?saved.slice(-size):[];
    }
    function legacyCryptoBootstrapCount(meta,createdDate){
      const listed=String(meta.listedFrom||'2015-01-01');
      const baseDate=listed>'2015-01-01'?listed:'2015-01-01';
      const start=dateOrdinal(baseDate),end=dateOrdinal(createdDate);
      if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return 1;
      const days=Math.min(12000,Math.floor(end-start));
      return 1+Math.floor(days/30)+(days%30?1:0);
    }
    function bootstrapCryptoPrice(meta,asOfDate){
      const currentDate=String(asOfDate||(clockFn()||{}).date||'');
      const listed=String(meta.listedFrom||'2015-01-01');
      const baseDate=listed>'2015-01-01'?listed:'2015-01-01';
      if(!currentDate||currentDate<=baseDate)return {price:num(meta.seed),history:[num(meta.seed)],historyDates:[baseDate]};
      const start=Date.parse(baseDate+'T00:00:00Z'),end=Date.parse(currentDate+'T00:00:00Z');
      if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return {price:num(meta.seed),history:[num(meta.seed)],historyDates:[baseDate]};
      const days=Math.min(12000,Math.floor((end-start)/86400000));
      let seed=2166136261;
      const token=String(meta.ticker||meta.id||'CRYPTO');
      for(let i=0;i<token.length;i++){seed^=token.charCodeAt(i);seed=Math.imul(seed,16777619);}
      let spare=null;
      const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed+.5)/4294967296;};
      const normal=()=>{
        if(spare!==null){const value=spare;spare=null;return value;}
        const u=Math.max(1e-12,random()),v=random(),r=Math.sqrt(-2*Math.log(u)),theta=2*Math.PI*v;
        spare=r*Math.sin(theta);return r*Math.cos(theta);
      };
      const annualVol=clamp(num(meta.annualVolatility,.9),.25,1.8),dailySigma=annualVol/Math.sqrt(365);
      const dailyDrift=(.06-.5*annualVol*annualVol)/365;
      let price=Math.max(1e-10,num(meta.seed)),history=[price],historyDates=[baseDate];
      for(let day=1;day<=days;day++){
        const logReturn=clamp(dailyDrift+dailySigma*normal(),-.85,.85);
        price=Math.max(1e-10,price*Math.exp(logReturn));
        history.push(price);
        historyDates.push(dateIsoFromOrdinal(start/86400000+day));
      }
      if(history.length>12001){history.splice(0,history.length-12001);historyDates.splice(0,historyDates.length-12001);}
      return {price,history,historyDates};
    }
    function migrateInstrumentHistory(a,meta){
      if(!a||!Array.isArray(a.history))return;
      if(Array.isArray(a.historyDates)&&a.historyDates.length===a.history.length&&a.historyDates.every(Boolean))return;
      const clockState=clockFn()||{},clockDate=String(a.class==='crypto-spot'?clockState.date:(clockState.tradeDate||clockState.date)||'2015-01-01');
      const createdDay=Math.max(1,Math.floor(num(a.createdAtDay,1)));
      const savedDates=Array.isArray(state.simulatedDayDates)?state.simulatedDayDates:[];
      const createdDate=String(a.createdAtDate||savedDates[createdDay-1]||'2015-01-01');
      if(a.class==='crypto-spot'){
        const bootstrapCount=legacyCryptoBootstrapCount(meta,createdDate);
        const rebuilt=bootstrapCryptoPrice(meta,createdDate);
        const tail=a.history.slice(Math.min(bootstrapCount,a.history.length));
        const tailDates=dateRange(createdDate,clockDate).slice(-tail.length);
        const points=new Map();
        rebuilt.history.forEach((value,index)=>points.set(rebuilt.historyDates[index],value));
        tail.forEach((value,index)=>{
          const date=tailDates[index];
          if(date)points.set(date,Number(value));
        });
        if(!points.size){points.set(createdDate,Number(a.price)||num(meta.seed));}
        const ordered=[...points.entries()].sort((x,y)=>x[0].localeCompare(y[0])).slice(-12001);
        a.historyDates=ordered.map(row=>row[0]);
        a.history=ordered.map(row=>row[1]);
        if(a.history.length)a.history[a.history.length-1]=Number(a.price)||a.history[a.history.length-1];
        a.lastCryptoHistoryDate=a.historyDates[a.historyDates.length-1]||a.lastCryptoHistoryDate||'';
      }else{
        const closeDates=simulatedCloseDatesFor(a,a.history.length-1);
        const firstDate=String(a.createdAtDate||closeDates[0]||clockDate);
        a.historyDates=[firstDate,...closeDates];
        if(a.historyDates.length>a.history.length)a.historyDates=a.historyDates.slice(0,a.history.length);
        while(a.historyDates.length<a.history.length)a.historyDates.unshift('');
      }
      a.historyDates=a.historyDates.slice(-a.history.length);
    }
    function createInstrument(meta){
      const m=macro(),old=m.instruments[meta.id],clockState=clockFn()||{},currentDate=String(meta.class==='crypto-spot'?clockState.date:(clockState.tradeDate||clockState.date)||'2015-01-01');
      if(old&&typeof old==='object'){
        Object.assign(old,meta);
        if(!(num(old.price)>0))old.price=meta.seed;
        if(!Array.isArray(old.history))old.history=[old.price];
        if(!Number.isFinite(Number(old.prevClose)))old.prevClose=old.price;
        if(!Number.isFinite(Number(old.createdAtDay)))old.createdAtDay=num(state.day,1);
        if(!old.createdAtDate){
          const savedDates=Array.isArray(state.simulatedDayDates)?state.simulatedDayDates:[];
          old.createdAtDate=String(savedDates[Math.max(0,Math.floor(num(old.createdAtDay,1))-1)]||'2015-01-01');
        }
        migrateInstrumentHistory(old,meta);
        return old;
      }
      const bootstrap=meta.class==='crypto-spot'?bootstrapCryptoPrice(meta,currentDate):{price:meta.seed,history:[meta.seed],historyDates:[currentDate]};
      const price=bootstrap.price;
      const item=Object.assign({},meta,{price,prev:price,prevClose:price,change:0,history:bootstrap.history.slice(),historyDates:bootstrap.historyDates.slice(),lastReturn:0,createdAtDay:num(state.day,1),createdAtDate:currentDate});
      if(meta.class==='crypto-spot')item.lastCryptoHistoryDate=item.historyDates[item.historyDates.length-1]||currentDate;
      m.instruments[meta.id]=item;
      return item;
    }
    function ensureSectorInstrument(sector){
      const id='MM_SECTOR_'+sectorToken(sector);
      return createInstrument({id,ticker:sectorTicker(sector),name:sector+' 行业 ETF',kind:'行业指数',class:'sector-etf',sector,seed:100,tradable:true,spreadBps:12});
    }
    function isListed(a){
      if(!a)return false;
      if(a.class!=='crypto-spot'||!a.listedFrom)return true;
      const date=String((clockFn()||{}).date||'');
      return !date||date>=String(a.listedFrom);
    }
    function ensure(){
      econ();
      const m=macro(),stocks=Array.isArray(state.stocks)?state.stocks:[];
      const syncKey=[stocks.length,num(state.marketUniverseVersion,0),BASE_ASSETS.length,BASE_ASSET_CATALOG_VERSION].join('|');
      if(m.universeSyncKey!==syncKey){
        BASE_ASSETS.forEach(createInstrument);
        sectorNames().forEach(ensureSectorInstrument);
        stocks.forEach(x=>{
          if(!x||x.id===undefined)return;
          const id=String(x.id),price=Math.max(.01,num(x.price,.01));
          if(!Number.isFinite(Number(m.stockMarks[id])))m.stockMarks[id]=price;
        });
        m.universeSyncKey=syncKey;
      }
      if(m.historyDateMigrationVersion!==1){
        const savedDates=Array.isArray(state.simulatedDayDates)?state.simulatedDayDates:[];
        const clockState=clockFn()||{},today=String(clockState.tradeDate||clockState.date||'2015-01-01');
        Object.values(m.instruments).forEach(a=>{
          if(!a||!Array.isArray(a.history))return;
          if(!Number.isFinite(Number(a.createdAtDay)))a.createdAtDay=num(state.day,1);
          if(!a.createdAtDate){
            const index=Math.max(0,Math.floor(num(a.createdAtDay,1))-1);
            a.createdAtDate=String(savedDates[index]||today);
          }
          const meta=BASE_ASSETS.find(item=>item.id===a.id)||a;
          migrateInstrumentHistory(a,meta);
        });
        m.historyDateMigrationVersion=1;
      }
      const currentIndex=Math.max(.01,num(state.index,1000));
      if(!Number.isFinite(Number(m.lastIndexMark))||Number(m.lastIndexMark)<=0)m.lastIndexMark=currentIndex;
      if(!Number.isFinite(Number(m.lastVix))||m.lastVix<=0)m.lastVix=19;
      if(!m.lastYields)m.lastYields=yieldCurve();
      return m;
    }
    function eventShockTotals(){
      // Historical event risk is a temporary premium on top of the canonical macro state.
      // Read directly from state.macroMarket to avoid re-entering macro()->yieldCurve().
      const list=state.macroMarket&&Array.isArray(state.macroMarket.eventShocks)?state.macroMarket.eventShocks:[];
      const totals={vixPoints:0,yieldsBps:{'3M':0,'1Y':0,'2Y':0,'5Y':0,'10Y':0}};
      list.forEach(shock=>{
        const intensity=clamp(num(shock&&shock.intensity,1),0,1.5);
        if(!intensity)return;
        totals.vixPoints+=num(shock.vixPoints)*intensity;
        Object.keys(totals.yieldsBps).forEach(key=>{
          totals.yieldsBps[key]+=num(shock.yieldsBps&&shock.yieldsBps[key])*intensity;
        });
      });
      totals.vixPoints=clamp(totals.vixPoints,-25,55);
      Object.keys(totals.yieldsBps).forEach(key=>totals.yieldsBps[key]=clamp(totals.yieldsBps[key],-65,65));
      return totals;
    }
    function decayEventShocks(m){
      const target=m||macro();
      if(!Array.isArray(target.eventShocks))target.eventShocks=[];
      target.eventShocks.forEach(shock=>{
        const decay=clamp(num(shock.decayPerTick,.999),.90,.9999999);
        shock.intensity=clamp(num(shock.intensity,1)*decay,0,1.5);
        shock.ticksElapsed=Math.max(0,num(shock.ticksElapsed))+1;
      });
      target.eventShocks=target.eventShocks.filter(shock=>num(shock.intensity)>0.006);
    }
    function yieldCurve(){
      const e=econ(),policy=clamp(num(e.policyRate,4.25),0,20);
      const inflation=num(e.inflation,2.4),targetInflation=num(e.targetInflation,2),growth=num(e.gdpGrowth,2.1);
      const inflationGap=clamp(inflation-targetInflation,-4,10);
      const growthGap=clamp(growth-2,-10,10);
      const confidenceGap=clamp((55-num(e.marketConfidence,65))/55,0,1.5);
      const fiscalPremium=clamp((num(e.publicDebtRatio,98)-80)*.004,0,.65);
      const expectedEasing=clamp(Math.max(0,2-growth)*.10+Math.max(0,targetInflation-inflation)*.06+Math.max(0,num(e.unemployment,5.2)-5)*.045,0,1.35);
      const term=(base,inf,growthSensitivity,years)=>Math.max(.01,policy+base+inflationGap*inf+growthGap*growthSensitivity+fiscalPremium-expectedEasing*(years/10)-confidenceGap*.10*(years/10));
      const curve=[
        {key:'3M',label:'3个月',yield:Math.max(.01,policy-.12+inflationGap*.035)},
        {key:'1Y',label:'1年',yield:term(.04,.07,.015,1)},
        {key:'2Y',label:'2年',yield:term(.14,.11,.025,2)},
        {key:'5Y',label:'5年',yield:term(.34,.17,.045,5)},
        {key:'10Y',label:'10年',yield:term(.53,.22,.065,10)}
      ];
      const shock=eventShockTotals();
      curve.forEach(point=>{
        // yieldsBps is measured in basis points; yieldCurve values are percentage points.
        point.yield=clamp(point.yield+(num(shock.yieldsBps[point.key])/100),.01,25);
      });
      return curve;
    }
    function curveValue(curve,key){const x=curve.find(v=>v.key===key);return x?num(x.yield):num(econ().policyRate);}
    function riskTransmission(){
      const existing=state.macroMarket;
      if(!existing||Number(existing.version)!==VERSION||!existing.instruments||!existing.instruments.MM_VIX)ensure();
      const m=macro(),vix=num(m.instruments.MM_VIX&&m.instruments.MM_VIX.price,19);
      const futures=state.futuresMarket&&state.futuresMarket.instruments||{};
      const esChange=num(futures.ES&&futures.ES.change),nqChange=num(futures.NQ&&futures.NQ.change);
      const btc=m.instruments.MM_CRYPTO_BTC,btcChange=num(btc&&btc.change);
      const futuresFear=clamp(Math.max(0,-(.55*esChange+.45*nqChange)-1)*.022,0,.34);
      const cryptoFear=clamp(Math.max(0,-btcChange-4)*.009,0,.25);
      const fear=clamp((vix-20)/32+futuresFear+cryptoFear,0,1.25);
      return {vix,fear,futuresFear,cryptoFear,futuresIndexChange:.55*esChange+.45*nqChange,bitcoinDailyChange:btcChange,riskAppetiteSignal:-fear,
        marketIndexDrift:clamp(-fear*.0000035,-.0000044,0),
        volatilityMultiplier:clamp(1+fear*.24,1,1.30),
        spreadMultiplier:clamp(1+fear*.45,1,1.48),
        depthMultiplier:clamp(1-fear*.22,.72,1),
        institutionalRiskBudgetMultiplier:clamp(1-fear*.20,.74,1)};
    }
    function sectorWeights(stocks,sector,marks){
      const members=stocks.filter(x=>x&&String(x.sector||'')===sector&&num(x.price)>0);
      if(!members.length)return [];
      const rows=members.map(x=>{
        const prev=Math.max(.01,num(marks[String(x.id)],num(x.price,.01)));
        const shares=Math.max(1,num(x.sharesOutstanding,num(x.freeFloatShares,1)));
        return {x,prev,weight:Math.max(1,prev*shares)};
      });
      const total=rows.reduce((a,b)=>a+b.weight,0);
      return rows.map(r=>({x:r.x,prev:r.prev,weight:r.weight/Math.max(1,total)}));
    }
    function marketStress(){
      const e=econ(),crisis=state.globalCrisis&&state.globalCrisis.active;
      const crisisPhaseWeight=crisis
        ?({acute:1,recession:0.72,stabilization:0.28,recovery:0.10}[String(crisis.phase||'')]??0.55)
        :0;
      const crisisStress=crisis?num(crisis.severity)*9*crisisPhaseWeight:0;
      const energyStress=Math.max(0,num(e.energyPriceIndex,100)-100)*.018;
      const foodStress=Math.max(0,num(e.foodPriceIndex,100)-100)*.012;
      return clamp(Math.max(0,45-num(e.marketConfidence,65))*.30+
        Math.max(0,num(e.creditSpread,.9)-.8)*2.0+
        num(e.bankStress,7)*.10+
        Math.max(0,num(e.supplyChainPressure,12)-12)*.07+
        energyStress+foodStress+crisisStress,0,55);
    }
    function isInstrumentTradableNow(a,sessionValue){
      if(!a||!a.tradable)return false;
      if(a.class==='crypto-spot')return true;
      const session=sessionValue||sessionFn()||{};
      return session.trading!==false&&session.continuous!==false;
    }
    function quote(id){
      ensure();const a=macro().instruments[id];if(!a)return null;
      const e=econ(),stress=1+Math.max(0,35-num(e.marketConfidence,65))*.012+num(e.bankStress,7)*.002;
      const risk=riskTransmission();
      let liquidityFactor=1;
      const session=sessionFn()||{};
      if(a.class==='crypto-spot'){
        const date=String((clockFn()||{}).date||''),weekday=new Date(date+'T00:00:00Z').getUTCDay();
        if(weekday===0||weekday===6)liquidityFactor*=1.28;
        if(num(a.dailyLiquidityUsd)>0)liquidityFactor*=clamp(Math.pow(250000000/num(a.dailyLiquidityUsd),.09),.82,1.35);
      }else if(session.phase==='overnight')liquidityFactor*=2.15;
      else if(session.extended)liquidityFactor*=1.35;
      const bps=num(a.spreadBps,10)*stress*risk.spreadMultiplier*liquidityFactor,half=num(a.price)*bps/20000;
      if(!isListed(a))return null;
      return {id:a.id,ticker:a.ticker,name:a.name,price:num(a.price),bid:Math.max(a.class==='crypto-spot'?1e-10:.0001,num(a.price)-half),ask:num(a.price)+half,spreadBps:bps,tradable:isInstrumentTradableNow(a,session),kind:a.kind,class:a.class,precision:num(a.precision,2)};
    }
    function updateVix(indexReturn,isNewDay){
      const m=macro();
      if(Number.isFinite(indexReturn)){
        const sample=log(1+indexReturn);
        const target=isNewDay?m.overnightReturns:m.intradayReturns;
        target.push(sample);
        const max=isNewDay?20:273*5;if(target.length>max)target.splice(0,target.length-max);
      }
      const intraday=m.intradayReturns.slice(-273*5),gaps=m.overnightReturns.slice(-20);
      let intradayVariance=0,gapVariance=0;
      if(intraday.length>12){
        const mean=intraday.reduce((a,b)=>a+b,0)/intraday.length;
        intradayVariance=intraday.reduce((a,b)=>a+(b-mean)*(b-mean),0)/Math.max(1,intraday.length-1);
      }
      if(gaps.length)gapVariance=gaps.reduce((a,b)=>a+b*b,0)/gaps.length;
      const annualVariance=intradayVariance*252*273+gapVariance*252;
      const realized=(intraday.length>12||gaps.length)?clamp(Math.sqrt(Math.max(0,annualVariance))*100,5,140):clamp(num(m.realizedVol,19),5,140);
      m.realizedVol=realized;
      const eventRisk=eventShockTotals();
      const target=clamp(10+realized*.62+marketStress()+eventRisk.vixPoints,8,90);
      const vix=clamp(num(m.lastVix,19)*.92+target*.08,8,90);
      const item=m.instruments.MM_VIX,participant=participantEngine(),vixFlow=participant?participant.apply(state,item,indexReturn||0,'macro'):null;
      item.prev=item.price;item.price=clamp(vix+(vixFlow?vixFlow.returnImpulse*1000:0),8,90);item.participantFlow=vixFlow?vixFlow.flow:0;item.participantOpenInterest=vixFlow?vixFlow.openInterest:0;item.change=(item.price/Math.max(.01,num(item.prevClose,item.price))-1)*100;item.lastReturn=item.price/Math.max(.01,item.prev)-1;
      m.lastVix=vix;
      return vix;
    }
    function updateBondAssets(curve){
      const m=macro();
      const mapping={MM_TBILL:{yield:curveValue(curve,'3M'),duration:.24,convexity:.1},
        MM_UST10:{yield:curveValue(curve,'10Y'),duration:8.2,convexity:75},
        MM_UST20:{yield:curveValue(curve,'10Y')+.13,duration:14.1,convexity:225}};
      Object.keys(mapping).forEach(id=>{
        const a=m.instruments[id],spec=mapping[id],yieldKey=id==='MM_TBILL'?'3M':'10Y',yieldOffset=id==='MM_UST20'?0.13:0,prevYield=num(m.lastYields&&m.lastYields[yieldKey],spec.yield-yieldOffset)+yieldOffset;
        const deltaYield=(spec.yield-prevYield)/100;
        const convexity=.5*spec.convexity*deltaYield*deltaYield;
        const annualCarry=Math.max(0,spec.yield)/100/(252*273);
        const logReturn=clamp(-spec.duration*deltaYield+convexity+annualCarry,-.20,.20);
        const participant=participantEngine(),bondFlow=participant?participant.apply(state,a,logReturn,'macro'):null;a.prev=a.price;a.price=Math.max(.01,a.price*Math.exp(clamp(logReturn+(bondFlow?bondFlow.returnImpulse:0),-.20,.20)));a.lastReturn=a.price/Math.max(.01,a.prev)-1;a.participantFlow=bondFlow?bondFlow.flow:0;a.participantOpenInterest=bondFlow?bondFlow.openInterest:0;a.change=(a.price/Math.max(.01,num(a.prevClose,a.price))-1)*100;
      });
    }
    function ensureIntradaySessionStorage(a){
      if(!a)return [];
      if(!Array.isArray(a.intradaySessions))a.intradaySessions=[];
      if(a.intradaySessionsVersion!==1){
        const legacy=[];
        if(Array.isArray(a.lastSessionHistory)&&a.lastSessionHistory.length){
          const date=String(a.lastSessionHistoryDate||'');
          if(date)legacy.push({date,prices:a.lastSessionHistory.map(Number).filter(v=>v>0),complete:true,current:false});
        }
        if(Array.isArray(a.intradayHistory)&&a.intradayHistory.length){
          const date=String(a.intradayHistoryDate||'');
          if(date)legacy.push({date,prices:a.intradayHistory.map(Number).filter(v=>v>0),complete:false,current:true});
        }
        legacy.forEach(item=>{
          if(!item.prices.length)return;
          const existing=a.intradaySessions.findIndex(v=>v&&String(v.date)===item.date);
          if(existing>=0)a.intradaySessions[existing]=item;
          else a.intradaySessions.push(item);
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
    function onMarketTick(){
      const m=ensure(),session=sessionFn()||{};
      if(session.trading===false)return {skipped:'non-trading-session'};
      if(num(state.marketHaltTicks)>0||state.marketResumePending)return {skipped:'market-halt'};
      if(session.phase&&!['regular','continuous','opening-auction','closing-auction','premarket','afterhours','overnight'].includes(session.phase))return {skipped:'non-tradable-session'};
      const key=[num(state.day,1),num(state.calendarDay,0),String(state.sessionPhase||session.phase||'regular'),num(state.dayTicks,0),num(state.sessionTicks,0)].join('|');
      if(m.lastTickKey===key)return {skipped:'duplicate-tick'};
      m.lastTickKey=key;
      const indexNow=Math.max(.01,num(state.index,1000)),indexPrev=Math.max(.01,num(m.lastIndexMark,indexNow));
      const indexReturn=indexNow/indexPrev-1;
      const currentDay=num(state.day,1),isNewDay=m.lastMarketDay!==null&&num(m.lastMarketDay,currentDay)!==currentDay;
      const broad=m.instruments.MM_INDEX;
      const participant=participantEngine(),broadFlow=participant?participant.apply(state,broad,indexReturn,'macro'):null;const broadReturn=clamp(indexReturn+(broadFlow?broadFlow.returnImpulse:0),-.20,.20);broad.prev=broad.price;broad.price=Math.max(.01,broad.price*(1+broadReturn));broad.lastReturn=broadReturn;broad.participantFlow=broadFlow?broadFlow.flow:0;broad.participantOpenInterest=broadFlow?broadFlow.openInterest:0;broad.change=(broad.price/Math.max(.01,broad.prevClose)-1)*100;
      const stocks=Array.isArray(state.stocks)?state.stocks:[];
      const grouped=Object.create(null);
      Object.values(m.instruments).forEach(a=>{if(a&&a.class==='sector-etf')a.tradable=false;});
      stocks.forEach(x=>{
        if(!x||x.id===undefined||!isActiveConstituent(x)||num(x.price)<=0)return;
        const id=String(x.id),price=Math.max(.01,num(x.price)),prev=Math.max(.01,num(m.stockMarks[id],price));
        (grouped[String(x.sector)]||(grouped[String(x.sector)]=[])).push({x,prev,price});
      });
      Object.keys(grouped).forEach(sector=>{
        const a=ensureSectorInstrument(sector);a.tradable=true;
        const rows=grouped[sector].map(r=>({prev:r.prev,price:r.price,weight:Math.max(1,r.prev*Math.max(1,num(r.x.freeFloatShares,num(r.x.sharesOutstanding,1))))}));
        const total=rows.reduce((sum,r)=>sum+r.weight,0);
        const ret=rows.reduce((sum,r)=>sum+(r.weight/Math.max(1,total))*(r.price/r.prev-1),0);
        const participant=participantEngine(),flow=participant?participant.apply(state,a,ret,'macro'):null;const adjusted=clamp(ret+(flow?flow.returnImpulse:0),-.20,.20);a.prev=a.price;a.price=Math.max(.01,a.price*(1+adjusted));a.lastReturn=adjusted;a.participantFlow=flow?flow.flow:0;a.participantOpenInterest=flow?flow.openInterest:0;a.change=(a.price/Math.max(.01,a.prevClose)-1)*100;
      });
      stocks.forEach(x=>{if(x&&x.id!==undefined&&num(x.price)>0)m.stockMarks[String(x.id)]=Math.max(.01,num(x.price));});
      const vix=updateVix(indexReturn,isNewDay);
      const vol=m.instruments.MM_VOL_ETP,prevVix=Math.max(1,num(m.lastVixBeforeTick,vix));
      const vixLog=log(vix/prevVix),annualCarry=.15+Math.max(0,25-vix)*.008;
      const volParticipant=participantEngine(),volFlow=volParticipant?volParticipant.apply(state,vol,vixLog*.70,'macro'):null;vol.prev=vol.price;vol.price=Math.max(.01,vol.price*Math.exp(clamp(vixLog*.70-annualCarry/(252*273)+(volFlow?volFlow.returnImpulse:0),-.16,.16)));vol.participantFlow=volFlow?volFlow.flow:0;vol.participantOpenInterest=volFlow?volFlow.openInterest:0;
      vol.lastReturn=vol.price/Math.max(.01,vol.prev)-1;vol.change=(vol.price/Math.max(.01,num(vol.prevClose,vol.price))-1)*100;
      const curve=yieldCurve();
      updateBondAssets(curve);
      m.lastYields=Object.fromEntries(curve.map(v=>[v.key,v.yield]));
      // Decay after this tick has priced the event impulse into VIX/VOL and bond ETFs.
      const markClock=clockFn()||{},markDate=String(markClock.tradeDate||markClock.date||'');
      Object.values(m.instruments).forEach(a=>{if(a&&a.class!=='crypto-spot')recordIntradayPrice(a,markDate,key);});
      decayEventShocks(m);
      m.lastVixBeforeTick=vix;
      m.lastIndexMark=indexNow;
      m.lastMarketDay=currentDay;
      m.lastUpdateDate=markDate||null;
      m.turnover++;
      return {updated:true,indexReturn,vix,curve};
    }
    function onCryptoTick(){
      const clock=clockFn()||{},date=String(clock.date||'');
      const m=ensure(),key=[num(state.day,1),num(state.calendarDay,0),String(state.sessionPhase||''),num(state.dayTicks,0),num(state.sessionTicks,0),String(clock.time||'')].join('|');
      if(m.lastCryptoTickKey===key)return {skipped:'duplicate-crypto-tick'};
      m.lastCryptoTickKey=key;
      const crypto=Object.values(m.instruments).filter(a=>a&&a.class==='crypto-spot'&&isListed(a));
      if(!crypto.length)return {updated:false};
      const randomNormal=()=>{
        let u=0,v=0;while(u===0)u=Math.random();while(v===0)v=Math.random();
        return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);
      };
      const timestamp=num(clock.timestamp,NaN);
      const yearMs=365.25*24*60*60*1000;
      const dtYears=Number.isFinite(timestamp)&&Number.isFinite(Number(m.lastCryptoTimestamp))?
        clamp(Math.max(0,timestamp-num(m.lastCryptoTimestamp))/yearMs,0,.0025):
        (Number.isFinite(timestamp)?0:1/(365*273));
      const dtDays=dtYears*365.25;
      if(Number.isFinite(timestamp))m.lastCryptoTimestamp=timestamp;
      const btc=crypto.find(a=>a.ticker==='BTC'),btcShock=randomNormal(),ownMarketIndex=Math.max(.01,num(state.index,1000));
      const indexReturn=Number.isFinite(Number(m.lastCryptoIndex))?ownMarketIndex/Math.max(.01,num(m.lastCryptoIndex))-1:0;
      const futures=state.futuresMarket&&state.futuresMarket.instruments||{};
      const nqPrice=num(futures.NQ&&futures.NQ.price),nqPrior=num(m.lastCryptoNQMark,nqPrice),nqReturn=nqPrice>0&&nqPrior>0?nqPrice/nqPrior-1:0;
      const vixPrice=num(m.instruments.MM_VIX&&m.instruments.MM_VIX.price,19),vixPrior=num(m.lastCryptoVixMark,vixPrice),vixChange=vixPrice/Math.max(.01,vixPrior)-1;
      const e=econ(),risk=riskTransmission();
      const energyIndex=num(e.energyPriceIndex,100),energyPrior=num(m.lastCryptoEnergyIndex,energyIndex),energyReturn=energyIndex/Math.max(.01,energyPrior)-1;
      const industrialIndex=num(e.industrialProductionIndex,100),industrialPrior=num(m.lastCryptoIndustrialIndex,industrialIndex),industrialReturn=industrialIndex/Math.max(.01,industrialPrior)-1;
      const tenYearYield=num(m.lastYields&&m.lastYields['10Y'],num(e.policyRate,4.25)),realYield=tenYearYield-num(e.inflation,2.4);
      const realYieldChange=Number.isFinite(Number(m.lastCryptoRealYield))?realYield-num(m.lastCryptoRealYield):0;
      const techRows=Object.values(m.instruments).filter(a=>a&&a.class==='sector-etf'&&['科技','半导体'].includes(String(a.sector||''))&&num(a.price)>0);
      const techReturns=techRows.map(a=>{const key=String(a.id),prior=num(m.lastCryptoSectorMarks[key],num(a.price));m.lastCryptoSectorMarks[key]=num(a.price);return num(a.price)/Math.max(.000001,prior)-1;});
      const techReturn=techReturns.length?techReturns.reduce((sum,v)=>sum+v,0)/techReturns.length:0;
      const confidence=num(e.marketConfidence,65),riskAnnual=clamp((confidence-50)/50*.22-risk.fear*.35+(num(e.gdpGrowth,2)-2)*.012,-.75,.55);
      const eventShocks=Array.isArray(m.cryptoEventShocks)?m.cryptoEventShocks:[];
      crypto.forEach(a=>{
        const old=Math.max(1e-10,num(a.price,a.seed)),vol=clamp(num(a.annualVolatility,.9),.35,1.8);
        const betaEquity=a.ticker==='BTC'?.22:a.ticker==='ETH'?.27:a.ticker==='DOGE'?.12:.17;
        const betaNasdaq=a.ticker==='BTC'?.13:a.ticker==='ETH'?.18:a.ticker==='DOGE'?.09:.11;
        const rho=a.ticker==='BTC'?0:clamp(.62+Math.min(.18,risk.fear*.14),.62,.80);
        const ownShock=randomNormal(),correlatedShock=a.ticker==='BTC'?btcShock:rho*btcShock+Math.sqrt(1-rho*rho)*ownShock;
        const weekend=new Date(date+'T00:00:00Z').getUTCDay();
        const weekendVol=(weekend===0||weekend===6)?1.10:1;
        const effectiveVol=vol*weekendVol;
        const equityDriver=indexReturn*betaEquity+nqReturn*betaNasdaq+techReturn*(a.ticker==='BTC'?.055:.085)+industrialReturn*(a.ticker==='BTC'?.018:.025);
        const realRateDriver=-realYieldChange*(a.ticker==='BTC'?.00075:.0009);
        const intradayRiskDriver=-vixChange*(a.ticker==='BTC'?.012:.016);
        const energyDriver=-energyReturn*(a.ticker==='BTC'?.012:.009)+clamp((num(e.supplyChainPressure,12)-12)*.000002,-.00015,.00015);
        let eventDriver=0;
        eventShocks.forEach(shock=>{
          const initialPct=a.ticker==='BTC'?num(shock.btcPct):a.ticker==='ETH'?num(shock.ethPct,num(shock.altPct)):a.ticker==='SOL'?num(shock.solPct,num(shock.altPct)):num(shock.altPct);
          const halfLife=clamp(num(shock.halfLifeDays,4),.5,30);
          eventDriver+=initialPct*Math.LN2/halfLife*dtDays*clamp(num(shock.intensity,1),0,1.2);
        });
        const returnLog=(riskAnnual-.5*effectiveVol*effectiveVol)*dtYears+
          effectiveVol*Math.sqrt(Math.max(0,dtYears))*correlatedShock+equityDriver+realRateDriver+intradayRiskDriver+energyDriver+eventDriver;
        const participant=participantEngine(),cryptoFlow=participant?participant.apply(state,a,returnLog,'macro'):null;a.prev=old;a.price=Math.max(1e-10,old*Math.exp(clamp(returnLog+(cryptoFlow?cryptoFlow.returnImpulse:0),-.14,.14)));a.participantFlow=cryptoFlow?cryptoFlow.flow:0;a.participantOpenInterest=cryptoFlow?cryptoFlow.openInterest:0;
        if(!Number.isFinite(Number(a.prevClose))||Number(a.prevClose)<=0)a.prevClose=old;
        if(!Array.isArray(a.history))a.history=[];
        if(!Array.isArray(a.historyDates))a.historyDates=[];
        const lastHistoryDate=String(a.historyDates[a.historyDates.length-1]||a.lastCryptoHistoryDate||'');
        if(lastHistoryDate!==date){
          a.prevClose=old;
          a.history.push(a.price);a.historyDates.push(date);
        }else if(a.history.length){
          a.history[a.history.length-1]=a.price;a.historyDates[a.historyDates.length-1]=date;
        }else{
          a.history.push(a.price);a.historyDates.push(date);
        }
        if(a.history.length>12001){a.history.splice(0,a.history.length-12001);a.historyDates.splice(0,a.historyDates.length-12001);}
        a.lastCryptoHistoryDate=date;
        a.change=(a.price/Math.max(1e-10,num(a.prevClose,a.price))-1)*100;
        a.lastReturn=a.price/old-1;
        a.lastUpdateDate=date;a.lastUpdateTimestamp=timestamp;
        recordIntradayPrice(a,date,key);
      });
      eventShocks.forEach(shock=>{
        const halfLife=clamp(num(shock.halfLifeDays,4),.5,30);
        shock.intensity=clamp(num(shock.intensity,1)*Math.exp(-Math.LN2*dtDays/halfLife),0,1.2);
      });
      m.cryptoEventShocks=eventShocks.filter(shock=>num(shock.intensity)>.006);
      m.lastCryptoIndex=ownMarketIndex;m.lastCryptoRealYield=realYield;m.lastCryptoNQMark=nqPrice;m.lastCryptoVixMark=vixPrice;m.lastCryptoEnergyIndex=energyIndex;m.lastCryptoIndustrialIndex=industrialIndex;
      return {updated:true,count:crypto.length,date,dtDays};
    }
    function onMarketClose(dayNumber){
      const m=ensure(),day=num(dayNumber,num(state.day,1));
      if(num(m.lastCloseDay)===day)return {skipped:'duplicate-close'};
      m.lastCloseDay=day;
      Object.values(m.instruments).forEach(a=>{
        // Crypto keeps its own 24/7 daily mark stream; do not overwrite it at US equity close.
        if(!a||a.class==='crypto-spot'||!Number.isFinite(Number(a.price)))return;
        if(!Array.isArray(a.history))a.history=[];
        if(!Array.isArray(a.historyDates))migrateInstrumentHistory(a,a);
        if(!Array.isArray(a.historyDates))a.historyDates=[];
        const date=String((clockFn()||{}).date||'');
        a.prevClose=num(a.history&&a.history.length?a.history[a.history.length-1]:a.price,a.price);
        a.change=(a.price/Math.max(.01,a.prevClose)-1)*100;
        if(String(a.historyDates[a.historyDates.length-1]||'')===date&&a.history.length){
          a.history[a.history.length-1]=a.price;a.historyDates[a.historyDates.length-1]=date;
        }else{
          a.history.push(a.price);a.historyDates.push(date);
        }
        if(a.history.length>12001){a.history.splice(0,a.history.length-12001);a.historyDates.splice(0,a.historyDates.length-12001);}
      });
      m.lastCloseDate=(clockFn()||{}).date||null;
      return {updated:true,day};
    }
    function instruments(options){
      ensure();const list=Object.values(macro().instruments),session=sessionFn()||{};
      return list.filter(a=>isListed(a)&&(!(options&&options.tradableOnly)||isInstrumentTradableNow(a,session))).sort((a,b)=>{
        const rank={ 'equity-index':0,'sector-etf':1,'volatility-etp':2,bond:3,'crypto-spot':4,'volatility-index':5};
        return (rank[a.class]??9)-(rank[b.class]??9)||String(a.ticker).localeCompare(String(b.ticker));
      }).map(a=>Object.assign({},a,{tradable:isInstrumentTradableNow(a,session),history:a.history.slice(),historyDates:Array.isArray(a.historyDates)?a.historyDates.slice():[],intradayHistory:Array.isArray(a.intradayHistory)?a.intradayHistory.slice():[],lastSessionHistory:Array.isArray(a.lastSessionHistory)?a.lastSessionHistory.slice():[],intradaySessions:ensureIntradaySessionStorage(a).map(v=>Object.assign({},v,{prices:v.prices.slice()}))}));
    }
    function dashboard(){
      ensure();const e=econ(),m=macro(),curve=yieldCurve();
      const sectors=sectorNames().map(sector=>{
        const a=m.instruments['MM_SECTOR_'+sectorToken(sector)];
        const rotation=state.sectorCapitalRotation&&state.sectorCapitalRotation.flows;
        const members=(state.stocks||[]).filter(x=>isActiveConstituent(x)&&x.sector===sector);
        return {sector,id:a&&a.id,price:a?num(a.price):null,change:a?num(a.change):0,flow:clamp(num(rotation&&rotation[sector]),-1,1),companies:members.length,marketCap:members.reduce((sum,x)=>sum+Math.max(0,num(x.price))*Math.max(0,num(x.freeFloatShares,num(x.sharesOutstanding,0))),0)};
      }).sort((a,b)=>b.flow-a.flow);
      return {version:VERSION,asOf:(clockFn()||{}).date||null,asOfTime:(clockFn()||{}).time||null,cash:num(state.cash),macroPortfolio:portfolioContributions(),marketIndex:num(state.index),marketIndexChange:instruments().find(a=>a.id==='MM_INDEX')?.change||0,
        policyRate:num(e.policyRate),inflation:num(e.inflation),targetInflation:num(e.targetInflation,2),gdpGrowth:num(e.gdpGrowth),unemployment:num(e.unemployment),
        creditSpread:num(e.creditSpread),bankStress:num(e.bankStress),marketConfidence:num(e.marketConfidence),supplyChainPressure:num(e.supplyChainPressure),
        vix:num(m.instruments.MM_VIX&&m.instruments.MM_VIX.price,19),realizedVol:num(m.realizedVol,19),cycle:String(e.cycle||'moderate'),
        yieldCurve:curve,sectors,globalCrisis:state.globalCrisis&&state.globalCrisis.active?{id:state.globalCrisis.active.id,title:state.globalCrisis.active.title,phase:state.globalCrisis.active.phase,severity:num(state.globalCrisis.active.severity)}:null,riskTransmission:riskTransmission()};
    }
    function portfolioContributions(){
      ensure();let longValue=0,shortLiability=0,leveragedLongValue=0;
      Object.values(macro().instruments).forEach(a=>{
        const id=a.id,h=state.hold&&state.hold[id],sh=state.shortHold&&state.shortHold[id],mh=state.marginHold&&state.marginHold[id];
        if(h&&num(h.q)>0)longValue+=num(h.q)*a.price;
        if(sh&&num(sh.q)>0)shortLiability+=num(sh.q)*a.price;
        if(mh&&num(mh.q)>0)leveragedLongValue+=Math.min(num(mh.q),num(h&&h.q))*a.price;
      });
      return {longValue,shortLiability,leveragedLongValue,maintenance:leveragedLongValue*.06+shortLiability*.25,requiredShortMargin:shortLiability*.5};
    }
    function positionRows(){
      ensure();const rows=[];
      Object.values(macro().instruments).forEach(a=>{
        const h=state.hold&&state.hold[a.id],sh=state.shortHold&&state.shortHold[a.id];
        if((h&&num(h.q)>0)||(sh&&num(sh.q)>0)){const longQty=num(h&&h.q),shortQty=num(sh&&sh.q),longAvg=num(h&&h.avg),shortAvg=num(sh&&sh.avg),longPnl=(a.price-longAvg)*longQty,shortPnl=(shortAvg-a.price)*shortQty;rows.push({id:a.id,ticker:a.ticker,name:a.name,price:a.price,longQty,shortQty,longAvg,shortAvg,longValue:longQty*a.price,shortLiability:shortQty*a.price,longPnl,shortPnl,unrealizedPnl:longPnl+shortPnl,marketValue:(longQty-shortQty)*a.price,tradable:isInstrumentTradableNow(a),unit:a.class==='crypto-spot'?'币':'份'});}
      });
      return rows;
    }
    function existingStockShortMargin(){
      return (Array.isArray(state.stocks)?state.stocks:[]).reduce((sum,x)=>{
        const sh=state.shortHold&&state.shortHold[x.id];return sum+(sh&&num(sh.q)>0?num(sh.q)*Math.max(.01,num(x.price))*.5:0);
      },0);
    }
    function executeOrder(order){
      ensure();const o=order||{},id=String(o.instrumentId||o.id||''),a=macro().instruments[id];
      if(!a||!a.tradable||!isListed(a))return {ok:false,error:'该工具尚未上市或不可交易。'};
      const session=sessionFn()||{},isCrypto=a.class==='crypto-spot';
      if(!isCrypto&&(session.trading===false||(!session.continuous&&!session.extended)))return {ok:false,error:'当前交易时段不支持撮合。'};
      if(state.bankrupt)return {ok:false,error:'账户已破产，交易权限被冻结。'};
      if(!isCrypto&&(num(state.marketHaltTicks)>0||state.marketResumePending))return {ok:false,error:'美股市场熔断或恢复撮合期间无法交易。'};
      if(!isInstrumentTradableNow(a,session))return {ok:false,error:isCrypto?'该加密资产当前不可交易。':'该资产当前不在允许的连续撮合时段。'};
      const action=String(o.side||o.action||'').toLowerCase();
      const requestedQuantity=num(o.quantity),q=isCrypto?Math.floor(requestedQuantity*1e8)/1e8:Math.floor(requestedQuantity);
      if(!(q>0)||(!isCrypto&&q<1))return {ok:false,error:isCrypto?'请输入有效的加密货币数量（最多 8 位小数）。':'请输入大于零的整数数量。'};
      if(isCrypto&&(action==='short'||action==='cover'))return {ok:false,error:'现货加密货币仅支持买入和卖出；当前不提供现货裸做空。'};
      const quoteNow=quote(id),isBuy=action==='buy'||action==='cover';
      const quotedFill=isBuy?quoteNow.ask:quoteNow.bid;
      const impactBps=isCrypto?clamp(Math.sqrt(Math.max(0,q*quotedFill)/Math.max(1,num(a.dailyLiquidityUsd,100000000)))*30,0,65):0;
      const fill=isBuy?quotedFill*(1+impactBps/10000):quotedFill*(1-impactBps/10000);
      const gross=q*fill,commission=isCrypto?Math.max(.0000001,gross*.001):Math.max(0,num(feeFn(gross)));
      state.cash=num(state.cash);
      state.hold=safeMap(state.hold);state.shortHold=safeMap(state.shortHold);state.marginHold=safeMap(state.marginHold);state.trades=Array.isArray(state.trades)?state.trades:[];
      const h=state.hold[id]||{q:0,avg:0},sh=state.shortHold[id]||{q:0,avg:0};
      if(action==='buy'){
        if(num(sh.q)>0)return {ok:false,error:'该工具已有空头；请先选择回补，避免同一工具同时持有多空仓位。'};
        const leverage=clamp(num(o.leverage,1),1,3),own=gross/leverage,borrowed=gross-own;
        const stockMargin=existingStockShortMargin();
        const macroMargin=portfolioContributions().requiredShortMargin;
        if(own+commission>state.cash-stockMargin-macroMargin)return {ok:false,error:'可用现金不足（含现有空头保证金）。'};
        h.avg=(num(h.avg)*num(h.q)+gross+commission)/(num(h.q)+q);h.q=num(h.q)+q;state.cash-=own+commission;state.hold[id]=h;
        if(borrowed>.01){const mh=state.marginHold[id]||{q:0,debt:0};mh.q+=q;mh.debt+=borrowed;state.marginHold[id]=mh;}
      }else if(action==='sell'){
        if(q>num(h.q))return {ok:false,error:'持有份额不足，不能裸卖。'};
        const mh=state.marginHold[id];let debt=0;
        if(mh&&num(mh.q)>0){const sold=Math.min(num(mh.q),num(mh.q)*q/Math.max(1,num(h.q)));debt=Math.min(num(mh.debt),num(mh.debt)*sold/Math.max(.000001,num(mh.q)));mh.q-=sold;mh.debt=Math.max(0,num(mh.debt)-debt);if(mh.q<1e-6||mh.debt<.01)delete state.marginHold[id];}
        h.q-=q;if(h.q<1e-6)delete state.hold[id];else state.hold[id]=h;state.cash+=gross-commission-debt;
      }else if(action==='short'){
        if(num(h.q)>0)return {ok:false,error:'该工具已有多头；请先卖出，避免同一工具同时持有多空仓位。'};
        const nextCash=state.cash+gross-commission,nextMargin=(num(sh.q)+q)*fill*.5;
        const stockMargin=typeof opt.requiredShortMargin==='function'?num(opt.requiredShortMargin()):existingStockShortMargin();
        const otherMacro=portfolioContributions().requiredShortMargin-num(sh.q)*a.price*.5;
        if(nextCash-(stockMargin+otherMacro+nextMargin)<0)return {ok:false,error:'空头保证金不足：做空后需保留空头名义金额 50% 的保证金。'};
        sh.avg=(num(sh.avg)*num(sh.q)+gross-commission)/(num(sh.q)+q);sh.q=num(sh.q)+q;state.cash=nextCash;state.shortHold[id]=sh;
      }else if(action==='cover'){
        if(q>num(sh.q))return {ok:false,error:'空头份额不足，无法回补。'};
        if(gross+commission>state.cash)return {ok:false,error:'现金不足，无法完成回补。'};
        sh.q-=q;if(sh.q<1e-6)delete state.shortHold[id];else state.shortHold[id]=sh;state.cash-=gross+commission;
      }else return {ok:false,error:'未知订单方向。'};
      const clock=clockFn()||{},labels={buy:'宏观资产买入',sell:'宏观资产卖出',short:'宏观资产做空',cover:'宏观资产回补'};
      state.trades.unshift({side:labels[action],name:a.name,ticker:a.ticker,instrumentId:id,q,unit:isCrypto?'币':'份',total:gross,price:fill,time:clock.label||clock.date||''});
      if(state.trades.length>500)state.trades.length=500;
      return {ok:true,instrument:a,quantity:q,price:fill,gross,fee:commission,cash:state.cash,position:positionRows().find(x=>x.id===id)||null};
    }
    function shortLiability(){return portfolioContributions().shortLiability;}
    function shortMargin(){return portfolioContributions().requiredShortMargin;}
    function hasLockedExposure(){
      ensure();
      const ids=new Set();
      Object.keys(state.marginHold||{}).forEach(id=>{const p=state.marginHold[id];if(p&&num(p.q)>0&&macro().instruments[id])ids.add(id);});
      Object.keys(state.shortHold||{}).forEach(id=>{const p=state.shortHold[id];if(p&&num(p.q)>0&&macro().instruments[id])ids.add(id);});
      if(!ids.size)return false;
      const session=sessionFn()||{};
      return Array.from(ids).some(id=>{
        const a=macro().instruments[id];
        return a&&a.class!=='crypto-spot'&&(num(state.marketHaltTicks)>0||!!state.marketResumePending||session.trading===false||session.continuous===false);
      });
    }
    function liquidateToMaintenance(){
      ensure();const session=sessionFn()||{};
      const nonCryptoCanTrade=num(state.marketHaltTicks)<=0&&!state.marketResumePending&&session.trading!==false&&session.continuous!==false;
      const closed=[];
      Object.values(macro().instruments).forEach(a=>{
        if(a.class!=='crypto-spot'&&!nonCryptoCanTrade)return;
        const id=a.id,h=state.hold&&state.hold[id],sh=state.shortHold&&state.shortHold[id],mh=state.marginHold&&state.marginHold[id];
        if(mh&&num(mh.q)>0&&h&&num(h.q)>0){
          const q=Math.min(num(h.q),num(mh.q)),ratio=q/Math.max(.000001,num(mh.q)),debt=Math.min(num(mh.debt),(num(mh.debt)*ratio)),fill=quote(id).bid*.997,gross=q*fill,commission=Math.max(0,num(feeFn(gross)));
          state.cash+=gross-commission-debt;h.q-=q;mh.q-=q;mh.debt=Math.max(0,num(mh.debt)-debt);
          if(h.q<1e-6)delete state.hold[id];if(mh.q<1e-6||mh.debt<.01)delete state.marginHold[id];
          state.trades=Array.isArray(state.trades)?state.trades:[];state.trades.unshift({side:'宏观资产保证金强平',name:a.name,ticker:a.ticker,instrumentId:id,q,unit:a.class==='crypto-spot'?'币':'份',total:gross,price:fill,time:(clockFn()||{}).label||''});
          closed.push(a.ticker+' 多仓 '+(a.class==='crypto-spot'?q.toFixed(8):q.toFixed(0))+' '+(a.class==='crypto-spot'?'币':'份'));
        }
      });
      Object.values(macro().instruments).forEach(a=>{
        if(a.class!=='crypto-spot'&&!nonCryptoCanTrade)return;
        const id=a.id,sh=state.shortHold&&state.shortHold[id];if(!sh||num(sh.q)<=0)return;
        const q=num(sh.q),fill=quote(id).ask*1.003,gross=q*fill,commission=Math.max(0,num(feeFn(gross)));
        state.cash-=gross+commission;delete state.shortHold[id];
        state.trades=Array.isArray(state.trades)?state.trades:[];state.trades.unshift({side:'宏观资产强制回补',name:a.name,ticker:a.ticker,instrumentId:id,q,unit:a.class==='crypto-spot'?'币':'份',total:gross,price:fill,time:(clockFn()||{}).label||''});
        closed.push(a.ticker+' 空头 '+(a.class==='crypto-spot'?q.toFixed(8):q.toFixed(0))+' '+(a.class==='crypto-spot'?'币':'份'));
      });
      return closed;
    }
    function onMacroEvent(event){
      const e=econ(),m=ensure(),text=String(event&&event.title||'')+' '+String(event&&event.detail||'');
      const cross=event&&event.crossAsset&&typeof event.crossAsset==='object'?event.crossAsset:{};
      let crossAssetQueued=false,cryptoQueued=false;
      const vixPoints=clamp(num(cross.vixPoints),-20,45),rawYields=cross.yieldsBps||{},yieldsBps={};
      ['3M','1Y','2Y','5Y','10Y'].forEach(key=>{yieldsBps[key]=clamp(num(rawYields[key]),-60,60);});
      const hasYieldShock=Object.values(yieldsBps).some(value=>Math.abs(value)>.001);
      const eventKey=String(event&&event.date||'')+'|'+String(event&&event.title||'historical-event');
      const halfLifeDays=clamp(num(cross.halfLifeDays,4),.5,30);
      if(Math.abs(vixPoints)>.001||hasYieldShock){
        if(!m.eventShocks.some(shock=>shock.key===eventKey)){
          m.eventShocks.push({key:eventKey,title:String(event&&event.title||'历史宏观事件'),date:String(event&&event.date||''),
            vixPoints,yieldsBps,intensity:1,halfLifeDays,decayPerTick:Math.pow(.5,1/(halfLifeDays*273)),ticksElapsed:0});
          if(m.eventShocks.length>48)m.eventShocks.splice(0,m.eventShocks.length-48);
          crossAssetQueued=true;
        }
      }
      const macro=event&&event.macro&&typeof event.macro==='object'?event.macro:{};
      const sectors=event&&event.sectors&&typeof event.sectors==='object'?event.sectors:{};
      const marketMove=clamp(num(event&&event.market),-.45,.45);
      const tech=num(sectors['科技'])+num(sectors['半导体']);
      const explicitCrypto=num(cross.cryptoPct)/100;
      const explicitBtc=num(cross.btcPct)/100;
      const explicitAlt=num(cross.altcoinPct)/100;
      const explicitEth=num(cross.ethPct)/100;
      const explicitSol=num(cross.solPct)/100;
      const eventBtc=explicitBtc||explicitCrypto+marketMove*.28-vixPoints*.00075-num(yieldsBps['10Y'])*.00010+tech*.045+num(macro.growth)*.00055-num(macro.inflation)*.00025;
      const eventAlt=explicitAlt||explicitCrypto+marketMove*.40-vixPoints*.00095-num(yieldsBps['10Y'])*.00013+tech*.075+num(macro.growth)*.00075-num(macro.inflation)*.00032;
      const eventEth=explicitEth||eventAlt*.88;
      const eventSol=explicitSol||eventAlt*1.04;
      if(Math.abs(eventBtc)>.00001||Math.abs(eventAlt)>.00001||Math.abs(eventEth)>.00001||Math.abs(eventSol)>.00001){
        if(!m.cryptoEventShocks.some(shock=>shock.key===eventKey)){
          m.cryptoEventShocks.push({key:eventKey,date:String(event&&event.date||''),title:String(event&&event.title||'宏观事件'),
            btcPct:clamp(eventBtc,-.20,.20),ethPct:clamp(eventEth,-.25,.25),solPct:clamp(eventSol,-.25,.25),altPct:clamp(eventAlt,-.25,.25),intensity:1,halfLifeDays});
          if(m.cryptoEventShocks.length>80)m.cryptoEventShocks.splice(0,m.cryptoEventShocks.length-80);
          cryptoQueued=true;
        }
      }
      let source='canonical economy state';
      if(/央行|利率|加息|降息/.test(text))source='state.economy.policyRate';
      else if(/能源|油价|天然气|粮食|供应链|战争|关税/.test(text))source='state.economy.inflation/energyPriceIndex/supplyChainPressure';
      else if(/衰退|失业|消费疲弱|需求下降/.test(text))source='state.economy.gdpGrowth/unemployment';
      return {observed:true,source,policyRate:num(e.policyRate),crossAssetQueued,cryptoQueued};
    }
    function selfTest(){
      const fixture={cash:100000,index:1000,day:1,calendarDay:0,dayTicks:1,sessionPhase:'regular',
        economy:Object.assign({},DEFAULT_ECONOMY),stocks:[
          {id:1,sector:'科技',price:100,sharesOutstanding:1000000},
          {id:2,sector:'科技',price:200,sharesOutstanding:500000},
          {id:3,sector:'金融',price:50,sharesOutstanding:2000000}
        ],hold:{},shortHold:{},marginHold:{},trades:[],sectorCapitalRotation:{flows:{'科技':.4,'金融':-.2}}};
      let stockPoolScans=0;fixture.stocks=new Proxy(fixture.stocks,{get(target,key,receiver){if(key==='forEach')stockPoolScans++;return Reflect.get(target,key,receiver);}});
      const a=createAdapter({state:fixture,fee:g=>Math.max(.01,g*.0001),marketSession:()=>({phase:'continuous',trading:true,continuous:true})});
      a.ensure();const scansAfterFirstEnsure=stockPoolScans;a.ensure();const universeCacheWorks=stockPoolScans===scansAfterFirstEnsure;fixture.stocks.push({id:4,sector:'能源',price:30,sharesOutstanding:300000});a.ensure();const newSectorDiscovered=a.instruments().some(x=>x.sector==='能源');a.onMarketTick();
      const initialLongBond=a.quote('MM_UST20').price,initialShortBond=a.quote('MM_TBILL').price,initialVix=a.quote('MM_VIX').price;
      const initialBondStable=Math.abs(initialLongBond/100-1)<.001;
      const initialVixDoesNotArtificiallyDecay=Math.abs(a.dashboard().vix-initialVix)<.05;
      const broad0=a.quote('MM_INDEX').price,tech0=a.instruments().find(x=>x.sector==='科技').price;
      fixture.index*=.98;fixture.stocks[0].price*=1.05;fixture.stocks[1].price*=1.05;fixture.stocks[2].price*=.97;fixture.dayTicks++;
      a.onMarketTick();
      const broad1=a.quote('MM_INDEX').price,tech1=a.instruments().find(x=>x.sector==='科技').price;
      const broadLinked=Math.abs(broad1/broad0-.98)<1e-8,sectorLinked=Math.abs(tech1/tech0-1.05)<1e-8;
      const rootStateUnchanged=fixture.index===980&&fixture.stocks[0].price===105;
      const oldBond=a.quote('MM_UST10').price;fixture.economy.policyRate+=.25;fixture.dayTicks++;a.onMarketTick();const newBond=a.quote('MM_UST10').price;
      const bondRateLinked=newBond<oldBond;
      const priorEcon=Object.assign({},fixture.economy);fixture.economy.gdpGrowth=-3;fixture.economy.inflation=1;fixture.economy.unemployment=10;const invertedCurve=a.yieldCurve();const yieldCurveInversionWorks=invertedCurve[4].yield<invertedCurve[0].yield;Object.assign(fixture.economy,priorEcon);
      const totalsBefore=a.portfolioContributions();
      const cashBefore=fixture.cash,buy=a.executeOrder({id:'MM_INDEX',side:'buy',quantity:10,leverage:2});
      const short=a.executeOrder({id:'MM_VOL_ETP',side:'short',quantity:5});
      const ledgerLinked=buy.ok&&short.ok&&fixture.cash!==cashBefore&&fixture.hold.MM_INDEX.q===10&&fixture.shortHold.MM_VOL_ETP.q===5;
      const macroRowsBefore=a.positionRows();const positionCostBasisLinked=macroRowsBefore.some(p=>p.id==='MM_INDEX'&&p.longAvg>0&&Number.isFinite(p.unrealizedPnl));
      const totals=a.portfolioContributions();
      const accountLinked=totals.longValue>0&&totals.shortLiability>0&&totals.requiredShortMargin>0&&totals.leveragedLongValue>0&&fixture.marginHold.MM_INDEX.debt>0;
      const noDoubleCount=a.dashboard().sectors.find(x=>x.sector==='科技').flow===.4;
      fixture.economy.marketConfidence=15;fixture.economy.creditSpread=4.5;fixture.economy.bankStress=75;fixture.economy.supplyChainPressure=85;
      fixture.globalCrisis={active:{severity:.9}};fixture.dayTicks++;a.onMarketTick();
      const risk=a.riskTransmission();
      const riskFeedbackFinite=Number.isFinite(risk.volatilityMultiplier+risk.spreadMultiplier+risk.depthMultiplier+risk.riskAppetiteSignal+risk.marketIndexDrift)&&risk.volatilityMultiplier>1&&risk.spreadMultiplier>1&&risk.depthMultiplier<1&&risk.riskAppetiteSignal<0&&risk.marketIndexDrift<0&&risk.marketIndexDrift>=-.0000044;
      const vixBeforeEnergy=risk.vix;fixture.economy.energyPriceIndex=220;fixture.dayTicks++;a.onMarketTick();const energyStressMovesVix=a.riskTransmission().vix>vixBeforeEnergy;
      const forced=a.liquidateToMaintenance();
      const macroLiquidationWorks=forced.length>=2&&!fixture.hold.MM_INDEX&&!fixture.shortHold.MM_VOL_ETP;
      const macroLiquidationLedger=fixture.trades.some(t=>t.unit==='份'&&t.side==='宏观资产保证金强平')&&fixture.trades.some(t=>t.unit==='份'&&t.side==='宏观资产强制回补');
      const duplicateDay=fixture.day,historyBefore=a.quote('MM_INDEX').price;a.onMarketTick();const duplicateSafe=a.quote('MM_INDEX').price===historyBefore;
      const close1=a.onMarketClose(duplicateDay),historyLength=fixture.macroMarket.instruments.MM_INDEX.history.length;a.onMarketClose(duplicateDay);
      const closeIdempotent=close1.updated&&fixture.macroMarket.instruments.MM_INDEX.history.length===historyLength;
      fixture.day++;fixture.calendarDay++;fixture.dayTicks=0;fixture.index*=.95;a.onMarketTick();
      const overnight=m=>m.overnightReturns.length===1&&m.intradayReturns.length===3&&m.realizedVol<120;
      const extState={cash:10000,index:1000,day:1,calendarDay:1,dayTicks:273,sessionTicks:1,sessionPhase:'afterhours',simDate:'2026-12-26',economy:Object.assign({},DEFAULT_ECONOMY),stocks:[{id:9,sector:'科技',price:100,sharesOutstanding:100000}],hold:{},shortHold:{MM_VOL_ETP:{q:4,avg:100}},marginHold:{},trades:[]};
      const extAdapter=createAdapter({state:extState,marketSession:()=>({phase:'afterhours',trading:true,continuous:false})});
      extAdapter.ensure();const extBroad0=extAdapter.quote('MM_INDEX').price;extState.index*=1.02;extState.sessionTicks++;
      const extTick=extAdapter.onMarketTick(),afterhoursTracksHost=extTick.updated&&Math.abs(extAdapter.quote('MM_INDEX').price/extBroad0-1-.02)<1e-8;
      const afterhoursMarketOrderBlocked=!extAdapter.executeOrder({id:'MM_INDEX',side:'buy',quantity:1}).ok;
      const afterhoursIndexNotTradable=extAdapter.quote('MM_INDEX').tradable===false;
      const afterhoursCryptoRemainsTradable=extAdapter.quote('MM_CRYPTO_BTC').tradable===true;
      const afterhoursTradableList=extAdapter.instruments({tradableOnly:true});
      const afterhoursFilteredListCorrect=!afterhoursTradableList.some(a=>a.id==='MM_INDEX')&&afterhoursTradableList.some(a=>a.id==='MM_CRYPTO_BTC');
      const afterhoursExposureLocked=extAdapter.hasLockedExposure();
      const afterhoursLiquidation=extAdapter.liquidateToMaintenance();
      const afterhoursMarginDeferred=afterhoursExposureLocked&&afterhoursLiquidation.length===0&&!!extState.shortHold.MM_VOL_ETP;
      const indexFixture={cash:10000,index:1000,day:1,calendarDay:1,dayTicks:1,economy:Object.assign({},DEFAULT_ECONOMY),stocks:[
        {id:21,sector:'科技',price:100,sharesOutstanding:1000000},
        {id:22,sector:'科技',price:100,sharesOutstanding:1000000}
      ],hold:{},shortHold:{},marginHold:{},trades:[]};
      const indexAdapter=createAdapter({state:indexFixture,isPriceFrozen:x=>['restructuring','liquidated','acquired'].includes(String(x.corporate&&x.corporate.status||'')),marketSession:()=>({phase:'continuous',trading:true,continuous:true})});
      indexAdapter.ensure();const initialIndustry=indexAdapter.instruments().find(x=>x.sector==='科技').price;
      indexFixture.stocks[1].corporate={status:'acquired'};indexFixture.stocks[1].price=.01;indexFixture.stocks[0].price=110;indexFixture.dayTicks++;
      indexAdapter.onMarketTick();
      const frozenConstituentExcluded=Math.abs(indexAdapter.instruments().find(x=>x.sector==='科技').price/initialIndustry-1-.10)<1e-8;
      indexFixture.stocks[0].corporate={status:'liquidated'};indexFixture.dayTicks++;indexAdapter.onMarketTick();
      const emptySectorBasketDisabled=indexAdapter.instruments().find(x=>x.sector==='科技').tradable===false;
      const gapState={cash:10000,index:1000,day:1,calendarDay:1,dayTicks:0,sessionPhase:'regular',economy:Object.assign({},DEFAULT_ECONOMY),stocks:[],hold:{},shortHold:{},marginHold:{},trades:[]};
      const gapAdapter=createAdapter({state:gapState,marketSession:()=>({phase:'continuous',trading:true,continuous:true})});gapAdapter.ensure();gapAdapter.onMarketTick();
      gapState.day=2;gapState.calendarDay=2;gapState.index*=.95;gapAdapter.onMarketTick();
      const gapVolatilitySeparated=gapState.macroMarket.overnightReturns.length===1&&gapState.macroMarket.intradayReturns.length===1&&gapState.macroMarket.realizedVol<120;
      gapState.marketHaltTicks=2;gapState.dayTicks++;const haltResult=gapAdapter.onMarketTick();const haltSafe=haltResult.skipped==='market-halt';
      const shockState={cash:100000,index:1000,day:1,calendarDay:1,dayTicks:1,sessionPhase:'regular',
        economy:Object.assign({},DEFAULT_ECONOMY),stocks:[{id:91,sector:'科技',price:100,sharesOutstanding:1000000,freeFloatShares:800000}],
        hold:{},shortHold:{},marginHold:{},trades:[]};
      const shockAdapter=createAdapter({state:shockState,fee:g=>Math.max(1,g*.0001),marketSession:()=>({phase:'continuous',trading:true,continuous:true})});
      shockAdapter.ensure();shockAdapter.onMarketTick();
      const shockBefore={vix:shockAdapter.dashboard().vix,vol:shockAdapter.quote('MM_VOL_ETP').price,tbill:shockAdapter.quote('MM_TBILL').price,ust10:shockAdapter.quote('MM_UST10').price};
      const queued=shockAdapter.onMacroEvent({date:'2020-03-16',title:'测试历史风险事件',crossAsset:{vixPoints:18,yieldsBps:{'3M':20,'2Y':28,'5Y':32,'10Y':36},halfLifeDays:1}});
      shockState.dayTicks++;shockAdapter.onMarketTick();
      const shockAfter={vix:shockAdapter.dashboard().vix,vol:shockAdapter.quote('MM_VOL_ETP').price,tbill:shockAdapter.quote('MM_TBILL').price,ust10:shockAdapter.quote('MM_UST10').price};
      const firstIntensity=Number(shockState.macroMarket.eventShocks[0]&&shockState.macroMarket.eventShocks[0].intensity)||0;
      const eventCrossAssetMovesVixVolAndTreasuries=queued.crossAssetQueued&&shockAfter.vix>shockBefore.vix&&shockAfter.vol>shockBefore.vol&&shockAfter.tbill<shockBefore.tbill&&shockAfter.ust10<shockBefore.ust10;
      for(let i=0;i<273;i++){shockState.dayTicks++;shockAdapter.onMarketTick();}
      const finalIntensity=Number(shockState.macroMarket.eventShocks[0]&&shockState.macroMarket.eventShocks[0].intensity)||0;
      const eventCrossAssetPremiumDecays=firstIntensity>0&&finalIntensity<firstIntensity*.52&&finalIntensity>firstIntensity*.48;
      const cryptoEvent=shockAdapter.onMacroEvent({date:'2022-09-15',title:'测试资产特定加密事件',market:0,macro:{confidence:.1},
        crossAsset:{btcPct:.1,ethPct:1.5,solPct:.25,altcoinPct:.35,vixPoints:0,halfLifeDays:8}});
      const cryptoShock=shockState.macroMarket.cryptoEventShocks.find(item=>item.title==='测试资产特定加密事件');
      const assetSpecificCryptoEvent=cryptoEvent.cryptoQueued&&cryptoShock&&cryptoShock.btcPct!==cryptoShock.ethPct&&
        cryptoShock.ethPct!==cryptoShock.solPct&&cryptoShock.solPct!==cryptoShock.altPct;
      const checks={hostContinuousSessionAccepted:fixture.macroMarket.lastTickKey!==null,frozenAcquisitionExcludedFromSectorETF:frozenConstituentExcluded,emptySectorBasketDisabled,universeSyncIsCached:universeCacheWorks,newIPOAddsSectorInstrument:newSectorDiscovered,
        broadIndexFollowsHostIndex:broadLinked,sectorETFTracksHostStocks:sectorLinked,hostStocksAndIndexNotMutated:rootStateUnchanged,
        noInitialLongBondYieldJump:initialBondStable,initialVixBaselineStable:initialVixDoesNotArtificiallyDecay,bondRespondsToPolicyRate:bondRateLinked,yieldCurveCanInvert:yieldCurveInversionWorks,usesHostCashAndPositionMaps:ledgerLinked,
        macroPositionsEnterPortfolioTotals:accountLinked,macroPositionCostBasisAndPnl:positionCostBasisLinked,sectorRotationReadOnly:noDoubleCount,riskFeedbackChangesMarketRisk:riskFeedbackFinite,energyShockRaisesMarketRisk:energyStressMovesVix,
        macroMarginLiquidationAvailable:macroLiquidationWorks,macroLiquidationWritesLedger:macroLiquidationLedger,duplicateTickIsIdempotent:duplicateSafe,duplicateCloseIsIdempotent:closeIdempotent,
        overnightGapVolatilitySeparated:gapVolatilitySeparated,marketHaltPausesMarks:haltSafe,afterhoursQuotesFollowHost:afterhoursTracksHost,afterhoursMarketOrdersRemainBlocked:afterhoursMarketOrderBlocked,afterhoursETFsHideFromTradableList:afterhoursIndexNotTradable&&afterhoursFilteredListCorrect,afterhoursCryptoRemainsTradable,afterhoursMarginLiquidationDeferredUntilContinuous:afterhoursMarginDeferred,
        eventCrossAssetMovesVixVolAndTreasuries,eventCrossAssetPremiumDecays,assetSpecificCryptoHistoricalEvents:!!assetSpecificCryptoEvent};
      return {ok:Object.values(checks).every(Boolean),checks};
    }
    return {version:VERSION,ensure,onMarketTick,onCryptoTick,onMarketClose,onMacroEvent,yieldCurve,instruments,quote,dashboard,riskTransmission,marketStress,portfolioContributions,positionRows,executeOrder,shortLiability,shortMargin,hasLockedExposure,liquidateToMaintenance,selfTest};
  }
  return {VERSION,createAdapter};
});