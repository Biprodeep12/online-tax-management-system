import React, { useState } from 'react';
import { Landmark, ShieldCheck, ArrowRight, KeyRound, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { Button, Card, Field, Input, Select } from '../components/UiPrimitives';

const DEMO_ACCOUNTS = [
  { label: 'Taxpayer (Rajesh)', identifier: 'rajesh.sharma@example.com', pass: 'Taxpayer@123' },
  { label: 'Tax Officer', identifier: 'officer.verma@oitms.gov.in', pass: 'Officer@123' },
  { label: 'Administrator', identifier: 'admin@oitms.gov.in', pass: 'Admin@123' },
];

export function AuthPage() {
  const { loginSuccess, showToast } = useAuth();
  const [mode, setMode] = useState('login'); // login | register | verify_reg | recover
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [simOtpHint, setSimOtpHint] = useState('');

  const [loginForm, setLoginForm] = useState({ identifier: '', password: '' });
  const [regForm, setRegForm] = useState({
    name: '',
    pan: '',
    dob: '1995-01-15',
    mobile: '',
    email: '',
    password: '',
    role: 'taxpayer',
  });
  const [verifyForm, setVerifyForm] = useState({ pan: '', otp: '' });
  const [recoverForm, setRecoverForm] = useState({
    identifier: '',
    pan: '',
    otp: '',
    newPassword: '',
    step: 'request',
  });

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: loginForm,
      });
      await loginSuccess(data.token, data.user);
      showToast(`Welcome back, ${data.user.name}`);
    } catch (err) {
      setError(err.message);
      if (err.message.toLowerCase().includes('locked')) {
        setRecoverForm((prev) => ({ ...prev, identifier: loginForm.identifier, step: 'request' }));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: regForm,
      });
      setVerifyForm({ pan: data.pan, otp: '' });
      setSimOtpHint(`Simulated OTP dispatched: ${data.simulatedOtp}`);
      setMode('verify_reg');
      showToast('Account created. Verify OTP to activate.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyRegistration(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await apiRequest('/api/auth/verify-registration', {
        method: 'POST',
        body: verifyForm,
      });
      await loginSuccess(data.token, data.user);
      showToast('PAN verified and account activated!');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestRecoveryOtp(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await apiRequest('/api/auth/request-otp', {
        method: 'POST',
        body: { identifier: recoverForm.identifier, purpose: 'password_reset' },
      });
      setRecoverForm((prev) => ({ ...prev, pan: data.pan, step: 'confirm' }));
      setSimOtpHint(`Simulated Recovery OTP: ${data.simulatedOtp}`);
      showToast('Recovery OTP dispatched.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: {
          pan: recoverForm.pan,
          otp: recoverForm.otp,
          newPassword: recoverForm.newPassword,
          purpose: 'password_reset',
        },
      });
      showToast(data.message);
      setSimOtpHint('');
      setMode('login');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md space-y-6">
        {/* Minimalist Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-slate-900 text-white shadow-sm">
            <Landmark className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Online Income Tax Management System
          </h1>
          <p className="text-xs text-slate-500">
            Secure e-Filing, Automated Regime Computation & Compliance Portal
          </p>
        </div>

        <Card className="p-6 shadow-sm">
          {/* Mode Switcher */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg mb-5">
            {[
              { id: 'login', label: 'Sign In' },
              { id: 'register', label: 'Register PAN' },
              { id: 'recover', label: 'Unlock / Reset' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setError('');
                  setSimOtpHint('');
                }}
                className={`py-1.5 text-xs font-medium rounded-md transition cursor-pointer ${
                  mode === tab.id || (mode === 'verify_reg' && tab.id === 'register')
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          {simOtpHint && (
            <div className="mb-4 p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800 flex items-center gap-2">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span className="font-mono-num font-medium">{simOtpHint}</span>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <Field label="PAN or Email Address">
                <Input
                  placeholder="ABCDE1234F or email@example.com"
                  value={loginForm.identifier}
                  onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })}
                  required
                />
              </Field>
              <Field label="Password">
                <Input
                  type="password"
                  placeholder="••••••••"
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  required
                />
              </Field>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? 'Authenticating...' : 'Sign In to Portal'}
                <ArrowRight className="w-4 h-4" />
              </Button>

              <div className="pt-4 border-t border-slate-100">
                <p className="text-[11px] font-medium text-slate-400 uppercase tracking-wider mb-2">
                  Quick Demo Sign-In
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.label}
                      type="button"
                      onClick={() =>
                        setLoginForm({ identifier: acc.identifier, password: acc.pass })
                      }
                      className="px-2.5 py-1 text-[11px] font-medium bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-md cursor-pointer"
                    >
                      {acc.label}
                    </button>
                  ))}
                </div>
              </div>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <Field label="Full Legal Name (as per PAN)">
                <Input
                  placeholder="e.g. Ananya Sen"
                  value={regForm.name}
                  onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                  required
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="PAN (10 Characters)">
                  <Input
                    placeholder="ABCDE1234F"
                    maxLength={10}
                    className="uppercase font-mono-num"
                    value={regForm.pan}
                    onChange={(e) => setRegForm({ ...regForm, pan: e.target.value.toUpperCase() })}
                    required
                  />
                </Field>
                <Field label="Date of Birth">
                  <Input
                    type="date"
                    value={regForm.dob}
                    onChange={(e) => setRegForm({ ...regForm, dob: e.target.value })}
                    required
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Mobile Number">
                  <Input
                    placeholder="9876543210"
                    maxLength={10}
                    value={regForm.mobile}
                    onChange={(e) => setRegForm({ ...regForm, mobile: e.target.value })}
                    required
                  />
                </Field>
                <Field label="Account Type">
                  <Select
                    value={regForm.role}
                    onChange={(e) => setRegForm({ ...regForm, role: e.target.value })}
                  >
                    <option value="taxpayer">Individual Taxpayer</option>
                    <option value="tax_professional">Tax Professional (CA)</option>
                  </Select>
                </Field>
              </div>
              <Field label="Email Address">
                <Input
                  type="email"
                  placeholder="name@example.com"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  required
                />
              </Field>
              <Field label="Password" hint="Minimum 8 characters">
                <Input
                  type="password"
                  placeholder="Create a strong password"
                  minLength={8}
                  value={regForm.password}
                  onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                  required
                />
              </Field>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? 'Creating Account...' : 'Register & Send OTP'}
              </Button>
            </form>
          )}

          {mode === 'verify_reg' && (
            <form onSubmit={handleVerifyRegistration} className="space-y-4">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                Verify your PAN <strong className="font-mono-num text-slate-900">{verifyForm.pan}</strong> using the 6-digit OTP to activate your account.
              </div>
              <Field label="6-Digit OTP">
                <Input
                  placeholder="123456"
                  maxLength={6}
                  className="font-mono-num text-center text-base tracking-widest"
                  value={verifyForm.otp}
                  onChange={(e) => setVerifyForm({ ...verifyForm, otp: e.target.value })}
                  required
                />
              </Field>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? 'Verifying...' : 'Activate Account'}
              </Button>
            </form>
          )}

          {mode === 'recover' && (
            <div className="space-y-4">
              {recoverForm.step === 'request' ? (
                <form onSubmit={handleRequestRecoveryOtp} className="space-y-4">
                  <div className="flex items-start gap-2.5 p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-600">
                    <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    <span>
                      Locked out after 5 failed attempts or forgot password? Request an OTP to unlock and reset.
                    </span>
                  </div>
                  <Field label="Registered PAN or Email">
                    <Input
                      placeholder="ABCDE1234F or email@example.com"
                      value={recoverForm.identifier}
                      onChange={(e) => setRecoverForm({ ...recoverForm, identifier: e.target.value })}
                      required
                    />
                  </Field>
                  <Button type="submit" className="w-full" disabled={busy}>
                    {busy ? 'Dispatching OTP...' : 'Send Recovery OTP'}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleResetPassword} className="space-y-3.5">
                  <Field label="6-Digit Recovery OTP">
                    <Input
                      placeholder="123456"
                      maxLength={6}
                      className="font-mono-num tracking-widest"
                      value={recoverForm.otp}
                      onChange={(e) => setRecoverForm({ ...recoverForm, otp: e.target.value })}
                      required
                    />
                  </Field>
                  <Field label="New Password">
                    <Input
                      type="password"
                      minLength={8}
                      placeholder="Minimum 8 characters"
                      value={recoverForm.newPassword}
                      onChange={(e) => setRecoverForm({ ...recoverForm, newPassword: e.target.value })}
                      required
                    />
                  </Field>
                  <Button type="submit" className="w-full" disabled={busy}>
                    {busy ? 'Resetting...' : 'Reset Password & Unlock Account'}
                  </Button>
                </form>
              )}
            </div>
          )}
        </Card>

        <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>256-bit AES Document Encryption · 15-Min Auto-Logout · Audit Logged</span>
        </div>
      </div>
    </div>
  );
}
