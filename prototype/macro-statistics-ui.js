(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.MacroStatisticsUI=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const esc=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(ch){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];});};
 const num=function(v,d){const n=Number(v);return Number.isFinite(n)?n:(d||0);};
 const moneyIndex=function(v){return num(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});};
 const pct=function(v,d){return (num(v)>0?'+':'')+num(v).toFixed(d==null?2:d)+'%';};
 const METRICS={
  inflation:{label:'通胀率 CPI',unit:'%',digits:2},
  gdpGrowth:{label:'实际 GDP 增长',unit:'%',digits:2},
  policyRate:{label:'联邦基金利率',unit:'%',digits:2},
  unemployment:{label:'失业率',unit:'%',digits:2},
  creditSpread:{label:'信用利差',unit:'%',digits:2},
  bankStress:{label:'银行压力',unit:'/100',digits:1},
  marketConfidence:{label:'市场信心',unit:'/100',digits:1},
  supplyChainPressure:{label:'供应链压力',unit:'/100',digits:1},
  industrialProductionIndex:{label:'工业生产指数',unit:'点',digits:1},
  realIncomeIndex:{label:'实际收入指数',unit:'点',digits:1},
  energyPriceIndex:{label:'能源价格指数',unit:'点',digits:1},
  foodPriceIndex:{label:'粮食价格指数',unit:'点',digits:1},
  vix:{label:'VIX 风险指数',unit:'点',digits:1},
  yield2Y:{label:'2 年期国债收益率',unit:'%',digits:2},
  yield10Y:{label:'10 年期国债收益率',unit:'%',digits:2}
 };
 function average(rows,key){
  const values=rows.map(function(r){return Number(r[key]);}).filter(function(v){return Number.isFinite(v);});
  return values.length?values.reduce(function(a,b){return a+b;},0)/values.length:null;
 }
 function metricValue(value,meta){
  if(value==null||!Number.isFinite(Number(value)))return '—';
  return Number(value).toFixed(meta.digits)+meta.unit;
 }
 function xLabel(date,mode){
  return mode==='yearly'?String(date).slice(0,4):String(date).slice(2,7);
 }
 function sampled(rows,max,key){
  if(rows.length<=max)return rows;
  const buckets=Math.max(1,Math.floor((max-2)/2)),interior=rows.length-2,indices=[0];
  const valueAt=function(index){return Number(rows[index]&&rows[index][key]);};
  for(let bucket=0;bucket<buckets;bucket++){
   const from=1+Math.floor(bucket*interior/buckets),to=Math.min(rows.length-1,1+Math.floor((bucket+1)*interior/buckets));
   let lowIndex=from,highIndex=from;
   for(let i=from+1;i<to;i++){
    const value=valueAt(i);
    if(value<valueAt(lowIndex))lowIndex=i;
    if(value>valueAt(highIndex))highIndex=i;
   }
   if(lowIndex<=highIndex)indices.push(lowIndex,highIndex);else indices.push(highIndex,lowIndex);
  }
  indices.push(rows.length-1);
  const sourceCount=Number(rows[0]&&rows[0].__sampleCount)||rows.length;
  return [...new Set(indices)].sort(function(a,b){return a-b;}).map(function(index){
   const row=rows[index],sourceIndex=Number.isFinite(Number(row&&row.__sampleIndex))?Number(row.__sampleIndex):index;
   return Object.assign({},row,{__sampleIndex:sourceIndex,__sampleCount:sourceCount});
  });
 }
 function lineChart(rows,key,options){
  const opts=options||{},color=opts.color||'#dd8b4b',meta=opts.meta||{digits:2,unit:''},gradientId='msAreaFill-'+(opts.id||key||'chart');
  const valid=rows.map(function(r,i){return {label:r.label||r.date,value:Number(r[key]),__sampleIndex:Number.isFinite(Number(r.__sampleIndex))?Number(r.__sampleIndex):i,__sampleCount:Number(r.__sampleCount)||rows.length};}).filter(function(r){return Number.isFinite(r.value);});
  if(!valid.length)return '<div class="ms-empty">还没有可用的历史样本。模拟市场完成更多交易日后，图表会自动形成年度和月度序列。</div>';
  const data=sampled(valid,160,'value'),width=920,height=290,left=66,right=18,top=18,bottom=42;
  let min=Math.min.apply(null,data.map(function(v){return v.value;})),max=Math.max.apply(null,data.map(function(v){return v.value;}));
  if(opts.zeroFloor)min=Math.min(0,min);
  if(Math.abs(max-min)<.000001){max+=Math.max(1,Math.abs(max)*.08);min-=Math.max(1,Math.abs(min)*.08);}
  const spread=max-min,pad=spread*.12;min-=opts.zeroFloor?0:pad;max+=pad;
  const sourceCount=Number(data[0]&&data[0].__sampleCount)||data.length;
  const x=function(i){const sourceIndex=Number(data[i]&&data[i].__sampleIndex);const progress=data.length===1?0.5:(Number.isFinite(sourceIndex)?sourceIndex/Math.max(1,sourceCount-1):i/(data.length-1));return left+progress*(width-left-right);};
  const y=function(v){return top+(max-v)/(max-min)*(height-top-bottom);};
  let grid='',yLabels='';
  for(let i=0;i<=4;i++){
   const value=max-(max-min)*i/4,yy=y(value);
   grid+='<line x1="'+left+'" y1="'+yy.toFixed(1)+'" x2="'+(width-right)+'" y2="'+yy.toFixed(1)+'" stroke="#343a42" stroke-width="1"/>';
   yLabels+='<text x="'+(left-10)+'" y="'+(yy+4).toFixed(1)+'" text-anchor="end" fill="#929ba6" font-size="11">'+value.toFixed(meta.digits)+'</text>';
  }
  let path='';
  data.forEach(function(point,i){path+=(i?' L ':'M ')+x(i).toFixed(1)+' '+y(point.value).toFixed(1);});
  const baseY=height-bottom,fillPath=path+' L '+x(data.length-1).toFixed(1)+' '+baseY+' L '+x(0).toFixed(1)+' '+baseY+' Z';
  let xLabels='';
  const positions=[0,Math.floor((data.length-1)/2),data.length-1];
  positions.forEach(function(index,i){
   if(i&&index===positions[i-1])return;
   xLabels+='<text x="'+x(index).toFixed(1)+'" y="'+(height-12)+'" text-anchor="'+(index===0?'start':index===data.length-1?'end':'middle')+'" fill="#929ba6" font-size="11">'+esc(xLabel(data[index].label,opts.mode||'monthly'))+'</text>';
  });
  const dots=data.length<=40?data.map(function(point,i){return '<circle cx="'+x(i).toFixed(1)+'" cy="'+y(point.value).toFixed(1)+'" r="2.8" fill="'+color+'"><title>'+esc(point.label)+' · '+point.value.toFixed(meta.digits)+meta.unit+'</title></circle>';}).join(''):'';
  return '<div class="ms-chart-wrap"><svg class="ms-chart" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="'+esc(opts.title||'历史统计图')+'">'+
   '<defs><linearGradient id="'+gradientId+'" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="'+color+'" stop-opacity=".25"/><stop offset="100%" stop-color="'+color+'" stop-opacity="0"/></linearGradient></defs>'+
   grid+yLabels+'<path d="'+fillPath+'" fill="url(#'+gradientId+')"/><path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'+dots+xLabels+
   '</svg></div>';
 }
 function makeIndexStats(rows){
  const data=rows.filter(function(r){return Number(r.index)>0;}).slice().sort(function(a,b){return String(a.date).localeCompare(String(b.date));});
  if(!data.length)return {current:0,daily:0,mtd:0,ytd:0,currentDD:0,maxDD:0,peak:0,peakDate:'—',troughDate:'—',count:0};
  let peak=Number(data[0].index),peakDate=data[0].date,maxDD=0,maxPeakDate=peakDate,troughDate=peakDate;
  data.forEach(function(r){
   const value=Number(r.index);
   if(value>peak){peak=value;peakDate=r.date;}
   const dd=value/Math.max(.000001,peak)-1;
   if(dd<maxDD){maxDD=dd;maxPeakDate=peakDate;troughDate=r.date;}
  });
  const last=data[data.length-1],prev=data.length>1?data[data.length-2]:null;
  const month=String(last.date).slice(0,7),year=String(last.date).slice(0,4);
  let monthBase=null,yearBase=null;
  data.forEach(function(r){
   if(String(r.date).slice(0,7)<month)monthBase=r;
   if(String(r.date).slice(0,4)<year)yearBase=r;
  });
  if(!monthBase)monthBase=data.find(function(r){return String(r.date).slice(0,7)===month;})||last;
  if(!yearBase)yearBase=data.find(function(r){return String(r.date).slice(0,4)===year;})||last;
  const currentDD=Number(last.index)/Math.max(.000001,peak)-1;
  return {
   current:Number(last.index),
   daily:prev?Number(last.index)/Number(prev.index)-1:0,
   mtd:monthBase?Number(last.index)/Number(monthBase.index)-1:0,
   ytd:yearBase?Number(last.index)/Number(yearBase.index)-1:0,
   currentDD:currentDD,maxDD:maxDD,peak:peak,peakDate:peakDate,
   maxPeakDate:maxPeakDate,troughDate:troughDate,count:data.length,date:last.date
  };
 }
 function mount(container,options){
  if(!container)throw new Error('MacroStatisticsUI requires a container.');
  const opt=options||{},state=opt.state||{},clock=typeof opt.clock==='function'?opt.clock:function(){return {date:''};};
  let mode='monthly',metric='inflation',range='all';
  const css='<style>'+
   '.ms-root{color:#e7eaf0;font:13px/1.55 system-ui,-apple-system,"PingFang SC",sans-serif}.ms-root *{box-sizing:border-box}.ms-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}.ms-title{font-size:21px;font-weight:850;letter-spacing:.01em}.ms-subtitle{font-size:11px;color:#8e98a4;margin-top:3px}.ms-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.ms-card,.ms-panel{background:#1b1e22;border:1px solid #30353d;border-radius:12px;min-width:0}.ms-card{padding:12px}.ms-card span{display:block;color:#9aa3ae;font-size:11px}.ms-card b{display:block;margin-top:4px;font-size:20px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.ms-up{color:#28b681}.ms-down{color:#ee6675}.ms-panel{overflow:hidden;margin-top:12px}.ms-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border-bottom:1px solid #30353d;font-weight:800}.ms-head small{color:#929ca7;font-size:10px;font-weight:500}.ms-body{padding:13px 14px}.ms-controls{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:12px}.ms-control-label{font-size:11px;color:#9aa3ae;margin-right:2px}.ms-btn,.ms-select{border:1px solid #3a4049;background:#22262c;color:#e8ebef;border-radius:8px;padding:8px 11px;font:inherit;font-size:12px}.ms-btn{cursor:pointer}.ms-btn.active{background:#3a281b;border-color:#b86e34;color:#f2a15d}.ms-select{min-width:190px}.ms-chart-title{font-weight:750;margin:4px 0 3px}.ms-chart-note{color:#929ca7;font-size:10px;margin-bottom:7px}.ms-chart-wrap{width:100%;overflow:hidden}.ms-chart{display:block;width:100%;height:auto}.ms-empty{padding:28px 14px;color:#89939f;text-align:center;border:1px dashed #404751;border-radius:9px;font-size:12px}.ms-two{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ms-index-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap}.ms-index-value{font-size:30px;font-weight:850;font-variant-numeric:tabular-nums;line-height:1.15}.ms-index-meta{font-size:11px;color:#9aa3ae;margin-top:5px}.ms-section-label{font-size:12px;font-weight:800;margin:3px 0 9px}.ms-footnote{font-size:10px;color:#828d99;line-height:1.55;margin-top:9px}.ms-divider{height:1px;background:#30353d;margin:12px 0}.ms-drawdown{color:#ee6675}.ms-tag{padding:3px 7px;border-radius:6px;background:#2c3036;color:#9da7b2;font-size:10px}.ms-bar{height:7px;background:#30353d;border-radius:99px;overflow:hidden;margin-top:7px}.ms-bar i{display:block;height:100%;background:#d88949;border-radius:99px}@media(max-width:760px){.ms-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ms-two{grid-template-columns:1fr}.ms-card b{font-size:18px}.ms-body{padding:11px}.ms-index-value{font-size:27px}}'+
   '</style>';
  container.innerHTML=css+'<section class="ms-root">'+
   '<div class="ms-top"><div><div class="ms-title">宏观经济统计</div><div class="ms-subtitle">按模拟交易日记录 · 月度收盘快照 · 年度汇总</div></div><span class="ms-tag" data-ms="asof">等待数据</span></div>'+
   '<div class="ms-grid" data-ms="metrics"></div>'+
   '<section class="ms-panel"><div class="ms-head"><span>宏观指标历史</span><small data-ms="history-count">—</small></div><div class="ms-body">'+
   '<div class="ms-controls"><span class="ms-control-label">统计周期</span><button class="ms-btn active" data-ms-mode="monthly">按月</button><button class="ms-btn" data-ms-mode="yearly">按年</button><span class="ms-control-label" style="margin-left:7px">指标</span><select class="ms-select" data-ms="metric">'+
   Object.keys(METRICS).map(function(key){return '<option value="'+key+'">'+esc(METRICS[key].label)+'</option>';}).join('')+
   '</select><button class="ms-btn active" data-ms-range="all">全部</button><button class="ms-btn" data-ms-range="36">近 3 年</button><button class="ms-btn" data-ms-range="12">近 1 年</button></div>'+
   '<div class="ms-chart-title" data-ms="metric-title">通胀率 CPI</div><div class="ms-chart-note" data-ms="metric-note">月末快照；年度视图按月末样本取平均值。</div><div data-ms="macro-chart"></div></div></section>'+
   '<section class="ms-panel"><div class="ms-head"><span>美股模拟指数与回撤</span><small>基于每日正常收盘指数</small></div><div class="ms-body">'+
   '<div class="ms-index-hero"><div><div class="ms-index-value" data-ms="index-value">—</div><div class="ms-index-meta" data-ms="index-date">—</div></div><span class="ms-tag" data-ms="index-observations">0 个收盘样本</span></div>'+
   '<div class="ms-grid" style="margin-top:12px" data-ms="index-stats"></div>'+
   '<div class="ms-divider"></div><div class="ms-two"><div><div class="ms-chart-title">指数历史走势</div><div class="ms-chart-note">每日正常交易收盘值；为便于显示最多抽样 160 个点。</div><div data-ms="index-chart"></div></div>'+
   '<div><div class="ms-chart-title">月末回撤走势</div><div class="ms-chart-note">回撤 = 指数 / 历史最高点 − 1。</div><div data-ms="drawdown-chart"></div></div></div>'+
   '<div class="ms-footnote" data-ms="drawdown-note">回撤按保留的指数收盘历史计算。最大回撤表示从历史峰值到随后低点的最大累计跌幅，不等同于单日跌幅。</div></div></section>'+
   '<div class="ms-footnote">说明：宏观指标按每个模拟月最后一个正常交易日保存一次快照；年度图表为当年月度快照平均值。升级前未逐月保存的 CPI、GDP 等数值不会伪造回填。新存档从模拟起点开始累计；旧存档从本次升级时的当前模拟日期开始累计。</div>'+
   '</section>';
  const el=function(name){return container.querySelector('[data-ms="'+name+'"]');};
  function macroRows(){
   return (Array.isArray(state.macroHistory)?state.macroHistory:[]).filter(function(r){return r&&r.date;}).slice().sort(function(a,b){return String(a.date).localeCompare(String(b.date));});
  }
  function indexRows(){
   return (Array.isArray(state.indexHistory)?state.indexHistory:[]).filter(function(r){return r&&Number(r.index)>0&&r.date;}).slice().sort(function(a,b){return String(a.date).localeCompare(String(b.date));});
  }
  function aggregate(rows){
   if(mode==='monthly')return rows.map(function(r){return {label:r.date,date:r.date,value:r[metric]};});
   const groups={};
   rows.forEach(function(r){
    const year=String(r.date).slice(0,4);
    if(!groups[year])groups[year]=[];
    groups[year].push(r);
   });
   return Object.keys(groups).sort().map(function(year){
    return {label:year,date:year,value:average(groups[year],metric)};
   });
  }
  function metricCards(){
   const e=state.economy||{},market=state.macroMarket||{},instruments=market.instruments||{};
   const vix=num(instruments.MM_VIX&&instruments.MM_VIX.price,19);
   const fields=[
    ['联邦基金利率',num(e.policyRate).toFixed(2)+'%'],
    ['通胀率 CPI',num(e.inflation).toFixed(2)+'%'],
    ['实际 GDP 增长',num(e.gdpGrowth).toFixed(2)+'%'],
    ['失业率',num(e.unemployment).toFixed(2)+'%'],
    ['信用利差',num(e.creditSpread).toFixed(2)+'%'],
    ['银行压力',num(e.bankStress).toFixed(1)+'/100'],
    ['市场信心',num(e.marketConfidence).toFixed(1)+'/100'],
    ['VIX',vix.toFixed(1)]
   ];
   el('metrics').innerHTML=fields.map(function(item){return '<article class="ms-card"><span>'+item[0]+'</span><b>'+item[1]+'</b></article>';}).join('');
  }
  function renderMacroChart(){
   const rows=aggregate(macroRows()),meta=METRICS[metric]||METRICS.inflation;
   const limit=range==='all'?rows.length:Math.max(1,Math.ceil(Number(range)/(mode==='yearly'?12:1)));
   const visible=rows.slice(-limit);
   el('metric-title').textContent=meta.label;
   el('metric-note').textContent=mode==='monthly'?'月度：每个月最后一个正常交易日的收盘快照。':'年度：当年已保存的月度快照平均值；未完成的当前年份为年内平均。';
   el('history-count').textContent=macroRows().length+' 个月度样本 · '+rows.length+' 个'+(mode==='yearly'?'年度':'月份');
   el('macro-chart').innerHTML=lineChart(visible,'value',{title:meta.label,meta:meta,mode:mode,color:'#dd8b4b'});
  }
  function renderIndex(){
   const rows=indexRows(),stats=makeIndexStats(rows),fallback=num(state.index,1000),latest=rows.length?rows[rows.length-1]:null;
   el('index-value').textContent=moneyIndex(latest?latest.index:fallback);
   el('index-date').textContent='最新有效收盘 · '+(latest?latest.date:(clock()||{}).date||'—');
   el('index-observations').textContent=stats.count+' 个收盘样本';
   const cards=[
    ['单日涨跌',pct(stats.daily*100),stats.daily],
    ['月初至今',pct(stats.mtd*100),stats.mtd],
    ['年初至今',pct(stats.ytd*100),stats.ytd],
    ['当前回撤',pct(stats.currentDD*100),stats.currentDD],
    ['历史最大回撤',pct(stats.maxDD*100),stats.maxDD],
    ['历史最高点',moneyIndex(stats.peak),0]
   ];
   el('index-stats').innerHTML=cards.map(function(item,i){
    const cls=item[2]<0?'ms-down':item[2]>0?'ms-up':'';
    return '<article class="ms-card"><span>'+item[0]+'</span><b class="'+cls+'">'+item[1]+'</b>'+(i===5?'<span>峰值日期 '+(stats.peakDate||'—')+'</span>':'')+'</article>';
   }).join('');
   const chartRows=rows.map(function(r){return {label:r.date,date:r.date,index:Number(r.index)};});
   el('index-chart').innerHTML=lineChart(sampled(chartRows,160,'index'),'index',{title:'指数历史走势',meta:{digits:2,unit:''},mode:'monthly',color:'#55a6d9'});
   const monthly=macroRows().filter(function(r){return Number(r.index)>0;}).map(function(r){return {date:r.date,index:Number(r.index)};});
   let high=0;
   const ddRows=monthly.map(function(r){
    if(r.index>high)high=r.index;
    return {date:r.date,label:r.date,drawdown:high>0?(r.index/high-1)*100:0};
   });
   el('drawdown-chart').innerHTML=lineChart(ddRows,'drawdown',{title:'月末回撤',meta:{digits:1,unit:'%'},mode:'monthly',color:'#e06a76',zeroFloor:true});
   el('drawdown-note').textContent='历史最大回撤 '+pct(stats.maxDD*100)+'（峰值 '+(stats.maxPeakDate||'—')+' 至低点 '+(stats.troughDate||'—')+'）。当前回撤 '+pct(stats.currentDD*100)+'；回撤按每日收盘指数计算。';
  }
  function render(){
   const now=clock()||{},rows=macroRows();
   el('asof').textContent='模拟日期 '+(now.date|| (rows.length?rows[rows.length-1].date:'—'));
   metricCards();renderMacroChart();renderIndex();
   container.querySelectorAll('[data-ms-mode]').forEach(function(button){button.classList.toggle('active',button.getAttribute('data-ms-mode')===mode);});
   container.querySelectorAll('[data-ms-range]').forEach(function(button){button.classList.toggle('active',button.getAttribute('data-ms-range')===range);});
   const select=el('metric');if(select&&select.value!==metric)select.value=metric;
  }
  container.addEventListener('click',function(event){
   const modeButton=event.target.closest('[data-ms-mode]');
   if(modeButton){mode=modeButton.getAttribute('data-ms-mode');range='all';render();return;}
   const rangeButton=event.target.closest('[data-ms-range]');
   if(rangeButton){range=rangeButton.getAttribute('data-ms-range');render();}
  });
  el('metric').addEventListener('change',function(event){metric=event.target.value;render();});
  render();
  return {render:render,dispose:function(){container.innerHTML='';}};
 }
 return {mount:mount};
});