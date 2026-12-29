'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function matchingEnd(source, start, open, close) {
  let depth = 0, quote = null, escaped = false, lineComment = false, blockComment = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i], next = source[i + 1];
    if (lineComment) { if (ch === '\n') lineComment = false; continue; }
    if (blockComment) { if (ch === '*' && next === '/') { blockComment = false; i++; } continue; }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; i++; continue; }
    if (ch === '/' && next === '*') { blockComment = true; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === open) depth++;
    if (ch === close && --depth === 0) return i + 1;
  }
  throw new Error('Unclosed '+open+' in source');
}
function extractArray(marker) {
  const markerAt = app.indexOf(marker);
  assert.ok(markerAt >= 0, 'array marker exists: '+marker);
  const start = app.indexOf('[', markerAt);
  const end = matchingEnd(app, start, '[', ']');
  return Function('return '+app.slice(start, end))();
}
function extractFunction(name) {
  const marker = 'function '+name+'(';
  const start = app.indexOf(marker);
  assert.ok(start >= 0, 'function exists: '+name);
  const brace = app.indexOf('{', start);
  const end = matchingEnd(app, brace, '{', '}');
  return app.slice(start, end);
}
function collectAppendedMilestones(events) {
  let cursor = 0;
  while ((cursor = app.indexOf('HISTORICAL_MILESTONES.push(', cursor)) >= 0) {
    const open = app.indexOf('(', cursor);
    const end = matchingEnd(app, open, '(', ')');
    Function('HISTORICAL_MILESTONES', app.slice(cursor, end))(events);
    cursor = end;
  }
  return events;
}
const finiteClamp = (value, min, max) => Math.max(min, Math.min(max, Number.isFinite(Number(value)) ? Number(value) : min));

test('every historical macro milestone has complete cross-asset transmission after all appended events', () => {
  const events = collectAppendedMilestones(extractArray('const HISTORICAL_MILESTONES='));
  const normalize = new Function(
    'financeClamp',
    extractFunction('historicalCrossAssetFallback')+'\n'+
    extractFunction('ensureHistoricalCrossAssetCoverage')+'\n'+
    extractFunction('dedupeHistoricalMilestones')+
    '\nreturn {ensureHistoricalCrossAssetCoverage,dedupeHistoricalMilestones};'
  )(finiteClamp);
  const dedupe = normalize.dedupeHistoricalMilestones(events);
  const audit = normalize.ensureHistoricalCrossAssetCoverage(events, []);
  assert.equal(dedupe.removed, 2, 'the two duplicated historical headlines are collapsed');
  assert.equal(events.length, 182);
  assert.equal(audit.total, 182);
  for (const event of events) {
    assert.ok(event.date && event.title, JSON.stringify(event));
    assert.ok(Number.isFinite(Number(event.market)), event.title+' has a broad-market shock');
    assert.ok(event.sectors && Object.keys(event.sectors).length, event.title+' has sector transmission');
    assert.ok(Number.isFinite(Number(event.crossAsset.vixPoints)), event.title+' has a VIX response');
    assert.ok(Number.isFinite(Number(event.crossAsset.halfLifeDays)), event.title+' has a decay horizon');
    for (const maturity of ['3M','1Y','2Y','5Y','10Y']) {
      assert.ok(Number.isFinite(Number(event.crossAsset.yieldsBps[maturity])), event.title+' missing '+maturity+' yield response');
    }
  }
  assert.ok(audit.completedByFallback > 0, 'missing presets are supplied by the bounded fallback');
  assert.ok(app.indexOf('HISTORICAL_MILESTONE_DEDUPE_AUDIT') > app.lastIndexOf('HISTORICAL_MILESTONES.push('),
    'normalization executes after every static append');
});

test('company milestones without a directional move declare why and support two-sided strategic repricing', () => {
  const events = extractArray('HISTORICAL_COMPANY_MILESTONES=[');
  const noMove = events.filter(event => !Number(event.move));
  const allowed = new Set(['administrative','already-priced','two-sided']);
  assert.equal(noMove.length, 8);
  assert.ok(noMove.every(event => allowed.has(event.reactionMode)), JSON.stringify(noMove.filter(event => !allowed.has(event.reactionMode))));
  assert.equal(noMove.filter(event => event.reactionMode === 'two-sided').length, 2);
  assert.match(extractFunction('applyHistoricalCompanyMilestone'), /event\.reactionMode==='two-sided'/);
  assert.match(extractFunction('applyHistoricalCompanyMilestone'), /'中性消息'/);
});

test('monthly historical market and sector backdrops feed the daily market drift', () => {
  assert.match(app, /monthlyBias=\(Number\(backdrop\.marketBias\)/);
  assert.match(app, /monthlySectorBias=\(Number\(backdrop\.sectorBias&&backdrop\.sectorBias\[sector\]\)/);
  assert.match(app, /function applyHistoricalDailyMacro\(\)/);
});
