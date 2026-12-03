import crypto from 'node:crypto';
import express from 'express';
import { db } from '../db/database.js';
import { authenticate } from '../middleware/auth.js';
import { recordAudit, createNotification } from '../services/audit.js';
import { buildPaymentReceiptPdf } from '../services/pdfReport.js';

const router = express.Router();
router.use(authenticate);

// FR-6.4: Payment history
router.get('/', (req, res) => {
  const ay = req.query.ay;
  const rows = ay
    ? db
        .prepare('SELECT * FROM tax_payments WHERE user_id = ? AND assessment_year = ? ORDER BY id DESC')
        .all(req.user.id, ay)
    : db
        .prepare('SELECT * FROM tax_payments WHERE user_id = ? ORDER BY id DESC')
        .all(req.user.id);

  res.json({ payments: rows });
});

// FR-6.1: Generate Challan Preview
router.post('/challan', (req, res) => {
  const { assessment_year = 'AY 2026-27', payment_type = 'self_assessment', amount } = req.body;
  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    return res.status(400).json({ error: 'Challan amount must be greater than zero.' });
  }

  const crn = `CRN-${Date.now().toString().slice(-6)}-${crypto.randomInt(1000, 9999)}`;
  res.json({
    challan: {
      crn,
      challan_type: 'ITNS 280',
      assessment_year,
      payment_type,
      amount: numAmount,
      pan: req.user.pan,
      taxpayer_name: req.user.name,
      generated_at: new Date().toISOString(),
    },
  });
});

// FR-6.2, FR-6.3: Simulated Payment Gateway (Net-banking / UPI / Card - PCI-DSS: never stores card details)
router.post('/pay', (req, res) => {
  const {
    assessment_year = 'AY 2026-27',
    payment_type = 'self_assessment',
    amount,
    payment_mode = 'UPI',
    challan_number,
  } = req.body;

  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    return res.status(400).json({ error: 'Payment amount must be positive.' });
  }
  if (!['UPI', 'Net-Banking', 'Debit/Credit Card'].includes(payment_mode)) {
    return res.status(400).json({ error: 'Unsupported payment mode.' });
  }

  const finalChallan =
    challan_number || `CHL-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
  const bsrCode = `000${crypto.randomInt(1000, 9999)}`;

  db.exec('BEGIN IMMEDIATE');
  try {
    const result = db.prepare(`
      INSERT INTO tax_payments (user_id, assessment_year, payment_type, challan_number, bsr_code, amount, payment_mode, status, paid_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'SUCCESS', datetime('now'))
    `).run(req.user.id, assessment_year, payment_type, finalChallan, bsrCode, numAmount, payment_mode);

    db.exec('COMMIT');

    createNotification(
      req.user.id,
      `Tax Payment Successful (${finalChallan})`,
      `Rs. ${numAmount.toLocaleString('en-IN')} paid via ${payment_mode} for ${assessment_year}.`,
      'success'
    );

    recordAudit({
      userId: req.user.id,
      userRole: req.user.role,
      userPan: req.user.pan,
      action: 'TAX_PAYMENT_SUCCESS',
      entityType: 'tax_payment',
      entityId: result.lastInsertRowid,
      details: { challan_number: finalChallan, amount: numAmount, payment_mode, assessment_year },
      ipAddress: req.ip,
    });

    const saved = db.prepare('SELECT * FROM tax_payments WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({
      message: `Payment of Rs. ${numAmount.toLocaleString('en-IN')} successful!`,
      payment: saved,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: 'Payment transaction failed and was safely rolled back.' });
  }
});

// FR-6.4: Download Payment Receipt PDF
router.get('/:id/receipt', (req, res) => {
  const payment = db
    .prepare('SELECT * FROM tax_payments WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!payment) return res.status(404).json({ error: 'Payment record not found.' });

  buildPaymentReceiptPdf(res, { user: req.user, payment });
});

export default router;
