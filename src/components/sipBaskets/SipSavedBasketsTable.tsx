import { Pause, Play, Trash2 } from 'lucide-react';
import type { SavedSipBasketRecord } from '../../types/market';
import { formatINR } from '../../utils/portfolioAnalytics';
import { regimeShortLabel, type BasketDriftAlert } from './sipBasketHelpers';

interface SipSavedBasketsTableProps {
  savedBaskets: SavedSipBasketRecord[];
  totalActiveMonthlySip: number;
  driftAlerts: BasketDriftAlert[];
  onEditSavedBasket: (saved: SavedSipBasketRecord) => void;
  onToggleStatus: (basketId: string, nextStatus: 'ACTIVE' | 'PAUSED') => Promise<void>;
  onDeleteBasket: (basketId: string) => Promise<void>;
}

export function SipSavedBasketsTable({
  savedBaskets,
  totalActiveMonthlySip,
  driftAlerts,
  onEditSavedBasket,
  onToggleStatus,
  onDeleteBasket,
}: SipSavedBasketsTableProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Your Saved SIP Basket Plans ({savedBaskets.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {totalActiveMonthlySip > 0
              ? `Active monthly commitment: ${formatINR(totalActiveMonthlySip)}/mo · Checked automatically for monthly regime drift`
              : 'Save any horizon or custom basket above to track monthly splits and receive rebalance drift alerts'}
          </p>
        </div>
      </div>

      {savedBaskets.length === 0 ? (
        <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
          No saved SIP basket plans yet. Choose a horizon basket or build a custom percentage basket
          above and click <span className="font-semibold text-slate-700">Save Active SIP Plan</span>
          .
        </div>
      ) : (
        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-3">Basket Plan</th>
                <th className="py-2.5 px-3">Mode &amp; Schedule</th>
                <th className="py-2.5 px-3 text-right">Commitment</th>
                <th className="py-2.5 px-3">Allocation Mix</th>
                <th className="py-2.5 px-3">Drift Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {savedBaskets.map((saved) => {
                const matchingAlert = driftAlerts.find((a) => a.basket.id === saved.id);
                return (
                  <tr key={saved.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">{saved.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {saved.rebalanceMode === 'DYNAMIC_MONTHLY'
                          ? 'Dynamic Monthly'
                          : 'Static Fixed'}{' '}
                        · Last synced {saved.lastRebalancedDate}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                      {saved.investmentMode === 'SIP'
                        ? `Monthly SIP · ${saved.sipDay}th`
                        : 'Lumpsum'}
                      <div className="text-[11px] text-slate-500">
                        {saved.status === 'ACTIVE' ? 'Active' : 'Paused'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                      {formatINR(saved.monthlyAmount)}
                      {saved.investmentMode === 'SIP' ? '/mo' : ''}
                    </td>
                    <td className="py-3 px-3 min-w-[200px]">
                      <div className="flex h-2 w-44 overflow-hidden rounded bg-slate-100 mb-1">
                        {saved.sleeves.map((s) => (
                          <div
                            key={s.schemeCode}
                            style={{ width: `${s.targetWeightPct}%`, backgroundColor: s.color }}
                            title={`${s.label}: ${s.targetWeightPct}%`}
                          />
                        ))}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular">
                        {saved.sleeves.length} Direct funds ·{' '}
                        {regimeShortLabel(saved.lastRebalancedRegime)}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {saved.status === 'PAUSED' ? (
                        <span className="text-slate-500">Paused</span>
                      ) : matchingAlert ? (
                        <span className="font-semibold text-amber-700">
                          Rebalance Due ({matchingAlert.maxDriftPct}% drift)
                        </span>
                      ) : (
                        <span className="font-medium text-green-700">Aligned</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditSavedBasket(saved)}
                          className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void onToggleStatus(
                              saved.id,
                              saved.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE'
                            )
                          }
                          className="p-1 text-slate-500 hover:text-slate-900"
                          title={saved.status === 'ACTIVE' ? 'Pause SIP plan' : 'Resume SIP plan'}
                        >
                          {saved.status === 'ACTIVE' ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteBasket(saved.id)}
                          className="p-1 text-slate-400 hover:text-red-600"
                          title="Delete saved basket"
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
