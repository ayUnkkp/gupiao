(function(){
'use strict';
const $=id=>document.getElementById(id);
const fmt=n=>'$'+Number(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const signed=n=>(n>=0?'+':'')+Number(n||0).toFixed(2)+'%';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function normal(){let u=0,v=0;while(!u)u=Math.random();while(!v)v=Math.random();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)}
const sectorRows=[
 ['科技','NOVA','Nova Systems',114,1.35,.38,69],['科技','CLDX','CloudAxis',82,1.28,.34,65],
 ['半导体','CHPX','ChipCore',155,1.48,.46,73],['半导体','MEMR','Memory River',91,1.30,.42,59],
 ['金融','NTHB','NorthBank',68,1.05,.27,61],['金融','PAYS','PaySquare',124,1.15,.32,71],
 ['能源','SOLR','Solara Energy',73,.92,.35,58],['能源','GRID','GridPower',104,.78,.22,67],
 ['工业','IRON','IronWorks',98,1.08,.29,63],['工业','ROBO','RoboMotion',142,1.22,.37,70],
 ['汽车','MOTO','Motion Auto',55,1.30,.44,56],['汽车','CELL','CellDrive',88,1.42,.49,62],
 ['医疗','MEDX','MedAxis',131,.82,.25,74],['医疗','LIFE','LifeBridge',96,.76,.23,68],
 ['消费','FOOD','Everyday Foods',61,.67,.18,66],['消费','HOME','Home & Living',84,.84,.21,60],
 ['零售','SHOP','Market Street',47,1.04,.30,59],['电商','CART','Cartline',109,1.16,.33,64],
 ['建筑','BLDR','BuildRight',72,1.18,.34,57],['交通','MOVE','Move Logistics',64,1.12,.31,58],
 ['农业','AGRI','AgriNorth',39,.74,.24,60],['水务','AQUA','AquaWorks',58,.62,.18,70],
 ['传媒','WAVE','Wave Media',76,1.02,.29,62]
];
const state={
 cash:100000,index:1000,lastIndexClose:1000,day:1,calendarDay:1,dayTicks:0,sessionPhase:'regular',simDate:'2015-01-02',
 economy:{policyRate:4.25,targetInflation:2,inflation:2.4,gdpGrowth:2.1,unemployment:5.2,creditSpread:.9,bankStress:7,marketConfidence:65,supplyChainPressure:12,energyPriceIndex:100,publicDebtRatio:98,cycle:'moderate'},
 stocks:sectorRows.map((r,i)=>({id:i+1,sector:r[0],ticker:r[1],name:r[2],price:r[3],sharesOutstanding:35000000+(i%7)*19000000,marketBeta:r[4],annualVolatility:r[5],quality:r[6],avgDailyVolume:1000000+(i%5)*700000,lastInstitutionalNetFlow:0,dailyHistory:[r[3]]})),
 hold:{},shortHold:{},marginHold:{},trades:[],news:[],
 sectorCapitalRotation:{version:1,lastDay:0,flows:{}},globalCrisis:{active:null}
};
const adapter=MacroMarketCore.createAdapter({
 state,fee:gross=>Math.max(.01,Math.abs(gross)*.0005),
 clock:()=>({date:state.simDate,label:state.simDate+' · 16:00'}),
 marketSession:()=>({phase:'continuous',trading:true,continuous:true}),
 requiredShortMargin:()=>0
});
adapter.ensure();
let selectedChart='MM_INDEX';
let events=[{title:'模拟市场初始化',body:'市场资产读取统一的模拟状态；股票指数与行业 ETF 将跟随底层资产，不独立抽取第二套涨跌幅。'}];
function dateAdvance(){
 const d=new Date(state.simDate+'T12:00:00Z');
 do{d.setUTCDate(d.getUTCDate()+1)}while(d.getUTCDay()===0||d.getUTCDay()===6);
 state.simDate=d.toISOString().slice(0,10);
 state.calendarDay=Math.round((Date.parse(state.simDate+'T00:00:00Z')-Date.parse('2015-01-01T00:00:00Z'))/86400000);
}
function getSectorDrift(sector){
 const e=state.economy,growth=(e.gdpGrowth-2)*.000095,inflation=(e.inflation-2)*.000043;
 const duration=['科技','半导体','传媒'].includes(sector)?1.35:['公用事业','水务','能源'].includes(sector)?.72:sector==='房地产'?1.25:sector==='材料'?1.05:1;
 return (growth-inflation-(e.policyRate-3)*.000052*duration)/273;
}
function getMarketDrift(){const e=state.economy;return ((e.gdpGrowth-2)*.000105-(e.inflation-2)*.000052-(e.policyRate-3)*.000045)/273}
function updateCycle(){
 const e=state.economy;
 e.cycle=e.gdpGrowth>=2.4?'expansion':e.gdpGrowth>=1.2?'recovery':e.gdpGrowth<=0?'recession':'slowdown';
}
function updateSectorRotation(){
 const e=state.economy, names=[...new Set(state.stocks.map(x=>x.sector))];
 const cycle=e.cycle==='expansion'?.55:e.cycle==='recovery'?.32:e.cycle==='slowdown'?-.20:e.cycle==='recession'?-.55:0;
 const rate=clamp((e.policyRate-3)/4,-.65,.85),inflation=clamp((e.inflation-2)/4,-.65,.85);
 const confidence=clamp((e.marketConfidence-50)/40,-1,1),bankStress=clamp((e.bankStress-30)/55,0,1);
 const targets={};
 names.forEach(sector=>{
  const members=state.stocks.filter(x=>x.sector===sector);let momentum=0,quality=0,institutional=0;
  members.forEach(x=>{
   const h=x.dailyHistory||[];if(h.length>1)momentum+=clamp(Math.log(h[h.length-1]/h[0])/.12,-1,1);
   quality+=clamp((x.quality-50)/50,-1,1);institutional+=clamp(x.lastInstitutionalNetFlow/Math.max(1000,x.avgDailyVolume),-1,1);
  });
  const n=Math.max(1,members.length);momentum/=n;quality/=n;institutional/=n;
  let macro=0;
  if(['科技','半导体','传媒'].includes(sector))macro=cycle*.58-rate*.28+confidence*.18;
  else if(['工业','汽车','建筑','交通'].includes(sector))macro=cycle*.72-rate*.10+confidence*.10;
  else if(sector==='金融')macro=cycle*.22+rate*.22-bankStress*.72+confidence*.08;
  else if(sector==='能源')macro=cycle*.18+inflation*.34+confidence*.08;
  else if(['医疗','水务','农业'].includes(sector))macro=-cycle*.24+bankStress*.16;
  else if(['消费','零售','电商'].includes(sector))macro=cycle*.45+confidence*.15;
  targets[sector]=clamp(macro+momentum*.20+quality*.08+institutional*.16,-1,1);
 });
 const mean=names.reduce((sum,k)=>sum+targets[k],0)/Math.max(1,names.length);
 names.forEach(k=>state.sectorCapitalRotation.flows[k]=clamp((state.sectorCapitalRotation.flows[k]||0)*.82+clamp(targets[k]-mean,-1,1)*.18,-1,1));
 state.sectorCapitalRotation.lastDay=state.day;
}
function simulateTradingDay(){
 const tradingDays=240,ticks=273,annualVol=.195,annualReturn=.063;
 const dailyMean=(Math.log(1+annualReturn)-.5*annualVol*annualVol)/tradingDays;
 const dailySigma=annualVol/Math.sqrt(tradingDays);
 for(let t=0;t<ticks;t++){
  state.sessionPhase='regular';state.dayTicks=t;
  const risk=adapter.riskTransmission();
  const marketLog=dailyMean/ticks+dailySigma/Math.sqrt(ticks)*normal()+getMarketDrift()+risk.riskAppetiteSignal*.00000045;
  state.index=Math.max(250,state.index*Math.exp(marketLog));
  state.stocks.forEach(x=>{
   const sectorFlow=Number(state.sectorCapitalRotation.flows[x.sector])||0;
   const idio=normal()*(x.annualVolatility*risk.volatilityMultiplier/Math.sqrt(240*ticks));
   const flowDrift=sectorFlow*.00000075+risk.riskAppetiteSignal*.00000020;
   const energyLevel=(state.economy.energyPriceIndex-100)/100;
   const sectorEnergy=x.sector==='能源'?energyLevel*.0000006:['工业','交通','农业','消费','零售','汽车'].includes(x.sector)?-energyLevel*.00000018:0;
   x.price=Math.max(.01,x.price*Math.exp(x.marketBeta*marketLog+idio+getSectorDrift(x.sector)+flowDrift+sectorEnergy));
  });
  adapter.onMarketTick();
 }
 state.sessionPhase='afterhours';
 state.stocks.forEach(x=>{x.dailyHistory.push(x.price);if(x.dailyHistory.length>10)x.dailyHistory.shift()});
 updateSectorRotation();
 adapter.onMarketClose(state.day);
 const marketDayChange=(state.index/state.lastIndexClose-1)*100;
 state.economy.marketConfidence=clamp(state.economy.marketConfidence+(marketDayChange>.8?.25:marketDayChange< -1.5?-1.2:-.05),0,100);
 state.economy.bankStress=clamp(state.economy.bankStress+Math.max(0,state.economy.creditSpread-1)*.015-.01,0,100);
 state.lastIndexClose=state.index;
 state.day++;
 dateAdvance();
 state.dayTicks=0;state.sessionPhase='regular';
}
function advance(days){
 for(let i=0;i<days;i++)simulateTradingDay();
 events.unshift({title:'模拟交易日推进',body:'已推进 '+days+' 个交易日。宽基指数由市场指数驱动，行业 ETF 由对应股票篮子加权生成，债券和波动率工具读取同一经济状态。'});
 events=events.slice(0,9);render();
}
function applyEvent(type){
 const e=state.economy;
 if(type==='cut'){const old=e.policyRate;e.policyRate=clamp(e.policyRate-.25,.05,15);e.lastPolicyChangeDay=state.day;events.unshift({title:'央行降息 25bp',body:'政策利率由 '+old.toFixed(2)+'% 降至 '+e.policyRate.toFixed(2)+'%。债券收益率曲线和久期资产将重新定价；后续个股通过现有利率与行业传导逻辑反应。'});}
 if(type==='hike'){const old=e.policyRate;e.policyRate=clamp(e.policyRate+.25,.05,15);e.lastPolicyChangeDay=state.day;events.unshift({title:'央行加息 25bp',body:'政策利率由 '+old.toFixed(2)+'% 升至 '+e.policyRate.toFixed(2)+'%。长久期国债价格受到折现压力，高估值行业的宏观漂移也将转弱。'});}
 if(type==='inflation'){
  e.inflation=clamp(e.inflation+.65,-1.5,18);e.energyPriceIndex=clamp(e.energyPriceIndex+7,35,400);e.supplyChainPressure=clamp(e.supplyChainPressure+5,0,100);e.gdpGrowth-=.12;e.marketConfidence=clamp(e.marketConfidence-2,0,100);e.creditSpread+=.08;
  events.unshift({title:'通胀意外上行',body:'通胀、能源成本和供应链压力同步抬升。长端收益率曲线重新定价，债券价格承压；能源行业相对受益，工业、运输和消费企业成本压力上升。'});
 }
 if(type==='recession'){
  e.gdpGrowth-=1.1;e.unemployment=clamp(e.unemployment+.65,1.5,25);e.creditSpread=clamp(e.creditSpread+.65,.4,10);e.bankStress=clamp(e.bankStress+8,0,100);e.marketConfidence=clamp(e.marketConfidence-10,0,100);e.inflation=clamp(e.inflation-.25,-1.5,18);
  state.globalCrisis.active={id:'demo-recession',title:'衰退与信用收缩',phase:'recession',severity:.72};
  events.unshift({title:'衰退与信用收缩冲击',body:'GDP 增长预期下修、失业率上升、信用利差扩大、银行压力上升。波动率风险溢价增加，资金可能轮向防御板块，国债收益率曲线可能随增长预期下移。'});
 }
 updateCycle();updateSectorRotation();events=events.slice(0,9);render();
}
function chartIdFromButton(code){
 if(code==='SPX')return 'MM_INDEX';
 if(code==='TECH')return Object.values(adapter.ensure().instruments).find(a=>a.class==='sector-etf'&&a.sector==='科技')?.id||'MM_INDEX';
 if(code==='VIX')return 'MM_VIX';
 if(code==='BOND')return 'MM_UST10';
 return code;
}
function renderChart(){
 const a=adapter.instruments().find(x=>x.id===selectedChart)||adapter.instruments().find(x=>x.id==='MM_INDEX');
 if(!a)return;
 $('chartTitle').textContent=a.name+' · '+a.ticker;
 const vals=(a.history||[]).concat([a.price]).slice(-100),w=720,h=230,pad=24;
 let min=Math.min(...vals),max=Math.max(...vals);if(Math.abs(max-min)<1e-8){max+=1;min=Math.max(0,min-1)}
 const pts=vals.map((v,i)=>[pad+i/Math.max(1,vals.length-1)*(w-pad*2),h-pad-(v-min)/(max-min)*(h-pad*2)]);
 const path=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
 $('priceChart').innerHTML='<line x1="24" y1="24" x2="696" y2="24" stroke="#edf1f5"/><line x1="24" y1="115" x2="696" y2="115" stroke="#edf1f5"/><line x1="24" y1="206" x2="696" y2="206" stroke="#edf1f5"/><path d="'+path+'" fill="none" stroke="#3977c8" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><text x="24" y="17" fill="#8793a1" font-size="10">'+fmt(max)+'</text><text x="24" y="226" fill="#8793a1" font-size="10">'+fmt(min)+'</text>';
}
function render(){
 const d=adapter.dashboard(),assets=adapter.instruments(),pos=adapter.portfolioContributions();
 $('simDate').textContent=state.simDate;$('regime').textContent=d.cycle==='expansion'?'扩张':d.cycle==='recovery'?'复苏':d.cycle==='recession'?'衰退':d.cycle==='slowdown'?'放缓':'温和增长';
 $('metrics').innerHTML=[
 ['市场指数',fmt(d.marketIndex),signed(d.marketIndexChange),''],
 ['政策利率',d.policyRate.toFixed(2)+'%','无风险利率锚',''],
 ['通胀率',d.inflation.toFixed(2)+'%','目标 '+d.targetInflation.toFixed(1)+'%',''],
 ['模拟波动率',d.vix.toFixed(1),d.vix>25?'风险偏高':'市场风险水平',d.vix>25?'down':''],
 ['GDP 增速',d.gdpGrowth.toFixed(2)+'%','模拟宏观增长',d.gdpGrowth<0?'down':''],
 ['失业率',d.unemployment.toFixed(2)+'%','劳动力市场',d.unemployment>7?'down':''],
 ['信用利差',d.creditSpread.toFixed(2)+'%','企业融资风险',d.creditSpread>2?'down':''],
 ['银行压力',d.bankStress.toFixed(1)+'/100','金融稳定压力',d.bankStress>35?'down':'']
 ].map(x=>'<div class="card metric"><label>'+x[0]+'</label><div class="value">'+x[1]+'</div><div class="delta '+x[3]+'">'+x[2]+'</div></div>').join('');
 $('assetRows').innerHTML=assets.map(a=>'<tr data-asset="'+a.id+'"><td><span class="asset">'+a.name+'</span><span class="ticker">'+a.ticker+'</span></td><td>'+fmt(a.price)+'</td><td class="'+(a.change>=0?'up':'down')+'">'+signed(a.change)+'</td><td><span class="pill">'+a.kind+(a.tradable?'':' · 观察')+'</span></td></tr>').join('');
 $('tradeAsset').innerHTML=assets.filter(a=>a.tradable).map(a=>'<option value="'+a.id+'">'+a.ticker+' · '+a.name+'</option>').join('');
 $('cash').textContent=fmt(state.cash);
 const positions=adapter.positionRows();
 $('holdings').innerHTML=positions.map(p=>'<div class="holding"><span><b>'+p.ticker+'</b><br><span class="sub">多 '+p.longQty+' · 空 '+p.shortQty+'</span></span><b class="'+(p.marketValue>=0?'up':'down')+'">'+fmt(p.marketValue)+'</b></div>').join('')||'<div class="note">暂无持仓</div>';
 $('news').innerHTML=events.slice(0,7).map(n=>'<div class="news"><strong>'+n.title+'</strong><p>'+n.body+'</p></div>').join('');
 $('sectors').innerHTML=d.sectors.map(s=>'<div class="sector-row"><b>'+s.sector+'</b><div class="bar"><i style="width:'+Math.max(4,Math.abs(s.flow)*100)+'%;background:'+(s.flow>=0?'#159568':'#d84d59')+'"></i></div><b class="'+(s.flow>=0?'up':'down')+'">'+(s.flow>=0?'+':'')+(s.flow*100).toFixed(0)+' flow</b></div>').join('');
 $('curve').innerHTML=d.yieldCurve.map(y=>'<div class="yieldpoint"><small>'+y.label+'</small><b>'+y.yield.toFixed(2)+'%</b></div>').join('');
 $('riskLink').innerHTML=[['风险偏好',d.riskTransmission.riskAppetiteSignal<-.15?'偏防御':'中性 / 偏积极',d.riskTransmission.riskAppetiteSignal<-.15?'down':''],['波动率系数',d.riskTransmission.volatilityMultiplier.toFixed(2)+'×',''],['报价差系数',d.riskTransmission.spreadMultiplier.toFixed(2)+'×',''],['盘口深度系数',d.riskTransmission.depthMultiplier.toFixed(2)+'×','']].map(x=>'<div class="yieldpoint"><small>'+x[0]+'</small><b class="'+x[2]+'">'+x[1]+'</b></div>').join('');
 $('selfTestStatus').textContent='接口自检 '+(window.__macroSelfTest.ok?'通过':'有失败项');
 $('cash').textContent=fmt(state.cash);
 renderChart();
}
function order(side){
 const id=$('tradeAsset').value,qty=Number($('tradeQty').value);
 const result=adapter.executeOrder({instrumentId:id,side,quantity:qty,leverage:1});
 if(!result.ok){$('tradeMsg').textContent=result.error;return}
 $('tradeMsg').textContent='已执行：'+result.instrument.ticker+' '+side+' '+result.quantity+' 份，成交价 '+fmt(result.price)+'。';
 events.unshift({title:'交易执行 · '+result.instrument.ticker,body:'已通过统一账户现金与持仓账本执行 '+side+' '+result.quantity+' 份，费用 '+fmt(result.fee)+'。'});events=events.slice(0,9);render();
}
$('dayBtn').onclick=()=>advance(1);$('weekBtn').onclick=()=>advance(5);$('resetBtn').onclick=()=>location.reload();
$('cutBtn').onclick=()=>applyEvent('cut');$('hikeBtn').onclick=()=>applyEvent('hike');$('inflationBtn').onclick=()=>applyEvent('inflation');$('recessionBtn').onclick=()=>applyEvent('recession');
$('buyBtn').onclick=()=>order('buy');$('sellBtn').onclick=()=>order('sell');$('shortBtn').onclick=()=>order('short');$('coverBtn').onclick=()=>order('cover');
$('chartTabs').addEventListener('click',e=>{const b=e.target.closest('button[data-chart]');if(!b)return;document.querySelectorAll('#chartTabs button').forEach(x=>x.classList.toggle('active',x===b));selectedChart=chartIdFromButton(b.dataset.chart);renderChart()});
$('assetRows').addEventListener('click',e=>{const row=e.target.closest('tr[data-asset]');if(!row)return;selectedChart=row.dataset.asset;document.querySelectorAll('#chartTabs button').forEach(x=>x.classList.remove('active'));renderChart()});
window.__macroSelfTest=adapter.selfTest();
render();
})();