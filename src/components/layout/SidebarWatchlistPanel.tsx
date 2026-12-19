import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  BellRing,
  GripVertical,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type {
  Exchange,
  MarketQuote,
  SearchResultItem,
  WatchlistAlertDirection,
  WatchlistRecord,
} from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';

interface SidebarWatchlistPanelProps {
  items: WatchlistRecord[];
  quotes: Record<string, MarketQuote>;
  onInspectChart: (symbol: string, targetPrice?: number) => void;
  onAddStock: (input: {
    symbol: string;
    companyName: string;
    exchange: Exchange;
    sector: string;
  }) => Promise<void>;
  onRemoveStock: (symbol: string) => Promise<void>;
  onMoveItem: (symbol: string, direction: 'up' | 'down') => Promise<void>;
  onReorder: (orderedSymbols: string[]) => Promise<void>;
  onSetAlert: (
    symbol: string,
    targetAlertPrice: number,
    alertDirection: WatchlistAlertDirection,
    meta?: { companyName?: string; exchange?: Exchange; sector?: string }
  ) => Promise<void>;
  onOpenImportModal?: () => void;
}

export function SidebarWatchlistPanel({
  items,
  quotes,
  onInspectChart,
  onAddStock,
  onRemoveStock,
  onMoveItem,
  onReorder,
  onSetAlert,
  onOpenImportModal,
}: SidebarWatchlistPanelProps) {
  const [addOpen, setAddOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);

  const [editingAlertSymbol, setEditingAlertSymbol] = useState<string | null>(null);
  const [alertPriceInput, setAlertPriceInput] = useState('');
  const [alertDirectionInput, setAlertDirectionInput] =
    useState<WatchlistAlertDirection>('ABOVE');
  const [savingAlert, setSavingAlert] = useState(false);

  const [draggingSymbol, setDraggingSymbol] = useState<string | null>(null);
  const [dragOverSymbol, setDragOverSymbol] = useState<string | null>(null);

  useEffect(() => {
    if (!addOpen) {
      setSearchQuery('');
      setSearchResults([]);
      return;
    }
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/market/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Search failed');
        const data = (await res.json()) as { results?: SearchResultItem[] };
        setSearchResults(Array.isArray(data.results) ? data.results.slice(0, 6) : []);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setSearchResults([]);
        }
      } finally {
        setSearching(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [addOpen, searchQuery]);

  const openAlertEditor = (item: WatchlistRecord) => {
    if (editingAlertSymbol === item.symbol) {
      setEditingAlertSymbol(null);
      return;
    }
    const q = quotes[item.symbol];
    const defaultPrice =
      item.targetAlertPrice && item.targetAlertPrice > 0
        ? item.targetAlertPrice
        : q?.price
          ? Number((q.price * 1.05).toFixed(2))
          : 0;
    setAlertPriceInput(defaultPrice > 0 ? String(defaultPrice) : '');
    setAlertDirectionInput(item.alertDirection === 'BELOW' ? 'BELOW' : 'ABOVE');
    setEditingAlertSymbol(item.symbol);
  };

  const handleSaveAlert = async (item: WatchlistRecord) => {
    const parsed = Number(alertPriceInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setSavingAlert(true);
    try {
      await onSetAlert(item.symbol, parsed, alertDirectionInput, {
        companyName: item.companyName,
        exchange: item.exchange,
        sector: item.sector,
      });
      setEditingAlertSymbol(null);
    } finally {
      setSavingAlert(false);
    }
  };

  const handleClearAlert = async (item: WatchlistRecord) => {
    setSavingAlert(true);
    try {
      await onSetAlert(item.symbol, 0, item.alertDirection === 'BELOW' ? 'BELOW' : 'ABOVE', {
        companyName: item.companyName,
        exchange: item.exchange,
        sector: item.sector,
      });
      setEditingAlertSymbol(null);
    } finally {
      setSavingAlert(false);
    }
  };

  const handleDropOnSymbol = async (targetSymbol: string) => {
    if (!draggingSymbol || draggingSymbol === targetSymbol) {
      setDraggingSymbol(null);
      setDragOverSymbol(null);
      return;
    }
    const symbols = items.map((i) => i.symbol);
    const fromIdx = symbols.indexOf(draggingSymbol);
    const toIdx = symbols.indexOf(targetSymbol);
    if (fromIdx !== -1 && toIdx !== -1) {
      const next = [...symbols];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      await onReorder(next);
    }
    setDraggingSymbol(null);
    setDragOverSymbol(null);
  };

  const existingSet = new Set(items.map((i) => i.symbol.toUpperCase()));

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-semibold text-slate-500">
          Watchlist ({items.length})
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAddOpen((prev) => !prev)}
            className="text-[11px] font-semibold text-blue-700 hover:underline inline-flex items-center gap-0.5 whitespace-nowrap"
          >
            {addOpen ? (
              <>
                <X className="w-3 h-3" /> Close
              </>
            ) : (
              <>
                <Plus className="w-3 h-3" /> Add
              </>
            )}
          </button>
          {onOpenImportModal && (
            <button
              type="button"
              onClick={onOpenImportModal}
              className="text-[11px] font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap"
              title="Import holdings CSV or screenshot"
            >
              <Upload className="w-3 h-3" /> Import
            </button>
          )}
        </div>
      </div>

      {/* Inline Add Search Bar */}
      {addOpen && (
        <div className="mb-2.5 p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Add NSE/BSE ticker..."
              autoFocus
              className="w-full pl-7 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
            />
          </div>
          {searching && (
            <div className="text-[11px] text-slate-400 px-1">Searching NSE/BSE...</div>
          )}
          {!searching && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
            <div className="text-[11px] text-slate-400 px-1">No matching ticker found.</div>
          )}
          {searchResults.length > 0 && (
            <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 bg-white border border-slate-200 rounded-md">
              {searchResults.map((res) => {
                const already = existingSet.has(res.symbol.toUpperCase());
                return (
                  <button
                    key={res.symbol}
                    type="button"
                    disabled={already}
                    onClick={async () => {
                      await onAddStock({
                        symbol: res.symbol,
                        companyName: res.name,
                        exchange: res.exchange,
                        sector: res.sector,
                      });
                      setSearchQuery('');
                      setSearchResults([]);
                      setAddOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-blue-50 disabled:opacity-50"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {res.ticker}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {res.name} · {res.exchange}
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-blue-700 shrink-0">
                      {already ? 'Added' : '+ Add'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Watchlist Items */}
      <div className="divide-y divide-slate-100 flex-1 overflow-y-auto pr-0.5">
        {items.length === 0 ? (
          <div className="py-6 text-center text-[11px] text-slate-400">
            Watchlist empty. Click &ldquo;+ Add&rdquo; above to track NSE/BSE stocks and price alerts.
          </div>
        ) : (
          items.map((item, idx) => {
            const q = quotes[item.symbol];
            const pos = (q?.changePercent ?? 0) >= 0;
            const ticker = item.symbol.replace(/\.(NS|BO)$/, '');
            const hasAlert = (item.targetAlertPrice ?? 0) > 0;
            const isTriggered = Boolean(item.alertTriggeredAt);
            const isEditingAlert = editingAlertSymbol === item.symbol;
            const isDragTarget = dragOverSymbol === item.symbol && draggingSymbol !== item.symbol;

            return (
              <div
                key={item.symbol}
                draggable
                onDragStart={() => setDraggingSymbol(item.symbol)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverSymbol !== item.symbol) {
                    setDragOverSymbol(item.symbol);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverSymbol === item.symbol) {
                    setDragOverSymbol(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleDropOnSymbol(item.symbol);
                }}
                onDragEnd={() => {
                  setDraggingSymbol(null);
                  setDragOverSymbol(null);
                }}
                className={`py-2 transition-colors ${
                  isDragTarget ? 'bg-blue-50/70' : ''
                }`}
              >
                <div className="group flex items-center justify-between gap-1.5 rounded px-1 hover:bg-slate-50">
                  <span
                    className="text-slate-300 hover:text-slate-500 cursor-grab shrink-0 hidden lg:inline-flex"
                    title="Drag to reorder"
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      onInspectChart(item.symbol, hasAlert ? item.targetAlertPrice : undefined)
                    }
                    className="flex-1 min-w-0 py-0.5 text-left flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{ticker}</div>
                      <div className="text-[10px] text-slate-500 truncate font-mono-tabular">
                        {hasAlert ? (
                          <span
                            className={
                              isTriggered
                                ? 'text-red-700 font-semibold'
                                : 'text-blue-700 font-medium'
                            }
                          >
                            {isTriggered ? 'Hit ' : ''}
                            {item.alertDirection === 'BELOW' ? '≤' : '≥'} ₹
                            {(item.targetAlertPrice ?? 0).toLocaleString('en-IN')}
                          </span>
                        ) : (
                          <span>{q?.exchange ?? item.exchange ?? 'NSE'}</span>
                        )}
                      </div>
                    </div>

                    <div className="text-right font-mono-tabular shrink-0">
                      <div className="text-xs font-semibold text-slate-900">
                        {q ? formatINR(q.price) : '—'}
                      </div>
                      <div
                        className={`text-[10px] font-medium ${
                          pos ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        {q ? formatPercent(q.changePercent) : '—'}
                      </div>
                    </div>
                  </button>

                  {/* Row Controls */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openAlertEditor(item)}
                      title={
                        hasAlert
                          ? `Edit price target (₹${item.targetAlertPrice})`
                          : 'Set price alert target'
                      }
                      className={`p-1 rounded transition-colors ${
                        isTriggered
                          ? 'text-red-700 bg-red-50'
                          : hasAlert
                            ? 'text-blue-700 bg-blue-50'
                            : 'text-slate-400 hover:text-blue-700 hover:bg-slate-100'
                      }`}
                    >
                      {isTriggered ? (
                        <BellRing className="w-3.5 h-3.5" />
                      ) : (
                        <Bell className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <div className="flex flex-col lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => void onMoveItem(item.symbol, 'up')}
                        title="Move up"
                        className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-25"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === items.length - 1}
                        onClick={() => void onMoveItem(item.symbol, 'down')}
                        title="Move down"
                        className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-25"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void onRemoveStock(item.symbol)}
                      title={`Remove ${ticker}`}
                      className="p-1 text-slate-400 hover:text-red-700 rounded hover:bg-red-50 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Inline Target Alert Editor */}
                {isEditingAlert && (
                  <div className="mt-1.5 mx-1 p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-800">Alert · {ticker}</span>
                      {q && (
                        <span className="font-mono-tabular text-slate-500">
                          LTP {formatINR(q.price)}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-200/70 rounded-md">
                      <button
                        type="button"
                        onClick={() => setAlertDirectionInput('ABOVE')}
                        className={`py-1 text-[11px] font-medium rounded transition-colors ${
                          alertDirectionInput === 'ABOVE'
                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                            : 'text-slate-600'
                        }`}
                      >
                        Above (≥)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAlertDirectionInput('BELOW')}
                        className={`py-1 text-[11px] font-medium rounded transition-colors ${
                          alertDirectionInput === 'BELOW'
                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                            : 'text-slate-600'
                        }`}
                      >
                        Below (≤)
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        value={alertPriceInput}
                        onChange={(e) => setAlertPriceInput(e.target.value)}
                        placeholder="Target ₹"
                        className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                      />
                      {q && (
                        <button
                          type="button"
                          onClick={() => {
                            const mult = alertDirectionInput === 'ABOVE' ? 1.05 : 0.95;
                            setAlertPriceInput(String(Number((q.price * mult).toFixed(2))));
                          }}
                          className="px-2 py-1.5 text-[11px] font-mono-tabular text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
                        >
                          {alertDirectionInput === 'ABOVE' ? '+5%' : '-5%'}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      {hasAlert ? (
                        <button
                          type="button"
                          disabled={savingAlert}
                          onClick={() => void handleClearAlert(item)}
                          className="text-[11px] font-medium text-red-700 hover:underline"
                        >
                          Clear
                        </button>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingAlertSymbol(null)}
                          className="px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingAlert || !alertPriceInput || Number(alertPriceInput) <= 0}
                          onClick={() => void handleSaveAlert(item)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-40"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
