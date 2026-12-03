import React, { useEffect, useState, useCallback } from 'react';
import { CreditCard, Download, CheckCircle2, Receipt } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, downloadWithAuth } from '../lib/api';
import { formatInr, formatDateTime, STATUS_TONES } from '../lib/format';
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

export function PaymentsPage() {
  const { assessmentYear, showToast } = useAuth();
  const [payments, setPayments] = useState([]);
  const [payableAmount, setPayableAmount] = useState(0);
  const [challanPreview, setChallanPreview] = useState(null);
  const [payModal, setPayModal] = useState(false);

  const [form, setForm] = useState({
    payment_type: 'self_assessment',
    amount: '',
    payment_mode: 'UPI',
  });
  const [upiId, setUpiId] = useState('taxpayer@okaxis');

  const load = useCallback(async () => {
    try {
      const [payRes, compRes] = await Promise.all([
        apiRequest('/api/payments'),
        apiRequest(`/api/tax/compute?ay=${encodeURIComponent(assessmentYear)}`),
      ]);
      setPayments(payRes.payments || []);
      const best =
        compRes.comparison.recommendedRegime === 'old'
          ? compRes.comparison.oldRegime
          : compRes.comparison.newRegime;
      setPayableAmount(best.netTaxPayable || 0);
      if (best.netTaxPayable > 0 && !form.amount) {
        setForm((prev) => ({ ...prev, amount: String(best.netTaxPayable) }));
      }
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }, [assessmentYear, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function generateChallan(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/payments/challan', {
        method: 'POST',
        body: {
          assessment_year: assessmentYear,
          payment_type: form.payment_type,
          amount: Number(form.amount),
        },
      });
      setChallanPreview(res.challan);
      setPayModal(true);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function executePayment(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/payments/pay', {
        method: 'POST',
        body: {
          assessment_year: assessmentYear,
          payment_type: form.payment_type,
          amount: Number(form.amount),
          payment_mode: form.payment_mode,
          challan_number: challanPreview?.crn,
        },
      });
      showToast(res.message);
      setPayModal(false);
      setChallanPreview(null);
      setForm((prev) => ({ ...prev, amount: '' }));
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Tax Payments & Challan 280"
        subtitle={`Pay Advance Tax or Self-Assessment Tax for ${assessmentYear} & download receipts`}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Generate Tax Challan</h2>
            <Badge tone={payableAmount > 0 ? 'warning' : 'success'}>
              {payableAmount > 0 ? `Due: ${formatInr(payableAmount)}` : 'No Balance Due'}
            </Badge>
          </div>

          <form onSubmit={generateChallan} className="space-y-3.5">
            <Field label="Tax Payment Type">
              <Select
                value={form.payment_type}
                onChange={(e) => setForm({ ...form, payment_type: e.target.value })}
              >
                <option value="self_assessment">Self-Assessment Tax (300)</option>
                <option value="advance_tax">Advance Tax (100)</option>
              </Select>
            </Field>
            <Field label="Amount (₹)">
              <Input
                type="number"
                min="1"
                placeholder="Enter amount in INR"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                required
              />
            </Field>
            <Field label="Preferred Payment Mode">
              <Select
                value={form.payment_mode}
                onChange={(e) => setForm({ ...form, payment_mode: e.target.value })}
              >
                <option value="UPI">UPI (BHIM / GPay / PhonePe)</option>
                <option value="Net-Banking">Net-Banking</option>
                <option value="Debit/Credit Card">Debit / Credit Card</option>
              </Select>
            </Field>
            <Button type="submit" className="w-full">
              <CreditCard className="w-4 h-4" /> Proceed to Challan Payment
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-2 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Payment History & Receipts</h2>
            <span className="text-xs text-slate-400">{payments.length} transaction(s)</span>
          </div>

          {payments.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No tax payments yet"
              description="Paid challans and receipts will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-xs text-slate-500">
                    <th className="px-5 py-3 font-medium">Challan / CRN</th>
                    <th className="px-5 py-3 font-medium">AY & Type</th>
                    <th className="px-5 py-3 font-medium">Mode</th>
                    <th className="px-5 py-3 font-medium">Amount</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-5 py-3 font-mono-num text-xs font-medium">
                        {p.challan_number}
                        <span className="block text-[11px] text-slate-400">{formatDateTime(p.paid_at)}</span>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {p.assessment_year}
                        <span className="block capitalize text-slate-400">{p.payment_type.replace('_', ' ')}</span>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{p.payment_mode}</td>
                      <td className="px-5 py-3 font-mono-num font-semibold">{formatInr(p.amount)}</td>
                      <td className="px-5 py-3">
                        <Badge tone={STATUS_TONES[p.status]}>{p.status}</Badge>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => downloadWithAuth(`/api/payments/${p.id}/receipt`, `Challan-${p.challan_number}.pdf`)}
                        >
                          <Download className="w-3.5 h-3.5" /> PDF
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Simulated Payment Gateway Modal (FR-6.2) */}
      <Modal
        open={payModal}
        onClose={() => setPayModal(false)}
        title="OITMS Payment Gateway (Simulated)"
        subtitle={`Challan ITNS 280 · CRN ${challanPreview?.crn || ''}`}
      >
        <form onSubmit={executePayment} className="space-y-4">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500">Taxpayer PAN: {challanPreview?.pan}</p>
              <p className="text-xs text-slate-500">Payment Mode: {form.payment_mode}</p>
            </div>
            <p className="text-xl font-bold font-mono-num text-slate-900">{formatInr(form.amount)}</p>
          </div>

          {form.payment_mode === 'UPI' ? (
            <Field label="UPI VPA ID">
              <Input value={upiId} onChange={(e) => setUpiId(e.target.value)} required />
            </Field>
          ) : (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800">
              PCI-DSS Compliance: Card and banking credentials are tokenized by the gateway and never stored in OITMS.
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPayModal(false)}>Cancel</Button>
            <Button type="submit">
              <CheckCircle2 className="w-4 h-4" /> Authorize & Pay {formatInr(form.amount)}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
