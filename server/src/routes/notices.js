import crypto from 'node:crypto';
import express from 'express';
import { db } from '../db/database.js';
import { authenticate } from '../middleware/auth.js';
import { recordAudit, createNotification } from '../services/audit.js';

const router = express.Router();
router.use(authenticate);

// FR-8.1, FR-8.2, FR-8.3: Refunds timeline + Notices list
router.get('/', (req, res) => {
  const notices = db
    .prepare(`
      SELECT n.*, d.original_name as response_doc_name
      FROM notices n
      LEFT JOIN documents d ON d.id = n.response_doc_id
      WHERE n.user_id = ?
      ORDER BY n.id DESC
    `)
    .all(req.user.id);

  const returns = db
    .prepare('SELECT id, assessment_year, ack_number, itr_form, status, refund_status, e_verified, submitted_at, summary_json FROM tax_returns WHERE user_id = ? ORDER BY assessment_year DESC, id DESC')
    .all(req.user.id)
    .map((r) => ({ ...r, summary: JSON.parse(r.summary_json || '{}') }));

  res.json({ notices, returns });
});

// FR-8.3: Taxpayer responds to a notice with optional attachment
router.post('/:id/respond', (req, res) => {
  const { response_text, response_doc_id = null } = req.body;
  const notice = db
    .prepare('SELECT * FROM notices WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!notice) return res.status(404).json({ error: 'Notice not found.' });
  if (!response_text || !String(response_text).trim()) {
    return res.status(400).json({ error: 'Please provide a response explanation.' });
  }

  db.prepare(`
    UPDATE notices
    SET taxpayer_response = ?, response_doc_id = ?, status = 'responded', responded_at = datetime('now')
    WHERE id = ?
  `).run(String(response_text).trim(), response_doc_id ? Number(response_doc_id) : null, notice.id);

  if (notice.issued_by) {
    createNotification(
      notice.issued_by,
      `Notice Response: ${notice.notice_number}`,
      `Taxpayer ${req.user.pan} submitted a response to notice ${notice.notice_number}.`,
      'info'
    );
  }

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'NOTICE_RESPONDED',
    entityType: 'notice',
    entityId: notice.id,
    details: { notice_number: notice.notice_number },
    ipAddress: req.ip,
  });

  res.json({ message: 'Response submitted successfully.' });
});

// FR-8.4: Grievance / Help-desk module
router.get('/grievances', (req, res) => {
  const tickets = db
    .prepare('SELECT * FROM grievances WHERE user_id = ? ORDER BY id DESC')
    .all(req.user.id);
  res.json({ grievances: tickets });
});

router.post('/grievances', (req, res) => {
  const { category = 'General Query', subject, description } = req.body;
  if (!subject || !description) {
    return res.status(400).json({ error: 'Subject and description are required.' });
  }
  const ticketNumber = `GRV-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;

  const result = db.prepare(`
    INSERT INTO grievances (user_id, ticket_number, category, subject, description, status)
    VALUES (?, ?, ?, ?, ?, 'open')
  `).run(req.user.id, ticketNumber, category, subject.trim(), description.trim());

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'GRIEVANCE_CREATED',
    entityType: 'grievance',
    entityId: result.lastInsertRowid,
    details: { ticketNumber, category },
    ipAddress: req.ip,
  });

  res.status(201).json({
    message: `Grievance ticket ${ticketNumber} logged.`,
    grievance: db.prepare('SELECT * FROM grievances WHERE id = ?').get(result.lastInsertRowid),
  });
});

// FR-10.3: Notifications
router.get('/notifications', (req, res) => {
  const items = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 25')
    .all(req.user.id);
  const unreadCount = items.filter((i) => !i.is_read).length;
  res.json({ notifications: items, unreadCount });
});

router.post('/notifications/read', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ message: 'All notifications marked as read.' });
});

export default router;
