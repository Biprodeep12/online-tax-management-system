import { db, initSchema } from './database.js';
import { hashPassword, encryptText, maskAccountNumber } from '../services/crypto.js';
import { recordAudit, createNotification } from '../services/audit.js';

const DEFAULT_RULES = [
  // AY 2025-26 (FY 2024-25)
  {
    assessment_year: 'AY 2025-26',
    financial_year: 'FY 2024-25',
    regime: 'new',
    standard_deduction: 75000,
    rebate_limit: 700000,
    rebate_max: 25000,
    cess_rate: 0.04,
    late_fee_234f: 5000,
    due_date: '2025-07-31',
    slabs: [
      { min: 0, max: 300000, rate: 0 },
      { min: 300000, max: 700000, rate: 0.05 },
      { min: 700000, max: 1000000, rate: 0.1 },
      { min: 1000000, max: 1200000, rate: 0.15 },
      { min: 1200000, max: 1500000, rate: 0.2 },
      { min: 1500000, max: null, rate: 0.3 },
    ],
    deduction_limits: {
      '80CCD(2)': 100000,
    },
    surcharge: [
      { min: 5000000, max: 10000000, rate: 0.1 },
      { min: 10000000, max: 20000000, rate: 0.15 },
      { min: 20000000, max: null, rate: 0.25 },
    ],
  },
  {
    assessment_year: 'AY 2025-26',
    financial_year: 'FY 2024-25',
    regime: 'old',
    standard_deduction: 50000,
    rebate_limit: 500000,
    rebate_max: 12500,
    cess_rate: 0.04,
    late_fee_234f: 5000,
    due_date: '2025-07-31',
    slabs: [
      { min: 0, max: 250000, rate: 0 },
      { min: 250000, max: 500000, rate: 0.05 },
      { min: 500000, max: 1000000, rate: 0.2 },
      { min: 1000000, max: null, rate: 0.3 },
    ],
    deduction_limits: {
      '80C': 150000,
      '80CCD(1B)': 50000,
      '80D': 50000,
      '24(b)': 200000,
      '80E': 500000,
      '80G': 200000,
      '80TTA': 10000,
    },
    surcharge: [
      { min: 5000000, max: 10000000, rate: 0.1 },
      { min: 10000000, max: 20000000, rate: 0.15 },
      { min: 20000000, max: 50000000, rate: 0.25 },
      { min: 50000000, max: null, rate: 0.37 },
    ],
  },
  // AY 2026-27 (FY 2025-26)
  {
    assessment_year: 'AY 2026-27',
    financial_year: 'FY 2025-26',
    regime: 'new',
    standard_deduction: 75000,
    rebate_limit: 1200000,
    rebate_max: 60000,
    cess_rate: 0.04,
    late_fee_234f: 5000,
    due_date: '2026-07-31',
    slabs: [
      { min: 0, max: 400000, rate: 0 },
      { min: 400000, max: 800000, rate: 0.05 },
      { min: 800000, max: 1200000, rate: 0.1 },
      { min: 1200000, max: 1600000, rate: 0.15 },
      { min: 1600000, max: 2000000, rate: 0.2 },
      { min: 2000000, max: 2400000, rate: 0.25 },
      { min: 2400000, max: null, rate: 0.3 },
    ],
    deduction_limits: {
      '80CCD(2)': 150000,
    },
    surcharge: [
      { min: 5000000, max: 10000000, rate: 0.1 },
      { min: 10000000, max: 20000000, rate: 0.15 },
      { min: 20000000, max: null, rate: 0.25 },
    ],
  },
  {
    assessment_year: 'AY 2026-27',
    financial_year: 'FY 2025-26',
    regime: 'old',
    standard_deduction: 50000,
    rebate_limit: 500000,
    rebate_max: 12500,
    cess_rate: 0.04,
    late_fee_234f: 5000,
    due_date: '2026-07-31',
    slabs: [
      { min: 0, max: 250000, rate: 0 },
      { min: 250000, max: 500000, rate: 0.05 },
      { min: 500000, max: 1000000, rate: 0.2 },
      { min: 1000000, max: null, rate: 0.3 },
    ],
    deduction_limits: {
      '80C': 150000,
      '80CCD(1B)': 50000,
      '80D': 50000,
      '24(b)': 200000,
      '80E': 500000,
      '80G': 200000,
      '80TTA': 10000,
    },
    surcharge: [
      { min: 5000000, max: 10000000, rate: 0.1 },
      { min: 10000000, max: 20000000, rate: 0.15 },
      { min: 20000000, max: 50000000, rate: 0.25 },
      { min: 50000000, max: null, rate: 0.37 },
    ],
  },
];

