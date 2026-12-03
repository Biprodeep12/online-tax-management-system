import express from 'express';
import { db } from '../db/database.js';
import { authenticate } from '../middleware/auth.js';
import { encryptText, maskAccountNumber } from '../services/crypto.js';
import { recordAudit } from '../services/audit.js';

const router = express.Router();
router.use(authenticate);

// FR-2.1, FR-2.2, FR-2.3: Get profile, bank accounts, and change history
router.get('/', (req, res) => {
  const { password_hash, ...user } = req.user;
  const banks = db
    .prepare(
      'SELECT id, account_holder, account_number_masked, ifsc, bank_name, account_type, is_primary, verified, created_at FROM bank_accounts WHERE user_id = ? ORDER BY is_primary DESC, id DESC'
    )
    .all(req.user.id);

  const history = db
    .prepare(
      'SELECT id, field_name, old_value, new_value, changed_at FROM profile_history WHERE user_id = ? ORDER BY id DESC LIMIT 30'
    )
    .all(req.user.id);

  res.json({ user, bankAccounts: banks, history });
});

// Update personal details & log field-level history (FR-2.1, FR-2.2)
router.put('/', (req, res) => {
  const { name, mobile, email, address, residential_status } = req.body;
  const updates = {};

  if (name !== undefined && name !== req.user.name) updates.name = String(name).trim();
  if (mobile !== undefined && mobile !== req.user.mobile) updates.mobile = String(mobile).trim();
  if (email !== undefined && email.toLowerCase() !== req.user.email) {
    updates.email = String(email).trim().toLowerCase();
  }
  if (address !== undefined && address !== req.user.address) updates.address = String(address).trim();
  if (
    residential_status !== undefined &&
    ['Resident', 'RNOR', 'NRI'].includes(residential_status) &&
    residential_status !== req.user.residential_status
  ) {
    updates.residential_status = residential_status;
  }

  const keys = Object.keys(updates);
  if (keys.length === 0) {
    return res.json({ message: 'No changes detected.' });
  }

  const insertHistory = db.prepare(`
    INSERT INTO profile_history (user_id, field_name, old_value, new_value, changed_by)
    VALUES (?, ?, ?, ?, ?)
  `);

  for (const field of keys) {
    insertHistory.run(req.user.id, field, req.user[field] || '', updates[field], req.user.id);
  }

  const setClause = keys.map((k) => `${k} = ?`).join(', ');
  const values = keys.map((k) => updates[k]);
  db.prepare(`UPDATE users SET ${setClause}, updated_at = datetime('now') WHERE id = ?`).run(
    ...values,
    req.user.id
  );

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'PROFILE_UPDATED',
    entityType: 'user',
    entityId: req.user.id,
    details: { fields: keys },
    ipAddress: req.ip,
  });

  const { password_hash, ...fresh } = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ message: 'Profile updated successfully.', user: fresh });
});

// Add bank account (FR-2.1)
router.post('/banks', (req, res) => {
  const { account_holder, account_number, ifsc, bank_name, account_type = 'Savings', is_primary = false } = req.body;
  if (!account_holder || !account_number || !ifsc || !bank_name) {
    return res.status(400).json({ error: 'All bank account fields are required.' });
  }
  const cleanIfsc = String(ifsc).trim().toUpperCase();
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
    return res.status(400).json({ error: 'Invalid IFSC code format (e.g., SBIN0004123).' });
  }

  if (is_primary) {
    db.prepare('UPDATE bank_accounts SET is_primary = 0 WHERE user_id = ?').run(req.user.id);
  }

  const masked = maskAccountNumber(account_number);
  const enc = encryptText(String(account_number).trim());
  const result = db.prepare(`
    INSERT INTO bank_accounts (user_id, account_holder, account_number_masked, account_number_enc, ifsc, bank_name, account_type, is_primary, verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(req.user.id, account_holder.trim(), masked, enc, cleanIfsc, bank_name.trim(), account_type, is_primary ? 1 : 0);

  db.prepare(`
    INSERT INTO profile_history (user_id, field_name, old_value, new_value, changed_by)
    VALUES (?, 'bank_account', '', ?, ?)
  `).run(req.user.id, `${bank_name.trim()} (${masked})`, req.user.id);

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'BANK_ACCOUNT_ADDED',
    entityType: 'bank_account',
    entityId: result.lastInsertRowid,
    details: { bank_name, masked },
    ipAddress: req.ip,
  });

  res.status(201).json({ message: 'Bank account added and verified.' });
});

router.patch('/banks/:id/primary', (req, res) => {
  const bank = db.prepare('SELECT * FROM bank_accounts WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!bank) return res.status(404).json({ error: 'Bank account not found.' });

  db.prepare('UPDATE bank_accounts SET is_primary = 0 WHERE user_id = ?').run(req.user.id);
  db.prepare('UPDATE bank_accounts SET is_primary = 1 WHERE id = ?').run(bank.id);
  res.json({ message: 'Primary refund bank account updated.' });
});

router.delete('/banks/:id', (req, res) => {
  const bank = db.prepare('SELECT * FROM bank_accounts WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!bank) return res.status(404).json({ error: 'Bank account not found.' });
  db.prepare('DELETE FROM bank_accounts WHERE id = ?').run(bank.id);
  res.json({ message: 'Bank account removed.' });
});

// FR-2.3: Nominate a tax professional (CA) with explicit consent
router.put('/nominate-ca', (req, res) => {
  const { ca_pan, ca_name, consent } = req.body;
  if (!consent) {
    db.prepare(`
      UPDATE users SET nominated_ca_pan = NULL, nominated_ca_name = NULL, nominated_ca_consent = 0, updated_at = datetime('now')
      WHERE id = ?
    `).run(req.user.id);
    return res.json({ message: 'Tax professional nomination revoked.' });
  }
  const cleanPan = String(ca_pan || '').trim().toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan) || !ca_name) {
    return res.status(400).json({ error: 'Valid CA PAN and name are required with explicit consent.' });
  }

  db.prepare(`
    UPDATE users SET nominated_ca_pan = ?, nominated_ca_name = ?, nominated_ca_consent = 1, updated_at = datetime('now')
    WHERE id = ?
  `).run(cleanPan, ca_name.trim(), req.user.id);

  db.prepare(`
    INSERT INTO profile_history (user_id, field_name, old_value, new_value, changed_by)
    VALUES (?, 'nominated_ca', ?, ?, ?)
  `).run(req.user.id, req.user.nominated_ca_pan || 'None', `${ca_name.trim()} (${cleanPan})`, req.user.id);

  res.json({ message: 'Tax professional nominated with explicit consent.' });
});

export default router;
