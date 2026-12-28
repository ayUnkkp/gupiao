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
