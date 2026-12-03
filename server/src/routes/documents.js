import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { db } from '../db/database.js';
import { authenticate } from '../middleware/auth.js';
import { encryptBuffer, decryptBuffer } from '../services/crypto.js';
import { recordAudit } from '../services/audit.js';

const router = express.Router();
router.use(authenticate);

const ALLOWED_MIMES = ['application/pdf', 'image/jpeg', 'image/png'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max (FR-7.1)
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIMES.includes(file.mimetype)) {
      return cb(new Error('Only PDF, JPG, and PNG files are permitted (FR-7.1).'));
    }
    cb(null, true);
  },
});

// FR-7.3: Search & list documents owned by the user
router.get('/', (req, res) => {
  const search = String(req.query.q || '').trim().toLowerCase();
  const ay = req.query.ay;

  let rows = ay
    ? db
        .prepare('SELECT id, assessment_year, category, original_name, mime_type, size_bytes, linked_entity_type, linked_entity_id, created_at FROM documents WHERE user_id = ? AND assessment_year = ? ORDER BY id DESC')
        .all(req.user.id, ay)
    : db
        .prepare('SELECT id, assessment_year, category, original_name, mime_type, size_bytes, linked_entity_type, linked_entity_id, created_at FROM documents WHERE user_id = ? ORDER BY id DESC')
        .all(req.user.id);

  if (search) {
    rows = rows.filter(
      (r) =>
        r.original_name.toLowerCase().includes(search) ||
        r.category.toLowerCase().includes(search)
    );
  }

  res.json({ documents: rows });
});

// FR-7.1, FR-7.2: Upload & encrypt document at rest (AES-256-GCM)
router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please select a PDF, JPG, or PNG file (max 5 MB).' });
  }

  const {
    assessment_year = 'AY 2026-27',
    category = 'Form 16',
    linked_entity_type = null,
    linked_entity_id = null,
  } = req.body;

  const { encrypted, ivHex, authTagHex } = encryptBuffer(req.file.buffer);
  const storedFilename = `${crypto.randomUUID()}.enc`;
  fs.mkdirSync(env.uploadDir, { recursive: true });
  fs.writeFileSync(path.join(env.uploadDir, storedFilename), encrypted);

  const result = db.prepare(`
    INSERT INTO documents (
      user_id, assessment_year, category, original_name, mime_type, size_bytes,
      stored_filename, iv_hex, auth_tag_hex, linked_entity_type, linked_entity_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id,
    assessment_year,
    category,
    req.file.originalname,
    req.file.mimetype,
    req.file.size,
    storedFilename,
    ivHex,
    authTagHex,
    linked_entity_type,
    linked_entity_id ? Number(linked_entity_id) : null
  );

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'DOCUMENT_UPLOADED',
    entityType: 'document',
    entityId: result.lastInsertRowid,
    details: { name: req.file.originalname, category, size: req.file.size, encrypted: true },
    ipAddress: req.ip,
  });

  const saved = db
    .prepare('SELECT id, assessment_year, category, original_name, mime_type, size_bytes, created_at FROM documents WHERE id = ?')
    .get(result.lastInsertRowid);

  res.status(201).json({ message: 'Document encrypted and stored securely.', document: saved });
});

// FR-7.3: Preview or Download document (owner or reviewing tax_officer/admin)
router.get('/:id/download', (req, res) => {
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found.' });

  const isOwner = doc.user_id === req.user.id;
  const isOfficial = ['tax_officer', 'admin'].includes(req.user.role);
  if (!isOwner && !isOfficial) {
    return res.status(403).json({ error: 'Access denied: documents can only be accessed by their owner.' });
  }

  const filePath = path.join(env.uploadDir, doc.stored_filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Encrypted file missing on disk.' });
  }

  const encryptedBuf = fs.readFileSync(filePath);
  const plainBuf = decryptBuffer(encryptedBuf, doc.iv_hex, doc.auth_tag_hex);

  const inline = req.query.inline === '1';
  res.setHeader('Content-Type', doc.mime_type);
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${doc.original_name.replace(/"/g, '')}"`
  );
  res.send(plainBuf);
});

// FR-7.3: Delete document (owner only)
router.delete('/:id', (req, res) => {
  const doc = db
    .prepare('SELECT * FROM documents WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!doc) return res.status(404).json({ error: 'Document not found or owned by another user.' });

  const filePath = path.join(env.uploadDir, doc.stored_filename);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
  db.prepare('DELETE FROM documents WHERE id = ?').run(doc.id);

  recordAudit({
    userId: req.user.id,
    userRole: req.user.role,
    userPan: req.user.pan,
    action: 'DOCUMENT_DELETED',
    entityType: 'document',
    entityId: doc.id,
    details: { name: doc.original_name },
    ipAddress: req.ip,
  });

  res.json({ message: 'Document deleted.' });
});

export default router;
