import { useMemo, useState } from 'react';
import { FileSpreadsheet, Plus, Search, Trash2 } from 'lucide-react';
import type { ObJournalEntryRecord, ObJournalSetupType } from '../../types/market';
import { formatINR } from '../../utils/portfolioAnalytics';
import { SETUP_TYPE_LABELS, todayIso, type JournalPrefill } from './orderBlockHelpers';
import { OrderBlockPnlCalendar } from './OrderBlockPnlCalendar';

export { OrderBlockJournalModal } from './OrderBlockJournalModal';

interface OrderBlockJournalTabProps {
  journalEntries: ObJournalEntryRecord[];
  onOpenJournalModal: (prefill?: JournalPrefill) => void;
  onDeleteJournalEntry: (entryId: string) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function OrderBlockJournalTab({
  journalEntries,
  onOpenJournalModal,
  onDeleteJournalEntry,
  onNotify,
}: OrderBlockJournalTabProps) {
  const [journalStatusFilter, setJournalStatusFilter] = useState<'ALL' | 'OPEN' | 'CLOSED'>('ALL');
  const [journalSetupFilter, setJournalSetupFilter] = useState<'ALL' | ObJournalSetupType>('ALL');
  const [journalSearch, setJournalSearch] = useState('');
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);

  const journalStats = useMemo(() => {
    const closed = journalEntries.filter((e) => e.status === 'CLOSED');
    const open = journalEntries.filter((e) => e.status === 'OPEN');
    const wins = closed.filter((e) => e.realizedPnl > 0);
    const losses = closed.filter((e) => e.realizedPnl < 0);
    const grossProfit = wins.reduce((s, e) => s + e.realizedPnl, 0);
    const grossLoss = Math.abs(losses.reduce((s, e) => s + e.realizedPnl, 0));
    const netPnl = closed.reduce((s, e) => s + e.realizedPnl, 0);
    const avgR =
      closed.length > 0 ? closed.reduce((s, e) => s + e.rMultiple, 0) / closed.length : 0;
    const winRate = closed.length > 0 ? (wins.length / closed.length) * 100 : null;
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99 : null;

    const bySetup = new Map<ObJournalSetupType, { count: number; wins: number; totalR: number }>();
    for (const e of closed) {
      const cur = bySetup.get(e.setupType) ?? { count: 0, wins: 0, totalR: 0 };
      cur.count += 1;
      if (e.realizedPnl > 0) cur.wins += 1;
      cur.totalR += e.rMultiple;
      bySetup.set(e.setupType, cur);
    }
    let bestSetup: {
      type: ObJournalSetupType;
      avgR: number;
      winRate: number;
      count: number;
    } | null = null;
    for (const [type, stats] of bySetup.entries()) {
      const ar = stats.totalR / stats.count;
      const wr = (stats.wins / stats.count) * 100;
      if (!bestSetup || ar > bestSetup.avgR) {
        bestSetup = { type, avgR: ar, winRate: wr, count: stats.count };
      }
    }

    return {
      total: journalEntries.length,
      openCount: open.length,
      closedCount: closed.length,
      winRate,
      avgR,
      netPnl,
      profitFactor,
      bestSetup,
    };
  }, [journalEntries]);

