'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'prototype', 'equity-options-host-ui.js'),
  'utf8'
);

test('detached option detail overlay resolves its controls inside the overlay', () => {
  assert.match(source, /const pageQuery=selector=>detailOverlay\?detailOverlay\.querySelector\(selector\):null;/);
  assert.match(source, /pageQuery\('\[data-eo-page-action="close"\]'\)/);
  assert.match(source, /pageQuery\('\[data-eo-page-action="buy"\]'\)/);
  assert.doesNotMatch(source, /container\.querySelector\('\[data-eo-page-action=/);
});

test('the option chain keeps its inline contract detail panel visible', () => {
  assert.doesNotMatch(source, /\.eo-layout>div:last-child\{display:none!important\}/);
  assert.doesNotMatch(source, /\.eo-layout\{grid-template-columns:minmax\(0,1fr\)!important\}/);
});


test('options UI module initializes without requiring a browser DOM', () => {
  const sandbox = { module: { exports: {} }, console };
  vm.runInNewContext(source, sandbox);
  assert.equal(typeof sandbox.module.exports.mount, 'function');
});
