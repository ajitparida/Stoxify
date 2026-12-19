import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronUp, Database, RotateCcw, Search } from 'lucide-react';
import type {
  BacktestHorizonDays,
  BacktestHorizonSummary,
  BacktestRunResult,
} from '../../types/market';
import { TermExplainer } from '../TermExplainer';
import { formatNum, formatPlainPct } from './backtestFormatters';

interface BacktestOverviewTabProps {
  runResult: BacktestRunResult;
  selectedHorizon: BacktestHorizonDays;
  selectedHorizonSummary: BacktestHorizonSummary | null;
  onSelectHorizon: (days: BacktestHorizonDays) => void;
}

export function BacktestOverviewTab({
  runResult,
  selectedHorizon,
  selectedHorizonSummary,
  onSelectHorizon,
}: BacktestOverviewTabProps) {
  const [showDataQuality, setShowDataQuality] = useState(false);
  const [dqSearch, setDqSearch] = useState('');
  const [dqStatusFilter, setDqStatusFilter] = useState<
    'ALL' | 'OK' | 'PARTIAL_HISTORY' | 'UNAVAILABLE'
  >('ALL');

  const filteredDataQuality = useMemo(() => {
    const q = dqSearch.trim().toLowerCase();
    return runResult.dataQuality.filter((item) => {
      if (dqStatusFilter !== 'ALL' && item.status !== dqStatusFilter) return false;
      if (!q) return true;
      return (
        item.ticker.toLowerCase().includes(q) ||
        item.symbol.toLowerCase().includes(q) ||
        (item.note || '').toLowerCase().includes(q)
      );
    });
  }, [runResult, dqSearch, dqStatusFilter]);

  return (
    <div className="space-y-6">
      {/* 4 Headline KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            Portfolio CAGR ({runResult.portfolioMetrics.yearsSimulated.toFixed(1)}Y)
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-bold font-mono-tabular text-slate-900">
              {formatNum(runResult.portfolioMetrics.portfolioCagrPct)}
            </span>
            <span
              className={`text-xs font-mono-tabular font-semibold ${
                runResult.portfolioMetrics.excessCagrPct >= 0 ? 'text-green-700' : 'text-red-700'
              }`}
            >
              {formatNum(runResult.portfolioMetrics.excessCagrPct)} vs Nifty
            </span>
          </div>
          <div className="text-[11px] font-mono-tabular text-slate-500 mt-1">
            Nifty 50 CAGR: {formatNum(runResult.portfolioMetrics.niftyCagrPct)} ·{' '}
            {runResult.costBps} bps cost
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            <TermExplainer
              term="max_drawdown"
              customBeginnerLabel="Worst Drop vs Nifty 50"
              customProLabel="Max Drawdown vs Nifty 50"
            />
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-bold font-mono-tabular text-red-700">
              -{runResult.portfolioMetrics.maxDrawdownPct.toFixed(1)}%
            </span>
            <span className="text-xs font-mono-tabular text-slate-500">
              Nifty -{runResult.portfolioMetrics.niftyMaxDrawdownPct.toFixed(1)}%
            </span>
          </div>
          <div className="text-[11px] font-mono-tabular text-slate-500 mt-1">
            Ann. Vol: {runResult.portfolioMetrics.annualizedVolatilityPct.toFixed(1)}% · Turnover{' '}
            {runResult.portfolioMetrics.annualTurnoverPct.toFixed(0)}%/yr
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            <TermExplainer
              term="sharpe"
              customBeginnerLabel="Return Smoothness (Sharpe)"
              customProLabel="Risk-Adjusted Edge (Sharpe / PF)"
            />
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-bold font-mono-tabular text-slate-900">
              {runResult.portfolioMetrics.sharpeRatio !== null
                ? runResult.portfolioMetrics.sharpeRatio.toFixed(2)
                : '—'}
            </span>
            <span className="text-xs font-mono-tabular font-semibold text-blue-700">
              PF {runResult.portfolioMetrics.profitFactor?.toFixed(2) ?? '—'}x
            </span>
          </div>
          <div className="text-[11px] font-mono-tabular text-slate-500 mt-1">
            Sortino {runResult.portfolioMetrics.sortinoRatio?.toFixed(2) ?? '—'} ·{' '}
            {runResult.portfolioMetrics.totalClosedTrades} closed trades
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            <TermExplainer
              term="win_rate"
              customBeginnerLabel={`${selectedHorizonSummary?.horizonLabel ?? '3M'} Winning Trade %`}
              customProLabel={`${selectedHorizonSummary?.horizonLabel ?? '3M'} BUY Win Rate & Total Return`}
              align="right"
            />
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-bold font-mono-tabular text-green-700">
              {formatPlainPct(selectedHorizonSummary?.buyWinRatePct)}
            </span>
            <span
              className={`text-xs font-mono-tabular font-semibold ${
                (selectedHorizonSummary?.avgNetTotalReturnPct ?? 0) >= 0
                  ? 'text-green-700'
                  : 'text-red-700'
              }`}
            >
              {formatNum(selectedHorizonSummary?.avgNetTotalReturnPct)} avg
            </span>
          </div>
          <div className="text-[11px] font-mono-tabular text-slate-500 mt-1">
            {selectedHorizonSummary?.resolvedBuyCount ?? 0} resolved ·{' '}
            {selectedHorizonSummary?.pendingBuyCount ?? 0} pending
          </div>
        </div>
      </div>

      {/* 10-Year Indexed Equity Curve & Underwater Drawdown */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              10-Year Capital-Constrained Equity Curve vs Nifty 50 (Base = 100)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Equal-weight max 10 concurrent BUY positions,{' '}
              <span className="font-mono-tabular">T+1</span> open entry, daily target/stop
              monitoring &amp; EXIT rotation ({runResult.portfolioMetrics.startDate} to{' '}
              {runResult.portfolioMetrics.endDate}).
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-medium">
            <span className="flex items-center gap-1.5 text-slate-800">
              <span className="w-3 h-0.5 bg-blue-700 inline-block" />
              Stoxify Signals ({formatNum(runResult.portfolioMetrics.portfolioTotalReturnPct)})
            </span>
            <span className="flex items-center gap-1.5 text-slate-500">
              <span className="w-3 h-0.5 bg-slate-400 inline-block" />
              Nifty 50 ({formatNum(runResult.portfolioMetrics.niftyTotalReturnPct)})
            </span>
          </div>
        </div>

        <div className="h-[290px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={runResult.equityCurve}
              margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'JetBrains Mono' }}
                tickFormatter={(d: string) => d.slice(0, 7)}
                minTickGap={36}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                orientation="right"
                tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'JetBrains Mono' }}
                tickFormatter={(v: number) => `${v.toFixed(0)}`}
                axisLine={false}
                tickLine={false}
                width={54}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E2E8F0',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                formatter={(val: unknown, name) => [
                  `${Number(val).toFixed(1)}`,
                  String(name ?? '') === 'portfolioIndexed' ? 'Stoxify Portfolio' : 'Nifty 50',
                ]}
              />
              <ReferenceLine y={100} stroke="#CBD5E1" strokeDasharray="3 3" />
              <Line
                type="monotone"
                dataKey="portfolioIndexed"
                stroke="#1D4ED8"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="niftyIndexed"
                stroke="#94A3B8"
                strokeWidth={1.75}
                strokeDasharray="4 3"
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Synchronized Underwater Drawdown */}
        <div className="pt-3 border-t border-slate-100">
          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1.5">
            <span className="font-semibold text-slate-700">Underwater Drawdown (%)</span>
            <span>Portfolio vs Nifty 50 Peak-to-Trough</span>
          </div>
          <div className="h-[115px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={runResult.equityCurve}
                margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                <XAxis dataKey="date" hide />
                <YAxis
                  orientation="right"
                  tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono' }}
                  tickFormatter={(v: number) => `${v.toFixed(0)}%`}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                  tickCount={3}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(val: unknown, name) => [
                    `${Number(val).toFixed(1)}%`,
                    String(name ?? '') === 'drawdownPct' ? 'Portfolio DD' : 'Nifty 50 DD',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="niftyDrawdownPct"
                  stroke="#94A3B8"
                  fill="#E2E8F0"
                  fillOpacity={0.45}
                  strokeWidth={1}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="drawdownPct"
                  stroke="#DC2626"
                  fill="#FEE2E2"
                  fillOpacity={0.55}
                  strokeWidth={1.5}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Multi-Horizon Performance Matrix (1M, 3M, 6M, 1Y, 5Y, 10Y) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Multi-Horizon Signal Performance Matrix (1M · 3M · 6M · 1Y · 5Y · 10Y)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Separate Price Return vs Dividend-Adjusted Total Return after {runResult.costBps}{' '}
              bps/leg cost. Incomplete forward windows are marked Pending and excluded from
              denominators.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Horizon</th>
                <th className="py-2.5 px-3 text-right">Resolved / Pending</th>
                <th className="py-2.5 px-3 text-right">BUY Win %</th>
                <th className="py-2.5 px-3 text-right">Beat Nifty %</th>
                <th className="py-2.5 px-3 text-right">Avg Price Net</th>
                <th className="py-2.5 px-3 text-right">Avg Total Net</th>
                <th className="py-2.5 px-3 text-right">Excess vs Nifty</th>
                <th className="py-2.5 px-3 text-right">Target / Stop %</th>
                <th className="py-2.5 px-3 text-right">Profit Factor</th>
                <th className="py-2.5 px-4 text-right">EXIT Avoided Loss</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {runResult.horizonSummaries.map((h) => {
                const isSelected = h.horizonDays === selectedHorizon;
                return (
                  <tr
                    key={h.horizonDays}
                    onClick={() => onSelectHorizon(h.horizonDays)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-semibold text-slate-900 font-mono-tabular">
                      {h.horizonLabel}{' '}
                      <span className="text-[10px] font-normal text-slate-400">
                        ({h.horizonDays}d)
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                      {h.resolvedBuyCount}
                      {h.pendingBuyCount > 0 && (
                        <span className="text-slate-400"> / {h.pendingBuyCount}p</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900">
                      {formatPlainPct(h.buyWinRatePct)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                      {formatPlainPct(h.buyBeatNiftyRatePct)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono-tabular ${
                        (h.avgNetPriceReturnPct ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      {formatNum(h.avgNetPriceReturnPct)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                        (h.avgNetTotalReturnPct ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      {formatNum(h.avgNetTotalReturnPct)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                        (h.avgExcessReturnPct ?? 0) >= 0 ? 'text-blue-700' : 'text-red-700'
                      }`}
                    >
                      {formatNum(h.avgExcessReturnPct)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                      <span className="text-green-700">
                        {formatPlainPct(h.targetHitRatePct, 0)}
                      </span>{' '}
                      /{' '}
                      <span className="text-red-700">
                        {formatPlainPct(h.stopHitRatePct, 0)}
                      </span>
                      {h.sameBarStopFirstCount > 0 && (
                        <span
                          className="text-[10px] text-amber-700 ml-1"
                          title="Same-bar dual hits resolved conservatively as STOP_FIRST"
                        >
                          ({h.sameBarStopFirstCount} SB)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900">
                      {h.profitFactor !== null ? `${h.profitFactor.toFixed(2)}x` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-700">
                      {formatPlainPct(h.exitAvoidanceRatePct)}{' '}
                      <span className="text-[10px] text-slate-400">
                        ({h.resolvedExitCount})
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collapsible Data Quality & Corporate Actions Audit */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowDataQuality((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-slate-500" />
            <span className="text-xs font-bold text-slate-900">
              Data Quality, Corporate Actions &amp; Methodology Transparency
            </span>
            <span className="text-[11px] font-mono-tabular text-slate-500">
              ({runResult.symbolsEvaluated.length}/{runResult.symbolsRequested.length} symbols
              loaded)
            </span>
          </div>
          {showDataQuality ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>
        {showDataQuality && (
          <div className="border-t border-slate-100 p-5 space-y-4">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 leading-relaxed space-y-1.5">
              <div>
                <span className="font-semibold text-slate-900">Methodology Disclosure: </span>
                {runResult.methodologyNote}
              </div>
              <div className="text-amber-900">
                <span className="font-semibold">Survivorship Caveat: </span>
                {runResult.survivorshipDisclosure ??
                  'Active NSE universe only (Flagship 17 large-caps + user holdings from Yahoo Finance); delisted, suspended, and renamed historical equities are excluded, which can introduce survivorship bias in 10Y aggregate returns.'}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={dqSearch}
                  onChange={(e) => setDqSearch(e.target.value)}
                  placeholder="Filter symbol or note..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <select
                value={dqStatusFilter}
                onChange={(e) =>
                  setDqStatusFilter(
                    e.target.value as 'ALL' | 'OK' | 'PARTIAL_HISTORY' | 'UNAVAILABLE'
                  )
                }
                aria-label="Filter data quality by status"
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">Status: All</option>
                <option value="OK">OK</option>
                <option value="PARTIAL_HISTORY">Partial History</option>
                <option value="UNAVAILABLE">Unavailable</option>
              </select>
              {(dqSearch.trim() !== '' || dqStatusFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setDqSearch('');
                    setDqStatusFilter('ALL');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              )}
              <span className="text-xs font-mono-tabular text-slate-500 ml-auto">
                Showing {filteredDataQuality.length} of {runResult.dataQuality.length}
              </span>
            </div>
            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2 px-3">Symbol</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3 text-right">History</th>
                    <th className="py-2 px-3 text-right">Bars</th>
                    <th className="py-2 px-3 text-right">Dividends / Splits</th>
                    <th className="py-2 px-3">Date Span &amp; Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDataQuality.map((q) => (
                    <tr key={q.symbol}>
                      <td className="py-2 px-3 font-mono-tabular font-semibold text-slate-900">
                        {q.ticker}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-semibold border rounded ${
                            q.status === 'OK'
                              ? 'bg-green-50 text-green-800 border-green-200'
                              : q.status === 'PARTIAL_HISTORY'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-red-50 text-red-800 border-red-200'
                          }`}
                        >
                          {q.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-slate-700">
                        {q.historyYears.toFixed(1)}y
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-slate-700">
                        {q.barsCount}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-slate-700">
                        {q.dividendEvents} / {q.splitEvents}
                      </td>
                      <td className="py-2 px-3 text-slate-500">
                        {q.startDate && q.endDate ? `${q.startDate} → ${q.endDate} · ` : ''}
                        {q.note}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
