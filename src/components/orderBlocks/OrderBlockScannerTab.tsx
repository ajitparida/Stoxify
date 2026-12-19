import {
  ArrowDownRight,
  ArrowUpRight,
  Bookmark,
  CandlestickChart,
  LayoutGrid,
  Radar,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
} from 'lucide-react';
import type { ObScanCandidate } from '../../types/market';
import { formatPercent } from '../../utils/portfolioAnalytics';
import { plainStructureLabel, type LearnChapterId } from '../../utils/beginnerIntelligence';
import { TermExplainer } from '../TermExplainer';
import { BuySellSetupCard } from '../BuySellSetupCard';
import type {
  BoardQuickFilter,
  BoardSortKey,
  BookmarkCandidateInput,
} from './orderBlockHelpers';
import { OrderBlockXrayPanel, type XraySectorColumn } from './OrderBlockXrayPanel';

interface OrderBlockScannerTabProps {
  scannerViewMode: 'cards' | 'table';
  onSetScannerViewMode: (mode: 'cards' | 'table') => void;
  cardSideFilter: 'all' | 'bullish' | 'bearish';
  onSetCardSideFilter: (side: 'all' | 'bullish' | 'bearish') => void;
  visibleCardCount: number;
  onResetVisibleCardCount: () => void;
  onShowMoreCards: () => void;
  boardSearch: string;
  onSetBoardSearch: (q: string) => void;
  showAdvancedFilters: boolean;
  onToggleAdvancedFilters: () => void;
  activeAdvancedFilterCount: number;
  boardQuickFilter: BoardQuickFilter;
  onSetBoardQuickFilter: (f: BoardQuickFilter) => void;
  sectorFilter: string;
  onSetSectorFilter: (updater: string | ((prev: string) => string)) => void;
  availableSectors: string[];
  boardSort: BoardSortKey;
  onSetBoardSort: (sort: BoardSortKey) => void;
  onResetAdvancedFilters: () => void;
  onResetAllFilters: () => void;
  onResetScopeAndSector: () => void;
  showXrayMap: boolean;
  onToggleXrayMap: () => void;
  xrayColumns: XraySectorColumn[];
  xrayMaxAbsMove: number;
  hoveredDot: ObScanCandidate | null;
  onSetHoveredDot: (candidate: ObScanCandidate | null) => void;
  isDarkSurface: boolean;
  onToggleSurface: () => void;
  scanLoading: boolean;
  hasScanData: boolean;
  filteredBullBoard: ObScanCandidate[];
  filteredBearBoard: ObScanCandidate[];
  unifiedCardCandidates: ObScanCandidate[];
  topBeginnerPicksCount: number;
  savedSymbolSet: Set<string>;
  busyActionKey: string | null;
  isBeginner: boolean;
  openLearnGuide: (chapter?: LearnChapterId) => void;
  onSchedulePrefetch: (symbol: string) => void;
  onOpenQuickChartPopup: (symbol: string, side: 'BULLISH' | 'BEARISH' | 'ALL') => void;
  onBookmarkCandidate: (item: BookmarkCandidateInput) => Promise<void>;
}

interface RankingBoardProps {
  title: string;
  side: 'BULLISH' | 'BEARISH';
  rows: ObScanCandidate[];
  isBeginner: boolean;
  busyActionKey: string | null;
  onSchedulePrefetch: (symbol: string) => void;
  onOpenQuickChartPopup: (symbol: string, side: 'BULLISH' | 'BEARISH' | 'ALL') => void;
  onBookmarkCandidate: (item: BookmarkCandidateInput) => Promise<void>;
}

