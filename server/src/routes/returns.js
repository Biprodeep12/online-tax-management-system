import crypto from 'node:crypto';
import express from 'express';
import { db } from '../db/database.js';
import { authenticate } from '../middleware/auth.js';
import { computeUserTaxForAy, getAssessmentRules } from './tax.js';
import { recordAudit, createNotification } from '../services/audit.js';
import { buildAcknowledgementPdf } from '../services/pdfReport.js';

const router = express.Router();
router.use(authenticate);

function generateAckNumber(ay) {
  const digits = ay.replace(/[^0-9]/g, '').slice(0, 4) || '2627';
  const rand = crypto.randomInt(10000000, 99999999);
  return `ITR-${digits}-${rand}`;
}

// List all returns for current taxpayer
router.get('/', (req, res) => {
  const rows = db
    .prepare('SELECT * FROM tax_returns WHERE user_id = ? ORDER BY assessment_year DESC, id DESC')
    .all(req.user.id);
  res.json({
    returns: rows.map((r) => ({
      ...r,
      summary: r.summary_json ? JSON.parse(r.summary_json) : {},
    })),
  });
});

// FR-5.2: Pre-fill & validate before submission
router.post('/validate', (req, res) => {
  const {
    assessment_year = 'AY 2026-27',
    regime,
    filing_type = 'original',
    months_delayed = 0,
  } = req.body;

  const comparison = computeUserTaxForAy(req.user.id, assessment_year, filing_type, Number(months_delayed || 0));
  const chosenRegime = regime || comparison.recommendedRegime;
  const activeSummary = chosenRegime === 'old' ? comparison.oldRegime : comparison.newRegime;

  const errors = [];
  const warnings = [];

  if (!req.user.pan || !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(req.user.pan)) {
    errors.push('Valid 10-character PAN is required on taxpayer profile.');
  }
  if (!req.user.address) {
    warnings.push('Residential address is empty in your Profile.');
  }
  const primaryBank = db
    .prepare('SELECT id FROM bank_accounts WHERE user_id = ? AND is_primary = 1')
    .get(req.user.id);
  if (!primaryBank && activeSummary.refundDue > 0) {
    errors.push('A primary bank account is required to claim an income tax refund.');
  }
  if (activeSummary.grossTotalIncome <= 0) {
    errors.push(`No income entries found for ${assessment_year}. Please add income before filing.`);
  }
  if (activeSummary.netTaxPayable > 0) {
    errors.push(
      `Net tax payable of Rs. ${activeSummary.netTaxPayable.toLocaleString('en-IN')} must be paid via Self-Assessment Challan before submitting.`
    );
  }

  const existingOriginal = db
    .prepare("SELECT id, ack_number FROM tax_returns WHERE user_id = ? AND assessment_year = ? AND status != 'draft' AND filing_type = 'original'")
    .get(req.user.id, assessment_year);

  if (existingOriginal && filing_type === 'original') {
    errors.push(
      `An original return (${existingOriginal.ack_number}) is already filed for ${assessment_year}. Select "Revised Return" to file a revision (FR-5.6).`
    );
  }

  res.json({
    valid: errors.length === 0,
    errors,
    warnings,
    recommendedItrForm: comparison.itrRecommendation.form,
    recommendedRegime: comparison.recommendedRegime,
    chosenRegime,
    summary: activeSummary,
  });
});

