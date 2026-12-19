import { BookOpen, CandlestickChart, Layers, Trash2 } from 'lucide-react';
import type { ObSetupStatus, ObTimeframe, SavedObSetupRecord } from '../../types/market';
import type { JournalPrefill } from './orderBlockHelpers';

interface OrderBlockSetupsTabProps {
  savedSetups: SavedObSetupRecord[];
  candidateLtpMap: Map<string, number>;
  onBrowseScanner: () => void;
  onUpdateSetup: (
    setupId: string,
    patch: { status?: ObSetupStatus; notes?: string }
  ) => Promise<void>;
  onDeleteSetup: (setupId: string) => Promise<void>;
  onInspectSetupChart: (symbol: string, timeframe: ObTimeframe) => void;
  onOpenJournalModal: (prefill?: JournalPrefill) => void;
}

export function OrderBlockSetupsTab({
  savedSetups,
  candidateLtpMap,
  onBrowseScanner,
  onUpdateSetup,
  onDeleteSetup,
  onInspectSetupChart,
  onOpenJournalModal,
}: OrderBlockSetupsTabProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Bookmarked Order Block Watchbook
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Live-monitored against current NSE quotes to flag zone entries, targets, or stop
            invalidations.
          </p>
        </div>
        <button
          type="button"
          onClick={onBrowseScanner}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 w-fit"
        >
          <Layers className="w-3.5 h-3.5" /> Browse X-Ray
        </button>
      </div>

      {savedSetups.length === 0 ? (
        <div className="py-16 px-6 text-center space-y-3">
          <h4 className="text-sm font-semibold text-slate-900">No saved Order Block setups yet</h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Click the bookmark icon on any Bullish or Bearish setup from the Market X-Ray boards or
            quick chart popup to track zone entries and targets live.
          </p>
          <button
            type="button"
            onClick={onBrowseScanner}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Open Market X-Ray
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
              <tr>
                <th className="py-2.5 pl-5 pr-3">Stock &amp; Setup</th>
                <th className="py-2.5 px-3 text-right">Live LTP</th>
                <th className="py-2.5 px-3 text-right">OB Zone</th>
                <th className="py-2.5 px-3 text-right">Entry / SL / Target</th>
                <th className="py-2.5 px-3">Live Zone Alert</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {savedSetups.map((setup) => {
                const livePrice = candidateLtpMap.get(setup.symbol) ?? null;
                let liveAlert = 'Awaiting quote';
                let alertColor = 'text-slate-500';
                if (livePrice !== null) {
                  const inZone = livePrice >= setup.zoneLow && livePrice <= setup.zoneHigh;
                  const hitTarget =
                    setup.bias === 'BULLISH'
                      ? livePrice >= setup.targetPrice
                      : livePrice <= setup.targetPrice;
                  const hitStop =
                    setup.bias === 'BULLISH'
                      ? livePrice <= setup.stopLoss
                      : livePrice >= setup.stopLoss;
                  if (hitTarget) {
                    liveAlert = 'Target Reached';
                    alertColor = 'text-emerald-700 font-semibold';
                  } else if (hitStop) {
                    liveAlert = 'Stop Breached';
                    alertColor = 'text-rose-700 font-semibold';
                  } else if (inZone) {
                    liveAlert = 'In OB Zone Now';
                    alertColor = 'text-blue-700 font-semibold';
                  } else {
                    const dist =
                      (Math.abs(livePrice - setup.entryPrice) / Math.max(1, livePrice)) * 100;
                    liveAlert = `${dist.toFixed(2)}% from entry`;
                    alertColor = dist <= 1.2 ? 'text-amber-700 font-medium' : 'text-slate-600';
                  }
                }

                return (
                  <tr key={setup.id} className="hover:bg-slate-50">
                    <td className="py-3 pl-5 pr-3">
                      <div className="font-semibold text-slate-900">
                        {setup.ticker}{' '}
                        <span
                          className={`font-medium ${
                            setup.bias === 'BULLISH' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          · {setup.bias === 'BULLISH' ? 'Long' : 'Short'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {setup.timeframe} · {setup.setupTag}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                      {livePrice !== null ? `₹${livePrice.toFixed(2)}` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                      ₹{setup.zoneLow.toFixed(1)}–{setup.zoneHigh.toFixed(1)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap">
                      <div className="text-slate-900">E ₹{setup.entryPrice.toFixed(1)}</div>
                      <div className="text-[11px] text-slate-500">
                        SL ₹{setup.stopLoss.toFixed(1)} · T ₹{setup.targetPrice.toFixed(1)} (
                        {setup.riskReward}R)
                      </div>
                    </td>
                    <td className={`py-3 px-3 whitespace-nowrap ${alertColor}`}>{liveAlert}</td>
                    <td className="py-3 px-3">
                      <select
                        value={setup.status}
                        onChange={(e) =>
                          void onUpdateSetup(setup.id, {
                            status: e.target.value as ObSetupStatus,
                          })
                        }
                        aria-label="Setup status"
                        className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-800"
                      >
                        <option value="WATCHING">Watching</option>
                        <option value="TRIGGERED">Triggered</option>
                        <option value="COMPLETED">Completed</option>
                        <option value="INVALIDATED">Invalidated</option>
                      </select>
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          title="Inspect SMC Chart"
                          onClick={() => onInspectSetupChart(setup.symbol, setup.timeframe)}
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md"
                        >
                          <CandlestickChart className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Log Trade to Journal"
                          onClick={() =>
                            onOpenJournalModal({
                              symbol: setup.symbol,
                              ticker: setup.ticker,
                              companyName: setup.companyName,
                              direction: setup.bias === 'BULLISH' ? 'LONG' : 'SHORT',
                              timeframe: setup.timeframe,
                              setupType: setup.bias === 'BULLISH' ? 'BULLISH_OB' : 'BEARISH_OB',
                              entryPrice: setup.entryPrice,
                              stopLoss: setup.stopLoss,
                              targetPrice: setup.targetPrice,
                              thesis: setup.setupTag,
                            })
                          }
                          className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-md"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete Setup"
                          onClick={() => void onDeleteSetup(setup.id)}
                          className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
