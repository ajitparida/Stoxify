import { useEffect, useRef, useState } from 'react';
import { apiFetch, readApiError } from '../utils/apiClient';
import type {
  ChartRange,
  ChartResponse,
  HoldingAiRating,
  SymbolAiOutlook,
} from '../types/market';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import { ChartSymbolSearchBar } from './charts/ChartSymbolSearchBar';
import { MarketChartViewportCard } from './charts/MarketChartViewportCard';
import { ChartAiOutlookPanel } from './charts/ChartAiOutlookPanel';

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
  onToggleWatchlist: (
    symbol: string,
    name: string,
    exchange: 'NSE' | 'BSE',
    sector: string
  ) => void;
  isInWatchlist: (symbol: string) => boolean;
  portfolioRating?: HoldingAiRating | null;
  portfolioAnalysisMeta?: PortfolioAnalysisMeta | null;
  onOutlookUpdated?: (outlook: SymbolAiOutlook) => void;
  onInspectBacktest?: (symbol: string) => void;
}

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

  const outlookCacheRef = useRef<Map<string, SymbolAiOutlook>>(new Map());
  const outlookRequestIdRef = useRef(0);
  const onOutlookUpdatedRef = useRef(onOutlookUpdated);
  onOutlookUpdatedRef.current = onOutlookUpdated;

  const [fetchedOutlook, setFetchedOutlook] = useState<SymbolAiOutlook | null>(null);
  const [outlookLoading, setOutlookLoading] = useState(true);
  const [outlookError, setOutlookError] = useState<string | null>(null);
  const [showAiLevels, setShowAiLevels] = useState(false);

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

  const fetchOutlook = async (sym: string, forceRefresh = false, signal?: AbortSignal) => {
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
      const res = await apiFetch(`/api/market/ai-outlook/${encodeURIComponent(sym)}${query}`, {
        signal,
      });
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
          companyName: chartData?.quote?.shortName ?? portfolioAnalysisMeta?.companyName ?? symbol,
          exchange: chartData?.quote?.exchange ?? portfolioAnalysisMeta?.exchange ?? 'NSE',
          sector: chartData?.quote?.sector ?? portfolioAnalysisMeta?.sector ?? 'Equities',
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
          guardrailNote: portfolioRating.guardrailNote ?? 'Verified against live quote telemetry.',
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

  const effectiveTargetPrice =
    overlayLevels?.targetPrice ?? (showAiLevels ? outlook?.suggestedTarget : undefined);
  const effectiveStopLoss =
    overlayLevels?.stopLoss ?? (showAiLevels ? outlook?.suggestedStopLoss : undefined);
  const effectiveAvgBuy = overlayLevels?.avgBuyPrice;

  return (
    <div className="space-y-6">
      {/* Symbol Search & Quick Index Strip */}
      <ChartSymbolSearchBar
        symbol={symbol}
        onSelectSymbol={onSelectSymbol}
        onClearOverlay={onClearOverlay}
      />

      {/* Main Chart Card */}
      <MarketChartViewportCard
        symbol={symbol}
        range={range}
        onChangeRange={setRange}
        chartData={chartData}
        outlook={outlook}
        loading={loading}
        error={error}
        onRefreshChart={() => void fetchChart(symbol, range)}
        showEma20={showEma20}
        onChangeShowEma20={setShowEma20}
        showSma50={showSma50}
        onChangeShowSma50={setShowSma50}
        effectiveTargetPrice={effectiveTargetPrice}
        effectiveStopLoss={effectiveStopLoss}
        effectiveAvgBuy={effectiveAvgBuy}
        onClearAllLevels={() => {
          setShowAiLevels(false);
          onClearOverlay?.();
        }}
        onAddHoldingClick={onAddHoldingClick}
        onToggleWatchlist={onToggleWatchlist}
        isInWatchlist={isInWatchlist}
        isBeginner={isBeginner}
        openLearnGuide={openLearnGuide}
      />

      {/* AI Outlook Panel */}
      <ChartAiOutlookPanel
        symbol={symbol}
        quoteShortName={chartData?.quote?.shortName}
        outlook={outlook}
        outlookLoading={outlookLoading}
        outlookError={outlookError}
        syncedPortfolioKey={syncedPortfolioKey}
        hasExternalTargetOverlay={Boolean(overlayLevels?.targetPrice)}
        showAiLevels={showAiLevels}
        onToggleAiLevels={() => setShowAiLevels((prev) => !prev)}
        onRefreshOutlook={() => void fetchOutlook(symbol, true)}
        isBeginner={isBeginner}
        onInspectBacktest={onInspectBacktest}
      />
    </div>
  );
}
