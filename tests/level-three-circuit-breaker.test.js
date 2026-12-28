'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
test('level three market-wide halt skips the closing auction cross',()=>{
 const start=app.indexOf("if(exchangeSession.phase==='closing-auction'&&Number(s.dayTicks)");
 assert.ok(start>=0,'closing auction branch exists');
 const block=app.slice(start,app.indexOf("\n  }\n  s.dayTicks",start)+5);
 assert.match(block,/if\(Number\(s\.marketCircuitLevel\)<3&&\(Number\(s\.marketHaltTicks\)\|\|0\)<=0\)\s*\{\s*processMarketAuction\('closing',true\);/);
 assert.match(block,/else\s*\{\s*s\.closingAuctionClearedDay=Number\(s\.day\)\|\|1;/);
});

test('random crisis news is the market shock catalyst and the index decides whether to halt', () => {
  assert.match(app, /function applySystemicMarketNewsShock\(targetIndexMove,event,source\)/);
  assert.match(app, /applySystemicMarketNewsShock\(marketMove,e,'historical_market_news'\)/);
  assert.match(app, /applySystemicMarketNewsShock\(drop,e,'global_systemic_crisis'\)/);
  assert.match(app, /s\.lastMarketShockEvent=record/);
  assert.match(app, /catalystText/);
  const start = app.indexOf('function rollMarketEvent(eventScale)');
  const end = app.indexOf('\nfunction ', start + 10);
  const block = app.slice(start, end > start ? end : app.length);
  assert.doesNotMatch(block, /\['circuit'\s*,/);
  assert.doesNotMatch(block, /marketHaltTicks\s*=\s*8/);
});

test('opening-auction gaps are checked before the first continuous market tick', () => {
  assert.match(app, /processMarketAuction\('opening',true\);\s*enforceMarketWideCircuitBreaker\(\);/);
  assert.match(app, /Number\(s\.marketCircuitReferenceIndex\)\|\|Number\(s\.lastRegularIndexClose\)/);
});
