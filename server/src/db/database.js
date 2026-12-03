import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { env } from '../config/env.js';

fs.mkdirSync(path.dirname(env.dbPath), { recursive: true });
fs.mkdirSync(env.uploadDir, { recursive: true });

export const db = new DatabaseSync(env.dbPath);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      pan TEXT NOT NULL UNIQUE,
      dob TEXT NOT NULL,
      mobile TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'taxpayer' CHECK(role IN ('taxpayer', 'tax_officer', 'admin', 'tax_professional')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('pending', 'active', 'locked', 'suspended')),
      is_verified INTEGER NOT NULL DEFAULT 0,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      address TEXT DEFAULT '',
      residential_status TEXT NOT NULL DEFAULT 'Resident' CHECK(residential_status IN ('Resident', 'RNOR', 'NRI')),
      nominated_ca_pan TEXT,
      nominated_ca_name TEXT,
      nominated_ca_consent INTEGER NOT NULL DEFAULT 0,
      last_activity_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profile_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      field_name TEXT NOT NULL,
      old_value TEXT,
      new_value TEXT,
      changed_by INTEGER REFERENCES users(id),
      changed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bank_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_holder TEXT NOT NULL,
      account_number_masked TEXT NOT NULL,
      account_number_enc TEXT NOT NULL,
      ifsc TEXT NOT NULL,
      bank_name TEXT NOT NULL,
      account_type TEXT NOT NULL DEFAULT 'Savings',
      is_primary INTEGER NOT NULL DEFAULT 0,
      verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      identifier TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'email_sms',
      purpose TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      code_plain_sim TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tax_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assessment_year TEXT NOT NULL,
      financial_year TEXT NOT NULL,
      regime TEXT NOT NULL CHECK(regime IN ('new', 'old')),
      standard_deduction INTEGER NOT NULL,
      rebate_limit INTEGER NOT NULL,
      rebate_max INTEGER NOT NULL,
      cess_rate REAL NOT NULL DEFAULT 0.04,
      late_fee_234f INTEGER NOT NULL DEFAULT 5000,
      due_date TEXT NOT NULL,
      slabs_json TEXT NOT NULL,
      deduction_limits_json TEXT NOT NULL,
      surcharge_json TEXT NOT NULL,
      updated_by INTEGER REFERENCES users(id),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(assessment_year, regime)
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assessment_year TEXT NOT NULL,
      category TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      stored_filename TEXT NOT NULL,
      iv_hex TEXT NOT NULL,
      auth_tag_hex TEXT NOT NULL,
      linked_entity_type TEXT,
      linked_entity_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS income_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assessment_year TEXT NOT NULL,
      head TEXT NOT NULL CHECK(head IN ('salary', 'house_property', 'business', 'capital_gains', 'other')),
      employer_or_source TEXT NOT NULL,
      tan_or_ref TEXT DEFAULT '',
      gross_amount REAL NOT NULL DEFAULT 0,
      exempt_amount REAL NOT NULL DEFAULT 0,
      net_amount REAL NOT NULL DEFAULT 0,
      tds_deducted REAL NOT NULL DEFAULT 0,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS deduction_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assessment_year TEXT NOT NULL,
      section TEXT NOT NULL,
      description TEXT NOT NULL,
      claimed_amount REAL NOT NULL DEFAULT 0,
      eligible_amount REAL NOT NULL DEFAULT 0,
      document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tax_returns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assessment_year TEXT NOT NULL,
      financial_year TEXT NOT NULL,
      itr_form TEXT NOT NULL,
      filing_type TEXT NOT NULL DEFAULT 'original' CHECK(filing_type IN ('original', 'revised', 'belated')),
      regime TEXT NOT NULL CHECK(regime IN ('new', 'old')),
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'submitted', 'e_verified', 'under_review', 'approved', 'defective', 'rejected', 'processed')),
      refund_status TEXT NOT NULL DEFAULT 'not_applicable' CHECK(refund_status IN ('not_applicable', 'no_demand_no_refund', 'pending_assessment', 'refund_initiated', 'refund_credited', 'tax_due')),
      ack_number TEXT UNIQUE,
      summary_json TEXT NOT NULL DEFAULT '{}',
      e_verified INTEGER NOT NULL DEFAULT 0,
      e_verify_method TEXT,
      e_verified_at TEXT,
      submitted_at TEXT,
      reviewed_by INTEGER REFERENCES users(id),
      officer_remarks TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tax_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assessment_year TEXT NOT NULL,
      return_id INTEGER REFERENCES tax_returns(id) ON DELETE SET NULL,
      payment_type TEXT NOT NULL CHECK(payment_type IN ('tds', 'tcs', 'advance_tax', 'self_assessment')),
      challan_number TEXT NOT NULL UNIQUE,
      bsr_code TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'UPI',
      status TEXT NOT NULL DEFAULT 'SUCCESS' CHECK(status IN ('PENDING', 'SUCCESS', 'FAILED')),
      paid_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      return_id INTEGER REFERENCES tax_returns(id) ON DELETE SET NULL,
      assessment_year TEXT NOT NULL,
      issued_by INTEGER REFERENCES users(id),
      notice_number TEXT NOT NULL UNIQUE,
      notice_type TEXT NOT NULL,
      section_code TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      demand_amount REAL NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'responded', 'resolved', 'closed')),
      taxpayer_response TEXT,
      response_doc_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
      responded_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS grievances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ticket_number TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'resolved', 'closed')),
      resolution_notes TEXT,
      resolved_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      user_role TEXT NOT NULL,
      user_pan TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}
