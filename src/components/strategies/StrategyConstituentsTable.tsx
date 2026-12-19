import { useEffect, useMemo, useState } from 'react';
import { LineChart as LineChartIcon, Plus, RotateCcw, Search, Star } from 'lucide-react';
import type { AiStrategyBasket, Exchange, StrategyConstituent } from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';
import { SortableTh } from '../SortableTh';

type StrategySortKey =
  | 'ticker'
  | 'price'
  | 'peRatio'
  | 'roce'
  | 'rsi14'
  | 'return6M'
  | 'weightPercent'
  | 'factorScore';

interface StrategyConstituentsTableProps {
  activeStrategy: AiStrategyBasket;
  isBeginner: boolean;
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

export function StrategyConstituentsTable({
  activeStrategy,
  isBeginner,
  onInspectChart,
  onToggleWatchlist,
  isInWatchlist,
  onStageBuy,
}: StrategyConstituentsTableProps) {
  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('ALL');
  const [capFilter, setCapFilter] = useState('ALL');
  const [sortKey, setSortKey] = useState<StrategySortKey>('factorScore');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    setSearch('');
    setSectorFilter('ALL');
    setCapFilter('ALL');
  }, [activeStrategy.id]);

  const activeSectors = useMemo(
    () => Array.from(new Set(activeStrategy.constituents.map((c) => c.sector))).sort(),
    [activeStrategy]
  );

  const handleSort = (key: StrategySortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'ticker' || key === 'peRatio' ? 'asc' : 'desc');
    }
  };

  const filteredConstituents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = activeStrategy.constituents.filter((item) => {
      const matchesSearch =
        !q ||
        item.ticker.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.sector.toLowerCase().includes(q);
      const matchesSector = sectorFilter === 'ALL' || item.sector === sectorFilter;
      const matchesCap = capFilter === 'ALL' || item.capCategory === capFilter;
      return matchesSearch && matchesSector && matchesCap;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === 'ticker') return a.ticker.localeCompare(b.ticker) * dir;
      const fallback = sortDir === 'asc' ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
      const getVal = (c: StrategyConstituent) => {
        switch (sortKey) {
          case 'price':
            return c.price;
          case 'peRatio':
            return c.peRatio ?? fallback;
          case 'roce':
            return c.roce ?? fallback;
          case 'rsi14':
            return c.rsi14 ?? fallback;
          case 'return6M':
            return c.return6M ?? fallback;
          case 'weightPercent':
            return c.weightPercent;
          case 'factorScore':
            return c.factorScore;
        }
      };
      return (getVal(a) - getVal(b)) * dir;
    });
  }, [activeStrategy, search, sectorFilter, capFilter, sortKey, sortDir]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900">
            Strategy Constituents ({filteredConstituents.length} of{' '}
            {activeStrategy.constituents.length})
          </h4>
          <p className="text-xs text-slate-500">
            Equal-weighted model constituents ranked by quantitative factor score
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter ticker or sector..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 w-44"
            />
          </div>

          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
          >
            <option value="ALL">All Sectors</option>
            {activeSectors.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>

          <select
            value={capFilter}
            onChange={(e) => setCapFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
          >
            <option value="ALL">All Caps</option>
            <option value="Large Cap">Large Cap</option>
            <option value="Mid Cap">Mid Cap</option>
            <option value="Small Cap">Small Cap</option>
          </select>

          {(search || sectorFilter !== 'ALL' || capFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSectorFilter('ALL');
                setCapFilter('ALL');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px]">
              <SortableTh
                label="Stock"
                sortKey="ticker"
                activeKey={sortKey}
                direction={sortDir}
                onSort={handleSort}
              />
              <th className="py-2.5 px-3 font-semibold text-slate-600">Sector · Cap</th>
              <SortableTh
                label="LTP"
                sortKey="price"
                activeKey={sortKey}
                direction={sortDir}
                align="right"
                onSort={handleSort}
              />
              <SortableTh
                label={isBeginner ? 'Price/Earn' : 'P/E'}
                sortKey="peRatio"
                activeKey={sortKey}
                direction={sortDir}
                align="right"
                onSort={handleSort}
              />
              <SortableTh
                label={isBeginner ? 'Efficiency' : 'ROCE'}
                sortKey="roce"
                activeKey={sortKey}
                direction={sortDir}
                align="right"
                onSort={handleSort}
              />
              <SortableTh
                label={isBeginner ? 'Momentum' : 'RSI (14)'}
                sortKey="rsi14"
                activeKey={sortKey}
                direction={sortDir}
                align="right"
                onSort={handleSort}
              />
              <SortableTh
                label="6M Return"
                sortKey="return6M"
                activeKey={sortKey}
                direction={sortDir}
                align="right"
                onSort={handleSort}
              />
              <SortableTh
                label="Weight"
                sortKey="weightPercent"
                activeKey={sortKey}
                direction={sortDir}
                align="right"
                onSort={handleSort}
              />
              <SortableTh
                label="Factor"
                sortKey="factorScore"
                activeKey={sortKey}
                direction={sortDir}
                align="right"
                onSort={handleSort}
              />
              <th className="py-2.5 px-4 text-right font-semibold text-slate-600">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {filteredConstituents.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-10 text-center text-xs text-slate-500">
                  No constituents match your current filters.
                </td>
              </tr>
            ) : (
              filteredConstituents.map((item) => {
                const inWatch = isInWatchlist(item.symbol);
                return (
                  <tr key={item.symbol} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">{item.ticker}</div>
                      <div className="text-[11px] text-slate-500 max-w-[200px] truncate">
                        {item.name}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-slate-800">{item.sector}</div>
                      <div className="text-[11px] text-slate-500">{item.capCategory}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-slate-900">
                      <div>{formatINR(item.price)}</div>
                      <div
                        className={`text-[11px] ${
                          item.changePercent >= 0 ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        {formatPercent(item.changePercent)}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-700">
                      {item.peRatio !== null ? `${item.peRatio.toFixed(1)}x` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-700">
                      {item.roce !== null ? `${item.roce.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-700">
                      {item.rsi14 !== null ? item.rsi14.toFixed(1) : '—'}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono-tabular font-semibold ${
                        (item.return6M ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      {formatPercent(item.return6M)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-700">
                      {item.weightPercent.toFixed(1)}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular font-bold text-blue-800">
                      {item.factorScore}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectChart(item.symbol)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0"
                          title="Open Live Chart & AI Outlook"
                        >
                          <LineChartIcon className="w-3 h-3 text-blue-700" /> Chart
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onToggleWatchlist(
                              item.symbol,
                              item.name,
                              item.exchange,
                              item.sector
                            )
                          }
                          className={`p-1.5 border rounded transition-colors shrink-0 ${
                            inWatch
                              ? 'bg-amber-50 border-amber-200 text-amber-600'
                              : 'bg-white border-slate-200 text-slate-400 hover:text-slate-700'
                          }`}
                          title={inWatch ? 'Remove from Watchlist' : 'Add to Watchlist'}
                        >
                          <Star className={`w-3.5 h-3.5 ${inWatch ? 'fill-amber-500' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStageBuy(item, activeStrategy.name)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-blue-700 rounded hover:bg-blue-800 whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3 h-3" /> Add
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
    </div>
  );
}
