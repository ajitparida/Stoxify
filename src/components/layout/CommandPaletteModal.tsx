import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  CandlestickChart,
  Compass,
  Crosshair,
  FileSpreadsheet,
  Filter,
  FlaskConical,
  LayoutDashboard,
  Layers,
  Plus,
  Search,
  Sparkles,
  Star,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import type {
  LabSubView,
  MarketsSubView,
  WealthSubView,
  WorkspaceSubView,
  WorkspaceTab,
} from '../../hooks/useWorkspaceRoute';
import type {
  Exchange,
  HoldingRecord,
  MarketQuote,
  SearchResultItem,
  WatchlistRecord,
} from '../../types/market';
import type { LearnChapterId } from '../../utils/beginnerIntelligence';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';
import type { HoldingPrefill } from './AppModalsShell';

interface PaletteRouteEntry {
  id: string;
  label: string;
  subtitle: string;
  keywords: string;
  tab: WorkspaceTab;
  view?: WorkspaceSubView;
  icon: typeof Briefcase;
}

const PALETTE_ROUTES: PaletteRouteEntry[] = [
  {
    id: 'route_home',
    label: 'Home Dashboard',
    subtitle: 'Daily workflow, combined net worth & benchmarks',
    keywords: 'overview home dashboard net worth',
    tab: 'overview',
    icon: LayoutDashboard,
  },
  {
    id: 'route_equities',
    label: 'Equity Holdings',
    subtitle: 'My Portfolio · Stocks P&L, dividends & Kite CSV import',
    keywords: 'stocks equity portfolio holdings p&l csv',
    tab: 'wealth',
    view: 'equities' satisfies WealthSubView,
    icon: Briefcase,
  },
  {
    id: 'route_mf',
    label: 'Mutual Funds Pro',
    subtitle: 'My Portfolio · AMFI NAVs, Regular bleed & FIFO tax',
    keywords: 'mutual funds sip amfi cas nav xirr tax',
    tab: 'wealth',
    view: 'mutualFunds' satisfies WealthSubView,
    icon: Layers,
  },
  {
    id: 'route_diagnostics',
    label: 'Health & AI Audit',
    subtitle: 'My Portfolio · Buy/Hold/Exit verdicts & capital rotation',
    keywords: 'health audit diagnostics ai verdicts dead stocks rotation',
    tab: 'wealth',
    view: 'diagnostics' satisfies WealthSubView,
    icon: Activity,
  },
  {
    id: 'route_alerts',
    label: 'Corporate Alerts',
    subtitle: 'Earnings calendar, dividends & WhatsApp alerts',
    keywords: 'alerts corporate earnings dividends whatsapp notifications',
    tab: 'alerts',
    icon: Bell,
  },
  {
    id: 'route_zones',
    label: 'Smart Money Zones',
    subtitle: 'Markets & Setups · Order Blocks & Institutional traps',
    keywords: 'order blocks smart money zones liquidity bos',
    tab: 'markets',
    view: 'zones' satisfies MarketsSubView,
    icon: Crosshair,
  },
  {
    id: 'route_charts',
    label: 'Live Market Charts',
    subtitle: 'Markets & Setups · Candlesticks, EMA/SMA & AI Outlook',
    keywords: 'charts live price candlestick technical ema sma target',
    tab: 'markets',
    view: 'charts' satisfies MarketsSubView,
    icon: CandlestickChart,
  },
  {
    id: 'route_screener',
    label: 'Pro Stock Screener',
    subtitle: 'Markets & Setups · Golden cross, volume shockers & patterns',
    keywords: 'screener filter patterns golden crossover volume rsi',
    tab: 'markets',
    view: 'screener' satisfies MarketsSubView,
    icon: Filter,
  },
  {
    id: 'route_signals',
    label: 'Research Signals',
    subtitle: 'Markets & Setups · Swing, positional & long-term calls',
    keywords: 'research signals calls swing positional buy',
    tab: 'markets',
    view: 'signals' satisfies MarketsSubView,
    icon: TrendingUp,
  },
  {
    id: 'route_strategies',
    label: 'AI Strategy Baskets',
    subtitle: 'Markets & Setups · Factor portfolios vs Nifty 50',
    keywords: 'ai strategies baskets factor alpha nifty',
    tab: 'markets',
    view: 'strategies' satisfies MarketsSubView,
    icon: Sparkles,
  },
  {
    id: 'route_backtesting',
    label: '10Y Backtesting Lab',
    subtitle: 'Quant Lab · Historical walk-forward calibration',
    keywords: 'quant lab backtesting 10y calibration',
    tab: 'lab',
    view: 'backtesting' satisfies LabSubView,
    icon: FlaskConical,
  },
  {
    id: 'route_algo',
    label: 'Algo Paper Trading',
    subtitle: 'Quant Lab · Automated rule strategies & paper trades',
    keywords: 'algo bots paper trading automation strategy',
    tab: 'lab',
    view: 'algo' satisfies LabSubView,
    icon: Bot,
  },
];

