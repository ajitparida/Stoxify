import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Pencil,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { AnalyzedMutualFund, MutualFundHoldingRecord } from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';
import { SortableTh } from '../SortableTh';
import { ACTION_RANK, GRADE_RANK, gradeColorClass } from './mfHelpers';

type MfSortKey =
  | 'schemeName'
  | 'units'
  | 'avgNav'
  | 'latestNav'
  | 'currentValue'
  | 'unrealizedGain'
  | 'reportCardGrade'
  | 'action';

interface MfLedgerTabProps {
  funds: AnalyzedMutualFund[];
  holdingsCount: number;
  loadingAnalysis: boolean;
  onSelectFundForReportCard: (schemeCode: string) => void;
  onOpenSwitchesTab: () => void;
  onEditFund: (holding: MutualFundHoldingRecord) => void;
  onDeleteFund: (id: string) => void;
}

export function MfLedgerTab({
  funds,
  holdingsCount,
  loadingAnalysis,
  onSelectFundForReportCard,
  onOpenSwitchesTab,
  onEditFund,
  onDeleteFund,
}: MfLedgerTabProps) {
  const [filterText, setFilterText] = useState('');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'regular' | 'switch'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [sipFilter, setSipFilter] = useState<'all' | 'sip' | 'lumpsum'>('all');
  const [gradeFilter, setGradeFilter] = useState<'All' | 'top' | 'B' | 'lagging'>('All');
  const [mfPnlFilter, setMfPnlFilter] = useState<'All' | 'gainers' | 'losers'>('All');
  const [amcFilter, setAmcFilter] = useState<string>('All');
  const [sortKey, setSortKey] = useState<MfSortKey>('currentValue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [showLedgerFilters, setShowLedgerFilters] = useState(false);

  const activeMfDropdownFilterCount =
    (categoryFilter !== 'All' ? 1 : 0) +
    (sipFilter !== 'all' ? 1 : 0) +
    (gradeFilter !== 'All' ? 1 : 0) +
    (mfPnlFilter !== 'All' ? 1 : 0) +
    (amcFilter !== 'All' ? 1 : 0);

  const categoryOptions = useMemo(() => {
    const set = new Set(funds.map((f) => f.holding.category).filter(Boolean));
    return ['All', ...Array.from(set).sort()];
  }, [funds]);

  const amcOptions = useMemo(() => {
    const set = new Set(funds.map((f) => f.holding.fundHouse).filter(Boolean));
    return ['All', ...Array.from(set).sort()];
  }, [funds]);

  const hasActiveLedgerFilters =
    filterText.trim() !== '' ||
    ledgerFilter !== 'all' ||
    categoryFilter !== 'All' ||
    sipFilter !== 'all' ||
    gradeFilter !== 'All' ||
    mfPnlFilter !== 'All' ||
    amcFilter !== 'All';

  const resetLedgerFilters = () => {
    setFilterText('');
    setLedgerFilter('all');
    setCategoryFilter('All');
    setSipFilter('all');
    setGradeFilter('All');
    setMfPnlFilter('All');
    setAmcFilter('All');
  };

  const toggleSort = (key: MfSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'schemeName' ? 'asc' : 'desc');
    }
  };

  const filteredFunds = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const matched = funds.filter((f) => {
      if (ledgerFilter === 'regular' && f.holding.planType !== 'Regular') return false;
      if (ledgerFilter === 'switch' && f.switchSuggestion.action === 'HOLD') return false;
      if (categoryFilter !== 'All' && f.holding.category !== categoryFilter) return false;
      if (sipFilter === 'sip' && !f.holding.isSip) return false;
      if (sipFilter === 'lumpsum' && f.holding.isSip) return false;
      if (gradeFilter === 'top' && f.reportCardGrade !== 'A+' && f.reportCardGrade !== 'A') {
        return false;
      }
      if (gradeFilter === 'B' && f.reportCardGrade !== 'B') return false;
      if (gradeFilter === 'lagging' && f.reportCardGrade !== 'C' && f.reportCardGrade !== 'D') {
        return false;
      }
      if (mfPnlFilter === 'gainers' && f.unrealizedGain < 0) return false;
      if (mfPnlFilter === 'losers' && f.unrealizedGain >= 0) return false;
      if (amcFilter !== 'All' && f.holding.fundHouse !== amcFilter) return false;
      if (!q) return true;
      return (
        f.holding.schemeName.toLowerCase().includes(q) ||
        f.holding.category.toLowerCase().includes(q) ||
        f.holding.fundHouse.toLowerCase().includes(q) ||
        f.holding.schemeCode.includes(q) ||
        (f.holding.folioNumber || '').toLowerCase().includes(q)
      );
    });

    return [...matched].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'schemeName':
          cmp = a.holding.schemeName.localeCompare(b.holding.schemeName);
          break;
        case 'units':
          cmp = a.holding.units - b.holding.units;
          break;
        case 'avgNav':
          cmp = a.holding.avgNav - b.holding.avgNav;
          break;
        case 'latestNav':
          cmp = a.latestNav - b.latestNav;
          break;
        case 'currentValue':
          cmp = a.currentValue - b.currentValue;
          break;
        case 'unrealizedGain':
          cmp = a.unrealizedGain - b.unrealizedGain;
          break;
        case 'reportCardGrade':
          cmp = (GRADE_RANK[a.reportCardGrade] ?? 0) - (GRADE_RANK[b.reportCardGrade] ?? 0);
          break;
        case 'action':
          cmp =
            (ACTION_RANK[a.switchSuggestion.action] ?? 0) -
            (ACTION_RANK[b.switchSuggestion.action] ?? 0);
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    funds,
    filterText,
    ledgerFilter,
    categoryFilter,
    sipFilter,
    gradeFilter,
    mfPnlFilter,
    amcFilter,
    sortKey,
    sortDir,
  ]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter scheme, AMC, category, code..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              {(
                [
                  { key: 'all', label: 'All Schemes' },
                  { key: 'regular', label: 'Regular Plans' },
                  { key: 'switch', label: 'Switch Suggested' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setLedgerFilter(item.key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    ledgerFilter === item.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowLedgerFilters((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                showLedgerFilters || activeMfDropdownFilterCount > 0
                  ? 'bg-blue-50 border-blue-200 text-blue-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                Filters
                {activeMfDropdownFilterCount > 0 ? ` (${activeMfDropdownFilterCount})` : ''}
              </span>
            </button>
          </div>
        </div>

        {showLedgerFilters && (
          <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-slate-100">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by fund category"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  Category: {cat}
                </option>
              ))}
            </select>

            <select
              value={sipFilter}
              onChange={(e) => setSipFilter(e.target.value as 'all' | 'sip' | 'lumpsum')}
              aria-label="Filter by SIP status"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Mode: All</option>
              <option value="sip">Active SIP Only</option>
              <option value="lumpsum">Lumpsum Only</option>
            </select>

            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value as 'All' | 'top' | 'B' | 'lagging')}
              aria-label="Filter by report card grade"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="All">Grade: All</option>
              <option value="top">Top Rated (A+ / A)</option>
              <option value="B">Average (B)</option>
              <option value="lagging">Lagging (C / D)</option>
            </select>

            <select
              value={mfPnlFilter}
              onChange={(e) => setMfPnlFilter(e.target.value as 'All' | 'gainers' | 'losers')}
              aria-label="Filter by P&L status"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="All">P&amp;L: All</option>
              <option value="gainers">Gainers Only</option>
              <option value="losers">Losers Only</option>
            </select>

            {amcOptions.length > 2 && (
              <select
                value={amcFilter}
                onChange={(e) => setAmcFilter(e.target.value)}
                aria-label="Filter by fund house AMC"
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 max-w-[180px]"
              >
                {amcOptions.map((amc) => (
                  <option key={amc} value={amc}>
                    AMC: {amc}
                  </option>
                ))}
              </select>
            )}

            {hasActiveLedgerFilters && (
              <button
                type="button"
                onClick={resetLedgerFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" /> Reset Filters
              </button>
            )}

            <div className="text-xs text-slate-500 ml-auto font-mono-tabular">
              Showing {filteredFunds.length} of {funds.length}
            </div>
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <SortableTh
                label="Scheme & Metadata"
                sortKey="schemeName"
                activeKey={sortKey}
                direction={sortDir}
                className="px-4"
                onSort={toggleSort}
              />
              <SortableTh
                label="Units"
                sortKey="units"
                activeKey={sortKey}
                direction={sortDir}
                align="right"
                onSort={toggleSort}
              />
              <SortableTh
                label="Avg NAV"
                sortKey="avgNav"
                activeKey={sortKey}
                direction={sortDir}
                align="right"
                onSort={toggleSort}
              />
              <SortableTh
                label="Live NAV"
                sortKey="latestNav"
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
                label="Net Gain"
                sortKey="unrealizedGain"
                activeKey={sortKey}
                direction={sortDir}
                align="right"
                onSort={toggleSort}
              />
              <SortableTh
                label="Report Card"
                sortKey="reportCardGrade"
                activeKey={sortKey}
                direction={sortDir}
                align="center"
                onSort={toggleSort}
              />
              <SortableTh
                label="Switch Recommendation"
                sortKey="action"
                activeKey={sortKey}
                direction={sortDir}
                onSort={toggleSort}
              />
              <th className="py-2.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {loadingAnalysis && funds.length === 0 ? (
              Array.from({ length: holdingsCount }).map((_, i) => (
                <tr key={i} className="h-12 animate-pulse">
                  <td colSpan={9} className="px-4 py-2 bg-slate-50/40" />
                </tr>
              ))
            ) : filteredFunds.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 px-4 text-center space-y-2">
                  <div className="text-xs font-medium text-slate-700">
                    No schemes match your active search or filter criteria.
                  </div>
                  <button
                    type="button"
                    onClick={resetLedgerFilters}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset Filters
                  </button>
                </td>
              </tr>
            ) : (
              filteredFunds.map((f) => {
                const pos = f.unrealizedGain >= 0;
                const sw = f.switchSuggestion;
                return (
                  <tr
                    key={f.holding.id}
                    onClick={() => onSelectFundForReportCard(f.holding.schemeCode)}
                    className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 max-w-[300px]">
                      <div className="font-semibold text-slate-900 truncate">
                        {f.holding.schemeName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        <span
                          className={
                            f.holding.planType === 'Regular'
                              ? 'text-red-700 font-semibold'
                              : 'text-green-700 font-medium'
                          }
                        >
                          {f.holding.planType}
                        </span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span>{f.holding.category}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-mono-tabular">
                          {f.estExpenseRatio.toFixed(2)}% TER (
                          {f.terSource === 'AMC Verified' ? 'AMC' : 'Est.'})
                        </span>
                        {f.holding.isSip && (
                          <>
                            <span className="mx-1.5 text-slate-300">·</span>
                            <span>SIP Active</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-800">
                      {f.holding.units.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-700">
                      ₹{f.holding.avgNav.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular">
                      <div className="font-semibold text-slate-900">₹{f.latestNav.toFixed(2)}</div>
                      {f.hasLiveNav === false ? (
                        <div className="text-[10px] font-medium text-amber-700">
                          Est. (Avg NAV)
                        </div>
                      ) : (
                        <div
                          className={`text-[10px] ${
                            f.dayChangePercent >= 0 ? 'text-green-700' : 'text-red-700'
                          }`}
                        >
                          {formatPercent(f.dayChangePercent)} ({f.navDate})
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular font-medium text-slate-900">
                      {formatINR(f.currentValue)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono-tabular font-semibold ${
                        pos ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      <div>
                        {pos ? '+' : ''}
                        {formatINR(f.unrealizedGain)}
                      </div>
                      <div className="text-[11px] font-medium">
                        {formatPercent(f.unrealizedGainPercent)}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div
                        className={`text-sm font-bold font-mono-tabular ${gradeColorClass(
                          f.reportCardGrade
                        )}`}
                      >
                        {f.reportCardGrade}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono-tabular">
                        3Y {f.return3Y !== null ? `${f.return3Y}%` : '—'}
                      </div>
                    </td>
                    <td
                      className="py-3 px-3 whitespace-nowrap"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (sw.action !== 'HOLD') onOpenSwitchesTab();
                        else onSelectFundForReportCard(f.holding.schemeCode);
                      }}
                    >
                      {sw.action === 'HOLD' && (
                        <span className="inline-flex items-center gap-1 text-green-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Hold · Direct Performer
                        </span>
                      )}
                      {sw.action === 'SWITCH_TO_DIRECT' && (
                        <div>
                          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" /> Switch to Direct
                          </span>
                          <div className="text-[10px] text-slate-500 font-mono-tabular">
                            Save {formatINR(sw.annualCommissionSaved)}/yr
                          </div>
                        </div>
                      )}
                      {sw.action === 'SWITCH_PEER' && (
                        <div>
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" /> Switch Lagging Fund
                          </span>
                          <div className="text-[10px] text-slate-500 font-mono-tabular">
                            {sw.timingVerdict === 'WAIT_EXIT_LOAD'
                              ? `Wait ${sw.daysUntilExitLoadFree}d exit-load`
                              : 'Outperformer Direct Peer'}
                          </div>
                        </div>
                      )}
                    </td>
                    <td
                      className="py-3 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditFund(f.holding)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                          title="Edit holding"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteFund(f.holding.id)}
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
    </div>
  );
}
