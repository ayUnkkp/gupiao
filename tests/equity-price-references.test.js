'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'prototype', 'equity-price-references.js'), 'utf8');
const sandbox = {};
vm.runInNewContext(source, sandbox, { filename: 'equity-price-references.js' });
const References = sandbox.EquityPriceReferences;

test('second-session premarket chart resets to the latest official close after a Level 3 halt', () => {
  const stock = {
    dailyHistory: [0.4290, 0.2810],
    lastRegularClose: 0.2810,
    previousRegularClose: 0.4290
  };
  const oldBasis = References.previousRegularCloseReference(stock, false);
  const chartBasis = References.chartPercentReference({
    stock, range: 'day', session: 'premarket',
    values: [0.2810, 0.2930],
    previousCloseReference: oldBasis
  });
  assert.equal(oldBasis, 0.4290);
  assert.equal(chartBasis, 0.2810);
  assert.ok(Math.abs((0.2930 / chartBasis - 1) * 100 - 4.27046) < 0.001);
});

test('regular-session and after-hours daily charts retain the previous-close basis', () => {
  const stock = { dailyHistory: [0.4290, 0.2810], lastRegularClose: 0.2810, previousRegularClose: 0.4290 };
  for (const session of ['regular', 'afterhours']) {
    assert.equal(References.chartPercentReference({
      stock, range: 'day', session, values: [0.2810, 0.2700],
      previousCloseReference: 0.4290
    }), 0.4290);
  }
});

test('multi-day and long-range charts use the first visible price as their zero point', () => {
  const stock = { lastRegularClose: 0.2810, previousRegularClose: 0.4290 };
  for (const range of ['3d', '5d', 'week', 'month', 'year', 'all']) {
    assert.equal(References.chartPercentReference({
      stock, range, session: 'regular', values: [100, 105, 92],
      previousCloseReference: 0.4290
    }), 100);
  }
});

test('daily snapshot reference and latest official close remain distinct', () => {
  const stock = { dailyHistory: [0.5000, 0.4290, 0.2810], lastRegularClose: 0.2810, previousRegularClose: 0.4290 };
  assert.equal(References.latestRegularClose(stock), 0.2810);
  assert.equal(References.previousRegularCloseReference(stock, false), 0.4290);
});

test('legacy saves without a stored comparison base fall back to the prior completed close', () => {
  const stock = { dailyHistory: [0.5000, 0.4290, 0.2810], lastRegularClose: 0.2810 };
  assert.equal(References.previousRegularCloseReference(stock, false), 0.4290);
  assert.equal(References.previousRegularCloseReference(stock, true), 0.2810);
});

test('stock splits scale all close references and stored chart/tape price bases', () => {
  const stock = {
    previousRegularClose: 100, lastRegularClose: 110, lastAuctionPrice: 111,
    auctionIndicativePrice: 112, luldReferencePrice: 109, overnightReferencePrice: 108,
    dayVwapHistory: [100, 105], intradayHistory: [100, 110],
    premarketTape: [{ price: 110, volume: 1000, playerVolume: 100 }],
    intradaySessions: [{ prices: [100, 110] }],
    dailyKlines: [{ open: 100, high: 120, low: 90, close: 110, volume: 1000 }],
    currentDailyKline: { open: 100, high: 110, low: 95, close: 108, volume: 500 },
    exchangeTape: [{ price: 110, quantity: 1000 }],
    dayVolumeHistory: [1000, 2000], dayPlayerVolumeHistory: [100, 200],
    playerVolumeToday: 300, marketParticipantVolume: 700,
    extendedHoursVolume: 800, extendedHoursPlayerVolume: 80,
    lastExtendedHoursVolume: 900, lastExtendedHoursPlayerVolume: 90,
    lastPlayerVolume: 100, lastMarketParticipantVolume: 700, lastAuctionVolume: 600
  };
  References.scaleSplitReferences(stock, 0.5, 2);
  assert.equal(stock.previousRegularClose, 50);
  assert.equal(stock.lastRegularClose, 55);
  assert.equal(stock.luldReferencePrice, 54.5);
  assert.deepEqual(Array.from(stock.dayVwapHistory), [50, 52.5]);
  assert.deepEqual(Array.from(stock.intradaySessions[0].prices), [50, 55]);
  assert.equal(stock.premarketTape[0].price, 55);
  assert.equal(stock.premarketTape[0].volume, 2000);
  assert.equal(stock.dailyKlines[0].close, 55);
  assert.equal(stock.dailyKlines[0].volume, 2000);
  assert.equal(stock.currentDailyKline.close, 54);
  assert.equal(stock.exchangeTape[0].price, 55);
  assert.equal(stock.exchangeTape[0].quantity, 2000);
  assert.equal(stock.dayVolumeHistory[1], 4000);
  assert.equal(stock.dayPlayerVolumeHistory[1], 400);
  assert.equal(stock.lastAuctionVolume, 1200);
});

test('zero or missing reference values never produce a zero denominator', () => {
  const stock = { price: 12, dailyHistory: [] };
  assert.ok(References.latestRegularClose(stock) > 0);
  assert.ok(References.previousRegularCloseReference(stock, true) > 0);
});
