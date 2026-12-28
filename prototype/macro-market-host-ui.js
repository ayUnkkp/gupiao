(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.MacroMarketUI=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const money=v=>'$'+Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 const pct=v=>(Number(v)>=0?'+':'')+Number(v||0).toFixed(2)+'%';
 const sign=v=>Number(v)>=0?'mm-up':'mm-down';
 const mult=v=>Number(v||1).toFixed(2)+'×';
 const categoryConfig={
  etf:{title:'ETF 市场',intro:'宽基 ETF 跟踪全市场指数；行业 ETF 根据对应上市公司的市值加权变化。',filter:a=>a.class==='equity-index'||a.class==='sector-etf'},
  volatility:{title:'波动率工具',intro:'VIX 反映模拟市场的隐含风险水平（观察指标）；VOL 是可交易的波动率 ETP。',filter:a=>a.class==='volatility-index'||a.class==='volatility-etp'},
  bonds:{title:'美国国债市场',intro:'短期与长期国债 ETF 根据主站政策利率和收益率曲线变化定价。',filter:a=>a.class==='bond'},
  crypto:{title:'加密货币市场',intro:'现货加密资产 24/7 连续报价，支持买入、卖出和最多 8 位小数的数量；不同币种按各自上市时间进入模拟市场。',filter:a=>a.class==='crypto-spot'}
 };
 function mount(container,bridge,options){
  if(!container||!bridge)throw new Error('MacroMarketUI requires a container and adapter.');
  const opt=options||{},category=categoryConfig[opt.category]?opt.category:'etf';
  let selectedId='',selectedTradeId='',selectedDetailId='',chartRange='day',chartAsOf='',chartTime='',disposed=false,lastError='';
  const cfg=categoryConfig[category];
  const css="\n.mm-root{color:#17202b;font:13px/1.5 system-ui,-apple-system,\"PingFang SC\",sans-serif;color-scheme:light}\n.mm-root *{box-sizing:border-box}\n.mm-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}\n.mm-card,.mm-panel{border:1px solid #e8ecf0;border-radius:11px;background:#fff;min-width:0}\n.mm-card{padding:12px}\n.mm-label,.mm-muted{font-size:11px;color:#7b8794}\n.mm-value{font-size:21px;font-weight:800;margin:3px 0;font-variant-numeric:tabular-nums;color:#17202b}\n.mm-up{color:#d83252}.mm-down{color:#159568}\n.mm-row{display:flex;align-items:center;justify-content:space-between;gap:8px}\n.mm-panel{overflow:hidden}\n.mm-head{padding:12px 14px;border-bottom:1px solid #e8ecf0;font-weight:750;display:flex;justify-content:space-between;gap:10px;color:#263746;background:#fff}\n.mm-body{padding:12px 14px}\n.mm-layout{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(270px,.85fr);gap:10px;margin-top:10px}.mm-layout>div:last-child>section:first-child{display:none!important}\n.mm-table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}\n.mm-table{width:100%;border-collapse:collapse}\n.mm-table th,.mm-table td{padding:9px 10px;border-bottom:1px solid #edf0f3;text-align:right;font-size:12px;white-space:nowrap;color:#263746}\n.mm-table th{color:#87919c;font-size:10px;background:#fafbfc}\n.mm-table th:first-child,.mm-table td:first-child{text-align:left}\n.mm-asset{font-weight:750;color:#17202b}\n.mm-asset-row{cursor:pointer;transition:background .12s}\n.mm-asset-row:hover,.mm-asset-row:focus{background:#f8fafc;outline:none}\n.mm-price-cell{display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:122px}\n.mm-row-spark{display:block;width:88px;height:28px;flex:none}\n.mm-row-price{font-weight:750;font-variant-numeric:tabular-nums;color:#17202b}\n.mm-ticker{font-size:10px;color:#89939e;margin-left:5px}\n.mm-btn{border:1px solid #dfe4e9;background:#fff;color:#263746;padding:7px 10px;border-radius:7px;cursor:pointer;font:inherit}\n.mm-btn:hover{border-color:#b9c5d0;background:#f8fafc}\n.mm-btn:disabled{opacity:.45;cursor:not-allowed}\n.mm-buy{background:#eff8f3;color:#147b56;border-color:#b9dfcd}\n.mm-sell{background:#fff1f2;color:#b43e49;border-color:#ecc7cb}\n.mm-short{background:#fff6ed;color:#9a5726;border-color:#efd3b9}\n.mm-select,.mm-input{width:100%;padding:8px;border:1px solid #dfe4e9;border-radius:7px;background:#fff;color:#17202b;margin:4px 0 9px}\n.mm-select:focus,.mm-input:focus{outline:2px solid #b9d8f1;outline-offset:1px}\n.mm-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}\n.mm-actions{display:grid;grid-template-columns:1fr 1fr;gap:7px}\n.mm-chart{display:block;width:100%;height:auto}\n.mm-tabs{display:flex;gap:5px;flex-wrap:wrap}\n.mm-tab.active{background:#eaf3ff;color:#2468a8;border-color:#b9d4f1}\n.mm-bars{display:grid;gap:8px}\n.mm-bar-row{display:grid;grid-template-columns:80px minmax(40px,1fr) 65px;gap:8px;align-items:center;font-size:11px}\n.mm-track{height:8px;background:#edf1f5;border-radius:8px;overflow:hidden}\n.mm-track i{display:block;height:100%;border-radius:8px}\n.mm-curve{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}\n.mm-curve>div{background:#f7f9fb;border:1px solid #edf0f3;border-radius:7px;padding:8px;text-align:center}\n.mm-curve small{display:block;color:#87919c;font-size:10px}\n.mm-curve b{font-size:13px;color:#263746}\n.mm-position{border-bottom:1px solid #edf0f3;padding:8px 0;color:#263746}\n.mm-position:last-child{border:0}\n.mm-status{font-size:11px;color:#7b8794;min-height:18px;margin:7px 0}\n.mm-status.error{color:#b43e49}.mm-status.success{color:#08734d}\n.mm-note{font-size:10px;color:#87919c;line-height:1.55;margin-top:8px}\n.mm-intro{font-size:11px;color:#7b8794;margin:2px 0 12px}\n.mm-root .mm-card,.mm-root .mm-panel,.mm-root .mm-crypto-card{background:#fff!important;color:#17202b!important;border-color:#e8ecf0!important}\n.mm-root .mm-head,.mm-root .mm-table th,.mm-root .mm-table td{background-color:#fff;color:#263746}\n.mm-crypto-card .mm-row-spark{width:100%;height:34px;margin-top:7px}\n@media(max-width:850px){.mm-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.mm-layout{grid-template-columns:1fr}}\n@media(max-width:520px){.mm-curve{grid-template-columns:repeat(3,minmax(0,1fr))}.mm-bar-row{grid-template-columns:65px minmax(30px,1fr) 56px}.mm-value{font-size:19px}.mm-head{padding:11px 12px}.mm-body{padding:11px 12px}}\n";
  container.innerHTML='<style>'+css+'</style><section class="mm-root" data-mm-root><div class="mm-row" style="margin-bottom:2px"><div><div style="font-size:19px;font-weight:850">'+cfg.title+'</div><div class="mm-muted" data-mm="asof"></div></div><span class="mm-muted" data-mm="cycle"></span></div><div class="mm-intro">'+cfg.intro+'</div><div class="mm-grid" data-mm="metrics"></div><div class="mm-layout"><div style="display:grid;gap:10px;align-content:start"><section class="mm-panel"><div class="mm-head"><span>'+ (category==='etf'?'ETF 资产列表':category==='volatility'?'波动率指标与工具':category==='crypto'?'加密货币现货':category==='bonds'?'美国国债 ETF':'资产列表')+'</span><span class="mm-muted">模拟报价 · USD</span></div><div class="mm-table-wrap"><table class="mm-table"><thead><tr><th>资产</th><th>价格 / 走势</th><th>涨跌</th><th>类型</th></tr></thead><tbody data-mm="assets"></tbody></table></div></section><section class="mm-panel"><div class="mm-head"><span data-mm="chart-title">资产走势</span><div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap"><div class="mm-tabs" data-mm="chart-tabs"></div><div class="mm-tabs" data-mm="chart-ranges"><button class="mm-btn mm-tab" type="button" data-mm-range="day">当天</button><button class="mm-btn mm-tab" type="button" data-mm-range="3d">3天</button><button class="mm-btn mm-tab" type="button" data-mm-range="month">一个月</button><button class="mm-btn mm-tab" type="button" data-mm-range="year">一年</button><button class="mm-btn mm-tab" type="button" data-mm-range="all">历史</button></div></div></div><div class="mm-body"><svg class="mm-chart" data-mm="chart" viewBox="0 0 720 210" role="img" aria-label="资产价格走势"></svg></div></section></div><div style="display:grid;gap:10px;align-content:start"><section class="mm-panel"><div class="mm-head">交易台 <span class="mm-muted">共用主站账户</span></div><div class="mm-body"><div class="mm-form-grid"><div><label class="mm-label">可交易资产</label><select class="mm-select" data-mm="asset-select"></select></div><div><label class="mm-label">数量 / 份额</label><input class="mm-input" data-mm="quantity" type="number" min="1" step="1" value="10"></div></div><div class="mm-actions" data-mm="actions"><button class="mm-btn mm-buy" data-mm-action="buy">买入</button><button class="mm-btn mm-sell" data-mm-action="sell">卖出</button><button class="mm-btn mm-short" data-mm-action="short">做空</button><button class="mm-btn" data-mm-action="cover">回补</button></div><div class="mm-status" data-mm="status" aria-live="polite"></div><div class="mm-row"><span class="mm-muted">账户现金</span><b data-mm="cash">$0.00</b></div><div class="mm-note">交易、手续费、保证金和持仓均由主站账户账本统一管理。</div></div></section><section class="mm-panel"><div class="mm-head" data-mm="detail-title">'+(category==='etf'?'行业 ETF 轮动':category==='volatility'?'VIX 风险反馈':'国债收益率曲线')+'</div><div class="mm-body"><div class="mm-curve" data-mm="curve"></div><div class="mm-bars" data-mm="detail"></div></div></section><section class="mm-panel"><div class="mm-head">本类别持仓</div><div class="mm-body" data-mm="positions"><div class="mm-muted">暂无持仓</div></div></section></div></div><div class="mm-note">'+(category==='etf'?'MKT 跟踪主站宽基指数；行业 ETF 以对应公司股票篮子计算。':category==='volatility'?'VIX 是观察指标，不可直接下单；VOL 是可交易的波动率 ETP。': 'TBIL 对应 3 个月期限，UST10 对应 10 年期限，UST20 对应长期国债。')+' 不会创建第二份现金、时间或股票价格状态。</div></section>';
  let detailOverlay=null;
  const rootEl=container.querySelector('[data-mm-root]'),one=key=>key==='detail-overlay'?detailOverlay:key.indexOf('detail-')===0&&detailOverlay?detailOverlay.querySelector('[data-mm="'+key+'"]'):rootEl.querySelector('[data-mm="'+key+'"]');
  rootEl.insertAdjacentHTML('beforeend','<style>.mm-crypto-cards{display:none;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:12px 0}\n.mm-crypto-card{display:block;width:100%;text-align:left;padding:13px;border:1px solid #e8ecf0;border-radius:12px;background:#fff;color:#17202b;cursor:pointer}\n.mm-crypto-card:hover{border-color:#cbd5df;background:#fafbfc}\n.mm-crypto-card b{display:block;font-size:12px;color:#344252}\n.mm-crypto-card strong{display:block;font-size:20px;margin:7px 0 2px;font-variant-numeric:tabular-nums;color:#17202b}\n.mm-crypto-card small{font-size:11px;color:#7b8794}\n.mm-crypto-card .mm-up{color:#d83252}.mm-crypto-card .mm-down{color:#159568}\n.mm-detail-overlay{position:fixed;inset:0;z-index:9999;display:flex;justify-content:center;align-items:stretch;background:rgba(23,32,43,.48);padding:0;overscroll-behavior:contain}\n.mm-detail-overlay[hidden]{display:none!important}\n.mm-detail-sheet{width:min(920px,100%);height:100%;overflow:auto;background:#fff;color:#17202b;border-left:1px solid #e8ecf0;border-right:1px solid #e8ecf0}\n.mm-detail-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;flex-wrap:wrap;gap:12px;padding:13px 16px;background:rgba(255,255,255,.97);border-bottom:1px solid #e8ecf0;backdrop-filter:blur(14px)}\n.mm-detail-asset-select{width:auto;min-width:115px;max-width:205px;flex:0 1 205px;margin:0;padding:7px 8px;font-size:12px}\n.mm-detail-back{border:0;background:transparent;color:#263746;font-size:25px;padding:0 6px;cursor:pointer}\n.mm-detail-title{min-width:0;flex:1}\n.mm-detail-title b{display:block;font-size:17px;color:#17202b}\n.mm-detail-title small{color:#7b8794}\n.mm-detail-body{padding:16px}\n.mm-detail-price{font-size:31px;font-weight:800;letter-spacing:-.03em;font-variant-numeric:tabular-nums;color:#17202b}\n.mm-detail-change{font-weight:750;margin-left:9px}\n.mm-detail-meta{font-size:11px;color:#7b8794;margin-top:6px}\n.mm-detail-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:15px 0}\n.mm-detail-stat{border:1px solid #e8ecf0;background:#fff;border-radius:9px;padding:10px;min-width:0}\n.mm-detail-stat span{display:block;color:#7b8794;font-size:10px;margin-bottom:5px}\n.mm-detail-stat b{font-size:14px;color:#263746;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}\n.mm-detail-chart-card,.mm-detail-trade{border:1px solid #e8ecf0;background:#fff;border-radius:11px;padding:12px;margin:12px 0}\n.mm-detail-chart-head{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px;font-weight:750;margin-bottom:8px;color:#263746}\n.mm-detail-chart{display:block;width:100%;height:auto}\n.mm-detail-trade h3{margin:0 0 10px;font-size:14px;color:#263746}\n.mm-detail-trade label{display:block;color:#7b8794;font-size:11px;margin-bottom:4px}\n.mm-detail-trade input{width:100%;padding:11px;border:1px solid #dfe4e9;border-radius:8px;background:#fff;color:#17202b}\n.mm-detail-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}\n.mm-detail-actions button{padding:11px;border-radius:9px;border:1px solid #dfe4e9;background:#fff;color:#263746;font:inherit;font-weight:700}\n.mm-detail-actions [data-mm-detail-action="buy"]{background:#eff8f3;color:#147b56;border-color:#b9dfcd}\n.mm-detail-actions [data-mm-detail-action="sell"]{background:#fff1f2;color:#b43e49;border-color:#ecc7cb}\n.mm-detail-actions [data-mm-detail-action="short"]{background:#eef3ff;color:#315fa8;border-color:#c8d6f5}\n.mm-detail-foot{font-size:10px;color:#87919c;line-height:1.55;margin-top:10px}\n@media(max-width:600px){.mm-crypto-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.mm-crypto-card{padding:10px}.mm-crypto-card strong{font-size:16px}.mm-detail-body{padding:12px}.mm-detail-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.mm-detail-price{font-size:27px}}\n</style><div class="mm-crypto-cards" data-mm="crypto-cards"></div><div class="mm-detail-overlay" data-mm="detail-overlay" hidden><section class="mm-detail-sheet"><header class="mm-detail-head"><button class="mm-detail-back" type="button" data-mm-detail-close aria-label="返回">‹</button><div class="mm-detail-title"><b data-mm="detail-name">资产详情</b><small data-mm="detail-ticker"></small></div><select class="mm-select mm-detail-asset-select" data-mm="detail-asset-select" aria-label="切换资产"></select><span class="mm-muted" data-mm="detail-date"></span></header><div class="mm-detail-body"><div><span class="mm-detail-price" data-mm="detail-price">—</span><span class="mm-detail-change" data-mm="detail-change"></span></div><div class="mm-detail-meta" data-mm="detail-meta"></div><div class="mm-detail-stats" data-mm="detail-stats"></div><section class="mm-detail-chart-card"><div class="mm-detail-chart-head"><span>价格走势</span><div class="mm-tabs" data-mm="detail-range-tabs"><button class="mm-btn mm-tab" type="button" data-mm-detail-range="day">当天</button><button class="mm-btn mm-tab" type="button" data-mm-detail-range="3d">3天</button><button class="mm-btn mm-tab" type="button" data-mm-detail-range="month">一个月</button><button class="mm-btn mm-tab" type="button" data-mm-detail-range="year">一年</button><button class="mm-btn mm-tab" type="button" data-mm-detail-range="all">历史</button></div></div><svg class="mm-detail-chart" data-mm="detail-chart" viewBox="0 0 860 300" role="img" aria-label="资产价格走势"></svg></section><section class="mm-detail-trade" data-mm="detail-trade"><h3>交易</h3><label>数量 / 份额</label><input data-mm-detail-quantity type="number" min="1" step="1" value="10"><div class="mm-detail-actions" data-mm="detail-actions"></div><div class="mm-status" data-mm="detail-status" aria-live="polite"></div></section><div class="mm-detail-foot" data-mm="detail-note"></div></div></section></div>');
  detailOverlay=rootEl.querySelector('[data-mm="detail-overlay"]');if(detailOverlay)document.body.appendChild(detailOverlay);
  function formatPrice(a,v){
   if(a&&a.class==='volatility-index')return Number(v).toFixed(2);
   if(a&&a.class==='crypto-spot')return '$'+Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:Number(a.precision)||6});
   return money(v);
  }
  function fluctuationSeries(values,limit){
   const clean=(Array.isArray(values)?values:[]).map(Number).filter(v=>Number.isFinite(v)&&v>0);
   if(clean.length<=limit)return clean.map((value,index)=>({index,value}));
   const buckets=Math.max(1,Math.floor((limit-2)/2)),interior=clean.length-2,indices=[0];
   for(let bucket=0;bucket<buckets;bucket++){
    const from=1+Math.floor(bucket*interior/buckets),to=Math.min(clean.length-1,1+Math.floor((bucket+1)*interior/buckets));
    let lowIndex=from,highIndex=from;
    for(let i=from+1;i<to;i++){if(clean[i]<clean[lowIndex])lowIndex=i;if(clean[i]>clean[highIndex])highIndex=i;}
    if(lowIndex<=highIndex)indices.push(lowIndex,highIndex);else indices.push(highIndex,lowIndex);
   }
   indices.push(clean.length-1);
   return [...new Set(indices)].sort((a,b)=>a-b).map(index=>({index,value:clean[index]}));
  }
  function smoothLinePath(points){
   if(!Array.isArray(points)||!points.length)return '';
   const fmt=p=>p[0].toFixed(1)+','+p[1].toFixed(1);
   if(points.length===1)return 'M'+fmt(points[0]);
   let path='M'+fmt(points[0]);
   for(let i=0;i<points.length-1;i++){
    const p0=points[Math.max(0,i-1)],p1=points[i],p2=points[i+1],p3=points[Math.min(points.length-1,i+2)];
    const cp1=[p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6];
    const cp2=[p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6];
    path+=' C'+fmt(cp1)+' '+fmt(cp2)+' '+fmt(p2);
   }
   return path;
  }
  function chartDateOrdinal(value){
   const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
   if(!match)return NaN;
   const time=Date.UTC(Number(match[1]),Number(match[2])-1,Number(match[3]));
   return Number.isFinite(time)?time/86400000:NaN;
  }
  function buildDatedHistory(a){
   const values=Array.isArray(a&&a.history)?a.history:[];
   const dates=Array.isArray(a&&a.historyDates)?a.historyDates:[];
   const byDate=new Map();
   for(let i=0;i<Math.min(values.length,dates.length);i++){
    const date=String(dates[i]||''),price=Number(values[i]),ordinal=chartDateOrdinal(date);
    if(Number.isFinite(ordinal)&&Number.isFinite(price)&&price>0)byDate.set(date,{date,ordinal,value:price});
   }
   const liveDate=String(chartAsOf||a&&(a.intradayHistoryDate||a.lastUpdateDate)||'');
   const liveOrdinal=chartDateOrdinal(liveDate),livePrice=Number(a&&a.price);
   const hasLiveSession=!!(a&&((String(a.intradayHistoryDate||'')===liveDate&&Array.isArray(a.intradayHistory)&&a.intradayHistory.length>1)||(Array.isArray(a.intradaySessions)&&a.intradaySessions.some(session=>session&&String(session.date)===liveDate))));
   if(Number.isFinite(liveOrdinal)&&Number.isFinite(livePrice)&&livePrice>0&&(byDate.has(liveDate)||hasLiveSession)){
    const current=byDate.get(liveDate);
    if(current)current.value=livePrice;
    else byDate.set(liveDate,{date:liveDate,ordinal:liveOrdinal,value:livePrice});
   }
   if(!byDate.size&&Number.isFinite(livePrice)&&livePrice>0&&chartAsOf){
    const ordinal=chartDateOrdinal(chartAsOf);
    if(Number.isFinite(ordinal))byDate.set(chartAsOf,{date:chartAsOf,ordinal,value:livePrice});
   }
   return [...byDate.values()].sort((x,y)=>x.ordinal-y.ordinal);
  }
  function chartDayProgress(a,date){
   if(!date||date!==chartAsOf)return 1;
   const match=String(chartTime||'').match(/^(\d{1,2}):(\d{2})/);
   if(!match)return 1;
   const minutes=Number(match[1])*60+Number(match[2]);
   if(a&&a.class==='crypto-spot')return Math.max(0,Math.min(1,minutes/1440));
   return Math.max(0,Math.min(1,(minutes-240)/960));
  }
  function seededDailyPath(a,open,close,date){
   const from=Math.max(.0000001,Number(open)||Number(close)||.01),to=Math.max(.0000001,Number(close)||from),count=40;
   let seed=2166136261,textSeed=String(a&&(a.id||a.ticker)||'ASSET')+'|'+String(date||'');
   for(let i=0;i<textSeed.length;i++){seed^=textSeed.charCodeAt(i);seed=Math.imul(seed,16777619);}
   const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed+.5)/4294967296;};
   let spare=null;
   const normal=()=>{
    if(spare!==null){const value=spare;spare=null;return value;}
    const u=Math.max(1e-12,random()),v=random(),r=Math.sqrt(-2*Math.log(u)),theta=2*Math.PI*v;
    spare=r*Math.sin(theta);return r*Math.cos(theta);
   };
   let wave;
   if(a&&a.class==='crypto-spot')wave=Math.min(.055,Math.max(.006,Number(a.annualVolatility||.9)/Math.sqrt(365)*.72));
   else if(a&&a.class==='bond')wave=.0032;
   else if(a&&a.class==='volatility-index')wave=.018;
   else if(a&&a.class==='volatility-etp')wave=.024;
   else wave=.009;
   const logMove=Math.log(to/from),increments=[];
   let cumulative=0;
   for(let i=1;i<count-1;i++){cumulative+=normal();increments.push(cumulative);}
   const terminal=increments.length?increments[increments.length-1]:0;
   const maxDeviation=Math.max(.000001,...increments.map((value,index)=>Math.abs(value-terminal*(index+1)/(count-1))));
   const prices=[from];
   for(let i=1;i<count-1;i++){
    const t=i/(count-1),bridge=increments[i-1]-terminal*t;
    prices.push(from*Math.exp(logMove*t+(bridge/maxDeviation)*wave));
   }
   prices.push(to);
   return prices;
  }
  function buildDatedSessions(a){
   const daily=buildDatedHistory(a),stored=Array.isArray(a&&a.intradaySessions)?a.intradaySessions:[];
   const byDate=new Map();
   stored.forEach(session=>{
    if(!session||!session.date||!Array.isArray(session.prices))return;
    const values=session.prices.map(Number).filter(v=>Number.isFinite(v)&&v>0);
    if(values.length)byDate.set(String(session.date),values);
   });
   const lastDate=String(a&&a.lastSessionHistoryDate||'');
   if(lastDate&&Array.isArray(a.lastSessionHistory)&&a.lastSessionHistory.length>1){
    byDate.set(lastDate,a.lastSessionHistory.map(Number).filter(v=>Number.isFinite(v)&&v>0));
   }
   const liveDate=String(a&&a.intradayHistoryDate||'');
   if(liveDate&&Array.isArray(a.intradayHistory)&&a.intradayHistory.length>1){
    byDate.set(liveDate,a.intradayHistory.map(Number).filter(v=>Number.isFinite(v)&&v>0));
   }
   return daily.map((point,index)=>{
    const previous=index>0?daily[index-1].value:point.value;
    let prices=byDate.get(point.date);
    const isCurrent=point.date===chartAsOf&&!!(a&&(String(a.intradayHistoryDate||'')===point.date||(Array.isArray(a.intradaySessions)&&a.intradaySessions.some(session=>session&&String(session.date)===point.date&&session.current))));
    if(!prices||prices.length<2)prices=seededDailyPath(a,previous,point.value,point.date);
    else prices=prices.slice();
    if(isCurrent&&Number(a&&a.price)>0){
     if(prices.length>1)prices[prices.length-1]=Number(a.price);
     else prices.push(Number(a.price));
    }
    return {date:point.date,ordinal:point.ordinal,prices,complete:!isCurrent,current:isCurrent};
   });
  }
  function chartHistory(a){
   const sessions=buildDatedSessions(a);
   if(!sessions.length)return {sessions:[],startOrdinal:NaN,endOrdinal:NaN,currentDate:''};
   const last=sessions[sessions.length-1],currentDate=last.date;
   const endOrdinal=last.ordinal+1;
   let startOrdinal=sessions[0].ordinal,visible=sessions;
   if(chartRange==='day'){
    visible=sessions.slice(-1);startOrdinal=visible[0].ordinal;
   }else if(chartRange==='3d'){
    visible=sessions.slice(-3);startOrdinal=visible[0].ordinal;
   }else if(chartRange==='month'){
    startOrdinal=endOrdinal-42;visible=sessions.filter(session=>session.ordinal>=startOrdinal&&session.ordinal<endOrdinal);
   }else if(chartRange==='year'){
    startOrdinal=endOrdinal-366;visible=sessions.filter(session=>session.ordinal>=startOrdinal&&session.ordinal<endOrdinal);
   }else if(chartRange==='all'){
    startOrdinal=sessions[0].ordinal;visible=sessions.filter(session=>session.ordinal<endOrdinal);
   }
   if(!visible.length)visible=sessions.slice(-1);
   return {sessions:visible,startOrdinal,endOrdinal,currentDate};
  }
  function chartRangeLabel(){
   return chartRange==='day'?'当天':chartRange==='3d'?'最近 3 天':chartRange==='month'?'最近一个月':chartRange==='year'?'最近一年':'全部历史';
  }
  function chartAxisDateLabel(date){
   if(!date)return '';
   return chartRange==='day'?'':chartRange==='3d'||chartRange==='month'?date.slice(5):date.slice(0,7);
  }
  function chartRenderPoints(history,a,w,h,left,right,top,bottom){
   const allValues=history.sessions.flatMap(session=>session.prices);
   const scale=chartScale(allValues),span=scale.max-scale.min||1;
   const count=history.sessions.length,dateSpan=Math.max(1,history.endOrdinal-history.startOrdinal);
   const maxPerDay=chartRange==='day'||chartRange==='3d'?900:chartRange==='month'?32:chartRange==='year'?12:5;
   const points=[];
   history.sessions.forEach((session,index)=>{
    const values=session.prices,sampled=fluctuationSeries(values,Math.min(values.length,maxPerDay));
    const progress=session.current?chartDayProgress(a,session.date):1;
    const slotIndex=chartRange==='3d'?index:(session.ordinal-history.startOrdinal);
    sampled.forEach(sample=>{
     const fraction=sample.index/Math.max(1,values.length-1);
     const dayProgress=session.current?progress*fraction:fraction;
     const normalized=chartRange==='day'?dayProgress:chartRange==='3d'?(slotIndex+dayProgress)/Math.max(1,count):(slotIndex+dayProgress)/dateSpan;
     points.push({date:session.date,ordinal:session.ordinal,session:index,value:sample.value,
      x:left+Math.max(0,Math.min(1,normalized))*(w-left-right),
      y:h-bottom-(sample.value-scale.min)/span*(h-top-bottom)});
    });
   });
   return {points,scale,allValues};
  }
  function smoothDatedPath(points){
   if(!points.length)return '';
   const groups=[];let group=[],priorSession=null;
   points.forEach(point=>{
    if(group.length&&point.session!==priorSession){groups.push(group);group=[];}
    group.push([point.x,point.y]);priorSession=point.session;
   });
   if(group.length)groups.push(group);
   return groups.map(smoothLinePath).join(' ');
  }
  function chartTickRows(history,a){
   const sessions=history.sessions;
   if(chartRange==='day'){
    const labels=a&&a.class==='crypto-spot'?['00:00','06:00','12:00','18:00','24:00']:['04:00','08:00','12:00','16:00','20:00'];
    return labels.map((label,index)=>({date:label,fraction:index/4,timeLabel:true}));
   }
   if(chartRange==='3d')return sessions.map((session,index)=>({date:session.date,fraction:(index+.5)/Math.max(1,sessions.length)}));
   const span=Math.max(1,history.endOrdinal-history.startOrdinal);
   const fractions=chartRange==='month'?[0,.333,.667,1]:[0,.25,.5,.75,1];
   return fractions.map(fraction=>{
    const target=history.startOrdinal+span*fraction;
    let nearest=sessions[0],distance=Infinity;
    sessions.forEach(session=>{const gap=Math.abs(session.ordinal-target);if(gap<distance){nearest=session;distance=gap;}});
    return {date:nearest.date,fraction};
   });
  }
  function assetSparkline(a){
   // Homepage mini-chart and the detail "当天" chart use the same single
   // intraday session. While it is live, reveal only the elapsed left-to-right
   // portion; after the session completes, keep that full session frozen.
   const sessions=buildDatedSessions(a);
   const session=sessions.length?sessions[sessions.length-1]:null;
   if(!session||!Array.isArray(session.prices)||!session.prices.length)return '';
   const values=session.prices.map(Number).filter(v=>Number.isFinite(v)&&v>0);
   if(values.length<2)return '';
   const progress=session.current?chartDayProgress(a,session.date):1;
   const sampled=fluctuationSeries(values,64);
   let min=Math.min.apply(null,values),max=Math.max.apply(null,values);
   if(max-min<1e-10){const mid=(max+min)/2;min=mid-.01;max=mid+.01;}
   const pad=(max-min)*.06;min=Math.max(0,min-pad);max+=pad;
   const pts=sampled.map(p=>[2+(p.index/Math.max(1,values.length-1))*progress*76,26-(p.value-min)/(max-min||1)*22]);
   const path=smoothLinePath(pts);
   const color=values[values.length-1]>=values[0]?'#d84d59':'#159568';
   return '<svg class="mm-row-spark" viewBox="0 0 80 30" preserveAspectRatio="none" aria-label="当日价格走势；从左向右推进"><path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function chartScale(values){
   let min=Math.min.apply(null,values),max=Math.max.apply(null,values),raw=max-min;
   if(!Number.isFinite(min)||!Number.isFinite(max)){min=0;max=1;raw=1;}
   const pad=raw>1e-12?raw*.08:Math.max(Math.abs(max)*.001,.01);
   return {min:Math.max(0,min-pad),max:max+pad};
  }
  function renderChart(a){
   const svg=one('chart');if(!svg||!a)return;
   const history=chartHistory(a),sessions=history.sessions;
   if(!sessions.length){svg.innerHTML='';return;}
   const w=720,h=252,left=30,right=14,top=22,bottom=46;
   const plotted=chartRenderPoints(history,a,w,h,left,right,top,bottom),points=plotted.points,scale=plotted.scale;
   const path=smoothDatedPath(points),tickRows=chartTickRows(history,a);
   const labels=tickRows.map((row,index)=>{
    const x=left+(w-left-right)*row.fraction;
    const anchor=tickRows.length===1?'middle':index===0?'start':index===tickRows.length-1?'end':'middle';
    return '<text x="'+x.toFixed(1)+'" y="'+(h-8)+'" text-anchor="'+anchor+'" fill="#8793a1" font-size="10">'+esc(row.timeLabel?row.date:chartAxisDateLabel(row.date))+'</text>';
   }).join('');
   const separators=chartRange==='3d'?sessions.slice(1).map((session,index)=>{
    const x=left+(w-left-right)*(index+1)/sessions.length;
    return '<line x1="'+x.toFixed(1)+'" y1="'+top+'" x2="'+x.toFixed(1)+'" y2="'+(h-bottom)+'" stroke="#aab4be" stroke-width="1" stroke-dasharray="3 5" opacity=".45"/>';
   }).join(''):'';
   svg.setAttribute('viewBox','0 0 720 252');
   svg.innerHTML='<line x1="'+left+'" y1="'+top+'" x2="'+(w-right)+'" y2="'+top+'" stroke="#edf1f5"/><line x1="'+left+'" y1="'+((top+h-bottom)/2)+'" x2="'+(w-right)+'" y2="'+((top+h-bottom)/2)+'" stroke="#edf1f5"/><line x1="'+left+'" y1="'+(h-bottom)+'" x2="'+(w-right)+'" y2="'+(h-bottom)+'" stroke="#edf1f5"/>'+separators+'<path d="'+path+'" fill="none" stroke="#3977c8" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><text x="'+left+'" y="14" fill="#8793a1" font-size="10">'+esc(formatPrice(a,scale.max))+'</text><text x="'+left+'" y="'+(h-bottom-5)+'" fill="#8793a1" font-size="10">'+esc(formatPrice(a,scale.min))+'</text>'+labels;
   one('chart-title').textContent=a.name+' · '+a.ticker+' · '+chartRangeLabel();
   rootEl.querySelectorAll('[data-mm-chart]').forEach(btn=>btn.classList.toggle('active',btn.getAttribute('data-mm-chart')===selectedId));
  }
  function drawDetailChart(a){
   const svg=one('detail-chart');if(!svg||!a)return;
   const history=chartHistory(a),sessions=history.sessions;
   if(!sessions.length){svg.innerHTML='';return;}
   const w=860,h=342,left=42,right=14,top=20,bottom=46;
   const plotted=chartRenderPoints(history,a,w,h,left,right,top,bottom),points=plotted.points,scale=plotted.scale;
   const path=smoothDatedPath(points),tickRows=chartTickRows(history,a);
   const labels=tickRows.map((row,index)=>{
    const x=left+(w-left-right)*row.fraction;
    const anchor=tickRows.length===1?'middle':index===0?'start':index===tickRows.length-1?'end':'middle';
    return '<text x="'+x.toFixed(1)+'" y="'+(h-9)+'" text-anchor="'+anchor+'" fill="#929ca8" font-size="11">'+esc(row.timeLabel?row.date:chartAxisDateLabel(row.date))+'</text>';
   }).join('');
   const separators=chartRange==='3d'?sessions.slice(1).map((session,index)=>{
    const x=left+(w-left-right)*(index+1)/sessions.length;
    return '<line x1="'+x.toFixed(1)+'" y1="'+top+'" x2="'+x.toFixed(1)+'" y2="'+(h-bottom)+'" stroke="#aab4be" stroke-width="1" stroke-dasharray="3 5" opacity=".45"/>';
   }).join(''):'';
   svg.setAttribute('viewBox','0 0 860 342');
   svg.innerHTML='<line x1="'+left+'" y1="'+top+'" x2="'+(w-right)+'" y2="'+top+'" stroke="#edf1f5"/><line x1="'+left+'" y1="'+((top+h-bottom)/2)+'" x2="'+(w-right)+'" y2="'+((top+h-bottom)/2)+'" stroke="#edf1f5"/><line x1="'+left+'" y1="'+(h-bottom)+'" x2="'+(w-right)+'" y2="'+(h-bottom)+'" stroke="#edf1f5"/>'+separators+'<path d="'+path+'" fill="none" stroke="#4b93e5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><text x="'+left+'" y="13" fill="#929ca8" font-size="11">'+esc(formatPrice(a,scale.max))+'</text><text x="'+left+'" y="'+(h-bottom-5)+'" fill="#929ca8" font-size="11">'+esc(formatPrice(a,scale.min))+'</text>'+labels;
  }
  function renderAssetDetail(a,d,assets){
   const panel=one('detail-overlay');if(!panel)return;
   if(!a){panel.hidden=true;return;}
   panel.hidden=false;
   const assetSelect=one('detail-asset-select'),assetRows=Array.isArray(assets)?assets:[];
   if(assetSelect){
    const signature=assetRows.map(item=>String(item.id)+'|'+String(item.ticker||'')+'|'+String(item.name||'')).join(';');
    if(assetSelect.getAttribute('data-options-signature')!==signature){
     assetSelect.innerHTML=assetRows.map(item=>'<option value="'+esc(item.id)+'">'+esc(item.ticker||item.name)+' · '+esc(item.name||'')+'</option>').join('');
     assetSelect.setAttribute('data-options-signature',signature);
    }
    assetSelect.value=String(a.id);
   }
   const q=bridge.quote(a.id)||{},isCrypto=a.class==='crypto-spot',isVix=a.class==='volatility-index';
   one('detail-name').textContent=a.name||a.ticker;
   one('detail-ticker').textContent=(a.ticker||'')+' · '+(a.kind||'资产');
   one('detail-date').textContent=d.asOf||'';
   one('detail-price').textContent=formatPrice(a,a.price);
   one('detail-change').textContent=pct(a.change);
   one('detail-change').className='mm-detail-change '+(Number(a.change)>=0?'mm-up':'mm-down');
   one('detail-meta').textContent=(a.tradable?'可交易':'观察指标')+' · '+(isCrypto?'全天候 24/7 报价':'按模拟市场交易时段报价')+' · '+(a.class==='bond'?'美国国债 ETF':a.class==='sector-etf'?'行业 ETF':a.class==='equity-index'?'指数 ETF':a.class==='volatility-index'?'波动率观察指数':a.class==='volatility-etp'?'波动率 ETP':'现货资产');
   const stats=[['买一 / Bid',q.bid!==undefined?formatPrice(a,q.bid):'—'],['卖一 / Ask',q.ask!==undefined?formatPrice(a,q.ask):'—'],['报价差',q.spreadBps!==undefined?Number(q.spreadBps).toFixed(1)+' bps':'—'],['历史数据点',String((a.history||[]).length)],['前收参考价',formatPrice(a,a.prevClose!==undefined?a.prevClose:a.price)],['资产类别',a.kind||a.class||'—']];
   if(a.class==='bond'){
    const y=(d.yieldCurve||[]).find(x=>x.key===a.maturity);
    stats.push(['期限',a.maturity||'—'],['收益率参考',y?Number(y.yield).toFixed(2)+'%':'随收益率曲线定价'],['修正久期',Number(a.duration||0).toFixed(2)],['凸性',Number(a.convexity||0).toFixed(1)]);
   }else if(isCrypto){
    stats.push(['上市日期',a.listedFrom||'—'],['年化波动率假设',Number(a.annualVolatility||0)*100?((Number(a.annualVolatility)||0)*100).toFixed(0)+'%':'—'],['日均流动性参数',money(a.dailyLiquidityUsd)],['数量精度',String(Number(a.precision)||6)+' 位小数']);
   }else if(a.class==='sector-etf')stats.push(['跟踪板块',a.sector||'—'],['资产构成','对应行业上市公司股票篮子']);
   else if(a.class==='equity-index')stats.push(['跟踪对象','模拟宽基股票指数']);
   else if(a.class==='volatility-index')stats.push(['指标含义','市场隐含风险观察值'],['可否直接下单','不可直接交易']);
   one('detail-stats').innerHTML=stats.map(x=>'<div class="mm-detail-stat"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+'</b></div>').join('');
   drawDetailChart(a);
   one('detail-range-tabs').querySelectorAll('[data-mm-detail-range]').forEach(button=>button.classList.toggle('active',button.getAttribute('data-mm-detail-range')===chartRange));
   const actions=one('detail-actions'),qty=one('detail-overlay').querySelector('[data-mm-detail-quantity]');
   one('detail-trade').style.display=a.tradable?'block':'none';
   const priorDetailAsset=qty.getAttribute('data-mm-qty-asset');
   qty.step=isCrypto?'0.00000001':'1';qty.min=isCrypto?'0.00000001':'1';
   if(priorDetailAsset!==a.id){qty.value=isCrypto?'0.01':'10';qty.setAttribute('data-mm-qty-asset',a.id);}
   actions.innerHTML=isCrypto?'<button type="button" data-mm-detail-action="buy">买入</button><button type="button" data-mm-detail-action="sell">卖出</button>':isVix?'':'<button type="button" data-mm-detail-action="buy">买入</button><button type="button" data-mm-detail-action="sell">卖出</button><button type="button" data-mm-detail-action="short">做空</button><button type="button" data-mm-detail-action="cover">回补</button>';
   one('detail-note').textContent=isCrypto?'加密货币现货 24/7 连续报价，最多支持 8 位小数；不支持裸做空或杠杆。交易和持仓与主站账户共享。':a.class==='bond'?'国债 ETF 的价格受对应期限收益率变化、久期和凸性影响；这里显示的是模拟 ETF 报价，不是直接持有到期的单只国债。':isVix?'VIX 类指标用于观察市场风险水平，不是可直接买卖的证券。':'行情、成交、现金及持仓由主站账户统一管理。';
  }
  function render(){
   if(disposed)return;
   const d=bridge.dashboard(),allAssets=bridge.instruments(),assets=allAssets.filter(cfg.filter),tradable=assets.filter(a=>a.tradable),assetIds=new Set(assets.map(a=>a.id));
   chartAsOf=String(d.asOf||'');chartTime=String(d.asOfTime||'');
   const positions=bridge.positionRows().filter(p=>assetIds.has(p.id));
   one('asof').textContent=d.asOf||'模拟时间由主站统一提供';
   one('cycle').textContent='经济周期 · '+String(d.cycle||'未分类');
   const find=id=>assets.find(a=>a.id===id);
   let metrics=[];
   if(category==='crypto'){
    const btc=find('MM_CRYPTO_BTC'),eth=find('MM_CRYPTO_ETH');
    metrics=[['已上市币种',assets.length+' 种','按模拟历史上市日期开放',0],['比特币 BTC',btc?formatPrice(btc,btc.price):'尚未上市',btc?pct(btc.change):'等待上市',btc?btc.change:0],['以太坊 ETH',eth?formatPrice(eth,eth.price):'尚未上市',eth?pct(eth.change):'2015-08-07 起开放',eth?eth.change:0],['交易时间','24 / 7','周末与美股休市期间继续报价',0]];
   }else if(category==='etf'){
    const broad=find('MM_INDEX'),industry=assets.filter(a=>a.class==='sector-etf');
    metrics=[['宽基 ETF',broad?money(broad.price):'—',broad?pct(broad.change):'主指数跟踪',broad?broad.change:0],['行业 ETF',industry.length+' 只','按行业股票篮子生成',0],['覆盖行业',d.sectors.length+' 个','来源于现有公司行业分类',0],['账户现金',money(d.cash),'共用主站现金',0]];
   }else if(category==='volatility'){
    const vix=find('MM_VIX'),vol=find('MM_VOL_ETP'),risk=d.riskTransmission||{};
    metrics=[['VIX',vix?Number(vix.price).toFixed(2):'—','不可直接交易的风险指标',vix?Number(vix.change):0],['VOL',vol?money(vol.price):'—', '可交易波动率 ETP',vol?Number(vol.change):0],['实际波动率',Number(d.realizedVol||0).toFixed(2)+'%','根据市场实际波动估算',0],['波动率系数',mult(risk.volatilityMultiplier),'传导至个股波动率',0]];
   }else{
    const y3=d.yieldCurve.find(v=>v.key==='3M'),y10=d.yieldCurve.find(v=>v.key==='10Y'),y20=y10?Number(y10.yield)+.13:null;
    metrics=[['政策利率',Number(d.policyRate).toFixed(2)+'%','央行政策利率',0],['3M 国债收益率',y3?Number(y3.yield).toFixed(2)+'%':'—','短期利率锚',0],['10Y 国债收益率',y10?Number(y10.yield).toFixed(2)+'%':'—','长期基准收益率',0],['20Y 国债收益率',y20!==null?y20.toFixed(2)+'%':'—','长久期模拟收益率',0]];
   }
   one('metrics').innerHTML=metrics.map(r=>'<div class="mm-card"><div class="mm-label">'+esc(r[0])+'</div><div class="mm-value">'+esc(r[1])+'</div><div class="mm-label '+(r[3]>0?'mm-down':r[3]<0?'mm-up':'')+'">'+esc(r[2])+'</div></div>').join('');
   one('cash').textContent=money(d.cash);
   const quantityInput=one('quantity');
   if(category==='crypto'){
    if(quantityInput.step!=='0.00000001'){quantityInput.step='0.00000001';quantityInput.min='0.00000001';quantityInput.value='0.01';}
    one('actions').innerHTML='<button class="mm-btn mm-buy" data-mm-action="buy">买入</button><button class="mm-btn mm-sell" data-mm-action="sell">卖出</button>';
   }else{
    if(quantityInput.step!=='1'){quantityInput.step='1';quantityInput.min='1';quantityInput.value='10';}
    one('actions').innerHTML='<button class="mm-btn mm-buy" data-mm-action="buy">买入</button><button class="mm-btn mm-sell" data-mm-action="sell">卖出</button><button class="mm-btn mm-short" data-mm-action="short">做空</button><button class="mm-btn" data-mm-action="cover">回补</button>';
   }
   if(!assets.some(a=>a.id===selectedId))selectedId=assets.length?assets[0].id:'';
   if(!tradable.some(a=>a.id===selectedTradeId))selectedTradeId=tradable.length?tradable[0].id:'';
   one('asset-select').innerHTML=tradable.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.ticker)+' · '+esc(a.name)+'</option>').join('');
   one('asset-select').value=selectedTradeId;
   const showFeatured=['crypto','etf','bonds','volatility'].includes(category);
   one('crypto-cards').style.display=showFeatured?'grid':'none';
   const cryptoPriority=['MM_CRYPTO_BTC','MM_CRYPTO_ETH','MM_CRYPTO_SOL','MM_CRYPTO_XRP','MM_CRYPTO_BNB','MM_CRYPTO_DOGE','MM_CRYPTO_LTC','MM_CRYPTO_ADA','MM_CRYPTO_BCH'].map(find).filter(Boolean);
   const featuredAssets=(category==='crypto'?cryptoPriority:assets).slice(0,3);
   one('crypto-cards').innerHTML=showFeatured?featuredAssets.map(a=>'<button type="button" class="mm-crypto-card" data-mm-select="'+esc(a.id)+'"><b>'+esc(a.name)+' · '+esc(a.ticker)+'</b><strong>'+esc(formatPrice(a,a.price))+'</strong><small class="'+sign(a.change)+'">'+pct(a.change)+'</small>'+assetSparkline(a)+'</button>').join(''):'';
   one('assets').innerHTML=assets.map(a=>'<tr class="mm-asset-row" data-mm-select="'+esc(a.id)+'" tabindex="0" role="button" aria-label="打开 '+esc(a.ticker)+' 详情"><td><span class="mm-asset">'+esc(a.name)+'</span><span class="mm-ticker">'+esc(a.ticker)+'</span></td><td><div class="mm-price-cell">'+assetSparkline(a)+'<b class="mm-row-price">'+esc(formatPrice(a,a.price))+'</b></div></td><td class="'+sign(a.change)+'">'+pct(a.change)+'</td><td>'+esc(a.kind)+'</td></tr>').join('')||'<tr><td colspan="4" class="mm-muted">当前类别暂无资产</td></tr>';
   const chartChoices=assets.slice(0,category==='etf'?4:3);
   one('chart-tabs').innerHTML=chartChoices.map(a=>'<button class="mm-btn mm-tab" data-mm-chart="'+esc(a.id)+'">'+esc(a.ticker)+'</button>').join('');
   rootEl.querySelectorAll('[data-mm-range]').forEach(button=>button.classList.toggle('active',button.getAttribute('data-mm-range')===chartRange));
   renderChart(find(selectedId)||assets[0]);
   if(category==='crypto'){
    one('curve').innerHTML='';
    one('detail').innerHTML='<div class="mm-row"><span class="mm-muted">交易机制</span><b>现货 · 24/7</b></div><div class="mm-row"><span class="mm-muted">支持数量精度</span><b>最多 8 位小数</b></div><div class="mm-row"><span class="mm-muted">做空 / 杠杆</span><b>不支持</b></div><div class="mm-note">加密货币独立于美股交易日历运行，按币种上市日期开放。价格由自身波动、比特币共同波动因子及宏观风险偏好共同驱动；当前仅模拟现货，不含交易所资金费率、链上转账或真实托管。</div>';
   }else if(category==='bonds'){
    one('curve').innerHTML=d.yieldCurve.map(v=>'<div><small>'+esc(v.label)+'</small><b>'+Number(v.yield).toFixed(2)+'%</b></div>').join('');
    one('detail').innerHTML='<div class="mm-row"><span class="mm-muted">收益率变化对债券价格的影响</span><b>久期 + 凸性</b></div><div class="mm-note">收益率上升通常压低存量债券价格；期限越长，对利率变化通常越敏感。</div>';
   }else if(category==='volatility'){
    const risk=d.riskTransmission||{},riskRows=[['风险偏好',risk.riskAppetiteSignal<-.15?'偏防御':'中性 / 偏积极'],['个股波动系数',mult(risk.volatilityMultiplier)],['报价差系数',mult(risk.spreadMultiplier)],['盘口深度系数',mult(risk.depthMultiplier)]];
    one('curve').innerHTML='';
    one('detail').innerHTML=riskRows.map(r=>'<div class="mm-row"><span class="mm-muted">'+esc(r[0])+'</span><b>'+esc(r[1])+'</b></div>').join('')+'<div class="mm-note">VIX 从指数盘中波动、隔夜跳空和宏观压力指标估算；VOL 根据 VIX 变化和持有损耗模拟。</div>';
   }else{
    one('curve').innerHTML='';
    one('detail').innerHTML=(d.sectors||[]).map(s=>'<div class="mm-bar-row"><b>'+esc(s.sector)+'</b><div class="mm-track"><i style="width:'+Math.max(3,Math.abs(s.flow)*100)+'%;background:'+(s.flow>=0?'#159568':'#d84d59')+'"></i></div><b class="'+(s.flow>=0?'mm-up':'mm-down')+'">'+(s.flow>=0?'+':'')+(s.flow*100).toFixed(0)+' flow</b></div>').join('')||'<span class="mm-muted">暂无行业轮动数据</span>';
   }
   one('positions').innerHTML=positions.map(p=>{
    const lines=[];
    if(p.longQty>0)lines.push('<div class="mm-position"><div class="mm-row"><b>'+esc(p.ticker)+' · 多仓</b><span>'+esc(p.unit==='币'?Number(p.longQty).toFixed(8)+' 币':String(p.longQty)+' 份')+'</span></div><div class="mm-row mm-muted"><span>成本 '+money(p.longAvg)+' · 现价 '+formatPrice(find(p.id),p.price)+'</span><b class="'+sign(p.longPnl)+'">'+money(p.longPnl)+'</b></div><div class="mm-row" style="margin-top:5px"><span class="mm-muted">市值 '+money(p.longValue)+'</span><button class="mm-btn mm-sell" data-mm-close="'+esc(p.id)+'" data-mm-side="sell">全额卖出</button></div></div>');
    if(p.shortQty>0)lines.push('<div class="mm-position"><div class="mm-row"><b>'+esc(p.ticker)+' · 空头</b><span>'+esc(String(p.shortQty))+' 份</span></div><div class="mm-row mm-muted"><span>成本 '+money(p.shortAvg)+' · 现价 '+formatPrice(find(p.id),p.price)+'</span><b class="'+sign(p.shortPnl)+'">'+money(p.shortPnl)+'</b></div><div class="mm-row" style="margin-top:5px"><span class="mm-muted">空头负债 '+money(p.shortLiability)+'</span><button class="mm-btn" data-mm-close="'+esc(p.id)+'" data-mm-side="cover">全额回补</button></div></div>');
    return lines.join('');
   }).join('')||'<div class="mm-muted">本类别暂无持仓</div>';
   if(lastError){one('status').textContent=lastError;one('status').className='mm-status error';}
   renderAssetDetail(assets.find(a=>a.id===selectedDetailId)||null,d,assets);
  }
  function submit(order){
   const result=bridge.executeOrder(order),status=one('status');
   if(!result.ok){lastError=result.error||'订单未执行。';status.textContent=lastError;status.className='mm-status error';if(typeof opt.onError==='function')opt.onError(result);return result;}
   lastError='';status.textContent='已执行：'+result.instrument.ticker+' '+result.quantity+(category==='crypto'?' 币':' 份')+' · '+formatPrice(result.instrument,result.price);status.className='mm-status success';
   if(typeof opt.onChange==='function')opt.onChange(result);render();return result;
  }
  function onClick(e){
   const range=e.target.closest('[data-mm-range]');if(range){chartRange=range.getAttribute('data-mm-range');render();return;}
   const chart=e.target.closest('[data-mm-chart]');if(chart){selectedId=chart.getAttribute('data-mm-chart');render();return;}
   const select=e.target.closest('[data-mm-select]');if(select){selectedId=select.getAttribute('data-mm-select');selectedDetailId=selectedId;const a=bridge.instruments().find(x=>x.id===selectedId);if(a&&a.tradable)selectedTradeId=selectedId;render();return;}
   const close=e.target.closest('[data-mm-close]');if(close){const id=close.getAttribute('data-mm-close'),side=close.getAttribute('data-mm-side'),p=bridge.positionRows().find(x=>x.id===id);if(!p)return;submit({instrumentId:id,side,quantity:side==='sell'?p.longQty:p.shortQty});return;}
   const action=e.target.closest('[data-mm-action]');if(action)submit({instrumentId:one('asset-select').value,side:action.getAttribute('data-mm-action'),quantity:one('quantity').value});
  }
  rootEl.addEventListener('click',onClick);
  rootEl.addEventListener('keydown',function(e){if((e.key==='Enter'||e.key===' ')&&e.target.closest('[data-mm-select].mm-asset-row')){e.preventDefault();e.target.closest('[data-mm-select].mm-asset-row').click();}});
  function onDetailClick(e){
   const range=e.target.closest('[data-mm-detail-range]');if(range){chartRange=range.getAttribute('data-mm-detail-range');render();return;}
   const back=e.target.closest('[data-mm-detail-close]');if(back){selectedDetailId='';render();return;}
   const action=e.target.closest('[data-mm-detail-action]');if(action){e.preventDefault();const detailStatus=one('detail-status'),quantity=one('detail-overlay').querySelector('[data-mm-detail-quantity]').value;if(!selectedDetailId){detailStatus.textContent='请先选择一种资产。';detailStatus.className='mm-status error';return;}detailStatus.textContent='正在提交订单…';detailStatus.className='mm-status';const result=submit({instrumentId:selectedDetailId,side:action.getAttribute('data-mm-detail-action'),quantity});if(result.ok){detailStatus.textContent='订单已成交：'+result.instrument.ticker+' · '+result.quantity+(category==='crypto'?' 币':' 份');detailStatus.className='mm-status success';}else{detailStatus.textContent=result.error||'订单未执行，请检查数量和可用现金。';detailStatus.className='mm-status error';}}
  }
  if(detailOverlay){
   detailOverlay.addEventListener('click',onDetailClick);
   const assetSelect=one('detail-asset-select');
   if(assetSelect)assetSelect.addEventListener('change',()=>{selectedDetailId=assetSelect.value;selectedId=selectedDetailId;render();});
  }
  render();
  return {render,submit,destroy(){disposed=true;rootEl.removeEventListener('click',onClick);if(detailOverlay&&detailOverlay.parentNode)detailOverlay.parentNode.removeChild(detailOverlay);container.innerHTML='';}};
 }
 return {mount};
});