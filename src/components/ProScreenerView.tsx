import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type {
  Exchange,
  MarketQuote,
  PatternDiscoveryResponse,
  PatternId,
  ScreenerPreset,
} from '../types/market';
import { PatternDiscoveryHub } from './PatternDiscoveryHub';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import { apiFetch, readApiError } from '../utils/apiClient';
import { ScreenerFilterBar } from './screener/ScreenerFilterBar';
import { ScreenerCardsGrid } from './screener/ScreenerCardsGrid';
import {
  ScreenerResultsTable,
  type ScreenerSortField,
} from './screener/ScreenerResultsTable';

interface ProScreenerViewProps {
  onInspectChart: (symbol: string) => void;
  onToggleWatchlist: (symbol: string, name: string, exchange: Exchange, sector: string) => void;
  isInWatchlist: (symbol: string) => boolean;
}

export function ProScreenerView({
  onInspectChart,
  onToggleWatchlist,
  isInWatchlist,
}: ProScreenerViewProps) {
  const { isBeginner, openLearnGuide } = useExperienceMode();
  const [stocks, setStocks] = useState<MarketQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [patternHub, setPatternHub] = useState<PatternDiscoveryResponse | null>(null);
  const [patternsLoading, setPatternsLoading] = useState(true);
  const [activePatternId, setActivePatternId] = useState<PatternId | null>(null);
  const [expandedSymbol, setExpandedSymbol] = useState<string | null>(null);

  const [preset, setPreset] = useState<ScreenerPreset>('all');
  const [searchText, setSearchText] = useState('');
  const [sectorFilter, setSectorFilter] = useState('All');
  const [capFilter, setCapFilter] = useState('All');
  const [rsiFilter, setRsiFilter] = useState<'All' | 'oversold' | 'neutral' | 'overbought'>('All');
  const [peFilter, setPeFilter] = useState<'All' | 'value' | 'moderate' | 'premium'>('All');
  const [confidenceFilter, setConfidenceFilter] = useState<'All' | 'high' | 'medium' | 'low'>('All');
  const [trendFilter, setTrendFilter] = useState<'All' | 'above_200' | 'below_200' | 'above_50'>('All');
  const [sortField, setSortField] = useState<ScreenerSortField>('confidence');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>(() => {
    try {
      return window.localStorage.getItem('stoxify_screener_view_mode') === 'table'
        ? 'table'
        : 'cards';
    } catch {
      return 'cards';
    }
  });
  const [showFilters, setShowFilters] = useState(false);
  const [showPatternHub, setShowPatternHub] = useState(false);
  const [visibleCards, setVisibleCards] = useState(12);

  useEffect(() => {
    try {
      window.localStorage.setItem('stoxify_screener_view_mode', viewMode);
    } catch {
      // ignore
    }
  }, [viewMode]);

  const activeAdvancedFilterCount =
    (sectorFilter !== 'All' ? 1 : 0) +
    (capFilter !== 'All' ? 1 : 0) +
    (rsiFilter !== 'All' ? 1 : 0) +
    (peFilter !== 'All' ? 1 : 0) +
    (confidenceFilter !== 'All' ? 1 : 0) +
    (trendFilter !== 'All' ? 1 : 0);

  const fetchScreener = async (forceRefreshPatterns = false) => {
    setLoading(true);
    setPatternsLoading(true);
    setError(null);
    try {
      const [screenerRes, patternsRes] = await Promise.all([
        apiFetch('/api/market/screener'),
        apiFetch(`/api/market/patterns${forceRefreshPatterns ? '?refresh=1' : ''}`),
      ]);
      if (!screenerRes.ok) {
        throw new Error(await readApiError(screenerRes, 'Failed to load live NSE/BSE screener universe.'));
      }
      const data = (await screenerRes.json()) as { stocks: MarketQuote[] };
      setStocks(data.stocks || []);

      if (patternsRes.ok) {
        const patData = (await patternsRes.json()) as PatternDiscoveryResponse;
        setPatternHub(patData);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch screener data.');
    } finally {
      setLoading(false);
      setPatternsLoading(false);
    }
  };

  useEffect(() => {
    void fetchScreener(false);
  }, []);

  const sectors = useMemo(() => {
    const set = new Set(stocks.map((s) => s.sector));
    return ['All', ...Array.from(set).sort()];
  }, [stocks]);

  const capOptions = useMemo(() => {
    const set = new Set(stocks.map((s) => s.capCategory).filter(Boolean));
    return ['All', ...Array.from(set)];
  }, [stocks]);

  const hasActiveFilters =
    preset !== 'all' ||
    activePatternId !== null ||
    searchText.trim() !== '' ||
    sectorFilter !== 'All' ||
    capFilter !== 'All' ||
    rsiFilter !== 'All' ||
    peFilter !== 'All' ||
    confidenceFilter !== 'All' ||
    trendFilter !== 'All';

  const resetFilters = () => {
    setPreset('all');
    setActivePatternId(null);
    setSearchText('');
    setSectorFilter('All');
    setCapFilter('All');
    setRsiFilter('All');
    setPeFilter('All');
    setConfidenceFilter('All');
    setTrendFilter('All');
  };

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();

    return stocks
      .filter((s) => {
        if (q && !s.ticker.toLowerCase().includes(q) && !s.shortName.toLowerCase().includes(q)) {
          return false;
        }
        if (sectorFilter !== 'All' && s.sector !== sectorFilter) return false;
        if (capFilter !== 'All' && s.capCategory !== capFilter) return false;
        if (
          activePatternId &&
          !(s.confidence?.matchedPatterns ?? []).includes(activePatternId)
        ) {
          return false;
        }

        if (rsiFilter !== 'All') {
          if (s.rsi14 === null) return false;
          if (rsiFilter === 'oversold' && s.rsi14 >= 40) return false;
          if (rsiFilter === 'neutral' && (s.rsi14 < 40 || s.rsi14 > 70)) return false;
          if (rsiFilter === 'overbought' && s.rsi14 <= 70) return false;
        }

        if (peFilter !== 'All') {
          if (s.peRatio === null || s.peRatio <= 0) return false;
          if (peFilter === 'value' && s.peRatio > 22) return false;
          if (peFilter === 'moderate' && (s.peRatio <= 22 || s.peRatio > 40)) return false;
          if (peFilter === 'premium' && s.peRatio <= 40) return false;
        }

        if (confidenceFilter !== 'All') {
          const score = s.confidence?.overallScore ?? null;
          if (score === null) return false;
          if (confidenceFilter === 'high' && score < 70) return false;
          if (confidenceFilter === 'medium' && (score < 55 || score >= 70)) return false;
          if (confidenceFilter === 'low' && score >= 55) return false;
        }

        if (trendFilter !== 'All') {
          if (trendFilter === 'above_200' && (!s.sma200 || s.price < s.sma200)) return false;
          if (trendFilter === 'below_200' && (!s.sma200 || s.price >= s.sma200)) return false;
          if (trendFilter === 'above_50' && (!s.sma50 || s.price < s.sma50)) return false;
        }

        switch (preset) {
          case 'golden_crossover':
            return Boolean(s.sma50 && s.sma200 && s.sma50 > s.sma200 && s.price >= s.sma50);
          case 'volume_shockers':
            return s.volumeRatio >= 1.3;
          case 'multibagger_value':
            return (s.roce ?? 0) >= 20 && (s.debtToEquity === null || s.debtToEquity <= 0.5);
          case 'oversold_rebound':
            return s.rsi14 !== null && s.rsi14 < 40;
          case 'top_gainers':
            return s.changePercent > 0;
          default:
            return true;
        }
      })
      .sort((a, b) => {
        if (sortField === 'ticker') {
          const cmp = a.ticker.localeCompare(b.ticker);
          return sortDir === 'asc' ? cmp : -cmp;
        }
        if (sortField === 'confidence') {
          const av = a.confidence?.overallScore ?? -1;
          const bv = b.confidence?.overallScore ?? -1;
          return sortDir === 'asc' ? av - bv : bv - av;
        }
        const av = a[sortField];
        const bv = b[sortField];
        if (av === null && bv === null) return 0;
        if (av === null) return 1;
        if (bv === null) return -1;
        return sortDir === 'asc' ? Number(av) - Number(bv) : Number(bv) - Number(av);
      });
  }, [
    stocks,
    searchText,
    sectorFilter,
    capFilter,
    activePatternId,
    rsiFilter,
    peFilter,
    confidenceFilter,
    trendFilter,
    preset,
    sortField,
    sortDir,
  ]);

  const toggleSort = (field: ScreenerSortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'ticker' ? 'asc' : 'desc');
    }
  };

  return (
    <div className="space-y-5">
      {/* Collapsible 6-Pattern Discovery Hub */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            <span className="font-semibold text-slate-900">
              {isBeginner ? 'Chart Pattern Scanner' : 'Walk-Forward Chart Patterns (24M)'}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-500">
              {activePatternId
                ? 'Active pattern filter applied below'
                : '6 tested breakout & pullback patterns across NSE leaders'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activePatternId && (
              <button
                type="button"
                onClick={() => setActivePatternId(null)}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
              >
                Clear Pattern
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowPatternHub((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <span>{showPatternHub ? 'Hide Patterns' : 'Explore Patterns'}</span>
              {showPatternHub ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
        {(showPatternHub || activePatternId !== null) && (
          <div className="p-4 border-t border-slate-100 bg-slate-50/40">
            <PatternDiscoveryHub
              data={patternHub}
              loading={patternsLoading}
              activePatternId={activePatternId}
              onSelectPatternFilter={setActivePatternId}
              onInspectChart={onInspectChart}
              onToggleWatchlist={onToggleWatchlist}
              isInWatchlist={isInWatchlist}
            />
          </div>
        )}
      </div>

      {/* Preset & Filter Bar */}
      <ScreenerFilterBar
        isBeginner={isBeginner}
        loading={loading}
        preset={preset}
        setPreset={setPreset}
        searchText={searchText}
        setSearchText={setSearchText}
        showFilters={showFilters}
        setShowFilters={setShowFilters}
        activeAdvancedFilterCount={activeAdvancedFilterCount}
        viewMode={viewMode}
        setViewMode={setViewMode}
        filteredCount={filtered.length}
        totalCount={stocks.length}
        sectors={sectors}
        capOptions={capOptions}
        sectorFilter={sectorFilter}
        setSectorFilter={setSectorFilter}
        capFilter={capFilter}
        setCapFilter={setCapFilter}
        rsiFilter={rsiFilter}
        setRsiFilter={setRsiFilter}
        peFilter={peFilter}
        setPeFilter={setPeFilter}
        confidenceFilter={confidenceFilter}
        setConfidenceFilter={setConfidenceFilter}
        trendFilter={trendFilter}
        setTrendFilter={setTrendFilter}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
        onRefreshUniverse={() => void fetchScreener(true)}
        onOpenVisualGuide={() => openLearnGuide('chart_fundamentals')}
      />

      {/* Results: Cards or Full Table */}
      {viewMode === 'cards' ? (
        <ScreenerCardsGrid
          stocksCount={stocks.length}
          filtered={filtered}
          visibleCards={visibleCards}
          onShowMore={() => setVisibleCards((n) => n + 12)}
          loading={loading}
          error={error}
          isBeginner={isBeginner}
          onResetFilters={resetFilters}
          onInspectChart={onInspectChart}
          onToggleWatchlist={onToggleWatchlist}
          isInWatchlist={isInWatchlist}
        />
      ) : (
        <ScreenerResultsTable
          stocksCount={stocks.length}
          filtered={filtered}
          loading={loading}
          error={error}
          isBeginner={isBeginner}
          sortField={sortField}
          sortDir={sortDir}
          onToggleSort={toggleSort}
          expandedSymbol={expandedSymbol}
          onToggleExpand={(sym) => setExpandedSymbol((prev) => (prev === sym ? null : sym))}
          onResetFilters={resetFilters}
          onInspectChart={onInspectChart}
          onToggleWatchlist={onToggleWatchlist}
          isInWatchlist={isInWatchlist}
        />
      )}
    </div>
  );
}
