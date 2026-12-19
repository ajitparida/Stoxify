import { AlertTriangle, CheckCircle2, LineChart, ShieldAlert } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MarketQuote } from '../../types/market';
import type { ChartOverlayLevels } from '../MarketChartTerminal';
import {
  formatINR,
  type PortfolioDiagnosticsSummary,
} from '../../utils/portfolioAnalytics';
import { PortfolioHedgeCalculator } from '../PortfolioHedgeCalculator';

const CAP_COLORS = ['#1D4ED8', '#0284C7', '#0F766E', '#64748B'];
const SECTOR_COLORS = ['#1D4ED8', '#0F766E', '#0284C7', '#D97706', '#475569', '#64748B'];

interface DiagnosticsAllocationTabProps {
  diagnostics: PortfolioDiagnosticsSummary;
  totalEquityValue: number;
  niftyQuote: MarketQuote | null;
  onInspectChart: (symbol: string, levels?: ChartOverlayLevels) => void;
}

export function DiagnosticsAllocationTab({
  diagnostics,
  totalEquityValue,
  niftyQuote,
  onInspectChart,
}: DiagnosticsAllocationTabProps) {
  return (
    <div className="space-y-5">
      {/* Authoritative Sector Allocation + Market-Cap Mix */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">Sector Capital Allocation</h3>
            <p className="text-xs text-slate-500">
              Real-time equity weight distribution across NSE/BSE sectors
            </p>
          </div>
          {diagnostics.sectorBreakdown.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-slate-400">
              No active equity holdings
            </div>
          ) : (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={diagnostics.sectorBreakdown}
                  layout="vertical"
                  margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    tickFormatter={(v: number) => `${v}%`}
                    tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'JetBrains Mono' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="sector"
                    width={130}
                    tick={{ fontSize: 12, fill: '#0F172A' }}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(v: unknown) => [`${Number(v).toFixed(1)}%`, 'Portfolio Weight']}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="weightPercent"
                    radius={[0, 4, 4, 0]}
                    barSize={18}
                    isAnimationActive={false}
                  >
                    {diagnostics.sectorBreakdown.map((entry, idx) => (
                      <Cell
                        key={entry.sector}
                        fill={SECTOR_COLORS[idx % SECTOR_COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Market Cap Mix Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <h3 className="text-sm font-bold text-slate-900">Market-Cap Exposure</h3>
          <p className="text-xs text-slate-500 mb-3">Allocation by SEBI market-cap tier</p>

          {diagnostics.capMix.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
              No active holdings
            </div>
          ) : (
            <>
              <div className="h-[175px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={diagnostics.capMix}
                      dataKey="weightPercent"
                      nameKey="cap"
                      innerRadius={46}
                      outerRadius={72}
                      paddingAngle={2}
                      isAnimationActive={false}
                    >
                      {diagnostics.capMix.map((entry, idx) => (
                        <Cell key={entry.cap} fill={CAP_COLORS[idx % CAP_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown) => [`${Number(val).toFixed(1)}%`, 'Weight']}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E2E8F0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 mt-2 pt-3 border-t border-slate-100">
                {diagnostics.capMix.map((item, idx) => (
                  <div key={item.cap} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 text-slate-700">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: CAP_COLORS[idx % CAP_COLORS.length] }}
                      />
                      <span>{item.cap}</span>
                    </div>
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {item.weightPercent.toFixed(1)}% · {formatINR(item.value, true)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Concentration & Risk Alerts */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Concentration &amp; Dead-Stock Risk Alerts
          </h3>
          <p className="text-xs text-slate-500">
            Automated flags evaluating single-stock concentration limits, 200-DMA breakdowns, and benchmark drag
          </p>
        </div>

        {diagnostics.concentrationAlerts.length === 0 ? (
          <div className="py-8 text-center border border-slate-100 rounded-lg bg-slate-50/50 space-y-2">
            <CheckCircle2 className="w-6 h-6 text-green-700 mx-auto" />
            <div className="text-sm font-semibold text-slate-900">
              No Critical Concentration or Dead-Stock Flags
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Your holdings are diversified across sectors and holding above long-term momentum baselines.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {diagnostics.concentrationAlerts.map((alert, i) => (
              <div
                key={i}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  {alert.severity === 'critical' ? (
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-xs font-bold text-slate-900">{alert.title}</div>
                    <div className="text-xs text-slate-600 mt-0.5">{alert.detail}</div>
                  </div>
                </div>
                {alert.symbol && (
                  <button
                    type="button"
                    onClick={() => onInspectChart(alert.symbol!)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <LineChart className="w-3.5 h-3.5" /> Review Chart
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Portfolio 80/20 Cash Reserve & Live Index Bear Put Spread Hedge Calculator */}
      <PortfolioHedgeCalculator
        totalEquityValue={totalEquityValue}
        weightedBeta={diagnostics.weightedBeta}
        niftyQuote={niftyQuote}
      />
    </div>
  );
}
