import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyzedMutualFund } from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';
import { gradeColorClass } from './mfHelpers';

interface MfReportCardTabProps {
  funds: AnalyzedMutualFund[];
  activeFund: AnalyzedMutualFund;
  onSelectSchemeCode: (schemeCode: string) => void;
}

export function MfReportCardTab({
  funds,
  activeFund,
  onSelectSchemeCode,
}: MfReportCardTabProps) {
  const [chartHorizon, setChartHorizon] = useState<'1y' | '3y' | '5y'>('3y');

  const reportCardChartData = useMemo(() => {
    if (!activeFund || activeFund.navHistory.length === 0) return [];
    const pts = activeFund.navHistory;
    const lastDate = Date.parse(pts[pts.length - 1].date);
    const years = chartHorizon === '1y' ? 1 : chartHorizon === '3y' ? 3 : 5;
    const cutoff = lastDate - years * 365.25 * 86400 * 1000;
    const sliced = pts.filter((p) => Date.parse(p.date) >= cutoff);
    const working = sliced.length >= 2 ? sliced : pts;
    const baseNav = working[0].nav;
    const baseBench = working[0].indexedBenchmark;
    return working.map((p) => ({
      date: p.date,
      fundGrowth: baseNav > 0 ? Number(((p.nav / baseNav) * 100).toFixed(2)) : 100,
      benchmarkGrowth:
        baseBench && p.indexedBenchmark && baseBench > 0
          ? Number(((p.indexedBenchmark / baseBench) * 100).toFixed(2))
          : undefined,
    }));
  }, [activeFund, chartHorizon]);

  return (
    <div className="space-y-5">
      {/* Fund Selector Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {funds.map((f) => {
          const selected = f.holding.schemeCode === activeFund.holding.schemeCode;
          return (
            <button
              key={f.holding.id}
              type="button"
              onClick={() => onSelectSchemeCode(f.holding.schemeCode)}
              className={`px-3 py-1.5 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                selected
                  ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {f.holding.schemeName.split(' - ')[0]} ({f.reportCardGrade})
            </button>
          );
        })}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        {/* Report Card Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-slate-900">{activeFund.holding.schemeName}</h3>
            <div className="text-xs text-slate-500 font-mono-tabular">
              AMFI #{activeFund.holding.schemeCode} · {activeFund.holding.fundHouse} ·{' '}
              {activeFund.holding.category} · {activeFund.holding.planType} Plan ·{' '}
              {activeFund.estExpenseRatio.toFixed(2)}% TER (
              {activeFund.terSource || 'Category Est.'})
            </div>
          </div>

          <div className="flex items-center gap-6 shrink-0">
            <div>
              <div className="text-[11px] text-slate-500">Report Card Grade</div>
              <div
                className={`text-2xl font-bold font-mono-tabular ${gradeColorClass(
                  activeFund.reportCardGrade
                )}`}
              >
                {activeFund.reportCardGrade}
              </div>
            </div>
            <div className="w-36">
              <div className="flex items-center justify-between text-[11px] text-slate-600 mb-1">
                <span>Consistency</span>
                <span className="font-mono-tabular font-semibold">
                  {activeFund.consistencyScore}/100
                </span>
              </div>
              <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-700 rounded-full"
                  style={{ width: `${activeFund.consistencyScore}%` }}
                />
              </div>
            </div>
            <div className="w-36">
              <div className="flex items-center justify-between text-[11px] text-slate-600 mb-1">
                <span>Downside Protection</span>
                <span className="font-mono-tabular font-semibold">
                  {activeFund.downsideProtectionScore}/100
                </span>
              </div>
              <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-green-600 rounded-full"
                  style={{ width: `${activeFund.downsideProtectionScore}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* NAV vs Benchmark Chart + Trailing Returns */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  NAV Growth Trajectory (Indexed to 100 vs {activeFund.benchmarkName})
                </div>
                <div className="text-[11px] text-slate-500">
                  Computed from historical AMFI daily NAVs up to {activeFund.navDate}
                </div>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['1y', '3y', '5y'] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setChartHorizon(h)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md uppercase ${
                      chartHorizon === h
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={reportCardChartData}
                  margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono' }}
                    minTickGap={32}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono' }}
                    width={48}
                  />
                  <Tooltip
                    formatter={(val: unknown, name?: string | number) => [
                      `${Number(val).toFixed(1)}`,
                      name === 'fundGrowth' ? 'Scheme (₹100 Base)' : 'Benchmark (₹100 Base)',
                    ]}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="fundGrowth"
                    stroke="#1D4ED8"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="benchmarkGrowth"
                    stroke="#94A3B8"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Trailing & Risk-Adjusted Table */}
          <div className="space-y-4">
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-700">
                Trailing CAGR vs Benchmark
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] text-slate-500">
                    <th className="py-2 px-3 text-left">Horizon</th>
                    <th className="py-2 px-3 text-right">Scheme</th>
                    <th className="py-2 px-3 text-right">Benchmark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono-tabular">
                  <tr>
                    <td className="py-2 px-3 text-slate-600">1Y Return</td>
                    <td className="py-2 px-3 text-right font-semibold text-slate-900">
                      {activeFund.return1Y !== null ? formatPercent(activeFund.return1Y) : '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-500">
                      {activeFund.benchmarkReturn1Y !== null
                        ? formatPercent(activeFund.benchmarkReturn1Y)
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-slate-600">3Y CAGR</td>
                    <td className="py-2 px-3 text-right font-semibold text-slate-900">
                      {activeFund.return3Y !== null ? formatPercent(activeFund.return3Y) : '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-500">
                      {activeFund.benchmarkReturn3Y !== null
                        ? formatPercent(activeFund.benchmarkReturn3Y)
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-slate-600">5Y CAGR</td>
                    <td className="py-2 px-3 text-right font-semibold text-slate-900">
                      {activeFund.return5Y !== null ? formatPercent(activeFund.return5Y) : '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-500">
                      {activeFund.benchmarkReturn5Y !== undefined &&
                      activeFund.benchmarkReturn5Y !== null
                        ? formatPercent(activeFund.benchmarkReturn5Y)
                        : '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="px-3.5 py-2 bg-slate-50 text-[11px] font-semibold text-slate-700">
                Risk-Adjusted Ratios (3Y Window)
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-slate-600">Jensen&apos;s Alpha (3Y)</span>
                <span
                  className={`font-mono-tabular font-semibold ${
                    (activeFund.alpha3Y ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
                  }`}
                >
                  {activeFund.alpha3Y !== null ? formatPercent(activeFund.alpha3Y) : '—'}
                </span>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-slate-600">Sharpe Ratio</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {activeFund.sharpeRatio !== null ? activeFund.sharpeRatio.toFixed(2) : '—'}
                </span>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-slate-600">Portfolio Beta</span>
                <span className="font-mono-tabular text-slate-800">
                  {activeFund.beta !== null ? activeFund.beta.toFixed(2) : '—'}
                </span>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-slate-600">Max Drawdown</span>
                <span className="font-mono-tabular text-red-700">
                  {activeFund.maxDrawdown !== null ? `${activeFund.maxDrawdown.toFixed(2)}%` : '—'}
                </span>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-slate-600">Downside Capture</span>
                <span className="font-mono-tabular text-slate-900">
                  {activeFund.downsideCapture !== null
                    ? `${activeFund.downsideCapture.toFixed(1)}%`
                    : '—'}
                </span>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-slate-600">1Y Rolling Beat Rate</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {activeFund.rollingBeatRate !== null ? `${activeFund.rollingBeatRate}%` : '—'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Selected Fund FIFO Lot & Exit-Load Schedule */}
        {activeFund.switchSuggestion.fifoBreakdown && (
          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900">
                FIFO Tax &amp; Exit-Load Lot Breakdown
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500">
                Held {activeFund.switchSuggestion.holdingDays}d · Exit Load{' '}
                {activeFund.switchSuggestion.exitLoadRatePct}% (
                {formatINR(activeFund.switchSuggestion.estimatedExitLoad)}) · Est. Tax (
                {activeFund.switchSuggestion.taxType}){' '}
                {formatINR(activeFund.switchSuggestion.estimatedTax)}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono-tabular">
              <div>
                <span className="text-[11px] text-slate-500 block font-sans">FIFO Lots</span>
                <span className="font-semibold text-slate-900">
                  {activeFund.switchSuggestion.fifoBreakdown.lotCount}{' '}
                  {activeFund.switchSuggestion.fifoBreakdown.lotCount === 1
                    ? 'lumpsum lot'
                    : 'SIP lots'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 block font-sans">
                  0% Exit-Load Eligible
                </span>
                <span className="font-semibold text-green-700">
                  {formatINR(activeFund.switchSuggestion.fifoBreakdown.exitLoadFreeValue)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 block font-sans">
                  LTCG (&gt;1Y) Value
                </span>
                <span className="font-semibold text-slate-900">
                  {formatINR(activeFund.switchSuggestion.fifoBreakdown.ltcgEligibleValue)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 block font-sans">
                  STCG / Locked Value
                </span>
                <span className="font-semibold text-amber-700">
                  {formatINR(activeFund.switchSuggestion.fifoBreakdown.stcgValue)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
