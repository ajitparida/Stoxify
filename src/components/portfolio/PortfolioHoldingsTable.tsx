import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Eye,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import type { EnrichedHolding, HoldingAiRating, HoldingRecord } from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';
import { SortableTh } from '../SortableTh';

type EquitySortKey =
  | 'symbol'
  | 'quantity'
  | 'avgBuyPrice'
  | 'livePrice'
  | 'currentValue'
  | 'totalPnl'
  | 'dayGainPercent'
  | 'dividendYield'
  | 'healthStatus';

const HEALTH_RANK: Record<EnrichedHolding['healthStatus'], number> = {
  Healthy: 3,
  Watch: 2,
  'Dead Stock': 1,
};

interface PortfolioHoldingsTableProps {
  holdings: EnrichedHolding[];
  loadingQuotes: boolean;
  aiRatings: HoldingAiRating[];
  busyAction: boolean;
  onAddHolding: () => void;
  onUploadScreenshot: () => void;
  onEditHolding: (holding: HoldingRecord) => void;
  onDeleteHolding: (holdingId: string) => void;
  onInspectChart: (symbol: string, avgBuyPrice?: number) => void;
  onRunAiAudit: () => void;
  onPreloadDemo: () => void;
  onClearAll: () => void;
}

export function PortfolioHoldingsTable({
  holdings,
  loadingQuotes,
  aiRatings,
  busyAction,
  onAddHolding,
  onUploadScreenshot,
  onEditHolding,
  onDeleteHolding,
  onInspectChart,
  onRunAiAudit,
  onPreloadDemo,
  onClearAll,
}: PortfolioHoldingsTableProps) {
  const [filterText, setFilterText] = useState('');
  const [healthFilter, setHealthFilter] = useState<'All' | 'Healthy' | 'Watch' | 'Dead Stock'>('All');
  const [sectorFilter, setSectorFilter] = useState<string>('All');
  const [exchangeFilter, setExchangeFilter] = useState<'All' | 'NSE' | 'BSE'>('All');
  const [pnlFilter, setPnlFilter] = useState<'All' | 'gainers' | 'losers'>('All');
  const [dayMoveFilter, setDayMoveFilter] = useState<'All' | 'up' | 'down'>('All');
  const [dividendFilter, setDividendFilter] = useState<'All' | 'payers' | 'non_payers'>('All');
  const [priceFeedFilter, setPriceFeedFilter] = useState<'All' | 'live' | 'fallback'>('All');
  const [aiVerdictFilter, setAiVerdictFilter] = useState<'All' | 'BUY' | 'HOLD' | 'EXIT'>('All');
  const [sortKey, setSortKey] = useState<EquitySortKey>('currentValue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [showFilters, setShowFilters] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const activeDropdownFilterCount =
    (sectorFilter !== 'All' ? 1 : 0) +
    (exchangeFilter !== 'All' ? 1 : 0) +
    (pnlFilter !== 'All' ? 1 : 0) +
    (dayMoveFilter !== 'All' ? 1 : 0) +
    (dividendFilter !== 'All' ? 1 : 0) +
    (priceFeedFilter !== 'All' ? 1 : 0) +
    (aiVerdictFilter !== 'All' ? 1 : 0);

  const aiRatingMap = useMemo(
    () => new Map(aiRatings.map((r) => [r.symbol.toUpperCase(), r])),
    [aiRatings]
  );

  const sectorOptions = useMemo(() => {
    const set = new Set(holdings.map((h) => h.sector).filter(Boolean));
    return ['All', ...Array.from(set).sort()];
  }, [holdings]);

  const hasActiveFilters =
    filterText.trim() !== '' ||
    healthFilter !== 'All' ||
    sectorFilter !== 'All' ||
    exchangeFilter !== 'All' ||
    pnlFilter !== 'All' ||
    dayMoveFilter !== 'All' ||
    dividendFilter !== 'All' ||
    priceFeedFilter !== 'All' ||
    aiVerdictFilter !== 'All';

  const resetFilters = () => {
    setFilterText('');
    setHealthFilter('All');
    setSectorFilter('All');
    setExchangeFilter('All');
    setPnlFilter('All');
    setDayMoveFilter('All');
    setDividendFilter('All');
    setPriceFeedFilter('All');
    setAiVerdictFilter('All');
  };

  const toggleSort = (key: EquitySortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'symbol' ? 'asc' : 'desc');
    }
  };

  const filteredHoldings = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const matched = holdings.filter((h) => {
      if (healthFilter !== 'All' && h.healthStatus !== healthFilter) return false;
      if (sectorFilter !== 'All' && h.sector !== sectorFilter) return false;
      if (exchangeFilter !== 'All' && h.exchange !== exchangeFilter) return false;
      if (pnlFilter === 'gainers' && h.totalPnl < 0) return false;
      if (pnlFilter === 'losers' && h.totalPnl >= 0) return false;
      if (dayMoveFilter === 'up' && h.dayGainPercent < 0) return false;
      if (dayMoveFilter === 'down' && h.dayGainPercent >= 0) return false;
      if (dividendFilter === 'payers' && h.dividendYield <= 0) return false;
      if (dividendFilter === 'non_payers' && h.dividendYield > 0) return false;
      if (priceFeedFilter === 'live' && !h.hasLiveQuote) return false;
      if (priceFeedFilter === 'fallback' && h.hasLiveQuote) return false;
      if (aiVerdictFilter !== 'All') {
        const rating = aiRatingMap.get(h.symbol.toUpperCase())?.rating;
        if (rating !== aiVerdictFilter) return false;
      }
      if (!q) return true;
      return (
        h.symbol.toLowerCase().includes(q) ||
        h.companyName.toLowerCase().includes(q) ||
        h.sector.toLowerCase().includes(q)
      );
    });

    return [...matched].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'symbol':
          cmp = a.symbol.localeCompare(b.symbol);
          break;
        case 'healthStatus':
          cmp = HEALTH_RANK[a.healthStatus] - HEALTH_RANK[b.healthStatus];
          break;
        default:
          cmp = Number(a[sortKey] ?? 0) - Number(b[sortKey] ?? 0);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    holdings,
    filterText,
    healthFilter,
    sectorFilter,
    exchangeFilter,
    pnlFilter,
    dayMoveFilter,
    dividendFilter,
    priceFeedFilter,
    aiVerdictFilter,
    aiRatingMap,
    sortKey,
    sortDir,
  ]);

  const handleExportCsv = () => {
    const headers = [
      'Symbol',
      'Company',
      'Exchange',
      'Sector',
      'Qty',
      'AvgBuyPrice',
      'LiveLTP',
      'InvestedValue',
      'CurrentValue',
      'UnrealizedPnL',
      'PnLPercent',
      'DividendYieldPercent',
      'ExpectedAnnualDividendINR',
      'HealthStatus',
    ];
    const csvRows = [
      headers.join(','),
      ...holdings.map((h) =>
        [
          h.symbol,
          `"${h.companyName.replace(/"/g, '""')}"`,
          h.exchange,
          `"${h.sector}"`,
          h.quantity,
          h.avgBuyPrice,
          h.livePrice,
          h.investedValue.toFixed(2),
          h.currentValue.toFixed(2),
          h.totalPnl.toFixed(2),
          h.totalPnlPercent.toFixed(2),
          h.dividendYield.toFixed(2),
          h.expectedAnnualDividend.toFixed(2),
          h.healthStatus,
        ].join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stoxify-holdings-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <div className="relative w-full sm:w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Search symbol, name, sector..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              {(['All', 'Healthy', 'Watch', 'Dead Stock'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setHealthFilter(status)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    healthFilter === status
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
            {holdings.length > 0 && (
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  showFilters || activeDropdownFilterCount > 0
                    ? 'bg-blue-50 border-blue-200 text-blue-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>
                  Filters{activeDropdownFilterCount > 0 ? ` (${activeDropdownFilterCount})` : ''}
                </span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onUploadScreenshot}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" /> Import CSV / Shot
            </button>
            <button
              type="button"
              onClick={onAddHolding}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Add Stock
            </button>

            {holdings.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  aria-label="More portfolio actions"
                  className="inline-flex items-center justify-center p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
                {moreMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setMoreMenuOpen(false)}
                    />
                    <div className="absolute right-0 mt-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-30 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onRunAiAudit();
                        }}
                        className="w-full px-3.5 py-2 text-left text-blue-800 hover:bg-blue-50 font-medium flex items-center gap-2"
                      >
                        AI Buy/Hold/Exit Audit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          handleExportCsv();
                        }}
                        className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                      >
                        <Download className="w-3.5 h-3.5" /> Export CSV
                      </button>
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onClearAll();
                        }}
                        className="w-full px-3.5 py-2 text-left text-red-700 hover:bg-red-50 flex items-center gap-2 disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Clear All Stocks
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {holdings.length > 0 && showFilters && (
          <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-slate-100">
            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              aria-label="Filter by sector"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              {sectorOptions.map((sec) => (
                <option key={sec} value={sec}>
                  Sector: {sec}
                </option>
              ))}
            </select>

            <select
              value={exchangeFilter}
              onChange={(e) => setExchangeFilter(e.target.value as 'All' | 'NSE' | 'BSE')}
              aria-label="Filter by exchange"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="All">Exchange: All</option>
              <option value="NSE">NSE</option>
              <option value="BSE">BSE</option>
            </select>

            <select
              value={pnlFilter}
              onChange={(e) => setPnlFilter(e.target.value as 'All' | 'gainers' | 'losers')}
              aria-label="Filter by P&L status"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="All">P&amp;L: All</option>
              <option value="gainers">Gainers Only</option>
              <option value="losers">Losers Only</option>
            </select>

            <select
              value={dayMoveFilter}
              onChange={(e) => setDayMoveFilter(e.target.value as 'All' | 'up' | 'down')}
              aria-label="Filter by today's price move"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="All">Today: All</option>
              <option value="up">Up Today</option>
              <option value="down">Down Today</option>
            </select>

            <select
              value={dividendFilter}
              onChange={(e) =>
                setDividendFilter(e.target.value as 'All' | 'payers' | 'non_payers')
              }
              aria-label="Filter by dividend payout"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="All">Dividends: All</option>
              <option value="payers">Dividend Payers</option>
              <option value="non_payers">No Dividends</option>
            </select>

            <select
              value={priceFeedFilter}
              onChange={(e) =>
                setPriceFeedFilter(e.target.value as 'All' | 'live' | 'fallback')
              }
              aria-label="Filter by live quote status"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="All">Price Feed: All</option>
              <option value="live">Live Exchange LTP</option>
              <option value="fallback">Est. Avg Cost Only</option>
            </select>

            {aiRatings.length > 0 && (
              <select
                value={aiVerdictFilter}
                onChange={(e) =>
                  setAiVerdictFilter(e.target.value as 'All' | 'BUY' | 'HOLD' | 'EXIT')
                }
                aria-label="Filter by AI rating verdict"
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="All">AI Rating: All</option>
                <option value="BUY">BUY Only</option>
                <option value="HOLD">HOLD Only</option>
                <option value="EXIT">EXIT Only</option>
              </select>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" /> Reset Filters
              </button>
            )}

            <div className="text-xs text-slate-500 ml-auto font-mono-tabular">
              Showing {filteredHoldings.length} of {holdings.length}
            </div>
          </div>
        )}
      </div>

      {holdings.length === 0 ? (
        <div className="py-16 px-6 text-center space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Your equity portfolio is empty</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Upload your Zerodha Kite holdings CSV or broker screenshots, add a position manually, or pre-load 6 sample NSE holdings to explore analytics.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onPreloadDemo}
              disabled={busyAction}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5" /> Pre-load Demo Stocks
            </button>
            <button
              type="button"
              onClick={onUploadScreenshot}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" /> Upload Kite CSV / Shot
            </button>
            <button
              type="button"
              onClick={onAddHolding}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Add First Holding
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Mobile Card Stack */}
          <div className="md:hidden divide-y divide-slate-100">
            {loadingQuotes && holdings.length === 0 ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="p-4 h-24 bg-slate-50/40 animate-pulse" />
              ))
            ) : filteredHoldings.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2">
                <div className="text-xs font-medium text-slate-700">
                  No holdings match your active search or filter criteria.
                </div>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
                >
                  <RotateCcw className="w-3 h-3" /> Reset Filters
                </button>
              </div>
            ) : (
              filteredHoldings.map((h) => {
                const pnlPos = h.totalPnl >= 0;
                const dayPos = h.dayGain >= 0;
                const aiRating = aiRatingMap.get(h.symbol.toUpperCase());
                return (
                  <div
                    key={h.id}
                    onClick={() => onInspectChart(h.symbol, h.avgBuyPrice)}
                    className="p-4 space-y-2.5 active:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {h.symbol.replace(/\.(NS|BO)$/, '')}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {h.exchange} · {h.sector} · {h.weightPercent.toFixed(1)}% wt
                        </div>
                      </div>
                      <div className="text-right font-mono-tabular shrink-0">
                        <div className="text-sm font-semibold text-slate-900">
                          {formatINR(h.livePrice)}
                        </div>
                        <div
                          className={`text-[11px] font-medium ${
                            dayPos ? 'text-green-700' : 'text-red-700'
                          }`}
                        >
                          Today {formatPercent(h.dayGainPercent)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono-tabular">
                      <div>
                        <div className="text-slate-400">Qty / Avg</div>
                        <div className="font-medium text-slate-800">
                          {h.quantity} · {formatINR(h.avgBuyPrice)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">Cur. Value</div>
                        <div className="font-semibold text-slate-900">
                          {formatINR(h.currentValue)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-slate-400">Net P&amp;L</div>
                        <div className={`font-semibold ${pnlPos ? 'text-green-700' : 'text-red-700'}`}>
                          {pnlPos ? '+' : ''}
                          {formatINR(h.totalPnl)} ({formatPercent(h.totalPnlPercent)})
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-2.5 text-[11px]">
                        {h.healthStatus === 'Healthy' && (
                          <span className="inline-flex items-center gap-1 text-green-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Healthy
                          </span>
                        )}
                        {h.healthStatus === 'Watch' && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Eye className="w-3.5 h-3.5" /> Watch
                          </span>
                        )}
                        {h.healthStatus === 'Dead Stock' && (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" /> Dead Stock
                          </span>
                        )}
                        {aiRating && (
                          <span
                            className={`font-mono-tabular font-bold ${
                              aiRating.rating === 'BUY'
                                ? 'text-green-700'
                                : aiRating.rating === 'EXIT'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            AI: {aiRating.rating}
                          </span>
                        )}
                      </div>

                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditHolding(h)}
                          className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                          aria-label={`Edit ${h.symbol}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteHolding(h.id)}
                          className="p-2 text-slate-500 hover:text-red-700 rounded-lg hover:bg-red-50"
                          aria-label={`Delete ${h.symbol}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <SortableTh
                  label="Instrument"
                  sortKey="symbol"
                  activeKey={sortKey}
                  direction={sortDir}
                  className="px-4"
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Qty"
                  sortKey="quantity"
                  activeKey={sortKey}
                  direction={sortDir}
                  align="right"
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Avg Cost"
                  sortKey="avgBuyPrice"
                  activeKey={sortKey}
                  direction={sortDir}
                  align="right"
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Live LTP"
                  sortKey="livePrice"
                  activeKey={sortKey}
                  direction={sortDir}
                  align="right"
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Cur. Value"
                  sortKey="currentValue"
                  activeKey={sortKey}
                  direction={sortDir}
                  align="right"
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Net P&L"
                  sortKey="totalPnl"
                  activeKey={sortKey}
                  direction={sortDir}
                  align="right"
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Day Chg"
                  sortKey="dayGainPercent"
                  activeKey={sortKey}
                  direction={sortDir}
                  align="right"
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Div. Yield"
                  sortKey="dividendYield"
                  activeKey={sortKey}
                  direction={sortDir}
                  align="right"
                  onSort={toggleSort}
                />
                <SortableTh
                  label="Health"
                  sortKey="healthStatus"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={toggleSort}
                />
                {aiRatings.length > 0 && <th className="py-2.5 px-3">AI Rating</th>}
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loadingQuotes && holdings.length === 0 ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="h-11 animate-pulse">
                    <td colSpan={aiRatings.length > 0 ? 11 : 10} className="px-4 py-2 bg-slate-50/40" />
                  </tr>
                ))
              ) : filteredHoldings.length === 0 ? (
                <tr>
                  <td
                    colSpan={aiRatings.length > 0 ? 11 : 10}
                    className="py-12 px-4 text-center space-y-2"
                  >
                    <div className="text-xs font-medium text-slate-700">
                      No holdings match your active search or filter criteria.
                    </div>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset Filters
                    </button>
                  </td>
                </tr>
              ) : (
                filteredHoldings.map((h) => {
                  const pnlPos = h.totalPnl >= 0;
                  const dayPos = h.dayGain >= 0;
                  return (
                    <tr
                      key={h.id}
                      className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                      onClick={() => onInspectChart(h.symbol, h.avgBuyPrice)}
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900">
                          {h.symbol.replace(/\.(NS|BO)$/, '')}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                          {h.exchange} · {h.sector} · {h.weightPercent.toFixed(1)}% wt
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-800">
                        {h.quantity}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                        {formatINR(h.avgBuyPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900">
                        <div>{formatINR(h.livePrice)}</div>
                        {!h.hasLiveQuote && (
                          <div
                            className="text-[10px] font-medium text-amber-700"
                            title="Live exchange price could not be resolved; temporarily showing Avg Cost"
                          >
                            Est. (Avg Cost)
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-medium text-slate-900">
                        {formatINR(h.currentValue)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-tabular font-semibold ${
                          pnlPos ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        <div>
                          {pnlPos ? '+' : ''}
                          {formatINR(h.totalPnl)}
                        </div>
                        <div className="text-[11px] font-medium">
                          {formatPercent(h.totalPnlPercent)}
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-tabular ${
                          dayPos ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        {formatPercent(h.dayGainPercent)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        <div
                          className={`font-medium ${
                            h.dividendYield > 0 ? 'text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          {h.dividendYield.toFixed(2)}%
                        </div>
                        {h.annualDividendPerShare > 0 && (
                          <div className="text-[10px] text-slate-500">
                            ₹{h.annualDividendPerShare.toFixed(2)}/sh
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {h.healthStatus === 'Healthy' && (
                          <span className="inline-flex items-center gap-1 text-green-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Healthy
                          </span>
                        )}
                        {h.healthStatus === 'Watch' && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Eye className="w-3.5 h-3.5" /> Watch
                          </span>
                        )}
                        {h.healthStatus === 'Dead Stock' && (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" /> Dead Stock
                          </span>
                        )}
                      </td>
                      {aiRatings.length > 0 && (
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {(() => {
                            const r = aiRatingMap.get(h.symbol.toUpperCase());
                            if (!r) return <span className="text-slate-400 font-normal">—</span>;
                            return (
                              <div className="flex items-center gap-1.5 font-mono-tabular">
                                <span
                                  className={`font-bold ${
                                    r.rating === 'BUY'
                                      ? 'text-green-700'
                                      : r.rating === 'EXIT'
                                      ? 'text-red-700'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  {r.rating}
                                </span>
                                {r.confidence && (
                                  <span className="text-[11px] text-slate-500">
                                    {r.confidence.overallScore.toFixed(0)}%
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                      )}
                      <td
                        className="py-2.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditHolding(h)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                            title="Edit holding"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteHolding(h.id)}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                            title="Delete holding"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          </div>
        </>
      )}
    </div>
  );
}
