import { Fragment } from 'react';
import { ChevronDown, ChevronUp, LineChart, RotateCcw, Star } from 'lucide-react';
import type { Exchange, MarketQuote } from '../../types/market';
import { formatINR, formatPercent, formatVolume } from '../../utils/portfolioAnalytics';
import { SortableTh } from '../SortableTh';
import {
  ConfidenceBreakdownBar,
  EarningsRiskTag,
  getConfidenceScoreTone,
} from '../ConfidenceBreakdownBar';
import { TermExplainer } from '../TermExplainer';

export type ScreenerSortField =
  | 'ticker'
  | 'confidence'
  | 'price'
  | 'changePercent'
  | 'rsi14'
  | 'volumeRatio'
  | 'peRatio'
  | 'return6M';

interface ScreenerResultsTableProps {
  stocksCount: number;
  filtered: MarketQuote[];
  loading: boolean;
  error: string | null;
  isBeginner: boolean;
  sortField: ScreenerSortField;
  sortDir: 'asc' | 'desc';
  onToggleSort: (field: ScreenerSortField) => void;
  expandedSymbol: string | null;
  onToggleExpand: (symbol: string) => void;
  onResetFilters: () => void;
  onInspectChart: (symbol: string) => void;
  onToggleWatchlist: (symbol: string, name: string, exchange: Exchange, sector: string) => void;
  isInWatchlist: (symbol: string) => boolean;
}

