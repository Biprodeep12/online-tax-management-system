import express from 'express';
import { db } from '../db/database.js';
import { authenticate } from '../middleware/auth.js';
import { compareRegimes } from '../services/taxEngine.js';
import { buildTaxComputationPdf } from '../services/pdfReport.js';

const router = express.Router();
router.use(authenticate);

export function getAssessmentRules(assessmentYear) {
  const newRule = db
    .prepare("SELECT * FROM tax_rules WHERE assessment_year = ? AND regime = 'new'")
    .get(assessmentYear);
  const oldRule = db
    .prepare("SELECT * FROM tax_rules WHERE assessment_year = ? AND regime = 'old'")
    .get(assessmentYear);
  return { newRule, oldRule };
}

export function computeUserTaxForAy(userId, assessmentYear, filingType = 'original', monthsDelayed = 0) {
  const { newRule, oldRule } = getAssessmentRules(assessmentYear);
  if (!newRule || !oldRule) {
    throw new Error(`Tax rules not configured for ${assessmentYear}.`);
  }

  const incomeEntries = db
    .prepare('SELECT * FROM income_entries WHERE user_id = ? AND assessment_year = ?')
    .all(userId, assessmentYear);
  const deductionEntries = db
    .prepare('SELECT * FROM deduction_entries WHERE user_id = ? AND assessment_year = ?')
    .all(userId, assessmentYear);
  const taxesPaid = db
    .prepare('SELECT * FROM tax_payments WHERE user_id = ? AND assessment_year = ?')
    .all(userId, assessmentYear);

  return compareRegimes({
    incomeEntries,
    deductionEntries,
    taxesPaid,
    newRule,
    oldRule,
    filingType,
    monthsDelayed,
  });
}

// Get available configured Assessment Years
router.get('/years', (_req, res) => {
  const years = db
    .prepare('SELECT DISTINCT assessment_year, financial_year, due_date FROM tax_rules ORDER BY assessment_year DESC')
    .all();
  res.json({ years });
});

// FR-4.1 to FR-4.5 & FR-5.1: Compute tax comparison for saved user data
router.get('/compute', (req, res) => {
  const ay = req.query.ay || 'AY 2026-27';
  const filingType = req.query.filingType || 'original';
  const monthsDelayed = Number(req.query.monthsDelayed || 0);

  try {
    const comparison = computeUserTaxForAy(req.user.id, ay, filingType, monthsDelayed);
    res.json({ assessmentYear: ay, comparison });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// FR-4.6: What-If Tax Calculator (does not modify saved database records)
router.post('/what-if', (req, res) => {
  const {
    assessment_year = 'AY 2026-27',
    salary = 0,
    exempt_allowances = 0,
    house_property = 0,
    business = 0,
    capital_gains = 0,
    other_sources = 0,
    deduction_80c = 0,
    deduction_80d = 0,
    deduction_nps = 0,
    deduction_24b = 0,
    deduction_other = 0,
    taxes_already_paid = 0,
    filing_type = 'original',
    months_delayed = 0,
  } = req.body;

  const { newRule, oldRule } = getAssessmentRules(assessment_year);
  if (!newRule || !oldRule) {
    return res.status(400).json({ error: `No rules found for ${assessment_year}.` });
  }

  const syntheticIncomes = [
    { head: 'salary', gross_amount: Number(salary || 0), exempt_amount: Number(exempt_allowances || 0), tds_deducted: Number(taxes_already_paid || 0) },
    { head: 'house_property', gross_amount: Number(house_property || 0), exempt_amount: 0, tds_deducted: 0 },
    { head: 'business', gross_amount: Number(business || 0), exempt_amount: 0, tds_deducted: 0 },
    { head: 'capital_gains', gross_amount: Number(capital_gains || 0), exempt_amount: 0, tds_deducted: 0 },
    { head: 'other', gross_amount: Number(other_sources || 0), exempt_amount: 0, tds_deducted: 0 },
  ].filter((x) => x.gross_amount > 0);

  const syntheticDeductions = [
    { section: '80C', claimed_amount: Number(deduction_80c || 0) },
    { section: '80D', claimed_amount: Number(deduction_80d || 0) },
    { section: '80CCD(1B)', claimed_amount: Number(deduction_nps || 0) },
    { section: '24(b)', claimed_amount: Number(deduction_24b || 0) },
    { section: '80G', claimed_amount: Number(deduction_other || 0) },
  ].filter((x) => x.claimed_amount > 0);

  const comparison = compareRegimes({
    incomeEntries: syntheticIncomes,
    deductionEntries: syntheticDeductions,
    taxesPaid: [],
    newRule,
    oldRule,
    filingType: filing_type,
    monthsDelayed: Number(months_delayed || 0),
  });

  res.json({ assessmentYear: assessment_year, comparison });
});

// FR-10.2: Download Tax Computation Sheet as PDF
router.get('/computation-pdf', (req, res) => {
  const ay = req.query.ay || 'AY 2026-27';
  try {
    const comparison = computeUserTaxForAy(req.user.id, ay);
    buildTaxComputationPdf(res, { user: req.user, assessmentYear: ay, comparison });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
