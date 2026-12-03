import express from 'express';
import { db } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';

const router = express.Router();
router.use(authenticate);

// FR-9.4: Audit log (Admin & Tax Officer)
router.get('/audit-logs', requireRole('admin', 'tax_officer'), (req, res) => {
  const limit = Math.min(200, Number(req.query.limit || 100));
  const logs = db
    .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?')
    .all(limit)
    .map((l) => ({ ...l, details: JSON.parse(l.details_json || '{}') }));
  res.json({ logs });
});

// FR-10.1, FR-10.2: Filing statistics & summary
router.get('/stats', requireRole('admin', 'tax_officer'), (_req, res) => {
  const totalUsers = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const totalReturns = db.prepare("SELECT COUNT(*) as c FROM tax_returns WHERE status != 'draft'").get().c;
  const verifiedReturns = db.prepare("SELECT COUNT(*) as c FROM tax_returns WHERE e_verified = 1").get().c;
  const processedReturns = db.prepare("SELECT COUNT(*) as c FROM tax_returns WHERE status = 'processed'").get().c;
  const openNotices = db.prepare("SELECT COUNT(*) as c FROM notices WHERE status IN ('open', 'responded')").get().c;
  const totalCollections = db
    .prepare("SELECT COALESCE(SUM(amount), 0) as total FROM tax_payments WHERE status = 'SUCCESS'")
    .get().total;

  const byYear = db
    .prepare(`
      SELECT assessment_year, COUNT(*) as filings,
      SUM(CASE WHEN status = 'processed' THEN 1 ELSE 0 END) as processed
      FROM tax_returns WHERE status != 'draft'
      GROUP BY assessment_year
    `)
    .all();

  res.json({
    stats: {
      totalUsers,
      totalReturns,
      verifiedReturns,
      processedReturns,
      openNotices,
      totalCollections,
      byYear,
    },
  });
});

// FR-10.2: Export filing statistics & tax payment report as CSV (Excel compatible)
router.get('/reports/export', requireRole('admin', 'tax_officer'), (req, res) => {
  const type = req.query.type || 'filings';
  let csv = '';

  if (type === 'payments') {
    const rows = db
      .prepare(`
        SELECT p.challan_number, u.pan, u.name, p.assessment_year, p.payment_type, p.amount, p.payment_mode, p.status, p.paid_at
        FROM tax_payments p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC
      `)
      .all();
    csv = 'Challan,PAN,Taxpayer,Assessment Year,Type,Amount (INR),Mode,Status,Paid At\n';
    csv += rows
      .map((r) =>
        [r.challan_number, r.pan, `"${r.name}"`, r.assessment_year, r.payment_type, r.amount, r.payment_mode, r.status, r.paid_at].join(',')
      )
      .join('\n');
  } else {
    const rows = db
      .prepare(`
        SELECT r.ack_number, u.pan, u.name, r.assessment_year, r.itr_form, r.filing_type, r.regime, r.status, r.refund_status, r.submitted_at
        FROM tax_returns r JOIN users u ON u.id = r.user_id WHERE r.status != 'draft' ORDER BY r.id DESC
      `)
      .all();
    csv = 'Ack Number,PAN,Taxpayer,Assessment Year,ITR Form,Filing Type,Regime,Status,Refund Status,Submitted At\n';
    csv += rows
      .map((r) =>
        [r.ack_number, r.pan, `"${r.name}"`, r.assessment_year, `"${r.itr_form}"`, r.filing_type, r.regime, r.status, r.refund_status, r.submitted_at].join(',')
      )
      .join('\n');
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="oitms-${type}-report.csv"`);
  res.send(csv);
});

// FR-9.1: RBAC User Management (Admin only)
router.get('/users', requireRole('admin'), (_req, res) => {
  const users = db
    .prepare('SELECT id, name, pan, email, mobile, role, status, is_verified, failed_attempts, created_at FROM users ORDER BY id DESC')
    .all();
  res.json({ users });
});

router.patch('/users/:id', requireRole('admin'), (req, res) => {
  const { role, status } = req.body;
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const nextRole = ['taxpayer', 'tax_officer', 'admin', 'tax_professional'].includes(role)
    ? role
    : target.role;
  const nextStatus = ['active', 'locked', 'suspended'].includes(status) ? status : target.status;

  db.prepare(`
    UPDATE users SET role = ?, status = ?, failed_attempts = CASE WHEN ? = 'active' THEN 0 ELSE failed_attempts END, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextRole, nextStatus, nextStatus, target.id);

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'ADMIN_USER_RBAC_UPDATED',
    entityType: 'user',
    entityId: target.id,
    details: { targetPan: target.pan, role: nextRole, status: nextStatus },
    ipAddress: req.ip,
  });

  res.json({ message: `Updated ${target.name} (${nextRole}, ${nextStatus}).` });
});

// FR-9.2: Configurable Tax Rules Engine without code changes
router.get('/rules', requireRole('admin', 'tax_officer', 'taxpayer'), (_req, res) => {
  const rules = db.prepare('SELECT * FROM tax_rules ORDER BY assessment_year DESC, regime ASC').all();
  res.json({
    rules: rules.map((r) => ({
      ...r,
      slabs: JSON.parse(r.slabs_json),
      deduction_limits: JSON.parse(r.deduction_limits_json),
      surcharge: JSON.parse(r.surcharge_json),
    })),
  });
});

router.put('/rules/:id', requireRole('admin'), (req, res) => {
  const rule = db.prepare('SELECT * FROM tax_rules WHERE id = ?').get(req.params.id);
  if (!rule) return res.status(404).json({ error: 'Tax rule not found.' });

  const {
    standard_deduction,
    rebate_limit,
    rebate_max,
    cess_rate,
    late_fee_234f,
    due_date,
    slabs,
    deduction_limits,
  } = req.body;

  db.prepare(`
    UPDATE tax_rules
    SET standard_deduction = ?, rebate_limit = ?, rebate_max = ?, cess_rate = ?,
        late_fee_234f = ?, due_date = ?, slabs_json = ?, deduction_limits_json = ?,
        updated_by = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    Number(standard_deduction ?? rule.standard_deduction),
    Number(rebate_limit ?? rule.rebate_limit),
    Number(rebate_max ?? rule.rebate_max),
    Number(cess_rate ?? rule.cess_rate),
    Number(late_fee_234f ?? rule.late_fee_234f),
    due_date || rule.due_date,
    slabs ? JSON.stringify(slabs) : rule.slabs_json,
    deduction_limits ? JSON.stringify(deduction_limits) : rule.deduction_limits_json,
    req.user.id,
    rule.id
  );

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'TAX_RULE_CONFIGURED',
    entityType: 'tax_rule',
    entityId: rule.id,
    details: { assessment_year: rule.assessment_year, regime: rule.regime },
    ipAddress: req.ip,
  });

  res.json({ message: `Tax rules updated for ${rule.assessment_year} (${rule.regime.toUpperCase()}).` });
});

export default router;
