import { useEffect, useRef, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  LineChart as LineChartIcon,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
} from 'lucide-react';
import { apiFetch, readApiError } from '../utils/apiClient';
import type {
  ChartRange,
  ChartResponse,
  HoldingAiRating,
  SearchResultItem,
  SymbolAiOutlook,
  TechnicalSummaryRating,
} from '../types/market';
import { formatINR, formatPercent, formatVolume } from '../utils/portfolioAnalytics';
import {
  ConfidenceBreakdownBar,
  EarningsRiskTag,
  getConfidenceScoreTone,
} from './ConfidenceBreakdownBar';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import { buildLiveChartBeginnerSummary } from '../utils/beginnerIntelligence';
import { TermExplainer } from './TermExplainer';

export interface ChartOverlayLevels {
  entryLow?: number;
  entryHigh?: number;
  targetPrice?: number;
  stopLoss?: number;
  avgBuyPrice?: number;
}

export interface PortfolioAnalysisMeta {
  analyzedAt: string;
  analysisSource: 'gemini' | 'fallback_engine';
  quotaNotice?: string;
  benchmarkNifty6M: number | null;
  livePrice?: number;
  companyName?: string;
  exchange?: string;
  sector?: string;
}

interface MarketChartTerminalProps {
  symbol: string;
  onSelectSymbol: (symbol: string) => void;
  overlayLevels?: ChartOverlayLevels | null;
  onClearOverlay?: () => void;
  onAddHoldingClick: (prefillSymbol?: string) => void;
  onToggleWatchlist: (symbol: string, name: string, exchange: 'NSE' | 'BSE', sector: string) => void;
  isInWatchlist: (symbol: string) => boolean;
  portfolioRating?: HoldingAiRating | null;
  portfolioAnalysisMeta?: PortfolioAnalysisMeta | null;
  onOutlookUpdated?: (outlook: SymbolAiOutlook) => void;
  onInspectBacktest?: (symbol: string) => void;
}

const RANGES: Array<{ key: ChartRange; label: string }> = [
  { key: '1d', label: '1D' },
  { key: '5d', label: '1W' },
  { key: '1mo', label: '1M' },
  { key: '6mo', label: '6M' },
  { key: '1y', label: '1Y' },
  { key: '3y', label: '3Y' },
  { key: '5y', label: '5Y' },
  { key: 'max', label: 'All' },
];

