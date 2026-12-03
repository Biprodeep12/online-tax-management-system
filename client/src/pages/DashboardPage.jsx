import React, { useEffect, useState } from 'react';
import {
  IndianRupee,
  FileCheck2,
  ShieldCheck,
  AlertCircle,
  ArrowUpRight,
  Users,
  CheckCircle2,
  Calculator,
  CreditCard,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatInr, formatDate, STATUS_TONES } from '../lib/format';
import { Badge, Button, Card, SectionHeader, StatCard } from '../components/UiPrimitives';

export function DashboardPage({ onNavigate }) {
  const { user, assessmentYear } = useAuth();
  const isOfficial = user.role === 'tax_officer' || user.role === 'admin';

  const [taxData, setTaxData] = useState(null);
  const [returns, setReturns] = useState([]);
  const [notices, setNotices] = useState([]);
  const [officialStats, setOfficialStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        if (isOfficial) {
          const statsRes = await apiRequest('/api/admin/stats');
          if (active) setOfficialStats(statsRes.stats);
        } else {
          const [compRes, retRes, ntcRes] = await Promise.all([
            apiRequest(`/api/tax/compute?ay=${encodeURIComponent(assessmentYear)}`),
            apiRequest('/api/returns'),
            apiRequest('/api/notices'),
          ]);
          if (active) {
            setTaxData(compRes.comparison);
            setReturns(retRes.returns || []);
            setNotices(ntcRes.notices || []);
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [assessmentYear, isOfficial]);

  if (loading) {
    return <div className="py-16 text-center text-sm text-slate-400">Loading dashboard...</div>;
  }

  if (isOfficial && officialStats) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title={user.role === 'admin' ? 'System Administration Overview' : 'Tax Officer Assessment Overview'}
          subtitle="Live compliance metrics, verification queue volume, and tax revenue collections"
          action={
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => onNavigate('officer-queue')}>
                Verification Queue
              </Button>
              {user.role === 'admin' && (
                <Button onClick={() => onNavigate('admin-rules')}>
                  Configure Tax Rules
                </Button>
              )}
            </div>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Registered Users" value={officialStats.totalUsers} icon={Users} />
          <StatCard
            label="Returns Filed"
            value={officialStats.totalReturns}
            hint={`${officialStats.verifiedReturns} e-verified`}
            icon={FileCheck2}
            tone="info"
          />
          <StatCard
            label="Processed Returns"
            value={officialStats.processedReturns}
            hint={`${officialStats.openNotices} open notices`}
            icon={CheckCircle2}
            tone="success"
          />
          <StatCard
            label="Tax Collected"
            value={formatInr(officialStats.totalCollections)}
            hint="Challan ITNS 280 verified"
            icon={IndianRupee}
          />
        </div>

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Assessment Year Breakdown</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-100 text-xs text-slate-500">
                  <th className="py-2 font-medium">Assessment Year</th>
                  <th className="py-2 font-medium">Total Filings</th>
                  <th className="py-2 font-medium">Processed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {officialStats.byYear?.map((row) => (
                  <tr key={row.assessment_year}>
                    <td className="py-2.5 font-medium text-slate-900">{row.assessment_year}</td>
                    <td className="py-2.5 font-mono-num">{row.filings}</td>
                    <td className="py-2.5 font-mono-num text-emerald-700">{row.processed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  const best = taxData
    ? taxData.recommendedRegime === 'old'
      ? taxData.oldRegime
      : taxData.newRegime
    : null;
  const openNotices = notices.filter((n) => n.status === 'open');
  const currentAyReturn = returns.find((r) => r.assessment_year === assessmentYear);

  return (
    <div className="space-y-6">
      <SectionHeader
        title={`Welcome, ${user.name.split(' ')[0]}`}
        subtitle={`Summary for ${assessmentYear} · PAN ${user.pan}`}
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => onNavigate('income')}>
              Update Income
            </Button>
            <Button onClick={() => onNavigate('filing')}>
              {currentAyReturn ? 'View / File ITR' : 'Start ITR Filing'}
              <ArrowUpRight className="w-4 h-4" />
            </Button>
          </div>
        }
      />

      {/* Primary KPIs (FR-10.1) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Gross Total Income"
          value={formatInr(best?.grossTotalIncome || 0)}
          hint={taxData?.itrRecommendation?.form || 'ITR-1 (Sahaj)'}
          icon={IndianRupee}
        />
        <StatCard
          label="Optimal Tax Liability"
          value={formatInr(best?.totalTaxLiability || 0)}
          hint={`${(taxData?.recommendedRegime || 'new').toUpperCase()} Regime saves ${formatInr(taxData?.savings || 0)}`}
          icon={Calculator}
          tone="info"
        />
        <StatCard
          label="Taxes Already Paid"
          value={formatInr(best?.totalTaxesPaid || 0)}
          hint="TDS + TCS + Advance + Challans"
          icon={CreditCard}
        />
        <StatCard
          label={best?.refundDue > 0 ? 'Estimated Refund' : 'Net Tax Payable'}
          value={formatInr(best?.refundDue > 0 ? best.refundDue : best?.netTaxPayable || 0)}
          hint={best?.refundDue > 0 ? 'Eligible upon verification' : 'Clear before submitting'}
          icon={ShieldCheck}
          tone={best?.refundDue > 0 ? 'success' : best?.netTaxPayable > 0 ? 'warning' : 'success'}
        />
      </div>

      {/* Two-Column Action Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Filing & Return History</h2>
            <button
              onClick={() => onNavigate('filing')}
              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
            >
              Open Filing Wizard
            </button>
          </div>

          {returns.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No returns filed yet. Start your filing for {assessmentYear}.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {returns.map((r) => (
                <div key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900">{r.assessment_year}</span>
                      <span className="text-xs font-mono-num text-slate-500">
                        {r.ack_number || 'Draft'}
                      </span>
                      <Badge tone={STATUS_TONES[r.status]}>{r.status.replace('_', ' ')}</Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {r.itr_form} · {r.regime.toUpperCase()} Regime · Submitted {formatDate(r.submitted_at)}
                    </p>
                  </div>
                  <div className="text-right">
                    <Badge tone={STATUS_TONES[r.refund_status]}>
                      {r.refund_status.replaceAll('_', ' ')}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Pending Actions & Notices */}
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Pending Actions</h2>

          {openNotices.length > 0 ? (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
              <div className="flex items-center gap-2 text-amber-800 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{openNotices.length} Open Tax Notice(s)</span>
              </div>
              <p className="text-xs text-amber-700 leading-relaxed">
                {openNotices[0].subject} — Due {openNotices[0].due_date}
              </p>
              <Button size="sm" variant="secondary" onClick={() => onNavigate('notices')}>
                Respond to Notice
              </Button>
            </div>
          ) : (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>No pending tax notices or compliance alerts.</span>
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <p className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">Quick Links</p>
            {[
              { label: 'Compare Old vs New Tax Regime', page: 'compute' },
              { label: 'Pay Self-Assessment Tax (Challan 280)', page: 'payments' },
              { label: 'Upload Form 16 / 80C Proofs', page: 'documents' },
              { label: 'Update Bank / Profile Details', page: 'profile' },
            ].map((link) => (
              <button
                key={link.page}
                onClick={() => onNavigate(link.page)}
                className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <span>{link.label}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
