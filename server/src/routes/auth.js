import express from 'express';
import { db } from '../db/database.js';
import {
  hashPassword,
  verifyPassword,
  generateOtp,
  hashValue,
} from '../services/crypto.js';
import { authenticate, signAuthToken } from '../middleware/auth.js';
import { recordAudit, createNotification } from '../services/audit.js';

const router = express.Router();
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9][0-9]{9}$/;

function sanitizeUser(u) {
  if (!u) return null;
  const { password_hash, ...safe } = u;
  return safe;
}

function issueOtp({ userId = null, identifier, purpose, channel = 'email_sms' }) {
  const code = generateOtp();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT INTO otp_codes (user_id, identifier, channel, purpose, code_hash, code_plain_sim, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(userId, identifier, channel, purpose, hashValue(code), code, expiresAt);
  return { code, expiresAt };
}

function verifyOtpRecord({ identifier, purpose, code }) {
  const record = db.prepare(`
    SELECT * FROM otp_codes
    WHERE identifier = ? AND purpose = ? AND used = 0
    ORDER BY id DESC LIMIT 1
  `).get(identifier, purpose);

  if (!record) return { valid: false, error: 'No active OTP found. Please request a new OTP.' };
  if (new Date(record.expires_at).getTime() < Date.now()) {
    return { valid: false, error: 'OTP has expired. Please request a new OTP.' };
  }
  if (record.code_hash !== hashValue(String(code).trim())) {
    return { valid: false, error: 'Invalid OTP code.' };
  }
  db.prepare('UPDATE otp_codes SET used = 1 WHERE id = ?').run(record.id);
  return { valid: true, record };
}

// FR-1.1, FR-1.2, FR-1.3: Taxpayer Registration with PAN uniqueness & OTP verification
router.post('/register', (req, res) => {
  const { name, pan, dob, mobile, email, password, role } = req.body;
  const cleanPan = String(pan || '').trim().toUpperCase();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanMobile = String(mobile || '').trim();

  if (!name || !cleanPan || !dob || !cleanMobile || !cleanEmail || !password) {
    return res.status(400).json({ error: 'All registration fields are mandatory.' });
  }
  if (!PAN_REGEX.test(cleanPan)) {
    return res.status(400).json({ error: 'Invalid PAN format. Expected 10 characters like ABCDE1234F.' });
  }
  if (!EMAIL_REGEX.test(cleanEmail)) {
    return res.status(400).json({ error: 'Invalid email address format.' });
  }
  if (!MOBILE_REGEX.test(cleanMobile)) {
    return res.status(400).json({ error: 'Invalid 10-digit Indian mobile number.' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }

  const existingPan = db.prepare('SELECT id FROM users WHERE pan = ?').get(cleanPan);
  if (existingPan) {
    return res.status(409).json({ error: 'This PAN is already registered in OITMS (FR-1.2).' });
  }
  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existingEmail) {
    return res.status(409).json({ error: 'This email address is already registered.' });
  }

  const assignedRole = role === 'tax_professional' ? 'tax_professional' : 'taxpayer';
  const result = db.prepare(`
    INSERT INTO users (name, pan, dob, mobile, email, password_hash, role, status, is_verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0)
  `).run(
    String(name).trim(),
    cleanPan,
    dob,
    cleanMobile,
    cleanEmail,
    hashPassword(password),
    assignedRole
  );

  const userId = result.lastInsertRowid;
  const otp = issueOtp({ userId, identifier: cleanPan, purpose: 'registration' });

  recordAudit({
    userId,
    userRole: assignedRole,
    userPan: cleanPan,
    action: 'USER_REGISTERED',
    entityType: 'user',
    entityId: userId,
    details: { email: cleanEmail },
    ipAddress: req.ip,
  });

  res.status(201).json({
    message: 'Account created. Enter the 6-digit OTP sent to your email and mobile to activate your account.',
    pan: cleanPan,
    simulatedOtp: otp.code,
    expiresAt: otp.expiresAt,
  });
});

// FR-1.3: Verify registration OTP
router.post('/verify-registration', (req, res) => {
  const cleanPan = String(req.body.pan || '').trim().toUpperCase();
  const { otp } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE pan = ?').get(cleanPan);
  if (!user) return res.status(404).json({ error: 'Account not found for this PAN.' });

  const check = verifyOtpRecord({ identifier: cleanPan, purpose: 'registration', code: otp });
  if (!check.valid) return res.status(400).json({ error: check.error });

  db.prepare(`
    UPDATE users SET is_verified = 1, status = 'active', last_activity_at = datetime('now'), updated_at = datetime('now')
    WHERE id = ?
  `).run(user.id);

  createNotification(user.id, 'Welcome to OITMS', 'Your PAN account has been verified and activated.', 'success');
  recordAudit({
    userId: user.id,
    userRole: user.role,
    userPan: user.pan,
    action: 'ACCOUNT_ACTIVATED',
    entityType: 'user',
    entityId: user.id,
    ipAddress: req.ip,
  });

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  const token = signAuthToken(updated);
  res.json({ token, user: sanitizeUser(updated) });
});

// FR-1.4, FR-1.5: Login with 5-attempt lockout
router.post('/login', (req, res) => {
  const identifier = String(req.body.identifier || '').trim();
  const password = String(req.body.password || '');

  if (!identifier || !password) {
    return res.status(400).json({ error: 'PAN/Email and password are required.' });
  }

  const user = db
    .prepare('SELECT * FROM users WHERE UPPER(pan) = UPPER(?) OR LOWER(email) = LOWER(?)')
    .get(identifier, identifier);

  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials.' });
  }
  if (user.status === 'suspended') {
    return res.status(403).json({ error: 'Account suspended by administrator.' });
  }
  if (user.status === 'locked') {
    return res.status(423).json({
      error: 'Account locked after 5 consecutive failed login attempts (FR-1.5). Please recover via OTP.',
      code: 'ACCOUNT_LOCKED',
      pan: user.pan,
    });
  }
  if (!user.is_verified || user.status === 'pending') {
    const otp = issueOtp({ userId: user.id, identifier: user.pan, purpose: 'registration' });
    return res.status(403).json({
      error: 'Account is pending OTP verification.',
      code: 'UNVERIFIED',
      pan: user.pan,
      simulatedOtp: otp.code,
    });
  }

  const valid = verifyPassword(password, user.password_hash);
  if (!valid) {
    const attempts = (user.failed_attempts || 0) + 1;
    if (attempts >= 5) {
      db.prepare(`
        UPDATE users SET failed_attempts = ?, status = 'locked', locked_until = datetime('now', '+30 minutes')
        WHERE id = ?
      `).run(attempts, user.id);

      recordAudit({
        userId: user.id,
        userRole: user.role,
        userPan: user.pan,
        action: 'ACCOUNT_LOCKED',
        entityType: 'user',
        entityId: user.id,
        details: { reason: '5 consecutive failed login attempts' },
        ipAddress: req.ip,
      });

      return res.status(423).json({
        error: 'Account locked after 5 consecutive failed login attempts (FR-1.5). Recover via OTP.',
        code: 'ACCOUNT_LOCKED',
        pan: user.pan,
      });
    }

    db.prepare('UPDATE users SET failed_attempts = ? WHERE id = ?').run(attempts, user.id);
    return res.status(401).json({
      error: `Invalid credentials. ${5 - attempts} attempt(s) remaining before lockout.`,
    });
  }

  db.prepare(`
    UPDATE users SET failed_attempts = 0, locked_until = NULL, last_activity_at = datetime('now')
    WHERE id = ?
  `).run(user.id);

  recordAudit({
    userId: user.id,
    userRole: user.role,
    userPan: user.pan,
    action: 'USER_LOGIN',
    entityType: 'user',
    entityId: user.id,
    ipAddress: req.ip,
  });

  const refreshed = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  const token = signAuthToken(refreshed);
  res.json({ token, user: sanitizeUser(refreshed) });
});

// Request OTP for account recovery, password reset, or sensitive actions (FR-1.4, FR-1.5, FR-1.6)
router.post('/request-otp', (req, res) => {
  const identifier = String(req.body.identifier || '').trim();
  const purpose = String(req.body.purpose || 'general');

  const user = db
    .prepare('SELECT * FROM users WHERE UPPER(pan) = UPPER(?) OR LOWER(email) = LOWER(?)')
    .get(identifier, identifier);

  if (!user) {
    return res.status(404).json({ error: 'No taxpayer account found for this PAN or email.' });
  }

  const otp = issueOtp({ userId: user.id, identifier: user.pan, purpose });
  res.json({
    message: `6-digit OTP dispatched to registered email & mobile for ${user.pan}.`,
    pan: user.pan,
    simulatedOtp: otp.code,
    expiresAt: otp.expiresAt,
  });
});

// FR-1.5, FR-1.6: Unlock account or reset password via OTP
router.post('/reset-password', (req, res) => {
  const cleanPan = String(req.body.pan || '').trim().toUpperCase();
  const { otp, newPassword, purpose = 'password_reset' } = req.body;

  const user = db.prepare('SELECT * FROM users WHERE pan = ?').get(cleanPan);
  if (!user) return res.status(404).json({ error: 'Account not found.' });

  if (!newPassword || String(newPassword).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }

  const check = verifyOtpRecord({ identifier: cleanPan, purpose, code: otp });
  if (!check.valid) return res.status(400).json({ error: check.error });

  db.prepare(`
    UPDATE users
    SET password_hash = ?, status = 'active', is_verified = 1, failed_attempts = 0, locked_until = NULL, updated_at = datetime('now')
    WHERE id = ?
  `).run(hashPassword(newPassword), user.id);

  recordAudit({
    userId: user.id,
    userRole: user.role,
    userPan: user.pan,
    action: 'PASSWORD_RESET_OR_UNLOCK',
    entityType: 'user',
    entityId: user.id,
    ipAddress: req.ip,
  });

  res.json({ message: 'Password updated and account unlocked. You may now sign in.' });
});

// FR-1.6 + FR-1.4: Change password for authenticated user (requires current password + OTP)
router.post('/change-password', authenticate, (req, res) => {
  const { currentPassword, newPassword, otp } = req.body;
  if (!verifyPassword(currentPassword || '', req.user.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  if (!newPassword || String(newPassword).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }
  const check = verifyOtpRecord({ identifier: req.user.pan, purpose: 'sensitive_action', code: otp });
  if (!check.valid) return res.status(400).json({ error: check.error });

  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
    hashPassword(newPassword),
    req.user.id
  );

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'PASSWORD_CHANGED',
    entityType: 'user',
    entityId: req.user.id,
    ipAddress: req.ip,
  });

  res.json({ message: 'Password changed successfully.' });
});

// Simulated OTP Inbox (so evaluators can inspect OTPs without external SMS/SMTP)
router.get('/simulated-otp-inbox', (req, res) => {
  const identifier = String(req.query.identifier || '').trim().toUpperCase();
  const rows = identifier
    ? db
        .prepare(
          'SELECT id, identifier, purpose, code_plain_sim as otp, expires_at, used, created_at FROM otp_codes WHERE UPPER(identifier) = ? ORDER BY id DESC LIMIT 10'
        )
        .all(identifier)
    : db
        .prepare(
          'SELECT id, identifier, purpose, code_plain_sim as otp, expires_at, used, created_at FROM otp_codes ORDER BY id DESC LIMIT 10'
        )
        .all();
  res.json({ otps: rows });
});

router.get('/me', authenticate, (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

router.post('/logout', authenticate, (req, res) => {
  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'USER_LOGOUT',
    entityType: 'user',
    entityId: req.user.id,
    ipAddress: req.ip,
  });
  res.json({ message: 'Signed out cleanly.' });
});

export default router;