export function MarketChartTerminal({
  symbol,
  onSelectSymbol,
  overlayLevels,
  onClearOverlay,
  onAddHoldingClick,
  onToggleWatchlist,
  isInWatchlist,
  portfolioRating = null,
  portfolioAnalysisMeta = null,
  onOutlookUpdated,
  onInspectBacktest,
}: MarketChartTerminalProps) {
  const { isBeginner, openLearnGuide } = useExperienceMode();
  const [range, setRange] = useState<ChartRange>('6mo');
  const [chartData, setChartData] = useState<ChartResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showSma50, setShowSma50] = useState(true);
  const [showEma20, setShowEma20] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  const outlookCacheRef = useRef<Map<string, SymbolAiOutlook>>(new Map());
  const outlookRequestIdRef = useRef(0);
  const onOutlookUpdatedRef = useRef(onOutlookUpdated);
  onOutlookUpdatedRef.current = onOutlookUpdated;

  const [fetchedOutlook, setFetchedOutlook] = useState<SymbolAiOutlook | null>(null);
  const [outlookLoading, setOutlookLoading] = useState(true);
  const [outlookError, setOutlookError] = useState<string | null>(null);
  const [showAiLevels, setShowAiLevels] = useState(false);
  const [showTechIndicators, setShowTechIndicators] = useState(false);
  const [showFairValueModels, setShowFairValueModels] = useState(false);
  const [showDeepAnalysis, setShowDeepAnalysis] = useState(false);
  const [techTimeframe, setTechTimeframe] = useState<'daily' | 'weekly'>('daily');

  const getTechRatingStyle = (rating: TechnicalSummaryRating) => {
    if (rating === 'Strong Buy' || rating === 'Buy') {
      return 'bg-green-50 text-green-800 border-green-200';
    }
    if (rating === 'Strong Sell' || rating === 'Sell') {
      return 'bg-red-50 text-red-800 border-red-200';
    }
    return 'bg-amber-50 text-amber-800 border-amber-200';
  };

  const fetchChart = async (sym: string, r: ChartRange) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/market/chart/${encodeURIComponent(sym)}?range=${r}`);
      if (!res.ok) {
        throw new Error(await readApiError(res, `Unable to load chart for ${sym}`));
      }
      const data = (await res.json()) as ChartResponse;
      setChartData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load chart data.');
    } finally {
      setLoading(false);
    }
  };

  const fetchOutlook = async (
    sym: string,
    forceRefresh = false,
    signal?: AbortSignal
  ) => {
    const cacheKey = sym.toUpperCase();
    if (!forceRefresh) {
      const cached = outlookCacheRef.current.get(cacheKey);
      if (cached) {
        setFetchedOutlook(cached);
        setOutlookError(null);
        setOutlookLoading(false);
        return;
      }
    }

    const reqId = ++outlookRequestIdRef.current;
    setOutlookLoading(true);
    setOutlookError(null);
    try {
      const query = forceRefresh ? '?refresh=1' : '';
      const res = await apiFetch(
        `/api/market/ai-outlook/${encodeURIComponent(sym)}${query}`,
        { signal }
      );
      if (!res.ok) {
        throw new Error(await readApiError(res, `Unable to generate AI Outlook for ${sym}`));
      }
      const data = (await res.json()) as SymbolAiOutlook;
      if (reqId !== outlookRequestIdRef.current) return;
      outlookCacheRef.current.set(cacheKey, data);
      setFetchedOutlook(data);
      if (forceRefresh) {
        onOutlookUpdatedRef.current?.(data);
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      if (reqId !== outlookRequestIdRef.current) return;
      setOutlookError(err instanceof Error ? err.message : 'Failed to load AI Outlook.');
    } finally {
      if (reqId === outlookRequestIdRef.current && !signal?.aborted) {
        setOutlookLoading(false);
      }
    }
  };

  useEffect(() => {
    void fetchChart(symbol, range);
  }, [symbol, range]);

  const syncedPortfolioKey =
    portfolioRating &&
    portfolioRating.projection &&
    portfolioRating.symbol.toUpperCase() === symbol.toUpperCase()
      ? `${portfolioRating.symbol.toUpperCase()}_${portfolioAnalysisMeta?.analyzedAt ?? ''}`
      : null;

  useEffect(() => {
    setShowAiLevels(false);
    setShowTechIndicators(false);
    setShowFairValueModels(false);
    setTechTimeframe('daily');
    if (syncedPortfolioKey && portfolioRating?.projection) {
      setOutlookLoading(false);
      setOutlookError(null);
      return;
    }
    const controller = new AbortController();
    void fetchOutlook(symbol, false, controller.signal);
    return () => controller.abort();
  }, [symbol, syncedPortfolioKey]);

  const matchingFetchedOutlook =
    fetchedOutlook && fetchedOutlook.symbol.toUpperCase() === symbol.toUpperCase()
      ? fetchedOutlook
      : null;

  const outlook: SymbolAiOutlook | null =
    syncedPortfolioKey && portfolioRating?.projection
      ? {
          symbol: portfolioRating.symbol,
          companyName:
            chartData?.quote?.shortName ?? portfolioAnalysisMeta?.companyName ?? symbol,
          exchange:
            chartData?.quote?.exchange ?? portfolioAnalysisMeta?.exchange ?? 'NSE',
          sector:
            chartData?.quote?.sector ?? portfolioAnalysisMeta?.sector ?? 'Equities',
          livePrice:
            chartData?.quote?.price ??
            portfolioAnalysisMeta?.livePrice ??
            portfolioRating.suggestedTarget,
          rating: portfolioRating.rating,
          conviction: portfolioRating.conviction,
          headline: portfolioRating.headline,
          rationale: portfolioRating.rationale,
          keyRisk: portfolioRating.keyRisk,
          suggestedTarget: portfolioRating.suggestedTarget,
          suggestedStopLoss: portfolioRating.suggestedStopLoss,
          projection: portfolioRating.projection,
          guardrailStatus: portfolioRating.guardrailStatus ?? 'PASSED',
          guardrailNote:
            portfolioRating.guardrailNote ?? 'Verified against live quote telemetry.',
          confidence: portfolioRating.confidence,
          fundamentals: portfolioRating.fundamentals ?? null,
          technicalSummary: matchingFetchedOutlook?.technicalSummary ?? null,
          fairValue: matchingFetchedOutlook?.fairValue ?? null,
          calibration: portfolioRating.calibration ?? matchingFetchedOutlook?.calibration ?? null,
          benchmarkNifty6M: portfolioAnalysisMeta?.benchmarkNifty6M ?? null,
          analysisSource: portfolioAnalysisMeta?.analysisSource ?? 'gemini',
          quotaNotice: portfolioAnalysisMeta?.quotaNotice,
          analyzedAt: portfolioAnalysisMeta?.analyzedAt ?? new Date().toISOString(),
        }
      : fetchedOutlook;

  useEffect(() => {
    if (!searchOpen) return;
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/market/search?q=${encodeURIComponent(searchQuery)}`);
        if (res.ok) {
          const json = (await res.json()) as { results: SearchResultItem[] };
          setSearchResults(json.results || []);
        }
      } catch {
        // Ignore transient search failures
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, searchOpen]);

  const quote = chartData?.quote;
  const candles = chartData?.candles ?? [];
  const activeRangeLabel = RANGES.find((r) => r.key === range)?.label ?? range.toUpperCase();
  const rangeReturnPct =
    candles.length >= 2 && candles[0].close > 0
      ? Number(
          (
            ((candles[candles.length - 1].close - candles[0].close) / candles[0].close) *
            100
          ).toFixed(2)
        )
      : null;
  const isPositive = (quote?.change ?? 0) >= 0;
  const strokeColor = isPositive ? '#16A34A' : '#DC2626';

  const effectiveTargetPrice =
    overlayLevels?.targetPrice ?? (showAiLevels ? outlook?.suggestedTarget : undefined);
  const effectiveStopLoss =
    overlayLevels?.stopLoss ?? (showAiLevels ? outlook?.suggestedStopLoss : undefined);
  const effectiveAvgBuy = overlayLevels?.avgBuyPrice;

  const priceValues = candles.map((c) => c.close);
  if (effectiveTargetPrice) priceValues.push(effectiveTargetPrice);
  if (effectiveStopLoss) priceValues.push(effectiveStopLoss);
  if (effectiveAvgBuy) priceValues.push(effectiveAvgBuy);

  const minPrice = priceValues.length > 0 ? Math.min(...priceValues) * 0.985 : 0;
  const maxPrice = priceValues.length > 0 ? Math.max(...priceValues) * 1.015 : 100;

  const fiftyTwoRangePct =
    quote && quote.fiftyTwoWeekHigh > quote.fiftyTwoWeekLow
      ? Math.min(
          100,
          Math.max(
            0,
            ((quote.price - quote.fiftyTwoWeekLow) /
              (quote.fiftyTwoWeekHigh - quote.fiftyTwoWeekLow)) *
              100
          )
        )
      : 50;

  return (
    <div className="space-y-6">
      {/* Symbol Search & Quick Index Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="Search any NSE/BSE ticker (e.g. RELIANCE, TMPV, TMCV, BEL)..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          {searchOpen && (
            <div
              className="fixed inset-0 z-20"
              onClick={() => setSearchOpen(false)}
              aria-hidden="true"
            />
          )}
          {searchOpen && searchResults.length > 0 && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-lg shadow-lg z-30 max-h-72 overflow-y-auto divide-y divide-slate-100">
              {searchResults.map((item, idx) => (
                <button
                  key={`${item.symbol}_${idx}`}
                  type="button"
                  onClick={() => {
                    onSelectSymbol(item.symbol);
                    setSearchQuery('');
                    setSearchOpen(false);
                    onClearOverlay?.();
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {item.ticker}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{item.name}</div>
                  </div>
                  <div className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                    {item.exchange} · {item.sector}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto">
          {['^NSEI', '^BSESN', '^NSEBANK', 'RELIANCE.NS', 'HDFCBANK.NS', 'TCS.NS'].map((quickSym) => {
            const label =
              quickSym === '^NSEI'
                ? 'NIFTY 50'
                : quickSym === '^BSESN'
                ? 'SENSEX'
                : quickSym === '^NSEBANK'
                ? 'BANKNIFTY'
                : quickSym.replace('.NS', '');
            const active = symbol === quickSym;
            return (
              <button
                key={quickSym}
                type="button"
                onClick={() => {
                  onSelectSymbol(quickSym);
                  onClearOverlay?.();
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Chart Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        {error ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm text-red-700 font-medium">{error}</p>
            <button
              type="button"
              onClick={() => void fetchChart(symbol, range)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry Fetch
            </button>
          </div>
        ) : (
          <>
            {/* Quote Header */}
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-slate-100">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>{quote?.exchange ?? 'NSE'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{quote?.sector ?? 'Equities'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{quote?.capCategory ?? 'Market Quote'}</span>
                  {quote?.marketState && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Market {quote.marketState}</span>
                    </>
                  )}
                </div>
                <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                  {quote?.shortName ?? symbol}
                </h2>
                <div className="flex items-baseline gap-3 pt-1">
                  <span className="text-3xl font-bold font-mono-tabular text-slate-900">
                    {quote ? formatINR(quote.price) : '—'}
                  </span>
                  {quote && (
                    <span
                      className={`inline-flex items-center gap-1 text-sm font-semibold font-mono-tabular ${
                        isPositive ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      {isPositive ? (
                        <ArrowUpRight className="w-4 h-4" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4" />
                      )}
                      {isPositive ? '+' : ''}
                      {formatINR(quote.change)} ({formatPercent(quote.changePercent)})
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {quote && quote.exchange !== 'INDEX' && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onToggleWatchlist(
                          quote.symbol,
                          quote.shortName,
                          quote.exchange as 'NSE' | 'BSE',
                          quote.sector
                        )
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        isInWatchlist(quote.symbol)
                          ? 'bg-amber-50 border-amber-300 text-amber-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          isInWatchlist(quote.symbol) ? 'fill-amber-500 text-amber-500' : ''
                        }`}
                      />
                      {isInWatchlist(quote.symbol) ? 'Watchlisted' : 'Watchlist'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddHoldingClick(quote.symbol)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add to Portfolio
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Beginner Mode: Plain-English Stock Snapshot */}
            {isBeginner && quote && (() => {
              const snapshot = buildLiveChartBeginnerSummary(quote, outlook);
              return (
                <div className="mt-4 p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="font-semibold text-slate-900">Plain-English Snapshot</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-medium text-blue-800">{snapshot.trendVerdict}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-700">{snapshot.momentumVerdict}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openLearnGuide('chart_fundamentals')}
                      className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
                    >
                      How to read charts →
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{snapshot.plainSummary}</p>
                </div>
              );
            })()}

            {/* Chart Controls Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-4 py-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                  {RANGES.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setRange(item.key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        range === item.key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                {rangeReturnPct !== null && (
                  <span className="text-xs font-mono-tabular text-slate-500 whitespace-nowrap">
                    {activeRangeLabel} Change:{' '}
                    <span
                      className={`font-semibold ${
                        rangeReturnPct >= 0 ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      {formatPercent(rangeReturnPct)}
                    </span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showEma20}
                    onChange={(e) => setShowEma20(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <TermExplainer
                    term="ema_20"
                    customBeginnerLabel="20-Day Trend"
                    customProLabel="EMA 20"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSma50}
                    onChange={(e) => setShowSma50(e.target.checked)}
                    className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <TermExplainer
                    term="sma_50"
                    customBeginnerLabel="50-Day Trend"
                    customProLabel="SMA 50"
                  />
                </label>
                {(effectiveTargetPrice || effectiveAvgBuy || effectiveStopLoss) && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAiLevels(false);
                      onClearOverlay?.();
                    }}
                    className="text-blue-700 hover:underline font-medium whitespace-nowrap shrink-0"
                  >
                    Clear Price Levels
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void fetchChart(symbol, range)}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
                  title="Refresh chart"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {/* Price Chart Viewport */}
            <div className="h-[340px] w-full">
              {loading && candles.length === 0 ? (
                <div className="h-full w-full bg-slate-50 border border-slate-100 rounded-lg animate-pulse flex items-center justify-center text-xs text-slate-400">
                  Loading live exchange price series...
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={candles} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={strokeColor} stopOpacity={0.18} />
                        <stop offset="95%" stopColor={strokeColor} stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickLine={false}
                      axisLine={{ stroke: '#E2E8F0' }}
                      minTickGap={38}
                    />
                    <YAxis
                      domain={[minPrice, maxPrice]}
                      orientation="right"
                      tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'JetBrains Mono' }}
                      tickFormatter={(v: number) => `₹${v.toLocaleString('en-IN')}`}
                      tickLine={false}
                      axisLine={false}
                      width={78}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E2E8F0',
                        borderRadius: '8px',
                        fontSize: '12px',
                        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                      }}
                      formatter={(val: unknown, name?: string | number) => {
                        const num = Number(val);
                        const label = String(name ?? 'close');
                        if (label === 'volume') return [formatVolume(num), 'Volume'];
                        return [formatINR(num), label === 'close' ? 'Close' : label.toUpperCase()];
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="close"
                      stroke={strokeColor}
                      strokeWidth={2}
                      fill="url(#priceFill)"
                      isAnimationActive={false}
                    />
                    {showEma20 && (
                      <Line
                        type="monotone"
                        dataKey="ema20"
                        stroke="#1D4ED8"
                        strokeWidth={1.5}
                        dot={false}
                        isAnimationActive={false}
                      />
                    )}
                    {showSma50 && (
                      <Line
                        type="monotone"
                        dataKey="sma50"
                        stroke="#D97706"
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                        isAnimationActive={false}
                      />
                    )}
                    {effectiveTargetPrice && (
                      <ReferenceLine
                        y={effectiveTargetPrice}
                        stroke="#16A34A"
                        strokeDasharray="4 4"
                        label={{
                          value: `Target ${formatINR(effectiveTargetPrice)}`,
                          fill: '#15803D',
                          fontSize: 11,
                          position: 'insideTopLeft',
                        }}
                      />
                    )}
                    {effectiveAvgBuy && (
                      <ReferenceLine
                        y={effectiveAvgBuy}
                        stroke="#1D4ED8"
                        strokeDasharray="3 3"
                        label={{
                          value: `Avg Cost ${formatINR(effectiveAvgBuy)}`,
                          fill: '#1D4ED8',
                          fontSize: 11,
                          position: 'insideBottomLeft',
                        }}
                      />
                    )}
                    {effectiveStopLoss && (
                      <ReferenceLine
                        y={effectiveStopLoss}
                        stroke="#DC2626"
                        strokeDasharray="4 4"
                        label={{
                          value: `Stop-Loss ${formatINR(effectiveStopLoss)}`,
                          fill: '#B91C1C',
                          fontSize: 11,
                          position: 'insideBottomLeft',
                        }}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Volume Histogram */}
            <div className="h-[90px] w-full mt-2 pt-2 border-t border-slate-100">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={candles} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                  <XAxis dataKey="dateLabel" hide />
                  <YAxis
                    orientation="right"
                    tick={{ fontSize: 10, fill: '#94A3B8', fontFamily: 'JetBrains Mono' }}
                    tickFormatter={(v: number) => formatVolume(v)}
                    tickLine={false}
                    axisLine={false}
                    width={78}
                    tickCount={2}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    formatter={(val: unknown) => [formatVolume(Number(val)), 'Volume']}
                  />
                  <Bar dataKey="volume" fill="#94A3B8" opacity={0.45} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {/* Key Technical & Range Strip */}
            {quote && (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 pt-5 mt-5 border-t border-slate-100">
                <div>
                  <div className="text-xs text-slate-500">Day High / Low</div>
                  <div className="text-sm font-semibold font-mono-tabular text-slate-900 mt-0.5">
                    {formatINR(quote.dayHigh)} / {formatINR(quote.dayLow)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">52W Range</div>
                  <div className="text-xs font-mono-tabular text-slate-800 mt-1 flex items-center gap-2">
                    <span>{formatINR(quote.fiftyTwoWeekLow)}</span>
                    <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden min-w-[40px]">
                      <div
                        className="h-full bg-blue-700"
                        style={{ width: `${fiftyTwoRangePct}%` }}
                      />
                    </div>
                    <span>{formatINR(quote.fiftyTwoWeekHigh)}</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">
                    <TermExplainer
                      term="rsi_14"
                      customBeginnerLabel="Momentum Meter"
                      customProLabel="RSI (14)"
                    />
                  </div>
                  <div
                    className={`text-sm font-semibold font-mono-tabular mt-0.5 ${
                      (quote.rsi14 ?? 50) < 35
                        ? 'text-green-700'
                        : (quote.rsi14 ?? 50) > 70
                        ? 'text-red-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {quote.rsi14 !== null ? quote.rsi14.toFixed(1) : '—'}
                    <span className="text-xs font-normal text-slate-500 ml-1">
                      {quote.rsi14 === null
                        ? ''
                        : quote.rsi14 < 35
                        ? 'Oversold'
                        : quote.rsi14 > 70
                        ? isBeginner
                          ? 'Overheated'
                          : 'Overbought'
                        : isBeginner
                          ? 'Balanced'
                          : 'Neutral'}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">
                    <TermExplainer
                      term="sma_200"
                      customBeginnerLabel="50D / 200D Trend"
                      customProLabel="50-DMA / 200-DMA"
                    />
                  </div>
                  <div className="text-sm font-semibold font-mono-tabular text-slate-900 mt-0.5">
                    {quote.sma50 ? formatINR(quote.sma50) : '—'} /{' '}
                    {quote.sma200 ? formatINR(quote.sma200) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">
                    <TermExplainer
                      term="vol_ratio"
                      customBeginnerLabel="Trading Activity"
                      customProLabel="Volume vs 20D Avg"
                      align="right"
                    />
                  </div>
                  <div className="text-sm font-semibold font-mono-tabular text-slate-900 mt-0.5">
                    {formatVolume(quote.volume)}{' '}
                    <span className="text-xs text-slate-500">({quote.volumeRatio.toFixed(2)}x)</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">6M / 1Y Return</div>
                  <div className="text-sm font-semibold font-mono-tabular text-slate-900 mt-0.5">
                    <span className={(quote.return6M ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'}>
                      {formatPercent(quote.return6M)}
                    </span>{' '}
                    /{' '}
                    <span className={(quote.return1Y ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'}>
                      {formatPercent(quote.return1Y)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* AI Outlook Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-700 shrink-0" />
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                AI Outlook — {outlook?.companyName ?? quote?.shortName ?? symbol}
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              1M, 3M, 6M, 1Y, 5Y, and 10Y stock price forecast unified with Net Confidence &amp; Nifty 50 relative strength
              {syncedPortfolioKey ? ' · Synced with Portfolio Audit' : ''}
              {outlook?.analysisSource === 'fallback_engine' ? ' · Quantitative Engine' : ''}
              {outlook?.analyzedAt && (
                <>
                  {' · '}
                  <span className="font-mono-tabular">
                    Updated{' '}
                    {new Date(outlook.analyzedAt).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {outlook && !overlayLevels?.targetPrice && (
              <button
                type="button"
                onClick={() => setShowAiLevels((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  showAiLevels
                    ? 'bg-blue-50 text-blue-800 border-blue-300'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <LineChartIcon className="w-3.5 h-3.5" />
                {showAiLevels ? 'Hide Target / SL' : 'Plot Target / SL'}
              </button>
            )}
            <button
              type="button"
              disabled={outlookLoading}
              onClick={() => void fetchOutlook(symbol, true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${outlookLoading ? 'animate-spin' : ''}`} />
              {outlookLoading ? 'Forecasting...' : 'Refresh Outlook'}
            </button>
          </div>
        </div>

        {outlookError && !outlookLoading && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800">
            <span className="font-medium">{outlookError}</span>
            <button
              type="button"
              onClick={() => void fetchOutlook(symbol, true)}
              className="px-3 py-1.5 bg-red-700 text-white font-medium rounded-md hover:bg-red-800 whitespace-nowrap shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {outlookLoading && !outlook && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 h-28 bg-slate-50 border border-slate-100 rounded-lg animate-pulse" />
              <div className="h-28 bg-slate-50 border border-slate-100 rounded-lg animate-pulse" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 bg-slate-50 border border-slate-100 rounded-lg animate-pulse"
                />
              ))}
            </div>
          </div>
        )}

        {outlook && (
          <div className={`space-y-5 ${outlookLoading ? 'opacity-60 transition-opacity' : ''}`}>
            {outlook.quotaNotice && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Quantitative Fallback Engine Active: </span>
                  {outlook.quotaNotice}
                </div>
              </div>
            )}

            {/* Calibrated 4-Pillar Confidence Breakdown */}
            {outlook.confidence && (
              <div className="pb-4 border-b border-slate-100">
                <ConfidenceBreakdownBar
                  confidence={outlook.confidence}
                  variant="expanded"
                  showDisclaimer
                />
              </div>
            )}

            {/* Live Fundamentals & Earnings Calendar Strip */}
            {outlook.fundamentals && outlook.exchange !== 'INDEX' && (
              <div className="pb-4 border-b border-slate-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      Live Fundamentals &amp; Earnings Calendar
                    </span>
                    <span className="text-[10px] font-medium text-slate-500 font-mono-tabular">
                      ({outlook.fundamentals.source === 'live_yahoo'
                        ? `Live Yahoo · ${outlook.fundamentals.fetchedAt.slice(0, 10)}`
                        : 'Catalog Baseline'})
                    </span>
                  </div>
                  <EarningsRiskTag
                    nextEarningsDate={outlook.fundamentals.nextEarningsDate}
                    daysToEarnings={outlook.fundamentals.daysToEarnings}
                    earningsRiskFlag={outlook.fundamentals.earningsRiskFlag}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
                  <div>
                    <div className="text-[11px] text-slate-500">
                      <TermExplainer
                        term="pe_ratio"
                        customBeginnerLabel="Price / Profit"
                        customProLabel="Trailing P/E"
                      />
                    </div>
                    <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                      {outlook.fundamentals.trailingPE !== null
                        ? `${outlook.fundamentals.trailingPE.toFixed(1)}x`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Forward P/E</div>
                    <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                      {outlook.fundamentals.forwardPE !== null
                        ? `${outlook.fundamentals.forwardPE.toFixed(1)}x`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">
                      <TermExplainer
                        term="roce"
                        customBeginnerLabel="Business Eff."
                        customProLabel={
                          outlook.fundamentals.roePct !== null ? 'ROE' : 'ROCE Proxy'
                        }
                      />
                    </div>
                    <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                      {(outlook.fundamentals.roePct ?? outlook.fundamentals.roceProxyPct) !== null
                        ? `${(
                            outlook.fundamentals.roePct ??
                            outlook.fundamentals.roceProxyPct ??
                            0
                          ).toFixed(1)}%`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Revenue Growth</div>
                    <div
                      className={`font-mono-tabular font-semibold mt-0.5 ${
                        (outlook.fundamentals.revenueGrowthPct ?? 0) >= 0
                          ? 'text-green-700'
                          : 'text-red-700'
                      }`}
                    >
                      {outlook.fundamentals.revenueGrowthPct !== null
                        ? formatPercent(outlook.fundamentals.revenueGrowthPct)
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Earnings Growth</div>
                    <div
                      className={`font-mono-tabular font-semibold mt-0.5 ${
                        (outlook.fundamentals.earningsGrowthPct ?? 0) >= 0
                          ? 'text-green-700'
                          : 'text-red-700'
                      }`}
                    >
                      {outlook.fundamentals.earningsGrowthPct !== null
                        ? formatPercent(outlook.fundamentals.earningsGrowthPct)
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Op. Margin</div>
                    <div
                      className={`font-mono-tabular font-semibold mt-0.5 ${
                        outlook.fundamentals.operatingMarginPct !== null
                          ? outlook.fundamentals.operatingMarginPct >= 15
                            ? 'text-green-700'
                            : outlook.fundamentals.operatingMarginPct < 5
                            ? 'text-red-700'
                            : 'text-slate-900'
                          : 'text-slate-400'
                      }`}
                    >
                      {outlook.fundamentals.operatingMarginPct !== null
                        ? `${outlook.fundamentals.operatingMarginPct.toFixed(1)}%`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">FCF Margin</div>
                    <div
                      className={`font-mono-tabular font-semibold mt-0.5 ${
                        outlook.fundamentals.fcfMarginPct !== null &&
                        outlook.fundamentals.fcfMarginPct !== undefined
                          ? outlook.fundamentals.fcfMarginPct >= 8
                            ? 'text-green-700'
                            : outlook.fundamentals.fcfMarginPct < 0
                            ? 'text-red-700'
                            : 'text-slate-900'
                          : 'text-slate-400'
                      }`}
                    >
                      {outlook.fundamentals.fcfMarginPct !== null &&
                      outlook.fundamentals.fcfMarginPct !== undefined
                        ? `${outlook.fundamentals.fcfMarginPct.toFixed(1)}%`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">
                      <TermExplainer
                        term="debt_equity"
                        customBeginnerLabel="Debt Load"
                        customProLabel="Debt / Equity"
                        align="right"
                      />
                    </div>
                    <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                      {outlook.fundamentals.debtToEquity !== null
                        ? `${outlook.fundamentals.debtToEquity.toFixed(2)}x`
                        : '—'}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Thesis + Target & Stop-Loss Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {(() => {
                      const isEvidenceBuy =
                        outlook.rating === 'BUY' &&
                        outlook.calibration?.validationTier === 'EVIDENCE_BACKED';
                      const isLowValBuy = outlook.rating === 'BUY' && !isEvidenceBuy;
                      return (
                        <span
                          title={outlook.calibration?.validationReason}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold border rounded-md whitespace-nowrap ${
                            isEvidenceBuy
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : isLowValBuy
                              ? 'bg-amber-50 text-amber-900 border-amber-300'
                              : outlook.rating === 'EXIT'
                              ? 'bg-red-50 text-red-800 border-red-200'
                              : 'bg-slate-100 text-slate-800 border-slate-200'
                          }`}
                        >
                          {isEvidenceBuy && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />}
                          {isLowValBuy && <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />}
                          <span>
                            {isEvidenceBuy
                              ? 'BUY · Evidence-Backed'
                              : isLowValBuy
                              ? 'BUY · Low Validation'
                              : outlook.rating}
                          </span>
                        </span>
                      );
                    })()}
                    {outlook.confidence ? (
                      <span className="text-xs font-mono-tabular text-slate-600">
                        <span
                          className={`font-bold ${getConfidenceScoreTone(
                            outlook.confidence.overallScore
                          )}`}
                        >
                          {outlook.confidence.overallScore.toFixed(1)}% Net Confidence
                        </span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-medium text-slate-700 font-sans">
                          {outlook.conviction} Conviction
                        </span>
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-slate-600">
                        {outlook.conviction} Conviction
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-500">
                    {outlook.symbol.replace(/\.(NS|BO)$/, '')} · Live {formatINR(outlook.livePrice)}
                    {outlook.benchmarkNifty6M !== null && (
                      <> · Nifty 6M {formatPercent(outlook.benchmarkNifty6M)}</>
                    )}
                  </div>
                </div>

                <div className="text-sm font-semibold text-slate-900">{outlook.headline}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{outlook.rationale}</p>
                <div className="text-xs text-slate-500 pt-0.5">
                  <span className="font-semibold text-slate-700">Key Risk: </span>
                  {outlook.keyRisk}
                </div>
                {outlook.calibration && (() => {
                  const cal = outlook.calibration;
                  const bucketN = cal.bucketOosCount ?? cal.oosSampleCount;
                  const hasCi =
                    cal.calibratedCiLow3M !== null &&
                    cal.calibratedCiLow3M !== undefined &&
                    cal.calibratedCiHigh3M !== null &&
                    cal.calibratedCiHigh3M !== undefined;
                  return (
                    <div className="pt-2.5 mt-1 border-t border-slate-200/80 space-y-1 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-600">
                          <span className="font-semibold text-slate-800">10Y Empirical Calibration:</span>
                          {cal.calibratedWinProb3M !== null && (
                            <span className="font-mono-tabular">
                              3M Cal. Odds{' '}
                              <span className="font-bold text-blue-700">
                                {cal.calibratedWinProb3M.toFixed(0)}%
                              </span>
                              <span className="text-slate-500">
                                {' '}
                                ({hasCi
                                  ? `95% CI ${cal.calibratedCiLow3M!.toFixed(0)}–${cal.calibratedCiHigh3M!.toFixed(0)}%, `
                                  : ''}
                                bucket {cal.rawConfidenceBucket}, n={bucketN} OOS)
                              </span>
                            </span>
                          )}
                          {cal.stockEdgeTier && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span>
                                Stock Edge{' '}
                                <span
                                  className={`font-semibold ${
                                    cal.stockEdgeTier === 'Strong'
                                      ? 'text-green-700'
                                      : cal.stockEdgeTier === 'Moderate'
                                      ? 'text-blue-700'
                                      : cal.stockEdgeTier === 'Weak'
                                      ? 'text-red-700'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  {cal.stockEdgeTier}
                                </span>
                                {cal.stockExcessReturn3M !== null && (
                                  <span className="font-mono-tabular text-slate-500">
                                    {' '}
                                    ({formatPercent(cal.stockExcessReturn3M)} vs Nifty
                                    {cal.stockProfitFactor !== null
                                      ? `, PF ${cal.stockProfitFactor.toFixed(2)}x`
                                      : ''}
                                    )
                                  </span>
                                )}
                              </span>
                            </>
                          )}
                        </div>
                        {onInspectBacktest && (
                          <button
                            type="button"
                            onClick={() => onInspectBacktest(outlook.symbol)}
                            className="font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                          >
                            10Y Signal Audit →
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] text-slate-500 font-mono-tabular">
                        <span>
                          Backtest {cal.backtestPeriodLabel ?? cal.sampleHorizonLabel} · Train ≤
                          {cal.trainCutoffDate ?? '2023-12-31'} · {cal.methodologyTag}
                        </span>
                        {outlook.rating === 'BUY' &&
                          cal.validationTier === 'LOW_VALIDATION' &&
                          cal.validationReason && (
                            <span className="font-sans text-amber-800 font-medium">
                              Low validation: {cal.validationReason}
                            </span>
                          )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="p-4 bg-white border border-slate-200 rounded-lg flex flex-col justify-between gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] text-slate-500">1Y AI Target</div>
                    <div className="text-base font-bold font-mono-tabular text-green-700 mt-0.5">
                      {formatINR(outlook.suggestedTarget)}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-green-700">
                      {formatPercent(
                        ((outlook.suggestedTarget - outlook.livePrice) /
                          Math.max(0.01, outlook.livePrice)) *
                          100
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Stop-Loss Support</div>
                    <div className="text-base font-bold font-mono-tabular text-red-700 mt-0.5">
                      {formatINR(outlook.suggestedStopLoss)}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-red-700">
                      {formatPercent(
                        ((outlook.suggestedStopLoss - outlook.livePrice) /
                          Math.max(0.01, outlook.livePrice)) *
                          100
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-start gap-2 text-[11px] text-slate-600">
                  {outlook.guardrailStatus === 'FLAGGED' ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-green-700 shrink-0 mt-0.5" />
                  )}
                  <span>{outlook.guardrailNote}</span>
                </div>
              </div>
            </div>

            {/* Progressive Disclosure Toggle for Deep Valuation, Technicals & 10Y Forecast */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 min-w-0">
                <span className="font-semibold text-slate-900">
                  {isBeginner
                    ? 'More Details: Fair Value, Signals & Long-Term Forecast'
                    : 'Deep Analysis: Fair Value, Technicals & 10Y Forecast'}
                </span>
                {!showDeepAnalysis && (
                  <span className="text-[11px] font-mono-tabular text-slate-500">
                    {[
                      outlook.fairValue?.fairValue
                        ? `Fair Value ${formatINR(outlook.fairValue.fairValue)}`
                        : null,
                      outlook.technicalSummary?.rating
                        ? `Tech: ${outlook.technicalSummary.rating}`
                        : null,
                      `1Y Est. ${formatPercent(outlook.projection.return1YPercent)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowDeepAnalysis((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                {showDeepAnalysis ? 'Hide Deep Analysis' : 'Expand Deep Analysis'}
                {showDeepAnalysis ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {showDeepAnalysis && (
              <div className="space-y-5">
            {/* Institutional Validation Strip: Fair Value + Analyst Consensus | Technical Summary + Pivots */}
            {(outlook.fairValue ||
              outlook.fundamentals?.analystConsensus ||
              outlook.technicalSummary) && (() => {
              const consensus = outlook.fundamentals?.analystConsensus ?? null;
              const hasLeftCard = Boolean(outlook.fairValue || consensus);
              const tech = outlook.technicalSummary ?? null;
              const activeTech =
                tech && techTimeframe === 'weekly' && tech.weekly ? tech.weekly : tech;
              const pivots = tech?.pivots ?? null;

              const getConsensusBadgeStyle = (
                label: string | null
              ) => {
                if (label === 'Strong Buy' || label === 'Buy') {
                  return 'bg-green-50 text-green-800 border-green-200';
                }
                if (label === 'Sell' || label === 'Underperform') {
                  return 'bg-red-50 text-red-800 border-red-200';
                }
                return 'bg-amber-50 text-amber-800 border-amber-200';
              };

              return (
                <div
                  className={`grid grid-cols-1 ${
                    hasLeftCard && activeTech ? 'lg:grid-cols-2' : ''
                  } gap-4`}
                >
                  {hasLeftCard && (
                    <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-4">
                      {outlook.fairValue && (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold text-slate-900">
                                Intrinsic Fair Value
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Multi-model valuation · {outlook.fairValue.uncertainty} uncertainty
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 text-[11px] font-bold border rounded-md whitespace-nowrap shrink-0 ${
                                outlook.fairValue.verdict === 'Undervalued'
                                  ? 'bg-green-50 text-green-800 border-green-200'
                                  : outlook.fairValue.verdict === 'Overvalued'
                                  ? 'bg-red-50 text-red-800 border-red-200'
                                  : 'bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              {outlook.fairValue.verdict}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-baseline justify-between gap-3 pt-0.5">
                            <div className="flex items-baseline gap-2.5">
                              <span className="text-xl font-bold font-mono-tabular text-slate-900">
                                {formatINR(outlook.fairValue.fairValue)}
                              </span>
                              <span
                                className={`text-xs font-mono-tabular font-semibold ${
                                  outlook.fairValue.upsidePercent >= 0
                                    ? 'text-green-700'
                                    : 'text-red-700'
                                }`}
                              >
                                {formatPercent(outlook.fairValue.upsidePercent)} vs LTP
                              </span>
                            </div>
                            <div className="text-[11px] font-mono-tabular text-slate-500">
                              Range {formatINR(outlook.fairValue.lowEstimate)} –{' '}
                              {formatINR(outlook.fairValue.highEstimate)}
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                            <span className="truncate pr-2">{outlook.fairValue.basisNote}</span>
                            <button
                              type="button"
                              onClick={() => setShowFairValueModels((prev) => !prev)}
                              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                            >
                              <span>
                                {showFairValueModels
                                  ? 'Hide models'
                                  : `${outlook.fairValue.models.length} models`}
                              </span>
                              {showFairValueModels ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>

                          {showFairValueModels && (
                            <div className="pt-2 border-t border-slate-100 space-y-2">
                              {outlook.fairValue.models.map((m) => (
                                <div
                                  key={m.name}
                                  className="flex items-center justify-between gap-3 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-800">
                                      {m.name}{' '}
                                      <span className="font-mono-tabular font-normal text-[11px] text-slate-400">
                                        ({m.weightPct}%)
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-500 truncate">
                                      {m.basis}
                                    </div>
                                  </div>
                                  <div className="font-mono-tabular font-semibold text-slate-900 shrink-0">
                                    {formatINR(m.value)}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {consensus && (consensus.targetMean !== null || consensus.recommendationLabel) && (
                        <div
                          className={`${
                            outlook.fairValue ? 'pt-3.5 border-t border-slate-200/80' : ''
                          } space-y-2.5`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold text-slate-900">
                                Brokerage Analyst Consensus
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {consensus.analystCount !== null
                                  ? `${consensus.analystCount} covering analysts`
                                  : 'Institutional coverage'}
                                {consensus.recommendationMean !== null
                                  ? ` · Score ${consensus.recommendationMean.toFixed(2)}/5`
                                  : ''}
                              </div>
                            </div>
                            {consensus.recommendationLabel && (
                              <span
                                className={`px-2 py-0.5 text-[11px] font-bold border rounded-md whitespace-nowrap shrink-0 ${getConsensusBadgeStyle(
                                  consensus.recommendationLabel
                                )}`}
                              >
                                {consensus.recommendationLabel}
                              </span>
                            )}
                          </div>

                          {consensus.targetMean !== null && (
                            <div className="flex flex-wrap items-baseline justify-between gap-3">
                              <div className="flex items-baseline gap-2.5">
                                <span className="text-base font-bold font-mono-tabular text-slate-900">
                                  {formatINR(consensus.targetMean)}
                                </span>
                                <span
                                  className={`text-xs font-mono-tabular font-semibold ${
                                    consensus.targetMean >= outlook.livePrice
                                      ? 'text-green-700'
                                      : 'text-red-700'
                                  }`}
                                >
                                  {formatPercent(
                                    ((consensus.targetMean - outlook.livePrice) /
                                      Math.max(0.01, outlook.livePrice)) *
                                      100
                                  )}{' '}
                                  12M avg
                                </span>
                              </div>
                              {consensus.targetLow !== null && consensus.targetHigh !== null && (
                                <div className="text-[11px] font-mono-tabular text-slate-500">
                                  Low {formatINR(consensus.targetLow)} · High{' '}
                                  {formatINR(consensus.targetHigh)}
                                </div>
                              )}
                            </div>
                          )}

                          {consensus.targetLow !== null &&
                            consensus.targetHigh !== null &&
                            consensus.targetHigh > consensus.targetLow && (() => {
                              const minV = Math.min(consensus.targetLow, outlook.livePrice);
                              const maxV = Math.max(consensus.targetHigh, outlook.livePrice);
                              const span = Math.max(1, maxV - minV);
                              const ltpPct = ((outlook.livePrice - minV) / span) * 100;
                              const meanPct =
                                consensus.targetMean !== null
                                  ? ((consensus.targetMean - minV) / span) * 100
                                  : null;
                              const rangeStartPct = ((consensus.targetLow - minV) / span) * 100;
                              const rangeWidthPct =
                                ((consensus.targetHigh - consensus.targetLow) / span) * 100;

                              return (
                                <div className="pt-1 space-y-1">
                                  <div className="relative h-2 bg-slate-100 rounded-sm overflow-visible">
                                    <div
                                      className="absolute top-0 bottom-0 bg-blue-100 border border-blue-200 rounded-sm"
                                      style={{
                                        left: `${rangeStartPct}%`,
                                        width: `${Math.max(2, rangeWidthPct)}%`,
                                      }}
                                    />
                                    {meanPct !== null && (
                                      <div
                                        className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-blue-700"
                                        style={{ left: `${meanPct}%` }}
                                        title={`Street Avg ${formatINR(consensus.targetMean ?? 0)}`}
                                      />
                                    )}
                                    <div
                                      className="absolute -top-1 w-2 h-4 bg-slate-900 rounded-[2px] -translate-x-1/2"
                                      style={{ left: `${ltpPct}%` }}
                                      title={`Live Price ${formatINR(outlook.livePrice)}`}
                                    />
                                  </div>
                                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                                    <span>■ Live LTP</span>
                                    <span>| Street Mean Target</span>
                                  </div>
                                </div>
                              );
                            })()}
                        </div>
                      )}
                    </div>
                  )}

                  {activeTech && (
                    <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            Technical Summary ({techTimeframe === 'weekly' && tech?.weekly ? 'Weekly' : 'Daily'})
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-tabular">
                            {activeTech.buyCount} Buy · {activeTech.neutralCount} Neutral ·{' '}
                            {activeTech.sellCount} Sell
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {tech?.weekly && (
                            <div className="inline-flex border border-slate-200 rounded-md overflow-hidden text-[11px] font-medium">
                              <button
                                type="button"
                                onClick={() => setTechTimeframe('daily')}
                                className={`px-2 py-0.5 transition-colors whitespace-nowrap shrink-0 ${
                                  techTimeframe === 'daily'
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-white text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                Daily
                              </button>
                              <button
                                type="button"
                                onClick={() => setTechTimeframe('weekly')}
                                className={`px-2 py-0.5 transition-colors whitespace-nowrap shrink-0 ${
                                  techTimeframe === 'weekly'
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-white text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                Weekly
                              </button>
                            </div>
                          )}
                          <span
                            className={`px-2 py-0.5 text-[11px] font-bold border rounded-md whitespace-nowrap shrink-0 ${getTechRatingStyle(
                              activeTech.rating
                            )}`}
                          >
                            {activeTech.rating}
                          </span>
                        </div>
                      </div>

                      {/* Split Moving Averages vs Oscillators gauges */}
                      <div className="grid grid-cols-2 gap-3 pt-0.5">
                        <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-md">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-medium text-slate-500">
                              Moving Averages
                            </span>
                            <span
                              className={`text-[11px] font-bold ${
                                activeTech.movingAverages.rating.includes('Buy')
                                  ? 'text-green-700'
                                  : activeTech.movingAverages.rating.includes('Sell')
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {activeTech.movingAverages.rating}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono-tabular text-slate-600 mt-1">
                            {activeTech.movingAverages.buyCount}B ·{' '}
                            {activeTech.movingAverages.neutralCount}N ·{' '}
                            {activeTech.movingAverages.sellCount}S
                          </div>
                        </div>

                        <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-md">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-medium text-slate-500">
                              Oscillators
                            </span>
                            <span
                              className={`text-[11px] font-bold ${
                                activeTech.oscillators.rating.includes('Buy')
                                  ? 'text-green-700'
                                  : activeTech.oscillators.rating.includes('Sell')
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {activeTech.oscillators.rating}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono-tabular text-slate-600 mt-1">
                            {activeTech.oscillators.buyCount}B ·{' '}
                            {activeTech.oscillators.neutralCount}N ·{' '}
                            {activeTech.oscillators.sellCount}S
                          </div>
                        </div>
                      </div>

                      {/* Classic Pivot Points Strip (S3–S1 / Pivot / R1–R3) */}
                      {pivots && (
                        <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-slate-700">
                              Classic Pivot Points (Daily)
                            </span>
                            <span className="font-mono-tabular text-[10px] text-slate-400">
                              Session {pivots.basisDate}
                            </span>
                          </div>
                          <div className="grid grid-cols-7 gap-1 text-center">
                            {(
                              [
                                { k: 'S3', v: pivots.s3, tone: 'text-green-800 bg-green-50/70 border-green-200/70' },
                                { k: 'S2', v: pivots.s2, tone: 'text-green-800 bg-green-50/70 border-green-200/70' },
                                { k: 'S1', v: pivots.s1, tone: 'text-green-700 bg-green-50/70 border-green-200/70' },
                                { k: 'Pivot', v: pivots.pivot, tone: 'text-slate-900 bg-slate-100 border-slate-300 font-bold' },
                                { k: 'R1', v: pivots.r1, tone: 'text-red-700 bg-red-50/70 border-red-200/70' },
                                { k: 'R2', v: pivots.r2, tone: 'text-red-800 bg-red-50/70 border-red-200/70' },
                                { k: 'R3', v: pivots.r3, tone: 'text-red-800 bg-red-50/70 border-red-200/70' },
                              ] as const
                            ).map((pt) => (
                              <div
                                key={pt.k}
                                className={`px-1 py-1.5 rounded border ${pt.tone}`}
                              >
                                <div className="text-[9px] font-semibold uppercase tracking-tight opacity-75">
                                  {pt.k}
                                </div>
                                <div className="text-[10px] font-mono-tabular font-semibold mt-0.5 truncate">
                                  {pt.v >= 10000
                                    ? pt.v.toFixed(0)
                                    : pt.v.toFixed(1)}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                        <span className="truncate">
                          EMA10 · SMA20/50/100/200 · RSI · MACD · Stoch · ADX · CCI
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowTechIndicators((prev) => !prev)}
                          className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 ml-2"
                        >
                          <span>
                            {showTechIndicators
                              ? 'Hide'
                              : `Inspect ${
                                  activeTech.movingAverages.items.length +
                                  activeTech.oscillators.items.length
                                }`}
                          </span>
                          {showTechIndicators ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {showTechIndicators && (
                        <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                          <div className="space-y-1.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                              Moving Averages
                            </div>
                            {activeTech.movingAverages.items.map((item) => (
                              <div
                                key={item.name}
                                className="flex items-center justify-between gap-2 py-0.5"
                              >
                                <span className="text-slate-600">{item.name}</span>
                                <span className="font-mono-tabular text-slate-800">
                                  {item.value}
                                </span>
                                <span
                                  className={`font-semibold text-[11px] w-12 text-right ${
                                    item.signal === 'Buy'
                                      ? 'text-green-700'
                                      : item.signal === 'Sell'
                                      ? 'text-red-700'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {item.signal}
                                </span>
                              </div>
                            ))}
                          </div>

                          <div className="space-y-1.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                              Oscillators &amp; Trend
                            </div>
                            {activeTech.oscillators.items.map((item) => (
                              <div
                                key={item.name}
                                className="flex items-center justify-between gap-2 py-0.5"
                              >
                                <span className="text-slate-600">{item.name}</span>
                                <span className="font-mono-tabular text-slate-800">
                                  {item.value}
                                </span>
                                <span
                                  className={`font-semibold text-[11px] w-12 text-right ${
                                    item.signal === 'Buy'
                                      ? 'text-green-700'
                                      : item.signal === 'Sell'
                                      ? 'text-red-700'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {item.signal}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Multi-Horizon Price Prediction Grid */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900">
                  Projected Stock Price &amp; Return Trajectory (1M · 3M · 6M · 1Y · 5Y · 10Y)
                </div>
                <div className="text-[11px] text-slate-500">
                  {outlook.projection.basisNote ||
                    'Telemetry-calibrated forecast (illustrative, not guaranteed returns)'}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {(
                  [
                    ...(typeof outlook.projection.value1M === 'number' &&
                    typeof outlook.projection.return1MPercent === 'number'
                      ? [
                          {
                            label: 'Next 1M Est.',
                            val: outlook.projection.value1M,
                            pct: outlook.projection.return1MPercent,
                            suffix: 'est. return',
                          },
                        ]
                      : []),
                    ...(typeof outlook.projection.value3M === 'number' &&
                    typeof outlook.projection.return3MPercent === 'number'
                      ? [
                          {
                            label: 'Next 3M Est.',
                            val: outlook.projection.value3M,
                            pct: outlook.projection.return3MPercent,
                            suffix: 'est. return',
                          },
                        ]
                      : []),
                    {
                      label: 'Next 6M Est.',
                      val: outlook.projection.value6M,
                      pct: outlook.projection.return6MPercent,
                      suffix: 'est. return',
                    },
                    {
                      label: 'Next 1Y Est.',
                      val: outlook.projection.value1Y,
                      pct: outlook.projection.return1YPercent,
                      suffix: 'est. return',
                    },
                    {
                      label: 'Next 5Y Est.',
                      val: outlook.projection.value5Y,
                      pct: outlook.projection.cagr5YPercent,
                      suffix: 'CAGR',
                    },
                    {
                      label: 'Next 10Y Est.',
                      val: outlook.projection.value10Y,
                      pct: outlook.projection.cagr10YPercent,
                      suffix: 'CAGR',
                    },
                  ]
                ).map((horizon) => (
                  <div
                    key={horizon.label}
                    className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <div className="text-[11px] font-medium text-slate-500">{horizon.label}</div>
                    <div className="text-base font-bold font-mono-tabular text-slate-900 mt-1">
                      {formatINR(horizon.val)}
                    </div>
                    <div
                      className={`text-xs font-mono-tabular font-semibold mt-0.5 ${
                        horizon.pct >= 0 ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      {formatPercent(horizon.pct)} {horizon.suffix}
                    </div>
                  </div>
                ))}
              </div>
            </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
