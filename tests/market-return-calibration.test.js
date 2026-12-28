'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const sandbox={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','prototype/market-return-calibration.js'),'utf8'),sandbox);
const M=sandbox.MarketReturnCalibration;
test('bull/bear shocks remain asymmetric but no longer structurally double-sided',()=>{const u=M.cycleProfile(true,.999,.999),d=M.cycleProfile(false,.999,.999);assert.ok(u.initialMove>0&&u.initialMove<=.014);assert.ok(d.initialMove<0&&Math.abs(d.initialMove)<=.020);assert.ok(Math.abs(d.initialMove)/u.initialMove<1.5);assert.ok(Math.abs(d.driftPerTick)/u.driftPerTick<1.3);});
test('downside volatility premium remains modest',()=>{assert.ok(M.phaseVolatilityMultiplier('downtrend')>M.phaseVolatilityMultiplier('uptrend'));assert.ok(M.phaseVolatilityMultiplier('downtrend')<=1.20);});
test('oversold drawdown creates bounded stabilizing drift without forced rebound',()=>{const normal=M.phaseDrift({phase:'downtrend',price:96,anchor:100}),oversold=M.phaseDrift({phase:'downtrend',price:75,anchor:100}),shock=M.phaseDrift({phase:'downtrend',price:96,anchor:100,lastDailyReturn:-.12});assert.ok(oversold>normal);assert.ok(oversold<.00002);assert.ok(shock>normal);});
test('overextended rallies lose some parabolic drift',()=>{const a=M.phaseDrift({phase:'uptrend',price:104,anchor:100}),b=M.phaseDrift({phase:'uptrend',price:130,anchor:100});assert.ok(b<a);assert.ok(b>-.00001);});
test('overnight random noise limit scales with volatility and weekend length',()=>{const a=M.overnightNoiseLimit(.2,1),b=M.overnightNoiseLimit(.2,3),c=M.overnightNoiseLimit(.8,3);assert.ok(a>0&&b>a&&c>b&&c<=.4);});
