'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { build } = require('../monthly-import.js');

let n = 0;
const id = () => 'id' + ++n;

test('one month becomes income, tips, trip and fee records on the last day', () => {
  const r = build('month,source,earnings,tips,miles,fees\n2026-02,Uber,"$1,200.50",80,310.4,45.25\n', [], id);
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.records.length, 4);
  assert.ok(r.records.every((x) => x.date === '2026-02-28'));
  const byType = (t, tip) => r.records.find((x) => x.type === t && Boolean(x.isTip) === tip);
  assert.strictEqual(byType('income', false).amount, 1200.5);
  assert.strictEqual(byType('income', true).amount, 80);
  assert.strictEqual(byType('trip', false).miles, 310.4);
  assert.strictEqual(byType('expense', false).category, 'fees');
});

test('leap-year February and 31-day months', () => {
  const r = build('month,source,earnings\n2028-02,Uber,10\n2026-12,Uber,10\n', [], id);
  assert.deepStrictEqual(r.records.map((x) => x.date), ['2028-02-29', '2026-12-31']);
});

test('skips months already imported, and reports duplicates inside the file', () => {
  const first = build('month,source,earnings\n2026-01,Uber,100\n', [], id);
  const again = build('month,source,earnings\n2026-01,Uber,100\n2026-03,Uber,50\n', first.records, id);
  assert.deepStrictEqual(again.skipped, ['2026-01 Uber']);
  assert.strictEqual(again.records.length, 1);
  const dup = build('month,source,earnings\n2026-01,Uber,1\n2026-01,uber,2\n', [], id);
  assert.match(dup.errors[0], /twice/);
});

test('bad rows are rejected with a line number and nothing is partially trusted', () => {
  const r = build('month,source,earnings,miles\n2026-13,Uber,5,1\n2026-01,Bolt,5,1\n2026-02,Uber,abc,1\n2026-03,Uber,5,-4\n', [], id);
  assert.strictEqual(r.errors.length, 4);
  assert.match(r.errors[0], /Line 2/);
});

test('missing columns and empty files', () => {
  assert.ok(build('', [], id).errors.length);
  assert.match(build('source,earnings\nUber,5\n', [], id).errors[0], /month/);
});

test('rows of all zeros are ignored, columns may be in any order, BOM and CRLF are fine', () => {
  const r = build('\uFEFFSource,Month,Miles\r\nUber,2026-08,0\r\nUber,2026-09,120\r\n', [], id);
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.records.length, 1);
  assert.strictEqual(r.records[0].date, '2026-09-30');
});

test('an Excel workbook gets a clear message', () => {
  const r = build('PK\x03\x04\x14\x00junk', [], id);
  assert.match(r.errors[0], /Excel workbook/);
});
