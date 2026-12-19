import { AlertTriangle, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { formatINR } from '../../utils/portfolioAnalytics';
import type { BasketDriftAlert } from './sipBasketHelpers';

interface SipDriftAlertsPanelProps {
  driftAlerts: BasketDriftAlert[];
  onExportAlertCsv: (alert: BasketDriftAlert) => void;
  onMarkAlertRebalanced: (alert: BasketDriftAlert) => Promise<void>;
}

export function SipDriftAlertsPanel({
  driftAlerts,
  onExportAlertCsv,
  onMarkAlertRebalanced,
}: SipDriftAlertsPanelProps) {
  if (driftAlerts.length === 0) return null;

  return (
    <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Monthly Rebalance Alert · {driftAlerts.length}{' '}
              {driftAlerts.length === 1
                ? 'Saved Basket Needs Attention'
                : 'Saved Baskets Need Attention'}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Target weights shifted due to the active market regime or actual portfolio drift.
              Update your next monthly SIP orders below.
            </p>
          </div>
        </div>
      </div>

      <div className="divide-y divide-amber-200/80 border-t border-amber-200/80">
        {driftAlerts.map((alert) => (
          <div key={alert.basket.id} className="pt-4 first:pt-3 pb-1 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  {alert.basket.name}{' '}
                  <span className="font-normal text-slate-500">
                    · {formatINR(alert.basket.monthlyAmount)}/mo · Max drift {alert.maxDriftPct}%
                  </span>
                </div>
                <div className="text-xs text-amber-900 mt-0.5">{alert.reason}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onExportAlertCsv(alert)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Export Shift CSV
                </button>
                <button
                  type="button"
                  onClick={() => void onMarkAlertRebalanced(alert)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Apply New Target Weights
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {alert.adjustments.slice(0, 6).map((adj) => {
                const isIncrease = adj.deltaPct > 0;
                return (
                  <div
                    key={adj.schemeCode}
                    className="bg-white border border-amber-200/80 rounded-lg px-3 py-2 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{adj.label}</div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular">
                        {adj.currentPct}% → {adj.targetPct}%
                      </div>
                    </div>
                    <div
                      className={`text-right font-mono-tabular font-semibold shrink-0 ${
                        isIncrease ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      <div>
                        {isIncrease ? '+' : ''}
                        {adj.deltaPct}%
                      </div>
                      <div className="text-[11px] font-normal">
                        {isIncrease ? '+' : '-'}
                        {formatINR(Math.abs(adj.deltaRupees))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
