import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { IncomePage } from './pages/IncomePage';
import { TaxComputePage } from './pages/TaxComputePage';
import { FileReturnPage } from './pages/FileReturnPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { RefundsNoticesPage } from './pages/RefundsNoticesPage';
import { ProfilePage } from './pages/ProfilePage';
import { OfficerQueuePage } from './pages/OfficerQueuePage';
import { AdminPanelPage } from './pages/AdminPanelPage';
import { AuditTrailPage } from './pages/AuditTrailPage';

function ToastBanner() {
  const { toast } = useAuth();
  if (!toast) return null;

  const colors = {
    success: 'bg-slate-900 text-white border-slate-800',
    warning: 'bg-amber-50 text-amber-900 border-amber-200',
    danger: 'bg-rose-600 text-white border-rose-700',
  };

  return (
    <div
      role="status"
      className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl border shadow-lg text-xs font-medium ${colors[toast.type] || colors.success}`}
    >
      {toast.message}
    </div>
  );
}

function AppShell() {
  const { user, loading } = useAuth();
  const [activePage, setActivePage] = useState('dashboard');

  useEffect(() => {
    setActivePage('dashboard');
  }, [user?.id]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-400">
        Initializing OITMS Portal...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthPage />
        <ToastBanner />
      </>
    );
  }

  function renderPage() {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage onNavigate={setActivePage} />;
      case 'income':
        return <IncomePage />;
      case 'compute':
        return <TaxComputePage />;
      case 'filing':
        return <FileReturnPage onNavigate={setActivePage} />;
      case 'payments':
        return <PaymentsPage />;
      case 'documents':
        return <DocumentsPage />;
      case 'notices':
        return <RefundsNoticesPage />;
      case 'profile':
        return <ProfilePage />;
      case 'officer-queue':
        return <OfficerQueuePage />;
      case 'admin-rules':
        return <AdminPanelPage />;
      case 'audit':
        return <AuditTrailPage />;
      default:
        return <DashboardPage onNavigate={setActivePage} />;
    }
  }

  return (
    <>
      <Layout activePage={activePage} onNavigate={setActivePage}>
        {renderPage()}
      </Layout>
      <ToastBanner />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
