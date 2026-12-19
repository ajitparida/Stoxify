import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  AiRatingVerdict,
  BacktestHorizonDays,
  BacktestOutcomeStatus,
  BacktestRunResult,
} from '../../types/market';
import type { ChartOverlayLevels } from '../MarketChartTerminal';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';
import {
  downloadCsvFile,
  getStatusLabel,
  getStatusTone,
  HORIZON_OPTIONS,
} from './backtestFormatters';

interface BacktestSignalsTabProps {
  runResult: BacktestRunResult;
  selectedHorizon: BacktestHorizonDays;
  symbolFilter: string;
  onSymbolFilterChange: (symbol: string) => void;
  onInspectChart: (symbol: string, levels?: ChartOverlayLevels) => void;
}

const SIGNALS_PAGE_SIZE = 25;

export function BacktestSignalsTab({
  runResult,
  selectedHorizon,
  symbolFilter,
  onSymbolFilterChange,
  onInspectChart,
}: BacktestSignalsTabProps) {
  const [signalSearch, setSignalSearch] = useState('');
  const [signalVerdictFilter, setSignalVerdictFilter] = useState<'ALL' | AiRatingVerdict>('ALL');
  const [signalStatusFilter, setSignalStatusFilter] = useState<'ALL' | BacktestOutcomeStatus>(
    'ALL'
  );
  const [signalSplitFilter, setSignalSplitFilter] = useState<'ALL' | 'TRAIN' | 'OOS'>('ALL');
  const [signalConfFilter, setSignalConfFilter] = useState<
    'ALL' | '75plus' | '65_75' | '55_65' | 'under55'
  >('ALL');
  const [signalReturnFilter, setSignalReturnFilter] = useState<
    'ALL' | 'winners' | 'losers' | 'beat_nifty'
  >('ALL');
  const [signalsPage, setSignalsPage] = useState(1);

  useEffect(() => {
    setSignalsPage(1);
  }, [selectedHorizon, symbolFilter, runResult.runId]);

  const hasActiveSignalFilters =
    signalSearch.trim() !== '' ||
    symbolFilter !== 'ALL' ||
    signalVerdictFilter !== 'ALL' ||
    signalStatusFilter !== 'ALL' ||
    signalSplitFilter !== 'ALL' ||
    signalConfFilter !== 'ALL' ||
    signalReturnFilter !== 'ALL';

  const resetSignalFilters = () => {
    setSignalSearch('');
    onSymbolFilterChange('ALL');
    setSignalVerdictFilter('ALL');
    setSignalStatusFilter('ALL');
    setSignalSplitFilter('ALL');
    setSignalConfFilter('ALL');
    setSignalReturnFilter('ALL');
    setSignalsPage(1);
  };

  const filteredSignals = useMemo(() => {
    const hKey = String(selectedHorizon);
    const q = signalSearch.trim().toLowerCase();
    return runResult.signals.filter((s) => {
      if (symbolFilter !== 'ALL' && s.symbol.toUpperCase() !== symbolFilter) return false;
      if (signalVerdictFilter !== 'ALL' && s.verdict !== signalVerdictFilter) return false;
      if (signalSplitFilter !== 'ALL' && s.split !== signalSplitFilter) return false;
      const out = s.outcomes[hKey];
      if (signalStatusFilter !== 'ALL') {
        if (out?.status !== signalStatusFilter) return false;
      }
      if (signalConfFilter !== 'ALL') {
        if (signalConfFilter === '75plus' && s.rawConfidence < 75) return false;
        if (signalConfFilter === '65_75' && (s.rawConfidence < 65 || s.rawConfidence >= 75))
          return false;
        if (signalConfFilter === '55_65' && (s.rawConfidence < 55 || s.rawConfidence >= 65))
          return false;
        if (signalConfFilter === 'under55' && s.rawConfidence >= 55) return false;
      }
      if (signalReturnFilter !== 'ALL') {
        if (!out) return false;
        if (
          signalReturnFilter === 'winners' &&
          (out.netTotalReturnPct === null || out.netTotalReturnPct <= 0)
        ) {
          return false;
        }
        if (
          signalReturnFilter === 'losers' &&
          (out.netTotalReturnPct === null || out.netTotalReturnPct >= 0)
        ) {
          return false;
        }
        if (
          signalReturnFilter === 'beat_nifty' &&
          (out.excessReturnPct === null || out.excessReturnPct <= 0)
        ) {
          return false;
        }
      }
      if (
        q &&
        !s.ticker.toLowerCase().includes(q) &&
        !s.companyName.toLowerCase().includes(q) &&
        !s.signalDate.includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    runResult,
    selectedHorizon,
    signalSearch,
    symbolFilter,
    signalVerdictFilter,
    signalStatusFilter,
    signalSplitFilter,
    signalConfFilter,
    signalReturnFilter,
  ]);

  const totalSignalPages = Math.max(1, Math.ceil(filteredSignals.length / SIGNALS_PAGE_SIZE));
  const paginatedSignals = useMemo(() => {
    const start = (signalsPage - 1) * SIGNALS_PAGE_SIZE;
    return filteredSignals.slice(start, start + SIGNALS_PAGE_SIZE);
  }, [filteredSignals, signalsPage]);

  const handleExportSignalsCsv = () => {
    if (filteredSignals.length === 0) return;
    const hKey = String(selectedHorizon);
    const hLabel = HORIZON_OPTIONS.find((h) => h.days === selectedHorizon)?.label ?? '3M';
    downloadCsvFile(
      `stoxify_10y_signals_${hLabel}_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Signal Date',
        'Entry Date (T+1)',
        'Symbol',
        'Company',
        'Split',
        'Verdict',
        'Raw Confidence',
        'Calibrated 3M Prob %',
        'Entry Open',
        'Target Price',
        'Stop-Loss',
        `${hLabel} Status`,
        'Exit Date',
        'Exit Price',
        'Days Held',
        'Net Price Return %',
        'Net Total Return (Div Adj) %',
        'Nifty Return %',
        'Excess Return %',
        'Max Drawdown %',
      ],
      filteredSignals.map((s) => {
        const o = s.outcomes[hKey];
        return [
          s.signalDate,
          s.entryDate,
          s.symbol,
          s.companyName,
          s.split,
          s.verdict,
          s.rawConfidence,
          s.calibratedProb3M,
          s.entryPrice,
          s.targetPrice,
          s.stopLossPrice,
          o?.status ?? '',
          o?.exitDate ?? '',
          o?.exitPrice ?? '',
          o?.daysHeld ?? '',
          o?.netPriceReturnPct ?? '',
          o?.netTotalReturnPct ?? '',
          o?.niftyReturnPct ?? '',
          o?.excessReturnPct ?? '',
          o?.maxDrawdownPct ?? '',
        ];
      })
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={signalSearch}
              onChange={(e) => {
                setSignalSearch(e.target.value);
                setSignalsPage(1);
              }}
              placeholder="Search stock or date..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 w-44"
            />
          </div>

          <select
            value={symbolFilter}
            onChange={(e) => {
              onSymbolFilterChange(e.target.value);
              setSignalsPage(1);
            }}
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
          >
            <option value="ALL">All Stocks ({runResult.symbolsEvaluated.length})</option>
            {runResult.stockScorecards.map((s) => (
              <option key={s.symbol} value={s.symbol}>
                {s.ticker} ({s.totalSignals})
              </option>
            ))}
          </select>

          <select
            value={signalVerdictFilter}
            onChange={(e) => {
              setSignalVerdictFilter(e.target.value as 'ALL' | AiRatingVerdict);
              setSignalsPage(1);
            }}
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
          >
            <option value="ALL">Verdict: All</option>
            <option value="BUY">BUY Only</option>
            <option value="HOLD">HOLD Only</option>
            <option value="EXIT">EXIT Only</option>
          </select>

          <select
            value={signalStatusFilter}
            onChange={(e) => {
              setSignalStatusFilter(e.target.value as 'ALL' | BacktestOutcomeStatus);
              setSignalsPage(1);
            }}
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
          >
            <option value="ALL">Outcome: All</option>
            <option value="TARGET_HIT">Target Hit</option>
            <option value="STOP_HIT">Stop Hit</option>
            <option value="BOTH_SAME_BAR">Same-Bar (Stop First)</option>
            <option value="HORIZON_EXPIRED">Horizon Exit</option>
            <option value="PENDING">Pending</option>
          </select>

          <select
            value={signalSplitFilter}
            onChange={(e) => {
              setSignalSplitFilter(e.target.value as 'ALL' | 'TRAIN' | 'OOS');
              setSignalsPage(1);
            }}
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
          >
            <option value="ALL">Split: Train + OOS</option>
            <option value="OOS">OOS (2024–2026)</option>
            <option value="TRAIN">Train (≤2023)</option>
          </select>

          <select
            value={signalConfFilter}
            onChange={(e) => {
              setSignalConfFilter(
                e.target.value as 'ALL' | '75plus' | '65_75' | '55_65' | 'under55'
              );
              setSignalsPage(1);
            }}
            aria-label="Filter by raw confidence score"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
          >
            <option value="ALL">Confidence: All</option>
            <option value="75plus">&ge; 75% High</option>
            <option value="65_75">65–75% Strong</option>
            <option value="55_65">55–65% Neutral</option>
            <option value="under55">&lt; 55% Weak</option>
          </select>

          <select
            value={signalReturnFilter}
            onChange={(e) => {
              setSignalReturnFilter(
                e.target.value as 'ALL' | 'winners' | 'losers' | 'beat_nifty'
              );
              setSignalsPage(1);
            }}
            aria-label="Filter by realized return"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
          >
            <option value="ALL">Return: All</option>
            <option value="winners">Winners (&gt;0%)</option>
            <option value="losers">Losers (&lt;0%)</option>
            <option value="beat_nifty">Beat Nifty</option>
          </select>

          {hasActiveSignalFilters && (
            <button
              type="button"
              onClick={resetSignalFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-mono-tabular text-slate-500">
            {filteredSignals.length} signals
          </span>
          <button
            type="button"
            onClick={handleExportSignalsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <th className="py-2.5 px-4">Signal / T+1 Entry</th>
              <th className="py-2.5 px-3">Stock</th>
              <th className="py-2.5 px-3">Verdict</th>
              <th className="py-2.5 px-3 text-right">Raw / Cal.</th>
              <th className="py-2.5 px-3 text-right">Entry / Target / Stop</th>
              <th className="py-2.5 px-3">Outcome</th>
              <th className="py-2.5 px-3 text-right">Exit Px &amp; Days</th>
              <th className="py-2.5 px-3 text-right">Net Total %</th>
              <th className="py-2.5 px-3 text-right">vs Nifty</th>
              <th className="py-2.5 px-3 text-right">Max DD</th>
              <th className="py-2.5 px-4 text-right">Chart</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {paginatedSignals.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-10 text-center text-xs text-slate-500">
                  No historical signals match your current filters.
                </td>
              </tr>
            ) : (
              paginatedSignals.map((s) => {
                const out = s.outcomes[String(selectedHorizon)];
                const verdictStyle =
                  s.verdict === 'BUY'
                    ? 'bg-green-50 text-green-800 border-green-200'
                    : s.verdict === 'EXIT'
                      ? 'bg-red-50 text-red-800 border-red-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200';
                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono-tabular">
                      <div className="font-semibold text-slate-900">{s.signalDate}</div>
                      <div className="text-[10px] text-slate-400">
                        T+1 {s.entryDate} · {s.split}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900">{s.ticker}</div>
                      <div className="text-[10px] text-slate-500">β {s.betaEst.toFixed(2)}x</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 text-[11px] font-bold border rounded ${verdictStyle}`}
                      >
                        {s.verdict}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">
                      <div className="font-semibold text-slate-900">
                        {s.rawConfidence.toFixed(0)}%
                      </div>
                      <div className="text-[10px] text-blue-700">
                        {s.calibratedProb3M !== null
                          ? `Cal ${s.calibratedProb3M.toFixed(0)}%`
                          : s.split === 'TRAIN'
                            ? 'Train (fit)'
                            : 'Cal —'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">
                      <div className="font-semibold text-slate-900">
                        {formatINR(s.entryPrice)}
                      </div>
                      <div className="text-[10px]">
                        <span className="text-green-700">{formatINR(s.targetPrice)}</span> /{' '}
                        <span className="text-red-700">{formatINR(s.stopLossPrice)}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      {out ? (
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold border rounded whitespace-nowrap ${getStatusTone(
                            out.status
                          )}`}
                        >
                          {getStatusLabel(out.status)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">
                      {out?.exitPrice ? (
                        <>
                          <div className="text-slate-900 font-medium">
                            {formatINR(out.exitPrice)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {out.exitDate} ({out.daysHeld}d)
                          </div>
                        </>
                      ) : (
                        <span className="text-slate-400">Pending</span>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                        out?.netTotalReturnPct === null || out?.netTotalReturnPct === undefined
                          ? 'text-slate-400'
                          : out.netTotalReturnPct >= 0
                            ? 'text-green-700'
                            : 'text-red-700'
                      }`}
                    >
                      {formatPercent(out?.netTotalReturnPct ?? null)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono-tabular ${
                        out?.excessReturnPct === null || out?.excessReturnPct === undefined
                          ? 'text-slate-400'
                          : out.excessReturnPct >= 0
                            ? 'text-blue-700 font-semibold'
                            : 'text-red-700'
                      }`}
                    >
                      {formatPercent(out?.excessReturnPct ?? null)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-600">
                      {out?.maxDrawdownPct !== null && out?.maxDrawdownPct !== undefined
                        ? `-${out.maxDrawdownPct.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onInspectChart(s.symbol, {
                            avgBuyPrice: s.entryPrice,
                            targetPrice: s.targetPrice,
                            stopLoss: s.stopLossPrice,
                          })
                        }
                        className="text-[11px] font-medium text-blue-700 hover:underline whitespace-nowrap"
                      >
                        Plot
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <CheckCircle2 className="w-3.5 h-3.5 text-green-700" />
          <span>
            Page {signalsPage} of {totalSignalPages} · Showing {paginatedSignals.length} of{' '}
            {filteredSignals.length} signals
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={signalsPage <= 1}
            onClick={() => setSignalsPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Prev
          </button>
          <button
            type="button"
            disabled={signalsPage >= totalSignalPages}
            onClick={() => setSignalsPage((p) => Math.min(totalSignalPages, p + 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
