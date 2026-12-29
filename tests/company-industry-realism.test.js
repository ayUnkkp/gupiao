'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
function extract(name){
 const start=app.indexOf('function '+name+'(');assert.ok(start>=0,'missing '+name);
 const brace=app.indexOf('{',start);let depth=0,quote=null,escaped=false;
 for(let i=brace;i<app.length;i++){
  const c=app[i];
  if(quote){if(escaped){escaped=false;continue;}if(c==='\\\\'){escaped=true;continue;}if(c===quote)quote=null;continue;}
  if(c==='"'||c==="'"||c==='\\x60'){quote=c;continue;}
  if(c==='{')depth++;if(c==='}'&&--depth===0)return app.slice(start,i+1);
 }
 throw new Error('unclosed '+name);
}
test('subsector profiles distinguish semiconductor business models and identity',()=>{
 assert.match(app,/companySubsectorBusinessModelOptions/);
 assert.match(extract('companyIndustryIdentityProfile'),/GPU与AI加速器/);
 assert.match(extract('companyIndustryIdentityProfile'),/晶圆制造与代工/);
 assert.match(extract('migrateCompanyBusinessModelV2'),/businessModelClassificationVersion/);
});
test('historical yearly regimes vary by sector and year without compounding',()=>{
 const regime=new Function('financeClamp',extract('companyYearIndustryRegime')+';return companyYearIndustryRegime;')((v,a,b)=>Math.max(a,Math.min(b,v)));
 assert.notEqual(regime(2015,'GPU与AI加速器').growthDelta,regime(2025,'GPU与AI加速器').growthDelta);
 assert.notEqual(regime(2020,'航空运输').demandMultiplier,regime(2021,'航空运输').demandMultiplier);
 assert.match(extract('ensureCompanyYearIndustryProfile'),/industryYearBase/);
});
test('existing companies and new listings share the migration path',()=>{
 assert.match(app,/migrateCompanyRealismV2\(x,Number\(simulationClock\(\)\.date\.slice\(0,4\)\)\|\|2015\)/);
 assert.match(app,/industryIdentityMigrated,industryBusinessMigrated,industryYearMigrated/);
});
