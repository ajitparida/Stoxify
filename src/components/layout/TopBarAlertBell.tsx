import { useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  BellRing,
  CheckCheck,
  CandlestickChart,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { PriceAlertNotification } from '../../types/market';
import { formatINR } from '../../utils/portfolioAnalytics';

interface TopBarAlertBellProps {
  triggeredAlerts: PriceAlertNotification[];
  armedAlerts: PriceAlertNotification[];
  unreadCount: number;
  onAcknowledgeAll: () => Promise<void>;
  onInspectChart: (symbol: string, targetPrice?: number) => void;
  onRearmAlert: (symbol: string) => Promise<void>;
  onClearAlert: (symbol: string) => Promise<void>;
  onOpenWatchlistManager: () => void;
}

export function TopBarAlertBell({
  triggeredAlerts,
  armedAlerts,
  unreadCount,
  onAcknowledgeAll,
  onInspectChart,
  onRearmAlert,
  onClearAlert,
  onOpenWatchlistManager,
}: TopBarAlertBellProps) {
  const [open, setOpen] = useState(false);

  const totalCount = triggeredAlerts.length + armedAlerts.length;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          unreadCount > 0
            ? `Price alerts (${unreadCount} triggered unread)`
            : 'Price alerts'
        }
        title="Live Price Target Alerts"
        className={`relative inline-flex items-center justify-center min-h-[36px] min-w-[36px] px-2 rounded-lg border transition-colors ${
          unreadCount > 0
            ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
            : open
              ? 'bg-slate-100 border-slate-300 text-slate-900'
              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        {unreadCount > 0 ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
        {unreadCount > 0 ? (
          <span className="ml-1 font-mono-tabular text-[11px] font-bold leading-none">
            {unreadCount}
          </span>
        ) : armedAlerts.length > 0 ? (
          <span className="ml-1 font-mono-tabular text-[11px] font-medium text-slate-500 leading-none">
            {armedAlerts.length}
          </span>
        ) : null}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />

          <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-14 sm:top-full sm:mt-2 sm:w-[380px] z-50 bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[75vh]">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/80">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900">Price Target Alerts</div>
                <div className="text-[11px] text-slate-500 font-mono-tabular">
                  {triggeredAlerts.length} triggered · {armedAlerts.length} armed
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void onAcknowledgeAll()}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                  >
                    <CheckCheck className="w-3.5 h-3.5" /> Mark Seen
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1 text-slate-500 hover:text-slate-900 rounded"
                  aria-label="Close alert panel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {totalCount === 0 ? (
                <div className="py-10 px-5 text-center space-y-2.5">
                  <p className="text-xs font-medium text-slate-800">No price target alerts armed</p>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Set Above or Below price targets on any Watchlist stock to get an in-app toast and alert bell notification when live quotes cross your level.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onOpenWatchlistManager();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" /> Manage Watchlist Alerts
                  </button>
                </div>
              ) : (
                <>
                  {triggeredAlerts.length > 0 && (
                    <div className="p-2.5 space-y-1.5">
                      <div className="px-1.5 text-[11px] font-semibold text-red-700">
                        Triggered Alerts ({triggeredAlerts.length})
                      </div>
                      {triggeredAlerts.map((alert) => (
                        <div
                          key={alert.id}
                          className={`p-2.5 rounded-lg border transition-colors ${
                            !alert.acknowledged
                              ? 'bg-amber-50/70 border-amber-200'
                              : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                                {alert.direction === 'ABOVE' ? (
                                  <ArrowUpRight className="w-3.5 h-3.5 text-green-700 shrink-0" />
                                ) : (
                                  <ArrowDownRight className="w-3.5 h-3.5 text-red-700 shrink-0" />
                                )}
                                <span className="truncate">{alert.ticker}</span>
                                <span className="text-[11px] font-normal text-slate-500">
                                  {alert.source === 'order_block' ? 'OB Zone' : 'Watchlist'}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 font-mono-tabular mt-0.5">
                                Hit {alert.direction === 'ABOVE' ? '≥' : '≤'}{' '}
                                {formatINR(alert.targetPrice)}
                                {alert.livePrice !== null && (
                                  <span className="ml-1.5 font-semibold text-slate-900">
                                    · LTP {formatINR(alert.livePrice)}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpen(false);
                                  onInspectChart(alert.symbol, alert.targetPrice);
                                }}
                                title="Open live chart"
                                className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-md"
                              >
                                <CandlestickChart className="w-3.5 h-3.5" />
                              </button>
                              {alert.source === 'watchlist' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void onRearmAlert(alert.symbol)}
                                    title="Re-arm alert"
                                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void onClearAlert(alert.symbol)}
                                    title="Clear alert"
                                    className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {armedAlerts.length > 0 && (
                    <div className="p-2.5 space-y-1.5">
                      <div className="px-1.5 text-[11px] font-semibold text-slate-500">
                        Armed Targets ({armedAlerts.length})
                      </div>
                      {armedAlerts.map((alert) => (
                        <div
                          key={alert.id}
                          className="p-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setOpen(false);
                                onInspectChart(alert.symbol, alert.targetPrice);
                              }}
                              className="flex-1 min-w-0 text-left"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-slate-900 truncate">
                                  {alert.ticker}
                                </span>
                                <span className="font-mono-tabular font-medium text-slate-700 shrink-0">
                                  {alert.direction === 'ABOVE' ? '≥' : '≤'}{' '}
                                  {formatINR(alert.targetPrice)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                                <span>
                                  {alert.livePrice !== null
                                    ? `LTP ${formatINR(alert.livePrice)}`
                                    : 'Waiting quote'}
                                </span>
                                {alert.distancePct !== null && (
                                  <span>
                                    {alert.distancePct >= 0 ? '+' : ''}
                                    {alert.distancePct.toFixed(1)}% away
                                  </span>
                                )}
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => void onClearAlert(alert.symbol)}
                              title="Clear target alert"
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="px-3.5 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">Evaluated on live quote sync</span>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenWatchlistManager();
                }}
                className="text-[11px] font-semibold text-blue-700 hover:underline whitespace-nowrap"
              >
                Edit Targets →
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
