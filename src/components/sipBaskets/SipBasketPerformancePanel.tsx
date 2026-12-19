import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ComputedMfSipBasket, MfMarketRegime } from '../../types/market';
import { formatChartMonth, regimeShortLabel, regimeToneClass } from './sipBasketHelpers';

interface SipBasketPerformancePanelProps {
  activeBasket: ComputedMfSipBasket;
  currentRegime: MfMarketRegime;
  perfMode: 'SIP' | 'LUMPSUM';
  onChangePerfMode: (mode: 'SIP' | 'LUMPSUM') => void;
}

export function SipBasketPerformancePanel({
  activeBasket,
  currentRegime,
  perfMode,
  onChangePerfMode,
}: SipBasketPerformancePanelProps) {
  return (
    <div className="xl:col-span-7 space-y-6">
      {/* Past Performance Comparison Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Past Performance · {activeBasket.name}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Real monthly-rebalanced Direct AMFI NAV simulation vs {activeBasket.benchmarkLabel}
            </p>
          </div>

          {/* SIP | Lumpsum Toggle */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => onChangePerfMode('SIP')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                perfMode === 'SIP'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              SIP
            </button>
            <button
              type="button"
              onClick={() => onChangePerfMode('LUMPSUM')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                perfMode === 'LUMPSUM'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Lumpsum
            </button>
          </div>
        </div>

        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Horizon</th>
                <th className="py-3 px-4 text-right">
                  This {perfMode === 'SIP' ? 'SIP' : 'Basket'} (
                  {perfMode === 'SIP' ? 'XIRR' : 'CAGR'})
                </th>
                <th className="py-3 px-4 text-right">Alpha vs Benchmark</th>
                <th className="py-3 px-4 text-right">{activeBasket.benchmarkLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {activeBasket.performance.map((row) => {
                const basketVal = perfMode === 'SIP' ? row.sipReturnPct : row.lumpsumReturnPct;
                const benchVal = perfMode === 'SIP' ? row.sipBenchmarkPct : row.lumpsumBenchmarkPct;
                const alphaVal = perfMode === 'SIP' ? row.sipAlphaPct : row.lumpsumAlphaPct;
                const posAlpha = (alphaVal ?? 0) >= 0;

                return (
                  <tr
                    key={row.horizonKey}
                    className={`hover:bg-slate-50/70 ${
                      row.horizonKey === 'SINCE_LIVE' ? 'bg-slate-50/60 font-medium' : ''
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="text-slate-900 font-medium">{row.label}</div>
                      {row.subLabel && (
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          {row.subLabel}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                      {basketVal !== null ? `${basketVal.toFixed(2)}%` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {alphaVal !== null ? (
                        <span
                          className={`font-semibold ${
                            posAlpha ? 'text-green-700' : 'text-red-700'
                          }`}
                        >
                          {posAlpha ? '+' : ''}
                          {alphaVal.toFixed(2)}% Alpha
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                      {benchVal !== null ? `${benchVal.toFixed(2)}%` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Risk / Downside Control Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            <div className="text-slate-500">Basket Max Drawdown</div>
            <div className="font-mono-tabular font-bold text-slate-900 text-sm mt-0.5">
              {activeBasket.maxDrawdownPct !== null
                ? `${activeBasket.maxDrawdownPct.toFixed(2)}%`
                : '—'}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            <div className="text-slate-500">{activeBasket.benchmarkLabel} Max Drawdown</div>
            <div className="font-mono-tabular font-bold text-slate-900 text-sm mt-0.5">
              {activeBasket.benchmarkMaxDrawdownPct !== null
                ? `${activeBasket.benchmarkMaxDrawdownPct.toFixed(2)}%`
                : '—'}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            <div className="text-slate-500">Weighted Direct TER</div>
            <div className="font-mono-tabular font-bold text-green-700 text-sm mt-0.5">
              {activeBasket.weightedTerPct.toFixed(2)}% p.a.
            </div>
          </div>
        </div>
      </div>

      {/* 100-Indexed Growth Curve + Regime Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Growth of ₹100 (Monthly Rebalanced) vs {activeBasket.benchmarkLabel}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Hover any month to inspect the active market regime and Equity / Gold / Debt mix
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-blue-700 inline-block" />
              {activeBasket.name}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-slate-400 inline-block" />
              {activeBasket.benchmarkLabel}
            </span>
          </div>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={activeBasket.growthSeries}
              margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={formatChartMonth}
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
                minTickGap={36}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
                width={44}
                domain={['auto', 'auto']}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0].payload as ComputedMfSipBasket['growthSeries'][0];
                  return (
                    <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-sm text-xs space-y-1">
                      <div className="font-semibold text-slate-900 font-mono-tabular">
                        {pt.date} · {regimeShortLabel(pt.regime)}
                      </div>
                      <div className="flex justify-between gap-4 font-mono-tabular">
                        <span className="text-blue-700 font-medium">{activeBasket.name}:</span>
                        <span className="font-semibold text-slate-900">
                          ₹{pt.basketIndex.toFixed(1)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4 font-mono-tabular">
                        <span className="text-slate-500">{activeBasket.benchmarkLabel}:</span>
                        <span className="text-slate-700">₹{pt.benchmarkIndex.toFixed(1)}</span>
                      </div>
                      <div className="pt-1 border-t border-slate-100 text-[11px] text-slate-500 font-mono-tabular">
                        Mix: Equity {pt.equityPct}% · Gold {pt.goldPct}% · Debt {pt.debtPct}%
                      </div>
                    </div>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="basketIndex"
                stroke="#1d4ed8"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="benchmarkIndex"
                stroke="#94a3b8"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* 3-Regime Tactical Allocation Matrix */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          {(['BULL', 'SIDEWAYS', 'DEFENSIVE'] as const).map((rKey) => {
            const m = activeBasket.regimeMatrix[rKey];
            const isCurrent = currentRegime === rKey;
            return (
              <div
                key={rKey}
                className={`rounded-lg px-3.5 py-2.5 border text-xs ${
                  isCurrent ? 'bg-blue-50/50 border-blue-300' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className={`font-semibold ${regimeToneClass(rKey)}`}>
                    {regimeShortLabel(rKey)}
                  </span>
                  {isCurrent && (
                    <span className="text-[11px] font-semibold text-blue-700">Active</span>
                  )}
                </div>
                <div className="font-mono-tabular text-slate-700 mt-1">
                  Eq {m.equityPct}% · Gold {m.goldPct}% · Debt {m.debtPct}%
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
