const test = require('node:test');
const assert = require('node:assert');
const D = require('../tax-data.js');
const T = require('../tax-engine.js');

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.01, `expected ${expected}, got ${actual}`);

test('all 50 states and DC have ascending brackets', () => {
  assert.strictEqual(Object.keys(D.STATES).length, 51);
  for (const [code, s] of Object.entries(D.STATES)) {
    for (const brackets of [s.s, s.m]) {
      assert.ok(s.noTax || brackets.length, code);
      brackets.forEach((b, i) => assert.ok(i === 0 || b[1] > brackets[i - 1][1], code));
    }
  }
});

test('every state and status gives a finite, non-negative result', () => {
  for (const state of Object.keys(D.STATES)) {
    for (const status of ['single', 'mfj', 'hoh']) {
      for (const netProfit of [-5000, 0, 3000, 90000, 800000]) {
        const e = T.estimate({ state, status, netProfit, w2Wages: 40000, dependents: 2 });
        assert.ok(Number.isFinite(e.state.total) && e.state.total >= 0, `${state} ${status} ${netProfit}`);
        assert.ok(Number.isFinite(e.federal.total) && e.federal.total >= 0);
      }
    }
  }
});

test('small gig-only income owes only self-employment tax', () => {
  const e = T.estimate({ status: 'single', state: 'NY', netProfit: 1310.88 });
  near(e.federal.incomeTax, 0);
  near(e.state.total, 0);
  near(e.total, 185.22);
});

test('W-2 wages push gig profit into higher brackets', () => {
  const e = T.estimate({ status: 'single', state: 'NY', w2Wages: 60000, netProfit: 10000 });
  near(e.federal.seTax, 1412.96);
  near(e.federal.qbiDeduction, 1858.70);
  near(e.federal.incomeTax, 6005.66);
  near(e.state.stateTax, 3144.85);
  assert.ok(e.gigShare > e.federal.seTax);
});

test('no self-employment tax under $400 of net earnings', () => {
  assert.strictEqual(T.selfEmploymentTax(433, 0, 0, 'single').total, 0);
  assert.ok(T.selfEmploymentTax(434, 0, 0, 'single').total > 0);
});

test('W-2 pay counts against the Social Security wage base', () => {
  near(T.selfEmploymentTax(20000, 180000, 180000, 'single').total, 1093.63);
});

test('flat state, gross-base state and no-tax state', () => {
  const base = { status: 'single', w2Wages: 50000, netProfit: 10000 };
  near(T.estimate({ ...base, state: 'PA' }).state.total, 1842);
  near(T.estimate({ ...base, state: 'TX' }).state.total, 0);
  near(T.estimate({ ...base, state: 'TX', localRate: 1 }).state.total, T.federal(base).agi * 0.01);
});

test('withholding and payments reduce what to set aside, without netting refunds', () => {
  const input = { status: 'single', state: 'NY', w2Wages: 60000, netProfit: 10000 };
  const e = T.estimate({ ...input, fedWithheld: 100000 });
  assert.ok(e.fedBalance < 0);
  near(e.setAside, e.stateBalance);
});

test('safe harbor uses the smaller of current and prior year', () => {
  const input = { status: 'single', w2Wages: 60000, netProfit: 10000 };
  near(T.estimate({ ...input, priorYearTax: 5000 }).safeHarbor, 5000);
  near(T.estimate({ ...input, priorYearTax: 5000, priorAgiOver150k: true }).safeHarbor, 5500);
});

test('tips deduction is limited by gig profit and phases out', () => {
  near(T.federal({ status: 'single', netProfit: 0, gigTips: 500 }).tipsDeduction, 0);
  near(T.federal({ status: 'single', w2Tips: 30000, w2Wages: 60000 }).tipsDeduction, 25000);
  near(T.federal({ status: 'single', w2Tips: 10000, w2Wages: 170000 }).tipsDeduction, 8000);
});

test('mileage rate changes on July 1', () => {
  assert.strictEqual(T.mileageRate('2026-06-30'), 0.725);
  assert.strictEqual(T.mileageRate('2026-07-01'), 0.76);
  assert.strictEqual(T.mileageRate('2025-12-31'), null);
});

test('summary applies vehicle method, phone share and tax year', () => {
  const records = [
    { type: 'income', date: '2026-02-01', amount: 1000, isTip: true },
    { type: 'income', date: '2025-02-01', amount: 999 },
    { type: 'trip', date: '2026-06-30', miles: 100 },
    { type: 'trip', date: '2026-07-01', miles: 100 },
    { type: 'expense', date: '2026-03-01', amount: 100, category: 'gas' },
    { type: 'expense', date: '2026-03-01', amount: 100, category: 'phone' },
    { type: 'expense', date: '2026-03-01', amount: 19, category: 'toll' }
  ];
  const standard = T.summarize(records, {});
  near(standard.income, 1000);
  near(standard.tips, 1000);
  near(standard.mileageDeduction, 148.5);
  near(standard.expensesDeductible, 69);
  assert.strictEqual(standard.otherYearCount, 1);

  const actual = T.summarize(records, { vehicleMethod: 'actual', businessUsePct: 60, phonePct: 50 });
  near(actual.mileageDeduction, 0);
  near(actual.expensesDeductible, 129);
});
