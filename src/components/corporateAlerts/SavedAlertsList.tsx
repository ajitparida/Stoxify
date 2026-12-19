import { Bookmark, LineChart } from 'lucide-react';
import type { SavedCorporateAlertRecord } from '../../types/market';
import { CATEGORY_META, formatRelativeDate } from './corporateAlertsHelpers';

interface SavedAlertsListProps {
  savedAlerts: SavedCorporateAlertRecord[];
  onOpenChart: (symbol: string) => void;
  onDeleteSavedAlert: (alertId: string) => Promise<void>;
}

export function SavedAlertsList({
  savedAlerts,
  onOpenChart,
  onDeleteSavedAlert,
}: SavedAlertsListProps) {
  if (savedAlerts.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
        <Bookmark className="w-6 h-6 text-slate-400 mx-auto" />
        <div className="text-sm font-semibold text-slate-900">No saved corporate alerts yet</div>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Bookmark any earnings result, dividend notice, or WhatsApp-dispatched filing from the live
          feed to keep it synced here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {savedAlerts.map((saved) => (
        <div key={saved.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
              <span className="font-bold font-mono-tabular text-slate-900 text-sm">
                {saved.ticker}
              </span>
              <span>{saved.companyName}</span>
              <span aria-hidden="true">·</span>
              <span>{CATEGORY_META[saved.category]?.shortLabel || saved.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{formatRelativeDate(saved.publishedAt)}</span>
              {saved.whatsappStatus !== 'NONE' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-700 font-medium">
                    WhatsApp {saved.whatsappStatus}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenChart(saved.symbol)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <LineChart className="w-3.5 h-3.5" />
                Chart
              </button>
              <button
                type="button"
                onClick={() => void onDeleteSavedAlert(saved.id)}
                className="px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-red-700 whitespace-nowrap shrink-0"
              >
                Remove
              </button>
            </div>
          </div>

          <div className="text-sm font-semibold text-slate-900">{saved.headline}</div>
          {saved.keyMetricText && (
            <div className="text-xs font-mono-tabular text-slate-700 bg-slate-50 rounded-lg px-3 py-2">
              {saved.keyMetricText}
            </div>
          )}
          <p className="text-xs text-slate-600 leading-relaxed">{saved.summary}</p>
        </div>
      ))}
    </div>
  );
}
