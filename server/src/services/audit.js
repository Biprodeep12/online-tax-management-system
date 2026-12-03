import { db } from '../db/database.js';

export function recordAudit({
  userId = null,
  userRole = 'system',
  userPan = null,
  action,
  entityType,
  entityId = null,
  details = {},
  ipAddress = '127.0.0.1',
}) {
  try {
    db.prepare(`
      INSERT INTO audit_logs (user_id, user_role, user_pan, action, entity_type, entity_id, details_json, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      userId,
      userRole,
      userPan,
      action,
      entityType,
      entityId ? String(entityId) : null,
      JSON.stringify(details),
      ipAddress
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

export function createNotification(userId, title, message, type = 'info') {
  try {
    db.prepare(`
      INSERT INTO notifications (user_id, title, message, type)
      VALUES (?, ?, ?, ?)
    `).run(userId, title, message, type);
  } catch (err) {
    console.error('Notification error:', err.message);
  }
}