export function seedDatabase() {
  initSchema();

  const existingRuleCount = db.prepare('SELECT COUNT(*) as c FROM tax_rules').get().c;
  if (existingRuleCount === 0) {
    const insertRule = db.prepare(`
      INSERT INTO tax_rules (
        assessment_year, financial_year, regime, standard_deduction, rebate_limit, rebate_max,
        cess_rate, late_fee_234f, due_date, slabs_json, deduction_limits_json, surcharge_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const r of DEFAULT_RULES) {
      insertRule.run(
        r.assessment_year,
        r.financial_year,
        r.regime,
        r.standard_deduction,
        r.rebate_limit,
        r.rebate_max,
        r.cess_rate,
        r.late_fee_234f,
        r.due_date,
        JSON.stringify(r.slabs),
        JSON.stringify(r.deduction_limits),
        JSON.stringify(r.surcharge)
      );
    }
  }

  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (userCount > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (
      name, pan, dob, mobile, email, password_hash, role, status, is_verified,
      address, residential_status, last_activity_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, 'Resident', datetime('now'))
  `);

  const taxpayer1 = insertUser.run(
    'Rajesh Sharma',
    'ABCDE1234F',
    '1992-05-14',
    '9876543210',
    'rajesh.sharma@example.com',
    hashPassword('Taxpayer@123'),
    'taxpayer',
    '42B Sector V, Salt Lake, Kolkata, West Bengal 700091'
  ).lastInsertRowid;

  const taxpayer2 = insertUser.run(
    'Priya Nair',
    'PQRST4321K',
    '1995-09-22',
    '9830011223',
    'priya.nair@example.com',
    hashPassword('Taxpayer@123'),
    'taxpayer',
    '18 Park Street, Kolkata, West Bengal 700016'
  ).lastInsertRowid;

  const officerId = insertUser.run(
    'Arvind Verma (ITO)',
    'OFFCR5678G',
    '1984-03-11',
    '9811122233',
    'officer.verma@oitms.gov.in',
    hashPassword('Officer@123'),
    'tax_officer',
    'Aayakar Bhawan, P-7 Chowringhee Square, Kolkata 700069'
  ).lastInsertRowid;

  const adminId = insertUser.run(
    'Meera Iyer (Admin)',
    'ADMIN9999Z',
    '1988-11-04',
    '9822233344',
    'admin@oitms.gov.in',
    hashPassword('Admin@123'),
    'admin',
    'Central Board IT Systems Directorate, New Delhi 110001'
  ).lastInsertRowid;

  // Bank accounts
  db.prepare(`
    INSERT INTO bank_accounts (user_id, account_holder, account_number_masked, account_number_enc, ifsc, bank_name, account_type, is_primary, verified)
    VALUES (?, ?, ?, ?, ?, ?, 'Savings', 1, 1)
  `).run(
    taxpayer1,
    'Rajesh Sharma',
    maskAccountNumber('309184726150'),
    encryptText('309184726150'),
    'SBIN0004123',
    'State Bank of India'
  );

  db.prepare(`
    INSERT INTO bank_accounts (user_id, account_holder, account_number_masked, account_number_enc, ifsc, bank_name, account_type, is_primary, verified)
    VALUES (?, ?, ?, ?, ?, ?, 'Savings', 1, 1)
  `).run(
    taxpayer2,
    'Priya Nair',
    maskAccountNumber('501002948112'),
    encryptText('501002948112'),
    'HDFC0001245',
    'HDFC Bank'
  );

  // Sample Income & Deductions for Rajesh Sharma (AY 2026-27 active workspace)
  const insertIncome = db.prepare(`
    INSERT INTO income_entries (user_id, assessment_year, head, employer_or_source, tan_or_ref, gross_amount, exempt_amount, net_amount, tds_deducted, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertIncome.run(
    taxpayer1,
    'AY 2026-27',
    'salary',
    'TechNova Solutions Pvt Ltd',
    'CALT04821B',
    1380000,
    120000,
    1260000,
    92000,
    JSON.stringify({ form16: true, basic: 720000, hra: 120000, specialAllowance: 540000 })
  );

  insertIncome.run(
    taxpayer1,
    'AY 2026-27',
    'other',
    'SBI Savings & Fixed Deposit Interest',
    'SBIN-INT-26',
    42000,
    0,
    42000,
    4200,
    JSON.stringify({ category: 'Interest Income' })
  );

  const insertDeduction = db.prepare(`
    INSERT INTO deduction_entries (user_id, assessment_year, section, description, claimed_amount, eligible_amount)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertDeduction.run(taxpayer1, 'AY 2026-27', '80C', 'EPF, ELSS Mutual Funds & PPF Contribution', 150000, 150000);
  insertDeduction.run(taxpayer1, 'AY 2026-27', '80D', 'Family Floater Health Insurance Premium', 28000, 28000);
  insertDeduction.run(taxpayer1, 'AY 2026-27', '80CCD(1B)', 'National Pension System Tier-1', 50000, 50000);

  // Sample Income for AY 2025-26 (previously filed & processed with refund)
  insertIncome.run(
    taxpayer1,
    'AY 2025-26',
    'salary',
    'TechNova Solutions Pvt Ltd',
    'CALT04821B',
    1150000,
    0,
    1150000,
    78000,
    JSON.stringify({ form16: true })
  );

  // Sample income for Priya Nair (AY 2026-27, pending officer verification)
  insertIncome.run(
    taxpayer2,
    'AY 2026-27',
    'salary',
    'Bengal FinServe Ltd',
    'CALB09122E',
    1650000,
    0,
    1650000,
    132000,
    JSON.stringify({ form16: true })
  );

  // Seed historical processed return for Rajesh Sharma (AY 2025-26)
  db.prepare(`
    INSERT INTO tax_returns (
      user_id, assessment_year, financial_year, itr_form, filing_type, regime, status, refund_status,
      ack_number, summary_json, e_verified, e_verify_method, e_verified_at, submitted_at, reviewed_by, officer_remarks
    ) VALUES (?, 'AY 2025-26', 'FY 2024-25', 'ITR-1 (Sahaj)', 'original', 'new', 'processed', 'refund_credited',
      'ITR-2526-88412039', ?, 1, 'Aadhaar OTP', '2025-07-18T11:20:00Z', '2025-07-18T11:15:00Z', ?, 'TDS verified with Form 26AS. Refund credited.')
  `).run(
    taxpayer1,
    JSON.stringify({
      grossTotalIncome: 1150000,
      totalDeductions: 75000,
      netTaxableIncome: 1075000,
      totalTaxLiability: 63700,
      totalTaxesPaid: 78000,
      netTaxPayable: 0,
      refundDue: 14300,
    }),
    officerId
  );

  // Seed submitted e-verified return for Priya Nair (AY 2026-27) in verification queue
  const priyaReturnId = db.prepare(`
    INSERT INTO tax_returns (
      user_id, assessment_year, financial_year, itr_form, filing_type, regime, status, refund_status,
      ack_number, summary_json, e_verified, e_verify_method, e_verified_at, submitted_at
    ) VALUES (?, 'AY 2026-27', 'FY 2025-26', 'ITR-1 (Sahaj)', 'original', 'new', 'e_verified', 'pending_assessment',
      'ITR-2627-55190421', ?, 1, 'Aadhaar OTP', datetime('now', '-2 days'), datetime('now', '-2 days'))
  `).run(
    taxpayer2,
    JSON.stringify({
      grossTotalIncome: 1650000,
      totalDeductions: 75000,
      netTaxableIncome: 1575000,
      totalTaxLiability: 120900,
      totalTaxesPaid: 132000,
      netTaxPayable: 0,
      refundDue: 11100,
    })
  ).lastInsertRowid;

  // Payment record for Rajesh (AY 2025-26)
  db.prepare(`
    INSERT INTO tax_payments (user_id, assessment_year, payment_type, challan_number, bsr_code, amount, payment_mode, status, paid_at)
    VALUES (?, 'AY 2025-26', 'self_assessment', 'CHL-2025-901244', '0004321', 5200, 'UPI', 'SUCCESS', '2025-07-10T14:30:00Z')
  `).run(taxpayer1);

  // Sample Notice for Rajesh Sharma
  db.prepare(`
    INSERT INTO notices (
      user_id, return_id, assessment_year, issued_by, notice_number, notice_type, section_code,
      subject, message, demand_amount, due_date, status
    ) VALUES (?, ?, 'AY 2026-27', ?, 'NTC-2026-10492', 'Information Mismatch', '143(1)(a)',
      'Savings Interest Reporting Verification',
      'Please ensure all interest income from savings and fixed deposit accounts matches your Annual Information Statement (AIS) prior to final submission for AY 2026-27.',
      0, '2026-12-30', 'open')
  `).run(taxpayer1, priyaReturnId, officerId);

  // Sample Grievance Ticket
  db.prepare(`
    INSERT INTO grievances (user_id, ticket_number, category, subject, description, status)
    VALUES (?, 'GRV-2026-4401', 'TDS Reconciliation', 'Delay in Form 16 Part A reflection',
      'Employer filed Q4 TDS statement last week; confirming when updated credit reflects in tax summary.', 'in_progress')
  `).run(taxpayer1);

  // Notifications
  createNotification(
    taxpayer1,
    'AY 2026-27 Filing Window Open',
    'Your pre-filled Form 16 salary details for AY 2026-27 are ready for review and computation.',
    'info'
  );
  createNotification(
    taxpayer1,
    'Notice Received: NTC-2026-10492',
    'Advisory notice u/s 143(1)(a) requires response by 2026-12-30.',
    'warning'
  );
  createNotification(
    officerId,
    '1 Return Awaiting Verification',
    'Return ITR-2627-55190421 (Priya Nair) is e-verified and queued for review.',
    'info'
  );

  recordAudit({
    userId: adminId,
    userRole: 'admin',
    userPan: 'ADMIN9999Z',
    action: 'SYSTEM_SEED',
    entityType: 'system',
    details: { message: 'Initialized OITMS database with default AY 2025-26 & AY 2026-27 rules and demo records.' },
  });
}
