import express from 'express';
import { db } from '../db/database.js';
import { authenticate } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';

const router = express.Router();
router.use(authenticate);

const VALID_HEADS = ['salary', 'house_property', 'business', 'capital_gains', 'other'];

// FR-3.1 to FR-3.6: Fetch all income entries, deductions, and taxes paid for an Assessment Year
router.get('/', (req, res) => {
  const ay = req.query.ay || 'AY 2026-27';
  const incomes = db
    .prepare('SELECT * FROM income_entries WHERE user_id = ? AND assessment_year = ? ORDER BY id DESC')
    .all(req.user.id, ay);

  const deductions = db
    .prepare(`
      SELECT d.*, doc.original_name as document_name
      FROM deduction_entries d
      LEFT JOIN documents doc ON doc.id = d.document_id
      WHERE d.user_id = ? AND d.assessment_year = ?
      ORDER BY d.id DESC
    `)
    .all(req.user.id, ay);

  const taxesPaid = db
    .prepare('SELECT * FROM tax_payments WHERE user_id = ? AND assessment_year = ? ORDER BY id DESC')
    .all(req.user.id, ay);

  const oldRule = db
    .prepare("SELECT deduction_limits_json FROM tax_rules WHERE assessment_year = ? AND regime = 'old'")
    .get(ay);

  res.json({
    assessmentYear: ay,
    incomes,
    deductions,
    taxesPaid,
    deductionLimits: oldRule ? JSON.parse(oldRule.deduction_limits_json) : {},
  });
});

// Add income entry with validation (FR-3.1, FR-3.2, FR-3.4)
router.post('/entries', (req, res) => {
  const {
    assessment_year = 'AY 2026-27',
    head,
    employer_or_source,
    tan_or_ref = '',
    gross_amount,
    exempt_amount = 0,
    tds_deducted = 0,
    metadata = {},
  } = req.body;

  if (!VALID_HEADS.includes(head)) {
    return res.status(400).json({ error: 'Invalid income head selected.' });
  }
  if (!employer_or_source || !String(employer_or_source).trim()) {
    return res.status(400).json({ error: 'Employer or source name is required.' });
  }
  const gross = Number(gross_amount);
  const exempt = Number(exempt_amount || 0);
  const tds = Number(tds_deducted || 0);

  if (!Number.isFinite(gross) || gross < 0) {
    return res.status(400).json({ error: 'Gross amount must be a valid non-negative number.' });
  }
  if (!Number.isFinite(exempt) || exempt < 0 || exempt > gross) {
    return res.status(400).json({ error: 'Exempt allowance cannot be negative or exceed gross amount.' });
  }
  if (!Number.isFinite(tds) || tds < 0 || tds > gross) {
    return res.status(400).json({ error: 'TDS deducted cannot be negative or exceed gross income.' });
  }

  const net = Math.max(0, gross - exempt);
  const result = db.prepare(`
    INSERT INTO income_entries (user_id, assessment_year, head, employer_or_source, tan_or_ref, gross_amount, exempt_amount, net_amount, tds_deducted, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id,
    assessment_year,
    head,
    String(employer_or_source).trim(),
    String(tan_or_ref).trim().toUpperCase(),
    gross,
    exempt,
    net,
    tds,
    JSON.stringify(metadata)
  );

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'INCOME_CREATED',
    entityType: 'income_entry',
    entityId: result.lastInsertRowid,
    details: { assessment_year, head, gross },
    ipAddress: req.ip,
  });

  res.status(201).json({
    message: 'Income entry recorded.',
    entry: db.prepare('SELECT * FROM income_entries WHERE id = ?').get(result.lastInsertRowid),
  });
});

router.delete('/entries/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM income_entries WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'Income entry not found.' });

  db.prepare('DELETE FROM income_entries WHERE id = ?').run(row.id);
  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'INCOME_DELETED',
    entityType: 'income_entry',
    entityId: row.id,
    ipAddress: req.ip,
  });
  res.json({ message: 'Income entry deleted.' });
});

// Add deduction entry with statutory limit check (FR-3.3, FR-3.4)
router.post('/deductions', (req, res) => {
  const {
    assessment_year = 'AY 2026-27',
    section,
    description,
    claimed_amount,
    document_id = null,
  } = req.body;

  if (!section || !description) {
    return res.status(400).json({ error: 'Deduction section and description are required.' });
  }
  const claimed = Number(claimed_amount);
  if (!Number.isFinite(claimed) || claimed <= 0) {
    return res.status(400).json({ error: 'Claimed amount must be greater than zero.' });
  }

  const rule = db
    .prepare("SELECT deduction_limits_json FROM tax_rules WHERE assessment_year = ? AND regime = 'old'")
    .get(assessment_year);
  const limits = rule ? JSON.parse(rule.deduction_limits_json) : {};
  const maxLimit = limits[section];
  const eligible = maxLimit ? Math.min(claimed, Number(maxLimit)) : claimed;

  const result = db.prepare(`
    INSERT INTO deduction_entries (user_id, assessment_year, section, description, claimed_amount, eligible_amount, document_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.id, assessment_year, section, String(description).trim(), claimed, eligible, document_id || null);

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'DEDUCTION_CREATED',
    entityType: 'deduction_entry',
    entityId: result.lastInsertRowid,
    details: { assessment_year, section, claimed, eligible },
    ipAddress: req.ip,
  });

  res.status(201).json({
    message:
      eligible < claimed
        ? `Deduction saved. Capped at statutory limit Rs. ${eligible.toLocaleString('en-IN')} under Section ${section}.`
        : 'Deduction saved.',
    entry: db.prepare('SELECT * FROM deduction_entries WHERE id = ?').get(result.lastInsertRowid),
  });
});

router.delete('/deductions/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM deduction_entries WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'Deduction entry not found.' });

  db.prepare('DELETE FROM deduction_entries WHERE id = ?').run(row.id);
  res.json({ message: 'Deduction removed.' });
});

// FR-3.5: Record pre-paid taxes (TDS/TCS/Advance Tax)
router.post('/taxes-paid', (req, res) => {
  const {
    assessment_year = 'AY 2026-27',
    payment_type,
    challan_number,
    bsr_code,
    amount,
    paid_at,
  } = req.body;

  if (!['tds', 'tcs', 'advance_tax', 'self_assessment'].includes(payment_type)) {
    return res.status(400).json({ error: 'Invalid tax payment type.' });
  }
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    return res.status(400).json({ error: 'Tax paid amount must be greater than zero.' });
  }
  const challan = String(challan_number || `CH-${Date.now()}`).trim().toUpperCase();
  const bsr = String(bsr_code || '0004321').trim();

  try {
    const result = db.prepare(`
      INSERT INTO tax_payments (user_id, assessment_year, payment_type, challan_number, bsr_code, amount, payment_mode, status, paid_at)
      VALUES (?, ?, ?, ?, ?, ?, 'Recorded Credit', 'SUCCESS', ?)
    `).run(req.user.id, assessment_year, payment_type, challan, bsr, amt, paid_at || new Date().toISOString());

    recordAudit({
      userId: req.user.id,
      userRole: req.user.role,
      userPan: req.user.pan,
      action: 'TAX_CREDIT_RECORDED',
      entityType: 'tax_payment',
      entityId: result.lastInsertRowid,
      details: { payment_type, amount: amt, challan },
      ipAddress: req.ip,
    });

    res.status(201).json({ message: 'Tax credit entry recorded.' });
  } catch (err) {
    res.status(409).json({ error: 'Challan number already exists.' });
  }
});

export default router;
