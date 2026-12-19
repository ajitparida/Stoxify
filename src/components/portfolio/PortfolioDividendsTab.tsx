import { useMemo, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  formatINR,
  type PortfolioDiagnosticsSummary,
} from '../../utils/portfolioAnalytics';
import { SortableTh } from '../SortableTh';

type DivSortKey =
  | 'symbol'
  | 'annualDividendPerShare'
  | 'dividendYield'
  | 'yieldOnCost'
  | 'expectedAnnualDividend';

interface PortfolioDividendsTabProps {
  totalHoldingsCount: number;
  diagnostics: PortfolioDiagnosticsSummary;
  onInspectChart: (symbol: string, avgBuyPrice?: number) => void;
}

export function PortfolioDividendsTab({
  totalHoldingsCount,
  diagnostics,
  onInspectChart,
}: PortfolioDividendsTabProps) {
  const [divSearch, setDivSearch] = useState('');
  const [divSectorFilter, setDivSectorFilter] = useState('All');
  const [divYieldFilter, setDivYieldFilter] = useState<'All' | '1' | '2' | '4'>('All');
  const [divSortKey, setDivSortKey] = useState<DivSortKey>('expectedAnnualDividend');
  const [divSortDir, setDivSortDir] = useState<'asc' | 'desc'>('desc');

  const divSectorOptions = useMemo(() => {
    const set = new Set(diagnostics.dividendPayers.map((h) => h.sector).filter(Boolean));
    return ['All', ...Array.from(set).sort()];
  }, [diagnostics.dividendPayers]);

  const hasActiveDivFilters =
    divSearch.trim() !== '' || divSectorFilter !== 'All' || divYieldFilter !== 'All';

  const resetDivFilters = () => {
    setDivSearch('');
    setDivSectorFilter('All');
    setDivYieldFilter('All');
  };

  const toggleDivSort = (key: DivSortKey) => {
    if (divSortKey === key) {
      setDivSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setDivSortKey(key);
      setDivSortDir(key === 'symbol' ? 'asc' : 'desc');
    }
  };

  const filteredDividendPayers = useMemo(() => {
    const q = divSearch.trim().toLowerCase();
    const minYield = divYieldFilter === 'All' ? 0 : Number(divYieldFilter);
    const matched = diagnostics.dividendPayers.filter((item) => {
      if (divSectorFilter !== 'All' && item.sector !== divSectorFilter) return false;
      if (minYield > 0 && item.dividendYield < minYield) return false;
      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.companyName.toLowerCase().includes(q) ||
        item.sector.toLowerCase().includes(q)
      );
    });

    return [...matched].sort((a, b) => {
      if (divSortKey === 'symbol') {
        const cmp = a.symbol.localeCompare(b.symbol);
        return divSortDir === 'asc' ? cmp : -cmp;
      }
      const cmp = Number(a[divSortKey] ?? 0) - Number(b[divSortKey] ?? 0);
      return divSortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    diagnostics.dividendPayers,
    divSearch,
    divSectorFilter,
    divYieldFilter,
    divSortKey,
    divSortDir,
  ]);

  return (
    <section
      aria-label="Dividend Tracker"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
        <div>
          <h3 className="text-base font-bold text-slate-900">Dividend Tracker</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Projected annual dividend cashflow computed from current holding quantities and trailing 12-month exchange payouts
          </p>
        </div>
        <div className="text-xs text-slate-500 font-mono-tabular whitespace-nowrap">
          {diagnostics.dividendPayers.length} of {totalHoldingsCount} positions paying dividends
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pb-5 border-b border-slate-100">
        <div>
          <div className="text-xs font-medium text-slate-500">Expected Annual Dividends</div>
          <div className="text-xl font-bold font-mono-tabular text-green-700 mt-1">
            {formatINR(diagnostics.totalExpectedAnnualDividends)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Projected 12M cashflow</div>
        </div>
        <div>
          <div className="text-xs font-medium text-slate-500">Monthly Income Run-Rate</div>
          <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">
            {formatINR(diagnostics.monthlyAverageDividend)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Annualized / 12 months</div>
        </div>
        <div>
          <div className="text-xs font-medium text-slate-500">Portfolio Dividend Yield</div>
          <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">
            {diagnostics.portfolioDividendYield.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">On current market value</div>
        </div>
        <div>
          <div className="text-xs font-medium text-slate-500">Yield on Cost</div>
          <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">
            {diagnostics.portfolioYieldOnCost.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">On invested capital</div>
        </div>
      </div>

      {diagnostics.dividendPayers.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">
          No trailing 12-month dividend payouts detected across your current holdings.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={divSearch}
                onChange={(e) => setDivSearch(e.target.value)}
                placeholder="Filter dividend stocks..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <select
              value={divSectorFilter}
              onChange={(e) => setDivSectorFilter(e.target.value)}
              aria-label="Filter dividend payers by sector"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              {divSectorOptions.map((sec) => (
                <option key={sec} value={sec}>
                  Sector: {sec}
                </option>
              ))}
            </select>
            <select
              value={divYieldFilter}
              onChange={(e) => setDivYieldFilter(e.target.value as 'All' | '1' | '2' | '4')}
              aria-label="Filter by minimum dividend yield"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="All">Yield: All</option>
              <option value="1">Yield &ge; 1%</option>
              <option value="2">Yield &ge; 2%</option>
              <option value="4">Yield &ge; 4%</option>
            </select>
            {hasActiveDivFilters && (
              <button
                type="button"
                onClick={resetDivFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            )}
            <div className="text-xs text-slate-500 ml-auto font-mono-tabular">
              Showing {filteredDividendPayers.length} of {diagnostics.dividendPayers.length}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
            <div className="lg:col-span-3 overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <SortableTh
                      label="Stock"
                      sortKey="symbol"
                      activeKey={divSortKey}
                      direction={divSortDir}
                      className="px-3"
                      onSort={toggleDivSort}
                    />
                    <th className="py-2 px-3 text-right">Qty</th>
                    <SortableTh
                      label="Div / Share (TTM)"
                      sortKey="annualDividendPerShare"
                      activeKey={divSortKey}
                      direction={divSortDir}
                      align="right"
                      onSort={toggleDivSort}
                    />
                    <SortableTh
                      label="Yield"
                      sortKey="dividendYield"
                      activeKey={divSortKey}
                      direction={divSortDir}
                      align="right"
                      onSort={toggleDivSort}
                    />
                    <SortableTh
                      label="Yield on Cost"
                      sortKey="yieldOnCost"
                      activeKey={divSortKey}
                      direction={divSortDir}
                      align="right"
                      onSort={toggleDivSort}
                    />
                    <SortableTh
                      label="Expected Annual"
                      sortKey="expectedAnnualDividend"
                      activeKey={divSortKey}
                      direction={divSortDir}
                      align="right"
                      onSort={toggleDivSort}
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredDividendPayers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                        No dividend stocks match your current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredDividendPayers.map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => onInspectChart(item.symbol, item.avgBuyPrice)}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-900">
                            {item.symbol.replace(/\.(NS|BO)$/, '')}
                          </div>
                          {item.lastDividendDate && (
                            <div className="text-[10px] text-slate-500 font-mono-tabular">
                              Last ex-date: {item.lastDividendDate}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-slate-700">
                          {item.quantity}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-slate-800">
                          ₹{item.annualDividendPerShare.toFixed(2)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-slate-900 font-medium">
                          {item.dividendYield.toFixed(2)}%
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular text-slate-700">
                          {item.yieldOnCost.toFixed(2)}%
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-semibold text-green-700">
                          {formatINR(item.expectedAnnualDividend)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-2">
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Annual Dividend Contribution by Stock
              </div>
              <div className="h-[210px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={diagnostics.dividendPayers.slice(0, 6).map((d) => ({
                      ticker: d.symbol.replace(/\.(NS|BO)$/, ''),
                      expectedAnnualDividend: d.expectedAnnualDividend,
                    }))}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis
                      type="number"
                      tickFormatter={(v: number) => `₹${Math.round(v).toLocaleString('en-IN')}`}
                      tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono' }}
                    />
                    <YAxis
                      type="category"
                      dataKey="ticker"
                      width={84}
                      tick={{ fontSize: 11, fill: '#0F172A' }}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(v: unknown) => [formatINR(Number(v)), 'Expected Annual']}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E2E8F0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="expectedAnnualDividend"
                      fill="#16A34A"
                      radius={[0, 4, 4, 0]}
                      barSize={16}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