function RankingBoard({
  title,
  side,
  rows,
  isBeginner,
  busyActionKey,
  onSchedulePrefetch,
  onOpenQuickChartPopup,
  onBookmarkCandidate,
}: RankingBoardProps) {
  const isBull = side === 'BULLISH';
  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isBull ? (
            <ArrowUpRight className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <ArrowDownRight className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <h3 className="text-sm font-semibold text-slate-900 truncate">{title}</h3>
        </div>
        <span className="text-xs font-mono-tabular text-slate-500 shrink-0">
          {rows.length} ranked
        </span>
      </div>

      <div className="overflow-x-auto max-h-[470px] overflow-y-auto">
        {rows.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-500">
            No {isBull ? 'bullish' : 'bearish'} Order Block setups match your active filters.
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50/90 border-b border-slate-200 sticky top-0 z-10">
              <tr className="text-[11px] font-medium text-slate-500">
                <th className="py-2 pl-4 pr-2">
                  {isBeginner ? 'Stock & Trend' : 'Stock & Structure'}
                </th>
                <th className="py-2 px-2 text-right">
                  {isBeginner ? 'Price / Today' : 'LTP / Move'}
                </th>
                <th className="py-2 px-2 text-right">
                  <TermExplainer term="ob_score" customProLabel="Quality" align="right" />
                </th>
                <th className="py-2 px-2 text-right">
                  <TermExplainer
                    term="ob_zone"
                    customBeginnerLabel="Action Zone"
                    customProLabel="Active OB Zone"
                    align="right"
                  />
                </th>
                <th className="py-2 pl-2 pr-4 text-right">Quick</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {rows.slice(0, 35).map((row) => {
                const ob = row.activeOrderBlock;
                const hasTrap =
                  row.liquidityTrap === 'BULL_TRAP_SWEEP' ||
                  row.liquidityTrap === 'BEAR_TRAP_SWEEP';
                return (
                  <tr
                    key={row.symbol}
                    onMouseEnter={() => onSchedulePrefetch(row.symbol)}
                    onClick={() => onOpenQuickChartPopup(row.symbol, side)}
                    className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                  >
                    <td className="py-2 pl-4 pr-2 align-middle">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-900">{row.ticker}</span>
                        {row.isPortfolioHolding && (
                          <span className="text-[10px] font-medium text-blue-700">· Held</span>
                        )}
                        {hasTrap && (
                          <span className="text-[10px] font-medium text-amber-700">
                            · {isBeginner ? 'Fakeout' : 'Trap'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[175px]">
                        {row.sector} · {plainStructureLabel(row.lastStructureBreak, isBeginner)}
                      </div>
                    </td>

                    <td className="py-2 px-2 text-right font-mono-tabular align-middle whitespace-nowrap">
                      <div className="font-medium text-slate-900">₹{row.ltp.toFixed(1)}</div>
                      <div
                        className={`text-[11px] font-medium ${
                          row.dayChangePct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatPercent(row.dayChangePct)}
                      </div>
                    </td>

                    <td className="py-2 px-2 text-right font-mono-tabular align-middle whitespace-nowrap">
                      <div
                        className={`font-semibold ${
                          row.institutionalScore >= 75
                            ? isBull
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                            : 'text-slate-800'
                        }`}
                      >
                        {row.institutionalScore}
                      </div>
                      {/* Subtle quality bar */}
                      <div className="w-12 h-1 bg-slate-100 rounded-full overflow-hidden ml-auto mt-1">
                        <div
                          className={`h-full ${isBull ? 'bg-emerald-500' : 'bg-rose-500'}`}
                          style={{ width: `${Math.min(100, row.institutionalScore)}%` }}
                        />
                      </div>
                    </td>

                    <td className="py-2 px-2 text-right font-mono-tabular align-middle whitespace-nowrap">
                      {ob ? (
                        <>
                          <div className="text-slate-900">
                            {ob.low.toFixed(1)}–{ob.high.toFixed(1)}
                          </div>
                          <div
                            className={`text-[10px] font-medium ${
                              row.inZoneNow
                                ? 'text-blue-700 font-semibold'
                                : row.distanceToZonePct !== null && row.distanceToZonePct <= 1.5
                                  ? 'text-emerald-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {row.inZoneNow
                              ? 'In Zone Now'
                              : row.distanceToZonePct !== null
                                ? `${row.distanceToZonePct.toFixed(2)}% away`
                                : ob.status}
                          </div>
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td
                      className="py-2 pl-2 pr-4 text-right align-middle whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-0.5">
                        <button
                          type="button"
                          title="Quick SMC Chart Popup"
                          onClick={() => onOpenQuickChartPopup(row.symbol, side)}
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                        >
                          <CandlestickChart className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Bookmark Order Block Setup"
                          disabled={busyActionKey === `bm_${row.symbol}`}
                          onClick={() => void onBookmarkCandidate(row)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors disabled:opacity-40"
                        >
                          <Bookmark className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function OrderBlockScannerTab({
  scannerViewMode,
  onSetScannerViewMode,
  cardSideFilter,
  onSetCardSideFilter,
  visibleCardCount,
  onResetVisibleCardCount,
  onShowMoreCards,
  boardSearch,
  onSetBoardSearch,
  showAdvancedFilters,
  onToggleAdvancedFilters,
  activeAdvancedFilterCount,
  boardQuickFilter,
  onSetBoardQuickFilter,
  sectorFilter,
  onSetSectorFilter,
  availableSectors,
  boardSort,
  onSetBoardSort,
  onResetAdvancedFilters,
  onResetAllFilters,
  onResetScopeAndSector,
  showXrayMap,
  onToggleXrayMap,
  xrayColumns,
  xrayMaxAbsMove,
  hoveredDot,
  onSetHoveredDot,
  isDarkSurface,
  onToggleSurface,
  scanLoading,
  hasScanData,
  filteredBullBoard,
  filteredBearBoard,
  unifiedCardCandidates,
  topBeginnerPicksCount,
  savedSymbolSet,
  busyActionKey,
  isBeginner,
  openLearnGuide,
  onSchedulePrefetch,
  onOpenQuickChartPopup,
  onBookmarkCandidate,
}: OrderBlockScannerTabProps) {
  return (
    <div className="space-y-4">
      {/* Calm Unified Filter, View Switcher & X-Ray Toggle Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          {/* Left: Side Tabs + Search */}
          <div className="flex flex-wrap items-center gap-2.5">
            {scannerViewMode === 'cards' && (
              <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    {
                      key: 'all',
                      label: `All (${filteredBullBoard.length + filteredBearBoard.length})`,
                    },
                    { key: 'bullish', label: `Buy (${filteredBullBoard.length})` },
                    { key: 'bearish', label: `Sell (${filteredBearBoard.length})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      onSetCardSideFilter(opt.key);
                      onResetVisibleCardCount();
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      cardSideFilter === opt.key
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={boardSearch}
                onChange={(e) => onSetBoardSearch(e.target.value)}
                placeholder="Search ticker or sector..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Right: Collapsible Filters, X-Ray Map Toggle, Cards|Table Switcher */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleAdvancedFilters}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                showAdvancedFilters || activeAdvancedFilterCount > 0
                  ? 'bg-blue-50 border-blue-200 text-blue-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                Filters{activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleXrayMap}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                showXrayMap
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Radar className="w-3.5 h-3.5" />
              <span>{showXrayMap ? 'Hide X-Ray' : 'Market X-Ray'}</span>
            </button>

            <div
              className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg"
              role="group"
              aria-label="Setup layout"
            >
              <button
                type="button"
                onClick={() => onSetScannerViewMode('cards')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  scannerViewMode === 'cards'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => onSetScannerViewMode('table')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  scannerViewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Table
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible Advanced Filters Tray */}
        {showAdvancedFilters && (
          <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(
                [
                  { key: 'all', label: 'All Triggers' },
                  { key: 'in_zone', label: isBeginner ? 'Inside Zone' : 'In OB Zone' },
                  { key: 'near_zone', label: isBeginner ? 'Close ≤1.5%' : 'Near ≤1.5%' },
                  { key: 'trap', label: isBeginner ? 'Fakeout Trap' : 'Liquidity Trap' },
                  { key: 'bos', label: isBeginner ? 'Trend Break' : 'BOS / CHoCH' },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => onSetBoardQuickFilter(f.key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    boardQuickFilter === f.key
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <select
              value={sectorFilter}
              onChange={(e) => onSetSectorFilter(e.target.value)}
              aria-label="Filter sector"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              {availableSectors.map((sec) => (
                <option key={sec} value={sec}>
                  {sec === 'All' ? 'All Sectors' : sec}
                </option>
              ))}
            </select>

            <select
              value={boardSort}
              onChange={(e) => onSetBoardSort(e.target.value as BoardSortKey)}
              aria-label="Sort setups"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="score">
                {isBeginner ? 'Sort: Setup Clarity' : 'Sort: OB Quality'}
              </option>
              <option value="move">
                {isBeginner ? "Sort: Today's Move %" : 'Sort: Session Move %'}
              </option>
              <option value="distance">
                {isBeginner ? 'Sort: Closest to Zone' : 'Sort: Nearest OB Zone'}
              </option>
            </select>

            {activeAdvancedFilterCount > 0 && (
              <button
                type="button"
                onClick={onResetAdvancedFilters}
                className="text-xs font-medium text-blue-700 hover:underline ml-auto whitespace-nowrap shrink-0"
              >
                Reset Filters
              </button>
            )}
          </div>
        )}
      </div>

      {/* Optional Collapsible Market X-Ray Sector Dot Matrix */}
      {showXrayMap && (
        <OrderBlockXrayPanel
          xrayColumns={xrayColumns}
          xrayMaxAbsMove={xrayMaxAbsMove}
          hoveredDot={hoveredDot}
          onSetHoveredDot={onSetHoveredDot}
          isDarkSurface={isDarkSurface}
          onToggleSurface={onToggleSurface}
          isBeginner={isBeginner}
          sectorFilter={sectorFilter}
          onSetSectorFilter={onSetSectorFilter}
          availableSectors={availableSectors}
          scanLoading={scanLoading}
          hasScanData={hasScanData}
          onResetScopeAndSector={onResetScopeAndSector}
          onSchedulePrefetch={onSchedulePrefetch}
          onOpenQuickChartPopup={onOpenQuickChartPopup}
        />
      )}

      {/* DEFAULT VIEW: SIMPLE BUY / SELL SETUP CARDS */}
      {scannerViewMode === 'cards' ? (
        scanLoading && !hasScanData ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="bg-white border border-slate-200 rounded-xl p-4 h-52 animate-pulse space-y-3"
              >
                <div className="flex justify-between">
                  <div className="h-4 w-28 bg-slate-100 rounded" />
                  <div className="h-4 w-16 bg-slate-100 rounded" />
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full" />
                <div className="h-8 bg-slate-100 rounded" />
                <div className="grid grid-cols-4 gap-2 pt-2">
                  <div className="h-8 bg-slate-100 rounded" />
                  <div className="h-8 bg-slate-100 rounded" />
                  <div className="h-8 bg-slate-100 rounded" />
                  <div className="h-8 bg-slate-100 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : unifiedCardCandidates.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl py-12 px-5 text-center space-y-2.5">
            <div className="text-sm font-semibold text-slate-900">
              No Buy or Sell setups match your current filters
            </div>
            <p className="text-xs text-slate-500">
              Try clearing your search, switching back to All F&amp;O, or resetting advanced
              filters.
            </p>
            <button
              type="button"
              onClick={onResetAllFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0"
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {unifiedCardCandidates.slice(0, visibleCardCount).map((candidate) => (
                <BuySellSetupCard
                  key={candidate.symbol}
                  candidate={candidate}
                  isBeginner={isBeginner}
                  isBookmarked={savedSymbolSet.has(candidate.symbol.toUpperCase())}
                  bookmarkBusy={busyActionKey === `bm_${candidate.symbol}`}
                  onHoverPrefetch={onSchedulePrefetch}
                  onInspect={(c) =>
                    onOpenQuickChartPopup(c.symbol, c.bias === 'BEARISH' ? 'BEARISH' : 'BULLISH')
                  }
                  onBookmark={(c) => void onBookmarkCandidate(c)}
                />
              ))}
            </div>

            {unifiedCardCandidates.length > visibleCardCount && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={onShowMoreCards}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Show More Setups ({unifiedCardCandidates.length - visibleCardCount} remaining)
                </button>
              </div>
            )}
          </div>
        )
      ) : (
        /* PRO / FULL TABLE VIEW: DUAL BULLISH & BEARISH RANKING BOARDS */
        <div className="space-y-4">
          {isBeginner && topBeginnerPicksCount > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-700">
                <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  Prefer a calmer layout? Switch back to{' '}
                  <strong className="text-slate-900">Cards</strong> view above for clear Buy/Sell
                  cards.
                </span>
              </div>
              <button
                type="button"
                onClick={() => openLearnGuide('order_blocks')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
              >
                Open Learn Guide →
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <RankingBoard
              title={isBeginner ? 'Top Buy Zones' : 'Bullish Order Block Leaders'}
              side="BULLISH"
              rows={filteredBullBoard}
              isBeginner={isBeginner}
              busyActionKey={busyActionKey}
              onSchedulePrefetch={onSchedulePrefetch}
              onOpenQuickChartPopup={onOpenQuickChartPopup}
              onBookmarkCandidate={onBookmarkCandidate}
            />
            <RankingBoard
              title={isBeginner ? 'Top Sell Zones' : 'Bearish Order Block Leaders'}
              side="BEARISH"
              rows={filteredBearBoard}
              isBeginner={isBeginner}
              busyActionKey={busyActionKey}
              onSchedulePrefetch={onSchedulePrefetch}
              onOpenQuickChartPopup={onOpenQuickChartPopup}
              onBookmarkCandidate={onBookmarkCandidate}
            />
          </div>
        </div>
      )}
    </div>
  );
}
