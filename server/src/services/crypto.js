import crypto from 'node:crypto';
import { env } from '../config/env.js';

function deriveAesKey() {
  return crypto.createHash('sha256').update(env.docEncryptionKey).digest();
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashValue(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function encryptBuffer(buffer) {
  const key = deriveAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encrypted,
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
  };
}

export function decryptBuffer(encryptedBuffer, ivHex, authTagHex) {
  const key = deriveAesKey();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  return Buffer.concat([decipher.update(encryptedBuffer), decipher.final()]);
}

export function encryptText(plainText) {
  const { encrypted, ivHex, authTagHex } = encryptBuffer(Buffer.from(plainText, 'utf8'));
  return `${ivHex}:${authTagHex}:${encrypted.toString('hex')}`;
}

export function decryptText(payload) {
  if (!payload) return '';
  const [ivHex, authTagHex, dataHex] = payload.split(':');
  const buf = decryptBuffer(Buffer.from(dataHex, 'hex'), ivHex, authTagHex);
  return buf.toString('utf8');
}

export function maskAccountNumber(accountNumber) {
  const clean = String(accountNumber || '').replace(/\s+/g, '');
  if (clean.length <= 4) return clean;
  return `${'X'.repeat(clean.length - 4)}${clean.slice(-4)}`;
}
