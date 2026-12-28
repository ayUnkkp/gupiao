(function(root){'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(Number(v))?Number(v):a));
function cycleProfile(bullish,a,b){a=clamp(a,0,.999999);b=clamp(b,0,.999999);return bullish?{initialMove:.004+a*.010,driftPerTick:.000007+b*.000007}:{initialMove:-(.006+a*.014),driftPerTick:-(.000008+b*.000008)};}
function phaseVolatilityMultiplier(p){return({range:.82,accumulation:.94,uptrend:1.08,distribution:1.14,downtrend:1.18})[p]||1;}
function phaseDrift(x){const price=Math.max(.01,Number(x.price)||.01),anchor=Math.max(.01,Number(x.anchor)||price),phase=String(x.phase||'range');let d=0;
if(phase==='range'){d=clamp(Math.log(anchor/price)*.00017,-.000045,.000045);const w=clamp(x.rangeWidth,.025,.09);if(price>anchor*(1+w))d-=.000004;else if(price<anchor*(1-w))d+=.000004;}
else if(phase==='accumulation')d=.0000014;else if(phase==='uptrend')d=.0000028;else if(phase==='distribution')d=-.0000012;else if(phase==='downtrend')d=-.0000028;
const ext=Math.log(price/anchor);if(phase==='downtrend'&&ext<-.055)d+=clamp((-ext-.055)*.000022,0,.000010);else if(phase==='uptrend'&&ext>.085)d-=clamp((ext-.085)*.000018,0,.000007);
const prior=Number(x.lastDailyReturn)||0;if(prior<-.035)d+=clamp((-prior-.035)*.00010,0,.000006);else if(prior>.045)d-=clamp((prior-.045)*.00007,0,.000004);
if(Number(x.falseBreakoutTicks)>0)d-=Math.sign(Number(x.falseBreakoutDirection)||0)*.000006;return clamp(d,-.00006,.00006);}
function overnightNoiseLimit(vol,days){return clamp(clamp(vol,.08,.98)*Math.sqrt(clamp(days||3,1,3)/252)*4,.035,.40);}
root.MarketReturnCalibration={version:'1.0.0',cycleProfile,phaseVolatilityMultiplier,phaseDrift,overnightNoiseLimit};
})(typeof window!=='undefined'?window:globalThis);
