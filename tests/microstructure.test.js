'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'microstructure.js'), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(source, sandbox, { filename: 'microstructure.js' });
const Market = sandbox.window.MarketMicrostructure;

function makeStock(id) {
  return {
    id,
    price: 100,
    prev: 100,
    avgDailyVolume: 1_000_000,
    sharesOutstanding: 50_000_000,
    freeFloatPct: 0.8,
    dynamicAnnualVolatility: 0.25,
    marketFlowPressure: 0
  };
}

function context(phase = 'continuous') {
  return {
    day: 12,
    tick: 20,
    phase,
    pendingOrders: [],
    macroSpreadMultiplier: 1,
    macroDepthMultiplier: 1
  };
}

test('self-test produces a valid five-level book and a market fill', () => {
  const result = Market.selfTest();
  assert.equal(result.ok, true);
  assert.equal(result.validBook, true);
  assert.equal(result.marketFill, 100);
  assert.ok(result.auctionPrice > 0);
});

test('limit fills respect the limit and leave the unfilled balance open', () => {
  const stock = makeStock(101);
  const ctx = context();
  const book = Market.refresh(stock, ctx, stock.price);

  assert.equal(book.bids.length, 5);
  assert.equal(book.asks.length, 5);
  assert.ok(book.bids[0].price < book.asks[0].price);

  const limitPrice = book.asks[0].price;
  const match = Market.previewLimitFill(stock, 'buy', 1_000_000, limitPrice, ctx);

  assert.ok(match.filled > 0);
  assert.ok(match.remaining > 0);
  assert.equal(match.filled + match.remaining, match.requested);
  assert.ok(match.fills.every(fill => fill.price <= limitPrice + 1e-8));

  Market.commitPending(stock);
  assert.equal(stock.exchangeTape.length, match.fills.length);
});

test('market fills use VWAP for account execution and retain the last print for the tape', () => {
  const stock = makeStock(102);
  const ctx = context();
  Market.refresh(stock, ctx, stock.price);

  const match = Market.previewMarketFill(stock, 'buy', 100_000, ctx);
  assert.equal(match.filled, 100_000);
  assert.ok(match.vwap > 0);
  assert.ok(match.lastPrice > 0);
  assert.ok(Math.abs(match.vwap - match.lastPrice) > 1e-8);

  Market.commitPending(stock);
  assert.ok(stock.exchangeTape.length > 1);
  assert.ok(Math.abs(stock.exchangeTape.at(-1).price - match.lastPrice) < 1e-8);
});

test('opening auction prevents the same player from crossing its own buy and sell orders', () => {
  const stock = makeStock(103);
  const ctx = context('opening-auction');
  const result = Market.clearAuction(stock, 'opening', ctx, [
    { id: 201, stockId: 103, side: 'buy', type: 'limit', qty: 100_000, limitPrice: 105, createdDay: 12, createdTick: 2 },
    { id: 202, stockId: 103, side: 'sell', type: 'limit', qty: 100_000, limitPrice: 95, createdDay: 12, createdTick: 3 }
  ]);

  const filledOrderIds = result.playerFills.map(fill => fill.orderId);
  assert.ok(result.price > 0);
  assert.equal(filledOrderIds.includes(201) && filledOrderIds.includes(202), false);
});
