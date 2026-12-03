import React, { useState } from 'react';
import {
  LayoutDashboard,
  Wallet,
  Calculator,
  FileCheck2,
  CreditCard,
  FolderLock,
  BellRing,
  UserCheck,
  ShieldCheck,
  SlidersHorizontal,
  ClipboardList,
  LogOut,
  Menu,
  X,
  Bell,
  Clock,
  ChevronRight,
  KeyRound,
  Landmark,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Badge, Modal } from './UiPrimitives';

const ROLE_MENUS = {
  taxpayer: [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'income', label: 'Income & Deductions', icon: Wallet },
    { id: 'compute', label: 'Tax Computation', icon: Calculator },
    { id: 'filing', label: 'File Return (ITR)', icon: FileCheck2 },
    { id: 'payments', label: 'Tax Payments', icon: CreditCard },
    { id: 'documents', label: 'Documents Vault', icon: FolderLock },
    { id: 'notices', label: 'Refunds & Notices', icon: BellRing },
    { id: 'profile', label: 'Profile & Bank', icon: UserCheck },
  ],
  tax_professional: [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'income', label: 'Income & Deductions', icon: Wallet },
    { id: 'compute', label: 'Tax Computation', icon: Calculator },
    { id: 'filing', label: 'File Return (ITR)', icon: FileCheck2 },
    { id: 'payments', label: 'Tax Payments', icon: CreditCard },
    { id: 'documents', label: 'Documents Vault', icon: FolderLock },
    { id: 'notices', label: 'Refunds & Notices', icon: BellRing },
    { id: 'profile', label: 'Profile & Bank', icon: UserCheck },
  ],
  tax_officer: [
    { id: 'dashboard', label: 'Officer Overview', icon: LayoutDashboard },
    { id: 'officer-queue', label: 'Verification Queue', icon: ShieldCheck },
    { id: 'audit', label: 'Audit Trail', icon: ClipboardList },
    { id: 'profile', label: 'Officer Profile', icon: UserCheck },
  ],
  admin: [
    { id: 'dashboard', label: 'Admin Overview', icon: LayoutDashboard },
    { id: 'admin-rules', label: 'Tax Rules & RBAC', icon: SlidersHorizontal },
    { id: 'officer-queue', label: 'Verification Queue', icon: ShieldCheck },
    { id: 'audit', label: 'Audit Trail', icon: ClipboardList },
    { id: 'profile', label: 'Admin Profile', icon: UserCheck },
  ],
};

export function Layout({ activePage, onNavigate, children }) {
  const {
    user,
    assessmentYear,
    setAssessmentYear,
    availableYears,
    logout,
    notifications,
    unreadCount,
    markNotificationsRead,
    sessionSecondsLeft,
  } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [otpInboxOpen, setOtpInboxOpen] = useState(false);
  const [otpLogs, setOtpLogs] = useState([]);

  const menu = ROLE_MENUS[user?.role] || ROLE_MENUS.taxpayer;
  const activeItem = menu.find((m) => m.id === activePage) || menu[0];

  const mins = String(Math.floor(sessionSecondsLeft / 60)).padStart(2, '0');
  const secs = String(sessionSecondsLeft % 60).padStart(2, '0');

  async function openOtpInbox() {
    setOtpInboxOpen(true);
    try {
      const data = await apiRequest(`/api/auth/simulated-otp-inbox?identifier=${encodeURIComponent(user.pan)}`);
      setOtpLogs(data.otps || []);
    } catch {
      setOtpLogs([]);
    }
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Role-Based Left Sidebar (SRS 4.1) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <Landmark className="w-4 h-4" />
            </div>
            <div>
              <span className="font-semibold text-sm tracking-tight text-slate-900 block leading-none">
                OITMS
              </span>
              <span className="text-[10px] text-slate-400 font-medium tracking-wider uppercase">
                Tax Portal
              </span>
            </div>
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/60">
          <p className="text-xs font-semibold text-slate-900 truncate">{user.name}</p>
          <div className="flex items-center justify-between mt-1">
            <span className="text-[11px] font-mono-num text-slate-500">{user.pan}</span>
            <Badge tone="info">{user.role.replace('_', ' ')}</Badge>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Role Navigation">
          {menu.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onNavigate(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-100 space-y-2">
          <button
            onClick={openOtpInbox}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-600 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200/80 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <KeyRound className="w-3.5 h-3.5 text-slate-500" />
              Simulated OTP Inbox
            </span>
            <span className="text-[10px] text-slate-400">2FA</span>
          </button>

          <button
            onClick={() => logout()}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar (SRS 4.1) */}
        <header className="sticky top-0 z-20 h-14 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Breadcrumb trail (SRS 4.1) */}
            <nav className="flex items-center gap-1.5 text-xs text-slate-500 truncate" aria-label="Breadcrumb">
              <span className="font-medium text-slate-400">OITMS</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
              <span className="font-medium text-slate-900 truncate">{activeItem?.label}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Assessment Year Switcher (FR-3.6) */}
            <select
              value={assessmentYear}
              onChange={(e) => setAssessmentYear(e.target.value)}
              aria-label="Select Assessment Year"
              className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-slate-400"
            >
              {availableYears.map((y) => (
                <option key={y.assessment_year} value={y.assessment_year}>
                  {y.assessment_year} ({y.financial_year})
                </option>
              ))}
            </select>

            {/* 15-min Session Timeout Indicator (FR-1.7) */}
            <div
              title="Inactive session auto-expires after 15 minutes (FR-1.7)"
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono-num text-slate-500"
            >
              <Clock className="w-3 h-3 text-slate-400" />
              {mins}:{secs}
            </div>

            {/* Notifications Bell (FR-10.3) */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-600" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">Notifications & Reminders</span>
                    {unreadCount > 0 && (
                      <button
                        onClick={markNotificationsRead}
                        className="text-[11px] text-blue-600 hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-400 text-center">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className={`p-3 text-xs ${n.is_read ? 'bg-white' : 'bg-blue-50/40'}`}>
                          <p className="font-medium text-slate-900">{n.title}</p>
                          <p className="text-slate-500 mt-0.5 leading-relaxed">{n.message}</p>
                          <p className="text-[10px] text-slate-400 mt-1">{formatDateTime(n.created_at)}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Simulated OTP Inbox Modal */}
      <Modal
        open={otpInboxOpen}
        onClose={() => setOtpInboxOpen(false)}
        title="Simulated SMS / Email OTP Inbox"
        subtitle="Prototype gateway log for 2FA, e-Verification & sensitive action OTPs"
      >
        <div className="space-y-2.5">
          {otpLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              No OTPs dispatched yet for {user.pan}. Trigger an OTP action to view it here.
            </p>
          ) : (
            otpLogs.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50/70"
              >
                <div>
                  <p className="text-xs font-medium text-slate-900 uppercase">
                    {item.purpose.replace('_', ' ')}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {formatDateTime(item.created_at)} · {item.used ? 'Used' : 'Active'}
                  </p>
                </div>
                <span className="font-mono-num text-base font-bold tracking-widest text-slate-900 bg-white px-3 py-1 rounded border border-slate-200">
                  {item.otp}
                </span>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
