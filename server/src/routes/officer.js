import crypto from 'node:crypto';
import express from 'express';
import { db } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { recordAudit, createNotification } from '../services/audit.js';

const router = express.Router();
router.use(authenticate, requireRole('tax_officer', 'admin'));

// FR-9.3: Officer verification queue
router.get('/queue', (req, res) => {
  const statusFilter = req.query.status || 'all';
  const rows = db
    .prepare(`
      SELECT r.*, u.name as taxpayer_name, u.pan as taxpayer_pan, u.email as taxpayer_email
      FROM tax_returns r
      JOIN users u ON u.id = r.user_id
      WHERE r.status != 'draft'
      ORDER BY r.submitted_at DESC, r.id DESC
    `)
    .all()
    .map((r) => ({ ...r, summary: JSON.parse(r.summary_json || '{}') }));

  const filtered = statusFilter === 'all' ? rows : rows.filter((r) => r.status === statusFilter);

  const notices = db
    .prepare(`
      SELECT n.*, u.name as taxpayer_name, u.pan as taxpayer_pan
      FROM notices n
      JOIN users u ON u.id = n.user_id
      ORDER BY n.id DESC
    `)
    .all();

  const grievances = db
    .prepare(`
      SELECT g.*, u.name as taxpayer_name, u.pan as taxpayer_pan
      FROM grievances g
      JOIN users u ON u.id = g.user_id
      ORDER BY g.id DESC
    `)
    .all();

  res.json({ returns: filtered, notices, grievances });
});

// Inspect full return details
router.get('/returns/:id', (req, res) => {
  const taxReturn = db
    .prepare(`
      SELECT r.*, u.name as taxpayer_name, u.pan as taxpayer_pan, u.email as taxpayer_email
      FROM tax_returns r
      JOIN users u ON u.id = r.user_id
      WHERE r.id = ?
    `)
    .get(req.params.id);

  if (!taxReturn) return res.status(404).json({ error: 'Return not found.' });

  const incomes = db
    .prepare('SELECT * FROM income_entries WHERE user_id = ? AND assessment_year = ?')
    .all(taxReturn.user_id, taxReturn.assessment_year);
  const deductions = db
    .prepare('SELECT * FROM deduction_entries WHERE user_id = ? AND assessment_year = ?')
    .all(taxReturn.user_id, taxReturn.assessment_year);
  const documents = db
    .prepare('SELECT id, category, original_name, mime_type, size_bytes, created_at FROM documents WHERE user_id = ? AND assessment_year = ?')
    .all(taxReturn.user_id, taxReturn.assessment_year);

  res.json({
    taxReturn: { ...taxReturn, summary: JSON.parse(taxReturn.summary_json || '{}') },
    incomes,
    deductions,
    documents,
  });
});

// FR-9.3: Approve, Flag Defective, Reject, or Credit Refund
router.post('/returns/:id/review', (req, res) => {
  const { decision, remarks = '' } = req.body;
  const taxReturn = db.prepare('SELECT * FROM tax_returns WHERE id = ?').get(req.params.id);
  if (!taxReturn) return res.status(404).json({ error: 'Return not found.' });

  const summary = JSON.parse(taxReturn.summary_json || '{}');
  let newStatus = taxReturn.status;
  let newRefundStatus = taxReturn.refund_status;

  if (decision === 'approve') {
    newStatus = 'processed';
    newRefundStatus = summary.refundDue > 0 ? 'refund_initiated' : 'no_demand_no_refund';
  } else if (decision === 'credit_refund') {
    newStatus = 'processed';
    newRefundStatus = 'refund_credited';
  } else if (decision === 'defective') {
    newStatus = 'defective';
  } else if (decision === 'reject') {
    newStatus = 'rejected';
  } else if (decision === 'under_review') {
    newStatus = 'under_review';
  } else {
    return res.status(400).json({ error: 'Invalid review decision.' });
  }

  db.prepare(`
    UPDATE tax_returns
    SET status = ?, refund_status = ?, reviewed_by = ?, officer_remarks = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(newStatus, newRefundStatus, req.user.id, remarks, taxReturn.id);

  createNotification(
    taxReturn.user_id,
    `Return ${taxReturn.ack_number} Updated`,
    `Status is now "${newStatus.replace('_', ' ')}"${newRefundStatus === 'refund_credited' ? ' and your refund has been credited.' : '.'}`,
    decision === 'reject' || decision === 'defective' ? 'warning' : 'success'
  );

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'RETURN_REVIEWED',
    entityType: 'tax_return',
    entityId: taxReturn.id,
    details: { decision, newStatus, newRefundStatus, remarks },
    ipAddress: req.ip,
  });

  res.json({ message: `Return updated to ${newStatus}.` });
});

// FR-8.2: Issue tax notice to taxpayer
router.post('/notices', (req, res) => {
  const {
    taxpayer_pan,
    return_id = null,
    assessment_year = 'AY 2026-27',
    notice_type = 'Information Mismatch',
    section_code = '143(1)(a)',
    subject,
    message,
    demand_amount = 0,
    due_date,
  } = req.body;

  const taxpayer = db
    .prepare('SELECT id, pan, name FROM users WHERE UPPER(pan) = UPPER(?)')
    .get(String(taxpayer_pan || '').trim());
  if (!taxpayer) return res.status(404).json({ error: 'No taxpayer found for this PAN.' });
  if (!subject || !message || !due_date) {
    return res.status(400).json({ error: 'Subject, message, and due date are required.' });
  }

  const noticeNumber = `NTC-${new Date().getFullYear()}-${crypto.randomInt(10000, 99999)}`;
  const result = db.prepare(`
    INSERT INTO notices (user_id, return_id, assessment_year, issued_by, notice_number, notice_type, section_code, subject, message, demand_amount, due_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
  `).run(
    taxpayer.id,
    return_id ? Number(return_id) : null,
    assessment_year,
    req.user.id,
    noticeNumber,
    notice_type,
    section_code,
    subject.trim(),
    message.trim(),
    Number(demand_amount || 0),
    due_date
  );

  createNotification(
    taxpayer.id,
    `Tax Notice Issued: ${noticeNumber}`,
    `${notice_type} u/s ${section_code}: ${subject}. Respond by ${due_date}.`,
    'warning'
  );

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'NOTICE_ISSUED',
    entityType: 'notice',
    entityId: result.lastInsertRowid,
    details: { noticeNumber, taxpayerPan: taxpayer.pan, section_code },
    ipAddress: req.ip,
  });

  res.status(201).json({ message: `Notice ${noticeNumber} issued to ${taxpayer.name}.` });
});

router.patch('/notices/:id/resolve', (req, res) => {
  const { status = 'resolved' } = req.body;
  const notice = db.prepare('SELECT * FROM notices WHERE id = ?').get(req.params.id);
  if (!notice) return res.status(404).json({ error: 'Notice not found.' });
  db.prepare('UPDATE notices SET status = ? WHERE id = ?').run(status, notice.id);
  res.json({ message: `Notice marked as ${status}.` });
});

router.patch('/grievances/:id', (req, res) => {
  const { status = 'resolved', resolution_notes = '' } = req.body;
  const ticket = db.prepare('SELECT * FROM grievances WHERE id = ?').get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found.' });

  db.prepare(`
    UPDATE grievances SET status = ?, resolution_notes = ?, resolved_by = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(status, resolution_notes, req.user.id, ticket.id);

  createNotification(
    ticket.user_id,
    `Grievance ${ticket.ticket_number} Updated`,
    `Ticket status changed to "${status}".`,
    'info'
  );

  res.json({ message: 'Grievance updated.' });
});

export default router;
