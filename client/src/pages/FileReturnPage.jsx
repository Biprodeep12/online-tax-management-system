import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  FileText,
  Download,
  ShieldCheck,
  Save,
  Send,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, downloadWithAuth } from '../lib/api';
import { formatInr, formatDateTime, STATUS_TONES } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  Field,
  Input,
  Modal,
  SectionHeader,
  Select,
} from '../components/UiPrimitives';

export function FileReturnPage({ onNavigate }) {
  const { user, assessmentYear, showToast } = useAuth();
  const [step, setStep] = useState(1);
  const [returns, setReturns] = useState([]);
  const [comparison, setComparison] = useState(null);
  const [regime, setRegime] = useState('new');
  const [filingType, setFilingType] = useState('original');
  const [validation, setValidation] = useState(null);
  const [busy, setBusy] = useState(false);

  const [eVerifyModal, setEVerifyModal] = useState(null);
  const [verifyMethod, setVerifyMethod] = useState('Aadhaar OTP');
  const [verifyOtp, setVerifyOtp] = useState('');
  const [simOtpMsg, setSimOtpMsg] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [retRes, compRes] = await Promise.all([
        apiRequest('/api/returns'),
        apiRequest(`/api/tax/compute?ay=${encodeURIComponent(assessmentYear)}`),
      ]);
      setReturns(retRes.returns || []);
      setComparison(compRes.comparison);
      if (compRes.comparison?.recommendedRegime) {
        setRegime(compRes.comparison.recommendedRegime);
      }
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }, [assessmentYear, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function runValidation() {
    setBusy(true);
    try {
      const res = await apiRequest('/api/returns/validate', {
        method: 'POST',
        body: { assessment_year: assessmentYear, regime, filing_type: filingType },
      });
      setValidation(res);
      setStep(2);
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    setBusy(true);
    try {
      const res = await apiRequest('/api/returns/draft', {
        method: 'POST',
        body: { assessment_year: assessmentYear, regime, filing_type: filingType },
      });
      showToast(res.message);
      loadData();
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function submitReturn() {
    setBusy(true);
    try {
      const res = await apiRequest('/api/returns/submit', {
        method: 'POST',
        body: { assessment_year: assessmentYear, regime, filing_type: filingType },
      });
      showToast(res.message);
      setStep(3);
      await loadData();
      setEVerifyModal(res.taxReturn);
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function sendVerifyOtp() {
    try {
      const res = await apiRequest('/api/auth/request-otp', {
        method: 'POST',
        body: { identifier: user.pan, purpose: 'e_verify' },
      });
      setSimOtpMsg(`Simulated Aadhaar/E-Verify OTP: ${res.simulatedOtp}`);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function completeEVerify(e) {
    e.preventDefault();
    if (!eVerifyModal) return;
    setBusy(true);
    try {
      const res = await apiRequest(`/api/returns/${eVerifyModal.id}/e-verify`, {
        method: 'POST',
        body: { method: verifyMethod, otp: verifyOtp },
      });
      showToast(res.message);
      setEVerifyModal(null);
      setVerifyOtp('');
      setSimOtpMsg('');
      loadData();
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Guided ITR Filing Wizard"
        subtitle={`Prepare, validate, submit & e-verify your return for ${assessmentYear}`}
      />

      {/* Minimalist 3-Step Indicator */}
      <Card className="p-4">
        <div className="grid grid-cols-3 gap-4">
          {[
            { num: 1, title: 'Configure & Regime', desc: 'Select ITR & Regime' },
            { num: 2, title: 'Validate Pre-Fill', desc: 'Check tax & bank status' },
            { num: 3, title: 'Submit & E-Verify', desc: 'Generate ITR-V PDF' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => setStep(s.num)}
              className={`flex items-center gap-3 p-2.5 rounded-lg text-left transition cursor-pointer ${
                step === s.num ? 'bg-slate-900 text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 ${
                  step === s.num ? 'bg-white text-slate-900' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {s.num}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{s.title}</p>
                <p className={`text-[11px] truncate ${step === s.num ? 'text-slate-300' : 'text-slate-400'}`}>
                  {s.desc}
                </p>
              </div>
            </button>
          ))}
        </div>
      </Card>

      {/* Step 1 */}
      {step === 1 && comparison && (
        <Card className="p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Recommended Form: {comparison.itrRecommendation.form}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{comparison.itrRecommendation.reason}</p>
            </div>
            <Badge tone="info">Auto-Selected (FR-5.1)</Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Tax Regime">
              <Select value={regime} onChange={(e) => setRegime(e.target.value)}>
                <option value="new">
                  New Regime — Tax {formatInr(comparison.newRegime.totalTaxLiability)}
                  {comparison.recommendedRegime === 'new' ? ' (Recommended)' : ''}
                </option>
                <option value="old">
                  Old Regime — Tax {formatInr(comparison.oldRegime.totalTaxLiability)}
                  {comparison.recommendedRegime === 'old' ? ' (Recommended)' : ''}
                </option>
              </Select>
            </Field>
            <Field label="Filing Type (FR-5.6)">
              <Select value={filingType} onChange={(e) => setFilingType(e.target.value)}>
                <option value="original">Original Return u/s 139(1)</option>
                <option value="revised">Revised Return u/s 139(5)</option>
                <option value="belated">Belated Return u/s 139(4)</option>
              </Select>
            </Field>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={saveDraft} disabled={busy}>
              <Save className="w-4 h-4" /> Save Draft
            </Button>
            <Button onClick={runValidation} disabled={busy}>
              Continue to Pre-Submission Validation
            </Button>
          </div>
        </Card>
      )}

      {/* Step 2 */}
      {step === 2 && (
        <Card className="p-6 space-y-5">
          <h2 className="text-sm font-semibold text-slate-900">Pre-Submission Validation Checks (FR-5.2)</h2>
          {!validation ? (
            <Button onClick={runValidation}>Run Validation Now</Button>
          ) : (
            <>
              {validation.errors.length > 0 ? (
                <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 space-y-2">
                  <div className="flex items-center gap-2 text-rose-800 text-xs font-semibold">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Action Required Before Submission</span>
                  </div>
                  <ul className="list-disc pl-5 text-xs text-rose-700 space-y-1">
                    {validation.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                  {validation.summary?.netTaxPayable > 0 && (
                    <Button size="sm" onClick={() => onNavigate('payments')}>
                      Pay {formatInr(validation.summary.netTaxPayable)} Now
                    </Button>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-emerald-800 text-xs font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>All mandatory schema, PAN, bank, and tax-balance checks passed! Ready to file.</span>
                </div>
              )}

              {validation.summary && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <div>
                    <p className="text-[11px] text-slate-500">Gross Income</p>
                    <p className="text-sm font-semibold font-mono-num">{formatInr(validation.summary.grossTotalIncome)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Taxable Income</p>
                    <p className="text-sm font-semibold font-mono-num">{formatInr(validation.summary.netTaxableIncome)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Total Tax Liability</p>
                    <p className="text-sm font-semibold font-mono-num">{formatInr(validation.summary.totalTaxLiability)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">
                      {validation.summary.refundDue > 0 ? 'Refund Due' : 'Net Payable'}
                    </p>
                    <p className="text-sm font-semibold font-mono-num text-emerald-700">
                      {formatInr(validation.summary.refundDue > 0 ? validation.summary.refundDue : validation.summary.netTaxPayable)}
                    </p>
                  </div>
                </div>
              )}

              <div className="flex justify-between pt-2">
                <Button variant="secondary" onClick={() => setStep(1)}>Back</Button>
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={saveDraft} disabled={busy}>
                    <Save className="w-4 h-4" /> Save Draft
                  </Button>
                  <Button onClick={submitReturn} disabled={busy || !validation.valid}>
                    <Send className="w-4 h-4" /> Submit Income Tax Return
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      )}

      {/* Filed Returns & Drafts Table */}
      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Your Income Tax Returns</h2>
          <span className="text-xs text-slate-400">{returns.length} record(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-100 text-xs text-slate-500">
                <th className="px-5 py-3 font-medium">Assessment Year</th>
                <th className="px-5 py-3 font-medium">Acknowledgement</th>
                <th className="px-5 py-3 font-medium">Form / Regime</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">E-Verified</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {returns.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/50">
                  <td className="px-5 py-3 font-medium text-slate-900">
                    {r.assessment_year}
                    <span className="block text-[11px] text-slate-400 capitalize">{r.filing_type}</span>
                  </td>
                  <td className="px-5 py-3 font-mono-num text-xs">
                    {r.ack_number || '—'}
                    {r.submitted_at && (
                      <span className="block text-[11px] text-slate-400">{formatDateTime(r.submitted_at)}</span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {r.itr_form} · {r.regime.toUpperCase()}
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone={STATUS_TONES[r.status]}>{r.status.replace('_', ' ')}</Badge>
                  </td>
                  <td className="px-5 py-3 text-xs">
                    {r.e_verified ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <ShieldCheck className="w-3.5 h-3.5" /> {r.e_verify_method}
                      </span>
                    ) : r.status === 'draft' ? (
                      <span className="text-slate-400">Draft</span>
                    ) : (
                      <Button size="sm" variant="accent" onClick={() => setEVerifyModal(r)}>
                        E-Verify Now
                      </Button>
                    )}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {r.status !== 'draft' ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => downloadWithAuth(`/api/returns/${r.id}/pdf`, `ITR-V-${r.ack_number}.pdf`)}
                      >
                        <Download className="w-3.5 h-3.5" /> ITR-V PDF
                      </Button>
                    ) : (
                      <span className="text-xs text-slate-400 inline-flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" /> Resume above
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* E-Verification Modal (FR-5.5) */}
      <Modal
        open={Boolean(eVerifyModal)}
        onClose={() => setEVerifyModal(null)}
        title="E-Verify Income Tax Return (FR-5.5)"
        subtitle={eVerifyModal ? `Acknowledgement No: ${eVerifyModal.ack_number}` : ''}
      >
        <form onSubmit={completeEVerify} className="space-y-4">
          <Field label="Verification Method">
            <Select value={verifyMethod} onChange={(e) => setVerifyMethod(e.target.value)}>
              <option value="Aadhaar OTP">Aadhaar / Registered Mobile OTP</option>
              <option value="Net-Banking EVC">Pre-validated Net-Banking EVC</option>
              <option value="Digital Signature (DSC)">Digital Signature Certificate (DSC)</option>
            </Select>
          </Field>

          {verifyMethod === 'Aadhaar OTP' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Request a 6-digit verification OTP</span>
                <Button type="button" size="sm" variant="secondary" onClick={sendVerifyOtp}>
                  <KeyRound className="w-3.5 h-3.5" /> Send OTP
                </Button>
              </div>
              {simOtpMsg && (
                <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-mono-num text-blue-800">
                  {simOtpMsg}
                </div>
              )}
              <Field label="Enter 6-Digit OTP">
                <Input
                  maxLength={6}
                  placeholder="123456"
                  className="font-mono-num tracking-widest text-center"
                  value={verifyOtp}
                  onChange={(e) => setVerifyOtp(e.target.value)}
                  required
                />
              </Field>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEVerifyModal(null)}>Later</Button>
            <Button type="submit" disabled={busy}>Confirm E-Verification</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
