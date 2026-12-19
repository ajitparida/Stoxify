import { Bell, Search } from 'lucide-react';
import type { CorporateAlertItem, SavedCorporateAlertRecord } from '../../types/market';
import { SavedAlertsList } from './SavedAlertsList';
import { CorporateAlertCard } from './CorporateAlertCard';

export type AlertsFilterTab = 'ALL' | 'EARNINGS' | 'ACTIONS' | 'SAVED';

interface CorporateAlertsFeedSectionProps {
  activeTab: AlertsFilterTab;
  onChangeActiveTab: (tab: AlertsFilterTab) => void;
  scopeFilter: 'TRACKED' | 'ALL_MARKET';
  onChangeScopeFilter: (scope: 'TRACKED' | 'ALL_MARKET') => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  totalTrackedCount: number;
  trackedMatchesCount: number;
  savedAlerts: SavedCorporateAlertRecord[];
  savedIdSet: Set<string>;
  savedById: Map<string, SavedCorporateAlertRecord>;
  mergedAlertsCount: number;
  visibleAlerts: CorporateAlertItem[];
  feedLoading: boolean;
  feedError: string | null;
  isBeginner: boolean;
  whatsappConfigured: boolean;
  sendingAlertId: string | null;
  summarizingId: string | null;
  onRetryFeed: () => void;
  onQuickAddFlagship: () => void;
  onOpenTrackedPanel: () => void;
  onOpenPdfPanel: () => void;
  onDispatchWhatsApp: (alert: CorporateAlertItem) => Promise<void>;
  onSummarizeAlert: (alert: CorporateAlertItem) => Promise<void>;
  onSaveAlert: (alert: CorporateAlertItem) => Promise<void>;
  onDeleteSavedAlert: (alertId: string) => Promise<void>;
  onOpenChart: (symbol: string) => void;
}

export function CorporateAlertsFeedSection({
  activeTab,
  onChangeActiveTab,
  scopeFilter,
  onChangeScopeFilter,
  searchQuery,
  onChangeSearchQuery,
  totalTrackedCount,
  trackedMatchesCount,
  savedAlerts,
  savedIdSet,
  savedById,
  mergedAlertsCount,
  visibleAlerts,
  feedLoading,
  feedError,
  isBeginner,
  whatsappConfigured,
  sendingAlertId,
  summarizingId,
  onRetryFeed,
  onQuickAddFlagship,
  onOpenTrackedPanel,
  onOpenPdfPanel,
  onDispatchWhatsApp,
  onSummarizeAlert,
  onSaveAlert,
  onDeleteSavedAlert,
  onOpenChart,
}: CorporateAlertsFeedSectionProps) {
  return (
    <>
      {/* Segmented Category Tabs + Scope Switch + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { key: 'ALL', label: 'All Alerts' },
                { key: 'EARNINGS', label: isBeginner ? 'Quarterly Results' : 'Earnings' },
                { key: 'ACTIONS', label: 'Dividends & Splits' },
                { key: 'SAVED', label: `Saved (${savedAlerts.length})` },
              ] as Array<{ key: AlertsFilterTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => onChangeActiveTab(tab.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab !== 'SAVED' && totalTrackedCount > 0 && (
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeScopeFilter('TRACKED')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  scopeFilter === 'TRACKED'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Stocks ({trackedMatchesCount})
              </button>
              <button
                type="button"
                onClick={() => onChangeScopeFilter('ALL_MARKET')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  scopeFilter === 'ALL_MARKET'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Market
              </button>
            </div>
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Filter ticker or headline..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
          />
        </div>
      </div>

      {/* Zero-Tracked Quick Starter Banner */}
      {totalTrackedCount === 0 && activeTab !== 'SAVED' && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Showing Indian market highlights because your portfolio, watchlist, and custom alert
            list are empty.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onQuickAddFlagship}
              className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Track Top 5 Nifty Leaders
            </button>
            <button
              type="button"
              onClick={onOpenTrackedPanel}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Add Custom Stocks
            </button>
          </div>
        </div>
      )}

      {/* Error State */}
      {feedError && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800">
          <span>{feedError}</span>
          <button
            type="button"
            onClick={onRetryFeed}
            className="px-3 py-1 bg-white border border-red-200 rounded-md font-medium hover:bg-red-100 whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Saved Alerts Tab */}
      {activeTab === 'SAVED' ? (
        <SavedAlertsList
          savedAlerts={savedAlerts}
          onOpenChart={onOpenChart}
          onDeleteSavedAlert={onDeleteSavedAlert}
        />
      ) : feedLoading && mergedAlertsCount === 0 ? (
        /* Structured Loading Skeletons */
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 animate-pulse"
            >
              <div className="h-4 w-56 bg-slate-100 rounded" />
              <div className="h-4 w-3/4 bg-slate-100 rounded" />
              <div className="h-14 w-full bg-slate-50 rounded-lg" />
              <div className="h-3 w-2/3 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : visibleAlerts.length === 0 ? (
        /* Clean Empty State */
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Bell className="w-6 h-6 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-900">
            No matching filings in this filter
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {scopeFilter === 'TRACKED'
              ? 'None of your currently tracked stocks have announcements in this category right now. Switch to All Market or upload a BSE/NSE filing PDF.'
              : 'Try clearing your search filter or refreshing live exchange feeds.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {scopeFilter === 'TRACKED' && (
              <button
                type="button"
                onClick={() => onChangeScopeFilter('ALL_MARKET')}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Show All Market Alerts
              </button>
            )}
            <button
              type="button"
              onClick={onOpenPdfPanel}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Summarize Filing PDF
            </button>
          </div>
        </div>
      ) : (
        /* Single-Elevation Tijori-Style Alert Cards */
        <div className="space-y-3">
          {visibleAlerts.map((alert) => (
            <CorporateAlertCard
              key={alert.id}
              alert={alert}
              isBeginner={isBeginner}
              isSaved={savedIdSet.has(alert.id)}
              savedMeta={savedById.get(alert.id)}
              whatsappConfigured={whatsappConfigured}
              sending={sendingAlertId === alert.id}
              summarizing={summarizingId === alert.id}
              onDispatchWhatsApp={onDispatchWhatsApp}
              onSummarizeAlert={onSummarizeAlert}
              onToggleSave={(item, currentlySaved) =>
                currentlySaved ? onDeleteSavedAlert(item.id) : onSaveAlert(item)
              }
              onOpenChart={onOpenChart}
            />
          ))}
        </div>
      )}
    </>
  );
}
