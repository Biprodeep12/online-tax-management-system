import React, { useEffect, useState, useCallback } from 'react';
import { Eye, CheckCircle2, AlertTriangle, XCircle, Send, Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, downloadWithAuth } from '../lib/api';
import { formatInr, formatDate, STATUS_TONES } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  Field,
  Input,
  Modal,
  SectionHeader,
  Select,
  Textarea,
} from '../components/UiPrimitives';

export function OfficerQueuePage() {
  const { showToast } = useAuth();
  const [queue, setQueue] = useState({ returns: [], notices: [], grievances: [] });
  const [filter, setFilter] = useState('all');
  const [inspectData, setInspectData] = useState(null);
  const [remarks, setRemarks] = useState('');

  const [noticeModal, setNoticeModal] = useState(false);
  const [noticeForm, setNoticeForm] = useState({
    taxpayer_pan: '',
    assessment_year: 'AY 2026-27',
    notice_type: 'Information Mismatch',
    section_code: '143(1)(a)',
    subject: '',
    message: '',
    demand_amount: '0',
    due_date: '2026-12-31',
  });

  const load = useCallback(async () => {
    try {
      const res = await apiRequest(`/api/officer/queue?status=${filter}`);
      setQueue(res);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }, [filter, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function openInspect(id) {
    try {
      const res = await apiRequest(`/api/officer/returns/${id}`);
      setInspectData(res);
      setRemarks(res.taxReturn.officer_remarks || '');
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function submitDecision(decision) {
    try {
      const res = await apiRequest(`/api/officer/returns/${inspectData.taxReturn.id}/review`, {
        method: 'POST',
        body: { decision, remarks },
      });
      showToast(res.message);
      setInspectData(null);
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function issueNotice(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/officer/notices', {
        method: 'POST',
        body: noticeForm,
      });
      showToast(res.message);
      setNoticeModal(false);
      setNoticeForm({
        taxpayer_pan: '',
        assessment_year: 'AY 2026-27',
        notice_type: 'Information Mismatch',
        section_code: '143(1)(a)',
        subject: '',
        message: '',
        demand_amount: '0',
        due_date: '2026-12-31',
      });
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function resolveGrievance(id) {
    const notes = window.prompt('Enter resolution note for taxpayer:', 'Reconciled with Form 26AS.');
    if (notes === null) return;
    await apiRequest(`/api/officer/grievances/${id}`, {
      method: 'PATCH',
      body: { status: 'resolved', resolution_notes: notes },
    });
    showToast('Grievance marked resolved.');
    load();
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Tax Officer Verification Queue"
        subtitle="Review submitted returns, approve refunds, issue statutory notices & resolve tickets"
        action={
          <Button onClick={() => setNoticeModal(true)}>
            <Send className="w-4 h-4" /> Issue Notice
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Return Verification Queue (FR-9.3)</h2>
          <div className="w-44">
            <Select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All Submitted Returns</option>
              <option value="e_verified">E-Verified (Pending)</option>
              <option value="submitted">Submitted (Unverified)</option>
              <option value="processed">Processed</option>
              <option value="defective">Defective</option>
            </Select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-100 text-xs text-slate-500">
                <th className="px-5 py-3 font-medium">Ack Number</th>
                <th className="px-5 py-3 font-medium">Taxpayer / PAN</th>
                <th className="px-5 py-3 font-medium">AY & Form</th>
                <th className="px-5 py-3 font-medium text-right">Taxable Income</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Refund</th>
                <th className="px-5 py-3 font-medium text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {queue.returns.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/50">
                  <td className="px-5 py-3 font-mono-num text-xs font-medium">{r.ack_number}</td>
                  <td className="px-5 py-3">
                    <span className="font-medium text-slate-900 block">{r.taxpayer_name}</span>
                    <span className="text-[11px] font-mono-num text-slate-500">{r.taxpayer_pan}</span>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {r.assessment_year} · {r.itr_form}
                  </td>
                  <td className="px-5 py-3 text-right font-mono-num">
                    {formatInr(r.summary?.netTaxableIncome || 0)}
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone={STATUS_TONES[r.status]}>{r.status.replace('_', ' ')}</Badge>
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone={STATUS_TONES[r.refund_status]}>
                      {r.refund_status.replaceAll('_', ' ')}
                    </Badge>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <Button size="sm" variant="secondary" onClick={() => openInspect(r.id)}>
                      <Eye className="w-3.5 h-3.5" /> Inspect
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Notices & Grievances Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Issued Notices ({queue.notices.length})</h3>
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {queue.notices.map((n) => (
              <div key={n.id} className="py-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono-num font-semibold text-slate-900">
                    {n.notice_number} · {n.taxpayer_pan}
                  </span>
                  <Badge tone={STATUS_TONES[n.status]}>{n.status}</Badge>
                </div>
                <p className="font-medium text-slate-700">{n.subject}</p>
                {n.taxpayer_response && (
                  <p className="p-2 rounded bg-slate-50 border border-slate-200 text-slate-600">
                    <strong>Response:</strong> {n.taxpayer_response}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Taxpayer Grievances ({queue.grievances.length})</h3>
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {queue.grievances.map((g) => (
              <div key={g.id} className="py-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono-num font-semibold text-slate-900">
                    {g.ticket_number} · {g.taxpayer_pan}
                  </span>
                  <Badge tone={STATUS_TONES[g.status]}>{g.status}</Badge>
                </div>
                <p className="font-medium text-slate-800">{g.subject}</p>
                <p className="text-slate-500">{g.description}</p>
                {g.status !== 'resolved' && (
                  <Button size="sm" variant="secondary" onClick={() => resolveGrievance(g.id)}>
                    Mark Resolved
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Inspect Return Modal */}
      <Modal
        open={Boolean(inspectData)}
        onClose={() => setInspectData(null)}
        title={`Inspect Return ${inspectData?.taxReturn?.ack_number || ''}`}
        subtitle={
          inspectData
            ? `${inspectData.taxReturn.taxpayer_name} (${inspectData.taxReturn.taxpayer_pan}) · ${inspectData.taxReturn.assessment_year}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {inspectData && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div>
                <p className="text-slate-500">Gross Income</p>
                <p className="font-mono-num font-semibold text-sm">
                  {formatInr(inspectData.taxReturn.summary?.grossTotalIncome)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Tax Liability</p>
                <p className="font-mono-num font-semibold text-sm">
                  {formatInr(inspectData.taxReturn.summary?.totalTaxLiability)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Refund Claimed</p>
                <p className="font-mono-num font-semibold text-sm text-emerald-700">
                  {formatInr(inspectData.taxReturn.summary?.refundDue)}
                </p>
              </div>
            </div>

            <div>
              <p className="font-semibold text-slate-900 mb-1.5">Income Entries ({inspectData.incomes.length})</p>
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {inspectData.incomes.map((i) => (
                  <div key={i.id} className="px-3 py-2 flex justify-between">
                    <span>{i.employer_or_source} ({i.head})</span>
                    <span className="font-mono-num">{formatInr(i.net_amount)} (TDS {formatInr(i.tds_deducted)})</span>
                  </div>
                ))}
              </div>
            </div>

            {inspectData.documents.length > 0 && (
              <div>
                <p className="font-semibold text-slate-900 mb-1.5">Uploaded Proofs ({inspectData.documents.length})</p>
                <div className="flex flex-wrap gap-2">
                  {inspectData.documents.map((d) => (
                    <Button
                      key={d.id}
                      size="sm"
                      variant="secondary"
                      onClick={() => downloadWithAuth(`/api/documents/${d.id}/download`, d.original_name)}
                    >
                      <Download className="w-3.5 h-3.5" /> {d.original_name}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <Field label="Assessing Officer Remarks">
              <Textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Notes on TDS verification, refund approval, or defect u/s 139(9)..."
              />
            </Field>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
              <Button size="sm" variant="danger" onClick={() => submitDecision('reject')}>
                <XCircle className="w-3.5 h-3.5" /> Reject
              </Button>
              <Button size="sm" variant="secondary" onClick={() => submitDecision('defective')}>
                <AlertTriangle className="w-3.5 h-3.5" /> Flag Defective
              </Button>
              <Button size="sm" variant="accent" onClick={() => submitDecision('approve')}>
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve Return
              </Button>
              <Button size="sm" onClick={() => submitDecision('credit_refund')}>
                Approve & Credit Refund
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Issue Notice Modal */}
      <Modal open={noticeModal} onClose={() => setNoticeModal(false)} title="Issue Statutory Tax Notice (FR-8.2)">
        <form onSubmit={issueNotice} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Taxpayer PAN">
              <Input
                placeholder="ABCDE1234F"
                className="uppercase font-mono-num"
                value={noticeForm.taxpayer_pan}
                onChange={(e) => setNoticeForm({ ...noticeForm, taxpayer_pan: e.target.value.toUpperCase() })}
                required
              />
            </Field>
            <Field label="Section Code">
              <Select
                value={noticeForm.section_code}
                onChange={(e) => setNoticeForm({ ...noticeForm, section_code: e.target.value })}
              >
                <option value="143(1)(a)">u/s 143(1)(a) Intimation</option>
                <option value="139(9)">u/s 139(9) Defective Return</option>
                <option value="142(1)">u/s 142(1) Inquiry</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Due Date">
              <Input
                type="date"
                value={noticeForm.due_date}
                onChange={(e) => setNoticeForm({ ...noticeForm, due_date: e.target.value })}
                required
              />
            </Field>
            <Field label="Tax Demand Amount (₹)">
              <Input
                type="number"
                min="0"
                value={noticeForm.demand_amount}
                onChange={(e) => setNoticeForm({ ...noticeForm, demand_amount: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Subject">
            <Input
              placeholder="e.g. TDS Mismatch in Form 26AS"
              value={noticeForm.subject}
              onChange={(e) => setNoticeForm({ ...noticeForm, subject: e.target.value })}
              required
            />
          </Field>
          <Field label="Notice Message">
            <Textarea
              rows={3}
              value={noticeForm.message}
              onChange={(e) => setNoticeForm({ ...noticeForm, message: e.target.value })}
              required
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNoticeModal(false)}>Cancel</Button>
            <Button type="submit">Issue Notice</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