interface PaletteActionEntry {
  id: string;
  label: string;
  subtitle: string;
  keywords: string;
  icon: typeof Plus;
  run: () => void;
}

type FlatSelectableItem =
  | { kind: 'stock'; symbol: string; name: string; exchange: Exchange; sector: string }
  | { kind: 'route'; route: PaletteRouteEntry }
  | { kind: 'action'; action: PaletteActionEntry };

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  quotes: Record<string, MarketQuote>;
  holdings: HoldingRecord[];
  watchlistItems: WatchlistRecord[];
  mode: 'beginner' | 'pro';
  onNavigate: (tab: WorkspaceTab, view?: WorkspaceSubView | null, symbol?: string | null) => void;
  onInspectChart: (symbol: string) => void;
  onToggleWatchlist: (
    symbol: string,
    companyName: string,
    exchange: Exchange,
    sector: string
  ) => Promise<void> | void;
  onAddHoldingPrefill: (prefill: HoldingPrefill) => void;
  onOpenScreenshotImport: () => void;
  onOpenAddMf: () => void;
  onOpenMfImport: () => void;
  onToggleMode: () => void;
  onOpenLearnGuide: (chapter: LearnChapterId) => void;
}

export function CommandPaletteModal({
  open,
  onClose,
  quotes,
  holdings,
  watchlistItems,
  mode,
  onNavigate,
  onInspectChart,
  onToggleWatchlist,
  onAddHoldingPrefill,
  onOpenScreenshotImport,
  onOpenAddMf,
  onOpenMfImport,
  onToggleMode,
  onOpenLearnGuide,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [remoteStocks, setRemoteStocks] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setRemoteStocks([]);
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  // Debounced live stock search
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemoteStocks([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/market/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Search failed');
        const data = (await res.json()) as { results?: SearchResultItem[] };
        setRemoteStocks(Array.isArray(data.results) ? data.results.slice(0, 8) : []);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setRemoteStocks([]);
        }
      } finally {
        setSearching(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const watchlistSet = useMemo(
    () => new Set(watchlistItems.map((w) => w.symbol.toUpperCase())),
    [watchlistItems]
  );

  const actions = useMemo<PaletteActionEntry[]>(
    () => [
      {
        id: 'act_add_stock',
        label: 'Add Equity Position',
        subtitle: 'Log a buy lot with cost basis & exchange',
        keywords: 'add buy stock holding position manual',
        icon: Plus,
        run: () => onAddHoldingPrefill({}),
      },
      {
        id: 'act_import_eq',
        label: 'Import Kite CSV or Broker Screenshot',
        subtitle: 'Zero-quota Zerodha CSV or multi-screenshot parser',
        keywords: 'import csv upload screenshot kite zerodha groww',
        icon: Upload,
        run: onOpenScreenshotImport,
      },
      {
        id: 'act_add_mf',
        label: 'Add Mutual Fund Scheme',
        subtitle: 'Track AMFI NAV, Direct vs Regular TER & SIPs',
        keywords: 'add mutual fund scheme sip amfi',
        icon: Layers,
        run: onOpenAddMf,
      },
      {
        id: 'act_import_mf',
        label: 'Import Mutual Fund CAS PDF / Coin CSV',
        subtitle: 'Batch import schemes from CAMS / Zerodha Coin',
        keywords: 'import cas pdf coin csv mutual fund',
        icon: FileSpreadsheet,
        run: onOpenMfImport,
      },
      {
        id: 'act_toggle_mode',
        label: `Switch to ${mode === 'beginner' ? 'Pro' : 'Beginner'} Mode`,
        subtitle:
          mode === 'beginner'
            ? 'Hide plain-English explainers for compact pro layout'
            : 'Show plain-English hover explainers & snapshots',
        keywords: 'mode beginner pro switch toggle',
        icon: Compass,
        run: onToggleMode,
      },
      {
        id: 'act_learn',
        label: 'Open Visual Learn Guide',
        subtitle: 'Interactive charts, RSI, EMA & smart-money guide',
        keywords: 'learn guide tutorial help charts order blocks',
        icon: BookOpen,
        run: () => onOpenLearnGuide('chart_fundamentals'),
      },
    ],
    [mode, onAddHoldingPrefill, onOpenAddMf, onOpenLearnGuide, onOpenMfImport, onOpenScreenshotImport, onToggleMode]
  );

  const localStockMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const seen = new Set<string>();
    const combined: Array<{ symbol: string; name: string; exchange: Exchange; sector: string }> = [];

    for (const h of holdings) {
      const sym = h.symbol.toUpperCase();
      if (seen.has(sym)) continue;
      if (
        !q ||
        sym.toLowerCase().includes(q) ||
        h.companyName.toLowerCase().includes(q) ||
        h.sector.toLowerCase().includes(q)
      ) {
        seen.add(sym);
        combined.push({
          symbol: sym,
          name: h.companyName,
          exchange: h.exchange,
          sector: h.sector,
        });
      }
    }

    for (const w of watchlistItems) {
      const sym = w.symbol.toUpperCase();
      if (seen.has(sym)) continue;
      if (
        !q ||
        sym.toLowerCase().includes(q) ||
        w.companyName.toLowerCase().includes(q) ||
        w.sector.toLowerCase().includes(q)
      ) {
        seen.add(sym);
        combined.push({
          symbol: sym,
          name: w.companyName,
          exchange: w.exchange,
          sector: w.sector,
        });
      }
    }

    return combined.slice(0, q ? 8 : 5);
  }, [holdings, watchlistItems, query]);

  const mergedStocks = useMemo(() => {
    const q = query.trim();
    const seen = new Set<string>();
    const list: Array<{ symbol: string; name: string; exchange: Exchange; sector: string }> = [];

    for (const r of remoteStocks) {
      const sym = r.symbol.toUpperCase();
      if (seen.has(sym)) continue;
      seen.add(sym);
      list.push({
        symbol: sym,
        name: r.name,
        exchange: r.exchange,
        sector: r.sector,
      });
    }

    for (const local of localStockMatches) {
      if (seen.has(local.symbol)) continue;
      seen.add(local.symbol);
      list.push(local);
    }

    return q.length >= 2 ? list.slice(0, 10) : list.slice(0, 5);
  }, [remoteStocks, localStockMatches, query]);

  const filteredRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PALETTE_ROUTES.slice(0, 6);
    return PALETTE_ROUTES.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        r.subtitle.toLowerCase().includes(q) ||
        r.keywords.toLowerCase().includes(q)
    );
  }, [query]);

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions.slice(0, 4);
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q)
    );
  }, [actions, query]);

  const flatItems = useMemo<FlatSelectableItem[]>(() => {
    const list: FlatSelectableItem[] = [];
    for (const s of mergedStocks) {
      list.push({ kind: 'stock', ...s });
    }
    for (const r of filteredRoutes) {
      list.push({ kind: 'route', route: r });
    }
    for (const a of filteredActions) {
      list.push({ kind: 'action', action: a });
    }
    return list;
  }, [mergedStocks, filteredRoutes, filteredActions]);

  useEffect(() => {
    if (selectedIndex >= flatItems.length) {
      setSelectedIndex(Math.max(0, flatItems.length - 1));
    }
  }, [flatItems.length, selectedIndex]);

  const activateItem = (item: FlatSelectableItem) => {
    if (item.kind === 'stock') {
      onInspectChart(item.symbol);
      onClose();
      return;
    }
    if (item.kind === 'route') {
      onNavigate(item.route.tab, item.route.view ?? null);
      onClose();
      return;
    }
    onClose();
    item.action.run();
  };

  if (!open) return null;

  let flatCursor = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-start justify-center sm:pt-16 sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Global stock search and command palette"
    >
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]" onClick={onClose} />

      <div className="relative z-10 w-full sm:max-w-2xl bg-white sm:rounded-2xl rounded-t-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Search Input Row */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (flatItems.length > 0) {
                  setSelectedIndex((prev) => (prev + 1) % flatItems.length);
                }
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (flatItems.length > 0) {
                  setSelectedIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
                }
              } else if (e.key === 'Enter' && flatItems[selectedIndex]) {
                e.preventDefault();
                activateItem(flatItems[selectedIndex]);
              }
            }}
            placeholder="Search NSE/BSE stock, jump to workspace, or run action..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none min-w-0"
          />
          {searching && (
            <span className="text-[11px] font-medium text-blue-700 shrink-0">Searching...</span>
          )}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-500 bg-slate-100 border border-slate-200 rounded">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            className="sm:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {/* Stocks Section */}
          {mergedStocks.length > 0 && (
            <div className="p-2">
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-500">
                {query.trim().length >= 2 ? 'NSE / BSE Stocks' : 'Portfolio & Watchlist Quick Jump'}
              </div>
              <div className="space-y-0.5">
                {mergedStocks.map((s) => {
                  flatCursor += 1;
                  const idx = flatCursor;
                  const isActive = idx === selectedIndex;
                  const q = quotes[s.symbol];
                  const inWl = watchlistSet.has(s.symbol.toUpperCase());
                  const ticker = s.symbol.replace(/\.(NS|BO)$/, '');

                  return (
                    <div
                      key={s.symbol}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg transition-colors ${
                        isActive ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onInspectChart(s.symbol);
                          onClose();
                        }}
                        className="flex-1 min-w-0 text-left flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {ticker}
                            <span className="ml-2 font-normal text-slate-500">{s.name}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {s.exchange} · {s.sector || 'Equities'}
                          </div>
                        </div>

                        {q && (
                          <div className="text-right font-mono-tabular shrink-0 hidden xs:block sm:block">
                            <div className="text-xs font-semibold text-slate-900">
                              {formatINR(q.price)}
                            </div>
                            <div
                              className={`text-[11px] font-medium ${
                                q.changePercent >= 0 ? 'text-green-700' : 'text-red-700'
                              }`}
                            >
                              {formatPercent(q.changePercent)}
                            </div>
                          </div>
                        )}
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onToggleWatchlist(s.symbol, s.name, s.exchange, s.sector);
                          }}
                          title={inWl ? 'Remove from watchlist' : 'Add to watchlist'}
                          className={`p-1.5 rounded-md border transition-colors ${
                            inWl
                              ? 'bg-amber-50 border-amber-200 text-amber-600'
                              : 'bg-white border-slate-200 text-slate-500 hover:text-amber-600'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${inWl ? 'fill-amber-500' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClose();
                            onAddHoldingPrefill({
                              symbol: s.symbol,
                              companyName: s.name,
                              exchange: s.exchange,
                              sector: s.sector,
                              avgBuyPrice: q?.price,
                              source: 'manual',
                            });
                          }}
                          title="Buy / Add to Equity Portfolio"
                          className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0"
                        >
                          + Buy
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Workspaces Section */}
          {filteredRoutes.length > 0 && (
            <div className="p-2">
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-500">
                Workspaces & Terminals
              </div>
              <div className="space-y-0.5">
                {filteredRoutes.map((route) => {
                  flatCursor += 1;
                  const idx = flatCursor;
                  const isActive = idx === selectedIndex;
                  const Icon = route.icon;

                  return (
                    <button
                      key={route.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        onNavigate(route.tab, route.view ?? null);
                        onClose();
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left transition-colors ${
                        isActive ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 text-slate-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {route.label}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {route.subtitle}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick Actions Section */}
          {filteredActions.length > 0 && (
            <div className="p-2">
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-500">
                Quick Actions
              </div>
              <div className="space-y-0.5">
                {filteredActions.map((act) => {
                  flatCursor += 1;
                  const idx = flatCursor;
                  const isActive = idx === selectedIndex;
                  const Icon = act.icon;

                  return (
                    <button
                      key={act.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        onClose();
                        act.run();
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left transition-colors ${
                        isActive ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 text-blue-700 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {act.label}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">{act.subtitle}</div>
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {flatItems.length === 0 && !searching && (
            <div className="py-10 px-4 text-center text-xs text-slate-500">
              No matching Indian stocks, workspaces, or actions found for &ldquo;{query}&rdquo;.
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div className="hidden sm:flex items-center justify-between px-4 py-2 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500">
          <div className="flex items-center gap-4">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
            <span>Star / + Buy inline</span>
          </div>
          <span className="font-mono-tabular">⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
