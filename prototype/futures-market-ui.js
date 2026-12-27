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
  const opt=options||{};let selectedId='MES',lastError='',disposed=false,detailOpen=false;
  const css='<style>'+
   '.fu-root{color:#e8edf2;font:13px/1.55 system-ui,-apple-system,"PingFang SC",sans-serif}.fu-root *{box-sizing:border-box}.fu-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:12px}.fu-title{font-size:21px;font-weight:850}.fu-note{font-size:11px;color:#929ca8;margin-top:3px}.fu-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.fu-card,.fu-panel{background:#1b1e22;border:1px solid #343a43;border-radius:12px;min-width:0}.fu-card{padding:12px}.fu-card span{display:block;color:#9aa3ae;font-size:11px}.fu-card b{display:block;font-size:19px;margin-top:4px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.fu-layout{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(270px,.85fr);gap:10px;margin-top:12px}.fu-head{padding:12px 14px;border-bottom:1px solid #30363f;font-weight:800;display:flex;align-items:center;justify-content:space-between;gap:9px}.fu-body{padding:12px 14px}.fu-table-wrap{overflow:auto}.fu-table{width:100%;border-collapse:collapse}.fu-table th,.fu-table td{padding:10px 9px;border-bottom:1px solid #30363f;text-align:right;font-size:12px;white-space:nowrap}.fu-table th:first-child,.fu-table td:first-child{text-align:left}.fu-table th{color:#9aa3ae;font-size:10px}.fu-muted{color:#929ca8;font-size:11px}.fu-symbol{font-weight:800}.fu-tag{display:inline-block;padding:3px 7px;border-radius:6px;background:#2c3036;color:#b8c1cb;font-size:10px}.fu-btn{border:1px solid #414852;background:#262b32;color:#e8edf2;border-radius:8px;padding:8px 11px;font:inherit;cursor:pointer}.fu-btn:disabled{opacity:.42;cursor:not-allowed}.fu-btn.active{background:#3a281b;border-color:#b86e34;color:#f2a15d}.fu-long{background:#173a2d;border-color:#286b50;color:#c5f7df}.fu-short{background:#41272d;border-color:#79414b;color:#ffdce0}.fu-close{background:#30353d}.fu-select,.fu-input{width:100%;border:1px solid #414852;background:#242930;color:#e8edf2;border-radius:8px;padding:9px;margin:5px 0 11px;font:inherit}.fu-form{display:grid;grid-template-columns:1fr 1fr;gap:8px}.fu-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}.fu-status{min-height:20px;margin:8px 0;font-size:11px;color:#9aa3ae}.fu-status.error{color:#f07a87}.fu-status.success{color:#50ca9b}.fu-chart{display:block;width:100%;height:auto}.fu-position{padding:11px 0;border-bottom:1px solid #30363f}.fu-position:last-child{border:0}.fu-row{display:flex;align-items:center;justify-content:space-between;gap:9px}.fu-up{color:#2ab782}.fu-down{color:#f06b79}.fu-small{font-size:10px;color:#929ca8}.fu-explain{margin-top:9px;font-size:10px;line-height:1.55;color:#89939f}@media(max-width:760px){.fu-layout{grid-template-columns:1fr}.fu-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.fu-body{padding:11px}.fu-card b{font-size:17px}}'+
   '</style>';
  container.innerHTML=css+'<section class="fu-root" data-fu-root>'+
   '<div class="fu-top"><div><div class="fu-title">期货市场</div><div class="fu-note" data-fu="asof">模拟合约 · USD</div></div><span class="fu-tag" data-fu="statusTag">周日—周五开放 · 周六休市</span></div>'+
   '<div class="fu-grid" data-fu="metrics"></div>'+
   '<div class="fu-layout"><div style="display:grid;gap:10px;align-content:start">'+
   '<section class="fu-panel"><div class="fu-head"><span>连续主力合约</span><span class="fu-muted">模拟前月 / 现金结算</span></div><div class="fu-table-wrap"><table class="fu-table"><thead><tr><th>合约</th><th>最新价</th><th>涨跌</th><th>到期日</th><th></th></tr></thead><tbody data-fu="table"></tbody></table></div></section>'+
   '<section class="fu-panel"><div class="fu-head"><span data-fu="chartTitle">合约走势</span><span class="fu-muted">历史模拟报价</span></div><div class="fu-body"><svg class="fu-chart" data-fu="chart" viewBox="0 0 720 220" role="img" aria-label="期货价格历史走势"></svg></div></section>'+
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
  root.insertAdjacentHTML('beforeend','<style>.fu-detail-overlay{position:fixed;inset:0;z-index:9999;display:flex;justify-content:center;background:rgba(5,8,12,.82)}.fu-detail-overlay[hidden]{display:none!important}.fu-detail-sheet{width:min(920px,100%);height:100%;overflow:auto;background:#111418;color:#e9edf2;border-left:1px solid #343a43;border-right:1px solid #343a43}.fu-detail-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:12px;padding:13px 16px;background:rgba(17,20,24,.97);border-bottom:1px solid #30353d;backdrop-filter:blur(14px)}.fu-detail-back{border:0;background:transparent;color:#e9edf2;font-size:25px;padding:0 6px}.fu-detail-head b{font-size:17px}.fu-detail-head small{display:block;color:#929ca8}.fu-detail-body{padding:15px}.fu-detail-quote{font-size:31px;font-weight:850;font-variant-numeric:tabular-nums}.fu-detail-change{font-weight:750;margin-left:9px}.fu-detail-meta{font-size:11px;color:#929ca8;margin-top:6px}.fu-detail-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:14px 0}.fu-detail-cell{border:1px solid #30353d;background:#1a1e23;border-radius:9px;padding:10px;min-width:0}.fu-detail-cell span{display:block;color:#929ca8;font-size:10px;margin-bottom:5px}.fu-detail-cell b{font-size:14px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.fu-detail-chartbox,.fu-detail-order{border:1px solid #30353d;background:#1a1e23;border-radius:11px;padding:12px;margin:12px 0}.fu-detail-chartbox svg{width:100%;height:auto;display:block}.fu-detail-order h3{margin:0 0 10px;font-size:14px}.fu-detail-order label{display:block;color:#929ca8;font-size:11px;margin:8px 0 4px}.fu-detail-order input{width:100%;padding:11px;border:1px solid #414852;border-radius:8px;background:#242930;color:#e9edf2}.fu-detail-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:10px}.fu-detail-actions button{padding:11px;border-radius:9px;border:1px solid #414852;background:#262b32;color:#e9edf2;font:inherit;font-weight:750}.fu-detail-actions [data-fu-detail-action="long"]{background:#173a2d;border-color:#286b50}.fu-detail-actions [data-fu-detail-action="short"]{background:#41272d;border-color:#79414b}.fu-detail-note{font-size:10px;line-height:1.55;color:#929ca8;margin-top:10px}@media(max-width:600px){.fu-detail-body{padding:12px}.fu-detail-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.fu-detail-quote{font-size:27px}}</style><div class="fu-detail-overlay" data-fu="detailOverlay" hidden><section class="fu-detail-sheet"><header class="fu-detail-head"><button class="fu-detail-back" type="button" data-fu-detail-close aria-label="返回">‹</button><div style="flex:1"><b data-fu="detailName">合约详情</b><small data-fu="detailCode"></small></div><span class="fu-muted" data-fu="detailDate"></span></header><div class="fu-detail-body"><div><span class="fu-detail-quote" data-fu="detailPrice">—</span><span class="fu-detail-change" data-fu="detailChange"></span></div><div class="fu-detail-meta" data-fu="detailMeta"></div><div class="fu-detail-grid" data-fu="detailGrid"></div><section class="fu-detail-chartbox"><div class="fu-head" style="padding:0 0 10px;border:0">连续合约走势 <span class="fu-muted">历史模拟报价</span></div><svg data-fu="detailChart" viewBox="0 0 720 240" role="img" aria-label="期货合约走势"></svg></section><section class="fu-detail-order"><h3>期货交易</h3><label>合约张数</label><input data-fu="detailQuantity" type="number" min="1" max="1000" step="1" value="1"><div class="fu-detail-actions"><button type="button" data-fu-detail-action="long">开多</button><button type="button" data-fu-detail-action="short">开空</button><button type="button" data-fu-detail-action="close">平仓</button></div><div class="fu-status" data-fu="detailMessage" aria-live="polite"></div><div class="fu-detail-note">合约详情展示连续主力合约的当前月份合约代码、到期日、乘数、保证金和展期成本。开仓及平仓仍使用同一个主站账户。</div></section></div></section></div>');
  detailOverlay=root.querySelector('[data-fu="detailOverlay"]');if(detailOverlay)document.body.appendChild(detailOverlay);
  function price(v){return '$'+Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});}
  function renderChart(a){
   const svg=one('chart');if(!svg||!a)return;
   const vals=(Array.isArray(a.history)?a.history:[]).concat([a.price]).slice(-100),w=720,h=220,pad=28;
   let min=Math.min.apply(null,vals),max=Math.max.apply(null,vals);if(max-min<1e-8){max+=1;min=Math.max(0,min-1);}
   const pts=vals.map((v,i)=>[pad+i/Math.max(1,vals.length-1)*(w-pad*2),h-pad-(v-min)/(max-min)*(h-pad*2)]);
   const path=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
   svg.innerHTML='<line x1="24" y1="25" x2="696" y2="25" stroke="#343a43"/><line x1="24" y1="110" x2="696" y2="110" stroke="#343a43"/><line x1="24" y1="190" x2="696" y2="190" stroke="#343a43"/><path d="'+path+'" fill="none" stroke="#d88a4b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><text x="24" y="17" fill="#929ca8" font-size="10">'+esc(price(max))+'</text><text x="24" y="210" fill="#929ca8" font-size="10">'+esc(price(min))+'</text>';
   one('chartTitle').textContent=a.name+' · '+a.contractCode;
  }
  function renderDetail(a){
   const panel=one('detailOverlay');if(!panel)return;
   if(!detailOpen||!a){panel.hidden=true;return;}
   panel.hidden=false;
   const q=bridge.quote(a.id)||a;
   one('detailName').textContent=a.name+' · '+a.ticker;
   one('detailCode').textContent=(a.contractCode||'')+' · 连续主力合约';
   one('detailDate').textContent=(opt.clock&&opt.clock().date)||'';
   one('detailPrice').textContent=price(a.price);
   one('detailChange').textContent=pct(a.change);
   one('detailChange').className='fu-detail-change '+(Number(a.change)>=0?'fu-down':'fu-up');
   one('detailMeta').textContent=(a.group||'期货')+' · 到期 '+(a.expiryDate||'—')+' · '+(a.tradable?'可交易':'当前不可交易');
   const cells=[['买一 / Bid',price(q.bid)],['卖一 / Ask',price(q.ask)],['合约乘数',Number(a.multiplier||0).toLocaleString('en-US')+' × '+(a.unit||'')],['最小价格跳动',Number(a.tickSize||0).toFixed(4)],['初始保证金率',(Number(q.initialMargin||0)*100).toFixed(1)+'%'],['维持保证金率',(Number(q.maintenance||0)*100).toFixed(1)+'%'],['动态价差',Number(q.spreadBps||0).toFixed(2)+' bps'],['年化展期 Carry',(Number(q.carryAnnual||0)*100).toFixed(2)+'%'],['合约名义价值',money(Number(a.price)*Number(a.multiplier||1))],['连续合约滚动次数',String(Number(a.rollCount||0))]];
   one('detailGrid').innerHTML=cells.map(x=>'<div class="fu-detail-cell"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+'</b></div>').join('');
   const vals=(Array.isArray(a.history)?a.history:[]).concat([a.price]).slice(-120),svg=one('detailChart');
   if(vals.length){let min=Math.min(...vals),max=Math.max(...vals);if(max-min<1e-8){max+=1;min=Math.max(0,min-1);}const w=720,h=240,pad=26,pts=vals.map((v,i)=>[pad+i/Math.max(1,vals.length-1)*(w-pad*2),h-pad-(v-min)/(max-min)*(h-pad*2)]),path=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');svg.innerHTML='<line x1="26" y1="24" x2="694" y2="24" stroke="#343a43"/><line x1="26" y1="120" x2="694" y2="120" stroke="#343a43"/><line x1="26" y1="214" x2="694" y2="214" stroke="#343a43"/><path d="'+path+'" fill="none" stroke="#d88a4b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><text x="26" y="16" fill="#929ca8" font-size="10">'+esc(price(max))+'</text><text x="26" y="233" fill="#929ca8" font-size="10">'+esc(price(min))+'</text>';}
  }
  function render(){
   if(disposed)return;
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
   one('table').innerHTML=rows.map(a=>'<tr><td><span class="fu-symbol">'+esc(a.ticker)+'</span><div class="fu-small">'+esc(a.name)+'</div><div class="fu-small">'+esc(a.group)+'</div></td><td>'+esc(price(a.price))+'</td><td class="'+sign(a.change)+'">'+esc(pct(a.change))+'</td><td>'+esc(a.expiryDate)+'<div class="fu-small">'+esc(a.contractCode)+'</div></td><td><button class="fu-btn" data-fu-select="'+esc(a.id)+'">查看</button></td></tr>').join('');
   one('select').innerHTML=rows.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.ticker)+' · '+esc(a.name)+'</option>').join('');
   one('select').value=selectedId;
   const qty=Math.max(1,Math.floor(Number(one('quantity').value)||1)),notional=selected.price*selected.multiplier*qty,initial=notional*selected.initialMargin;
   one('notional').textContent=money(notional);one('initial').textContent=money(initial);one('fee').textContent=money(qty*selected.fee);
   one('cash').textContent=money(stats.cash);one('collateral').textContent=money(stats.collateral);
   one('specs').innerHTML='<div class="fu-row"><span class="fu-muted">买一 / 卖一</span><b>'+esc(price(selected.bid))+' / '+esc(price(selected.ask))+'</b></div><div class="fu-row"><span class="fu-muted">动态价差</span><b>'+Number(selected.spreadBps||0).toFixed(2)+' bps</b></div><div class="fu-row"><span class="fu-muted">合约乘数</span><b>'+selected.multiplier.toLocaleString('en-US')+' × '+esc(selected.unit)+'</b></div><div class="fu-row"><span class="fu-muted">最小价格跳动</span><b>'+Number(selected.tickSize||0).toFixed(4)+'</b></div><div class="fu-row"><span class="fu-muted">初始保证金率</span><b>'+(selected.initialMargin*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">维持保证金率</span><b>'+(selected.maintenance*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">波动风险附加</span><b>'+(Number(selected.marginStress||0)*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">年化展期 Carry</span><b>'+(Number(selected.carryAnnual||0)*100).toFixed(2)+'%</b></div><div class="fu-row"><span class="fu-muted">当前合约到期日</span><b>'+esc(selected.expiryDate)+'</b></div><div class="fu-row"><span class="fu-muted">连续合约滚动次数</span><b>'+Number(selected.rollCount||0)+'</b></div>';
   renderChart(selected);
   one('positionCount').textContent=pos.length+' 笔';
   const settlementRows=typeof bridge.settlements==='function'?bridge.settlements(20):[];
   one('settlementCount').textContent=settlementRows.length+' 笔';
   one('settlements').innerHTML=settlementRows.map(row=>'<tr><td>'+esc(row.time||row.date)+'</td><td><b>'+esc(row.ticker)+'</b><div class="fu-small">'+esc(row.contractCode||'')+'</div></td><td>'+Number(row.contracts||0).toFixed(0)+'</td><td class="'+sign(row.variation)+'">'+esc(money(row.variation))+'</td><td>'+esc(price(row.settlementPrice))+'</td></tr>').join('')||'<tr><td colspan="5" class="fu-muted">暂无期货结算记录</td></tr>';
   one('positions').innerHTML=pos.map(p=>'<div class="fu-position"><div class="fu-row"><b>'+esc(p.ticker)+' · '+p.direction+'</b><b>'+p.quantity+' 张</b></div><div class="fu-row fu-muted"><span>结算基准 '+price(p.lastSettlementPrice)+' · 现价 '+price(p.price)+'</span><b class="'+sign(p.totalPnl)+'">'+money(p.totalPnl)+'</b></div><div class="fu-row fu-small"><span>本时段未结算 '+money(p.unrealizedPnl)+' · 保证金 '+money(p.collateral)+' · 维持要求 '+money(p.maintenanceMargin)+'</span><button class="fu-btn" data-fu-close="'+esc(p.id)+'">全部平仓</button></div><div class="fu-small">当前主力合约 '+esc(p.contractCode)+' · 到期 '+esc(p.expiryDate)+' · 已滚动 '+p.rollCount+' 次</div></div>').join('')||'<div class="fu-muted">暂无期货持仓</div>';
   if(lastError){one('message').textContent=lastError;one('message').className='fu-status error';}
   renderDetail(selected);
  }
  function submit(action,id,quantity){
   const result=bridge.executeOrder({instrumentId:id||selectedId,side:action,quantity:quantity||one('quantity').value});
   if(!result.ok){lastError=result.error||'订单未执行。';one('message').textContent=lastError;one('message').className='fu-status error';if(typeof opt.onError==='function')opt.onError(result);return result;}
   lastError='';one('message').textContent='订单已执行：'+result.instrument.ticker+' · '+action+' '+result.quantity+' 张';one('message').className='fu-status success';
   if(typeof opt.onChange==='function')opt.onChange(result);render();return result;
  }
  function onClick(event){
   const select=event.target.closest('[data-fu-select]');if(select){selectedId=select.getAttribute('data-fu-select');detailOpen=true;render();return;}
   const close=event.target.closest('[data-fu-close]');if(close){const id=close.getAttribute('data-fu-close'),p=bridge.positions().find(x=>x.id===id);if(p)submit('close',id,p.quantity);return;}
   const action=event.target.closest('[data-fu-action]');if(action){const type=action.getAttribute('data-fu-action');if(type==='refresh'){render();return;}submit(type,selectedId);}
  }
  one('select').addEventListener('change',event=>{selectedId=event.target.value;render();});
  one('quantity').addEventListener('input',render);
  root.addEventListener('click',onClick);
  function onDetailClick(event){
   const back=event.target.closest('[data-fu-detail-close]');if(back){detailOpen=false;render();return;}
   const action=event.target.closest('[data-fu-detail-action]');if(action){const qty=one('detailQuantity').value;const result=submit(action.getAttribute('data-fu-detail-action'),selectedId,qty);if(result.ok)one('detailMessage').textContent='订单已执行：'+result.instrument.ticker+' · '+result.quantity+' 张';}
  }
  if(detailOverlay)detailOverlay.addEventListener('click',onDetailClick);render();
  return {render,dispose(){disposed=true;root.removeEventListener('click',onClick);if(detailOverlay&&detailOverlay.parentNode)detailOverlay.parentNode.removeChild(detailOverlay);container.innerHTML='';}};
 }
 return {mount};
});+Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});}
  function renderChart(a){
   const svg=one('chart');if(!svg||!a)return;
   const vals=(Array.isArray(a.history)?a.history:[]).concat([a.price]).slice(-100),w=720,h=220,pad=28;
   let min=Math.min.apply(null,vals),max=Math.max.apply(null,vals);if(max-min<1e-8){max+=1;min=Math.max(0,min-1);}
   const pts=vals.map((v,i)=>[pad+i/Math.max(1,vals.length-1)*(w-pad*2),h-pad-(v-min)/(max-min)*(h-pad*2)]);
   const path=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
   svg.innerHTML='<line x1="24" y1="25" x2="696" y2="25" stroke="#343a43"/><line x1="24" y1="110" x2="696" y2="110" stroke="#343a43"/><line x1="24" y1="190" x2="696" y2="190" stroke="#343a43"/><path d="'+path+'" fill="none" stroke="#d88a4b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><text x="24" y="17" fill="#929ca8" font-size="10">'+esc(price(max))+'</text><text x="24" y="210" fill="#929ca8" font-size="10">'+esc(price(min))+'</text>';
   one('chartTitle').textContent=a.name+' · '+a.contractCode;
  }
  function renderDetail(a){
   const panel=one('detailOverlay');if(!panel)return;
   if(!detailOpen||!a){panel.hidden=true;return;}
   panel.hidden=false;
   const q=bridge.quote(a.id)||a;
   one('detailName').textContent=a.name+' · '+a.ticker;
   one('detailCode').textContent=(a.contractCode||'')+' · 连续主力合约';
   one('detailDate').textContent=(opt.clock&&opt.clock().date)||'';
   one('detailPrice').textContent=price(a.price);
   one('detailChange').textContent=pct(a.change);
   one('detailChange').className='fu-detail-change '+(Number(a.change)>=0?'fu-down':'fu-up');
   one('detailMeta').textContent=(a.group||'期货')+' · 到期 '+(a.expiryDate||'—')+' · '+(a.tradable?'可交易':'当前不可交易');
   const cells=[['买一 / Bid',price(q.bid)],['卖一 / Ask',price(q.ask)],['合约乘数',Number(a.multiplier||0).toLocaleString('en-US')+' × '+(a.unit||'')],['最小价格跳动',Number(a.tickSize||0).toFixed(4)],['初始保证金率',(Number(q.initialMargin||0)*100).toFixed(1)+'%'],['维持保证金率',(Number(q.maintenance||0)*100).toFixed(1)+'%'],['动态价差',Number(q.spreadBps||0).toFixed(2)+' bps'],['年化展期 Carry',(Number(q.carryAnnual||0)*100).toFixed(2)+'%'],['合约名义价值',money(Number(a.price)*Number(a.multiplier||1))],['连续合约滚动次数',String(Number(a.rollCount||0))]];
   one('detailGrid').innerHTML=cells.map(x=>'<div class="fu-detail-cell"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+'</b></div>').join('');
   const vals=(Array.isArray(a.history)?a.history:[]).concat([a.price]).slice(-120),svg=one('detailChart');
   if(vals.length){let min=Math.min(...vals),max=Math.max(...vals);if(max-min<1e-8){max+=1;min=Math.max(0,min-1);}const w=720,h=240,pad=26,pts=vals.map((v,i)=>[pad+i/Math.max(1,vals.length-1)*(w-pad*2),h-pad-(v-min)/(max-min)*(h-pad*2)]),path=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');svg.innerHTML='<line x1="26" y1="24" x2="694" y2="24" stroke="#343a43"/><line x1="26" y1="120" x2="694" y2="120" stroke="#343a43"/><line x1="26" y1="214" x2="694" y2="214" stroke="#343a43"/><path d="'+path+'" fill="none" stroke="#d88a4b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><text x="26" y="16" fill="#929ca8" font-size="10">'+esc(price(max))+'</text><text x="26" y="233" fill="#929ca8" font-size="10">'+esc(price(min))+'</text>';}
  }
  function render(){
   if(disposed)return;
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
   one('table').innerHTML=rows.map(a=>'<tr><td><span class="fu-symbol">'+esc(a.ticker)+'</span><div class="fu-small">'+esc(a.name)+'</div><div class="fu-small">'+esc(a.group)+'</div></td><td>'+esc(price(a.price))+'</td><td class="'+sign(a.change)+'">'+esc(pct(a.change))+'</td><td>'+esc(a.expiryDate)+'<div class="fu-small">'+esc(a.contractCode)+'</div></td><td><button class="fu-btn" data-fu-select="'+esc(a.id)+'">查看</button></td></tr>').join('');
   one('select').innerHTML=rows.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.ticker)+' · '+esc(a.name)+'</option>').join('');
   one('select').value=selectedId;
   const qty=Math.max(1,Math.floor(Number(one('quantity').value)||1)),notional=selected.price*selected.multiplier*qty,initial=notional*selected.initialMargin;
   one('notional').textContent=money(notional);one('initial').textContent=money(initial);one('fee').textContent=money(qty*selected.fee);
   one('cash').textContent=money(stats.cash);one('collateral').textContent=money(stats.collateral);
   one('specs').innerHTML='<div class="fu-row"><span class="fu-muted">买一 / 卖一</span><b>'+esc(price(selected.bid))+' / '+esc(price(selected.ask))+'</b></div><div class="fu-row"><span class="fu-muted">动态价差</span><b>'+Number(selected.spreadBps||0).toFixed(2)+' bps</b></div><div class="fu-row"><span class="fu-muted">合约乘数</span><b>'+selected.multiplier.toLocaleString('en-US')+' × '+esc(selected.unit)+'</b></div><div class="fu-row"><span class="fu-muted">最小价格跳动</span><b>'+Number(selected.tickSize||0).toFixed(4)+'</b></div><div class="fu-row"><span class="fu-muted">初始保证金率</span><b>'+(selected.initialMargin*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">维持保证金率</span><b>'+(selected.maintenance*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">波动风险附加</span><b>'+(Number(selected.marginStress||0)*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">年化展期 Carry</span><b>'+(Number(selected.carryAnnual||0)*100).toFixed(2)+'%</b></div><div class="fu-row"><span class="fu-muted">当前合约到期日</span><b>'+esc(selected.expiryDate)+'</b></div><div class="fu-row"><span class="fu-muted">连续合约滚动次数</span><b>'+Number(selected.rollCount||0)+'</b></div>';
   renderChart(selected);
   one('positionCount').textContent=pos.length+' 笔';
   const settlementRows=typeof bridge.settlements==='function'?bridge.settlements(20):[];
   one('settlementCount').textContent=settlementRows.length+' 笔';
   one('settlements').innerHTML=settlementRows.map(row=>'<tr><td>'+esc(row.time||row.date)+'</td><td><b>'+esc(row.ticker)+'</b><div class="fu-small">'+esc(row.contractCode||'')+'</div></td><td>'+Number(row.contracts||0).toFixed(0)+'</td><td class="'+sign(row.variation)+'">'+esc(money(row.variation))+'</td><td>'+esc(price(row.settlementPrice))+'</td></tr>').join('')||'<tr><td colspan="5" class="fu-muted">暂无期货结算记录</td></tr>';
   one('positions').innerHTML=pos.map(p=>'<div class="fu-position"><div class="fu-row"><b>'+esc(p.ticker)+' · '+p.direction+'</b><b>'+p.quantity+' 张</b></div><div class="fu-row fu-muted"><span>结算基准 '+price(p.lastSettlementPrice)+' · 现价 '+price(p.price)+'</span><b class="'+sign(p.totalPnl)+'">'+money(p.totalPnl)+'</b></div><div class="fu-row fu-small"><span>本时段未结算 '+money(p.unrealizedPnl)+' · 保证金 '+money(p.collateral)+' · 维持要求 '+money(p.maintenanceMargin)+'</span><button class="fu-btn" data-fu-close="'+esc(p.id)+'">全部平仓</button></div><div class="fu-small">当前主力合约 '+esc(p.contractCode)+' · 到期 '+esc(p.expiryDate)+' · 已滚动 '+p.rollCount+' 次</div></div>').join('')||'<div class="fu-muted">暂无期货持仓</div>';
   if(lastError){one('message').textContent=lastError;one('message').className='fu-status error';}
   renderDetail(selected);
  }
  function submit(action,id,quantity){
   const result=bridge.executeOrder({instrumentId:id||selectedId,side:action,quantity:quantity||one('quantity').value});
   if(!result.ok){lastError=result.error||'订单未执行。';one('message').textContent=lastError;one('message').className='fu-status error';if(typeof opt.onError==='function')opt.onError(result);return result;}
   lastError='';one('message').textContent='订单已执行：'+result.instrument.ticker+' · '+action+' '+result.quantity+' 张';one('message').className='fu-status success';
   if(typeof opt.onChange==='function')opt.onChange(result);render();return result;
  }
  function onClick(event){
   const back=event.target.closest('[data-fu-detail-close]');if(back){detailOpen=false;render();return;}
   const detailAction=event.target.closest('[data-fu-detail-action]');if(detailAction){const qty=one('detailQuantity').value;const result=submit(detailAction.getAttribute('data-fu-detail-action'),selectedId,qty);if(result.ok)one('detailMessage').textContent='订单已执行：'+result.instrument.ticker+' · '+result.quantity+' 张';return;}
   const select=event.target.closest('[data-fu-select]');if(select){selectedId=select.getAttribute('data-fu-select');detailOpen=true;render();return;}
   const close=event.target.closest('[data-fu-close]');if(close){const id=close.getAttribute('data-fu-close'),p=bridge.positions().find(x=>x.id===id);if(p)submit('close',id,p.quantity);return;}
   const action=event.target.closest('[data-fu-action]');if(action){const type=action.getAttribute('data-fu-action');if(type==='refresh'){render();return;}submit(type,selectedId);}
  }
  one('select').addEventListener('change',event=>{selectedId=event.target.value;render();});
  one('quantity').addEventListener('input',render);
  root.addEventListener('click',onClick);render();
  return {render,dispose(){disposed=true;root.removeEventListener('click',onClick);container.innerHTML='';}};
 }
 return {mount};
});+Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});}
  function renderChart(a){
   const svg=one('chart');if(!svg||!a)return;
   const vals=(Array.isArray(a.history)?a.history:[]).concat([a.price]).slice(-100),w=720,h=220,pad=28;
   let min=Math.min.apply(null,vals),max=Math.max.apply(null,vals);if(max-min<1e-8){max+=1;min=Math.max(0,min-1);}
   const pts=vals.map((v,i)=>[pad+i/Math.max(1,vals.length-1)*(w-pad*2),h-pad-(v-min)/(max-min)*(h-pad*2)]);
   const path=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
   svg.innerHTML='<line x1="24" y1="25" x2="696" y2="25" stroke="#343a43"/><line x1="24" y1="110" x2="696" y2="110" stroke="#343a43"/><line x1="24" y1="190" x2="696" y2="190" stroke="#343a43"/><path d="'+path+'" fill="none" stroke="#d88a4b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><text x="24" y="17" fill="#929ca8" font-size="10">'+esc(price(max))+'</text><text x="24" y="210" fill="#929ca8" font-size="10">'+esc(price(min))+'</text>';
   one('chartTitle').textContent=a.name+' · '+a.contractCode;
  }
  function renderDetail(a){
   const panel=one('detailOverlay');if(!panel)return;
   if(!detailOpen||!a){panel.hidden=true;return;}
   panel.hidden=false;
   const q=bridge.quote(a.id)||a;
   one('detailName').textContent=a.name+' · '+a.ticker;
   one('detailCode').textContent=(a.contractCode||'')+' · 连续主力合约';
   one('detailDate').textContent=(opt.clock&&opt.clock().date)||'';
   one('detailPrice').textContent=price(a.price);
   one('detailChange').textContent=pct(a.change);
   one('detailChange').className='fu-detail-change '+(Number(a.change)>=0?'fu-down':'fu-up');
   one('detailMeta').textContent=(a.group||'期货')+' · 到期 '+(a.expiryDate||'—')+' · '+(a.tradable?'可交易':'当前不可交易');
   const cells=[['买一 / Bid',price(q.bid)],['卖一 / Ask',price(q.ask)],['合约乘数',Number(a.multiplier||0).toLocaleString('en-US')+' × '+(a.unit||'')],['最小价格跳动',Number(a.tickSize||0).toFixed(4)],['初始保证金率',(Number(q.initialMargin||0)*100).toFixed(1)+'%'],['维持保证金率',(Number(q.maintenance||0)*100).toFixed(1)+'%'],['动态价差',Number(q.spreadBps||0).toFixed(2)+' bps'],['年化展期 Carry',(Number(q.carryAnnual||0)*100).toFixed(2)+'%'],['合约名义价值',money(Number(a.price)*Number(a.multiplier||1))],['连续合约滚动次数',String(Number(a.rollCount||0))]];
   one('detailGrid').innerHTML=cells.map(x=>'<div class="fu-detail-cell"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+'</b></div>').join('');
   const vals=(Array.isArray(a.history)?a.history:[]).concat([a.price]).slice(-120),svg=one('detailChart');
   if(vals.length){let min=Math.min(...vals),max=Math.max(...vals);if(max-min<1e-8){max+=1;min=Math.max(0,min-1);}const w=720,h=240,pad=26,pts=vals.map((v,i)=>[pad+i/Math.max(1,vals.length-1)*(w-pad*2),h-pad-(v-min)/(max-min)*(h-pad*2)]),path=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');svg.innerHTML='<line x1="26" y1="24" x2="694" y2="24" stroke="#343a43"/><line x1="26" y1="120" x2="694" y2="120" stroke="#343a43"/><line x1="26" y1="214" x2="694" y2="214" stroke="#343a43"/><path d="'+path+'" fill="none" stroke="#d88a4b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><text x="26" y="16" fill="#929ca8" font-size="10">'+esc(price(max))+'</text><text x="26" y="233" fill="#929ca8" font-size="10">'+esc(price(min))+'</text>';}
  }
  function render(){
   if(disposed)return;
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
   one('table').innerHTML=rows.map(a=>'<tr><td><span class="fu-symbol">'+esc(a.ticker)+'</span><div class="fu-small">'+esc(a.name)+'</div><div class="fu-small">'+esc(a.group)+'</div></td><td>'+esc(price(a.price))+'</td><td class="'+sign(a.change)+'">'+esc(pct(a.change))+'</td><td>'+esc(a.expiryDate)+'<div class="fu-small">'+esc(a.contractCode)+'</div></td><td><button class="fu-btn" data-fu-select="'+esc(a.id)+'">查看</button></td></tr>').join('');
   one('select').innerHTML=rows.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.ticker)+' · '+esc(a.name)+'</option>').join('');
   one('select').value=selectedId;
   const qty=Math.max(1,Math.floor(Number(one('quantity').value)||1)),notional=selected.price*selected.multiplier*qty,initial=notional*selected.initialMargin;
   one('notional').textContent=money(notional);one('initial').textContent=money(initial);one('fee').textContent=money(qty*selected.fee);
   one('cash').textContent=money(stats.cash);one('collateral').textContent=money(stats.collateral);
   one('specs').innerHTML='<div class="fu-row"><span class="fu-muted">买一 / 卖一</span><b>'+esc(price(selected.bid))+' / '+esc(price(selected.ask))+'</b></div><div class="fu-row"><span class="fu-muted">动态价差</span><b>'+Number(selected.spreadBps||0).toFixed(2)+' bps</b></div><div class="fu-row"><span class="fu-muted">合约乘数</span><b>'+selected.multiplier.toLocaleString('en-US')+' × '+esc(selected.unit)+'</b></div><div class="fu-row"><span class="fu-muted">最小价格跳动</span><b>'+Number(selected.tickSize||0).toFixed(4)+'</b></div><div class="fu-row"><span class="fu-muted">初始保证金率</span><b>'+(selected.initialMargin*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">维持保证金率</span><b>'+(selected.maintenance*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">波动风险附加</span><b>'+(Number(selected.marginStress||0)*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">年化展期 Carry</span><b>'+(Number(selected.carryAnnual||0)*100).toFixed(2)+'%</b></div><div class="fu-row"><span class="fu-muted">当前合约到期日</span><b>'+esc(selected.expiryDate)+'</b></div><div class="fu-row"><span class="fu-muted">连续合约滚动次数</span><b>'+Number(selected.rollCount||0)+'</b></div>';
   renderChart(selected);
   one('positionCount').textContent=pos.length+' 笔';
   const settlementRows=typeof bridge.settlements==='function'?bridge.settlements(20):[];
   one('settlementCount').textContent=settlementRows.length+' 笔';
   one('settlements').innerHTML=settlementRows.map(row=>'<tr><td>'+esc(row.time||row.date)+'</td><td><b>'+esc(row.ticker)+'</b><div class="fu-small">'+esc(row.contractCode||'')+'</div></td><td>'+Number(row.contracts||0).toFixed(0)+'</td><td class="'+sign(row.variation)+'">'+esc(money(row.variation))+'</td><td>'+esc(price(row.settlementPrice))+'</td></tr>').join('')||'<tr><td colspan="5" class="fu-muted">暂无期货结算记录</td></tr>';
   one('positions').innerHTML=pos.map(p=>'<div class="fu-position"><div class="fu-row"><b>'+esc(p.ticker)+' · '+p.direction+'</b><b>'+p.quantity+' 张</b></div><div class="fu-row fu-muted"><span>结算基准 '+price(p.lastSettlementPrice)+' · 现价 '+price(p.price)+'</span><b class="'+sign(p.totalPnl)+'">'+money(p.totalPnl)+'</b></div><div class="fu-row fu-small"><span>本时段未结算 '+money(p.unrealizedPnl)+' · 保证金 '+money(p.collateral)+' · 维持要求 '+money(p.maintenanceMargin)+'</span><button class="fu-btn" data-fu-close="'+esc(p.id)+'">全部平仓</button></div><div class="fu-small">当前主力合约 '+esc(p.contractCode)+' · 到期 '+esc(p.expiryDate)+' · 已滚动 '+p.rollCount+' 次</div></div>').join('')||'<div class="fu-muted">暂无期货持仓</div>';
   if(lastError){one('message').textContent=lastError;one('message').className='fu-status error';}
   renderDetail(selected);
  }
  function submit(action,id,quantity){
   const result=bridge.executeOrder({instrumentId:id||selectedId,side:action,quantity:quantity||one('quantity').value});
   if(!result.ok){lastError=result.error||'订单未执行。';one('message').textContent=lastError;one('message').className='fu-status error';if(typeof opt.onError==='function')opt.onError(result);return result;}
   lastError='';one('message').textContent='订单已执行：'+result.instrument.ticker+' · '+action+' '+result.quantity+' 张';one('message').className='fu-status success';
   if(typeof opt.onChange==='function')opt.onChange(result);render();return result;
  }
  function onClick(event){
   const select=event.target.closest('[data-fu-select]');if(select){selectedId=select.getAttribute('data-fu-select');detailOpen=true;render();return;}
   const close=event.target.closest('[data-fu-close]');if(close){const id=close.getAttribute('data-fu-close'),p=bridge.positions().find(x=>x.id===id);if(p)submit('close',id,p.quantity);return;}
   const action=event.target.closest('[data-fu-action]');if(action){const type=action.getAttribute('data-fu-action');if(type==='refresh'){render();return;}submit(type,selectedId);}
  }
  one('select').addEventListener('change',event=>{selectedId=event.target.value;render();});
  one('quantity').addEventListener('input',render);
  root.addEventListener('click',onClick);
  function onDetailClick(event){
   const back=event.target.closest('[data-fu-detail-close]');if(back){detailOpen=false;render();return;}
   const action=event.target.closest('[data-fu-detail-action]');if(action){const qty=one('detailQuantity').value;const result=submit(action.getAttribute('data-fu-detail-action'),selectedId,qty);if(result.ok)one('detailMessage').textContent='订单已执行：'+result.instrument.ticker+' · '+result.quantity+' 张';}
  }
  if(detailOverlay)detailOverlay.addEventListener('click',onDetailClick);render();
  return {render,dispose(){disposed=true;root.removeEventListener('click',onClick);if(detailOverlay&&detailOverlay.parentNode)detailOverlay.parentNode.removeChild(detailOverlay);container.innerHTML='';}};
 }
 return {mount};
});+Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});}
  function renderChart(a){
   const svg=one('chart');if(!svg||!a)return;
   const vals=(Array.isArray(a.history)?a.history:[]).concat([a.price]).slice(-100),w=720,h=220,pad=28;
   let min=Math.min.apply(null,vals),max=Math.max.apply(null,vals);if(max-min<1e-8){max+=1;min=Math.max(0,min-1);}
   const pts=vals.map((v,i)=>[pad+i/Math.max(1,vals.length-1)*(w-pad*2),h-pad-(v-min)/(max-min)*(h-pad*2)]);
   const path=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
   svg.innerHTML='<line x1="24" y1="25" x2="696" y2="25" stroke="#343a43"/><line x1="24" y1="110" x2="696" y2="110" stroke="#343a43"/><line x1="24" y1="190" x2="696" y2="190" stroke="#343a43"/><path d="'+path+'" fill="none" stroke="#d88a4b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><text x="24" y="17" fill="#929ca8" font-size="10">'+esc(price(max))+'</text><text x="24" y="210" fill="#929ca8" font-size="10">'+esc(price(min))+'</text>';
   one('chartTitle').textContent=a.name+' · '+a.contractCode;
  }
  function renderDetail(a){
   const panel=one('detailOverlay');if(!panel)return;
   if(!detailOpen||!a){panel.hidden=true;return;}
   panel.hidden=false;
   const q=bridge.quote(a.id)||a;
   one('detailName').textContent=a.name+' · '+a.ticker;
   one('detailCode').textContent=(a.contractCode||'')+' · 连续主力合约';
   one('detailDate').textContent=(opt.clock&&opt.clock().date)||'';
   one('detailPrice').textContent=price(a.price);
   one('detailChange').textContent=pct(a.change);
   one('detailChange').className='fu-detail-change '+(Number(a.change)>=0?'fu-down':'fu-up');
   one('detailMeta').textContent=(a.group||'期货')+' · 到期 '+(a.expiryDate||'—')+' · '+(a.tradable?'可交易':'当前不可交易');
   const cells=[['买一 / Bid',price(q.bid)],['卖一 / Ask',price(q.ask)],['合约乘数',Number(a.multiplier||0).toLocaleString('en-US')+' × '+(a.unit||'')],['最小价格跳动',Number(a.tickSize||0).toFixed(4)],['初始保证金率',(Number(q.initialMargin||0)*100).toFixed(1)+'%'],['维持保证金率',(Number(q.maintenance||0)*100).toFixed(1)+'%'],['动态价差',Number(q.spreadBps||0).toFixed(2)+' bps'],['年化展期 Carry',(Number(q.carryAnnual||0)*100).toFixed(2)+'%'],['合约名义价值',money(Number(a.price)*Number(a.multiplier||1))],['连续合约滚动次数',String(Number(a.rollCount||0))]];
   one('detailGrid').innerHTML=cells.map(x=>'<div class="fu-detail-cell"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+'</b></div>').join('');
   const vals=(Array.isArray(a.history)?a.history:[]).concat([a.price]).slice(-120),svg=one('detailChart');
   if(vals.length){let min=Math.min(...vals),max=Math.max(...vals);if(max-min<1e-8){max+=1;min=Math.max(0,min-1);}const w=720,h=240,pad=26,pts=vals.map((v,i)=>[pad+i/Math.max(1,vals.length-1)*(w-pad*2),h-pad-(v-min)/(max-min)*(h-pad*2)]),path=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');svg.innerHTML='<line x1="26" y1="24" x2="694" y2="24" stroke="#343a43"/><line x1="26" y1="120" x2="694" y2="120" stroke="#343a43"/><line x1="26" y1="214" x2="694" y2="214" stroke="#343a43"/><path d="'+path+'" fill="none" stroke="#d88a4b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><text x="26" y="16" fill="#929ca8" font-size="10">'+esc(price(max))+'</text><text x="26" y="233" fill="#929ca8" font-size="10">'+esc(price(min))+'</text>';}
  }
  function render(){
   if(disposed)return;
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
   one('table').innerHTML=rows.map(a=>'<tr><td><span class="fu-symbol">'+esc(a.ticker)+'</span><div class="fu-small">'+esc(a.name)+'</div><div class="fu-small">'+esc(a.group)+'</div></td><td>'+esc(price(a.price))+'</td><td class="'+sign(a.change)+'">'+esc(pct(a.change))+'</td><td>'+esc(a.expiryDate)+'<div class="fu-small">'+esc(a.contractCode)+'</div></td><td><button class="fu-btn" data-fu-select="'+esc(a.id)+'">查看</button></td></tr>').join('');
   one('select').innerHTML=rows.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.ticker)+' · '+esc(a.name)+'</option>').join('');
   one('select').value=selectedId;
   const qty=Math.max(1,Math.floor(Number(one('quantity').value)||1)),notional=selected.price*selected.multiplier*qty,initial=notional*selected.initialMargin;
   one('notional').textContent=money(notional);one('initial').textContent=money(initial);one('fee').textContent=money(qty*selected.fee);
   one('cash').textContent=money(stats.cash);one('collateral').textContent=money(stats.collateral);
   one('specs').innerHTML='<div class="fu-row"><span class="fu-muted">买一 / 卖一</span><b>'+esc(price(selected.bid))+' / '+esc(price(selected.ask))+'</b></div><div class="fu-row"><span class="fu-muted">动态价差</span><b>'+Number(selected.spreadBps||0).toFixed(2)+' bps</b></div><div class="fu-row"><span class="fu-muted">合约乘数</span><b>'+selected.multiplier.toLocaleString('en-US')+' × '+esc(selected.unit)+'</b></div><div class="fu-row"><span class="fu-muted">最小价格跳动</span><b>'+Number(selected.tickSize||0).toFixed(4)+'</b></div><div class="fu-row"><span class="fu-muted">初始保证金率</span><b>'+(selected.initialMargin*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">维持保证金率</span><b>'+(selected.maintenance*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">波动风险附加</span><b>'+(Number(selected.marginStress||0)*100).toFixed(1)+'%</b></div><div class="fu-row"><span class="fu-muted">年化展期 Carry</span><b>'+(Number(selected.carryAnnual||0)*100).toFixed(2)+'%</b></div><div class="fu-row"><span class="fu-muted">当前合约到期日</span><b>'+esc(selected.expiryDate)+'</b></div><div class="fu-row"><span class="fu-muted">连续合约滚动次数</span><b>'+Number(selected.rollCount||0)+'</b></div>';
   renderChart(selected);
   one('positionCount').textContent=pos.length+' 笔';
   const settlementRows=typeof bridge.settlements==='function'?bridge.settlements(20):[];
   one('settlementCount').textContent=settlementRows.length+' 笔';
   one('settlements').innerHTML=settlementRows.map(row=>'<tr><td>'+esc(row.time||row.date)+'</td><td><b>'+esc(row.ticker)+'</b><div class="fu-small">'+esc(row.contractCode||'')+'</div></td><td>'+Number(row.contracts||0).toFixed(0)+'</td><td class="'+sign(row.variation)+'">'+esc(money(row.variation))+'</td><td>'+esc(price(row.settlementPrice))+'</td></tr>').join('')||'<tr><td colspan="5" class="fu-muted">暂无期货结算记录</td></tr>';
   one('positions').innerHTML=pos.map(p=>'<div class="fu-position"><div class="fu-row"><b>'+esc(p.ticker)+' · '+p.direction+'</b><b>'+p.quantity+' 张</b></div><div class="fu-row fu-muted"><span>结算基准 '+price(p.lastSettlementPrice)+' · 现价 '+price(p.price)+'</span><b class="'+sign(p.totalPnl)+'">'+money(p.totalPnl)+'</b></div><div class="fu-row fu-small"><span>本时段未结算 '+money(p.unrealizedPnl)+' · 保证金 '+money(p.collateral)+' · 维持要求 '+money(p.maintenanceMargin)+'</span><button class="fu-btn" data-fu-close="'+esc(p.id)+'">全部平仓</button></div><div class="fu-small">当前主力合约 '+esc(p.contractCode)+' · 到期 '+esc(p.expiryDate)+' · 已滚动 '+p.rollCount+' 次</div></div>').join('')||'<div class="fu-muted">暂无期货持仓</div>';
   if(lastError){one('message').textContent=lastError;one('message').className='fu-status error';}
   renderDetail(selected);
  }
  function submit(action,id,quantity){
   const result=bridge.executeOrder({instrumentId:id||selectedId,side:action,quantity:quantity||one('quantity').value});
   if(!result.ok){lastError=result.error||'订单未执行。';one('message').textContent=lastError;one('message').className='fu-status error';if(typeof opt.onError==='function')opt.onError(result);return result;}
   lastError='';one('message').textContent='订单已执行：'+result.instrument.ticker+' · '+action+' '+result.quantity+' 张';one('message').className='fu-status success';
   if(typeof opt.onChange==='function')opt.onChange(result);render();return result;
  }
  function onClick(event){
   const back=event.target.closest('[data-fu-detail-close]');if(back){detailOpen=false;render();return;}
   const detailAction=event.target.closest('[data-fu-detail-action]');if(detailAction){const qty=one('detailQuantity').value;const result=submit(detailAction.getAttribute('data-fu-detail-action'),selectedId,qty);if(result.ok)one('detailMessage').textContent='订单已执行：'+result.instrument.ticker+' · '+result.quantity+' 张';return;}
   const select=event.target.closest('[data-fu-select]');if(select){selectedId=select.getAttribute('data-fu-select');detailOpen=true;render();return;}
   const close=event.target.closest('[data-fu-close]');if(close){const id=close.getAttribute('data-fu-close'),p=bridge.positions().find(x=>x.id===id);if(p)submit('close',id,p.quantity);return;}
   const action=event.target.closest('[data-fu-action]');if(action){const type=action.getAttribute('data-fu-action');if(type==='refresh'){render();return;}submit(type,selectedId);}
  }
  one('select').addEventListener('change',event=>{selectedId=event.target.value;render();});
  one('quantity').addEventListener('input',render);
  root.addEventListener('click',onClick);render();
  return {render,dispose(){disposed=true;root.removeEventListener('click',onClick);container.innerHTML='';}};
 }
 return {mount};
});