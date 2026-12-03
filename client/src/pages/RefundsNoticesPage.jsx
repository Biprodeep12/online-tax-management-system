import React, { useEffect, useState, useCallback } from 'react';
import { BellRing, MessageSquarePlus, CheckCircle2, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatInr, formatDate, STATUS_TONES } from '../lib/format';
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
  Textarea,
} from '../components/UiPrimitives';

const TIMELINE_STEPS = ['submitted', 'e_verified', 'under_review', 'processed'];

export function RefundsNoticesPage() {
  const { showToast } = useAuth();
  const [returns, setReturns] = useState([]);
  const [notices, setNotices] = useState([]);
  const [grievances, setGrievances] = useState([]);
  const [docs, setDocs] = useState([]);

  const [respondNotice, setRespondNotice] = useState(null);
  const [responseForm, setResponseForm] = useState({ response_text: '', response_doc_id: '' });

  const [ticketModal, setTicketModal] = useState(false);
  const [ticketForm, setTicketForm] = useState({ category: 'Refund Delay', subject: '', description: '' });

  const load = useCallback(async () => {
    try {
      const [ntcRes, grvRes, docRes] = await Promise.all([
        apiRequest('/api/notices'),
        apiRequest('/api/notices/grievances'),
        apiRequest('/api/documents'),
      ]);
      setReturns(ntcRes.returns || []);
      setNotices(ntcRes.notices || []);
      setGrievances(grvRes.grievances || []);
      setDocs(docRes.documents || []);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function submitNoticeResponse(e) {
    e.preventDefault();
    try {
      await apiRequest(`/api/notices/${respondNotice.id}/respond`, {
        method: 'POST',
        body: responseForm,
      });
      showToast('Response submitted to Assessing Officer.');
      setRespondNotice(null);
      setResponseForm({ response_text: '', response_doc_id: '' });
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function submitTicket(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/notices/grievances', {
        method: 'POST',
        body: ticketForm,
      });
      showToast(res.message);
      setTicketModal(false);
      setTicketForm({ category: 'Refund Delay', subject: '', description: '' });
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Refunds, Notices & Help-Desk"
        subtitle="Track return processing & refund timelines, respond to notices, and raise grievance tickets"
        action={
          <Button onClick={() => setTicketModal(true)}>
            <MessageSquarePlus className="w-4 h-4" /> Raise Grievance Ticket
          </Button>
        }
      />

      {/* FR-8.1: Processing & Refund Status Timeline */}
      <Card className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Return Processing & Refund Tracker (FR-8.1)</h2>
        {returns.filter((r) => r.status !== 'draft').length === 0 ? (
          <p className="text-xs text-slate-500">No submitted returns to track yet.</p>
        ) : (
          <div className="space-y-4">
            {returns
              .filter((r) => r.status !== 'draft')
              .map((r) => {
                const currentIdx = Math.max(0, TIMELINE_STEPS.indexOf(r.status));
                return (
                  <div key={r.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-semibold text-slate-900">
                          {r.assessment_year} · {r.itr_form}
                        </span>
                        <span className="ml-2 text-xs font-mono-num text-slate-500">{r.ack_number}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {r.summary?.refundDue > 0 && (
                          <span className="text-xs font-mono-num font-semibold text-emerald-700">
                            Refund: {formatInr(r.summary.refundDue)}
                          </span>
                        )}
                        <Badge tone={STATUS_TONES[r.refund_status]}>
                          {r.refund_status.replaceAll('_', ' ')}
                        </Badge>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      {TIMELINE_STEPS.map((st, idx) => {
                        const done = idx <= currentIdx || r.status === 'processed';
                        return (
                          <div key={st} className="space-y-1">
                            <div className={`h-1.5 rounded-full ${done ? 'bg-slate-900' : 'bg-slate-200'}`} />
                            <p className={`text-[11px] capitalize ${done ? 'font-medium text-slate-900' : 'text-slate-400'}`}>
                              {st.replace('_', ' ')}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </Card>

      {/* FR-8.2, FR-8.3: Tax Notices */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Tax Notices & Intimations</h2>
          {notices.length === 0 ? (
            <EmptyState
              icon={BellRing}
              title="No notices issued"
              description="Any statutory notices u/s 139(9) or 143(1) will appear here."
            />
          ) : (
            <div className="space-y-3">
              {notices.map((n) => (
                <div key={n.id} className="p-4 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-mono-num text-slate-500">
                        {n.notice_number} · u/s {n.section_code}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 mt-0.5">{n.subject}</p>
                    </div>
                    <Badge tone={STATUS_TONES[n.status]}>{n.status}</Badge>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className="text-slate-500">Due: {n.due_date}</span>
                    {n.status === 'open' ? (
                      <Button size="sm" onClick={() => setRespondNotice(n)}>
                        Submit Response
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Responded
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* FR-8.4: Grievance Help-Desk */}
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Grievance & Help-Desk Tickets (FR-8.4)</h2>
          {grievances.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No grievance tickets logged.</p>
          ) : (
            <div className="space-y-3">
              {grievances.map((g) => (
                <div key={g.id} className="p-4 rounded-xl border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono-num text-slate-500">{g.ticket_number}</span>
                    <Badge tone={STATUS_TONES[g.status]}>{g.status.replace('_', ' ')}</Badge>
                  </div>
                  <p className="text-sm font-medium text-slate-900">{g.subject}</p>
                  <p className="text-xs text-slate-600">{g.description}</p>
                  {g.resolution_notes && (
                    <div className="mt-2 p-2.5 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                      <strong>Resolution:</strong> {g.resolution_notes}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-400">Logged {formatDate(g.created_at)}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Notice Response Modal */}
      <Modal
        open={Boolean(respondNotice)}
        onClose={() => setRespondNotice(null)}
        title={`Respond to Notice ${respondNotice?.notice_number || ''}`}
        subtitle={`Section ${respondNotice?.section_code || ''}`}
      >
        <form onSubmit={submitNoticeResponse} className="space-y-4">
          <Field label="Written Explanation / Compliance Response">
            <Textarea
              rows={4}
              placeholder="Provide explanation regarding mismatch or compliance..."
              value={responseForm.response_text}
              onChange={(e) => setResponseForm({ ...responseForm, response_text: e.target.value })}
              required
            />
          </Field>
          <Field label="Supporting Attachment (from Documents Vault)">
            <Select
              value={responseForm.response_doc_id}
              onChange={(e) => setResponseForm({ ...responseForm, response_doc_id: e.target.value })}
            >
              <option value="">No attachment</option>
              {docs.map((d) => (
                <option key={d.id} value={d.id}>{d.original_name} ({d.category})</option>
              ))}
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRespondNotice(null)}>Cancel</Button>
            <Button type="submit"><Send className="w-4 h-4" /> Submit Response</Button>
          </div>
        </form>
      </Modal>

      {/* New Grievance Modal */}
      <Modal open={ticketModal} onClose={() => setTicketModal(false)} title="Log Grievance Ticket">
        <form onSubmit={submitTicket} className="space-y-4">
          <Field label="Category">
            <Select value={ticketForm.category} onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}>
              <option value="Refund Delay">Refund Delay</option>
              <option value="TDS Reconciliation">TDS / Form 26AS Reconciliation</option>
              <option value="Challan Correction">Challan / Payment Correction</option>
              <option value="Portal Assistance">General Portal Assistance</option>
            </Select>
          </Field>
          <Field label="Subject">
            <Input
              placeholder="Brief summary of the issue"
              value={ticketForm.subject}
              onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
              required
            />
          </Field>
          <Field label="Description">
            <Textarea
              rows={4}
              placeholder="Describe the issue with Assessment Year or Challan/Ack reference..."
              value={ticketForm.description}
              onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
              required
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTicketModal(false)}>Cancel</Button>
            <Button type="submit">Submit Ticket</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
