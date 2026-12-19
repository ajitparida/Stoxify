import {
  LayoutGrid,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Table2,
} from 'lucide-react';
import type { ScreenerPreset } from '../../types/market';
import { TermExplainer } from '../TermExplainer';

export const SCREENER_PRESETS: Array<{ key: ScreenerPreset; label: string; hint: string }> = [
  { key: 'all', label: 'All NSE/BSE', hint: 'Full tracked liquid universe' },
  { key: 'golden_crossover', label: 'Golden Crossover', hint: '50-DMA > 200-DMA & Price > 50-DMA' },
  { key: 'volume_shockers', label: 'Volume Shockers', hint: 'Volume >= 1.3x 20-Day Average' },
  { key: 'multibagger_value', label: 'Multibagger Value', hint: 'ROCE >= 20% & Debt/Eq <= 0.5' },
  { key: 'oversold_rebound', label: 'Oversold RSI < 40', hint: 'Potential mean-reversion setups' },
  { key: 'top_gainers', label: 'Today Gainers', hint: 'Positive daily momentum leaders' },
];

interface ScreenerFilterBarProps {
  isBeginner: boolean;
  loading: boolean;
  preset: ScreenerPreset;
  setPreset: (preset: ScreenerPreset) => void;
  searchText: string;
  setSearchText: (val: string) => void;
  showFilters: boolean;
  setShowFilters: (fn: (prev: boolean) => boolean) => void;
  activeAdvancedFilterCount: number;
  viewMode: 'cards' | 'table';
  setViewMode: (mode: 'cards' | 'table') => void;
  filteredCount: number;
  totalCount: number;
  sectors: string[];
  capOptions: string[];
  sectorFilter: string;
  setSectorFilter: (v: string) => void;
  capFilter: string;
  setCapFilter: (v: string) => void;
  rsiFilter: 'All' | 'oversold' | 'neutral' | 'overbought';
  setRsiFilter: (v: 'All' | 'oversold' | 'neutral' | 'overbought') => void;
  peFilter: 'All' | 'value' | 'moderate' | 'premium';
  setPeFilter: (v: 'All' | 'value' | 'moderate' | 'premium') => void;
  confidenceFilter: 'All' | 'high' | 'medium' | 'low';
  setConfidenceFilter: (v: 'All' | 'high' | 'medium' | 'low') => void;
  trendFilter: 'All' | 'above_200' | 'below_200' | 'above_50';
  setTrendFilter: (v: 'All' | 'above_200' | 'below_200' | 'above_50') => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  onRefreshUniverse: () => void;
  onOpenVisualGuide: () => void;
}

export function ScreenerFilterBar({
  isBeginner,
  loading,
  preset,
  setPreset,
  searchText,
  setSearchText,
  showFilters,
  setShowFilters,
  activeAdvancedFilterCount,
  viewMode,
  setViewMode,
  filteredCount,
  totalCount,
  sectors,
  capOptions,
  sectorFilter,
  setSectorFilter,
  capFilter,
  setCapFilter,
  rsiFilter,
  setRsiFilter,
  peFilter,
  setPeFilter,
  confidenceFilter,
  setConfidenceFilter,
  trendFilter,
  setTrendFilter,
  hasActiveFilters,
  onResetFilters,
  onRefreshUniverse,
  onOpenVisualGuide,
}: ScreenerFilterBarProps) {
  const activePresetHint = SCREENER_PRESETS.find((p) => p.key === preset)?.hint || '';

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {isBeginner ? 'Stock Finder & Smart Screener' : 'Stoxify Pro Stock Screener'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {activePresetHint} ·{' '}
            {isBeginner
              ? 'Hover any underlined term below to see what it means in plain English'
              : 'Live Yahoo Finance fundamentals & calibrated 4-pillar Confidence Score'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshUniverse}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Universe
        </button>
      </div>

      {isBeginner && (
        <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <strong className="text-slate-900">Quick Beginner Tip:</strong>
            <span>Look for high</span>
            <TermExplainer term="confidence" />
            <span>(70%+), healthy</span>
            <TermExplainer term="rsi_14" />
            <span>(45–65),</span>
            <TermExplainer term="sma_200" customBeginnerLabel="Above 200D Trend" />
            <span>, and strong</span>
            <TermExplainer term="roce" />
            <span>(15%+).</span>
          </div>
          <button
            type="button"
            onClick={onOpenVisualGuide}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            Open Visual Guide →
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
        {SCREENER_PRESETS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setPreset(item.key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              preset === item.key
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search ticker or company..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              showFilters || activeAdvancedFilterCount > 0
                ? 'bg-blue-50 border-blue-200 text-blue-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>
              Filters{activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ''}
            </span>
          </button>

          <div
            className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg"
            role="group"
            aria-label="Screener layout"
          >
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'cards'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Table
            </button>
          </div>

          <div className="text-xs text-slate-500 font-mono-tabular whitespace-nowrap">
            {filteredCount}/{totalCount}
          </div>
        </div>
      </div>

      {/* Collapsible Advanced Filters Tray */}
      {showFilters && (
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            aria-label="Filter by sector"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            {sectors.map((sec) => (
              <option key={sec} value={sec}>
                Sector: {sec}
              </option>
            ))}
          </select>

          <select
            value={capFilter}
            onChange={(e) => setCapFilter(e.target.value)}
            aria-label="Filter by market cap"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            {capOptions.map((cap) => (
              <option key={cap} value={cap}>
                Cap: {cap}
              </option>
            ))}
          </select>

          <select
            value={rsiFilter}
            onChange={(e) =>
              setRsiFilter(e.target.value as 'All' | 'oversold' | 'neutral' | 'overbought')
            }
            aria-label="Filter by RSI zone"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="All">RSI: All</option>
            <option value="oversold">Oversold (&lt; 40)</option>
            <option value="neutral">Neutral (40–70)</option>
            <option value="overbought">Overbought (&gt; 70)</option>
          </select>

          <select
            value={peFilter}
            onChange={(e) =>
              setPeFilter(e.target.value as 'All' | 'value' | 'moderate' | 'premium')
            }
            aria-label="Filter by P/E valuation"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="All">P/E: All</option>
            <option value="value">Value (&le; 22x)</option>
            <option value="moderate">Moderate (22–40x)</option>
            <option value="premium">Premium (&gt; 40x)</option>
          </select>

          <select
            value={confidenceFilter}
            onChange={(e) =>
              setConfidenceFilter(e.target.value as 'All' | 'high' | 'medium' | 'low')
            }
            aria-label="Filter by confidence score tier"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="All">Confidence: All</option>
            <option value="high">High (&ge; 70%)</option>
            <option value="medium">Medium (55–70%)</option>
            <option value="low">Low (&lt; 55%)</option>
          </select>

          <select
            value={trendFilter}
            onChange={(e) =>
              setTrendFilter(e.target.value as 'All' | 'above_200' | 'below_200' | 'above_50')
            }
            aria-label="Filter by DMA trend"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="All">Trend: All</option>
            <option value="above_200">Above 200-DMA</option>
            <option value="below_200">Below 200-DMA</option>
            <option value="above_50">Above 50-DMA</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg ml-auto whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" /> Reset Filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
