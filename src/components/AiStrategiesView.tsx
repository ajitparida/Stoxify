import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ShieldAlert, TrendingUp } from 'lucide-react';
import type {
  AiStrategiesResponse,
  AiStrategyBasket,
  Exchange,
  StrategyConstituent,
} from '../types/market';
import { formatPercent } from '../utils/portfolioAnalytics';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import { apiFetch, readApiError } from '../utils/apiClient';
import { StrategyPerformanceSection } from './strategies/StrategyPerformanceSection';
import { StrategyConstituentsTable } from './strategies/StrategyConstituentsTable';

interface AiStrategiesViewProps {
  onInspectChart: (symbol: string) => void;
  onToggleWatchlist: (
    symbol: string,
    companyName: string,
    exchange: Exchange,
    sector: string
  ) => void;
  isInWatchlist: (symbol: string) => boolean;
  onStageBuy: (constituent: StrategyConstituent, strategyName: string) => void;
}

export function AiStrategiesView({
  onInspectChart,
  onToggleWatchlist,
  isInWatchlist,
  onStageBuy,
}: AiStrategiesViewProps) {
  const { isBeginner, openLearnGuide } = useExperienceMode();
  const [data, setData] = useState<AiStrategiesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedStrategyId, setSelectedStrategyId] = useState<string>('bharat_momentum');
  const [chartHorizon, setChartHorizon] = useState<'6m' | '1y'>('1y');

  const fetchStrategies = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/strategies');
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Failed to load AI strategy baskets.'));
      }
      const json = (await res.json()) as AiStrategiesResponse;
      setData(json);
      if (json.strategies.length > 0) {
        setSelectedStrategyId((prev) =>
          json.strategies.some((s) => s.id === prev) ? prev : json.strategies[0].id
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI stock strategies.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStrategies();
  }, [fetchStrategies]);

  const activeStrategy: AiStrategyBasket | null = useMemo(() => {
    if (!data || data.strategies.length === 0) return null;
    return (
      data.strategies.find((s) => s.id === selectedStrategyId) ?? data.strategies[0]
    );
  }, [data, selectedStrategyId]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-32 bg-white border border-slate-200 rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-[340px] bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8 text-center space-y-3">
        <ShieldAlert className="w-7 h-7 text-red-700 mx-auto" />
        <div className="text-sm font-bold text-slate-900">
          Unable to Load AI Strategy Baskets
        </div>
        <p className="text-xs text-slate-600 max-w-md mx-auto">{error}</p>
        <button
          type="button"
          onClick={() => void fetchStrategies()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Retry Live Fetch
        </button>
      </div>
    );
  }

  const strategies = data?.strategies ?? [];

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-blue-700 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">
              AI Quantitative Stock Strategies — NSE Model Baskets
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Systematic factor baskets constructed from live NSE valuation, ROCE, 50/200-DMA, and RSI-14 telemetry, benchmarked daily against Nifty 50.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {data?.niftyBenchmark && (
            <div className="text-right hidden md:block">
              <div className="text-[11px] text-slate-500">Nifty 50 Benchmark</div>
              <div className="text-xs font-bold font-mono-tabular text-slate-900">
                {data.niftyBenchmark.price.toLocaleString('en-IN')}{' '}
                <span
                  className={
                    (data.niftyBenchmark.return6M ?? 0) >= 0
                      ? 'text-green-700'
                      : 'text-red-700'
                  }
                >
                  ({formatPercent(data.niftyBenchmark.return6M)} 6M)
                </span>
              </div>
            </div>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchStrategies()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-blue-700' : ''}`} />
            {loading ? 'Refreshing...' : 'Refresh Baskets'}
          </button>
        </div>
      </div>

      {/* 4 Strategy Basket Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {strategies.map((basket) => {
          const active = activeStrategy?.id === basket.id;
          const riskClasses =
            basket.riskProfile === 'Low'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : basket.riskProfile === 'Aggressive'
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-blue-200 bg-blue-50 text-blue-800';

          return (
            <button
              key={basket.id}
              type="button"
              onClick={() => setSelectedStrategyId(basket.id)}
              className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                active
                  ? 'bg-white border-blue-700 ring-1 ring-blue-700/20'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 text-[11px] font-semibold border rounded-md ${riskClasses}`}
                  >
                    {basket.riskProfile}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono-tabular">
                    {basket.constituents.length} stocks
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-900">{basket.name}</div>
                <p className="text-xs text-slate-500 line-clamp-2">{basket.tagline}</p>
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs font-mono-tabular">
                <div>
                  <div className="text-[10px] text-slate-400">1Y Return</div>
                  <div
                    className={`font-bold ${
                      (basket.return1Y ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
                    }`}
                  >
                    {formatPercent(basket.return1Y)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-400">Alpha vs Nifty</div>
                  <div
                    className={`font-bold ${
                      (basket.alpha1Y ?? 0) >= 0 ? 'text-blue-700' : 'text-red-700'
                    }`}
                  >
                    {formatPercent(basket.alpha1Y)}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {activeStrategy && (
        <>
          <StrategyPerformanceSection
            activeStrategy={activeStrategy}
            isBeginner={isBeginner}
            chartHorizon={chartHorizon}
            onChangeHorizon={setChartHorizon}
            onOpenVisualGuide={() => openLearnGuide('chart_fundamentals')}
            onInspectChart={onInspectChart}
          />

          <StrategyConstituentsTable
            activeStrategy={activeStrategy}
            isBeginner={isBeginner}
            onInspectChart={onInspectChart}
            onToggleWatchlist={onToggleWatchlist}
            isInWatchlist={isInWatchlist}
            onStageBuy={onStageBuy}
          />
        </>
      )}
    </div>
  );
}
