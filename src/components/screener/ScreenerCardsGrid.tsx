import { LineChart, RotateCcw, Star } from 'lucide-react';
import type { Exchange, MarketQuote } from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';
import { EarningsRiskTag, getConfidenceScoreTone } from '../ConfidenceBreakdownBar';

interface ScreenerCardsGridProps {
  stocksCount: number;
  filtered: MarketQuote[];
  visibleCards: number;
  onShowMore: () => void;
  loading: boolean;
  error: string | null;
  isBeginner: boolean;
  onResetFilters: () => void;
  onInspectChart: (symbol: string) => void;
  onToggleWatchlist: (symbol: string, name: string, exchange: Exchange, sector: string) => void;
  isInWatchlist: (symbol: string) => boolean;
}

export function ScreenerCardsGrid({
  stocksCount,
  filtered,
  visibleCards,
  onShowMore,
  loading,
  error,
  isBeginner,
  onResetFilters,
  onInspectChart,
  onToggleWatchlist,
  isInWatchlist,
}: ScreenerCardsGridProps) {
  if (error) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl py-12 text-center text-xs text-red-700 font-medium">
        {error}
      </div>
    );
  }

  if (loading && stocksCount === 0) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="bg-white border border-slate-200 rounded-xl p-4 h-48 animate-pulse space-y-3"
          >
            <div className="h-4 w-32 bg-slate-100 rounded" />
            <div className="h-2 bg-slate-100 rounded-full" />
            <div className="grid grid-cols-3 gap-2 pt-2">
              <div className="h-8 bg-slate-100 rounded" />
              <div className="h-8 bg-slate-100 rounded" />
              <div className="h-8 bg-slate-100 rounded" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (filtered.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl py-12 px-4 text-center space-y-2.5">
        <div className="text-sm font-semibold text-slate-900">
          No stocks match the selected filters
        </div>
        <button
          type="button"
          onClick={onResetFilters}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
        >
          <RotateCcw className="w-3 h-3" /> Reset Filters
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.slice(0, visibleCards).map((s) => {
          const pos = s.changePercent >= 0;
          const confScore = s.confidence?.overallScore ?? null;
          const above200 = Boolean(s.sma200 && s.price >= s.sma200);
          const watched = isInWatchlist(s.symbol);
          const confTone = getConfidenceScoreTone(confScore ?? 0);

          return (
            <div
              key={s.symbol}
              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">{s.ticker}</span>
                      <EarningsRiskTag
                        nextEarningsDate={s.nextEarningsDate}
                        daysToEarnings={s.daysToEarnings}
                        earningsRiskFlag={s.earningsRiskFlag}
                        compact
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {s.sector} · {s.capCategory}
                    </div>
                  </div>
                  <div className="text-right font-mono-tabular shrink-0">
                    <div className="text-sm font-semibold text-slate-900">
                      {formatINR(s.price)}
                    </div>
                    <div
                      className={`text-[11px] font-medium ${
                        pos ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatPercent(s.changePercent)}
                    </div>
                  </div>
                </div>

                {confScore !== null && (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${
                          confScore >= 70
                            ? 'bg-emerald-600'
                            : confScore >= 55
                              ? 'bg-blue-600'
                              : 'bg-slate-400'
                        }`}
                        style={{ width: `${Math.min(100, confScore)}%` }}
                      />
                    </div>
                    <span className={`text-[11px] font-mono-tabular font-semibold ${confTone}`}>
                      {isBeginner ? 'Score' : 'Conf'} {confScore}%
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px] font-mono-tabular">
                  <div>
                    <div className="font-sans text-[10px] text-slate-500">
                      {isBeginner ? 'Trend' : '200-DMA'}
                    </div>
                    <div
                      className={`font-semibold mt-0.5 ${
                        above200 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {above200 ? 'Uptrend' : 'Below 200D'}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[10px] text-slate-500">
                      {isBeginner ? 'Momentum' : 'RSI (14)'}
                    </div>
                    <div className="font-semibold text-slate-900 mt-0.5">
                      {s.rsi14 !== null ? s.rsi14.toFixed(0) : '—'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-sans text-[10px] text-slate-500">6M Return</div>
                    <div
                      className={`font-semibold mt-0.5 ${
                        (s.return6M ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {s.return6M !== null ? formatPercent(s.return6M) : '—'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onInspectChart(s.symbol)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <LineChart className="w-3.5 h-3.5" />
                  Inspect Chart
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onToggleWatchlist(
                      s.symbol,
                      s.shortName || s.ticker,
                      s.exchange === 'BSE' ? 'BSE' : 'NSE',
                      s.sector
                    )
                  }
                  title={watched ? 'Remove from Watchlist' : 'Add to Watchlist'}
                  className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                    watched
                      ? 'bg-amber-50 border-amber-200 text-amber-600'
                      : 'bg-white border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Star className={`w-4 h-4 ${watched ? 'fill-amber-500' : ''}`} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {filtered.length > visibleCards && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onShowMore}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Show More Stocks ({filtered.length - visibleCards} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
