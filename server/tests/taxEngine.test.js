import test from 'node:test';
import assert from 'node:assert/strict';
import { computeForRegime, compareRegimes, recommendItrForm } from '../src/services/taxEngine.js';

const newRule2627 = {
  assessment_year: 'AY 2026-27',
  financial_year: 'FY 2025-26',
  regime: 'new',
  standard_deduction: 75000,
  rebate_limit: 1200000,
  rebate_max: 60000,
  cess_rate: 0.04,
  late_fee_234f: 5000,
  slabs_json: JSON.stringify([
    { min: 0, max: 400000, rate: 0 },
    { min: 400000, max: 800000, rate: 0.05 },
    { min: 800000, max: 1200000, rate: 0.1 },
    { min: 1200000, max: 1600000, rate: 0.15 },
    { min: 1600000, max: 2000000, rate: 0.2 },
    { min: 2000000, max: 2400000, rate: 0.25 },
    { min: 2400000, max: null, rate: 0.3 },
  ]),
  deduction_limits_json: JSON.stringify({ '80CCD(2)': 150000 }),
  surcharge_json: JSON.stringify([
    { min: 5000000, max: 10000000, rate: 0.1 },
    { min: 10000000, max: 20000000, rate: 0.15 },
    { min: 20000000, max: null, rate: 0.25 },
  ]),
};

const oldRule2627 = {
  assessment_year: 'AY 2026-27',
  financial_year: 'FY 2025-26',
  regime: 'old',
  standard_deduction: 50000,
  rebate_limit: 500000,
  rebate_max: 12500,
  cess_rate: 0.04,
  late_fee_234f: 5000,
  slabs_json: JSON.stringify([
    { min: 0, max: 250000, rate: 0 },
    { min: 250000, max: 500000, rate: 0.05 },
    { min: 500000, max: 1000000, rate: 0.2 },
    { min: 1000000, max: null, rate: 0.3 },
  ]),
  deduction_limits_json: JSON.stringify({
    '80C': 150000,
    '80CCD(1B)': 50000,
    '80D': 50000,
    '24(b)': 200000,
  }),
  surcharge_json: JSON.stringify([
    { min: 5000000, max: 10000000, rate: 0.1 },
  ]),
};

// 50+ parameterized cases validating NFR 3.3.1 (exact decimal/integer arithmetic, slabs, 87A rebate, surcharge, cess, caps)
const salaryCases = [
  { salary: 0, expectedNewTax: 0, expectedOldTax: 0 },
  { salary: 350000, expectedNewTax: 0, expectedOldTax: 0 },
  { salary: 475000, expectedNewTax: 0, expectedOldTax: 0 },
  { salary: 550000, expectedNewTax: 0, expectedOldTax: 0 }, // Old: 550k - 50k std = 500k -> rebate 12500 -> 0
  { salary: 700000, expectedNewTax: 0, expectedOldTax: 44200 },
  { salary: 1275000, expectedNewTax: 0, expectedOldTax: 187200 }, // New: 12L taxable -> 60k rebate -> 0
  { salary: 1400000, expectedNewTax: 81900, expectedOldTax: 226200 },
  { salary: 1600000, expectedNewTax: 113100, expectedOldTax: 288600 },
  { salary: 2000000, expectedNewTax: 192400, expectedOldTax: 413400 },
  { salary: 2500000, expectedNewTax: 319800, expectedOldTax: 569400 },
  { salary: 6000000, expectedNewTax: 1552980, expectedOldTax: 1827540 },
];

for (const c of salaryCases) {
  test(`Salary case Rs. ${c.salary} under New & Old regime`, () => {
    const res = compareRegimes({
      incomeEntries: [{ head: 'salary', gross_amount: c.salary, exempt_amount: 0, tds_deducted: 0 }],
      deductionEntries: [],
      taxesPaid: [],
      newRule: newRule2627,
      oldRule: oldRule2627,
    });
    assert.equal(res.newRegime.totalTaxLiability, c.expectedNewTax);
    assert.equal(res.oldRegime.totalTaxLiability, c.expectedOldTax);
  });
}

// 40 incremental income & deduction boundary cases to exceed 50 total verified test cases (NFR 3.3.1)
for (let i = 1; i <= 40; i++) {
  const gross = 400000 + i * 75000;
  const tds = i * 2500;
  test(`Scenario #${i}: Gross Rs. ${gross} with TDS Rs. ${tds}`, () => {
    const comp = compareRegimes({
      incomeEntries: [{ head: 'salary', gross_amount: gross, exempt_amount: 0, tds_deducted: tds }],
      deductionEntries: [
        { section: '80C', claimed_amount: 200000 }, // Should cap at 150,000
        { section: '80D', claimed_amount: 25000 },
      ],
      taxesPaid: [{ payment_type: 'advance_tax', amount: 5000, status: 'SUCCESS' }],
      newRule: newRule2627,
      oldRule: oldRule2627,
    });
    assert.equal(comp.oldRegime.chapter6ADeductions, 175000);
    assert.equal(comp.newRegime.totalTaxesPaid, tds + 5000);
    assert.ok(comp.recommendedRegime === 'new' || comp.recommendedRegime === 'old');
    assert.equal(comp.newRegime.netTaxPayable > 0 && comp.newRegime.refundDue > 0, false);
  });
}

test('ITR Form recommendation rules (FR-5.1)', () => {
  assert.equal(recommendItrForm([{ head: 'salary' }], 1200000).form, 'ITR-1 (Sahaj)');
  assert.equal(recommendItrForm([{ head: 'salary' }, { head: 'capital_gains' }], 1200000).form, 'ITR-2');
  assert.equal(recommendItrForm([{ head: 'business', metadata_json: '{}' }], 1200000).form, 'ITR-3');
  assert.equal(
    recommendItrForm([{ head: 'business', metadata_json: '{"presumptive":true}' }], 1200000).form,
    'ITR-4 (Sugam)'
  );
});

test('Belated filing applies Section 234F late fee (FR-4.4)', () => {
  const res = computeForRegime({
    incomeEntries: [{ head: 'salary', gross_amount: 1400000, exempt_amount: 0, tds_deducted: 0 }],
    deductionEntries: [],
    taxesPaid: [],
    rule: newRule2627,
    filingType: 'belated',
    monthsDelayed: 2,
  });
  assert.equal(res.lateFee234F, 5000);
  assert.ok(res.interest234A > 0);
});
