import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2, KeyRound, Star, History, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatDateTime } from '../lib/format';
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

export function ProfilePage() {
  const { user, setUser, showToast } = useAuth();
  const [bankAccounts, setBankAccounts] = useState([]);
  const [history, setHistory] = useState([]);

  const [profileForm, setProfileForm] = useState({
    name: user.name || '',
    mobile: user.mobile || '',
    email: user.email || '',
    address: user.address || '',
    residential_status: user.residential_status || 'Resident',
  });

  const [caForm, setCaForm] = useState({
    ca_pan: user.nominated_ca_pan || '',
    ca_name: user.nominated_ca_name || '',
    consent: Boolean(user.nominated_ca_consent),
  });

  const [bankModal, setBankModal] = useState(false);
  const [bankForm, setBankForm] = useState({
    account_holder: user.name || '',
    account_number: '',
    ifsc: '',
    bank_name: '',
    account_type: 'Savings',
    is_primary: true,
  });

  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', otp: '' });
  const [simPwdOtp, setSimPwdOtp] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiRequest('/api/profile');
      setBankAccounts(res.bankAccounts || []);
      setHistory(res.history || []);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveProfile(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/profile', { method: 'PUT', body: profileForm });
      if (res.user) setUser(res.user);
      showToast(res.message);
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function addBank(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/profile/banks', { method: 'POST', body: bankForm });
      showToast(res.message);
      setBankModal(false);
      setBankForm({
        account_holder: user.name || '',
        account_number: '',
        ifsc: '',
        bank_name: '',
        account_type: 'Savings',
        is_primary: false,
      });
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function setPrimaryBank(id) {
    await apiRequest(`/api/profile/banks/${id}/primary`, { method: 'PATCH' });
    showToast('Primary refund account updated.');
    load();
  }

  async function removeBank(id) {
    await apiRequest(`/api/profile/banks/${id}`, { method: 'DELETE' });
    showToast('Bank account removed.');
    load();
  }

  async function saveCaNomination(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/profile/nominate-ca', { method: 'PUT', body: caForm });
      showToast(res.message);
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function requestPasswordOtp() {
    const res = await apiRequest('/api/auth/request-otp', {
      method: 'POST',
      body: { identifier: user.pan, purpose: 'sensitive_action' },
    });
    setSimPwdOtp(`Simulated 2FA OTP: ${res.simulatedOtp}`);
  }

  async function changePassword(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/auth/change-password', { method: 'POST', body: pwdForm });
      showToast(res.message);
      setPwdForm({ currentPassword: '', newPassword: '', otp: '' });
      setSimPwdOtp('');
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Profile, Bank Accounts & Security"
        subtitle={`PAN ${user.pan} · DOB ${user.dob} · All edits are tracked in profile history (FR-2.2)`}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* FR-2.1 Personal Details */}
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-slate-500" /> Personal & Residential Details
          </h2>
          <form onSubmit={saveProfile} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <Field label="PAN (Immutable)">
                <Input value={user.pan} disabled className="bg-slate-50 font-mono-num" />
              </Field>
              <Field label="Residential Status">
                <Select
                  value={profileForm.residential_status}
                  onChange={(e) => setProfileForm({ ...profileForm, residential_status: e.target.value })}
                >
                  <option value="Resident">Resident (ROR)</option>
                  <option value="RNOR">Resident Not Ordinarily Resident</option>
                  <option value="NRI">Non-Resident Indian (NRI)</option>
                </Select>
              </Field>
            </div>
            <Field label="Full Name">
              <Input
                value={profileForm.name}
                onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                required
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Mobile Number">
                <Input
                  value={profileForm.mobile}
                  onChange={(e) => setProfileForm({ ...profileForm, mobile: e.target.value })}
                  required
                />
              </Field>
              <Field label="Email Address">
                <Input
                  type="email"
                  value={profileForm.email}
                  onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                  required
                />
              </Field>
            </div>
            <Field label="Residential Address">
              <Input
                value={profileForm.address}
                onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
              />
            </Field>
            <div className="flex justify-end">
              <Button type="submit">Save Profile Changes</Button>
            </div>
          </form>
        </Card>

        {/* FR-2.1 Bank Accounts */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Pre-Validated Bank Accounts</h2>
              <p className="text-xs text-slate-500">Primary account receives direct tax refunds</p>
            </div>
            <Button size="sm" onClick={() => setBankModal(true)}>
              <Plus className="w-3.5 h-3.5" /> Add Bank
            </Button>
          </div>

          <div className="space-y-2.5">
            {bankAccounts.map((b) => (
              <div
                key={b.id}
                className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">{b.bank_name}</span>
                    {b.is_primary ? <Badge tone="success">Primary Refund</Badge> : null}
                  </div>
                  <p className="text-xs font-mono-num text-slate-500 mt-0.5">
                    {b.account_number_masked} · IFSC {b.ifsc}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {!b.is_primary && (
                    <Button size="sm" variant="ghost" onClick={() => setPrimaryBank(b.id)} title="Set as Primary">
                      <Star className="w-4 h-4 text-slate-400" />
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => removeBank(b.id)} title="Remove">
                    <Trash2 className="w-4 h-4 text-rose-500" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* FR-2.3 Nominate Tax Professional */}
          <form onSubmit={saveCaNomination} className="pt-4 border-t border-slate-100 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Nominate Tax Professional / CA (FR-2.3)
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <Input
                placeholder="CA PAN (e.g. CAPAN1234Z)"
                className="uppercase font-mono-num"
                value={caForm.ca_pan}
                onChange={(e) => setCaForm({ ...caForm, ca_pan: e.target.value.toUpperCase() })}
              />
              <Input
                placeholder="CA Name"
                value={caForm.ca_name}
                onChange={(e) => setCaForm({ ...caForm, ca_name: e.target.value })}
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={caForm.consent}
                onChange={(e) => setCaForm({ ...caForm, consent: e.target.checked })}
              />
              I give explicit consent for this Tax Professional to prepare and review returns on my behalf.
            </label>
            <Button size="sm" variant="secondary" type="submit">Update CA Nomination</Button>
          </form>
        </Card>
      </div>

      {/* Password Change (2FA OTP) + Profile History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Change Password (2FA Protected)</h2>
            <Button type="button" size="sm" variant="secondary" onClick={requestPasswordOtp}>
              <KeyRound className="w-3.5 h-3.5" /> Request 2FA OTP
            </Button>
          </div>
          {simPwdOtp && (
            <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-mono-num text-blue-800">
              {simPwdOtp}
            </div>
          )}
          <form onSubmit={changePassword} className="space-y-3">
            <Field label="Current Password">
              <Input
                type="password"
                value={pwdForm.currentPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                required
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="New Password (min 8 chars)">
                <Input
                  type="password"
                  minLength={8}
                  value={pwdForm.newPassword}
                  onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                  required
                />
              </Field>
              <Field label="6-Digit OTP">
                <Input
                  maxLength={6}
                  className="font-mono-num"
                  value={pwdForm.otp}
                  onChange={(e) => setPwdForm({ ...pwdForm, otp: e.target.value })}
                  required
                />
              </Field>
            </div>
            <Button type="submit" variant="secondary">Update Password</Button>
          </form>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" /> Profile Change History (FR-2.2)
          </h2>
          {history.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">No profile modifications recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {history.map((h) => (
                <div key={h.id} className="py-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-900 capitalize">{h.field_name.replace('_', ' ')}</span>
                    <span className="text-slate-400">{formatDateTime(h.changed_at)}</span>
                  </div>
                  <p className="text-slate-500 mt-0.5 truncate">
                    {h.old_value || 'Empty'} → <span className="text-slate-800">{h.new_value}</span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Add Bank Modal */}
      <Modal open={bankModal} onClose={() => setBankModal(false)} title="Add Bank Account">
        <form onSubmit={addBank} className="space-y-3.5">
          <Field label="Account Holder Name">
            <Input
              value={bankForm.account_holder}
              onChange={(e) => setBankForm({ ...bankForm, account_holder: e.target.value })}
              required
            />
          </Field>
          <Field label="Bank Name">
            <Input
              placeholder="e.g. HDFC Bank"
              value={bankForm.bank_name}
              onChange={(e) => setBankForm({ ...bankForm, bank_name: e.target.value })}
              required
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Account Number">
              <Input
                value={bankForm.account_number}
                onChange={(e) => setBankForm({ ...bankForm, account_number: e.target.value })}
                required
              />
            </Field>
            <Field label="IFSC Code">
              <Input
                placeholder="HDFC0001245"
                className="uppercase font-mono-num"
                value={bankForm.ifsc}
                onChange={(e) => setBankForm({ ...bankForm, ifsc: e.target.value.toUpperCase() })}
                required
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={bankForm.is_primary}
              onChange={(e) => setBankForm({ ...bankForm, is_primary: e.target.checked })}
            />
            Set as Primary Refund Account
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setBankModal(false)}>Cancel</Button>
            <Button type="submit">Verify & Add Bank</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
