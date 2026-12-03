import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { db } from '../db/database.js';

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      pan: user.pan,
      email: user.email,
    },
    env.jwtSecret,
    { expiresIn: '12h' }
  );
}

/**
 * Authenticates bearer token and enforces 15-minute inactivity timeout (FR-1.7).
 */
export function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const queryToken = req.query.token;
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : typeof queryToken === 'string'
      ? queryToken
      : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'User account not found.' });
    }
    if (user.status === 'suspended' || user.status === 'locked') {
      return res.status(403).json({ error: `Account is ${user.status}. Please contact support or unlock via OTP.` });
    }

    // Check 15-minute inactivity expiration (FR-1.7)
    if (user.last_activity_at) {
      const last = new Date(user.last_activity_at.endsWith('Z') ? user.last_activity_at : `${user.last_activity_at}Z`).getTime();
      const timeoutMs = env.sessionTimeoutMinutes * 60 * 1000;
      if (Date.now() - last > timeoutMs) {
        return res.status(401).json({
          error: `Session expired after ${env.sessionTimeoutMinutes} minutes of inactivity. Please sign in again.`,
          code: 'SESSION_TIMEOUT',
        });
      }
    }

    db.prepare("UPDATE users SET last_activity_at = datetime('now') WHERE id = ?").run(user.id);
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied: insufficient role permissions.' });
    }
    next();
  };
}
