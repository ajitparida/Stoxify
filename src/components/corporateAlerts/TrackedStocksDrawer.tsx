import { useEffect, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';
import type {
  CorporateAlertCategory,
  CorporateAlertPrefsRecord,
  SearchResultItem,
} from '../../types/market';
import {
  CATEGORY_META,
  DEFAULT_CORPORATE_ALERT_PREFS,
  type CorporateAlertPrefsDraft,
} from './corporateAlertsHelpers';

interface TrackedStocksDrawerProps {
  prefs: CorporateAlertPrefsRecord | CorporateAlertPrefsDraft;
  portfolioCount: number;
  watchlistCount: number;
  isBeginner: boolean;
  prefsSaving: boolean;
  onPersistPrefs: (patch: Partial<CorporateAlertPrefsDraft>, toast?: string) => Promise<void>;
  onToggleCategory: (cat: CorporateAlertCategory) => Promise<void>;
  onAddCustomSymbol: (rawSym: string) => Promise<void>;
  onRemoveCustomSymbol: (sym: string) => Promise<void>;
  onClose: () => void;
}

export function TrackedStocksDrawer({
  prefs,
  portfolioCount,
  watchlistCount,
  isBeginner,
  prefsSaving,
  onPersistPrefs,
  onToggleCategory,
  onAddCustomSymbol,
  onRemoveCustomSymbol,
  onClose,
}: TrackedStocksDrawerProps) {
  const [tickerQuery, setTickerQuery] = useState('');
  const [tickerResults, setTickerResults] = useState<SearchResultItem[]>([]);
  const [tickerSearching, setTickerSearching] = useState(false);

  useEffect(() => {
    const q = tickerQuery.trim();
    if (q.length < 2) {
      setTickerResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setTickerSearching(true);
      try {
        const res = await apiFetch(`/api/market/search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = (await res.json()) as { results?: SearchResultItem[] };
          setTickerResults((data.results || []).slice(0, 6));
        }
      } catch {
        setTickerResults([]);
      } finally {
        setTickerSearching(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [tickerQuery]);

  const handleSubmitSymbol = async (rawSym: string) => {
    setTickerQuery('');
    setTickerResults([]);
    await onAddCustomSymbol(rawSym);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Tracked Stocks &amp; Event Subscriptions
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Auto-sync your Stoxify holdings and watchlist, add custom tickers, and choose which
            corporate events appear.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-slate-700"
          aria-label="Close tracked stocks drawer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
        <div className="space-y-3">
          <div className="text-xs font-semibold text-slate-900">Auto-Sync Sources</div>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.autoSyncPortfolio}
                onChange={(e) => void onPersistPrefs({ autoSyncPortfolio: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span>
                Equity Holdings (<strong className="font-mono-tabular">{portfolioCount}</strong>)
              </span>
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.autoSyncWatchlist}
                onChange={(e) => void onPersistPrefs({ autoSyncWatchlist: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span>
                Watchlist (<strong className="font-mono-tabular">{watchlistCount}</strong>)
              </span>
            </label>
          </div>

          <div className="pt-1">
            <div className="text-xs font-semibold text-slate-900 mb-2">Event Categories</div>
            <div className="flex flex-wrap gap-2">
              {(
                ['EARNINGS', 'DIVIDEND', 'SPLIT', 'BONUS', 'BUYBACK'] as CorporateAlertCategory[]
              ).map((cat) => {
                const active = (
                  prefs.enabledCategories || DEFAULT_CORPORATE_ALERT_PREFS.enabledCategories
                ).includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => void onToggleCategory(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {isBeginner ? CATEGORY_META[cat].beginnerLabel : CATEGORY_META[cat].label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="text-xs font-semibold text-slate-900">
            Add Custom NSE/BSE Stock to Alerts
          </div>
          <div className="relative">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tickerQuery}
                  onChange={(e) => setTickerQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && tickerQuery.trim()) {
                      e.preventDefault();
                      void handleSubmitSymbol(tickerQuery);
                    }
                  }}
                  placeholder="Search NSE/BSE ticker (e.g. TATAMOTORS, TITAN)..."
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                />
              </div>
              <button
                type="button"
                onClick={() => void handleSubmitSymbol(tickerQuery)}
                disabled={!tickerQuery.trim() || prefsSaving}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Track
              </button>
            </div>

            {tickerResults.length > 0 && (
              <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-sm divide-y divide-slate-100">
                {tickerResults.map((item) => (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => void handleSubmitSymbol(item.symbol)}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-slate-900 font-mono-tabular">
                      {item.ticker}
                    </span>
                    <span className="text-slate-500 truncate flex-1">{item.name}</span>
                    <span className="text-[11px] text-slate-400 shrink-0">{item.exchange}</span>
                  </button>
                ))}
              </div>
            )}
            {tickerSearching && (
              <div className="text-[11px] text-slate-400 mt-1">Searching NSE/BSE catalog...</div>
            )}
          </div>

          {(prefs.customSymbols || []).length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {(prefs.customSymbols || []).map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => void onRemoveCustomSymbol(sym)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono-tabular text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors"
                  title="Remove from custom alerts"
                >
                  <span>{sym.replace(/\.(NS|BO)$/, '')}</span>
                  <X className="w-3 h-3" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
