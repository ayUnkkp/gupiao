/* Exchange-style market microstructure engine.
 * Synthetic participants and matching rules are simulated; this is not live exchange data.
 */
(function (root) {
  'use strict';
  const VERSION = 2;
  const books = new WeakMap();
  const pendingMatches = new WeakMap();
  

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
  const tickFor = p => p >= 1 ? 0.01 : p >= 0.1 ? 0.001 : 0.0001;
  const roundPrice = (p, tick, direction) => {
    const n = p / tick;
    return Math.max(tick, (direction === 'up' ? Math.ceil(n - 1e-9) : direction === 'down' ? Math.floor(n + 1e-9) : Math.round(n)) * tick);
  };
  const idOf = x => String(x && (x.id ?? x.symbol ?? x.name) || 'unknown');

  function sessionProfile(ctx) {
    const phase = String(ctx.phase || 'continuous');
    if (phase === 'overnight') return { spread: 3.35, depth: 0.095, quoteLife: 1, hidden: 0.12 };
    if (phase === 'premarket') return { spread: 2.25, depth: 0.22, quoteLife: 2, hidden: 0.18 };
    if (phase === 'afterhours') return { spread: 2.55, depth: 0.19, quoteLife: 2, hidden: 0.15 };
    if (phase === 'opening-auction' || phase === 'closing-auction') return { spread: 1.4, depth: 0.8, quoteLife: 1, hidden: 0 };
    if (phase === 'continuous' || phase === 'regular') return { spread: 1, depth: 1, quoteLife: 3, hidden: 0.24 };
    return { spread: 4.5, depth: 0.01, quoteLife: 1, hidden: 0 };
  }

  function getState(stock) {
    let st = books.get(stock);
    if (!st) {
      const saved = stock && stock.microstructureState;
      st = saved && saved.version === VERSION && Array.isArray(saved.orders) && saved.dark
        ? saved
        : { version: VERSION, key: '', reference: Number(stock.price) || 1, orders: [], dark: { bid: 0, ask: 0 }, sequence: 1, tickNo: 0, lastContext: null, auctionPools: {} };
      if (!st.auctionPools) st.auctionPools = {};
      stock.microstructureState = st;
      books.set(stock, st);
    }
    return st;
  }

  function quoteOrders(stock, ctx, referencePrice) {
    const st = getState(stock);
    const profile = sessionProfile(ctx);
    const day = Number(ctx.day) || 1;
    const tickNo = Number(ctx.tick) || 0;
    const key = [day, tickNo, ctx.phase || 'continuous'].join(':');
    if (st.key === key) return st;

    const price = Math.max(0.01, Number(referencePrice) || Number(stock.price) || 0.01);
    const tick = tickFor(price);
    const adv = Math.max(1000, Number(stock.avgDailyVolume) || 1000);
    const cap = price * Math.max(1, Number(stock.sharesOutstanding) || 1);
    const floatPct = clamp(stock.freeFloatPct ?? 0.6, 0.08, 0.95);
    const vol = clamp(stock.dynamicAnnualVolatility ?? stock.annualVolatility ?? 0.25, 0.08, 1.1);
    const otc = stock.corporate && stock.corporate.status === 'otc';
    const inventory = clamp(stock.marketMakerInventoryPressure, -1.5, 1.5);
    const macroSpread = clamp(ctx.macroSpreadMultiplier ?? 1, 0.7, 5);
    const macroDepth = clamp(ctx.macroDepthMultiplier ?? 1, 0.04, 1.4);
    const baseHalfBps = clamp((1.1 + (1 - floatPct) * 9.5 + vol * 6.5 + (cap < 250000000 ? 4.5 : 0) + (otc ? 35 : 0)) * profile.spread * macroSpread, 1, 260);
    const pressure = clamp((Number(stock.marketFlowPressure) || 0) * 0.65 + (Number(stock.institutionalNetFlowToday) || 0) / adv * 0.25, -1, 1);
    const retailPressure = clamp((Number(stock.retailNetFlowToday) || 0) / adv * 7, -0.8, 0.8);
    const agents = [
      { name: '做市商', key: 'mm', weight: 0.46, offset: 0.72, ttl: Math.max(1, profile.quoteLife), bias: clamp(-inventory * 0.12, -0.22, 0.22) },
      { name: '高频交易者', key: 'hft', weight: 0.17, offset: 0.56, ttl: 1, bias: clamp(-pressure * 0.08, -0.12, 0.12) },
      { name: '机构投资者', key: 'inst', weight: 0.25, offset: 1.42, ttl: 5, bias: clamp(pressure * 0.34, -0.32, 0.32) },
      { name: '散户', key: 'retail', weight: 0.12, offset: 2.10, ttl: 3, bias: clamp(retailPressure * 0.25, -0.25, 0.25) }
    ];
    const levelWeights = [0.00062, 0.00082, 0.00108, 0.00142, 0.00186];
    const maxStale = Math.max(baseHalfBps * 7, 35) / 10000;
    if (Math.abs(Math.log(price / Math.max(0.01, st.reference))) > maxStale) st.orders = [];
    st.orders = st.orders.filter(o => o.expires >= tickNo && Math.abs(Math.log(o.price / price)) < 0.04 && (o.side === 'bid' ? o.price < price : o.price > price));
    st.tickNo = tickNo;
    st.key = key;
    st.reference = price;
    // Persist only small execution metadata; never duplicate the global pending-order list inside every stock save.
    st.lastContext = {
      day: Number(ctx.day) || 1, tick: Number(ctx.tick) || 0, phase: String(ctx.phase || 'continuous'),
      macroSpreadMultiplier: Number(ctx.macroSpreadMultiplier) || 1,
      macroDepthMultiplier: Number(ctx.macroDepthMultiplier) || 1
    };

    const activeSlots = new Set(st.orders.map(o => o.slot));
    for (const agent of agents) {
      for (const side of ['bid', 'ask']) {
        for (let level = 0; level < 5; level++) {
          const slot = agent.key + ':' + side + ':' + level;
          if (activeSlots.has(slot)) continue;
          const sideBias = side === 'bid' ? 1 + agent.bias : 1 - agent.bias;
          const levelBps = baseHalfBps * agent.offset + level * (1.5 + agent.offset * 1.3);
          const raw = side === 'bid' ? price * (1 - levelBps / 10000) : price * (1 + levelBps / 10000);
          const quotePrice = roundPrice(raw, tick, side === 'bid' ? 'down' : 'up');
          const depth = profile.depth * macroDepth * (otc ? 0.42 : 1) * (1 - vol * 0.30) * (0.78 + floatPct * 0.42);
          const noise = 0.82 + Math.random() * 0.36;
          const size = Math.max(1, Math.round(adv * levelWeights[level] * agent.weight * depth * sideBias * noise));
          st.orders.push({
            id: 'Q' + (st.sequence++), slot, participant: agent.name, participantType: agent.key,
            side, price: quotePrice, size, remaining: size, level, created: tickNo,
            priority: st.sequence++, expires: tickNo + agent.ttl
          });
        }
      }
    }

    // Non-displayed ATS interest is modeled separately and is never shown as lit depth.
    const darkBase = adv * 0.00034 * profile.depth * (1 - vol * 0.22);
    st.dark.bid = Math.max(0, Math.round(darkBase * clamp(1 + pressure * 0.45, 0.45, 1.6)));
    st.dark.ask = Math.max(0, Math.round(darkBase * clamp(1 - pressure * 0.45, 0.45, 1.6)));
    return st;
  }

  function aggregate(stock, ctx, referencePrice) {
    const st = quoteOrders(stock, ctx, referencePrice);
    const levels = { bid: new Map(), ask: new Map() };
    const add = (side, price, size, detail) => {
      if (!(size > 0) || !(price > 0)) return;
      const key = Number(price).toFixed(6);
      if (!levels[side].has(key)) levels[side].set(key, { price: Number(price), size: 0, orders: [], participants: new Set() });
      const row = levels[side].get(key);
      row.size += size;
      if (detail) { row.orders.push(detail); row.participants.add(detail.participant || '市场参与者'); }
    };
    for (const o of st.orders) if (o.remaining > 0) add(o.side, o.price, o.remaining, o);

    // Player limit orders are visible in the book, but are never treated as the player's own counterparty.
    const stockId = String(stock.id);
    for (const o of (ctx.pendingOrders || [])) {
      if (String(o.stockId) !== stockId || !(o.type === 'limit' || ((o.type === 'stopLimit' || o.type === 'trailingStopLimit') && o.triggered)) || !(Number(o.qty) > 0)) continue;
      const side = (o.side === 'buy' || o.side === 'cover') ? 'bid' : 'ask';
      add(side, Number(o.limitPrice), Number(o.qty), { id: 'P' + o.id, participant: '玩家挂单', participantType: 'player', remaining: Number(o.qty), playerOrderId: o.id });
    }
    const sort = (a, b) => a.price - b.price;
    const bids = Array.from(levels.bid.values()).sort((a, b) => b.price - a.price || sort(a, b)).slice(0, 5);
    const asks = Array.from(levels.ask.values()).sort(sort).slice(0, 5);
    const bidDepth = bids.reduce((n, r) => n + r.size, 0);
    const askDepth = asks.reduce((n, r) => n + r.size, 0);
    const reference = Math.max(0.01, Number(referencePrice) || Number(stock.price) || 0.01);
    const bestBid = bids[0] ? bids[0].price : reference;
    const bestAsk = asks[0] ? asks[0].price : reference;
    const mid = bids[0] && asks[0] ? (bestBid + bestAsk) / 2 : reference;
    const spread = Math.max(0, bestAsk - bestBid);
    const total = bidDepth + askDepth;
    const participantCounts = {};
    for (const o of st.orders) participantCounts[o.participantType] = (participantCounts[o.participantType] || 0) + 1;
    stock.orderBook = {
      day: Number(ctx.day) || 1, tick: Number(ctx.tick) || 0,
      phaseKey: [ctx.phase || 'continuous', ctx.tick || 0].join('|'),
      mid, spreadBps: mid > 0 ? spread / mid * 10000 : 0, spread, imbalance: total > 0 ? (bidDepth - askDepth) / total : 0,
      bidDepth, askDepth,
      bids: bids.map(r => ({ price: r.price, size: Math.round(r.size), participants: Array.from(r.participants) })),
      asks: asks.map(r => ({ price: r.price, size: Math.round(r.size), participants: Array.from(r.participants) })),
      flow: Number(stock.marketFlowPressure) || 0,
      participantCounts,
      hiddenBidDepth: st.dark.bid, hiddenAskDepth: st.dark.ask,
      source: 'simulated-participant-orders'
    };
    return stock.orderBook;
  }

  function preview(stock, side, quantity, ctx, limitPrice, impactBpsCap) {
    const st = quoteOrders(stock, ctx, stock.orderBook && stock.orderBook.mid || stock.price);
    let remaining = Math.max(0, Math.floor(Number(quantity) || 0));
    const isBuy = side === 'buy' || side === 'cover';
    const visibleSide = isBuy ? 'ask' : 'bid';
    const mid = Math.max(0.01, Number(stock.orderBook && stock.orderBook.mid) || Number(stock.price) || 0.01);
    const fills = [];
    let notional = 0, filled = 0;

    // ATS midpoint interest can interact with marketable orders without appearing in displayed depth.
    const darkAvail = isBuy ? st.dark.ask : st.dark.bid;
    const darkPrice = mid;
    if (remaining > 0 && darkAvail > 0 && (!limitPrice || (isBuy ? darkPrice <= limitPrice : darkPrice >= limitPrice))) {
      const take = Math.min(remaining, darkAvail);
      fills.push({ dark: true, side: visibleSide, quantity: take, price: darkPrice, participant: 'ATS / 暗池', participantType: 'ats' });
      remaining -= take; filled += take; notional += take * darkPrice;
    }

    const orders = st.orders.filter(o => o.side === visibleSide && o.remaining > 0 &&
      (!limitPrice || (isBuy ? o.price <= limitPrice : o.price >= limitPrice)))
      .sort((a, b) => isBuy ? (a.price - b.price || a.priority - b.priority) : (b.price - a.price || a.priority - b.priority));
    for (const o of orders) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, o.remaining);
      if (take <= 0) continue;
      fills.push({ id: o.id, quantity: take, price: o.price, side: visibleSide, participant: o.participant, participantType: o.participantType });
      remaining -= take; filled += take; notional += take * o.price;
    }

    if (!limitPrice && remaining > 0) {
      const last = fills.length ? fills[fills.length - 1].price : (isBuy ? mid * 1.001 : mid * 0.999);
      const adv = Math.max(1000, Number(stock.avgDailyVolume) || 1000);
      const vol = clamp(stock.dynamicAnnualVolatility ?? stock.annualVolatility ?? 0.25, 0.08, 1.1);
      const phase = sessionProfile(ctx);
      const impactCap = Number.isFinite(Number(impactBpsCap)) ? clamp(impactBpsCap, 0.5, 260) : 260;
      const impactBps = clamp(vol / Math.sqrt(252) * 10000 * 0.18 * Math.sqrt(remaining / adv) * phase.spread, 0.5, impactCap);
      const tailPrice = Math.max(0.01, last * (isBuy ? 1 + impactBps / 10000 : 1 - impactBps / 10000));
      fills.push({ reserve: true, quantity: remaining, price: tailPrice, side: visibleSide, participant: '隐藏流动性估算', participantType: 'reserve' });
      notional += remaining * tailPrice; filled += remaining; remaining = 0;
    }
    return { stock, side, requested: Math.floor(Number(quantity) || 0), filled, remaining, vwap: filled ? notional / filled : 0, lastPrice: fills.length ? fills[fills.length - 1].price : 0, fills, committed: false, key: st.key };
  }

  function previewMarketFill(stock, side, quantity, ctx) {
    const match = preview(stock, side, quantity, ctx, 0);
    pendingMatches.set(stock, match);
    return match;
  }
  function previewLimitFill(stock, side, quantity, limitPrice, ctx) {
    const limit = Number(limitPrice) || 0;
    if (!(limit > 0)) return { filled: 0, vwap: 0, fills: [] };
    const match = preview(stock, side, quantity, ctx, limit);
    pendingMatches.set(stock, match);
    return match;
  }
  function commitPending(stock) {
    const match = pendingMatches.get(stock);
    if (!match || match.committed) return null;
    const st = getState(stock);
    recordPrints(stock, match, st.lastContext || {});
    for (const fill of match.fills) {
      if (fill.dark) {
        if (fill.side === 'ask') st.dark.ask = Math.max(0, st.dark.ask - fill.quantity);
        else st.dark.bid = Math.max(0, st.dark.bid - fill.quantity);
      } else if (fill.id) {
        const order = st.orders.find(o => o.id === fill.id);
        if (order) order.remaining = Math.max(0, order.remaining - fill.quantity);
      }
    }
    st.orders = st.orders.filter(o => o.remaining > 0);
    match.committed = true;
    aggregate(stock, st.lastContext || {}, st.reference);
    pendingMatches.delete(stock);
    return match;
  }
  function cancelPending(stock) { if (stock) pendingMatches.delete(stock); }

  function recordPrints(stock, match, ctx) {
    if (!stock || !match || !Array.isArray(match.fills) || !match.fills.length) return;
    if (!Array.isArray(stock.exchangeTape)) stock.exchangeTape = [];
    for (const fill of match.fills) {
      stock.exchangeTape.push({
        day: Number(ctx.day) || 1, tick: Number(ctx.tick) || 0, phase: String(ctx.phase || 'continuous'),
        side: match.side, price: Number(fill.price) || 0, quantity: Math.max(0, Number(fill.quantity) || 0),
        participant: fill.participant || '模拟市场参与者',
        participantType: fill.participantType || (fill.dark ? 'ats' : fill.reserve ? 'reserve' : 'lit'),
        source: fill.balanced ? 'balanced-background-flow' : fill.dark ? 'ats' : fill.reserve ? 'hidden-liquidity-model' : 'displayed-order-book'
      });
    }
    if (stock.exchangeTape.length > 360) stock.exchangeTape = stock.exchangeTape.slice(-360);
  }

  function processMarketTick(stock, fairPrice, flow, volume, ctx) {
    const st = quoteOrders(stock, ctx, fairPrice);
    aggregate(stock, ctx, fairPrice);
    const prior = Math.max(0.01, Number(stock.prev) || Number(stock.price) || fairPrice);
    const fairMove = Math.log(Math.max(0.01, fairPrice) / prior);
    const total = Math.max(1, Number(volume) || 1);
    const netDemand = flow
      ? (Number(flow.retailNet) || 0) +
        (Number(flow.institutionalNet) || 0) +
        (Number(flow.optionHedgeShares) || 0) +
        (Number(flow.shortNet) || 0)
      : 0;
    const net = clamp(netDemand / Math.max(1, Number(flow && flow.volume) || total), -1, 1);
    // Gross background turnover is two-sided. Only measured signed imbalance
    // consumes one side of the book; fair-value movement is already priced
    // into fairPrice and must not become a second full-volume market order.
    const pressure = clamp(net * 0.85 + fairMove * 2, -0.9, 0.9);
    const side = net > 0.015 ? 'buy' : net < -0.015 ? 'sell' :
      pressure > 0.015 ? 'buy' : pressure < -0.015 ? 'sell' :
      ((Number(ctx.tick) || 0) % 2 ? 'buy' : 'sell');
    const directionalFraction = clamp(Math.abs(net) * 0.55, 0, 0.35);
    const aggressiveQty = Math.min(total, Math.max(0, Math.round(total * directionalFraction)));
    let match = {
      stock, side, requested: aggressiveQty, filled: 0, remaining: aggressiveQty,
      vwap: fairPrice, lastPrice: fairPrice, fills: [], committed: true, key: st.key
    };
    if (aggressiveQty > 0) {
      // Synthetic background flow gets a tight reserve-liquidity cap.
      // Player-initiated market orders still use the full execution impact model.
      match = preview(stock, side, aggressiveQty, ctx, 0, 10);
    }
    for (const fill of match.fills) {
      if (fill.dark) {
        if (fill.side === 'ask') st.dark.ask = Math.max(0, st.dark.ask - fill.quantity);
        else st.dark.bid = Math.max(0, st.dark.bid - fill.quantity);
      } else if (fill.id) {
        const order = st.orders.find(o => o.id === fill.id);
        if (order) order.remaining = Math.max(0, order.remaining - fill.quantity);
      }
    }
    st.orders = st.orders.filter(o => o.remaining > 0);
    if (match.fills.length) {
      recordPrints(stock, match, ctx);
      stock.lastTradePrice = Math.max(0.01, Number(match.lastPrice) || Number(match.vwap) || fairPrice);
      stock.lastTradeSide = side;
      stock.lastTradeVolume = Math.max(0, Number(match.filled) || 0);
      stock.lastTradeDay = Number(ctx.day) || 1;
      stock.lastTradeTick = Number(ctx.tick) || 0;
    }
    const neutralQty = Math.max(0, total - Math.max(0, Number(match.filled) || 0));
    if (neutralQty > 0) {
      recordPrints(stock, {
        side: 'balanced',
        fills: [{ balanced: true, quantity: neutralQty, price: fairPrice, participant: '双向背景成交', participantType: 'balanced' }]
      }, ctx);
    }
    // Executed prints carry bid/ask slippage; the reference price uses consensus
    // mid plus only a small permanent-impact component. This stops one full spread
    // from being capitalized into the stock price again on every sell-initiated tick.
    const executionVwap = Number(match.vwap) > 0 ? Number(match.vwap) : fairPrice;
    const executionSlippageLog = Math.log(Math.max(0.01, executionVwap) / Math.max(0.01, fairPrice));
    const permanentImpactLog = clamp(executionSlippageLog * 0.08, -0.00012, 0.00012);
    const referencePrice = Math.max(0.01, fairPrice * Math.exp(permanentImpactLog));
    aggregate(stock, ctx, referencePrice);
    return {
      price: referencePrice, vwap: executionVwap, lastPrice: Number(match.lastPrice) || fairPrice,
      volume: total, aggressiveVolume: Math.max(0, Number(match.filled) || 0),
      neutralVolume: neutralQty, side, pressure, fills: match.fills
    };
  }
  function auctionOrders(stock, phase, ctx, playerOrders) {
    const ref = Math.max(0.01, phase === 'opening' ? (Number(stock.price) || Number(stock.previousRegularClose) || Number(stock.lastRegularClose) || 1) : (Number(stock.price) || 1));
    const adv = Math.max(1000, Number(stock.avgDailyVolume) || 1000);
    const flow = clamp(Number(stock.marketFlowPressure) || 0, -1, 1);
    const templates = [
      { type: '机构', weight: 0.34, size: 0.010, reach: 34 },
      { type: '做市商', weight: 0.30, size: 0.009, reach: 22 },
      { type: '散户', weight: 0.20, size: 0.006, reach: 48 },
      { type: '算法交易', weight: 0.16, size: 0.008, reach: 16 }
    ];
    const st = getState(stock);
    if (!st.auctionPools) st.auctionPools = {};
    const dayKey = Number(ctx.day) || 1;
    let seq = 1;
    let participantOrders = st.auctionPools[phase] && st.auctionPools[phase].day === dayKey
      ? st.auctionPools[phase].orders.map(o => ({ ...o }))
      : null;
    if (!participantOrders) participantOrders = [];
    if (!participantOrders.length) for (const agent of templates) {
      for (let n = 0; n < 8; n++) {
        const side = Math.random() < clamp(0.5 + flow * 0.07 + (Math.random() - 0.5) * 0.10, 0.25, 0.75) ? 'buy' : 'sell';
        const tier = (Math.random() - 0.5) * 2;
        const bps = tier * agent.reach * (phase === 'opening' ? 1.05 : 0.9);
        const limit = ref * (1 + bps / 10000);
        const quantity = Math.max(1, Math.round(adv * agent.size * agent.weight * (0.4 + Math.random() * 1.2) / 8));
        const marketOrder = n === 0 && Math.random() < 0.28;
        participantOrders.push({ id: 'A' + seq++, side, price: limit, qty: quantity, market: marketOrder, participant: agent.type, priority: seq });
      }
    }
    if (!st.auctionPools[phase] || st.auctionPools[phase].day !== dayKey) st.auctionPools[phase] = { day: dayKey, orders: participantOrders.map(o => ({ ...o })) };
    const orders = participantOrders.map(o => ({ ...o }));
    // Self-trade prevention: preserve the oldest player-side queue and exclude newer opposite-side orders.
    const normalizedPlayerOrders = (playerOrders || []).filter(o =>
      Number(o.qty) > 0 &&
      ((o.type === 'marketOnOpen' && phase === 'opening') ||
       (o.type === 'marketOnClose' && phase === 'closing') ||
       ((o.type === 'limit' || o.type === 'limitOnOpen' || o.type === 'limitOnClose') && Number(o.limitPrice) > 0))
    ).slice().sort((a, b) =>
      (Number(a.createdDay) || 0) - (Number(b.createdDay) || 0) ||
      (Number(a.createdTick) || 0) - (Number(b.createdTick) || 0) ||
      (Number(a.id) || 0) - (Number(b.id) || 0)
    );
    let acceptedPlayerSide = null;
    for (const order of normalizedPlayerOrders) {
      const openingOrder = phase === 'opening' && (order.type === 'marketOnOpen' || order.type === 'limitOnOpen');
      const closingOrder = phase === 'closing' && (order.type === 'marketOnClose' || order.type === 'limitOnClose');
      if (order.type !== 'limit' && !openingOrder && !closingOrder) continue;
      const side = order.side === 'buy' || order.side === 'cover' ? 'buy' : 'sell';
      if (acceptedPlayerSide && acceptedPlayerSide !== side) continue;
      acceptedPlayerSide = side;
      const market = order.type === 'marketOnOpen' || order.type === 'marketOnClose';
      orders.push({ id: 'P' + order.id, playerOrderId: order.id, side, price: market ? 0 : Number(order.limitPrice), qty: Number(order.qty), market, participant: '玩家', priority: Number(order.createdTick) || 0 });
    }
    return { ref, orders };
  }

  function calculateAuction(stock, phase, ctx, playerOrders) {
    const pool = auctionOrders(stock, phase, ctx, playerOrders);
    const candidates = Array.from(new Set([pool.ref, ...pool.orders.map(o => o.price).filter(p => Number.isFinite(p) && p > 0)])).sort((a, b) => a - b);
    let best = null;
    for (const price of candidates) {
      const buys = pool.orders.filter(o => o.side === 'buy' && (o.market || o.price >= price));
      const sells = pool.orders.filter(o => o.side === 'sell' && (o.market || o.price <= price));
      const demand = buys.reduce((n, o) => n + o.qty, 0);
      const supply = sells.reduce((n, o) => n + o.qty, 0);
      const executable = Math.min(demand, supply);
      const imbalance = Math.abs(demand - supply);
      const candidate = { price, demand, supply, executable, imbalance, signedImbalance: demand - supply, distance: Math.abs(Math.log(price / pool.ref)) };
      if (!best || executable > best.executable ||
        (executable === best.executable && imbalance < best.imbalance) ||
        (executable === best.executable && imbalance === best.imbalance && candidate.distance < best.distance)) best = candidate;
    }
    if (!best) best = { price: pool.ref, demand: 0, supply: 0, executable: 0, imbalance: 0, signedImbalance: 0, distance: 0 };
    return { ...best, pool };
  }

  function indicativeAuction(stock, phase, ctx, playerOrders) {
    const result = calculateAuction(stock, phase, ctx, playerOrders);
    return { price: result.price, executable: result.executable, imbalance: result.signedImbalance, demand: result.demand, supply: result.supply };
  }

  function clearAuction(stock, phase, ctx, playerOrders) {
    const result = calculateAuction(stock, phase, ctx, playerOrders);
    const volume = result.executable;
    const allocate = side => {
      const eligible = result.pool.orders.filter(o => o.side === side && (o.market || (side === 'buy' ? o.price >= result.price : o.price <= result.price)));
      eligible.sort((a, b) =>
        Number(!!b.market) - Number(!!a.market) ||
        (side === 'buy' ? b.price - a.price : a.price - b.price) ||
        a.priority - b.priority
      );
      let remaining = volume;
      const playerFills = [];
      for (const order of eligible) {
        if (remaining <= 0) break;
        const fill = Math.min(remaining, order.qty);
        if (order.playerOrderId && fill > 0) playerFills.push({ orderId: order.playerOrderId, qty: fill });
        remaining -= fill;
      }
      return playerFills;
    };
    return {
      price: result.price, volume, demand: result.demand, supply: result.supply,
      imbalance: result.signedImbalance,
      playerFills: [...allocate('buy'), ...allocate('sell')],
      referencePrice: result.pool.ref
    };
  }

  function processExtendedTick(stock, fairPrice, phase, volume, ctx) {
    return processMarketTick(stock, fairPrice, null, Math.max(1, Number(volume) || 1), { ...ctx, phase });
  }

  function selfTest() {
    const testStock = { id: 'TEST', price: 100, prev: 100, avgDailyVolume: 1000000, sharesOutstanding: 10000000, freeFloatPct: 0.8, dynamicAnnualVolatility: 0.25, marketFlowPressure: 0 };
    const ctx = { day: 1, tick: 1, phase: 'continuous', pendingOrders: [] };
    const book = aggregate(testStock, ctx, 100);
    const validBook = book.bids.length > 0 && book.asks.length > 0 && book.bids[0].price < book.asks[0].price;
    const buy = previewMarketFill(testStock, 'buy', 100, ctx);
    cancelPending(testStock);
    const auction = indicativeAuction(testStock, 'opening', ctx, []);
    const balancedStock = { id: 'BALANCED', price: 100, prev: 100, avgDailyVolume: 1000000, sharesOutstanding: 10000000, freeFloatPct: 0.8, dynamicAnnualVolatility: 0.25, marketFlowPressure: 0 };
    let balancedPrice = 100;
    for (let i = 0; i < 82; i++) {
      balancedStock.prev = balancedPrice;
      const result = processMarketTick(balancedStock, balancedPrice, { retailNet: 0, institutionalNet: 0, optionHedgeShares: 0, shortNet: 0, volume: 4000 }, 4000, { day: 1, tick: i, phase: 'continuous', pendingOrders: [] });
      balancedPrice = result.price; balancedStock.price = balancedPrice;
    }
    const balancedDriftPct = (balancedPrice / 100 - 1) * 100;
    const sellStock = { id: 'SELL-IMBALANCE', price: 100, prev: 100, avgDailyVolume: 1000000, sharesOutstanding: 10000000, freeFloatPct: 0.8, dynamicAnnualVolatility: 0.65, annualVolatility: 0.25, marketFlowPressure: -0.6 };
    let sellPrice = 100, lastAggressiveVolume = 0;
    for (let i = 0; i < 82; i++) {
      sellStock.prev = sellPrice;
      const result = processMarketTick(sellStock, sellPrice, { retailNet: -1200, institutionalNet: -600, optionHedgeShares: 0, shortNet: 0, volume: 4000 }, 4000, { day: 1, tick: i, phase: 'continuous', pendingOrders: [] });
      sellPrice = result.price; sellStock.price = sellPrice; lastAggressiveVolume = result.aggressiveVolume;
    }
    const sellDriftPct = (sellPrice / 100 - 1) * 100;
    const directionalVolumeBelowGross = lastAggressiveVolume < 4000;
    return {
      ok: validBook && buy.filled === 100 && buy.vwap > 0 && auction.price > 0 &&
        Math.abs(balancedDriftPct) < 1e-8 && sellDriftPct > -2 && directionalVolumeBelowGross,
      validBook, marketFill: buy.filled, auctionPrice: auction.price,
      balancedDriftPct, sellDriftPct, directionalVolumeBelowGross
    };
  }

  root.MarketMicrostructure = {
    version: VERSION, refresh: aggregate, previewMarketFill, previewLimitFill,
    commitPending, cancelPending, processMarketTick, processExtendedTick, recordPrints,
    indicativeAuction, clearAuction, selfTest
  };
})(window);
