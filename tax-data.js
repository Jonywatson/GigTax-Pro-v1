// Tax year 2026 figures. Update this file (and the tests) every year.
//
// Sources, retrieved November 2026:
//   Federal: IRS IR-2025-103 / Rev. Proc. 2025-32; Tax Foundation "2026 Tax Brackets"
//   States:  Tax Foundation "State Individual Income Tax Rates and Brackets, 2026"
//            (data as of January 1, 2026; later law changes are NOT reflected)
//   Mileage: IRS Notice 2026-10 and Announcement 2026-11
//   SS wage base: SSA, 2026
(function (root) {
  'use strict';

  // Brackets are [rate %, applies to taxable income over this amount].
  const FEDERAL = {
    standardDeduction: { single: 16100, mfj: 32200, hoh: 24150 },
    brackets: {
      single: [[10, 0], [12, 12400], [22, 50400], [24, 105700], [32, 201775], [35, 256225], [37, 640600]],
      mfj: [[10, 0], [12, 24800], [22, 100800], [24, 211400], [32, 403550], [35, 512450], [37, 768700]],
      hoh: [[10, 0], [12, 17700], [22, 67450], [24, 105700], [32, 201750], [35, 256200], [37, 640600]]
    },
    ssWageBase: 184500,
    addlMedicareThreshold: { single: 200000, mfj: 250000, hoh: 200000 },
    // Published sources differ by $25 on the single threshold (201,750 vs 201,775).
    qbiThreshold: { single: 201750, mfj: 403500, hoh: 201750 },
    qbiPhaseRange: { single: 75000, mfj: 150000, hoh: 75000 },
    tipsCap: 25000,
    overtimeCap: { single: 12500, mfj: 25000, hoh: 12500 },
    tipsOvertimePhaseoutStart: { single: 150000, mfj: 300000, hoh: 150000 }
  };

  // Business standard mileage rate changed mid-year.
  const MILEAGE_RATES = [
    { from: '2026-01-01', to: '2026-06-30', rate: 0.725 },
    { from: '2026-07-01', to: '2026-12-31', rate: 0.76 }
  ];

  const ESTIMATED_DUE_DATES = [
    { label: 'Q1', due: '2026-04-15' },
    { label: 'Q2', due: '2026-06-15' },
    { label: 'Q3', due: '2026-09-15' },
    { label: 'Q4', due: '2027-01-15' }
  ];

  // s / m: single and joint brackets. sd: [single, joint] standard deduction.
  // ex: [single, joint] personal exemption. dep: per dependent.
  // exCredit / depCredit / sdCredit: the amount reduces tax instead of income.
  const flat = (rate, over) => [[rate, over || 0]];
  function st(name, s, m, extra) {
    return Object.assign({ name, s, m: m || s, sd: [0, 0], ex: [0, 0], dep: 0, notes: [] }, extra);
  }
  const NONE = (name) => st(name, [], [], { noTax: true });
  const LOCAL = 'Local income taxes are not included. Enter your local rate if you have one.';

  const STATES = {
    AL: st('Alabama', [[2, 0], [4, 500], [5, 3000]], [[2, 0], [4, 1000], [5, 6000]],
      { sd: [3000, 8500], ex: [1500, 3000], dep: 1000, notes: ['The deduction for federal tax paid is not applied.', LOCAL] }),
    AK: NONE('Alaska'),
    AZ: st('Arizona', flat(2.5), null, { sd: [8350, 16700], dep: 100, depCredit: true }),
    AR: st('Arkansas', [[2, 0], [3.9, 4600]], null,
      { sd: [2470, 4940], ex: [29, 58], dep: 29, exCredit: true, depCredit: true, notes: ['The separate low-income tax table is not applied.'] }),
    CA: st('California',
      [[1, 0], [2, 11079], [4, 26264], [6, 41452], [8, 57542], [9.3, 72724], [10.3, 371479], [11.3, 445771], [12.3, 742953], [13.3, 1000000]],
      [[1, 0], [2, 22158], [4, 52528], [6, 82904], [8, 115084], [9.3, 145448], [10.3, 742958], [11.3, 891542], [12.3, 1000000], [13.3, 1485906]],
      { sd: [5540, 11080], ex: [153, 306], dep: 153, exCredit: true, depCredit: true, notes: ['Uses some 2025 inflation figures. High-income credit phase-outs are not applied.'] }),
    CO: st('Colorado', flat(4.4), null, { sd: [16100, 32200] }),
    CT: st('Connecticut',
      [[2, 0], [4.5, 10000], [5.5, 50000], [6, 100000], [6.5, 200000], [6.9, 250000], [6.99, 500000]],
      [[2, 0], [4.5, 20000], [5.5, 100000], [6, 200000], [6.5, 400000], [6.9, 500000], [6.99, 1000000]],
      { ex: [15000, 24000], notes: ['Personal tax credits, bracket phase-outs and recapture are not applied.'] }),
    DE: st('Delaware', [[2.2, 2000], [3.9, 5000], [4.8, 10000], [5.2, 20000], [5.55, 25000], [6.6, 60000]], null,
      { sd: [3250, 6500], ex: [110, 220], dep: 110, exCredit: true, depCredit: true, notes: [LOCAL] }),
    DC: st('District of Columbia', [[4, 0], [6, 10000], [6.5, 40000], [8.5, 60000], [9.25, 250000], [9.75, 500000], [10.75, 1000000]], null,
      { sd: [16100, 32200], notes: ['Business franchise taxes on self-employment are not considered.'] }),
    FL: NONE('Florida'),
    GA: st('Georgia', flat(5.19), null, { sd: [12000, 24000], dep: 4000, notes: ['Check for rate changes enacted after January 2026.'] }),
    HI: st('Hawaii',
      [[1.4, 0], [3.2, 9600], [5.5, 14400], [6.4, 19200], [6.8, 24000], [7.2, 36000], [7.6, 48000], [7.9, 125000], [8.25, 175000], [9, 225000], [10, 275000], [11, 325000]],
      [[1.4, 0], [3.2, 19200], [5.5, 28800], [6.4, 38400], [6.8, 48000], [7.2, 72000], [7.6, 96000], [7.9, 250000], [8.25, 350000], [9, 450000], [10, 550000], [11, 650000]],
      { sd: [4400, 8800], ex: [1144, 2288], dep: 1144, notes: ['General excise tax on business income is not included.'] }),
    ID: st('Idaho', flat(5.3, 4811), flat(5.3, 9622), { sd: [16100, 32200] }),
    IL: st('Illinois', flat(4.95), null, { ex: [2925, 5850], dep: 2925 }),
    IN: st('Indiana', flat(2.95), null, { ex: [1000, 2000], dep: 2500, notes: [LOCAL] }),
    IA: st('Iowa', flat(3.8), null, { sd: [16100, 32200], ex: [40, 80], dep: 40, exCredit: true, depCredit: true, notes: [LOCAL] }),
    KS: st('Kansas', [[5.2, 0], [5.58, 23000]], [[5.2, 0], [5.58, 46000]], { sd: [3605, 8240], ex: [9160, 18320], dep: 2320 }),
    KY: st('Kentucky', flat(3.5), null, { sd: [3360, 3360], notes: [LOCAL] }),
    LA: st('Louisiana', flat(3), null, { sd: [12875, 25750] }),
    ME: st('Maine', [[5.8, 0], [6.75, 27399], [7.15, 64849]], [[5.8, 0], [6.75, 54849], [7.15, 129749]],
      { sd: [8350, 16700], ex: [5300, 10600], dep: 305, depCredit: true, notes: ['High-income phase-outs are not applied.'] }),
    MD: st('Maryland',
      [[2, 0], [3, 1000], [4, 2000], [4.75, 3000], [5, 100000], [5.25, 125000], [5.5, 150000], [5.75, 250000], [6.25, 500000], [6.5, 1000000]],
      [[2, 0], [3, 1000], [4, 2000], [4.75, 3000], [5, 150000], [5.25, 175000], [5.5, 225000], [5.75, 300000], [6.25, 600000], [6.5, 1200000]],
      { sd: [3350, 6700], ex: [3200, 6400], dep: 3200, notes: ['County income tax is significant here. Enter your county rate as the local rate.'] }),
    MA: st('Massachusetts', [[5, 0], [9, 1083150]], null, { ex: [4400, 8800], dep: 1000 }),
    MI: st('Michigan', flat(4.25), null, { ex: [5900, 11800], dep: 5900, notes: [LOCAL] }),
    MN: st('Minnesota', [[5.35, 0], [6.8, 33310], [7.85, 109430], [9.85, 203150]], [[5.35, 0], [6.8, 48700], [7.85, 193480], [9.85, 337930]],
      { sd: [15300, 30600], dep: 5300, notes: ['High-income deduction reduction is not applied.'] }),
    MS: st('Mississippi', flat(4, 10000), null, { sd: [2300, 4600], ex: [6000, 12000], dep: 1500 }),
    MO: st('Missouri', [[2, 1348], [2.5, 2696], [3, 4044], [3.5, 5392], [4, 6740], [4.5, 8088], [4.7, 9436]], null,
      { sd: [16100, 32200], notes: ['The deduction for federal tax paid is not applied.', LOCAL] }),
    MT: st('Montana', [[4.7, 0], [5.65, 47500]], [[4.7, 0], [5.65, 95000]], { sd: [16100, 32200] }),
    NE: st('Nebraska', [[2.46, 0], [3.51, 4130], [4.55, 24760]], [[2.46, 0], [3.51, 8250], [4.55, 49530]],
      { sd: [8850, 17700], ex: [176, 352], dep: 176, exCredit: true, depCredit: true }),
    NV: NONE('Nevada'),
    NH: NONE('New Hampshire'),
    NJ: st('New Jersey',
      [[1.4, 0], [1.75, 20000], [3.5, 35000], [5.53, 40000], [6.37, 75000], [8.97, 500000], [10.75, 1000000]],
      [[1.4, 0], [1.75, 20000], [2.45, 50000], [3.5, 70000], [5.53, 80000], [6.37, 150000], [8.97, 500000], [10.75, 1000000]],
      { ex: [1000, 2000], dep: 1500, grossBase: true, notes: ['Low-income filing thresholds and credits are not applied.'] }),
    NM: st('New Mexico', [[1.5, 0], [3.2, 5500], [4.3, 16500], [4.7, 33500], [4.9, 66500], [5.9, 210000]],
      [[1.5, 0], [3.2, 8000], [4.3, 25000], [4.7, 50000], [4.9, 100000], [5.9, 315000]],
      { sd: [16100, 32200], dep: 4000, notes: ['Gross receipts tax on business income is not included.'] }),
    NY: st('New York',
      [[3.9, 0], [4.4, 8500], [5.15, 11700], [5.4, 13900], [5.9, 80650], [6.85, 215400], [9.65, 1077550], [10.3, 5000000], [10.9, 25000000]],
      [[3.9, 0], [4.4, 17150], [5.15, 23600], [5.4, 27900], [5.9, 161550], [6.85, 323200], [9.65, 2155350], [10.3, 5000000], [10.9, 25000000]],
      { sd: [8000, 16050], dep: 1000, notes: ['NYC and Yonkers residents owe local tax. Enter it as the local rate.', 'High-income recapture and MCTMT are not applied.'] }),
    NC: st('North Carolina', flat(3.99), null, { sd: [12750, 25500] }),
    ND: st('North Dakota', [[1.95, 48475], [2.5, 244825]], [[1.95, 80975], [2.5, 298075]], { sd: [16100, 32200] }),
    OH: st('Ohio', flat(2.75, 26050), null,
      { ex: [2400, 4800], dep: 2400, notes: ['Ohio\'s business income deduction is not applied, so this likely overstates tax on gig profit.', LOCAL] }),
    OK: st('Oklahoma', [[2.5, 3750], [3.5, 4900], [4.5, 7200]], [[2.5, 7500], [3.5, 9800], [4.5, 14400]], { sd: [6350, 12700], ex: [1000, 2000], dep: 1000 }),
    OR: st('Oregon', [[4.75, 0], [6.75, 4550], [8.75, 11400], [9.9, 125000]], [[4.75, 0], [6.75, 9100], [8.75, 22800], [9.9, 250000]],
      { sd: [2910, 5820], ex: [256, 512], dep: 256, exCredit: true, depCredit: true, notes: ['The deduction for federal tax paid is not applied.', LOCAL] }),
    PA: st('Pennsylvania', flat(3.07), null, { grossBase: true, notes: [LOCAL] }),
    RI: st('Rhode Island', [[3.75, 0], [4.75, 82050], [5.99, 186450]], null,
      { sd: [11200, 22400], ex: [5250, 10500], dep: 5250, notes: ['High-income phase-outs are not applied.'] }),
    SC: st('South Carolina', [[0, 0], [3, 3640], [6, 18230]], null,
      { sd: [8350, 16700], dep: 4930, notes: ['The top rate was due to change during 2026. Verify with the state.'] }),
    SD: NONE('South Dakota'),
    TN: NONE('Tennessee'),
    TX: NONE('Texas'),
    UT: st('Utah', flat(4.5), null, { sd: [966, 1932], sdCredit: true, dep: 2111 }),
    VT: st('Vermont', [[3.35, 0], [6.6, 49400], [7.6, 119700], [8.75, 249700]], [[3.35, 0], [6.6, 82500], [7.6, 199450], [8.75, 304000]],
      { sd: [7650, 15300], ex: [5300, 10600], dep: 5300, notes: ['Uses some 2025 inflation figures.'] }),
    VA: st('Virginia', [[2, 0], [3, 3000], [5, 5000], [5.75, 17000]], null, { sd: [8750, 17500], ex: [930, 1860], dep: 930 }),
    WA: Object.assign(NONE('Washington'), { notes: ['No tax on wages or gig profit. Capital gains and business taxes are not included.'] }),
    WV: st('West Virginia', [[2.22, 0], [2.96, 10000], [3.33, 25000], [4.44, 40000], [4.82, 60000]], null,
      { ex: [2000, 4000], dep: 2000, notes: ['Check for rate changes enacted after January 2026.', LOCAL] }),
    WI: st('Wisconsin', [[3.5, 0], [4.4, 15110], [5.3, 51950], [7.65, 332720]], [[3.5, 0], [4.4, 20150], [5.3, 69260], [7.65, 443630]],
      { sd: [13960, 25840], ex: [700, 1400], dep: 700 }),
    WY: NONE('Wyoming')
  };

  const data = { TAX_YEAR: 2026, FEDERAL, STATES, MILEAGE_RATES, ESTIMATED_DUE_DATES };
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  else root.TaxData = data;
})(this);
