import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiFetch } from '../../utils/apiClient';
import type { SearchResultItem } from '../../types/market';

interface ChartSymbolSearchBarProps {
  symbol: string;
  onSelectSymbol: (symbol: string) => void;
  onClearOverlay?: () => void;
}

const QUICK_SYMBOLS = [
  { sym: '^NSEI', label: 'NIFTY 50' },
  { sym: '^BSESN', label: 'SENSEX' },
  { sym: '^NSEBANK', label: 'BANKNIFTY' },
  { sym: 'RELIANCE.NS', label: 'RELIANCE' },
  { sym: 'HDFCBANK.NS', label: 'HDFCBANK' },
  { sym: 'TCS.NS', label: 'TCS' },
];

export function ChartSymbolSearchBar({
  symbol,
  onSelectSymbol,
  onClearOverlay,
}: ChartSymbolSearchBarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (!searchOpen) return;
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/market/search?q=${encodeURIComponent(searchQuery)}`);
        if (res.ok) {
          const json = (await res.json()) as { results: SearchResultItem[] };
          setSearchResults(json.results || []);
        }
      } catch {
        // Ignore transient search failures
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, searchOpen]);

  return (
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4">
      <div className="relative flex-1 max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onFocus={() => setSearchOpen(true)}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setSearchOpen(true);
          }}
          placeholder="Search any NSE/BSE ticker (e.g. RELIANCE, TMPV, TMCV, BEL)..."
          className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
        />
        {searchOpen && (
          <div
            className="fixed inset-0 z-20"
            onClick={() => setSearchOpen(false)}
            aria-hidden="true"
          />
        )}
        {searchOpen && searchResults.length > 0 && (
          <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-lg shadow-lg z-30 max-h-72 overflow-y-auto divide-y divide-slate-100">
            {searchResults.map((item, idx) => (
              <button
                key={`${item.symbol}_${idx}`}
                type="button"
                onClick={() => {
                  onSelectSymbol(item.symbol);
                  setSearchQuery('');
                  setSearchOpen(false);
                  onClearOverlay?.();
                }}
                className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {item.ticker}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{item.name}</div>
                </div>
                <div className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                  {item.exchange} · {item.sector}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 overflow-x-auto">
        {QUICK_SYMBOLS.map(({ sym, label }) => {
          const active = symbol === sym;
          return (
            <button
              key={sym}
              type="button"
              onClick={() => {
                onSelectSymbol(sym);
                onClearOverlay?.();
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
