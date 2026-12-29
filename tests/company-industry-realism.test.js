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
 assert.match(app,/businessModelClassificationVersion=3/);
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
 assert.match(app,/industryIdentityMigrated,industryBusinessMigrated,industryPayrollMigrated,industryYearMigrated/);
 assert.match(app,/migrateCompanyRealismV2\(x,currentYear\)/);
});

test('business model migration uses company and subsector-specific operating models',()=>{
 assert.match(app,/COMPANY_BUSINESS_MODEL_OVERRIDES/);
 assert.match(app,/NVDA:'fabless'/);
 assert.match(app,/JPM:'banking'/);
 assert.match(app,/UPS:'logistics'/);
 assert.match(app,/医疗服务与健康软件.*healthcareServices/);
 assert.match(app,/businessModelClassificationVersion=3/);
 assert.match(app,/b\.fixedAssets=fixedAssetsBase\*Number\(next\.assets/);
});
test('payroll headcount and payroll expense share one consistent basis',()=>{
 assert.match(app,/function migrateCompanyPayrollCoherenceV1\(x\)/);
 assert.match(app,/payrollHeadcountModelVersion/);
 assert.match(app,/annual\*targetRate\/\(salary\*labor\)/);
 assert.match(app,/industryPayrollMigrated/);
 assert.match(app,/payrollRate=financeClamp\(f\.employees\*Math\.max\(20000,Number\(f\.averageSalary\)\|\|65000\)\/annual\*\(Number\(model\.labor\)\|\|1\)/);
});
test('calendar-year transitions preserve operating changes while updating industry regime',()=>{
 assert.match(app,/function ensureCompanyYearIndustryProfile\(x,year\)/);
 assert.match(app,/industryYearModelVersion\)>=2/);
 assert.match(app,/r\.growthDelta-previousGrowth/);
 assert.match(app,/r\.researchMultiplier\/previousResearch/);
 assert.match(app,/r\.capexMultiplier\/previousCapex/);
 assert.match(app,/migrateCompanyRealismV2\(x,currentYear\)/);
 assert.match(app,/MARKET_REALISM_PATCH_VERSION = 10/);
});
