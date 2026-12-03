import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2, Wallet, ReceiptText, Landmark } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatInr, formatDate } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  SectionHeader,
  Select,
} from '../components/UiPrimitives';

const HEAD_LABELS = {
  salary: 'Salary (Form 16)',
  house_property: 'House Property',
  business: 'Business / Profession',
  capital_gains: 'Capital Gains',
  other: 'Other Sources',
};

const DEDUCTION_SECTIONS = [
  { code: '80C', label: 'Section 80C (PPF, ELSS, LIC, EPF)' },
  { code: '80CCD(1B)', label: 'Section 80CCD(1B) (NPS Tier-1)' },
  { code: '80CCD(2)', label: 'Section 80CCD(2) (Employer NPS)' },
  { code: '80D', label: 'Section 80D (Health Insurance)' },
  { code: '24(b)', label: 'Section 24(b) (Home Loan Interest)' },
  { code: '80E', label: 'Section 80E (Education Loan Interest)' },
  { code: '80G', label: 'Section 80G (Eligible Donations)' },
  { code: '80TTA', label: 'Section 80TTA (Savings Interest)' },
];

export function IncomePage() {
  const { assessmentYear, showToast } = useAuth();
  const [tab, setTab] = useState('incomes'); // incomes | deductions | credits
  const [data, setData] = useState({ incomes: [], deductions: [], taxesPaid: [], deductionLimits: {} });
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [incomeModal, setIncomeModal] = useState(false);
  const [deductionModal, setDeductionModal] = useState(false);
  const [creditModal, setCreditModal] = useState(false);

  const [incForm, setIncForm] = useState({
    head: 'salary',
    employer_or_source: '',
    tan_or_ref: '',
    gross_amount: '',
    exempt_amount: '0',
    tds_deducted: '0',
    presumptive: false,
  });

  const [dedForm, setDedForm] = useState({
    section: '80C',
    description: '',
    claimed_amount: '',
    document_id: '',
  });

  const [creditForm, setCreditForm] = useState({
    payment_type: 'advance_tax',
    challan_number: '',
    bsr_code: '0004321',
    amount: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [incRes, docRes] = await Promise.all([
        apiRequest(`/api/income?ay=${encodeURIComponent(assessmentYear)}`),
        apiRequest(`/api/documents?ay=${encodeURIComponent(assessmentYear)}`),
      ]);
      setData(incRes);
      setDocs(docRes.documents || []);
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setLoading(false);
    }
  }, [assessmentYear, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function submitIncome(e) {
    e.preventDefault();
    try {
      await apiRequest('/api/income/entries', {
        method: 'POST',
        body: {
          assessment_year: assessmentYear,
          head: incForm.head,
          employer_or_source: incForm.employer_or_source,
          tan_or_ref: incForm.tan_or_ref,
          gross_amount: Number(incForm.gross_amount),
          exempt_amount: Number(incForm.exempt_amount || 0),
          tds_deducted: Number(incForm.tds_deducted || 0),
          metadata: incForm.head === 'business' ? { presumptive: incForm.presumptive } : {},
        },
      });
      setIncomeModal(false);
      setIncForm({
        head: 'salary',
        employer_or_source: '',
        tan_or_ref: '',
        gross_amount: '',
        exempt_amount: '0',
        tds_deducted: '0',
        presumptive: false,
      });
      showToast('Income entry added.');
      loadAll();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function submitDeduction(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/income/deductions', {
        method: 'POST',
        body: {
          assessment_year: assessmentYear,
          ...dedForm,
          claimed_amount: Number(dedForm.claimed_amount),
          document_id: dedForm.document_id || null,
        },
      });
      setDeductionModal(false);
      setDedForm({ section: '80C', description: '', claimed_amount: '', document_id: '' });
      showToast(res.message);
      loadAll();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function submitCredit(e) {
    e.preventDefault();
    try {
      await apiRequest('/api/income/taxes-paid', {
        method: 'POST',
        body: {
          assessment_year: assessmentYear,
          ...creditForm,
          amount: Number(creditForm.amount),
        },
      });
      setCreditModal(false);
      setCreditForm({ payment_type: 'advance_tax', challan_number: '', bsr_code: '0004321', amount: '' });
      showToast('Pre-paid tax credit recorded.');
      loadAll();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function deleteIncome(id) {
    await apiRequest(`/api/income/entries/${id}`, { method: 'DELETE' });
    showToast('Income entry removed.');
    loadAll();
  }

  async function deleteDeduction(id) {
    await apiRequest(`/api/income/deductions/${id}`, { method: 'DELETE' });
    showToast('Deduction removed.');
    loadAll();
  }

  const totalGross = data.incomes.reduce((sum, i) => sum + Number(i.net_amount || 0), 0);
  const totalDed = data.deductions.reduce((sum, d) => sum + Number(d.eligible_amount || 0), 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Income & Deductions"
        subtitle={`Manage income heads, Form 16 details, Chapter VI-A deductions & tax credits for ${assessmentYear}`}
        action={
          tab === 'incomes' ? (
            <Button onClick={() => setIncomeModal(true)}>
              <Plus className="w-4 h-4" /> Add Income
            </Button>
          ) : tab === 'deductions' ? (
            <Button onClick={() => setDeductionModal(true)}>
              <Plus className="w-4 h-4" /> Claim Deduction
            </Button>
          ) : (
            <Button onClick={() => setCreditModal(true)}>
              <Plus className="w-4 h-4" /> Record Tax Credit
            </Button>
          )
        }
      />

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-px">
        {[
          { id: 'incomes', label: `Income Sources (${data.incomes.length})`, icon: Wallet },
          { id: 'deductions', label: `Deductions (${data.deductions.length})`, icon: ReceiptText },
          { id: 'credits', label: `TDS / Advance Tax (${data.taxesPaid.length})`, icon: Landmark },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition cursor-pointer ${
                tab === t.id
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-400">Loading records...</div>
      ) : tab === 'incomes' ? (
        <Card className="overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Net Income Across All Heads</span>
            <span className="text-sm font-semibold font-mono-num text-slate-900">{formatInr(totalGross)}</span>
          </div>
          {data.incomes.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="No income entries yet"
              description={`Add salary (Form 16), house property, capital gains, or other sources for ${assessmentYear}.`}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-xs text-slate-500">
                    <th className="px-5 py-3 font-medium">Head</th>
                    <th className="px-5 py-3 font-medium">Employer / Source</th>
                    <th className="px-5 py-3 font-medium">TAN / Ref</th>
                    <th className="px-5 py-3 font-medium text-right">Gross</th>
                    <th className="px-5 py-3 font-medium text-right">Exempt</th>
                    <th className="px-5 py-3 font-medium text-right">TDS</th>
                    <th className="px-5 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.incomes.map((inc) => (
                    <tr key={inc.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <Badge tone="neutral">{HEAD_LABELS[inc.head] || inc.head}</Badge>
                      </td>
                      <td className="px-5 py-3 font-medium text-slate-900">{inc.employer_or_source}</td>
                      <td className="px-5 py-3 font-mono-num text-xs text-slate-500">{inc.tan_or_ref || '—'}</td>
                      <td className="px-5 py-3 text-right font-mono-num">{formatInr(inc.gross_amount)}</td>
                      <td className="px-5 py-3 text-right font-mono-num text-slate-500">{formatInr(inc.exempt_amount)}</td>
                      <td className="px-5 py-3 text-right font-mono-num text-emerald-700">{formatInr(inc.tds_deducted)}</td>
                      <td className="px-5 py-3 text-right">
                        <button
                          onClick={() => deleteIncome(inc.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 cursor-pointer"
                          title="Delete entry"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : tab === 'deductions' ? (
        <Card className="overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Total Eligible Chapter VI-A Deductions (Old Regime)</span>
            <span className="text-sm font-semibold font-mono-num text-slate-900">{formatInr(totalDed)}</span>
          </div>
          {data.deductions.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title="No deductions claimed"
              description="Add Section 80C, 80D, NPS 80CCD(1B), or home loan interest deductions."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-xs text-slate-500">
                    <th className="px-5 py-3 font-medium">Section</th>
                    <th className="px-5 py-3 font-medium">Description</th>
                    <th className="px-5 py-3 font-medium">Linked Proof</th>
                    <th className="px-5 py-3 font-medium text-right">Claimed</th>
                    <th className="px-5 py-3 font-medium text-right">Eligible</th>
                    <th className="px-5 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.deductions.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3"><Badge tone="info">{d.section}</Badge></td>
                      <td className="px-5 py-3 text-slate-900">{d.description}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">{d.document_name || 'Self-declared'}</td>
                      <td className="px-5 py-3 text-right font-mono-num">{formatInr(d.claimed_amount)}</td>
                      <td className="px-5 py-3 text-right font-mono-num font-medium text-emerald-700">
                        {formatInr(d.eligible_amount)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          onClick={() => deleteDeduction(d.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {data.taxesPaid.length === 0 ? (
            <EmptyState
              icon={Landmark}
              title="No external tax challans recorded"
              description="Salary TDS is captured in Income Sources; record extra Advance Tax or TCS here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-xs text-slate-500">
                    <th className="px-5 py-3 font-medium">Challan No</th>
                    <th className="px-5 py-3 font-medium">Type</th>
                    <th className="px-5 py-3 font-medium">BSR Code</th>
                    <th className="px-5 py-3 font-medium">Date</th>
                    <th className="px-5 py-3 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.taxesPaid.map((p) => (
                    <tr key={p.id}>
                      <td className="px-5 py-3 font-mono-num text-xs font-medium">{p.challan_number}</td>
                      <td className="px-5 py-3"><Badge>{p.payment_type.replace('_', ' ')}</Badge></td>
                      <td className="px-5 py-3 font-mono-num text-xs text-slate-500">{p.bsr_code}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">{formatDate(p.paid_at)}</td>
                      <td className="px-5 py-3 text-right font-mono-num font-medium">{formatInr(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Add Income Modal */}
      <Modal open={incomeModal} onClose={() => setIncomeModal(false)} title="Add Income Entry" subtitle={`Assessment Year ${assessmentYear}`}>
        <form onSubmit={submitIncome} className="space-y-3.5">
          <Field label="Income Head">
            <Select value={incForm.head} onChange={(e) => setIncForm({ ...incForm, head: e.target.value })}>
              {Object.entries(HEAD_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
          </Field>
          <Field label="Employer / Payer / Source Name">
            <Input
              placeholder="e.g. Infosys Ltd or HDFC FD"
              value={incForm.employer_or_source}
              onChange={(e) => setIncForm({ ...incForm, employer_or_source: e.target.value })}
              required
            />
          </Field>
          <Field label="Employer TAN / Reference Number">
            <Input
              placeholder="e.g. CALT04821B"
              className="uppercase font-mono-num"
              value={incForm.tan_or_ref}
              onChange={(e) => setIncForm({ ...incForm, tan_or_ref: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Gross Amount (₹)">
              <Input
                type="number"
                min="0"
                step="1"
                value={incForm.gross_amount}
                onChange={(e) => setIncForm({ ...incForm, gross_amount: e.target.value })}
                required
              />
            </Field>
            <Field label="Exempt (HRA/LTA)">
              <Input
                type="number"
                min="0"
                step="1"
                value={incForm.exempt_amount}
                onChange={(e) => setIncForm({ ...incForm, exempt_amount: e.target.value })}
              />
            </Field>
            <Field label="TDS Deducted (₹)">
              <Input
                type="number"
                min="0"
                step="1"
                value={incForm.tds_deducted}
                onChange={(e) => setIncForm({ ...incForm, tds_deducted: e.target.value })}
              />
            </Field>
          </div>
          {incForm.head === 'business' && (
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={incForm.presumptive}
                onChange={(e) => setIncForm({ ...incForm, presumptive: e.target.checked })}
              />
              Presumptive Taxation u/s 44AD / 44ADA (recommends ITR-4 Sugam)
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setIncomeModal(false)}>Cancel</Button>
            <Button type="submit">Save Income</Button>
          </div>
        </form>
      </Modal>

      {/* Add Deduction Modal */}
      <Modal open={deductionModal} onClose={() => setDeductionModal(false)} title="Claim Deduction" subtitle={`Statutory cap checked automatically for ${assessmentYear}`}>
        <form onSubmit={submitDeduction} className="space-y-3.5">
          <Field
            label="Section"
            hint={
              data.deductionLimits[dedForm.section]
                ? `Configured ceiling: ${formatInr(data.deductionLimits[dedForm.section])}`
                : undefined
            }
          >
            <Select value={dedForm.section} onChange={(e) => setDedForm({ ...dedForm, section: e.target.value })}>
              {DEDUCTION_SECTIONS.map((s) => (
                <option key={s.code} value={s.code}>{s.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Investment / Expense Description">
            <Input
              placeholder="e.g. PPF & ELSS Tax Saver"
              value={dedForm.description}
              onChange={(e) => setDedForm({ ...dedForm, description: e.target.value })}
              required
            />
          </Field>
          <Field label="Claimed Amount (₹)">
            <Input
              type="number"
              min="1"
              value={dedForm.claimed_amount}
              onChange={(e) => setDedForm({ ...dedForm, claimed_amount: e.target.value })}
              required
            />
          </Field>
          <Field label="Attach Supporting Proof (from Documents Vault)">
            <Select value={dedForm.document_id} onChange={(e) => setDedForm({ ...dedForm, document_id: e.target.value })}>
              <option value="">None / Link later</option>
              {docs.map((d) => (
                <option key={d.id} value={d.id}>{d.original_name} ({d.category})</option>
              ))}
            </Select>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDeductionModal(false)}>Cancel</Button>
            <Button type="submit">Save Deduction</Button>
          </div>
        </form>
      </Modal>

      {/* Add Tax Credit Modal */}
      <Modal open={creditModal} onClose={() => setCreditModal(false)} title="Record Tax Credit" subtitle="Record Advance Tax, TCS, or Challan already paid">
        <form onSubmit={submitCredit} className="space-y-3.5">
          <Field label="Tax Type">
            <Select value={creditForm.payment_type} onChange={(e) => setCreditForm({ ...creditForm, payment_type: e.target.value })}>
              <option value="advance_tax">Advance Tax</option>
              <option value="tcs">TCS (Tax Collected at Source)</option>
              <option value="tds">Additional TDS</option>
              <option value="self_assessment">Self-Assessment Tax</option>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Challan Number">
              <Input
                placeholder="CHL-2026-1001"
                value={creditForm.challan_number}
                onChange={(e) => setCreditForm({ ...creditForm, challan_number: e.target.value })}
                required
              />
            </Field>
            <Field label="BSR Code">
              <Input
                placeholder="0004321"
                value={creditForm.bsr_code}
                onChange={(e) => setCreditForm({ ...creditForm, bsr_code: e.target.value })}
                required
              />
            </Field>
          </div>
          <Field label="Amount (₹)">
            <Input
              type="number"
              min="1"
              value={creditForm.amount}
              onChange={(e) => setCreditForm({ ...creditForm, amount: e.target.value })}
              required
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreditModal(false)}>Cancel</Button>
            <Button type="submit">Record Credit</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
