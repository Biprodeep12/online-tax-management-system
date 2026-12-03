/**
 * Exact integer-paise tax computation engine (NFR 3.3.1: avoids floating-point drift).
 * 1 INR = 100 paise.
 */

export function toPaise(rupees) {
  const num = Number(rupees || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise) {
  return Math.round(paise) / 100;
}

export function roundRupees(paise) {
  return Math.round(paise / 100);
}

/** Section 288A: round taxable income to nearest multiple of 10 rupees */
export function roundNearestTenRupees(paise) {
  const rupees = Math.round(paise / 100);
  return Math.round(rupees / 10) * 10 * 100;
}

/** Calculate percentage of integer paise using basis points (e.g., 5% = 500 bps, 4% = 400 bps) */
export function percentOfPaise(paise, rateDecimal) {
  const bps = Math.round(Number(rateDecimal) * 10000);
  return Math.round((paise * bps) / 10000);
}

/**
 * Recommends appropriate ITR Form based on income profile (FR-5.1).
 */
export function recommendItrForm(incomeEntries = [], grossTotalIncome = 0) {
  const heads = new Set(incomeEntries.map((e) => e.head));
  const hasCapitalGains = heads.has('capital_gains');
  const hasBusiness = heads.has('business');
  const houseEntries = incomeEntries.filter((e) => e.head === 'house_property');

  if (hasBusiness) {
    const isPresumptive = incomeEntries
      .filter((e) => e.head === 'business')
      .every((e) => {
        try {
          const meta = typeof e.metadata_json === 'string' ? JSON.parse(e.metadata_json) : e.metadata || {};
          return Boolean(meta.presumptive);
        } catch {
          return false;
        }
      });
    if (isPresumptive && !hasCapitalGains && grossTotalIncome <= 5000000 && houseEntries.length <= 1) {
      return {
        form: 'ITR-4 (Sugam)',
        reason: 'Presumptive business/profession income within Rs. 50 Lakh limit without capital gains.',
      };
    }
    return {
      form: 'ITR-3',
      reason: 'Income from business or profession requires ITR-3.',
    };
  }

  if (hasCapitalGains || houseEntries.length > 1 || grossTotalIncome > 5000000) {
    return {
      form: 'ITR-2',
      reason: hasCapitalGains
        ? 'Capital gains income requires ITR-2.'
        : houseEntries.length > 1
          ? 'Multiple house properties require ITR-2.'
          : 'Total income above Rs. 50 Lakh requires ITR-2.',
    };
  }

  return {
    form: 'ITR-1 (Sahaj)',
    reason: 'Resident individual with salary, up to one house property, and other sources <= Rs. 50 Lakh.',
  };
}

function computeSlabTaxPaise(taxableIncomePaise, slabs) {
  const breakdown = [];
  let totalTaxPaise = 0;

  for (const slab of slabs) {
    const minPaise = toPaise(slab.min);
    const maxPaise = slab.max === null || slab.max === undefined ? Infinity : toPaise(slab.max);
    if (taxableIncomePaise <= minPaise) {
      breakdown.push({
        range: slab.max ? `Rs. ${slab.min.toLocaleString('en-IN')} - Rs. ${slab.max.toLocaleString('en-IN')}` : `Above Rs. ${slab.min.toLocaleString('en-IN')}`,
        rate: slab.rate,
        taxableAmount: 0,
        tax: 0,
      });
      continue;
    }

    const slicePaise = Math.min(taxableIncomePaise, maxPaise) - minPaise;
    const taxPaise = slicePaise > 0 ? percentOfPaise(slicePaise, slab.rate) : 0;
    totalTaxPaise += taxPaise;

    breakdown.push({
      range: slab.max ? `Rs. ${slab.min.toLocaleString('en-IN')} - Rs. ${slab.max.toLocaleString('en-IN')}` : `Above Rs. ${slab.min.toLocaleString('en-IN')}`,
      rate: slab.rate,
      taxableAmount: fromPaise(slicePaise),
      tax: fromPaise(taxPaise),
    });
  }

  return { totalTaxPaise, breakdown };
}

function computeSurchargePaise(taxAfterRebatePaise, taxableIncomePaise, surchargeRules = []) {
  const taxableRupees = fromPaise(taxableIncomePaise);
  let rate = 0;
  for (const tier of surchargeRules) {
    const min = Number(tier.min || 0);
    const max = tier.max === null || tier.max === undefined ? Infinity : Number(tier.max);
    if (taxableRupees > min && taxableRupees <= max) {
      rate = Number(tier.rate || 0);
    }
  }
  return {
    surchargeRate: rate,
    surchargePaise: rate > 0 ? percentOfPaise(taxAfterRebatePaise, rate) : 0,
  };
}

/**
 * Computes detailed tax under a single regime rule record.
 */
export function computeForRegime({
  incomeEntries = [],
  deductionEntries = [],
  taxesPaid = [],
  rule,
  filingType = 'original',
  monthsDelayed = 0,
}) {
  const slabs = typeof rule.slabs_json === 'string' ? JSON.parse(rule.slabs_json) : rule.slabs_json;
  const deductionLimits =
    typeof rule.deduction_limits_json === 'string'
      ? JSON.parse(rule.deduction_limits_json)
      : rule.deduction_limits_json;
  const surchargeRules =
    typeof rule.surcharge_json === 'string' ? JSON.parse(rule.surcharge_json) : rule.surcharge_json;

  // Aggregate income heads in paise
  const headTotalsPaise = {
    salary: 0,
    house_property: 0,
    business: 0,
    capital_gains: 0,
    other: 0,
  };

  let tdsFromIncomePaise = 0;

  for (const item of incomeEntries) {
    const gross = toPaise(item.gross_amount);
    const exempt = item.head === 'salary' && rule.regime === 'new'
      ? 0 // New regime disallows most salary allowances like HRA/LTA
      : Math.min(gross, toPaise(item.exempt_amount));
    const net = Math.max(0, gross - exempt);
    if (headTotalsPaise[item.head] !== undefined) {
      headTotalsPaise[item.head] += net;
    }
    tdsFromIncomePaise += toPaise(item.tds_deducted);
  }

  // Apply Standard Deduction on Salary (capped by salary income)
  const standardDeductionCapPaise = toPaise(rule.standard_deduction || 0);
  const standardDeductionPaise = Math.min(headTotalsPaise.salary, standardDeductionCapPaise);
  const netSalaryAfterStdPaise = Math.max(0, headTotalsPaise.salary - standardDeductionPaise);

  const grossTotalIncomePaise =
    headTotalsPaise.salary +
    headTotalsPaise.house_property +
    headTotalsPaise.business +
    headTotalsPaise.capital_gains +
    headTotalsPaise.other;

  const grossAfterStdPaise =
    netSalaryAfterStdPaise +
    headTotalsPaise.house_property +
    headTotalsPaise.business +
    headTotalsPaise.capital_gains +
    headTotalsPaise.other;

  // Chapter VI-A & House Loan Deductions
  let chapter6ADeductionsPaise = 0;
  const deductionBreakdown = [];

  if (rule.regime === 'old') {
    const grouped = {};
    for (const d of deductionEntries) {
      const sec = d.section;
      grouped[sec] = (grouped[sec] || 0) + toPaise(d.claimed_amount);
    }

    for (const [section, claimedPaise] of Object.entries(grouped)) {
      const capRupees = deductionLimits[section];
      const capPaise = capRupees !== undefined && capRupees !== null ? toPaise(capRupees) : Infinity;
      const eligiblePaise = Math.min(claimedPaise, capPaise);
      chapter6ADeductionsPaise += eligiblePaise;
      deductionBreakdown.push({
        section,
        claimed: fromPaise(claimedPaise),
        limit: capRupees ?? null,
        eligible: fromPaise(eligiblePaise),
      });
    }
  } else {
    // New regime only allows employer NPS 80CCD(2) if present in limits
    for (const d of deductionEntries) {
      if (deductionLimits[d.section]) {
        const capPaise = toPaise(deductionLimits[d.section]);
        const claimedPaise = toPaise(d.claimed_amount);
        const eligiblePaise = Math.min(claimedPaise, capPaise);
        chapter6ADeductionsPaise += eligiblePaise;
        deductionBreakdown.push({
          section: d.section,
          claimed: fromPaise(claimedPaise),
          limit: deductionLimits[d.section],
          eligible: fromPaise(eligiblePaise),
        });
      }
    }
  }

  const totalDeductionsPaise = standardDeductionPaise + chapter6ADeductionsPaise;
  const rawTaxablePaise = Math.max(0, grossAfterStdPaise - chapter6ADeductionsPaise);
  const netTaxableIncomePaise = roundNearestTenRupees(rawTaxablePaise);

  const { totalTaxPaise: slabTaxPaise, breakdown: slabBreakdown } = computeSlabTaxPaise(
    netTaxableIncomePaise,
    slabs
  );

  // Section 87A Rebate
  const rebateLimitPaise = toPaise(rule.rebate_limit || 0);
  const rebateMaxPaise = toPaise(rule.rebate_max || 0);
  let rebate87APaise = 0;
  if (netTaxableIncomePaise <= rebateLimitPaise) {
    rebate87APaise = Math.min(slabTaxPaise, rebateMaxPaise);
  }

  const taxAfterRebatePaise = Math.max(0, slabTaxPaise - rebate87APaise);

  // Surcharge
  const { surchargeRate, surchargePaise } = computeSurchargePaise(
    taxAfterRebatePaise,
    netTaxableIncomePaise,
    surchargeRules
  );

  // Health & Education Cess (4%)
  const taxPlusSurchargePaise = taxAfterRebatePaise + surchargePaise;
  const cessPaise = percentOfPaise(taxPlusSurchargePaise, rule.cess_rate ?? 0.04);

  const totalTaxLiabilityPaise = Math.round((taxPlusSurchargePaise + cessPaise) / 100) * 100;

  // Payments already made
  let paymentsTablePaise = 0;
  const paymentBreakdown = { tds: tdsFromIncomePaise, tcs: 0, advance_tax: 0, self_assessment: 0 };
  for (const p of taxesPaid) {
    if (p.status !== 'SUCCESS') continue;
    const amtPaise = toPaise(p.amount);
    paymentsTablePaise += amtPaise;
    if (paymentBreakdown[p.payment_type] !== undefined) {
      paymentBreakdown[p.payment_type] += amtPaise;
    }
  }
  const totalTaxesPaidPaise = tdsFromIncomePaise + paymentsTablePaise;

  // Section 234F Late Fee & 234A Interest (when filing_type === 'belated')
  let lateFee234FPaise = 0;
  let interest234APaise = 0;
  if (filingType === 'belated' && grossTotalIncomePaise > toPaise(250000)) {
    lateFee234FPaise =
      netTaxableIncomePaise <= toPaise(500000)
        ? toPaise(Math.min(1000, rule.late_fee_234f ?? 5000))
        : toPaise(rule.late_fee_234f ?? 5000);
    const unpaidPrincipalPaise = Math.max(0, totalTaxLiabilityPaise - totalTaxesPaidPaise);
    if (unpaidPrincipalPaise > 0 && monthsDelayed > 0) {
      // 1% per month simple interest u/s 234A
      interest234APaise = percentOfPaise(unpaidPrincipalPaise, 0.01 * monthsDelayed);
    }
  }

  const grandTotalLiabilityPaise = totalTaxLiabilityPaise + lateFee234FPaise + interest234APaise;
  const netBalancePaise = grandTotalLiabilityPaise - totalTaxesPaidPaise;

  return {
    regime: rule.regime,
    assessmentYear: rule.assessment_year,
    financialYear: rule.financial_year,
    heads: {
      salary: fromPaise(headTotalsPaise.salary),
      house_property: fromPaise(headTotalsPaise.house_property),
      business: fromPaise(headTotalsPaise.business),
      capital_gains: fromPaise(headTotalsPaise.capital_gains),
      other: fromPaise(headTotalsPaise.other),
    },
    grossTotalIncome: fromPaise(grossTotalIncomePaise),
    standardDeduction: fromPaise(standardDeductionPaise),
    chapter6ADeductions: fromPaise(chapter6ADeductionsPaise),
    totalDeductions: fromPaise(totalDeductionsPaise),
    deductionBreakdown,
    netTaxableIncome: fromPaise(netTaxableIncomePaise),
    slabTax: fromPaise(slabTaxPaise),
    slabBreakdown,
    rebate87A: fromPaise(rebate87APaise),
    taxAfterRebate: fromPaise(taxAfterRebatePaise),
    surchargeRate,
    surcharge: fromPaise(surchargePaise),
    cessRate: rule.cess_rate ?? 0.04,
    cess: fromPaise(cessPaise),
    baseTaxLiability: fromPaise(totalTaxLiabilityPaise),
    lateFee234F: fromPaise(lateFee234FPaise),
    interest234A: fromPaise(interest234APaise),
    totalTaxLiability: fromPaise(grandTotalLiabilityPaise),
    taxesPaidBreakdown: {
      tds: fromPaise(paymentBreakdown.tds),
      tcs: fromPaise(paymentBreakdown.tcs),
      advance_tax: fromPaise(paymentBreakdown.advance_tax),
      self_assessment: fromPaise(paymentBreakdown.self_assessment),
    },
    totalTaxesPaid: fromPaise(totalTaxesPaidPaise),
    netTaxPayable: netBalancePaise > 0 ? fromPaise(netBalancePaise) : 0,
    refundDue: netBalancePaise < 0 ? fromPaise(Math.abs(netBalancePaise)) : 0,
  };
}

/**
 * Compares New vs Old regime and recommends the optimal one (FR-4.3).
 */
export function compareRegimes({
  incomeEntries = [],
  deductionEntries = [],
  taxesPaid = [],
  newRule,
  oldRule,
  filingType = 'original',
  monthsDelayed = 0,
}) {
  const newRegime = computeForRegime({
    incomeEntries,
    deductionEntries,
    taxesPaid,
    rule: newRule,
    filingType,
    monthsDelayed,
  });

  const oldRegime = computeForRegime({
    incomeEntries,
    deductionEntries,
    taxesPaid,
    rule: oldRule,
    filingType,
    monthsDelayed,
  });

  const recommendedRegime =
    newRegime.totalTaxLiability <= oldRegime.totalTaxLiability ? 'new' : 'old';
  const savings = Math.abs(
    roundRupees(toPaise(newRegime.totalTaxLiability) - toPaise(oldRegime.totalTaxLiability))
  );

  const itrRecommendation = recommendItrForm(
    incomeEntries,
    Math.max(newRegime.grossTotalIncome, oldRegime.grossTotalIncome)
  );

  return {
    recommendedRegime,
    savings,
    itrRecommendation,
    newRegime,
    oldRegime,
  };
}
