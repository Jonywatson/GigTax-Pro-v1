// Pure tax calculations: no DOM, no storage. Every screen and export uses these.
(function (root) {
  'use strict';
  const D = (typeof module !== 'undefined' && module.exports) ? require('./tax-data.js') : root.TaxData;
  const F = D.FEDERAL;

  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const pos = (v) => Math.max(0, num(v));
  const cents = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

  const VEHICLE_CATEGORIES = ['gas', 'repair', 'carwash', 'insurance'];

  function bracketTax(brackets, income) {
    let tax = 0;
    for (let i = 0; i < brackets.length; i++) {
      const [rate, over] = brackets[i];
      const top = i + 1 < brackets.length ? brackets[i + 1][1] : Infinity;
      if (income > over) tax += (Math.min(income, top) - over) * rate / 100;
    }
    return tax;
  }

  function mileageRate(date) {
    const hit = D.MILEAGE_RATES.find((r) => date >= r.from && date <= r.to);
    return hit ? hit.rate : null;
  }

  // Turns dated records into the totals for the tax year.
  function summarize(records, settings) {
    const s = Object.assign({ vehicleMethod: 'standard', businessUsePct: 100, phonePct: 50 }, settings);
    const year = String(D.TAX_YEAR);
    const out = { income: 0, tips: 0, miles: 0, mileageDeduction: 0, expensesPaid: 0, expensesDeductible: 0, excludedVehicle: 0, otherYearCount: 0 };
    for (const r of records) {
      if (!String(r.date).startsWith(year)) { if (r.type !== 'payment') out.otherYearCount++; continue; }
      if (r.type === 'income') {
        out.income += pos(r.amount);
        if (r.isTip) out.tips += pos(r.amount);
      } else if (r.type === 'trip') {
        out.miles += pos(r.miles);
        if (s.vehicleMethod === 'standard') out.mileageDeduction += pos(r.miles) * mileageRate(r.date);
      } else if (r.type === 'expense') {
        out.expensesPaid += pos(r.amount);
        out.expensesDeductible += deductibleAmount(r, s);
        if (s.vehicleMethod === 'standard' && VEHICLE_CATEGORIES.includes(r.category)) out.excludedVehicle += pos(r.amount);
      }
    }
    for (const k of Object.keys(out)) out[k] = cents(out[k]);
    return out;
  }

  function deductibleAmount(r, settings) {
    const amount = pos(r.amount);
    if (VEHICLE_CATEGORIES.includes(r.category)) {
      // The standard mileage rate already covers these.
      return settings.vehicleMethod === 'standard' ? 0 : amount * Math.min(100, pos(settings.businessUsePct)) / 100;
    }
    if (r.category === 'phone') return amount * Math.min(100, pos(settings.phonePct)) / 100;
    return amount;
  }

  function selfEmploymentTax(netProfit, ssWages, wages, status) {
    const base = pos(netProfit) * 0.9235;
    if (base < 400) return { base, socialSecurity: 0, medicare: 0, total: 0, additionalMedicare: additionalMedicare(wages, 0, status) };
    const socialSecurity = Math.min(base, Math.max(0, F.ssWageBase - pos(ssWages))) * 0.124;
    const medicare = base * 0.029;
    return { base, socialSecurity, medicare, total: socialSecurity + medicare, additionalMedicare: additionalMedicare(wages, base, status) };
  }

  function additionalMedicare(wages, seBase, status) {
    return pos(pos(wages) + seBase - F.addlMedicareThreshold[status]) * 0.009;
  }

  function federal(input) {
    const status = F.brackets[input.status] ? input.status : 'single';
    const wages = pos(input.w2Wages);
    const ssWages = input.w2SsWages === '' || input.w2SsWages == null ? wages : pos(input.w2SsWages);
    const netProfit = num(input.netProfit);
    const se = selfEmploymentTax(netProfit, ssWages, wages, status);
    const halfSE = se.total / 2;
    const agi = wages + pos(input.otherIncome) + netProfit - halfSE;
    const standardDeduction = F.standardDeduction[status];

    const phaseout = Math.floor(pos(agi - F.tipsOvertimePhaseoutStart[status]) / 1000) * 100;
    const gigTips = Math.min(pos(input.gigTips), pos(netProfit - halfSE));
    const tipsDeduction = pos(Math.min(F.tipsCap, gigTips + pos(input.w2Tips)) - phaseout);
    const overtimeDeduction = pos(Math.min(F.overtimeCap[status], pos(input.overtimePremium)) - phaseout);

    const beforeQbi = pos(agi - standardDeduction - tipsDeduction - overtimeDeduction);
    const qbi = pos(netProfit - halfSE);
    let qbiDeduction = Math.min(qbi * 0.2, beforeQbi * 0.2);
    const over = pos(beforeQbi - F.qbiThreshold[status]);
    if (over > 0) qbiDeduction *= pos(1 - over / F.qbiPhaseRange[status]);
    if (qbi >= 1000) qbiDeduction = Math.max(qbiDeduction, Math.min(400, beforeQbi));

    const taxableIncome = pos(beforeQbi - qbiDeduction);
    const incomeTax = bracketTax(F.brackets[status], taxableIncome);
    return {
      status, agi, halfSE, standardDeduction, tipsDeduction, overtimeDeduction, qbiDeduction, taxableIncome, incomeTax,
      seTax: se.total, additionalMedicare: se.additionalMedicare,
      total: incomeTax + se.total + se.additionalMedicare
    };
  }

  function stateTax(input, fed) {
    const code = input.state;
    const state = D.STATES[code];
    if (!state) return { total: 0, stateTax: 0, localTax: 0, taxableIncome: 0, notes: [] };
    const joint = fed.status === 'mfj';
    const i = joint ? 1 : 0;
    const dependents = Math.floor(pos(input.dependents));
    const notes = state.notes.slice();
    if (fed.status === 'hoh' && !state.noTax) notes.push('Head of household uses single-filer state brackets here.');

    // PA and NJ tax gross wages plus net profit, with no half-SE-tax deduction.
    const income = state.grossBase
      ? pos(input.w2Wages) + pos(input.otherIncome) + pos(input.netProfit)
      : pos(fed.agi);

    let sd = state.sd[i];
    let ex = state.ex[i];
    let depAmount = state.dep * dependents;

    if (code === 'AL') {
      const steps = Math.ceil(pos(income - (joint ? 25999 : 25499)) / 500);
      sd = Math.max(joint ? 5000 : 2500, sd - steps * (joint ? 175 : 25));
      depAmount = dependents * (income <= 50000 ? 1000 : income <= 100000 ? 500 : 300);
    }
    if (code === 'WI') {
      const start = joint ? 29039 : 20119;
      const end = joint ? 159690 : 136453;
      sd *= Math.min(1, pos((end - income) / (end - start)));
    }
    if (code === 'CT') ex = pos(ex - Math.ceil(pos(income - (joint ? 48000 : 30000)) / 1000) * 1000);
    if (code === 'IL' && income > (joint ? 500000 : 250000)) { ex = 0; depAmount = 0; }
    if (code === 'OH') {
      const each = income <= 40000 ? 2400 : income <= 80000 ? 2150 : income <= 500000 ? 1900 : 0;
      ex = each * (joint ? 2 : 1);
      depAmount = each * dependents;
    }
    if (code === 'OR' && income > (joint ? 200000 : 100000)) { ex = 0; depAmount = 0; }
    if (code === 'MD') {
      const start = joint ? 150000 : 100000;
      const keep = Math.min(1, pos((start + 50000 - income) / 50000));
      ex *= keep; depAmount *= keep;
    }
    if (code === 'IN') depAmount = 2500 * dependents; // $1,000 + $1,500 additional
    if (code === 'NM') depAmount = 4000 * pos(dependents - 1);

    let deductions = 0;
    let credits = 0;
    if (state.sdCredit) {
      credits += pos(sd - pos(income - (joint ? 36426 : 18213)) * 0.013);
    } else deductions += sd;
    if (state.exCredit) credits += ex; else deductions += ex;
    if (state.depCredit) credits += depAmount; else deductions += depAmount;

    const taxableIncome = pos(income - deductions);
    let tax = state.noTax ? 0 : pos(bracketTax(joint ? state.m : state.s, taxableIncome) - credits);
    if (code === 'VT' && fed.agi > 150000) tax = Math.max(tax, fed.agi * 0.03);
    const localTax = taxableIncome * Math.min(10, pos(input.localRate)) / 100;
    return { stateTax: tax, localTax, total: tax + localTax, taxableIncome, notes };
  }

  function liability(input) {
    const fed = federal(input);
    const state = stateTax(input, fed);
    return { fed, state, total: fed.total + state.total };
  }

  // Full-year estimate. `gig share` is the extra tax caused by the gig work.
  function estimate(input) {
    const all = liability(input);
    const withoutGig = liability(Object.assign({}, input, { netProfit: 0, gigTips: 0 }));
    const fedBalance = all.fed.total - pos(input.fedWithheld) - pos(input.fedPaid);
    const stateBalance = all.state.total - pos(input.stateWithheld) - pos(input.statePaid);

    let safeHarbor = all.fed.total * 0.9;
    if (pos(input.priorYearTax) > 0) {
      safeHarbor = Math.min(safeHarbor, pos(input.priorYearTax) * (input.priorAgiOver150k ? 1.1 : 1));
    }
    return {
      federal: all.fed,
      state: all.state,
      total: cents(all.total),
      gigShare: cents(all.total - withoutGig.total),
      fedBalance: cents(fedBalance),
      stateBalance: cents(stateBalance),
      // A refund from one agency does not pay what is owed to the other.
      setAside: cents(pos(fedBalance) + pos(stateBalance)),
      safeHarbor: cents(safeHarbor),
      safeHarborShortfall: cents(pos(safeHarbor - pos(input.fedWithheld) - pos(input.fedPaid)))
    };
  }

  const api = { bracketTax, mileageRate, summarize, deductibleAmount, selfEmploymentTax, federal, stateTax, estimate, VEHICLE_CATEGORIES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TaxEngine = api;
})(this);
