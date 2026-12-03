import React, { useEffect, useState } from 'react';
import { Download, Sparkles, Sliders, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, downloadWithAuth } from '../lib/api';
import { formatInr } from '../lib/format';
import { Badge, Button, Card, Field, Input, SectionHeader, Select } from '../components/UiPrimitives';

export function TaxComputePage() {
  const { assessmentYear, showToast } = useAuth();
  const [mode, setMode] = useState('saved'); // saved | whatif
  const [comparison, setComparison] = useState(null);
  const [whatIfResult, setWhatIfResult] = useState(null);
  const [filingType, setFilingType] = useState('original');
  const [monthsDelayed, setMonthsDelayed] = useState(0);

  const [sim, setSim] = useState({
    salary: '1500000',
    exempt_allowances: '100000',
    other_sources: '30000',
    deduction_80c: '150000',
    deduction_80d: '25000',
    deduction_nps: '50000',
    deduction_24b: '0',
    taxes_already_paid: '100000',
  });

  useEffect(() => {
    async function load() {
      try {
        const res = await apiRequest(
          `/api/tax/compute?ay=${encodeURIComponent(assessmentYear)}&filingType=${filingType}&monthsDelayed=${monthsDelayed}`
        );
        setComparison(res.comparison);
      } catch (err) {
        showToast(err.message, 'danger');
      }
    }
    load();
  }, [assessmentYear, filingType, monthsDelayed, showToast]);

  async function runWhatIf(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/tax/what-if', {
        method: 'POST',
        body: { assessment_year: assessmentYear, ...sim },
      });
      setWhatIfResult(res.comparison);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  const activeComp = mode === 'whatif' ? whatIfResult : comparison;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Tax Computation & Regime Comparison"
        subtitle={`Exact integer-paise calculation for ${assessmentYear} comparing Old vs New Regime`}
        action={
          <div className="flex items-center gap-2">
            <Button
              variant={mode === 'saved' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setMode('saved')}
            >
              Saved Data
            </Button>
            <Button
              variant={mode === 'whatif' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setMode('whatif')}
            >
              <Sliders className="w-3.5 h-3.5" /> What-If Calculator
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                downloadWithAuth(
                  `/api/tax/computation-pdf?ay=${encodeURIComponent(assessmentYear)}`,
                  `Tax-Computation-${assessmentYear}.pdf`
                )
              }
            >
              <Download className="w-3.5 h-3.5" /> Export PDF
            </Button>
          </div>
        }
      />

      {mode === 'saved' && (
        <Card className="p-4 flex flex-wrap items-center gap-4">
          <div className="w-48">
            <Field label="Filing Scenario">
              <Select value={filingType} onChange={(e) => setFilingType(e.target.value)}>
                <option value="original">Original (On Time)</option>
                <option value="revised">Revised Return</option>
                <option value="belated">Belated (u/s 234F)</option>
              </Select>
            </Field>
          </div>
          {filingType === 'belated' && (
            <div className="w-40">
              <Field label="Months Delayed (234A)">
                <Input
                  type="number"
                  min="0"
                  max="12"
                  value={monthsDelayed}
                  onChange={(e) => setMonthsDelayed(Number(e.target.value || 0))}
                />
              </Field>
            </div>
          )}
          {comparison?.itrRecommendation && (
            <div className="ml-auto text-right">
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">Recommended ITR Form</p>
              <p className="text-sm font-semibold text-slate-900">{comparison.itrRecommendation.form}</p>
            </div>
          )}
        </Card>
      )}

      {mode === 'whatif' && (
        <Card className="p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">What-If Tax Simulator (FR-4.6)</h2>
            <p className="text-xs text-slate-500">Test hypothetical income or deductions without altering saved records.</p>
          </div>
          <form onSubmit={runWhatIf} className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <Field label="Gross Salary (₹)">
              <Input type="number" value={sim.salary} onChange={(e) => setSim({ ...sim, salary: e.target.value })} />
            </Field>
            <Field label="HRA / Exempt Allowances">
              <Input type="number" value={sim.exempt_allowances} onChange={(e) => setSim({ ...sim, exempt_allowances: e.target.value })} />
            </Field>
            <Field label="Other Income">
              <Input type="number" value={sim.other_sources} onChange={(e) => setSim({ ...sim, other_sources: e.target.value })} />
            </Field>
            <Field label="TDS / Taxes Paid">
              <Input type="number" value={sim.taxes_already_paid} onChange={(e) => setSim({ ...sim, taxes_already_paid: e.target.value })} />
            </Field>
            <Field label="Sec 80C (max 1.5L)">
              <Input type="number" value={sim.deduction_80c} onChange={(e) => setSim({ ...sim, deduction_80c: e.target.value })} />
            </Field>
            <Field label="Sec 80D Health">
              <Input type="number" value={sim.deduction_80d} onChange={(e) => setSim({ ...sim, deduction_80d: e.target.value })} />
            </Field>
            <Field label="Sec 80CCD(1B) NPS">
              <Input type="number" value={sim.deduction_nps} onChange={(e) => setSim({ ...sim, deduction_nps: e.target.value })} />
            </Field>
            <Field label="Sec 24(b) Home Loan">
              <Input type="number" value={sim.deduction_24b} onChange={(e) => setSim({ ...sim, deduction_24b: e.target.value })} />
            </Field>
            <div className="col-span-2 sm:col-span-4 flex justify-end">
              <Button type="submit">Simulate Tax Liability</Button>
            </div>
          </form>
        </Card>
      )}

      {activeComp && (
        <>
          {/* Recommendation Banner */}
          <Card className="p-4 bg-slate-900 text-white border-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-white/10">
                <Sparkles className="w-4 h-4 text-emerald-300" />
              </div>
              <div>
                <p className="text-sm font-semibold">
                  {activeComp.recommendedRegime.toUpperCase()} TAX REGIME IS OPTIMAL
                </p>
                <p className="text-xs text-slate-300">
                  Saves {formatInr(activeComp.savings)} compared to the{' '}
                  {activeComp.recommendedRegime === 'new' ? 'Old' : 'New'} Regime.
                </p>
              </div>
            </div>
            <Badge tone="success">Lowest Liability</Badge>
          </Card>

          {/* Side-by-Side Comparison Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {['newRegime', 'oldRegime'].map((key) => {
              const r = activeComp[key];
              const isRec = activeComp.recommendedRegime === r.regime;
              return (
                <Card key={key} className={`p-5 ${isRec ? 'ring-2 ring-slate-900' : ''}`}>
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 uppercase">
                        {r.regime} Tax Regime
                      </h3>
                      <p className="text-xs text-slate-500">
                        {r.regime === 'new' ? 'Lower slab rates, standard deduction ₹75k' : 'Supports 80C, 80D, HRA & 24(b) exemptions'}
                      </p>
                    </div>
                    {isRec && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Recommended
                      </span>
                    )}
                  </div>

                  <dl className="divide-y divide-slate-100 text-sm mt-2">
                    {[
                      ['Gross Total Income', formatInr(r.grossTotalIncome)],
                      ['Standard Deduction', `- ${formatInr(r.standardDeduction)}`],
                      ['Chapter VI-A Deductions', `- ${formatInr(r.chapter6ADeductions)}`],
                      ['Net Taxable Income (u/s 288A)', formatInr(r.netTaxableIncome), true],
                      ['Income Tax on Slabs', formatInr(r.slabTax)],
                      ['Section 87A Rebate', `- ${formatInr(r.rebate87A)}`],
                      ['Surcharge', formatInr(r.surcharge)],
                      ['Health & Education Cess (4%)', formatInr(r.cess)],
                      ...(r.lateFee234F > 0 ? [['Section 234F Late Fee', formatInr(r.lateFee234F)]] : []),
                      ...(r.interest234A > 0 ? [['Section 234A Interest', formatInr(r.interest234A)]] : []),
                      ['Total Tax Liability', formatInr(r.totalTaxLiability), true],
                      ['Taxes Paid (TDS / Advance / Self)', `- ${formatInr(r.totalTaxesPaid)}`],
                    ].map(([label, val, bold]) => (
                      <div key={label} className="py-2 flex items-center justify-between">
                        <dt className={`text-xs ${bold ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>{label}</dt>
                        <dd className={`font-mono-num text-xs ${bold ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>{val}</dd>
                      </div>
                    ))}
                    <div className="pt-3 flex items-center justify-between">
                      <dt className="text-sm font-semibold text-slate-900">
                        {r.refundDue > 0 ? 'Refund Due' : 'Net Tax Payable'}
                      </dt>
                      <dd className={`text-base font-bold font-mono-num ${r.refundDue > 0 ? 'text-emerald-700' : r.netTaxPayable > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
                        {formatInr(r.refundDue > 0 ? r.refundDue : r.netTaxPayable)}
                      </dd>
                    </div>
                  </dl>

                  {/* Slab Breakdown */}
                  <div className="mt-5 pt-4 border-t border-slate-100">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-2">
                      Slab-wise Calculation
                    </p>
                    <div className="space-y-1">
                      {r.slabBreakdown.map((s, idx) => (
                        <div key={idx} className="flex items-center justify-between text-xs text-slate-600">
                          <span>{s.range} ({Math.round(s.rate * 100)}%)</span>
                          <span className="font-mono-num">{formatInr(s.tax)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
