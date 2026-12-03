import React, { useEffect, useState, useCallback } from 'react';
import { SlidersHorizontal, Users, Download, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, downloadWithAuth } from '../lib/api';
import { formatDateTime, STATUS_TONES } from '../lib/format';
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

export function AdminPanelPage() {
  const { showToast } = useAuth();
  const [tab, setTab] = useState('rules'); // rules | users
  const [rules, setRules] = useState([]);
  const [users, setUsers] = useState([]);
  const [editingRule, setEditingRule] = useState(null);

  const load = useCallback(async () => {
    try {
      const [rulesRes, usersRes] = await Promise.all([
        apiRequest('/api/admin/rules'),
        apiRequest('/api/admin/users'),
      ]);
      setRules(rulesRes.rules || []);
      setUsers(usersRes.users || []);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveRule(e) {
    e.preventDefault();
    try {
      const parsedSlabs = JSON.parse(editingRule.slabsText);
      const parsedLimits = JSON.parse(editingRule.limitsText);
      await apiRequest(`/api/admin/rules/${editingRule.id}`, {
        method: 'PUT',
        body: {
          standard_deduction: Number(editingRule.standard_deduction),
          rebate_limit: Number(editingRule.rebate_limit),
          rebate_max: Number(editingRule.rebate_max),
          cess_rate: Number(editingRule.cess_rate),
          late_fee_234f: Number(editingRule.late_fee_234f),
          due_date: editingRule.due_date,
          slabs: parsedSlabs,
          deduction_limits: parsedLimits,
        },
      });
      showToast('Tax rule saved. All computations now use updated rules without code changes.');
      setEditingRule(null);
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function updateUser(u, nextRole, nextStatus) {
    try {
      const res = await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: { role: nextRole, status: nextStatus },
      });
      showToast(res.message);
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="System Administration & Rules Engine"
        subtitle="Configure AY tax slabs & deduction limits without code changes (FR-9.2) & manage RBAC (FR-9.1)"
        action={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => downloadWithAuth('/api/admin/reports/export?type=filings', 'oitms-filings.csv')}
            >
              <Download className="w-3.5 h-3.5" /> Export Filings CSV
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => downloadWithAuth('/api/admin/reports/export?type=payments', 'oitms-payments.csv')}
            >
              <Download className="w-3.5 h-3.5" /> Export Payments CSV
            </Button>
          </div>
        }
      />

      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          onClick={() => setTab('rules')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${
            tab === 'rules' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" /> Dynamic Tax Rules ({rules.length})
        </button>
        <button
          onClick={() => setTab('users')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${
            tab === 'users' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500'
          }`}
        >
          <Users className="w-3.5 h-3.5" /> Users & RBAC ({users.length})
        </button>
      </div>

      {tab === 'rules' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {rules.map((r) => (
            <Card key={r.id} className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {r.assessment_year} · {r.regime.toUpperCase()} REGIME
                  </h3>
                  <p className="text-xs text-slate-500">
                    {r.financial_year} · Due Date {r.due_date}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setEditingRule({
                      ...r,
                      slabsText: JSON.stringify(r.slabs, null, 2),
                      limitsText: JSON.stringify(r.deduction_limits, null, 2),
                    })
                  }
                >
                  Edit Rules
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-2 p-3 rounded-lg bg-slate-50 text-xs">
                <div>
                  <span className="text-slate-400 block">Std Deduction</span>
                  <span className="font-mono-num font-semibold">₹{r.standard_deduction.toLocaleString('en-IN')}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">87A Rebate Limit</span>
                  <span className="font-mono-num font-semibold">₹{r.rebate_limit.toLocaleString('en-IN')}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Cess Rate</span>
                  <span className="font-mono-num font-semibold">{Math.round(r.cess_rate * 100)}%</span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-100 text-xs text-slate-500">
                  <th className="px-5 py-3 font-medium">Name & Email</th>
                  <th className="px-5 py-3 font-medium">PAN</th>
                  <th className="px-5 py-3 font-medium">Role (RBAC)</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-5 py-3">
                      <span className="font-medium text-slate-900 block">{u.name}</span>
                      <span className="text-xs text-slate-500">{u.email}</span>
                    </td>
                    <td className="px-5 py-3 font-mono-num text-xs">{u.pan}</td>
                    <td className="px-5 py-3">
                      <Select
                        value={u.role}
                        onChange={(e) => updateUser(u, e.target.value, u.status)}
                        className="text-xs py-1"
                      >
                        <option value="taxpayer">taxpayer</option>
                        <option value="tax_professional">tax_professional</option>
                        <option value="tax_officer">tax_officer</option>
                        <option value="admin">admin</option>
                      </Select>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <Badge tone={STATUS_TONES[u.status]}>{u.status}</Badge>
                        <Select
                          value={u.status}
                          onChange={(e) => updateUser(u, u.role, e.target.value)}
                          className="text-xs py-1 w-28"
                        >
                          <option value="active">active</option>
                          <option value="locked">locked</option>
                          <option value="suspended">suspended</option>
                        </Select>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(u.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Edit Tax Rule Modal */}
      <Modal
        open={Boolean(editingRule)}
        onClose={() => setEditingRule(null)}
        title={editingRule ? `Configure ${editingRule.assessment_year} (${editingRule.regime.toUpperCase()})` : ''}
        subtitle="Changes apply immediately across the computation engine"
        maxWidth="max-w-2xl"
      >
        {editingRule && (
          <form onSubmit={saveRule} className="space-y-3.5">
            <div className="grid grid-cols-3 gap-3">
              <Field label="Standard Deduction (₹)">
                <Input
                  type="number"
                  value={editingRule.standard_deduction}
                  onChange={(e) => setEditingRule({ ...editingRule, standard_deduction: e.target.value })}
                />
              </Field>
              <Field label="87A Rebate Limit (₹)">
                <Input
                  type="number"
                  value={editingRule.rebate_limit}
                  onChange={(e) => setEditingRule({ ...editingRule, rebate_limit: e.target.value })}
                />
              </Field>
              <Field label="87A Max Rebate (₹)">
                <Input
                  type="number"
                  value={editingRule.rebate_max}
                  onChange={(e) => setEditingRule({ ...editingRule, rebate_max: e.target.value })}
                />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Cess Rate (e.g. 0.04)">
                <Input
                  type="number"
                  step="0.01"
                  value={editingRule.cess_rate}
                  onChange={(e) => setEditingRule({ ...editingRule, cess_rate: e.target.value })}
                />
              </Field>
              <Field label="234F Late Fee (₹)">
                <Input
                  type="number"
                  value={editingRule.late_fee_234f}
                  onChange={(e) => setEditingRule({ ...editingRule, late_fee_234f: e.target.value })}
                />
              </Field>
              <Field label="Due Date">
                <Input
                  type="date"
                  value={editingRule.due_date}
                  onChange={(e) => setEditingRule({ ...editingRule, due_date: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Slabs JSON">
              <Textarea
                rows={6}
                className="font-mono-num text-xs"
                value={editingRule.slabsText}
                onChange={(e) => setEditingRule({ ...editingRule, slabsText: e.target.value })}
              />
            </Field>
            <Field label="Deduction Limits JSON">
              <Textarea
                rows={4}
                className="font-mono-num text-xs"
                value={editingRule.limitsText}
                onChange={(e) => setEditingRule({ ...editingRule, limitsText: e.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditingRule(null)}>Cancel</Button>
              <Button type="submit"><Save className="w-4 h-4" /> Save Rule</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
