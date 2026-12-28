(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.EquityOptionsUI=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const money=v=>'$'+Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const signed=v=>(Number(v)>=0?'+':'')+money(v);
  const pct=v=>(Number(v||0)*100).toFixed(1)+'%';
  function mount(container,bridge,options){
    if(!container||!bridge)throw new Error('EquityOptionsUI requires a container and adapter.');
    const opt=options||{},state=opt.state||{},onChange=typeof opt.onChange==='function'?opt.onChange:()=>{};
    let selectedStockId='',selectedExpiry='',selectedContractId='',lastError='',lastMessage='',detailOpen=false,discoveryFilter='all';
    const css='<style>'+
      '.eo-root{color:#17212d;font:13px/1.5 system-ui,-apple-system,"PingFang SC",sans-serif}.eo-root *{box-sizing:border-box}.eo-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:12px}.eo-title{font-size:20px;font-weight:850}.eo-muted{font-size:11px;color:#7a8794}.eo-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.eo-card,.eo-panel{border:1px solid #e5eaf0;border-radius:11px;background:#fff;min-width:0}.eo-card{padding:12px}.eo-card span{display:block;color:#788593;font-size:11px}.eo-card b{display:block;font-size:20px;font-variant-numeric:tabular-nums;margin-top:3px}.eo-layout{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(280px,.85fr);gap:10px;margin-top:11px}.eo-layout{grid-template-columns:minmax(0,1fr)!important}.eo-layout>div:last-child{display:none!important}.eo-panel{overflow:hidden}.eo-panel-head{padding:11px 13px;border-bottom:1px solid #edf0f3;font-weight:750;display:flex;justify-content:space-between;gap:10px;align-items:center}.eo-panel-body{padding:12px 13px}.eo-controls{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-bottom:10px}.eo-controls label,.eo-form label{display:block;font-size:11px;color:#718091;margin-bottom:4px}.eo-select,.eo-input{width:100%;padding:9px 10px;border:1px solid #dce3ea;border-radius:8px;background:#fff;color:#17212d;font:inherit;min-width:0}.eo-table-wrap{overflow:auto}.eo-table{width:100%;border-collapse:collapse;min-width:680px}.eo-table th,.eo-table td{padding:8px 7px;border-bottom:1px solid #eff2f5;text-align:right;font-size:11px;white-space:nowrap;font-variant-numeric:tabular-nums}.eo-table th{color:#778593;font-size:10px}.eo-table th:first-child,.eo-table td:first-child{text-align:left}.eo-strike{font-weight:800}.eo-option-btn{border:1px solid #dce5ed;background:#f8fafc;border-radius:7px;padding:5px 7px;color:#1b3348;font:inherit;cursor:pointer}.eo-option-btn.selected{border-color:#3a78b8;background:#edf5ff;color:#185b98}.eo-option-btn:disabled{opacity:.4;cursor:not-allowed}.eo-chain-cell{cursor:pointer;transition:background .12s}.eo-chain-cell:hover,.eo-chain-cell:focus{background:#edf5ff;outline:none}.eo-quote-cell{display:flex;align-items:center;justify-content:flex-end;gap:6px;min-width:110px}.eo-quote-price{font-weight:750}.eo-quote-spark{display:block;width:60px;height:23px;flex:none}.eo-positive{color:#16845c}.eo-negative{color:#c64e58}.eo-detail{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:10px 0}.eo-detail>div{background:#f6f8fa;border-radius:8px;padding:8px}.eo-detail span{display:block;color:#7b8794;font-size:10px}.eo-detail b{font-size:13px;font-variant-numeric:tabular-nums}.eo-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.eo-btn{border:1px solid #d7e0e8;background:#fff;color:#263545;padding:9px 11px;border-radius:8px;font:inherit;font-weight:700;cursor:pointer}.eo-btn.primary{background:#172b3d;color:#fff;border-color:#172b3d}.eo-btn.put{background:#eef4ff;border-color:#cdddf5;color:#245a91}.eo-btn:disabled{opacity:.4;cursor:not-allowed}.eo-form{margin-top:11px}.eo-form small{display:block;color:#788593;font-size:10px;margin-top:6px;line-height:1.55}.eo-position{border-bottom:1px solid #eff2f5;padding:9px 0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}.eo-position:last-child{border-bottom:0}.eo-status{min-height:18px;margin:8px 0;font-size:11px;color:#718091}.eo-status.error{color:#c64e58}.eo-status.success{color:#16845c}.eo-note{padding:10px 12px;border-radius:8px;background:#f6f8fa;color:#73808d;font-size:10px;line-height:1.65;margin-top:10px}.eo-tag{display:inline-block;padding:2px 6px;border-radius:5px;background:#eef3f8;color:#526478;font-size:10px;margin-left:5px}.eo-empty{padding:16px 8px;text-align:center;color:#8a96a2;font-size:12px}.eo-discovery{margin:10px 0 12px}.eo-discovery-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}.eo-discovery-filters{display:flex;gap:6px;flex-wrap:wrap}.eo-filter{border:1px solid #dce3ea;background:#fff;color:#5d6b79;border-radius:20px;padding:6px 11px;font:inherit;font-size:11px;font-weight:700;cursor:pointer}.eo-filter.active{background:#172b3d;color:#fff;border-color:#172b3d}.eo-discovery-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.eo-discovery-card{width:100%;min-width:0;text-align:left;border:1px solid #e4eaf0;border-radius:11px;background:#fff;padding:11px;color:#17212d;cursor:pointer;transition:border-color .12s,background .12s}.eo-discovery-card:hover,.eo-discovery-card:focus{border-color:#b9d1e8;background:#fbfdff;outline:none}.eo-discovery-card.selected{border-color:#3977c8;background:#f4f8fd}.eo-discovery-card .eo-quote-spark{display:block;width:100%;height:25px;margin-top:6px}.eo-discovery-card-top{display:flex;justify-content:space-between;gap:5px;align-items:center;font-size:11px;font-weight:800}.eo-discovery-card-type{display:inline-flex;align-items:center;border-radius:5px;padding:2px 6px;background:#eef3f8;color:#526478;font-size:10px}.eo-discovery-card-type.call{background:#fff0f1;color:#bd4654}.eo-discovery-card-type.put{background:#edf7f2;color:#16845c}.eo-discovery-strike{font-size:18px;font-weight:850;font-variant-numeric:tabular-nums;margin:7px 0 1px}.eo-discovery-premium{font-size:17px;font-weight:800;font-variant-numeric:tabular-nums}.eo-discovery-quote{font-size:10px;color:#7a8794;margin-top:3px}.eo-discovery-meta{display:grid;grid-template-columns:1fr 1fr;gap:5px 8px;margin-top:9px;padding-top:8px;border-top:1px solid #edf1f5}.eo-discovery-meta span{display:block;color:#8793a0;font-size:9px}.eo-discovery-meta b{display:block;color:#344252;font-size:11px;font-variant-numeric:tabular-nums}.eo-discovery-empty{grid-column:1/-1;padding:16px;text-align:center;color:#8a96a2;font-size:12px;border:1px dashed #dfe5eb;border-radius:9px}@media(max-width:850px){.eo-layout{grid-template-columns:1fr}.eo-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-discovery-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:520px){.eo-layout{grid-template-columns:1fr}.eo-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:520px){.eo-controls{grid-template-columns:1fr 1fr}.eo-title{font-size:18px}.eo-detail{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-discovery-card{padding:9px}.eo-discovery-strike{font-size:16px}.eo-discovery-premium{font-size:15px}}'+
      '</style>';
    container.innerHTML=css+'<section class="eo-root" data-eo-root>'+
      '<div class="eo-head"><div><div class="eo-title">美股期权市场</div><div class="eo-muted">个股 Call / Put · 标准合约乘数 100 · USD 权利金</div></div><span class="eo-tag">模拟期权链</span></div>'+
      '<div class="eo-grid" data-eo="metrics"></div>'+
      '<section class="eo-panel eo-discovery"><div class="eo-panel-head"><span>期权合约速览</span><span class="eo-muted" data-eo="discovery-count">加载中</span></div><div class="eo-panel-body"><div class="eo-discovery-head"><div class="eo-discovery-filters"><button class="eo-filter active" type="button" data-eo-filter="all">全部</button><button class="eo-filter" type="button" data-eo-filter="call">Call 看涨</button><button class="eo-filter" type="button" data-eo-filter="put">Put 看跌</button></div><span class="eo-muted" data-eo="discovery-expiry"></span></div><div class="eo-discovery-grid" data-eo="discoveries"><div class="eo-discovery-empty">正在生成合约报价…</div></div><div class="eo-note">展示活跃标的附近的 Call / Put 合约。点击任意合约可直接查看完整报价、IV、Greeks 和到期盈亏图；下方仍保留完整期权链供筛选行权价与到期日。</div></div></section>'+
      '<div class="eo-layout"><div style="display:grid;gap:10px;align-content:start">'+
      '<section class="eo-panel"><div class="eo-panel-head"><span>期权链</span><span class="eo-muted" data-eo="spot-label"></span></div><div class="eo-panel-body"><div class="eo-controls"><div><label for="eoUnderlying">标的股票</label><select class="eo-select" id="eoUnderlying" data-eo="underlying"></select></div><div><label for="eoExpiry">到期日</label><select class="eo-select" id="eoExpiry" data-eo="expiry"></select></div></div><div class="eo-muted" style="margin:0 0 7px">点击 Call 或 Put 权利金选择合约；买入按卖价 Ask 成交。</div><div class="eo-table-wrap"><table class="eo-table"><thead><tr><th>行权价</th><th>Call 买价</th><th>Call 卖价</th><th>Put 买价</th><th>Put 卖价</th></tr></thead><tbody data-eo="chain"></tbody></table></div></div></section>'+
      '<section class="eo-panel"><div class="eo-panel-head"><span>我的期权持仓</span><span class="eo-muted" data-eo="position-count">0 张</span></div><div class="eo-panel-body" data-eo="positions"><div class="eo-empty">暂无期权持仓</div></div></section>'+
      '<section class="eo-panel"><div class="eo-panel-head">最近期权成交</div><div class="eo-panel-body" data-eo="history"><div class="eo-empty">暂无期权成交记录</div></div></section>'+
      '</div><div style="display:grid;gap:10px;align-content:start">'+
      '<section class="eo-panel"><div class="eo-panel-head"><span>合约详情</span><span class="eo-muted" data-eo="selected-label">请选择合约</span></div><div class="eo-panel-body">'+
      '<div data-eo="contract"><div class="eo-empty">从左侧期权链中选择 Call 或 Put。</div></div>'+
      '<div class="eo-form"><label for="eoQuantity">合约张数</label><input class="eo-input" type="number" id="eoQuantity" data-eo="quantity" min="1" max="1000" step="1" value="1"><small data-eo="cost-preview">每张合约代表 100 股标的。买方最大损失为支付的全部权利金及手续费。</small></div>'+
      '<div class="eo-actions"><button class="eo-btn primary" type="button" data-eo-action="buy" disabled>买入开仓</button><button class="eo-btn put" type="button" data-eo-action="close" disabled>卖出平仓</button></div>'+
      '<div class="eo-status" data-eo="status" aria-live="polite"></div></div></section>'+
      '<section class="eo-panel"><div class="eo-panel-head">期权合约规则</div><div class="eo-panel-body"><div class="eo-note" style="margin-top:0">Call：标的价格高于行权价时具有内在价值。Put：标的价格低于行权价时具有内在价值。权利金由标的价格、行权价、剩余期限、隐含波动率和政策利率共同决定。<br><br>当前版本支持买入开仓、加仓与卖出平仓；新建标准合约每张对应 100 股，买入时全额支付权利金，不使用杠杆。普通拆股或反向拆股会调整未到期合约的行权价和交割股数。到期时按内在价值现金结算；未行权价值归零。<br><br>这是简化的模拟股票期权：不支持裸卖、价差组合、提前行权、真实交易所行情或真实期权保证金制度。</div></div></section>'+
      '</div></div></section>';
    container.insertAdjacentHTML('beforeend','<style>.eo-detail-overlay{position:fixed;inset:0;z-index:10000;display:flex;justify-content:center;background:rgba(20,30,42,.35)}.eo-detail-overlay[hidden]{display:none!important}.eo-detail-sheet{width:min(920px,100%);height:100%;overflow:auto;background:#fff;color:#17212d;border-left:1px solid #e5eaf0;border-right:1px solid #e5eaf0}.eo-detail-head{position:sticky;top:0;z-index:3;display:flex;align-items:center;flex-wrap:wrap;gap:12px;padding:13px 16px;background:rgba(255,255,255,.97);border-bottom:1px solid #e8ecf0;backdrop-filter:blur(14px)}\n.eo-detail-switchers{display:flex;align-items:center;gap:6px;flex:1 1 100%;min-width:0}.eo-detail-switchers select{width:auto;min-width:0;flex:1 1 120px;margin:0;padding:7px 8px;font-size:11px}.eo-detail-back{border:0;background:transparent;color:#263545;font-size:25px;padding:0 6px;cursor:pointer}.eo-detail-heading{flex:1;min-width:0}.eo-detail-heading b{display:block;font-size:17px}.eo-detail-heading small{color:#7a8794}.eo-detail-body{padding:15px}.eo-detail-quote{font-size:30px;font-weight:850;font-variant-numeric:tabular-nums}.eo-detail-type{font-weight:750;margin-left:9px}.eo-detail-meta{font-size:11px;color:#7a8794;margin-top:6px}.eo-detail-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:14px 0}.eo-detail-cell{border:1px solid #e5eaf0;background:#f6f8fa;border-radius:9px;padding:10px;min-width:0}.eo-detail-cell span{display:block;color:#7a8794;font-size:10px;margin-bottom:5px}.eo-detail-cell b{font-size:14px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.eo-detail-chartbox,.eo-detail-trade{border:1px solid #e5eaf0;background:#f6f8fa;border-radius:11px;padding:12px;margin:12px 0}.eo-detail-chartbox svg{width:100%;height:auto;display:block}.eo-detail-trade h3{margin:0 0 8px;font-size:14px}.eo-detail-trade label{display:block;color:#7a8794;font-size:11px;margin:8px 0 4px}.eo-detail-trade input{width:100%;padding:11px;border:1px solid #dce3ea;border-radius:8px;background:#fff;color:#17212d}.eo-detail-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.eo-detail-actions button{padding:11px;border-radius:9px;border:1px solid #d7e0e8;background:#fff;color:#263545;font:inherit;font-weight:750}.eo-detail-actions [data-eo-page-action="buy"]{background:#172b3d;border-color:#172b3d;color:#fff}.eo-detail-actions [data-eo-page-action="close"]{background:#eef4ff;border-color:#cdddf5;color:#245a91}.eo-detail-note{font-size:10px;color:#7a8794;line-height:1.55;margin-top:10px}@media(max-width:600px){.eo-detail-body{padding:12px}.eo-detail-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-detail-quote{font-size:27px}}</style><div class="eo-detail-overlay" data-eo-page="overlay" hidden><section class="eo-detail-sheet"><header class="eo-detail-head"><button class="eo-detail-back" type="button" data-eo-page-close aria-label="返回">‹</button><div class="eo-detail-heading"><b data-eo-page="name">期权合约</b><small data-eo-page="code"></small></div><div class="eo-detail-switchers"><select class="eo-select" data-eo-page="underlying-switch" aria-label="切换期权标的"></select><select class="eo-select" data-eo-page="expiry-switch" aria-label="切换期权到期日"></select><select class="eo-select" data-eo-page="contract-switch" aria-label="切换期权合约"></select></div><span class="eo-muted" data-eo-page="date"></span></header><div class="eo-detail-body"><div><span class="eo-detail-quote" data-eo-page="price">—</span><span class="eo-detail-type" data-eo-page="type"></span></div><div class="eo-detail-meta" data-eo-page="meta"></div><div class="eo-detail-grid" data-eo-page="grid"></div><section class="eo-detail-chartbox"><div style="font-size:13px;font-weight:750;margin-bottom:8px">到期盈亏示意 <span style="font-size:10px;font-weight:400;color:#929ca8">每股 · 未计手续费</span></div><svg data-eo-page="payoff" viewBox="0 0 720 240" role="img" aria-label="期权到期盈亏示意图"></svg></section><section class="eo-detail-trade"><h3>期权交易</h3><label>合约张数</label><input data-eo-page="quantity" type="number" min="1" max="1000" step="1" value="1"><div class="eo-detail-actions"><button type="button" data-eo-page-action="buy">买入开仓</button><button type="button" data-eo-page-action="close">卖出平仓</button></div><div class="eo-status" data-eo-page="status" aria-live="polite"></div><div class="eo-detail-note" data-eo-page="note"></div></section></div></section></div>');
    const el=name=>container.querySelector('[data-eo="'+name+'"]');
    const detailOverlay=container.querySelector('[data-eo-page="overlay"]');
    const pageQuery=selector=>detailOverlay.querySelector(selector);
    if(detailOverlay)document.body.appendChild(detailOverlay);
    
    const underlying=container.querySelector('[data-eo="underlying"]');
    const expiry=container.querySelector('[data-eo="expiry"]');
    const quantity=container.querySelector('[data-eo="quantity"]');
    const stocks=()=>bridge.stocks().filter(x=>x&&Number(x.price)>0);
    const validStock=x=>x&&!['liquidated','acquired','restructuring'].includes(String(x.corporate&&x.corporate.status||''));
    function currentStock(){return stocks().find(x=>String(x.id)===String(selectedStockId))||stocks().find(validStock)||stocks()[0]||null;}
    function currentExpirations(){return bridge.expirations();}
    function currentChain(){const stock=currentStock();if(!stock)return [];const exps=currentExpirations();if(!exps.some(x=>x.date===selectedExpiry))selectedExpiry=(exps[Math.min(1,Math.max(0,exps.length-1))]||{}).date||'';return selectedExpiry?bridge.chain(stock.id,selectedExpiry):[];}
    function selectedContract(){
      const all=currentChain();
      for(const row of all){if(row.call&&row.call.id===selectedContractId)return row.call;if(row.put&&row.put.id===selectedContractId)return row.put;}
      return null;
    }
    function heldPosition(contract){return contract?bridge.positionRows().find(p=>p.id===contract.id)||null:null;}
    function setStatus(message,error){
      lastMessage=error?'':String(message||'');lastError=error?String(message||''):'';
      const box=el('status');if(box){box.textContent=lastError||lastMessage;box.className='eo-status'+(lastError?' error':lastMessage?' success':'');}
    }
    function syncSelectors(){
      const available=stocks().filter(validStock);
      if(!available.some(x=>String(x.id)===String(selectedStockId)))selectedStockId=String((available[0]||{}).id||'');
      const currentOptions=Array.from(underlying.options||[]).map(x=>x.value).join('|');
      const nextOptions=available.map(x=>String(x.id)).join('|');
      if(currentOptions!==nextOptions){
        const prior=selectedStockId;
        underlying.innerHTML=available.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' · '+esc(x.ticker)+' · '+money(x.price)+'</option>').join('');
        if(available.some(x=>String(x.id)===String(prior)))underlying.value=prior;
      }else if(selectedStockId)underlying.value=selectedStockId;
      const exps=currentExpirations();
      if(!exps.some(x=>x.date===selectedExpiry))selectedExpiry=(exps[Math.min(1,Math.max(0,exps.length-1))]||{}).date||'';
      const expiryOptions=exps.map(x=>x.date+'|'+x.label).join(';');
      const oldExpiry=Array.from(expiry.options||[]).map(x=>x.value+'|'+x.textContent).join(';');
      if(oldExpiry!==expiryOptions){
        expiry.innerHTML=exps.map(x=>'<option value="'+esc(x.date)+'">'+esc(x.label)+'</option>').join('');
        expiry.value=selectedExpiry;
      }else if(selectedExpiry)expiry.value=selectedExpiry;
    }
    function renderMetrics(){
      const c=bridge.portfolioContributions(),exp=currentExpirations();
      el('metrics').innerHTML=[
        ['持仓市值',money(c.marketValue)],
        ['未实现盈亏',signed(c.unrealizedPnl)],
        ['持有合约',c.openContracts+' 张'],
        ['可选到期日',exp.length+' 个']
      ].map((x,i)=>'<div class="eo-card"><span>'+x[0]+'</span><b class="'+(i===1?(c.unrealizedPnl>=0?'eo-positive':'eo-negative'):'')+'">'+x[1]+'</b></div>').join('');
    }
    function optionSparkline(history){
      const values=(Array.isArray(history)?history:[]).map(Number).filter(v=>Number.isFinite(v)&&v>=0);
      if(values.length<2)return '';
      let min=Math.min.apply(null,values),max=Math.max.apply(null,values);
      if(max-min<1e-10){min-=.01;max+=.01;}
      const pad=(max-min)*.06;min=Math.max(0,min-pad);max+=pad;
      const pts=values.map((value,index)=>[2+index/Math.max(1,values.length-1)*56,20-(value-min)/(max-min||1)*16]);
      const path=pts.map((point,index)=>(index?'L':'M')+point[0].toFixed(1)+','+point[1].toFixed(1)).join(' ');
      const color=values[values.length-1]>=values[0]?'#c64e58':'#16845c';
      return '<svg class="eo-quote-spark" viewBox="0 0 60 23" preserveAspectRatio="none" aria-label="期权权利金逐次波动"><path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    function renderDiscoveries(){
      const box=el('discoveries');if(!box)return;
      const available=stocks().filter(validStock);
      const expirations=currentExpirations();
      const expiry=expirations.find(row=>row.date===selectedExpiry)||expirations[Math.min(1,Math.max(0,expirations.length-1))]||expirations[0];
      if(!available.length||!expiry){
        el('discovery-count').textContent='0 个合约';
        el('discovery-expiry').textContent='暂无可用到期日';
        box.innerHTML='<div class="eo-discovery-empty">当前没有可生成报价的标的或到期日。</div>';
        return;
      }
      const preferred=['SPY','QQQ','AAPL','MSFT','NVDA','AMZN','GOOGL','META','TSLA','NFLX','AMD','INTC'];
      const priority=new Map(preferred.map((ticker,index)=>[ticker,index]));
      const ranked=available.slice().sort((a,b)=>{
        const pa=priority.has(String(a.ticker||'').toUpperCase())?priority.get(String(a.ticker).toUpperCase()):999;
        const pb=priority.has(String(b.ticker||'').toUpperCase())?priority.get(String(b.ticker).toUpperCase()):999;
        if(pa!==pb)return pa-pb;
        return Number(b.avgDailyVolume||0)-Number(a.avgDailyVolume||0);
      }).slice(0,4);
      const contracts=[];
      ranked.forEach(stock=>{
        const rows=bridge.chain(stock.id,expiry.date)||[];
        if(!rows.length)return;
        let atmIndex=0;
        rows.forEach((row,index)=>{
          if(Math.abs(Number(row.strike)-Number(stock.price))<Math.abs(Number(rows[atmIndex].strike)-Number(stock.price)))atmIndex=index;
        });
        const atm=rows[atmIndex]||{};
        const above=rows[Math.min(rows.length-1,atmIndex+1)]||atm;
        const below=rows[Math.max(0,atmIndex-1)]||atm;
        [
          {contract:atm.call,zone:'平值附近'},
          {contract:atm.put,zone:'平值附近'},
          {contract:above.call,zone:'较高行权价'},
          {contract:below.put,zone:'较低行权价'}
        ].forEach(item=>{
          const c=item.contract;
          if(c&&Number.isFinite(Number(c.ask))&&Number(c.ask)>=0)contracts.push({contract:c,stock,zone:item.zone});
        });
      });
      const filtered=contracts.filter(item=>discoveryFilter==='all'||item.contract.type===discoveryFilter);
      el('discovery-count').textContent=filtered.length+' 个合约';
      el('discovery-expiry').textContent='到期日 '+expiry.date+' · '+expiry.days+' 天';
      box.innerHTML=filtered.length?filtered.map(({contract:c,stock,zone})=>{
        const isCall=c.type==='call',selected=c.id===selectedContractId;
        const premium=Number(c.ask)||0,bid=Number(c.bid)||0;
        const iv=(Number(c.iv)||0)*100,delta=Number(c.delta)||0;
        return '<button type="button" class="eo-discovery-card'+(selected?' selected':'')+'" data-eo-discovery="'+esc(c.id)+'" data-eo-stock-id="'+esc(stock.id)+'" data-eo-expiry="'+esc(expiry.date)+'" aria-label="查看 '+esc(c.ticker)+' '+(isCall?'Call':'Put')+' '+money(c.strike)+' 合约">'+
          '<div class="eo-discovery-card-top"><span>'+esc(stock.ticker)+' · '+esc(stock.name)+'</span><span class="eo-discovery-card-type '+(isCall?'call':'put')+'">'+(isCall?'CALL 看涨':'PUT 看跌')+'</span></div>'+
          '<div class="eo-discovery-strike">'+money(c.strike)+'</div><div class="eo-muted">'+zone+' · '+(isCall?'看涨期权':'看跌期权')+'</div>'+
          '<div style="margin-top:7px"><span class="eo-muted">买入 Ask 权利金</span><div class="eo-discovery-premium">'+money(premium)+'</div><div class="eo-discovery-quote">卖出 Bid '+money(bid)+' · 标的 '+money(c.spot)+'</div>'+optionSparkline(c.history)+'</div>'+
          '<div class="eo-discovery-meta"><div><span>到期日</span><b>'+esc(c.expiryDate)+'</b></div><div><span>剩余期限</span><b>'+c.daysRemaining+' 天</b></div><div><span>隐含波动率</span><b>'+iv.toFixed(1)+'%</b></div><div><span>Delta</span><b>'+delta.toFixed(3)+'</b></div></div>'+
        '</button>';
      }).join(''):'<div class="eo-discovery-empty">当前筛选条件下暂无合约报价。</div>';
      container.querySelectorAll('[data-eo-filter]').forEach(button=>button.classList.toggle('active',button.getAttribute('data-eo-filter')===discoveryFilter));
    }
    function renderChain(){
      const stock=currentStock();
      el('spot-label').textContent=stock?stock.ticker+' · '+money(stock.price):'暂无可用标的';
      if(!stock||!selectedExpiry){el('chain').innerHTML='<tr><td colspan="5" class="eo-empty">暂无可用期权合约</td></tr>';return;}
      const rows=currentChain();
      if(!rows.length){el('chain').innerHTML='<tr><td colspan="5" class="eo-empty">暂无合约报价</td></tr>';return;}
      el('chain').innerHTML=rows.map(row=>{
        const call=row.call,put=row.put;
        const chosenCall=call&&call.id===selectedContractId,chosenPut=put&&put.id===selectedContractId;
        const callId=esc(call&&call.id||''),putId=esc(put&&put.id||'');
        return '<tr><td class="eo-strike">'+money(row.strike)+'</td>'+
          '<td class="eo-chain-cell '+(chosenCall?'selected':'')+'" data-eo-select="'+callId+'" tabindex="0" role="button" aria-label="打开 '+esc(call&&call.ticker||'')+' Call '+money(row.strike)+' 详情"><div class="eo-quote-cell"><b class="eo-quote-price">'+money(call&&call.bid)+'</b>'+optionSparkline(call&&call.history)+'</div></td>'+
          '<td class="eo-chain-cell '+(chosenCall?'selected':'')+'" data-eo-select="'+callId+'" tabindex="0" role="button" aria-label="打开 Call 卖出报价 '+money(row.strike)+' 详情">'+money(call&&call.ask)+'</td>'+
          '<td class="eo-chain-cell '+(chosenPut?'selected':'')+'" data-eo-select="'+putId+'" tabindex="0" role="button" aria-label="打开 '+esc(put&&put.ticker||'')+' Put '+money(row.strike)+' 详情"><div class="eo-quote-cell"><b class="eo-quote-price">'+money(put&&put.bid)+'</b>'+optionSparkline(put&&put.history)+'</div></td>'+
          '<td class="eo-chain-cell '+(chosenPut?'selected':'')+'" data-eo-select="'+putId+'" tabindex="0" role="button" aria-label="打开 Put 卖出报价 '+money(row.strike)+' 详情">'+money(put&&put.ask)+'</td></tr>';
      }).join('');
      if(!selectedContractId&&rows.length){const atm=rows.reduce((best,row)=>Math.abs(row.strike-stock.price)<Math.abs(best.strike-stock.price)?row:best,rows[0]);selectedContractId=(atm.call||atm.put||{}).id||'';}
    }
    function renderContract(){
      const c=selectedContract(),pos=heldPosition(c),n=Math.max(1,Math.floor(Number(quantity.value)||1)),box=el('contract');
      el('selected-label').textContent=c?(c.type==='call'?'看涨 Call':'看跌 Put')+' · '+c.ticker:'请选择合约';
      if(!c){
        box.innerHTML='<div class="eo-empty">从左侧期权链中选择 Call 或 Put。</div>';
        container.querySelector('[data-eo-action="buy"]').disabled=true;
        container.querySelector('[data-eo-action="close"]').disabled=true;
        el('cost-preview').textContent='每张合约代表 100 股标的。';
        return;
      }
      const contracts=pos?pos.contracts:0,spot=c.spot,qtyHeld=Number(state.hold&&state.hold[c.stockId]&&state.hold[c.stockId].q)||0;
      const estimate=c.ask*c.multiplier*n,fee=Math.max(1,estimate*.0008),coverage=c.type==='put'?Math.min(qtyHeld,n*c.multiplier):0;
      box.innerHTML='<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><div><b style="font-size:18px">'+esc(c.ticker)+' '+(c.type==='call'?'CALL':'PUT')+'</b><span class="eo-tag">'+esc(c.expiryDate)+'</span></div><b style="font-size:19px">'+money(c.mid)+'</b></div>'+
        '<div class="eo-detail"><div><span>标的现价</span><b>'+money(spot)+'</b></div><div><span>行权价</span><b>'+money(c.strike)+'</b></div><div><span>买入 Ask / 卖出 Bid</span><b>'+money(c.ask)+' / '+money(c.bid)+'</b></div><div><span>基础 IV / 事件溢价</span><b>'+pct(c.baseIv)+' / +'+(c.eventIvPremium*100).toFixed(1)+' pp</b></div><div><span>宏观波动溢价</span><b>+'+(Number(c.macroIvPremium||0)*100).toFixed(1)+' pp</b></div><div><span>预计股息率（本到期年化）</span><b>'+pct(c.dividendYield)+'</b></div><div><span>下一除息日 / 每股股息</span><b>'+(c.nextExDate?esc(c.nextExDate)+' / '+money(c.nextDividendPerShare):'暂无')+'</b></div><div><span>总隐含波动率 IV</span><b>'+pct(c.iv)+'</b></div><div><span>Delta</span><b>'+c.delta.toFixed(3)+'</b></div><div><span>Gamma</span><b>'+c.gamma.toFixed(4)+'</b></div><div><span>Theta / 日</span><b>'+money(c.thetaPerDay)+'</b></div><div><span>Vega / 1% IV</span><b>'+money(c.vega)+'</b></div><div><span>剩余期限</span><b>'+c.daysRemaining+' 天</b></div><div><span>每张对应股数</span><b>'+c.multiplier+' 股</b></div></div>'+
        '<div class="eo-muted">内在价值 '+money(c.intrinsic)+' · 时间价值 '+money(c.timeValue)+' · 当前持仓 '+contracts+' 张</div>'+
        (c.eventSignals&&c.eventSignals.length?'<div class="eo-note">当前事件风险：'+esc(c.eventSignals.join('、'))+'。事件溢价会随事件风险消退而下降；财报公布后，预期财报溢价释放可能形成 IV Crush。</div>':'<div class="eo-note">当前没有额外的事件波动率溢价。财报、公司重大消息、行业与宏观事件仍会通过事件风险改变期权 IV。</div>')+
        (c.nextExDate?'<div class="eo-note">下一除息日 '+esc(c.nextExDate)+' · 每股 '+money(c.nextDividendPerShare)+' · '+esc(c.dividendSource||'模拟估算')+'。到期前预计现金股息 '+money(c.expectedDividendTotal)+' / 股，已按除息日折现调整理论定价。</div>':'')+
        (c.macroRiskSignals&&c.macroRiskSignals.length?'<div class="eo-note">宏观波动来源：'+esc(c.macroRiskSignals.join('、'))+'。宏观波动溢价会随市场风险下降而回落。</div>':'')+'<div class="eo-note">模拟期权参与者包括机构保护性 Put、备兑 Call、散户方向性期权需求与期权做市商。做市商会根据聚合 Delta / Gamma 敞口在标的股票市场进行模拟对冲；OI、对冲库存和 IV 需求溢价均为模型估算，不是交易所实时数据。</div>'+
        (c.type==='put'?'<div class="eo-note">该 Put 每张当前对应 '+c.multiplier+' 股；你当前持有 '+qtyHeld+' 股该标的，按所选数量计算的名义覆盖约 '+coverage+' 股。现金结算不会自动交付或卖出股票。</div>':'');
      container.querySelector('[data-eo-action="buy"]').disabled=!c.tradable;
      container.querySelector('[data-eo-action="close"]').disabled=!(contracts>0)||!c.tradable;
      el('cost-preview').textContent='预计买入 '+n+' 张：权利金 '+money(estimate)+' + 手续费约 '+money(fee)+' = '+money(estimate+fee)+'。最大损失为这笔总支出；每张当前对应 '+c.multiplier+' 股。';
    }
    function renderPositions(){
      const rows=bridge.positionRows();
      el('position-count').textContent=rows.reduce((sum,p)=>sum+p.contracts,0)+' 张';
      el('positions').innerHTML=rows.length?rows.map(p=>'<div class="eo-position"><div><b>'+esc(p.ticker)+' '+(p.type==='call'?'CALL':'PUT')+' '+money(p.strike)+'</b><span class="eo-tag">'+esc(p.expiryDate)+'</span><div class="eo-muted">'+p.contracts+' 张 · 每张 '+p.multiplier+' 股 · 成本 '+money(p.avgPremium)+' / 股 · 现价 '+money(p.marketPrice)+'</div><div class="'+(p.unrealizedPnl>=0?'eo-positive':'eo-negative')+'">'+signed(p.unrealizedPnl)+' · 市值 '+money(p.marketValue)+'</div></div><button class="eo-btn" data-eo-close="'+esc(p.id)+'">全部平仓</button></div>').join(''):'<div class="eo-empty">暂无期权持仓</div>';
    }
    function renderHistory(){
      const rows=Array.isArray(state.optionTrades)?state.optionTrades.slice(0,8):[];
      el('history').innerHTML=rows.length?rows.map(t=>'<div class="eo-position"><div><b>'+esc(t.action)+' · '+esc(t.ticker)+' '+String(t.type||'').toUpperCase()+' '+money(t.strike)+'</b><div class="eo-muted">'+esc(t.date)+' · '+esc(t.expiryDate)+' · '+t.contracts+' 张 · 权利金 '+money(t.premium)+'</div></div><b class="'+(num(t.realizedPnl)>=0?'eo-positive':'eo-negative')+'">'+(Number.isFinite(Number(t.realizedPnl))?signed(t.realizedPnl):money(t.total))+'</b></div>').join(''):'<div class="eo-empty">暂无期权成交记录</div>';
    }
    function renderOptionDetail(){
      const overlay=detailOverlay;if(!overlay)return;
      const c=selectedContract();
      if(!detailOpen||!c){overlay.hidden=true;return;}
      overlay.hidden=false;
      const pos=heldPosition(c),qty=Math.max(1,Math.floor(Number(pageQuery('[data-eo-page="quantity"]').value)||1));
      const stock=currentStock();
      const date=(typeof opt.clock==='function'?(opt.clock()||{}).date:'')||'';
      const underlyingSwitch=pageQuery('[data-eo-page="underlying-switch"]');
      const expirySwitch=pageQuery('[data-eo-page="expiry-switch"]');
      const contractSwitch=pageQuery('[data-eo-page="contract-switch"]');
      if(underlyingSwitch){
        const signature=Array.from(underlying.options||[]).map(option=>String(option.value)+'|'+String(option.textContent)).join(';');
        if(underlyingSwitch.getAttribute('data-options-signature')!==signature){
          underlyingSwitch.innerHTML=underlying.innerHTML;
          underlyingSwitch.setAttribute('data-options-signature',signature);
        }
        underlyingSwitch.value=String(selectedStockId);
      }
      if(expirySwitch){
        const signature=Array.from(expiry.options||[]).map(option=>String(option.value)+'|'+String(option.textContent)).join(';');
        if(expirySwitch.getAttribute('data-options-signature')!==signature){
          expirySwitch.innerHTML=expiry.innerHTML;
          expirySwitch.setAttribute('data-options-signature',signature);
        }
        expirySwitch.value=String(selectedExpiry);
      }
      if(contractSwitch){
        const rows=currentChain(),contracts=[];
        rows.forEach(row=>{if(row.call)contracts.push(row.call);if(row.put)contracts.push(row.put);});
        const signature=contracts.map(item=>String(item.id)).join('|');
        if(contractSwitch.getAttribute('data-options-signature')!==signature){
          contractSwitch.innerHTML=contracts.map(item=>'<option value="'+esc(item.id)+'">'+esc(item.ticker)+' · '+(item.type==='call'?'CALL':'PUT')+' · '+money(item.strike)+'</option>').join('');
          contractSwitch.setAttribute('data-options-signature',signature);
        }
        contractSwitch.value=String(c.id);
      }
      pageQuery('[data-eo-page="name"]').textContent=c.ticker+' · '+(c.type==='call'?'看涨期权 Call':'看跌期权 Put');
      pageQuery('[data-eo-page="code"]').textContent=c.expiryDate+' · 行权价 '+money(c.strike)+' · 每张 '+c.multiplier+' 股';
      pageQuery('[data-eo-page="date"]').textContent=date;
      pageQuery('[data-eo-page="price"]').textContent=money(c.mid);
      pageQuery('[data-eo-page="type"]').textContent=(c.type==='call'?'CALL':'PUT')+' · '+(c.tradable?'可交易':'不可交易');
      pageQuery('[data-eo-page="meta"]').textContent='标的 '+c.ticker+' · 现价 '+money(c.spot)+' · 剩余 '+c.daysRemaining+' 天 · 到期 '+c.expiryDate;
      const breakEven=c.type==='call'?c.strike+c.mid:c.strike-c.mid;
      const rows=[['标的现价',money(c.spot)],['行权价',money(c.strike)],['买入 Ask',money(c.ask)],['卖出 Bid',money(c.bid)],['内在价值',money(c.intrinsic)],['时间价值',money(c.timeValue)],['隐含波动率 IV',pct(c.iv)],['基础 IV',pct(c.baseIv)],['事件波动溢价','+'+(Number(c.eventIvPremium||0)*100).toFixed(1)+' pp'],['宏观波动溢价','+'+(Number(c.macroIvPremium||0)*100).toFixed(1)+' pp'],['期权需求 IV 溢价','+'+(Number(c.demandIvPremium||0)*100).toFixed(1)+' pp'],['Put 偏斜需求溢价','+'+(Number(c.putSkewDemand||0)*100).toFixed(1)+' pp'],['模拟群体未平仓量 OI',Math.round(Number(c.openInterest)||0).toLocaleString('en-US')+' 张'],['模拟 Put/Call OI 比',Number(c.putCallRatio||0).toFixed(2)],['做市商净 Gamma 敞口',Number(c.dealerGammaExposure||0).toFixed(1)],['做市商 Delta 对冲库存',Math.round(Number(c.dealerHedgeShares)||0).toLocaleString('en-US')+' 股'],['Delta',Number(c.delta).toFixed(3)],['Gamma',Number(c.gamma).toFixed(4)],['Theta / 日',money(c.thetaPerDay)],['Vega / 1% IV',money(c.vega)],['盈亏平衡价',money(breakEven)],['剩余期限',c.daysRemaining+' 天'],['合约乘数',c.multiplier+' 股'],['当前持仓',pos?pos.contracts+' 张':'0 张']];
      pageQuery('[data-eo-page="grid"]').innerHTML=rows.map(x=>'<div class="eo-detail-cell"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+'</b></div>').join('');
      const svg=pageQuery('[data-eo-page="payoff"]'),spot=Math.max(.01,Number(c.spot)||.01),low=Math.max(.01,spot*.55),high=spot*1.45,values=[];
      for(let i=0;i<=60;i++){const underlying=low+(high-low)*i/60;const intrinsic=c.type==='call'?Math.max(0,underlying-c.strike):Math.max(0,c.strike-underlying);values.push({underlying,pnl:intrinsic-c.mid});}
      let min=Math.min(...values.map(x=>x.pnl)),max=Math.max(...values.map(x=>x.pnl));if(max-min<.01){max+=.5;min-=.5;}
      const w=720,h=240,left=42,right=14,top=16,bottom=28,x=v=>left+(v-low)/(high-low)*(w-left-right),y=v=>h-bottom-(v-min)/(max-min)*(h-top-bottom),path=values.map((v,i)=>(i?'L':'M')+x(v.underlying).toFixed(1)+','+y(v.pnl).toFixed(1)).join(' '),zeroY=y(0),spotX=x(spot);
      svg.innerHTML='<line x1="'+left+'" y1="'+zeroY.toFixed(1)+'" x2="'+(w-right)+'" y2="'+zeroY.toFixed(1)+'" stroke="#707a86" stroke-dasharray="5 5"/><line x1="'+spotX.toFixed(1)+'" y1="'+top+'" x2="'+spotX.toFixed(1)+'" y2="'+(h-bottom)+'" stroke="#4b93e5" stroke-dasharray="4 5"/><path d="'+path+'" fill="none" stroke="#4b93e5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><text x="'+left+'" y="12" fill="#929ca8" font-size="10">'+money(max)+'</text><text x="'+left+'" y="'+(h-5)+'" fill="#929ca8" font-size="10">标的价格 '+money(low)+' — '+money(high)+'</text><text x="'+Math.min(w-85,spotX+6)+'" y="25" fill="#78aef0" font-size="10">现价</text>';
      const quantityInput=pageQuery('[data-eo-page="quantity"]');quantityInput.max='1000';
      const closeBtn=container.querySelector('[data-eo-page-action="close"]');closeBtn.disabled=!(pos&&pos.contracts>0)||!c.tradable;
      container.querySelector('[data-eo-page-action="buy"]').disabled=!c.tradable;
      pageQuery('[data-eo-page="note"]').textContent=(c.eventSignals&&c.eventSignals.length?'事件风险：'+c.eventSignals.join('、')+'。':'当前未加载到额外事件波动率溢价。')+' '+(c.nextExDate?'下一除息日 '+c.nextExDate+'，每股股息 '+money(c.nextDividendPerShare)+'。':'')+' 到期盈亏曲线按当前中间权利金估算，不代表到期前的期权价格路径。';
      if(!stock)pageQuery('[data-eo-page="note"]').textContent+=' 当前标的详情不可用。';
    }
    function render(){
      syncSelectors();
      renderMetrics();
      renderDiscoveries();
      renderChain();
      renderContract();
      renderPositions();
      renderHistory();
      if(lastError||lastMessage)setStatus(lastError||lastMessage,!!lastError);
      renderOptionDetail();
    }
    function selectedClick(id){
      selectedContractId=String(id||'');detailOpen=true;
      renderChain();renderContract();renderOptionDetail();setStatus('',false);
    }
    underlying.addEventListener('change',()=>{
      selectedStockId=underlying.value;selectedContractId='';detailOpen=false;render();setStatus('',false);
    });
    expiry.addEventListener('change',()=>{
      selectedExpiry=expiry.value;selectedContractId='';detailOpen=false;render();setStatus('',false);
    });
    container.addEventListener('click',event=>{
      const filterBtn=event.target.closest('[data-eo-filter]');
      if(filterBtn){discoveryFilter=filterBtn.getAttribute('data-eo-filter')||'all';renderDiscoveries();return;}
      const discoveryBtn=event.target.closest('[data-eo-discovery]');
      if(discoveryBtn){selectedStockId=String(discoveryBtn.getAttribute('data-eo-stock-id')||selectedStockId);selectedExpiry=String(discoveryBtn.getAttribute('data-eo-expiry')||selectedExpiry);selectedContractId=String(discoveryBtn.getAttribute('data-eo-discovery')||'');detailOpen=true;syncSelectors();renderChain();renderContract();renderOptionDetail();setStatus('',false);return;}
      const selectBtn=event.target.closest('[data-eo-select]');
      if(selectBtn){selectedClick(selectBtn.getAttribute('data-eo-select'));return;}
      const closeBtn=event.target.closest('[data-eo-close]');
      if(closeBtn){
        const pos=bridge.positionRows().find(p=>p.id===closeBtn.getAttribute('data-eo-close'));if(!pos)return;
        const result=bridge.close(pos.id,pos.contracts);
        if(!result.ok){setStatus(result.error,true);return;}
        setStatus('已平仓 '+result.contracts+' 张，已实现盈亏 '+signed(result.realizedPnl),false);onChange();render();return;
      }
      const action=event.target.closest('[data-eo-action]');
      if(!action)return;
      const c=selectedContract();if(!c)return;
      const n=Math.max(1,Math.floor(Number(quantity.value)||1));
      let result;
      if(action.getAttribute('data-eo-action')==='buy'){
        result=bridge.buy(c.id,n);
        if(result.ok)setStatus('已买入开仓 '+n+' 张，支付 '+money(result.total),false);
      }else{
        const pos=heldPosition(c);if(!pos){setStatus('没有可平仓的合约。',true);return;}
        result=bridge.close(c.id,Math.min(n,pos.contracts));
        if(result.ok)setStatus('已卖出平仓 '+result.contracts+' 张，已实现盈亏 '+signed(result.realizedPnl),false);
      }
      if(!result.ok){setStatus(result.error||'期权交易失败。',true);return;}
      onChange();render();
      });
    }
    container.addEventListener('keydown',event=>{if((event.key==='Enter'||event.key===' ')&&event.target.closest('.eo-chain-cell[data-eo-select]')){event.preventDefault();selectedClick(event.target.closest('.eo-chain-cell[data-eo-select]').getAttribute('data-eo-select'));}});
    quantity.addEventListener('input',()=>renderContract());
    if(detailOverlay){
      detailOverlay.addEventListener('change',event=>{
        const target=event.target;
        if(target.matches('[data-eo-page="underlying-switch"]')){
          selectedStockId=String(target.value||'');selectedContractId='';detailOpen=true;syncSelectors();render();setStatus('',false);return;
        }
        if(target.matches('[data-eo-page="expiry-switch"]')){
          selectedExpiry=String(target.value||'');selectedContractId='';detailOpen=true;syncSelectors();render();setStatus('',false);return;
        }
        if(target.matches('[data-eo-page="contract-switch"]')){
          selectedContractId=String(target.value||'');detailOpen=true;renderChain();renderContract();renderOptionDetail();setStatus('',false);return;
        }
      });
      detailOverlay.addEventListener('click',event=>{
      const pageClose=event.target.closest('[data-eo-page-close]');if(pageClose){detailOpen=false;renderOptionDetail();return;}
      const pageAction=event.target.closest('[data-eo-page-action]');if(!pageAction)return;
      const c=selectedContract();if(!c)return;
      const n=Math.max(1,Math.floor(Number(pageQuery('[data-eo-page="quantity"]').value)||1));
      let result;
      if(pageAction.getAttribute('data-eo-page-action')==='buy')result=bridge.buy(c.id,n);
      else{const pos=heldPosition(c);if(!pos){setStatus('没有可平仓的合约。',true);renderOptionDetail();return;}result=bridge.close(c.id,Math.min(n,pos.contracts));}
      if(!result.ok){setStatus(result.error||'期权交易失败。',true);pageQuery('[data-eo-page="status"]').textContent=result.error||'期权交易失败。';return;}
      setStatus(pageAction.getAttribute('data-eo-page-action')==='buy'?'已买入开仓 '+n+' 张，支付 '+money(result.total):'已卖出平仓 '+result.contracts+' 张，已实现盈亏 '+signed(result.realizedPnl),false);
      onChange();render();
    });
    render();
    return {render,dispose(){if(detailOverlay&&detailOverlay.parentNode)detailOverlay.parentNode.removeChild(detailOverlay);container.innerHTML='';}};
  }
  return {mount};
});