// FR-5.3: Save Draft
router.post('/draft', (req, res) => {
  const {
    assessment_year = 'AY 2026-27',
    regime,
    filing_type = 'original',
    itr_form,
  } = req.body;

  const { newRule } = getAssessmentRules(assessment_year);
  if (!newRule) return res.status(400).json({ error: `Invalid assessment year: ${assessment_year}` });

  const comparison = computeUserTaxForAy(req.user.id, assessment_year, filing_type, 0);
  const chosenRegime = regime || comparison.recommendedRegime;
  const summary = chosenRegime === 'old' ? comparison.oldRegime : comparison.newRegime;
  const form = itr_form || comparison.itrRecommendation.form;

  const existingDraft = db
    .prepare("SELECT * FROM tax_returns WHERE user_id = ? AND assessment_year = ? AND status = 'draft'")
    .get(req.user.id, assessment_year);

  if (existingDraft) {
    db.prepare(`
      UPDATE tax_returns
      SET itr_form = ?, filing_type = ?, regime = ?, summary_json = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(form, filing_type, chosenRegime, JSON.stringify(summary), existingDraft.id);

    return res.json({
      message: 'Draft return updated.',
      taxReturn: db.prepare('SELECT * FROM tax_returns WHERE id = ?').get(existingDraft.id),
    });
  }

  const result = db.prepare(`
    INSERT INTO tax_returns (user_id, assessment_year, financial_year, itr_form, filing_type, regime, status, refund_status, summary_json)
    VALUES (?, ?, ?, ?, ?, ?, 'draft', 'not_applicable', ?)
  `).run(req.user.id, assessment_year, newRule.financial_year, form, filing_type, chosenRegime, JSON.stringify(summary));

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'RETURN_DRAFT_SAVED',
    entityType: 'tax_return',
    entityId: result.lastInsertRowid,
    details: { assessment_year, form, chosenRegime },
    ipAddress: req.ip,
  });

  res.status(201).json({
    message: 'Draft saved. You can resume anytime.',
    taxReturn: db.prepare('SELECT * FROM tax_returns WHERE id = ?').get(result.lastInsertRowid),
  });
});

// FR-5.4, FR-5.6: Submit Return & generate unique Acknowledgement Number
router.post('/submit', (req, res) => {
  const {
    assessment_year = 'AY 2026-27',
    regime,
    filing_type = 'original',
    months_delayed = 0,
  } = req.body;

  const { newRule } = getAssessmentRules(assessment_year);
  if (!newRule) return res.status(400).json({ error: `Invalid assessment year: ${assessment_year}` });

  const comparison = computeUserTaxForAy(req.user.id, assessment_year, filing_type, Number(months_delayed || 0));
  const chosenRegime = regime || comparison.recommendedRegime;
  const summary = chosenRegime === 'old' ? comparison.oldRegime : comparison.newRegime;

  if (summary.grossTotalIncome <= 0) {
    return res.status(400).json({ error: 'Cannot submit a return with zero income entries.' });
  }
  if (summary.netTaxPayable > 0) {
    return res.status(400).json({
      error: `Outstanding tax payable of Rs. ${summary.netTaxPayable.toLocaleString('en-IN')}. Please clear self-assessment tax first.`,
    });
  }

  const existingOriginal = db
    .prepare("SELECT id, ack_number FROM tax_returns WHERE user_id = ? AND assessment_year = ? AND status != 'draft' AND filing_type = 'original'")
    .get(req.user.id, assessment_year);

  if (existingOriginal && filing_type === 'original') {
    return res.status(409).json({
      error: `Original return ${existingOriginal.ack_number} already submitted for ${assessment_year}. Use Revised Return instead.`,
    });
  }

  const ackNumber = generateAckNumber(assessment_year);
  const refundStatus = summary.refundDue > 0 ? 'pending_assessment' : 'no_demand_no_refund';

  // If a draft exists for this AY, convert it to submitted; otherwise insert new
  const existingDraft = db
    .prepare("SELECT id FROM tax_returns WHERE user_id = ? AND assessment_year = ? AND status = 'draft'")
    .get(req.user.id, assessment_year);

  let returnId;
  if (existingDraft) {
    db.prepare(`
      UPDATE tax_returns
      SET itr_form = ?, filing_type = ?, regime = ?, status = 'submitted', refund_status = ?,
          ack_number = ?, summary_json = ?, submitted_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `).run(
      comparison.itrRecommendation.form,
      filing_type,
      chosenRegime,
      refundStatus,
      ackNumber,
      JSON.stringify(summary),
      existingDraft.id
    );
    returnId = existingDraft.id;
  } else {
    const ins = db.prepare(`
      INSERT INTO tax_returns (
        user_id, assessment_year, financial_year, itr_form, filing_type, regime, status,
        refund_status, ack_number, summary_json, submitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, datetime('now'))
    `).run(
      req.user.id,
      assessment_year,
      newRule.financial_year,
      comparison.itrRecommendation.form,
      filing_type,
      chosenRegime,
      refundStatus,
      ackNumber,
      JSON.stringify(summary)
    );
    returnId = ins.lastInsertRowid;
  }

  createNotification(
    req.user.id,
    `ITR Submitted: ${ackNumber}`,
    `Your ${comparison.itrRecommendation.form} (${assessment_year}) has been submitted. Complete e-verification to begin processing.`,
    'success'
  );

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'RETURN_SUBMITTED',
    entityType: 'tax_return',
    entityId: returnId,
    details: { ackNumber, assessment_year, regime: chosenRegime, filing_type },
    ipAddress: req.ip,
  });

  const saved = db.prepare('SELECT * FROM tax_returns WHERE id = ?').get(returnId);
  res.status(201).json({
    message: `Return submitted successfully! Acknowledgement No: ${ackNumber}`,
    taxReturn: { ...saved, summary },
  });
});

// FR-5.5: E-Verify return
router.post('/:id/e-verify', (req, res) => {
  const { method = 'Aadhaar OTP', otp } = req.body;
  const taxReturn = db
    .prepare('SELECT * FROM tax_returns WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!taxReturn) return res.status(404).json({ error: 'Return not found.' });
  if (taxReturn.e_verified) {
    return res.status(400).json({ error: 'This return is already e-verified.' });
  }
  if (method === 'Aadhaar OTP' && (!otp || String(otp).length !== 6)) {
    return res.status(400).json({ error: 'Enter the 6-digit OTP to complete Aadhaar OTP e-verification.' });
  }

  db.prepare(`
    UPDATE tax_returns
    SET e_verified = 1, e_verify_method = ?, e_verified_at = datetime('now'),
        status = 'e_verified', updated_at = datetime('now')
    WHERE id = ?
  `).run(method, taxReturn.id);

  createNotification(
    req.user.id,
    `E-Verification Completed (${taxReturn.ack_number})`,
    `Your return was e-verified via ${method} and queued for assessment.`,
    'success'
  );

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'RETURN_EVERIFIED',
    entityType: 'tax_return',
    entityId: taxReturn.id,
    details: { method, ackNumber: taxReturn.ack_number },
    ipAddress: req.ip,
  });

  const updated = db.prepare('SELECT * FROM tax_returns WHERE id = ?').get(taxReturn.id);
  res.json({
    message: `Return ${taxReturn.ack_number} e-verified via ${method}.`,
    taxReturn: { ...updated, summary: JSON.parse(updated.summary_json || '{}') },
  });
});

// FR-5.7: Download ITR-V Acknowledgement PDF
router.get('/:id/pdf', (req, res) => {
  const taxReturn = db
    .prepare('SELECT * FROM tax_returns WHERE id = ? AND (user_id = ? OR ? IN (\'tax_officer\', \'admin\'))')
    .get(req.params.id, req.user.id, req.user.role);

  if (!taxReturn) return res.status(404).json({ error: 'Return not found.' });
  const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(taxReturn.user_id);
  buildAcknowledgementPdf(res, { user: owner, taxReturn });
});

export default router;
