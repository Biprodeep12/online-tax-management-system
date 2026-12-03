import PDFDocument from 'pdfkit';

function formatInr(amount) {
  return `Rs. ${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function drawHeader(doc, title, subtitle) {
  doc
    .font('Helvetica-Bold')
    .fontSize(16)
    .fillColor('#0F172A')
    .text('ONLINE INCOME TAX MANAGEMENT SYSTEM (OITMS)', { align: 'left' });
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#475569')
    .text(subtitle, { align: 'left' });
  doc.moveDown(0.5);
  doc
    .strokeColor('#CBD5E1')
    .lineWidth(1)
    .moveTo(50, doc.y)
    .lineTo(545, doc.y)
    .stroke();
  doc.moveDown(0.8);
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#0F172A').text(title);
  doc.moveDown(0.5);
}

function drawKeyValueRow(doc, label, value, bold = false) {
  const y = doc.y;
  doc.font('Helvetica').fontSize(10).fillColor('#475569').text(label, 50, y, { width: 250 });
  doc
    .font(bold ? 'Helvetica-Bold' : 'Helvetica')
    .fontSize(10)
    .fillColor('#0F172A')
    .text(String(value), 310, y, { width: 235, align: 'right' });
  doc.moveDown(0.35);
}

export function buildAcknowledgementPdf(res, { user, taxReturn }) {
  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="ITR-V-${taxReturn.ack_number || taxReturn.id}.pdf"`
  );
  doc.pipe(res);

  const summary = typeof taxReturn.summary_json === 'string'
    ? JSON.parse(taxReturn.summary_json)
    : taxReturn.summary_json || {};

  drawHeader(
    doc,
    'INDIAN INCOME TAX RETURN VERIFICATION FORM (ITR-V ACKNOWLEDGEMENT)',
    `Assessment Year: ${taxReturn.assessment_year} | Financial Year: ${taxReturn.financial_year}`
  );

  drawKeyValueRow(doc, 'Acknowledgement Number', taxReturn.ack_number || 'PENDING', true);
  drawKeyValueRow(doc, 'Taxpayer Name', user.name, true);
  drawKeyValueRow(doc, 'Permanent Account Number (PAN)', user.pan, true);
  drawKeyValueRow(doc, 'ITR Form & Filing Type', `${taxReturn.itr_form} (${taxReturn.filing_type.toUpperCase()})`);
  drawKeyValueRow(doc, 'Tax Regime Opted', `${taxReturn.regime.toUpperCase()} REGIME`);
  drawKeyValueRow(doc, 'Return Status', taxReturn.status.toUpperCase());
  drawKeyValueRow(doc, 'Submitted Timestamp', taxReturn.submitted_at || taxReturn.created_at);
  drawKeyValueRow(
    doc,
    'E-Verification Status',
    taxReturn.e_verified ? `Verified via ${taxReturn.e_verify_method} at ${taxReturn.e_verified_at}` : 'Pending E-Verification'
  );

  doc.moveDown(0.8);
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text('COMPUTATION SUMMARY');
  doc.moveDown(0.4);

  drawKeyValueRow(doc, 'Gross Total Income', formatInr(summary.grossTotalIncome));
  drawKeyValueRow(doc, 'Total Deductions Claimed', formatInr(summary.totalDeductions));
  drawKeyValueRow(doc, 'Net Taxable Income', formatInr(summary.netTaxableIncome), true);
  drawKeyValueRow(doc, 'Total Tax, Surcharge & Cess Liability', formatInr(summary.totalTaxLiability));
  drawKeyValueRow(doc, 'Total Taxes Paid (TDS / TCS / Advance / Self)', formatInr(summary.totalTaxesPaid));
  drawKeyValueRow(doc, 'Net Tax Payable', formatInr(summary.netTaxPayable), true);
  drawKeyValueRow(doc, 'Refund Claimed / Due', formatInr(summary.refundDue), true);

  doc.moveDown(1.5);
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#64748B')
    .text(
      'This is a system-generated acknowledgement from the Online Income Tax Management System (OITMS) prototype.',
      { align: 'left' }
    );

  doc.end();
}

export function buildPaymentReceiptPdf(res, { user, payment }) {
  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="Challan-${payment.challan_number}.pdf"`
  );
  doc.pipe(res);

  drawHeader(
    doc,
    'CHALLAN NO. ITNS 280 - TAX PAYMENT RECEIPT',
    `Assessment Year: ${payment.assessment_year} | Payment Status: ${payment.status}`
  );

  drawKeyValueRow(doc, 'Challan Identification Number (CIN / CRN)', payment.challan_number, true);
  drawKeyValueRow(doc, 'BSR Code', payment.bsr_code);
  drawKeyValueRow(doc, 'Taxpayer Name', user.name);
  drawKeyValueRow(doc, 'PAN', user.pan, true);
  drawKeyValueRow(doc, 'Payment Type', payment.payment_type.replace('_', ' ').toUpperCase());
  drawKeyValueRow(doc, 'Payment Mode', payment.payment_mode);
  drawKeyValueRow(doc, 'Date & Time of Deposit', payment.paid_at);
  drawKeyValueRow(doc, 'Total Amount Paid', formatInr(payment.amount), true);

  doc.moveDown(1.5);
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#64748B')
    .text(
      'Generated via OITMS Simulated Payment Gateway. Card and banking credentials are never stored (PCI-DSS compliant).',
      { align: 'left' }
    );

  doc.end();
}

export function buildTaxComputationPdf(res, { user, assessmentYear, comparison }) {
  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="Tax-Computation-${user.pan}-${assessmentYear.replace(/\s+/g, '-')}.pdf"`
  );
  doc.pipe(res);

  drawHeader(
    doc,
    `TAX COMPUTATION SHEET - ${assessmentYear}`,
    `Taxpayer: ${user.name} (${user.pan}) | Recommended ITR Form: ${comparison.itrRecommendation.form}`
  );

  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#0F172A')
    .text(
      `Recommended Regime: ${comparison.recommendedRegime.toUpperCase()} REGIME (Saves ${formatInr(comparison.savings)})`
    );
  doc.moveDown(0.6);

  for (const label of ['newRegime', 'oldRegime']) {
    const r = comparison[label];
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#1E293B')
      .text(`${r.regime.toUpperCase()} TAX REGIME BREAKDOWN`);
    doc.moveDown(0.3);
    drawKeyValueRow(doc, 'Gross Total Income', formatInr(r.grossTotalIncome));
    drawKeyValueRow(doc, 'Standard Deduction', formatInr(r.standardDeduction));
    drawKeyValueRow(doc, 'Chapter VI-A Deductions', formatInr(r.chapter6ADeductions));
    drawKeyValueRow(doc, 'Net Taxable Income', formatInr(r.netTaxableIncome), true);
    drawKeyValueRow(doc, 'Slab Tax', formatInr(r.slabTax));
    drawKeyValueRow(doc, 'Section 87A Rebate', formatInr(r.rebate87A));
    drawKeyValueRow(doc, 'Surcharge', formatInr(r.surcharge));
    drawKeyValueRow(doc, 'Health & Education Cess (4%)', formatInr(r.cess));
    drawKeyValueRow(doc, 'Total Tax Liability', formatInr(r.totalTaxLiability), true);
    drawKeyValueRow(doc, 'Total Taxes Paid', formatInr(r.totalTaxesPaid));
    drawKeyValueRow(doc, 'Net Payable / Refund Due', r.refundDue > 0 ? `Refund ${formatInr(r.refundDue)}` : formatInr(r.netTaxPayable), true);
    doc.moveDown(0.8);
  }

  doc.end();
}
