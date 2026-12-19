import { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Download, RotateCcw, Search } from 'lucide-react';
import type { BacktestStockScorecard, StockEdgeTier } from '../../types/market';
import type { ChartOverlayLevels } from '../MarketChartTerminal';
import {
  downloadCsvFile,
  formatNum,
  formatPlainPct,
  getEdgeTone,
  type ScorecardSortKey,
} from './backtestFormatters';

interface BacktestScorecardTabProps {
  scorecards: BacktestStockScorecard[];
  portfolioSymbolCount: number;
  externalSearch?: string;
  onInspectSignals: (symbol: string) => void;
  onInspectChart: (symbol: string, levels?: ChartOverlayLevels) => void;
}

export function BacktestScorecardTab({
  scorecards,
  portfolioSymbolCount,
  externalSearch,
  onInspectSignals,
  onInspectChart,
}: BacktestScorecardTabProps) {
  const [scorecardSearch, setScorecardSearch] = useState(externalSearch ?? '');
  const [edgeFilter, setEdgeFilter] = useState<'ALL' | StockEdgeTier>('ALL');
  const [scorecardSectorFilter, setScorecardSectorFilter] = useState<string>('ALL');
  const [scorecardWinFilter, setScorecardWinFilter] = useState<'ALL' | 'high' | 'mid' | 'low'>(
    'ALL'
  );
  const [scorecardExcessFilter, setScorecardExcessFilter] = useState<'ALL' | 'beat' | 'lag'>('ALL');
  const [portfolioOnlyScorecard, setPortfolioOnlyScorecard] = useState(false);
  const [sortKey, setSortKey] = useState<ScorecardSortKey>('avgExcessReturn3M');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    if (externalSearch !== undefined && externalSearch !== '') {
      setScorecardSearch(externalSearch);
    }
  }, [externalSearch]);

  const scorecardSectorOptions = useMemo(() => {
    const set = new Set(scorecards.map((s) => s.sector).filter(Boolean));
    return ['ALL', ...Array.from(set).sort()];
  }, [scorecards]);

  const hasActiveScorecardFilters =
    scorecardSearch.trim() !== '' ||
    edgeFilter !== 'ALL' ||
    scorecardSectorFilter !== 'ALL' ||
    scorecardWinFilter !== 'ALL' ||
    scorecardExcessFilter !== 'ALL' ||
    portfolioOnlyScorecard;

  const resetScorecardFilters = () => {
    setScorecardSearch('');
    setEdgeFilter('ALL');
    setScorecardSectorFilter('ALL');
    setScorecardWinFilter('ALL');
    setScorecardExcessFilter('ALL');
    setPortfolioOnlyScorecard(false);
  };

  const filteredScorecards = useMemo(() => {
    const q = scorecardSearch.trim().toLowerCase();
    const list = scorecards.filter((s) => {
      if (edgeFilter !== 'ALL' && s.edgeTier !== edgeFilter) return false;
      if (scorecardSectorFilter !== 'ALL' && s.sector !== scorecardSectorFilter) return false;
      if (portfolioOnlyScorecard && !s.inUserPortfolio) return false;
      if (scorecardWinFilter !== 'ALL') {
        if (s.winRate3M === null) return false;
        if (scorecardWinFilter === 'high' && s.winRate3M < 60) return false;
        if (scorecardWinFilter === 'mid' && (s.winRate3M < 50 || s.winRate3M >= 60)) return false;
        if (scorecardWinFilter === 'low' && s.winRate3M >= 50) return false;
      }
      if (scorecardExcessFilter !== 'ALL') {
        if (s.avgExcessReturn3M === null) return false;
        if (scorecardExcessFilter === 'beat' && s.avgExcessReturn3M < 0) return false;
        if (scorecardExcessFilter === 'lag' && s.avgExcessReturn3M >= 0) return false;
      }
      if (
        q &&
        !s.ticker.toLowerCase().includes(q) &&
        !s.companyName.toLowerCase().includes(q) &&
        !s.sector.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortKey === 'ticker') {
        return sortDir === 'asc'
          ? a.ticker.localeCompare(b.ticker)
          : b.ticker.localeCompare(a.ticker);
      }
      const av = (a[sortKey] as number | null) ?? -9999;
      const bv = (b[sortKey] as number | null) ?? -9999;
      return sortDir === 'asc' ? av - bv : bv - av;
    });
  }, [
    scorecards,
    scorecardSearch,
    edgeFilter,
    scorecardSectorFilter,
    scorecardWinFilter,
    scorecardExcessFilter,
    portfolioOnlyScorecard,
    sortKey,
    sortDir,
  ]);

  const toggleSort = (key: ScorecardSortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleExportScorecardCsv = () => {
    if (filteredScorecards.length === 0) return;
    downloadCsvFile(
      `stoxify_10y_stock_scorecard_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Symbol',
        'Company',
        'Sector',
        'In Portfolio',
        'Edge Tier',
        'History Years',
        'Total Signals',
        'BUY Signals',
        'EXIT Signals',
        '1M Win %',
        '3M Win %',
        '6M Win %',
        '1Y Win %',
        '3M Avg Net Price Return %',
        '3M Avg Net Total Return %',
        '3M Excess vs Nifty %',
        '1Y Avg Net Total Return %',
        '1Y Excess vs Nifty %',
        '3M Target Hit %',
        '3M Stop Hit %',
        '3M Profit Factor',
        '3M EXIT Avoidance %',
      ],
      filteredScorecards.map((s) => [
        s.symbol,
        s.companyName,
        s.sector,
        s.inUserPortfolio ? 'Yes' : 'No',
        s.edgeTier,
        s.historyYears,
        s.totalSignals,
        s.buySignals,
        s.exitSignals,
        s.winRate1M,
        s.winRate3M,
        s.winRate6M,
        s.winRate1Y,
        s.avgNetReturn3M,
        s.avgTotalReturn3M,
        s.avgExcessReturn3M,
        s.avgTotalReturn1Y,
        s.avgExcessReturn1Y,
        s.targetHitRate3M,
        s.stopHitRate3M,
        s.profitFactor3M,
        s.exitAvoidanceRate3M,
      ])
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
              value={scorecardSearch}
              onChange={(e) => setScorecardSearch(e.target.value)}
              placeholder="Filter symbol or sector..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 w-48"
            />
          </div>
          <select
            value={edgeFilter}
            onChange={(e) => setEdgeFilter(e.target.value as 'ALL' | StockEdgeTier)}
            aria-label="Filter by 10Y edge tier"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="ALL">Edge: All</option>
            <option value="Strong">Strong Edge</option>
            <option value="Moderate">Moderate Edge</option>
            <option value="Neutral">Neutral</option>
            <option value="Weak">Weak Edge</option>
          </select>
          <select
            value={scorecardSectorFilter}
            onChange={(e) => setScorecardSectorFilter(e.target.value)}
            aria-label="Filter scorecard by sector"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            {scorecardSectorOptions.map((sec) => (
              <option key={sec} value={sec}>
                Sector: {sec === 'ALL' ? 'All' : sec}
              </option>
            ))}
          </select>
          <select
            value={scorecardWinFilter}
            onChange={(e) =>
              setScorecardWinFilter(e.target.value as 'ALL' | 'high' | 'mid' | 'low')
            }
            aria-label="Filter by 3M win rate"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="ALL">3M Win %: All</option>
            <option value="high">High (&ge; 60%)</option>
            <option value="mid">Mid (50–60%)</option>
            <option value="low">Low (&lt; 50%)</option>
          </select>
          <select
            value={scorecardExcessFilter}
            onChange={(e) => setScorecardExcessFilter(e.target.value as 'ALL' | 'beat' | 'lag')}
            aria-label="Filter by excess return vs Nifty"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="ALL">vs Nifty: All</option>
            <option value="beat">Beat Nifty (&gt;0%)</option>
            <option value="lag">Lagged Nifty (&lt;0%)</option>
          </select>
          {portfolioSymbolCount > 0 && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={portfolioOnlyScorecard}
                onChange={(e) => setPortfolioOnlyScorecard(e.target.checked)}
                className="rounded border-slate-300"
              />
              My Portfolio Only
            </label>
          )}
          {hasActiveScorecardFilters && (
            <button
              type="button"
              onClick={resetScorecardFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-xs font-mono-tabular text-slate-500">
            {filteredScorecards.length} of {scorecards.length}
          </span>
          <button
            type="button"
            onClick={handleExportScorecardCsv}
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
              <th className="py-2.5 px-4">
                <button
                  type="button"
                  onClick={() => toggleSort('ticker')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  Stock <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-3">10Y Edge</th>
              <th className="py-2.5 px-3 text-right">BUY / EXIT</th>
              <th className="py-2.5 px-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('winRate3M')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  3M Win % <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('avgTotalReturn3M')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  3M Total Net <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('avgExcessReturn3M')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  3M vs Nifty <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('avgTotalReturn1Y')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  1Y Total Net <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('targetHitRate3M')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  Target / Stop <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('profitFactor3M')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  Profit Factor <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-3 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('exitAvoidanceRate3M')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  EXIT Avoid % <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-4 text-right">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredScorecards.map((s: BacktestStockScorecard) => (
              <tr key={s.symbol} className="hover:bg-slate-50 transition-colors">
                <td className="py-2.5 px-4">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-900">{s.ticker}</span>
                    {s.inUserPortfolio && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded">
                        Held
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                    {s.sector} · {s.historyYears.toFixed(1)}y
                  </div>
                </td>
                <td className="py-2.5 px-3">
                  <span
                    className={`px-2 py-0.5 text-[11px] font-semibold border rounded ${getEdgeTone(
                      s.edgeTier
                    )}`}
                  >
                    {s.edgeTier}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                  <span className="text-green-700 font-semibold">{s.buySignals}</span> /{' '}
                  <span className="text-red-700">{s.exitSignals}</span>
                </td>
                <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900">
                  {formatPlainPct(s.winRate3M)}
                </td>
                <td
                  className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                    (s.avgTotalReturn3M ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
                  }`}
                >
                  {formatNum(s.avgTotalReturn3M)}
                </td>
                <td
                  className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                    (s.avgExcessReturn3M ?? 0) >= 0 ? 'text-blue-700' : 'text-red-700'
                  }`}
                >
                  {formatNum(s.avgExcessReturn3M)}
                </td>
                <td
                  className={`py-2.5 px-3 text-right font-mono-tabular ${
                    (s.avgTotalReturn1Y ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
                  }`}
                >
                  {formatNum(s.avgTotalReturn1Y)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono-tabular">
                  <span className="text-green-700">{formatPlainPct(s.targetHitRate3M, 0)}</span> /{' '}
                  <span className="text-red-700">{formatPlainPct(s.stopHitRate3M, 0)}</span>
                </td>
                <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900">
                  {s.profitFactor3M !== null ? `${s.profitFactor3M.toFixed(2)}x` : '—'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                  {formatPlainPct(s.exitAvoidanceRate3M)}
                </td>
                <td className="py-2.5 px-4 text-right">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectSignals(s.symbol)}
                      className="text-[11px] font-medium text-blue-700 hover:underline whitespace-nowrap"
                    >
                      Signals
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectChart(s.symbol)}
                      className="text-[11px] font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                    >
                      Chart
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
