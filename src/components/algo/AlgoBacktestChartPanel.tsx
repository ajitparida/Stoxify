import { AlertTriangle, BarChart3, Pause, Play, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AlgoBacktestResult,
  AlgoStrategyRecord,
  AlgoStrategyStatus,
} from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';

interface AlgoBacktestChartPanelProps {
  backtesting: boolean;
  backtestError: string | null;
  backtestResult: AlgoBacktestResult | null;
  chartMode: 'equity' | 'drawdown';
  setChartMode: (mode: 'equity' | 'drawdown') => void;
  strategies: AlgoStrategyRecord[];
  onLoadStrategyIntoStudio: (strat: AlgoStrategyRecord) => void;
  onToggleStrategyStatus: (strategy: AlgoStrategyRecord, nextStatus: AlgoStrategyStatus) => Promise<void>;
  onDeleteStrategy: (strategyId: string) => Promise<void>;
}

export function AlgoBacktestChartPanel({
  backtesting,
  backtestError,
  backtestResult,
  chartMode,
  setChartMode,
  strategies,
  onLoadStrategyIntoStudio,
  onToggleStrategyStatus,
  onDeleteStrategy,
}: AlgoBacktestChartPanelProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Backtest Chart & Scorecard */}
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-700" />
              <span>
                {backtestResult
                  ? `Backtest Equity Curve: ${backtestResult.strategyName}`
                  : 'Historical OHLCV Backtest Curve'}
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {backtestResult
                ? `${backtestResult.barCount} bars · ${backtestResult.symbolsTested
                    .map((s) => s.replace(/\.(NS|BO)$/, ''))
                    .join(', ')} vs NIFTY 50`
                : 'Run a historical simulation to benchmark against Nifty 50.'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setChartMode('equity')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'equity'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Equity vs Nifty (100)
            </button>
            <button
              type="button"
              onClick={() => setChartMode('drawdown')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'drawdown'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Drawdown (%)
            </button>
          </div>
        </div>

        {backtestError && (
          <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{backtestError}</span>
          </div>
        )}

        {/* Chart Viewport */}
        <div className="h-72 w-full">
          {backtesting ? (
            <div className="h-full flex flex-col items-center justify-center text-xs text-slate-500 gap-2 bg-slate-50/70 rounded-lg border border-slate-100">
              <RefreshCw className="w-5 h-5 animate-spin text-blue-700" />
              <span>Running bar-by-bar OHLCV backtest & guardrail checks...</span>
            </div>
          ) : backtestResult && backtestResult.equityCurve.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'equity' ? (
                <LineChart
                  data={backtestResult.equityCurve}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#cbd5e1' }}
                    minTickGap={28}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                    width={46}
                  />
                  <ReferenceLine y={100} stroke="#94a3b8" strokeDasharray="3 3" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown, name: unknown) => [
                      `${Number(value).toFixed(2)}`,
                      name === 'equityIndexed' ? 'Algo Strategy (Base 100)' : 'NIFTY 50 (Base 100)',
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="equityIndexed"
                    name="equityIndexed"
                    stroke="#1d4ed8"
                    strokeWidth={2.2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="niftyIndexed"
                    name="niftyIndexed"
                    stroke="#64748b"
                    strokeWidth={1.6}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                </LineChart>
              ) : (
                <AreaChart
                  data={backtestResult.equityCurve}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#cbd5e1' }}
                    minTickGap={28}
                  />
                  <YAxis
                    domain={['auto', 0]}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                    width={46}
                    tickFormatter={(v: number) => `${v}%`}
                  />
                  <ReferenceLine y={0} stroke="#94a3b8" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [`${Number(value).toFixed(2)}%`, 'Drawdown']}
                  />
                  <Area
                    type="monotone"
                    dataKey="drawdownPct"
                    stroke="#dc2626"
                    fill="#fee2e2"
                    strokeWidth={1.8}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-lg">
              No historical backtest data yet. Click Run Historical Backtest above.
            </div>
          )}
        </div>

        {/* 8-Metric Backtest KPI Grid */}
        {backtestResult && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
            <div>
              <div className="text-[11px] text-slate-500">Final Equity</div>
              <div className="text-sm font-bold font-mono-tabular text-slate-900">
                {formatINR(backtestResult.summary.finalEquity)}
              </div>
              <div
                className={`text-[11px] font-mono-tabular font-semibold ${
                  backtestResult.summary.netPnl >= 0 ? 'text-green-700' : 'text-red-700'
                }`}
              >
                {backtestResult.summary.netPnl >= 0 ? '+' : ''}
                {formatINR(backtestResult.summary.netPnl)}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-500">Total Return vs Nifty</div>
              <div
                className={`text-sm font-bold font-mono-tabular ${
                  backtestResult.summary.totalReturnPct >= 0 ? 'text-green-700' : 'text-red-700'
                }`}
              >
                {formatPercent(backtestResult.summary.totalReturnPct)}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500">
                Alpha {formatPercent(backtestResult.summary.alphaPct)}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-500">Sharpe / Max DD</div>
              <div className="text-sm font-bold font-mono-tabular text-slate-900">
                {backtestResult.summary.sharpeRatio.toFixed(2)}
              </div>
              <div className="text-[11px] font-mono-tabular text-red-700">
                -{backtestResult.summary.maxDrawdownPct.toFixed(2)}% DD
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-500">Win Rate / Profit Factor</div>
              <div className="text-sm font-bold font-mono-tabular text-slate-900">
                {backtestResult.summary.winRatePct.toFixed(1)}% ({backtestResult.summary.winningTrades}/
                {backtestResult.summary.totalTrades})
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500">
                PF {backtestResult.summary.profitFactor.toFixed(2)} · {backtestResult.summary.guardrailHaltsTriggered} halts
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Right Column: Saved Paper Strategies */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Saved Paper Strategies ({strategies.length})
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Click any strategy to load its rules into Rule Studio
              </p>
            </div>
          </div>

          {/* Saved Strategies List */}
          <div>
            {strategies.length === 0 ? (
              <div className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg p-3.5 text-center">
                No saved bots yet. Click <strong>Save & Activate Paper Bot</strong> above to deploy your rules in paper mode.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                {strategies.map((strat) => {
                  const isActive = strat.status === 'ACTIVE';
                  const isRiskHalted = strat.status === 'PAUSED_RISK_CAP';
                  return (
                    <div key={strat.id} className="py-2.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onLoadStrategyIntoStudio(strat)}
                          className="text-left min-w-0 hover:text-blue-700"
                        >
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {strat.name}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-tabular truncate">
                            {strat.symbols.map((s) => s.replace(/\.(NS|BO)$/, '')).join(', ')} · SL {strat.stopLossPct}% · Cap {strat.dailyLossCapPct}%
                          </div>
                        </button>

                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'bg-green-50 text-green-800 border-green-200'
                              : isRiskHalted
                              ? 'bg-red-50 text-red-800 border-red-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {isRiskHalted ? 'RISK HALT' : strat.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono-tabular text-slate-500">
                          {strat.lastBacktestReturnPct !== undefined
                            ? `Backtest ${formatPercent(strat.lastBacktestReturnPct)}`
                            : formatINR(strat.virtualCapital)}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isActive ? (
                            <button
                              type="button"
                              onClick={() => void onToggleStrategyStatus(strat, 'PAUSED')}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 rounded hover:bg-slate-200"
                            >
                              <Pause className="w-3 h-3" /> Pause
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void onToggleStrategyStatus(strat, 'ACTIVE')}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-blue-800 bg-blue-50 rounded hover:bg-blue-100"
                            >
                              {isRiskHalted ? (
                                <>
                                  <RotateCcw className="w-3 h-3" /> Reset Cap
                                </>
                              ) : (
                                <>
                                  <Play className="w-3 h-3" /> Activate
                                </>
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void onDeleteStrategy(strat.id)}
                            className="p-1 text-slate-400 hover:text-red-700 rounded"
                            aria-label={`Delete ${strat.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
