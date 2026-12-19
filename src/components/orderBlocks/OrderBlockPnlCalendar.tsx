import { useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ObJournalEntryRecord } from '../../types/market';
import { formatINR } from '../../utils/portfolioAnalytics';
import { formatCompactInr, MONTH_NAMES, WEEKDAYS } from './orderBlockHelpers';

interface OrderBlockPnlCalendarProps {
  journalEntries: ObJournalEntryRecord[];
  selectedDate: string | null;
  onSelectDate: (iso: string | null) => void;
}

export function OrderBlockPnlCalendar({
  journalEntries,
  selectedDate,
  onSelectDate,
}: OrderBlockPnlCalendarProps) {
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const calendarGrid = useMemo(() => {
    const { year, month } = calendarMonth;
    const dailyMap = new Map<
      string,
      { pnl: number; count: number; closedCount: number; totalR: number }
    >();
    let monthPnl = 0;
    let monthTrades = 0;

    for (const e of journalEntries) {
      const key = e.status === 'CLOSED' && e.exitDate ? e.exitDate : e.entryDate;
      if (!key || key.length < 10) continue;
      const cur = dailyMap.get(key) ?? { pnl: 0, count: 0, closedCount: 0, totalR: 0 };
      cur.count += 1;
      if (e.status === 'CLOSED') {
        cur.closedCount += 1;
        cur.pnl += e.realizedPnl;
        cur.totalR += e.rMultiple;
      }
      dailyMap.set(key, cur);

      const [ey, em] = key.split('-').map(Number);
      if (ey === year && em - 1 === month) {
        monthTrades += 1;
        if (e.status === 'CLOSED') monthPnl += e.realizedPnl;
      }
    }

    const firstDay = new Date(year, month, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{
      iso: string | null;
      dayNum: number | null;
      pnl: number;
      count: number;
      closedCount: number;
      totalR: number;
    }> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ iso: null, dayNum: null, pnl: 0, count: 0, closedCount: 0, totalR: 0 });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const stats = dailyMap.get(iso);
      cells.push({
        iso,
        dayNum: d,
        pnl: stats?.pnl ?? 0,
        count: stats?.count ?? 0,
        closedCount: stats?.closedCount ?? 0,
        totalR: stats?.totalR ?? 0,
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ iso: null, dayNum: null, pnl: 0, count: 0, closedCount: 0, totalR: 0 });
    }

    return { cells, monthPnl, monthTrades };
  }, [calendarMonth, journalEntries]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-slate-500" />
          <h3 className="text-sm font-semibold text-slate-900">
            {MONTH_NAMES[calendarMonth.month]} {calendarMonth.year} P&amp;L Calendar
          </h3>
          <span className="text-xs font-mono-tabular text-slate-500">
            · {calendarGrid.monthTrades} trades ·{' '}
            <strong
              className={
                calendarGrid.monthPnl > 0
                  ? 'text-emerald-700'
                  : calendarGrid.monthPnl < 0
                    ? 'text-rose-700'
                    : 'text-slate-700'
              }
            >
              {formatINR(calendarGrid.monthPnl)}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {selectedDate && (
            <button
              type="button"
              onClick={() => onSelectDate(null)}
              className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap shrink-0"
            >
              Clear {selectedDate}
            </button>
          )}
          <button
            type="button"
            aria-label="Previous month"
            onClick={() =>
              setCalendarMonth((m) =>
                m.month === 0
                  ? { year: m.year - 1, month: 11 }
                  : { year: m.year, month: m.month - 1 }
              )
            }
            className="p-1.5 text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() =>
              setCalendarMonth((m) =>
                m.month === 11
                  ? { year: m.year + 1, month: 0 }
                  : { year: m.year, month: m.month + 1 }
              )
            }
            className="p-1.5 text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-500">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {calendarGrid.cells.map((cell, idx) => {
          if (!cell.iso || !cell.dayNum) {
            return <div key={`empty_${idx}`} className="h-14 rounded-lg bg-slate-50/40" />;
          }
          const isSelected = selectedDate === cell.iso;
          const hasActivity = cell.count > 0;
          const isProfit = cell.closedCount > 0 && cell.pnl > 0;
          const isLoss = cell.closedCount > 0 && cell.pnl < 0;

          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => onSelectDate(selectedDate === cell.iso ? null : cell.iso)}
              className={`h-14 px-2 py-1.5 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                isSelected
                  ? 'border-blue-600 ring-1 ring-blue-600 bg-blue-50/40'
                  : isProfit
                    ? 'bg-emerald-50/70 border-emerald-200 hover:bg-emerald-50'
                    : isLoss
                      ? 'bg-rose-50/70 border-rose-200 hover:bg-rose-50'
                      : hasActivity
                        ? 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        : 'bg-white border-slate-100 hover:border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-[11px] font-mono-tabular text-slate-500">{cell.dayNum}</span>
                {hasActivity && (
                  <span className="text-[10px] font-mono-tabular text-slate-500">
                    {cell.count}t
                  </span>
                )}
              </div>
              {cell.closedCount > 0 ? (
                <div
                  className={`text-[11px] font-mono-tabular font-bold truncate ${
                    cell.pnl >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatCompactInr(cell.pnl)}
                </div>
              ) : hasActivity ? (
                <div className="text-[10px] text-blue-700 font-medium truncate">Open</div>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