export function ScreenerResultsTable({
  stocksCount,
  filtered,
  loading,
  error,
  isBeginner,
  sortField,
  sortDir,
  onToggleSort,
  expandedSymbol,
  onToggleExpand,
  onResetFilters,
  onInspectChart,
  onToggleWatchlist,
  isInWatchlist,
}: ScreenerResultsTableProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {error ? (
        <div className="py-12 text-center text-xs text-red-700 font-medium">{error}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <SortableTh
                  label="Ticker · Sector"
                  sortKey="ticker"
                  activeKey={sortField}
                  direction={sortDir}
                  className="px-4"
                  onSort={onToggleSort}
                />
                <SortableTh
                  label={isBeginner ? 'Setup Score' : 'Confidence'}
                  sortKey="confidence"
                  activeKey={sortField}
                  direction={sortDir}
                  align="right"
                  onSort={onToggleSort}
                />
                <SortableTh
                  label={isBeginner ? 'Price' : 'LTP'}
                  sortKey="price"
                  activeKey={sortField}
                  direction={sortDir}
                  align="right"
                  onSort={onToggleSort}
                />
                <SortableTh
                  label={isBeginner ? 'Today' : '1D Chg'}
                  sortKey="changePercent"
                  activeKey={sortField}
                  direction={sortDir}
                  align="right"
                  onSort={onToggleSort}
                />
                <SortableTh
                  label={isBeginner ? 'Momentum' : 'RSI (14)'}
                  sortKey="rsi14"
                  activeKey={sortField}
                  direction={sortDir}
                  align="right"
                  onSort={onToggleSort}
                />
                <th className="py-2.5 px-3 text-right">
                  <TermExplainer
                    term="sma_50"
                    customBeginnerLabel="50D / 200D Trend"
                    customProLabel="50 / 200 DMA"
                    align="right"
                  />
                </th>
                <SortableTh
                  label={isBeginner ? 'Activity' : 'Vol Ratio'}
                  sortKey="volumeRatio"
                  activeKey={sortField}
                  direction={sortDir}
                  align="right"
                  onSort={onToggleSort}
                />
                <SortableTh
                  label={isBeginner ? 'Price/Earn · Eff.' : 'Live P/E · ROE'}
                  sortKey="peRatio"
                  activeKey={sortField}
                  direction={sortDir}
                  align="right"
                  onSort={onToggleSort}
                />
                <SortableTh
                  label="6M Ret"
                  sortKey="return6M"
                  activeKey={sortField}
                  direction={sortDir}
                  align="right"
                  onSort={onToggleSort}
                />
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading && stocksCount === 0 ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="h-11 animate-pulse">
                    <td colSpan={10} className="px-4 py-2 bg-slate-50/40" />
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 px-4 text-center space-y-2">
                    <div className="text-slate-600 font-medium">
                      No stocks match the selected technical, pattern, or fundamental filters.
                    </div>
                    <button
                      type="button"
                      onClick={onResetFilters}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset Filters
                    </button>
                  </td>
                </tr>
              ) : (
                filtered.map((s, idx) => {
                  const pos = s.changePercent >= 0;
                  const bullishDma = s.sma50 && s.sma200 && s.sma50 > s.sma200;
                  const isExpanded = expandedSymbol === s.symbol;
                  const confScore = s.confidence?.overallScore ?? null;
                  const returnQuality = s.roePct ?? s.roce;

                  return (
                    <Fragment key={`${s.symbol}_${idx}`}>
                      <tr
                        onClick={() => onInspectChart(s.symbol)}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-slate-900">{s.ticker}</span>
                            <EarningsRiskTag
                              nextEarningsDate={s.nextEarningsDate}
                              daysToEarnings={s.daysToEarnings}
                              earningsRiskFlag={s.earningsRiskFlag}
                              compact
                            />
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[210px]">
                            {s.exchange} · {s.sector} · {s.capCategory}
                          </div>
                        </td>
                        <td
                          className="py-2.5 px-3 text-right"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleExpand(s.symbol);
                          }}
                        >
                          {confScore !== null ? (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 text-right hover:underline"
                              title="Click to inspect 4-pillar Confidence breakdown"
                            >
                              <span
                                className={`font-mono-tabular font-bold ${getConfidenceScoreTone(
                                  confScore
                                )}`}
                              >
                                {confScore.toFixed(1)}%
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="w-3 h-3 text-slate-400" />
                              ) : (
                                <ChevronDown className="w-3 h-3 text-slate-400" />
                              )}
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900">
                          {formatINR(s.price)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                            pos ? 'text-green-700' : 'text-red-700'
                          }`}
                        >
                          {formatPercent(s.changePercent)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono-tabular ${
                            (s.rsi14 ?? 50) < 38
                              ? 'text-green-700 font-semibold'
                              : (s.rsi14 ?? 50) > 70
                              ? 'text-red-700 font-semibold'
                              : 'text-slate-700'
                          }`}
                        >
                          {s.rsi14 !== null ? s.rsi14.toFixed(1) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular">
                          <span
                            className={bullishDma ? 'text-green-700 font-medium' : 'text-slate-600'}
                          >
                            {bullishDma ? (isBeginner ? 'Uptrend' : 'Golden') : 'Neutral'}
                          </span>
                          <div className="text-[10px] text-slate-400">
                            {s.sma50 ? `₹${Math.round(s.sma50)}` : '—'} /{' '}
                            {s.sma200 ? `₹${Math.round(s.sma200)}` : '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular">
                          <span
                            className={
                              s.volumeRatio >= 1.3
                                ? 'text-blue-700 font-semibold'
                                : 'text-slate-700'
                            }
                          >
                            {s.volumeRatio.toFixed(2)}x
                          </span>
                          <div className="text-[10px] text-slate-400">
                            {formatVolume(s.volume)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                          <div>
                            {s.peRatio ? `${s.peRatio.toFixed(1)}x` : '—'}
                            {s.fundamentalsSource === 'live_yahoo' && (
                              <span
                                className="text-[9px] text-emerald-700 ml-1 font-sans font-semibold"
                                title="Live Yahoo Finance fundamentals"
                              >
                                LIVE
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {s.roePct !== null && s.roePct !== undefined ? 'ROE' : 'ROCE'}{' '}
                            {returnQuality !== null ? `${returnQuality.toFixed(1)}%` : '—'}
                          </div>
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                            (s.return6M ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
                          }`}
                        >
                          {formatPercent(s.return6M)}
                        </td>
                        <td
                          className="py-2.5 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onInspectChart(s.symbol)}
                              className="p-1.5 text-slate-500 hover:text-blue-700 rounded hover:bg-blue-50"
                              title="Open chart"
                            >
                              <LineChart className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onToggleWatchlist(
                                  s.symbol,
                                  s.shortName,
                                  s.exchange === 'BSE' ? 'BSE' : 'NSE',
                                  s.sector
                                )
                              }
                              className="p-1.5 text-slate-500 hover:text-amber-600 rounded hover:bg-amber-50"
                              title="Toggle watchlist"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isInWatchlist(s.symbol)
                                    ? 'fill-amber-500 text-amber-500'
                                    : ''
                                }`}
                              />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && s.confidence && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={10} className="px-5 py-4 space-y-3">
                            <ConfidenceBreakdownBar
                              confidence={s.confidence}
                              variant="expanded"
                            />
                            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 pt-2 border-t border-slate-200 text-[11px] font-mono-tabular text-slate-600">
                              <span>
                                Fwd P/E:{' '}
                                <strong className="text-slate-900">
                                  {s.forwardPE ? `${s.forwardPE.toFixed(1)}x` : '—'}
                                </strong>
                              </span>
                              <span>
                                Rev Growth:{' '}
                                <strong className="text-slate-900">
                                  {s.revenueGrowthPct !== null && s.revenueGrowthPct !== undefined
                                    ? formatPercent(s.revenueGrowthPct)
                                    : '—'}
                                </strong>
                              </span>
                              <span>
                                EPS Growth:{' '}
                                <strong className="text-slate-900">
                                  {s.earningsGrowthPct !== null &&
                                  s.earningsGrowthPct !== undefined
                                    ? formatPercent(s.earningsGrowthPct)
                                    : '—'}
                                </strong>
                              </span>
                              <span>
                                D/E:{' '}
                                <strong className="text-slate-900">
                                  {s.debtToEquity !== null ? `${s.debtToEquity.toFixed(2)}x` : '—'}
                                </strong>
                              </span>
                              {s.nextEarningsDate && (
                                <EarningsRiskTag
                                  nextEarningsDate={s.nextEarningsDate}
                                  daysToEarnings={s.daysToEarnings}
                                  earningsRiskFlag={s.earningsRiskFlag}
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