  const filteredJournal = useMemo(() => {
    const q = journalSearch.trim().toLowerCase();
    return journalEntries.filter((e) => {
      if (journalStatusFilter !== 'ALL' && e.status !== journalStatusFilter) return false;
      if (journalSetupFilter !== 'ALL' && e.setupType !== journalSetupFilter) return false;
      if (selectedCalendarDate) {
        const entryDay = e.status === 'CLOSED' && e.exitDate ? e.exitDate : e.entryDate;
        if (entryDay !== selectedCalendarDate && e.entryDate !== selectedCalendarDate) return false;
      }
      if (
        q &&
        !e.ticker.toLowerCase().includes(q) &&
        !e.companyName.toLowerCase().includes(q) &&
        !e.thesis.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [journalEntries, journalStatusFilter, journalSetupFilter, journalSearch, selectedCalendarDate]);

  const handleExportJournalCsv = () => {
    if (journalEntries.length === 0) return;
    const headers = [
      'Entry Date',
      'Exit Date',
      'Ticker',
      'Direction',
      'Timeframe',
      'Setup Type',
      'Status',
      'Entry',
      'Stop Loss',
      'Target',
      'Exit',
      'Qty',
      'Realized PnL (INR)',
      'R-Multiple',
      'Thesis',
      'Lesson',
    ];
    const rows = journalEntries.map((j) => [
      j.entryDate,
      j.exitDate || '',
      j.ticker,
      j.direction,
      j.timeframe,
      SETUP_TYPE_LABELS[j.setupType],
      j.status,
      j.entryPrice,
      j.stopLoss,
      j.targetPrice,
      j.exitPrice ?? '',
      j.quantity,
      j.realizedPnl,
      j.rMultiple,
      `"${(j.thesis || '').replace(/"/g, '""')}"`,
      `"${(j.lesson || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stoxify_smc_journal_${todayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('SMC Trade Journal exported to CSV.');
  };

  return (
    <div className="space-y-4">
      {/* Unified Performance Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 grid grid-cols-2 lg:grid-cols-5 gap-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
        <div className="pt-1 lg:pt-0">
          <div className="text-[11px] text-slate-500">Logged Trades</div>
          <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-0.5">
            {journalStats.total}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            {journalStats.openCount} Open · {journalStats.closedCount} Closed
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-[11px] text-slate-500">Closed Win Rate</div>
          <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-0.5">
            {journalStats.winRate !== null ? `${journalStats.winRate.toFixed(1)}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500">Resolved SMC trades</div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-[11px] text-slate-500">Avg R-Multiple</div>
          <div
            className={`text-lg font-bold font-mono-tabular mt-0.5 ${
              journalStats.avgR > 0
                ? 'text-emerald-700'
                : journalStats.avgR < 0
                  ? 'text-rose-700'
                  : 'text-slate-900'
            }`}
          >
            {journalStats.closedCount > 0
              ? `${journalStats.avgR >= 0 ? '+' : ''}${journalStats.avgR.toFixed(2)}R`
              : '—'}
          </div>
          <div className="text-[11px] text-slate-500">Expectancy per 1R</div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-[11px] text-slate-500">Net Realized P&amp;L</div>
          <div
            className={`text-lg font-bold font-mono-tabular mt-0.5 ${
              journalStats.netPnl > 0
                ? 'text-emerald-700'
                : journalStats.netPnl < 0
                  ? 'text-rose-700'
                  : 'text-slate-900'
            }`}
          >
            {formatINR(journalStats.netPnl)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            PF{' '}
            {journalStats.profitFactor !== null
              ? journalStats.profitFactor >= 99
                ? '∞'
                : journalStats.profitFactor.toFixed(2)
              : '—'}
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 pt-2 lg:pt-0 lg:pl-4">
          <div className="text-[11px] text-slate-500">Top SMC Edge</div>
          <div className="text-sm font-bold text-slate-900 mt-1 truncate">
            {journalStats.bestSetup ? SETUP_TYPE_LABELS[journalStats.bestSetup.type] : '—'}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            {journalStats.bestSetup
              ? `${journalStats.bestSetup.winRate.toFixed(0)}% · ${journalStats.bestSetup.avgR >= 0 ? '+' : ''}${journalStats.bestSetup.avgR.toFixed(2)}R`
              : 'Close trades to track'}
          </div>
        </div>
      </div>

      {/* Integrated Monthly P&L Calendar */}
      <OrderBlockPnlCalendar
        journalEntries={journalEntries}
        selectedDate={selectedCalendarDate}
        onSelectDate={setSelectedCalendarDate}
      />

      {/* Journal Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={journalSearch}
                onChange={(e) => setJournalSearch(e.target.value)}
                placeholder="Filter ticker or notes..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'OPEN', 'CLOSED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setJournalStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    journalStatusFilter === st
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'All' : st === 'OPEN' ? 'Open' : 'Closed'}
                </button>
              ))}
            </div>

            <select
              value={journalSetupFilter}
              onChange={(e) =>
                setJournalSetupFilter(e.target.value as 'ALL' | ObJournalSetupType)
              }
              aria-label="Filter by setup type"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="ALL">All SMC Setups</option>
              <option value="BULLISH_OB">Bullish OB Retest</option>
              <option value="BEARISH_OB">Bearish OB Retest</option>
              <option value="LIQUIDITY_SWEEP">Liquidity Sweep</option>
              <option value="FVG_BOS">FVG Fill + BOS</option>
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={journalEntries.length === 0}
              onClick={handleExportJournalCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => onOpenJournalModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Log SMC Trade
            </button>
          </div>
        </div>

        {filteredJournal.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <h4 className="text-sm font-semibold text-slate-900">
              {journalEntries.length === 0
                ? 'No SMC trades logged yet'
                : 'No journal entries match your filters'}
            </h4>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Log entries directly from any Order Block setup to track daily P&amp;L on the
              calendar, Win Rate, and R-Multiple expectancy.
            </p>
            {journalEntries.length === 0 && (
              <button
                type="button"
                onClick={() => onOpenJournalModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Log First SMC Trade
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 pl-5 pr-3">Date &amp; Stock</th>
                  <th className="py-2.5 px-3">SMC Setup</th>
                  <th className="py-2.5 px-3 text-right">Entry / SL / Target</th>
                  <th className="py-2.5 px-3 text-right">Exit / Qty</th>
                  <th className="py-2.5 px-3 text-right">P&amp;L / R-Multiple</th>
                  <th className="py-2.5 px-3">Thesis &amp; Lesson</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredJournal.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50">
                    <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">
                        {entry.ticker}{' '}
                        <span
                          className={
                            entry.direction === 'LONG' ? 'text-emerald-700' : 'text-rose-700'
                          }
                        >
                          · {entry.direction}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                        {entry.entryDate} · {entry.timeframe} · {entry.status}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-slate-700 font-medium">
                      {SETUP_TYPE_LABELS[entry.setupType]}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap">
                      <div className="text-slate-900">E ₹{entry.entryPrice.toFixed(1)}</div>
                      <div className="text-[11px] text-slate-500">
                        SL ₹{entry.stopLoss.toFixed(1)} · T ₹{entry.targetPrice.toFixed(1)}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap">
                      <div className="text-slate-900">
                        {entry.exitPrice ? `₹${entry.exitPrice.toFixed(1)}` : 'Open'}
                      </div>
                      <div className="text-[11px] text-slate-500">{entry.quantity} sh</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap">
                      {entry.status === 'CLOSED' ? (
                        <>
                          <div
                            className={`font-semibold ${
                              entry.realizedPnl >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {entry.realizedPnl >= 0 ? '+' : ''}
                            {formatINR(entry.realizedPnl)}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {entry.rMultiple >= 0 ? '+' : ''}
                            {entry.rMultiple.toFixed(2)}R
                          </div>
                        </>
                      ) : (
                        <span className="text-blue-700 font-medium">Active</span>
                      )}
                    </td>
                    <td className="py-3 px-3 max-w-[240px]">
                      {entry.thesis && (
                        <div className="text-slate-700 truncate" title={entry.thesis}>
                          {entry.thesis}
                        </div>
                      )}
                      {entry.lesson && (
                        <div
                          className="text-[11px] text-slate-500 truncate mt-0.5"
                          title={entry.lesson}
                        >
                          Lesson: {entry.lesson}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenJournalModal({
                              id: entry.id,
                              symbol: entry.symbol,
                              ticker: entry.ticker,
                              companyName: entry.companyName,
                              direction: entry.direction,
                              timeframe: entry.timeframe,
                              setupType: entry.setupType,
                              entryPrice: entry.entryPrice,
                              stopLoss: entry.stopLoss,
                              targetPrice: entry.targetPrice,
                              exitPrice: entry.exitPrice,
                              quantity: entry.quantity,
                              status: entry.status,
                              entryDate: entry.entryDate,
                              exitDate: entry.exitDate,
                              thesis: entry.thesis,
                              lesson: entry.lesson,
                            })
                          }
                          className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap shrink-0"
                        >
                          {entry.status === 'OPEN' ? 'Close / Edit' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          title="Delete Journal Entry"
                          onClick={() => void onDeleteJournalEntry(entry.id)}
                          className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
