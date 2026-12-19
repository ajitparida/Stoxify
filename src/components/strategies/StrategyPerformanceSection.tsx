import { useMemo } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AiStrategyBasket } from '../../types/market';
import { formatPercent } from '../../utils/portfolioAnalytics';
import { buildStrategyBeginnerSummary } from '../../utils/beginnerIntelligence';
import { TermExplainer } from '../TermExplainer';

interface StrategyPerformanceSectionProps {
  activeStrategy: AiStrategyBasket;
  isBeginner: boolean;
  chartHorizon: '6m' | '1y';
  onChangeHorizon: (h: '6m' | '1y') => void;
  onOpenVisualGuide: () => void;
  onInspectChart: (symbol: string) => void;
}

export function StrategyPerformanceSection({
  activeStrategy,
  isBeginner,
  chartHorizon,
  onChangeHorizon,
  onOpenVisualGuide,
  onInspectChart,
}: StrategyPerformanceSectionProps) {
  const normalizedChartPoints = useMemo(() => {
    if (activeStrategy.chartSeries.length === 0) return [];
    const series = activeStrategy.chartSeries;
    const windowSlice =
      chartHorizon === '6m' && series.length > 126
        ? series.slice(series.length - 126)
        : series;
    const baseStrat = windowSlice[0]?.strategyIndexed || 100;
    const baseNifty = windowSlice[0]?.niftyIndexed || 100;

    return windowSlice.map((pt) => ({
      dateLabel: pt.dateLabel,
      strategyIndexed: Number(((pt.strategyIndexed / baseStrat) * 100).toFixed(2)),
      niftyIndexed: Number(((pt.niftyIndexed / baseNifty) * 100).toFixed(2)),
    }));
  }, [activeStrategy, chartHorizon]);

  return (
    <>
      {/* Selected Strategy KPI Strip + Methodology */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <div className="text-xs text-slate-500">
              {activeStrategy.rebalanceCadence}
              <span className="mx-1.5">·</span>
              <span>{activeStrategy.riskProfile} Risk Mandate</span>
              <span className="mx-1.5">·</span>
              <span className="font-mono-tabular">
                Equal-weight ({activeStrategy.constituents[0]?.weightPercent ?? 12.5}% target/stock)
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 mt-0.5">
              {activeStrategy.name}
            </h3>
          </div>
          <div className="text-xs text-slate-600 max-w-xl leading-relaxed space-y-1.5">
            {isBeginner ? (
              <>
                <p className="text-slate-800 font-medium">
                  {buildStrategyBeginnerSummary(activeStrategy)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {activeStrategy.methodology}{' '}
                  <button
                    type="button"
                    onClick={onOpenVisualGuide}
                    className="text-blue-700 hover:underline font-medium"
                  >
                    Learn what these metrics mean →
                  </button>
                </p>
              </>
            ) : (
              activeStrategy.methodology
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">6-Month Basket Return</div>
            <div
              className={`text-xl font-bold font-mono-tabular mt-1 ${
                (activeStrategy.return6M ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
              }`}
            >
              {formatPercent(activeStrategy.return6M)}
            </div>
            <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
              Alpha {formatPercent(activeStrategy.alpha6M)} vs Nifty ({formatPercent(activeStrategy.nifty6M)})
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">1-Year Basket Return</div>
            <div
              className={`text-xl font-bold font-mono-tabular mt-1 ${
                (activeStrategy.return1Y ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
              }`}
            >
              {formatPercent(activeStrategy.return1Y)}
            </div>
            <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
              Alpha {formatPercent(activeStrategy.alpha1Y)} vs Nifty ({formatPercent(activeStrategy.nifty1Y)})
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">1-Month Short Momentum</div>
            <div
              className={`text-xl font-bold font-mono-tabular mt-1 ${
                (activeStrategy.return1M ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
              }`}
            >
              {formatPercent(activeStrategy.return1M)}
            </div>
            <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
              Nifty 1M: {formatPercent(activeStrategy.nifty1M)}
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">
              <TermExplainer
                term="roce"
                customBeginnerLabel="Average Business Efficiency"
                customProLabel="Portfolio Fundamental Profile"
                align="right"
              />
            </div>
            <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">
              {activeStrategy.avgRoce !== null ? `${activeStrategy.avgRoce.toFixed(1)}% ROCE` : '—'}
            </div>
            <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
              <TermExplainer
                term="pe_ratio"
                customBeginnerLabel="Avg Price/Earnings"
                customProLabel="Avg P/E"
                align="right"
              />:{' '}
              {activeStrategy.avgPe !== null ? `${activeStrategy.avgPe.toFixed(1)}x` : 'N/A'}
            </div>
          </div>
        </div>
      </div>

      {/* Benchmark Chart + Monthly Rotation Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Indexed Performance vs Nifty 50 (Base 100)
              </h4>
              <p className="text-xs text-slate-500">
                Equal-weighted constituent basket tracked daily against live ^NSEI closes
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 shrink-0">
              {(['6m', '1y'] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => onChangeHorizon(h)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    chartHorizon === h
                      ? 'bg-white text-blue-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {h.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {normalizedChartPoints.length === 0 ? (
            <div className="h-[270px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
              Historical benchmark curve unavailable for this basket.
            </div>
          ) : (
            <div className="h-[270px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={normalizedChartPoints}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    minTickGap={28}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    width={46}
                  />
                  <ReferenceLine y={100} stroke="#CBD5E1" strokeDasharray="2 2" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    formatter={(val: unknown, name: unknown) => [
                      `${Number(val).toFixed(2)}`,
                      name === 'strategyIndexed' ? activeStrategy.name : 'Nifty 50 (^NSEI)',
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="strategyIndexed"
                    stroke="#1D4ED8"
                    strokeWidth={2.2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="niftyIndexed"
                    stroke="#64748B"
                    strokeWidth={1.75}
                    strokeDasharray="4 4"
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="flex items-center gap-5 text-xs text-slate-600 mt-3 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <span className="w-4 h-0.5 bg-blue-700 inline-block" />
              <span className="font-semibold text-slate-800">{activeStrategy.name}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-4 h-0.5 border-t-2 border-dashed border-slate-500 inline-block" />
              <span>Nifty 50 (^NSEI)</span>
            </div>
          </div>
        </div>

        {/* Recent Monthly Rotation Ledger */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="space-y-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Recent Rebalance Rotation Log
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Trims stretched profits and rotates fresh weight into higher-score setups
              </p>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {activeStrategy.recentRotations.map((rot, idx) => {
                const isIn = rot.action === 'ROTATE_IN';
                return (
                  <button
                    key={`${rot.symbol}_${rot.action}_${idx}`}
                    type="button"
                    onClick={() => onInspectChart(rot.symbol)}
                    className="w-full p-3 text-left hover:bg-slate-50 transition-colors flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold border rounded ${
                            isIn
                              ? 'bg-green-50 text-green-800 border-green-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {isIn ? (
                            <ArrowUpRight className="w-3 h-3" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3" />
                          )}
                          {isIn ? 'ROTATE IN' : 'BOOKED OUT'}
                        </span>
                        <span className="text-xs font-bold text-slate-900">
                          {rot.ticker}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {rot.companyName} · {rot.sector}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                        {rot.reason}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-tabular font-semibold text-slate-700 shrink-0">
                      {rot.returnTag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-[11px] text-slate-400 mt-3 pt-3 border-t border-slate-100">
            Click any rotated ticker to open its live candlestick chart &amp; AI Outlook.
          </p>
        </div>
      </div>
    </>
  );
}
