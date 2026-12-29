'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
test('company identity and operating model use subsector classification',()=>{
 assert.match(app,/companySubsectorBusinessModelOptions/);
 assert.match(app,/GPU与AI加速器/);
 assert.match(app,/晶圆制造与代工/);
 assert.match(app,/industryIdentityVersion:2/);
 assert.match(app,/businessModelClassificationVersion=2/);
});
test('historical yearly profiles contain distinct era and sector effects',()=>{
 assert.match(app,/function companyYearIndustryRegime\(year,subsector\)/);
 assert.match(app,/y===2020/);
 assert.match(app,/y===2021/);
 assert.match(app,/industryYearBase/);
 assert.match(app,/industryYearApplied/);
 assert.match(app,/\*yearIndustryDemand/);
});
test('existing companies and later IPOs use the same migration entry point',()=>{
 assert.match(app,/function migrateCompanyRealismV2\(x,year\)/);
 assert.match(app,/migrateCompanyRealismV2\(x,Number\(simulationClock\(\)\.date\.slice\(0,4\)\)\|\|2015\)/);
 assert.match(app,/industryIdentityMigrated,industryBusinessMigrated,industryYearMigrated/);
});
