(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.FuturesMarketUI=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const money=v=>'$'+Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 const pct=v=>(Number(v)>=0?'+':'')+Number(v||0).toFixed(2)+'%';
 const sign=v=>Number(v)>=0?'fu-up':'fu-down';
 function mount(container,bridge,options){
  if(!container||!bridge)throw new Error('FuturesMarketUI requires a container and bridge.');
  const opt=options||{};let selectedId='MES',lastError='',disposed=false,detailOpen=false,chartRange='day',chartAsOf='',chartTime='';
  const css='<style>'+
   '.fu-root{color:#17202b;font:13px/1.55 system-ui,-apple-system,"PingFang SC",sans-serif}.fu-root *{box-sizing:border-box}.fu-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:12px}.fu-title{font-size:21px;font-weight:850}.fu-note{font-size:11px;color:#7b8794;margin-top:3px}.fu-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.fu-card,.fu-panel{background:#fff!important;color:#17202b;border:1px solid #e8ecf0;border-radius:12px;min-width:0}.fu-card{padding:12px}.fu-card span{display:block;color:#9aa3ae;font-size:11px}.fu-card b{display:block;font-size:19px;margin-top:4px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.fu-layout{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(270px,.85fr);gap:10px;margin-top:12px}.fu-layout>div:last-child>section:first-child{display:none!important}.fu-head{padding:12px 14px;border-bottom:1px solid #e8ecf0;font-weight:800;display:flex;align-items:center;justify-content:space-between;gap:9px}.fu-body{padding:12px 14px}.fu-table-wrap{overflow:auto}.fu-table{width:100%;border-collapse:collapse}.fu-table th,.fu-table td{padding:10px 9px;border-bottom:1px solid #e8ecf0;text-align:right;font-size:12px;white-space:nowrap}.fu-table th:first-child,.fu-table td:first-child{text-align:left}.fu-table th{color:#9aa3ae;font-size:10px}.fu-asset-row{cursor:pointer;transition:background .12s}.fu-asset-row:hover,.fu-asset-row:focus{background:#f8fafc;outline:none}.fu-price-cell{display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:132px}.fu-row-spark{display:block;width:70px;height:30px;flex:none}.fu-row-price{font-weight:750;font-variant-numeric:tabular-nums}.fu-muted{color:#7b8794;font-size:11px}.fu-symbol{font-weight:800}.fu-tag{display:inline-block;padding:3px 7px;border-radius:6px;background:#f0f3f6;color:#66717d;font-size:10px}.fu-btn{border:1px solid #dfe4e9;background:#fff;color:#263746;border-radius:8px;padding:8px 11px;font:inherit;cursor:pointer}.fu-btn:disabled{opacity:.42;cursor:not-allowed}.fu-btn.active{background:#eaf3ff;border-color:#b9d4f1;color:#2468a8}.fu-long{background:#eff8f3;border-color:#b9dfcd;color:#147b56}.fu-short{background:#fff1f2;border-color:#ecc7cb;color:#b43e49}.fu-close{background:#f3f5f7}.fu-select,.fu-input{width:100%;border:1px solid #dfe4e9;background:#fff;color:#17202b;border-radius:8px;padding:9px;margin:5px 0 11px;font:inherit}.fu-form{display:grid;grid-template-columns:1fr 1fr;gap:8px}.fu-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}.fu-status{min-height:20px;margin:8px 0;font-size:11px;color:#9aa3ae}.fu-status.error{color:#f07a87}.fu-status.success{color:#50ca9b}.fu-chart{display:block;width:100%;height:auto}.fu-position{padding:11px 0;border-bottom:1px solid #e8ecf0}.fu-position:last-child{border:0}.fu-row{display:flex;align-items:center;justify-content:space-between;gap:9px}.fu-up{color:#159568}.fu-down{color:#d83252}.fu-small{font-size:10px;color:#7b8794}.fu-explain{margin-top:9px;font-size:10px;line-height:1.55;color:#87919c}@media(max-width:760px){.fu-layout{grid-template-columns:1fr}.fu-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.fu-body{padding:11px}.fu-card b{font-size:17px}}'+
   '</style>';
  container.innerHTML=css+'<section class="fu-root" data-fu-root>'+
   '<div class="fu-top"><div><div class="fu-title">期货市场</div><div class="fu-note" data-fu="asof">模拟合约 · USD</div></div><span class="fu-tag" data-fu="statusTag">周日—周五开放 · 周六休市</span></div>'+
   '<div class="fu-grid" data-fu="metrics"></div>'+
   '<div class="fu-layout"><div style="display:grid;gap:10px;align-content:start">'+
   '<section class="fu-panel"><div class="fu-head"><span>连续主力合约</span><span class="fu-muted">模拟前月 / 现金结算</span></div><div class="fu-table-wrap"><table class="fu-table"><thead><tr><th>合约</th><th>最新价 / 走势</th><th>涨跌</th><th>到期日</th></tr></thead><tbody data-fu="table"></tbody></table></div></section>'+
   '<section class="fu-panel"><div class="fu-head"><span data-fu="chartTitle">合约走势</span><div class="fu-detail-actions" style="display:flex;align-items:center;gap:4px;margin:0;max-width:170px"><button class="fu-btn" type="button" data-fu-range="day">当天</button><button class="fu-btn" type="button" data-fu-range="3d">3天</button><button class="fu-btn" type="button" data-fu-range="month">一个月</button><button class="fu-btn" type="button" data-fu-range="year">一年</button><button class="fu-btn" type="button" data-fu-range="all">历史</button></div></div><div class="fu-body"><svg class="fu-chart" data-fu="chart" viewBox="0 0 720 220" role="img" aria-label="期货价格历史走势"></svg></div></section>'+
   '<section class="fu-panel"><div class="fu-head">合约规格</div><div class="fu-body" data-fu="specs"></div></section>'+
   '</div><div style="display:grid;gap:10px;align-content:start">'+
   '<section class="fu-panel"><div class="fu-head">期货交易台 <span class="fu-muted">共用账户</span></div><div class="fu-body">'+
   '<label class="fu-muted">选择合约</label><select class="fu-select" data-fu="select"></select>'+
   '<label class="fu-muted">合约张数</label><input class="fu-input" data-fu="quantity" type="number" min="1" max="1000" step="1" value="1">'+
   '<div class="fu-row"><span class="fu-muted">参考名义金额</span><b data-fu="notional">—</b></div><div class="fu-row" style="margin-top:6px"><span class="fu-muted">预计初始保证金</span><b data-fu="initial">—</b></div><div class="fu-row" style="margin-top:6px"><span class="fu-muted">预计手续费</span><b data-fu="fee">—</b></div>'+
   '<div class="fu-actions" style="margin-top:12px"><button class="fu-btn fu-long" data-fu-action="long">开多</button><button class="fu-btn fu-short" data-fu-action="short">开空</button><button class="fu-btn fu-close" data-fu-action="close">平仓</button><button class="fu-btn" data-fu-action="refresh">刷新报价</button></div>'+
   '<div class="fu-status" data-fu="message" aria-live="polite"></div><div class="fu-row"><span class="fu-muted">可用现金</span><b data-fu="cash">—</b></div><div class="fu-row"><span class="fu-muted">已锁定保证金</span><b data-fu="collateral">—</b></div>'+
   '<div class="fu-explain">开仓时从现金中转出初始保证金；每个模拟行情跳动按合约乘数结算盈亏。保证金低于维持要求时自动强平。当前采用现金结算的连续主力模拟合约，不进行实物交割。</div>'+
   '</div></section>'+
   '<section class="fu-panel"><div class="fu-head">期货持仓 <span class="fu-muted" data-fu="positionCount">0 笔</span></div><div class="fu-body" data-fu="positions"><div class="fu-muted">暂无期货持仓</div></div></section>'+
   '<section class="fu-panel"><div class="fu-head">最近结算 <span class="fu-muted" data-fu="settlementCount">0 笔</span></div><div class="fu-table-wrap"><table class="fu-table"><thead><tr><th>时间</th><th>合约</th><th>张数</th><th>结算盈亏</th><th>结算价</th></tr></thead><tbody data-fu="settlements"><tr><td colspan="5" class="fu-muted">暂无期货结算记录</td></tr></tbody></table></div></section>'+
   '</div></div></section>';
  let detailOverlay=null;
  const root=container.querySelector('[data-fu-root]'),one=k=>k==='detailOverlay'?detailOverlay:k.indexOf('detail')===0&&detailOverlay?detailOverlay.querySelector('[data-fu="'+k+'"]'):root.querySelector('[data-fu="'+k+'"]');
  root.insertAdjacentHTML('beforeend','<style>.fu-detail-overlay{position:fixed;inset:0;z-index:9999;display:flex;justify-content:center;background:rgba(23,32,43,.35)}.fu-detail-overlay[hidden]{display:none!important}.fu-detail-sheet{width:min(920px,100%);height:100%;overflow:auto;background:#fff;color:#17202b;border-left:1px solid #e8ecf0;border-right:1px solid #e8ecf0}.fu-detail-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;flex-wrap:wrap;gap:12px;padding:13px 16px;background:rgba(255,255,255,.97);border-bottom:1px solid #e8ecf0;backdrop-filter:blur(14px)}.fu-detail-back{border:0;background:transparent;color:#17202b;font-size:25px;padding:0 6px}.fu-detail-head b{font-size:17px}.fu-detail-head small{display:block;color:#7b8794}\n.fu-detail-select{width:auto;min-width:115px;max-width:205px;flex:0 1 205px;margin:0;padding:7px 8px;font-size:12px}.fu-detail-body{padding:15px}.fu-detail-quote{font-size:31px;font-weight:850;font-variant-numeric:tabular-nums}.fu-detail-change{font-weight:750;margin-left:9px}.fu-detail-meta{font-size:11px;color:#7b8794;margin-top:6px}.fu-detail-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:14px 0}.fu-detail-cell{border:1px solid #e8ecf0;background:#f6f8fa;border-radius:9px;padding:10px;min-width:0}.fu-detail-cell span{display:block;color:#7b8794;font-size:10px;margin-bottom:5px}.fu-detail-cell b{font-size:14px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.fu-detail-chartbox,.fu-detail-order{border:1px solid #e8ecf0;background:#f6f8fa;border-radius:11px;padding:12px;margin:12px 0}.fu-detail-chartbox svg{width:100%;height:auto;display:block}.fu-detail-order h3{margin:0 0 10px;font-size:14px}.fu-detail-order label{display:block;color:#7b8794;font-size:11px;margin:8px 0 4px}.fu-detail-order input{width:100%;padding:11px;border:1px solid #dfe4e9;border-radius:8px;background:#fff;color:#17202b}.fu-detail-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:10px}.fu-detail-actions button{padding:11px;border-radius:9px;border:1px solid #dfe4e9;background:#fff;color:#263746;font:inherit;font-weight:750}.fu-detail-actions [data-fu-detail-action="long"]{background:#eff8f3;border-color:#b9dfcd;color:#147b56}.fu-detail-actions [data-fu-detail-action="short"]{background:#fff1f2;border-color:#ecc7cb;color:#b43e49}.fu-detail-note{font-size:10px;line-height:1.55;color:#7b8794;margin-top:10px}@media(max-width:600px){.fu-detail-body{padding:12px}.fu-detail-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.fu-detail-quote{font-size:27px}}</style><div class="fu-detail-overlay" data-fu="detailOverlay" hidden><section class="fu-detail-sheet"><header class="fu-detail-head"><button class="fu-detail-back" type="button" data-fu-detail-close aria-label="返回">‹</button><div style="flex:1;min-width:0"><b data-fu="detailName">合约详情</b><small data-fu="detailCode"></small></div><select class="fu-select fu-detail-select" data-fu="detailSelect" data-fu-detail-select aria-label="切换期货合约"></select><span class="fu-muted" data-fu="detailDate"></span></header><div class="fu-detail-body"><div><span class="fu-detail-quote" data-fu="detailPrice">—</span><span class="fu-detail-change" data-fu="detailChange"></span></div><div class="fu-detail-meta" data-fu="detailMeta"></div><div class="fu-detail-grid" data-fu="detailGrid"></div><section class="fu-detail-chartbox"><div class="fu-head" style="padding:0 0 10px;border:0">连续合约走势 <div class="fu-detail-actions" style="display:flex;align-items:center;gap:4px;margin:0;max-width:170px"><button class="fu-btn" type="button" data-fu-detail-range="day">当天</button><button class="fu-btn" type="button" data-fu-detail-range="3d">3天</button><button class="fu-btn" type="button" data-fu-detail-range="month">一个月</button><button class="fu-btn" type="button" data-fu-detail-range="year">一年</button><button class="fu-btn" type="button" data-fu-detail-range="all">历史</button></div></div><svg data-fu="detailChart" viewBox="0 0 720 240" role="img" aria-label="期货合约走势"></svg></section><section class="fu-detail-order"><h3>期货交易</h3><label>合约张数</label><input data-fu="detailQuantity" type="number" min="1" max="1000" step="1" value="1"><div class="fu-detail-actions"><button type="button" data-fu-detail-action="long">开多</button><button type="button" data-fu-detail-action="short">开空</button><button type="button" data-fu-detail-action="close">平仓</button></div><div class="fu-status" data-fu="detailMessage" aria-live="polite"></div><div class="fu-detail-note">合约详情展示连续主力合约的当前月份合约代码、到期日、乘数、保证金和展期成本。开仓及平仓仍使用同一个主站账户。</div></section></div></section></div>');
  detailOverlay=root.querySelector('[data-fu="detailOverlay"]');if(detailOverlay)document.body.appendChild(detailOverlay);
  function price(v){return '$'+Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});}
  function futuresDateOrdinal(value){
   const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
   if(!match)return NaN;
   const time=Date.UTC(Number(match[1]),Number(match[2])-1,Number(match[3]));
   return Number.isFinite(time)?time/86400000:NaN;
  }
  function futuresDatedHistory(a){
   const values=Array.isArray(a&&a.history)?a.history:[];
   const dates=Array.isArray(a&&a.historyDates)?a.historyDates:[];
   const byDate=new Map();
   for(let i=0;i<Math.min(values.length,dates.length);i++){
    const date=String(dates[i]||''),value=Number(values[i]),ordinal=futuresDateOrdinal(date);
    if(Number.isFinite(ordinal)&&Number.isFinite(value)&&value>0)byDate.set(date,{date,ordinal,value});
   }
   const liveDate=String(chartAsOf||a&&(a.lastDate||'')||''),liveOrdinal=futuresDateOrdinal(liveDate),livePrice=Number(a&&a.price);
   if(Number.isFinite(liveOrdinal)&&Number.isFinite(livePrice)&&livePrice>0&&((a&&a.tradable)||byDate.has(liveDate)||String(a&&a.lastDate||'')===liveDate)){
    const current=byDate.get(liveDate);
    if(current)current.value=livePrice;
    else byDate.set(liveDate,{date:liveDate,ordinal:liveOrdinal,value:livePrice});
   }
   return [...byDate.values()].sort((x,y)=>x.ordinal-y.ordinal);
  }
  function futuresDayProgress(a,date){
   if(!date||date!==chartAsOf)return 1;
   const match=String(chartTime||'').match(/^(\d{1,2}):(\d{2})/);
   if(!match||!a||!a.tradable)return 1;
   const minutes=Number(match[1])*60+Number(match[2]);
   const sinceSessionOpen=(minutes-1080+1440)%1440;
   return Math.max(0,Math.min(1,sinceSessionOpen/1380));
  }
  function seededFuturesDailyPath(a,open,close,date){
   const from=Math.max(.0000001,Number(open)||Number(close)||.01),to=Math.max(.0000001,Number(close)||from),count=40;
   let seed=2166136261,textSeed=String(a&&(a.id||a.ticker)||'FUTURE')+'|'+String(date||'');
   for(let i=0;i<textSeed.length;i++){seed^=textSeed.charCodeAt(i);seed=Math.imul(seed,16777619);}
   const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed+.5)/4294967296;};
   let spare=null;
   const normal=()=>{
    if(spare!==null){const value=spare;spare=null;return value;}
    const u=Math.max(1e-12,random()),v=random(),r=Math.sqrt(-2*Math.log(u)),theta=2*Math.PI*v;
    spare=r*Math.sin(theta);return r*Math.cos(theta);
   };
   const wave=Math.min(.028,Math.max(.004,Number(a&&a.dailyVolatility||.22)/Math.sqrt(252)*.72));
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
  function futuresBuildSessions(a){
   const daily=futuresDatedHistory(a),stored=Array.isArray(a&&a.intradaySessions)?a.intradaySessions:[];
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
    const isCurrent=point.date===chartAsOf&&!!(a&&a.tradable);
    if(!prices||prices.length<2)prices=seededFuturesDailyPath(a,previous,point.value,point.date);
    else prices=prices.slice();
    if(isCurrent&&Number(a&&a.price)>0&&prices.length>1)prices[prices.length-1]=Number(a.price);
    return {date:point.date,ordinal:point.ordinal,prices,complete:!isCurrent,current:isCurrent};
   });
  }
  function futuresChartHistory(a){
   const sessions=futuresBuildSessions(a);
   if(!sessions.length)return {sessions:[],startOrdinal:NaN,endOrdinal:NaN,currentDate:''};
   const last=sessions[sessions.length-1],endOrdinal=last.ordinal+1;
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
   return {sessions:visible,startOrdinal,endOrdinal,currentDate:last.date};
  }
  function futuresChartPoints(history,a,w,h,left,right,top,bottom){
   const allValues=history.sessions.flatMap(session=>session.prices);
   const scale=futuresChartScale(allValues),span=scale.max-scale.min||1;
   const count=history.sessions.length,dateSpan=Math.max(1,history.endOrdinal-history.startOrdinal);
   const maxPerDay=chartRange==='day'||chartRange==='3d'?900:chartRange==='month'?32:chartRange==='year'?12:5;
   const points=[];
   history.sessions.forEach((session,index)=>{
    const values=session.prices,sampled=futuresChartSamples(values,Math.min(values.length,maxPerDay));
    const progress=session.current?futuresDayProgress(a,session.date):1;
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
  function futuresSmoothDatedPath(points){
   if(!points.length)return '';
   const groups=[];let group=[],priorSession=null;
   points.forEach(point=>{
    if(group.length&&point.session!==priorSession){groups.push(group);group=[];}
    group.push([point.x,point.y]);priorSession=point.session;
   });
   if(group.length)groups.push(group);
   return groups.map(futuresSmoothPath).join(' ');
  }
  function futuresTickRows(history,a){
   const sessions=history.sessions;
   if(chartRange==='day'){
    const labels=['18:00','00:00','06:00','12:00','17:00'];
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
  function futuresRangeLabel(){
   return chartRange==='day'?'当天':chartRange==='3d'?'最近 3 天':chartRange==='month'?'最近一个月':chartRange==='year'?'最近一年':'全部历史';
  }
  function futuresAxisDateLabel(date){
   return chartRange==='3d'||chartRange==='month'?date.slice(5):date.slice(0,7);
  }
  function futuresSparkline(a){
   // Match the contract detail "当天" chart: one session only, with the
   // live trace growing from the left edge toward the current session time.
   const sessions=futuresBuildSessions(a),session=sessions.length?sessions[sessions.length-1]:null;
   if(!session||!Array.isArray(session.prices)||!session.prices.length)return '';
   const values=session.prices.map(Number).filter(v=>Number.isFinite(v)&&v>0);
   if(values.length<2)return '';
   const progress=session.current?futuresDayProgress(a,session.date):1;
   const sampled=futuresChartSamples(values,64),scale=futuresChartScale(values),span=scale.max-scale.min||1;
   const pts=sampled.map(p=>[2+(p.index/Math.max(1,values.length-1))*progress*76,26-(p.value-scale.min)/span*22]);
   const path=futuresSmoothPath(pts);
   const color=values[values.length-1]>=values[0]?'#d83252':'#159568';
   return '<svg class="fu-row-spark" viewBox="0 0 80 30" preserveAspectRatio="none" aria-label="期货当日价格走势；从左向右推进"><path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function futuresChartSamples(values,limit){
   if(values.length<=limit)return values.map((value,index)=>({index,value}));
   const buckets=Math.max(1,Math.floor((limit-2)/2)),interior=values.length-2,indices=[0];
   for(let bucket=0;bucket<buckets;bucket++){
    const from=1+Math.floor(bucket*interior/buckets),to=Math.min(values.length-1,1+Math.floor((bucket+1)*interior/buckets));
    let lowIndex=from,highIndex=from;
    for(let i=from+1;i<to;i++){if(values[i]<values[lowIndex])lowIndex=i;if(values[i]>values[highIndex])highIndex=i;}
    if(lowIndex<=highIndex)indices.push(lowIndex,highIndex);else indices.push(highIndex,lowIndex);
   }
   indices.push(values.length-1);
   return [...new Set(indices)].sort((a,b)=>a-b).map(index=>({index,value:values[index]}));
  }
  function futuresSmoothPath(points){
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
  function futuresSmoothDatedPath(points){
   if(!points.length)return '';
   const groups=[];let group=[];
   points.forEach((point,index)=>{
    if(index&&point.ordinal-points[index-1].ordinal>4){if(group.length)groups.push(group);group=[];}
    group.push([point.x,point.y]);
   });
   if(group.length)groups.push(group);
   return groups.map(futuresSmoothPath).join(' ');
  }
  function futuresChartScale(values){
   let min=Math.min.apply(null,values),max=Math.max.apply(null,values),raw=max-min;
   const pad=raw>1e-12?raw*.08:Math.max(Math.abs(max)*.001,.01);
   return {min:Math.max(0,min-pad),max:max+pad};
  }
  function renderChart(a){
   const svg=one('chart');if(!svg||!a)return;
   const history=futuresChartHistory(a),sessions=history.sessions;
   if(!sessions.length){svg.innerHTML='';return;}
   const w=720,h=266,left=30,right=14,top=22,bottom=46;
   const plotted=futuresChartPoints(history,a,w,h,left,right,top,bottom),points=plotted.points,scale=plotted.scale;
   const path=futuresSmoothDatedPath(points),tickRows=futuresTickRows(history,a);
   const labels=tickRows.map((row,index)=>{
    const x=left+(w-left-right)*row.fraction;
    const anchor=tickRows.length===1?'middle':index===0?'start':index===tickRows.length-1?'end':'middle';
    return '<text x="'+x.toFixed(1)+'" y="'+(h-8)+'" text-anchor="'+anchor+'" fill="#929ca8" font-size="10">'+esc(row.timeLabel?row.date:futuresAxisDateLabel(row.date))+'</text>';
   }).join('');
   const separators=chartRange==='3d'?sessions.slice(1).map((session,index)=>{
    const x=left+(w-left-right)*(index+1)/sessions.length;
    return '<line x1="'+x.toFixed(1)+'" y1="'+top+'" x2="'+x.toFixed(1)+'" y2="'+(h-bottom)+'" stroke="#89939e" stroke-width="1" stroke-dasharray="3 5" opacity=".45"/>';
   }).join(''):'';
   svg.setAttribute('viewBox','0 0 720 266');
   svg.innerHTML='<line x1="'+left+'" y1="'+top+'" x2="'+(w-right)+'" y2="'+top+'" stroke="#343a43"/><line x1="'+left+'" y1="'+((top+h-bottom)/2)+'" x2="'+(w-right)+'" y2="'+((top+h-bottom)/2)+'" stroke="#343a43"/><line x1="'+left+'" y1="'+(h-bottom)+'" x2="'+(w-right)+'" y2="'+(h-bottom)+'" stroke="#343a43"/>'+separators+'<path d="'+path+'" fill="none" stroke="#d88a4b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><text x="'+left+'" y="14" fill="#929ca8" font-size="10">'+esc(price(scale.max))+'</text><text x="'+left+'" y="'+(h-bottom-5)+'" fill="#929ca8" font-size="10">'+esc(price(scale.min))+'</text>'+labels;
   one('chartTitle').textContent=a.name+' · '+a.contractCode+' · '+futuresRangeLabel();
  }
  function renderDetail(a,allRows){
   const panel=one('detailOverlay');if(!panel)return;
   if(!detailOpen||!a){panel.hidden=true;return;}
   panel.hidden=false;
   const contractSelect=one('detailSelect'),contractRows=Array.isArray(allRows)?allRows:[];
   if(contractSelect){
    const signature=contractRows.map(item=>String(item.id)+'|'+String(item.ticker||'')+'|'+String(item.name||'')).join(';');
    if(contractSelect.getAttribute('data-options-signature')!==signature){
     contractSelect.innerHTML=contractRows.map(item=>'<option value="'+esc(item.id)+'">'+esc(item.ticker||item.name)+' · '+esc(item.name||'')+'</option>').join('');
     contractSelect.setAttribute('data-options-signature',signature);
    }
    contractSelect.value=String(a.id);
   }
   const q=bridge.quote(a.id)||a;
   one('detailName').textContent=a.name+' · '+a.ticker;
   one('detailCode').textContent=(a.contractCode||'')+' · 连续主力合约';
   one('detailDate').textContent=(opt.clock&&opt.clock().date)||'';
   one('detailPrice').textContent=price(a.price);
   one('detailChange').textContent=pct(a.change);
   one('detailChange').className='fu-detail-change '+(Number(a.change)>=0?'fu-down':'fu-up');
   one('detailMeta').textContent=(a.group||'期货')+' · 到期 '+(a.expiryDate||'—')+' · '+(a.tradable?'可交易':'当前不可交易');
   one('detailOverlay').querySelectorAll('[data-fu-detail-range]').forEach(button=>button.classList.toggle('active',button.getAttribute('data-fu-detail-range')===chartRange));
   const cells=[['买一 / Bid',price(q.bid)],['卖一 / Ask',price(q.ask)],['合约乘数',Number(a.multiplier||0).toLocaleString('en-US')+' × '+(a.unit||'')],['最小价格跳动',Number(a.tickSize||0).toFixed(4)],['初始保证金率',(Number(q.initialMargin||0)*100).toFixed(1)+'%'],['维持保证金率',(Number(q.maintenance||0)*100).toFixed(1)+'%'],['动态价差',Number(q.spreadBps||0).toFixed(2)+' bps'],['年化展期 Carry',(Number(q.carryAnnual||0)*100).toFixed(2)+'%'],['合约名义价值',money(Number(a.price)*Number(a.multiplier||1))],['连续合约滚动次数',String(Number(a.rollCount||0))]];
   one('detailGrid').innerHTML=cells.map(x=>'<div class="fu-detail-cell"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+'</b></div>').join('');
   const history=futuresChartHistory(a),sessions=history.sessions,svg=one('detailChart');
   if(sessions.length){
    const w=720,h=306,left=40,right=14,top=20,bottom=46;
    const plotted=futuresChartPoints(history,a,w,h,left,right,top,bottom),points=plotted.points,scale=plotted.scale;
    const path=futuresSmoothDatedPath(points),tickRows=futuresTickRows(history,a);
    const labels=tickRows.map((row,index)=>{
     const x=left+(w-left-right)*row.fraction;
     const anchor=tickRows.length===1?'middle':index===0?'start':index===tickRows.length-1?'end':'middle';
     return '<text x="'+x.toFixed(1)+'" y="'+(h-8)+'" text-anchor="'+anchor+'" fill="#929ca8" font-size="11">'+esc(row.timeLabel?row.date:futuresAxisDateLabel(row.date))+'</text>';
    }).join('');
    const separators=chartRange==='3d'?sessions.slice(1).map((session,index)=>{
     const x=left+(w-left-right)*(index+1)/sessions.length;
     return '<line x1="'+x.toFixed(1)+'" y1="'+top+'" x2="'+x.toFixed(1)+'" y2="'+(h-bottom)+'" stroke="#89939e" stroke-width="1" stroke-dasharray="3 5" opacity=".45"/>';
    }).join(''):'';
    svg.setAttribute('viewBox','0 0 720 306');
    svg.innerHTML='<line x1="'+left+'" y1="'+top+'" x2="'+(w-right)+'" y2="'+top+'" stroke="#343a43"/><line x1="'+left+'" y1="'+((top+h-bottom)/2)+'" x2="'+(w-right)+'" y2="'+((top+h-bottom)/2)+'" stroke="#343a43"/><line x1="'+left+'" y1="'+(h-bottom)+'" x2="'+(w-right)+'" y2="'+(h-bottom)+'" stroke="#343a43"/>'+separators+'<path d="'+path+'" fill="none" stroke="#d88a4b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><text x="'+left+'" y="14" fill="#929ca8" font-size="10">'+esc(price(scale.max))+'</text><text x="'+left+'" y="'+(h-bottom-5)+'" fill="#929ca8" font-size="10">'+esc(price(scale.min))+'</text>'+labels;
   }else svg.innerHTML='';
  }
  function render(){
   if(disposed)return;
   const clock=opt.clock?opt.clock():{};chartAsOf=String(clock.date||'');chartTime=String(clock.time||'');
   const rows=bridge.instruments(),pos=bridge.positions(),stats=bridge.dashboard(),selected=rows.find(x=>x.id===selectedId)||rows[0];
   if(!selected)return;
   selectedId=selected.id;
   one('asof').textContent='模拟日期 '+(opt.clock&&opt.clock().date||'')+' · 合约自动滚动';
   one('statusTag').textContent=selected.tradable?'当前合约交易中':'当前合约休市 / 维护中';
   one('metrics').innerHTML=[
    ['活跃合约',rows.length+' 只'],
    ['期货名义敞口',money(stats.notional)],
    ['保证金占用',money(stats.collateral)],
    ['持仓浮动盈亏',money(stats.unrealizedPnl)]
   ].map(x=>'<article class="fu-card"><span>'+x[0]+'</span><b>'+x[1]+'</b></article>').join('');
   one('table').innerHTML=rows.map(a=>'<tr class="fu-asset-row" data-fu-select="'+esc(a.id)+'" tabindex="0" role="button" aria-label="打开 '+esc(a.ticker)+' 期货合约详情"><td><span class="fu-symbol">'+esc(a.ticker)+'</span><div class="fu-small">'+esc(a.name)+'</div><div class="fu-small">'+esc(a.group)+'</div></td><td><div class="fu-price-cell">'+futuresSparkline(a)+'<b class="fu-row-price">'+esc(price(a.price))+'</b></div></td><td class="'+sign(a.change)+'">'+esc(pct(a.change))+'</td><td>'+esc(a.expiryDate)+'<div class="fu-small">'+esc(a.contractCode)+'</div></td></tr>').join('');
   one('select').innerHTML=rows.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.ticker)+' · '+esc(a.name)+'</option>').join('');
   one('select').value=selectedId;
   const qty=Math.max(1,Math.floor(Number(one('quantity').value)||1)),notional=selected.price*selected.multiplier*qty,initial=notional*selected.initialMargin;
   one('notional').textContent=money(notional);one('initial').textContent=money(initial);one('fee').textContent=money(qty*selected.fee);
   one('cash').textContent=money(stats.cash);one('collateral').textContent=money(stats.collateral);
   one('specs').innerHTML='<div class="fu-row"><span class="fu-muted">买一 / 卖一</span><b>'+esc(price(selected.bid))+' / '+esc(price(selected.ask))+'</b></div><div class="fu-row"><span class="fu-muted">动态价差</span><b>'+Number(selected.spreadBps||0).toFixed(2)+' bps</b></div><div class="fu-row"><span class="fu-muted">合约乘数</span><b>'+selected.multiplier.toLocaleString('en-US')+' × '+esc(selected.unit)+'</b></div><div class="fu-row"><span class="fu-muted">最小价格跳动</span><b>'+Number(selected.tickSize||0).toFixed(4)+'</b></div><div class="fu-row"><span class="fu-muted">初始保证金率</span><b>'+(selected.initialMargin*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">维持保证金率</span><b>'+(selected.maintenance*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">波动风险附加</span><b>'+(Number(selected.marginStress||0)*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">年化展期 Carry</span><b>'+(Number(selected.carryAnnual||0)*100).toFixed(2)+'%</b></div><div class="fu-row"><span class="fu-muted">当前合约到期日</span><b>'+esc(selected.expiryDate)+'</b></div><div class="fu-row"><span class="fu-muted">连续合约滚动次数</span><b>'+Number(selected.rollCount||0)+'</b></div>';
   renderChart(selected);
   root.querySelectorAll('[data-fu-range]').forEach(button=>button.classList.toggle('active',button.getAttribute('data-fu-range')===chartRange));
   one('positionCount').textContent=pos.length+' 笔';
   const settlementRows=typeof bridge.settlements==='function'?bridge.settlements(20):[];
   one('settlementCount').textContent=settlementRows.length+' 笔';
   one('settlements').innerHTML=settlementRows.map(row=>'<tr><td>'+esc(row.time||row.date)+'</td><td><b>'+esc(row.ticker)+'</b><div class="fu-small">'+esc(row.contractCode||'')+'</div></td><td>'+Number(row.contracts||0).toFixed(0)+'</td><td class="'+sign(row.variation)+'">'+esc(money(row.variation))+'</td><td>'+esc(price(row.settlementPrice))+'</td></tr>').join('')||'<tr><td colspan="5" class="fu-muted">暂无期货结算记录</td></tr>';
   one('positions').innerHTML=pos.map(p=>'<div class="fu-position"><div class="fu-row"><b>'+esc(p.ticker)+' · '+p.direction+'</b><b>'+p.quantity+' 张</b></div><div class="fu-row fu-muted"><span>结算基准 '+price(p.lastSettlementPrice)+' · 现价 '+price(p.price)+'</span><b class="'+sign(p.totalPnl)+'">'+money(p.totalPnl)+'</b></div><div class="fu-row fu-small"><span>本时段未结算 '+money(p.unrealizedPnl)+' · 保证金 '+money(p.collateral)+' · 维持要求 '+money(p.maintenanceMargin)+'</span><button class="fu-btn" data-fu-close="'+esc(p.id)+'">全部平仓</button></div><div class="fu-small">当前主力合约 '+esc(p.contractCode)+' · 到期 '+esc(p.expiryDate)+' · 已滚动 '+p.rollCount+' 次</div></div>').join('')||'<div class="fu-muted">暂无期货持仓</div>';
   if(lastError){one('message').textContent=lastError;one('message').className='fu-status error';}
   renderDetail(selected,rows);
  }
  function submit(action,id,quantity){
   const result=bridge.executeOrder({instrumentId:id||selectedId,side:action,quantity:quantity||one('quantity').value});
   if(!result.ok){lastError=result.error||'订单未执行。';one('message').textContent=lastError;one('message').className='fu-status error';if(typeof opt.onError==='function')opt.onError(result);return result;}
   lastError='';one('message').textContent='订单已执行：'+result.instrument.ticker+' · '+action+' '+result.quantity+' 张';one('message').className='fu-status success';
   if(typeof opt.onChange==='function')opt.onChange(result);render();return result;
  }
  function onClick(event){
   const range=event.target.closest('[data-fu-range]');if(range){chartRange=range.getAttribute('data-fu-range');render();return;}
   const select=event.target.closest('[data-fu-select]');if(select){selectedId=select.getAttribute('data-fu-select');detailOpen=true;render();return;}
   const close=event.target.closest('[data-fu-close]');if(close){const id=close.getAttribute('data-fu-close'),p=bridge.positions().find(x=>x.id===id);if(p)submit('close',id,p.quantity);return;}
   const action=event.target.closest('[data-fu-action]');if(action){const type=action.getAttribute('data-fu-action');if(type==='refresh'){render();return;}submit(type,selectedId);}
  }
  one('select').addEventListener('change',event=>{selectedId=event.target.value;render();});
  one('quantity').addEventListener('input',render);
  root.addEventListener('click',onClick);
  root.addEventListener('keydown',function(event){if((event.key==='Enter'||event.key===' ')&&event.target.closest('[data-fu-select].fu-asset-row')){event.preventDefault();event.target.closest('[data-fu-select].fu-asset-row').click();}});
  function onDetailClick(event){
   const range=event.target.closest('[data-fu-detail-range]');if(range){chartRange=range.getAttribute('data-fu-detail-range');render();return;}
   const back=event.target.closest('[data-fu-detail-close]');if(back){detailOpen=false;render();return;}
   const action=event.target.closest('[data-fu-detail-action]');if(action){const qty=one('detailQuantity').value;const result=submit(action.getAttribute('data-fu-detail-action'),selectedId,qty);if(result.ok)one('detailMessage').textContent='订单已执行：'+result.instrument.ticker+' · '+result.quantity+' 张';}
  }
  if(detailOverlay){
   detailOverlay.addEventListener('click',onDetailClick);
   detailOverlay.addEventListener('change',event=>{
    const picker=event.target.closest('[data-fu-detail-select]');
    if(picker){selectedId=picker.value;detailOpen=true;render();}
   });
  }
  render();
  return {render,dispose(){disposed=true;root.removeEventListener('click',onClick);if(detailOverlay&&detailOverlay.parentNode)detailOverlay.parentNode.removeChild(detailOverlay);container.innerHTML='';}};
 }
 return {mount};
});