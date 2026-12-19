import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  BookOpen,
  Briefcase,
  Compass,
  FlaskConical,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { MarketsSubView, WorkspaceTab } from '../../hooks/useWorkspaceRoute';
import type {
  Exchange,
  MarketQuote,
  PriceAlertNotification,
  WatchlistAlertDirection,
  WatchlistRecord,
} from '../../types/market';
import type { LearnChapterId } from '../../utils/beginnerIntelligence';
import { formatPercent } from '../../utils/portfolioAnalytics';
import { SidebarWatchlistPanel } from './SidebarWatchlistPanel';
import { TopBarAlertBell } from './TopBarAlertBell';

export const PRIMARY_WORKSPACES: Array<{
  key: WorkspaceTab;
  label: string;
  mobileLabel: string;
  subtitle: string;
  icon: typeof Briefcase;
}> = [
  {
    key: 'overview',
    label: 'Home',
    mobileLabel: 'Home',
    subtitle: 'Daily workflow & net worth',
    icon: LayoutDashboard,
  },
  {
    key: 'wealth',
    label: 'My Portfolio',
    mobileLabel: 'Portfolio',
    subtitle: 'Stocks, mutual funds & AI audit',
    icon: Briefcase,
  },
  {
    key: 'alerts',
    label: 'Corporate Alerts',
    mobileLabel: 'Alerts',
    subtitle: 'Earnings, dividends & WhatsApp',
    icon: Bell,
  },
  {
    key: 'markets',
    label: 'Markets & Setups',
    mobileLabel: 'Markets',
    subtitle: 'Zones, charts, screener & signals',
    icon: Compass,
  },
  {
    key: 'lab',
    label: 'Quant Lab',
    mobileLabel: 'Lab',
    subtitle: '10Y backtesting & algo paper bots',
    icon: FlaskConical,
  },
];

interface AppSidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  deadStocksCount: number;
  totalWealthCount: number;
  savedAlertsCount: number;
  savedObSetupsCount: number;
  algoStrategiesCount: number;
  watchlistItems: WatchlistRecord[];
  quotes: Record<string, MarketQuote>;
  user: User | null;
  onOpenCommandPalette: () => void;
  onOpenImportModal: () => void;
  onInspectChart: (symbol: string, targetPrice?: number) => void;
  onAddWatchlistStock: (input: {
    symbol: string;
    companyName: string;
    exchange: Exchange;
    sector: string;
  }) => Promise<void>;
  onRemoveWatchlistStock: (symbol: string) => Promise<void>;
  onMoveWatchlistItem: (symbol: string, direction: 'up' | 'down') => Promise<void>;
  onReorderWatchlist: (orderedSymbols: string[]) => Promise<void>;
  onSetWatchlistAlert: (
    symbol: string,
    targetAlertPrice: number,
    alertDirection: WatchlistAlertDirection,
    meta?: { companyName?: string; exchange?: Exchange; sector?: string }
  ) => Promise<void>;
  onAuthAction: () => void;
}

export function AppSidebar({
  activeTab,
  onSelectTab,
  deadStocksCount,
  totalWealthCount,
  savedAlertsCount,
  savedObSetupsCount,
  algoStrategiesCount,
  watchlistItems,
  quotes,
  user,
  onOpenCommandPalette,
  onOpenImportModal,
  onInspectChart,
  onAddWatchlistStock,
  onRemoveWatchlistStock,
  onMoveWatchlistItem,
  onReorderWatchlist,
  onSetWatchlistAlert,
  onAuthAction,
}: AppSidebarProps) {
  return (
    <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Stoxify
        </span>
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 bg-slate-50 border border-slate-200 rounded-md hover:text-slate-900 hover:bg-slate-100"
          title="Quick search stocks & jump (Cmd+K)"
        >
          <Search className="w-3 h-3" />
          <span className="font-mono-tabular">⌘K</span>
        </button>
      </div>

      <nav className="p-3 space-y-1">
        {PRIMARY_WORKSPACES.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectTab(item.key)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-50 text-blue-800 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.key === 'wealth' && (
                <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] shrink-0">
                  {deadStocksCount > 0 && (
                    <span className="font-bold text-red-700" title="Dead stocks flagged">
                      {deadStocksCount}
                    </span>
                  )}
                  {totalWealthCount > 0 && (
                    <span className="text-slate-400">{totalWealthCount}</span>
                  )}
                </span>
              )}
              {item.key === 'alerts' && savedAlertsCount > 0 && (
                <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                  {savedAlertsCount}
                </span>
              )}
              {item.key === 'markets' && savedObSetupsCount > 0 && (
                <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                  {savedObSetupsCount}
                </span>
              )}
              {item.key === 'lab' && algoStrategiesCount > 0 && (
                <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                  {algoStrategiesCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Interactive Watchlist & Alerts Panel */}
      <div className="mt-1 px-4 pt-3 pb-2 border-t border-slate-100 flex-1 min-h-0 flex flex-col">
        <SidebarWatchlistPanel
          items={watchlistItems}
          quotes={quotes}
          onInspectChart={onInspectChart}
          onAddStock={onAddWatchlistStock}
          onRemoveStock={onRemoveWatchlistStock}
          onMoveItem={onMoveWatchlistItem}
          onReorder={onReorderWatchlist}
          onSetAlert={onSetWatchlistAlert}
          onOpenImportModal={onOpenImportModal}
        />
      </div>

      {/* User Account Footer */}
      <div className="p-3 border-t border-slate-200 bg-slate-50/70">
        {user ? (
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {user.displayName || 'Investor'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={onAuthAction}
              className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-white shrink-0"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onAuthAction}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <LogIn className="w-3.5 h-3.5" /> Sign In with Google
          </button>
        )}
      </div>
    </aside>
  );
}

interface AppMobileDrawerProps {
  open: boolean;
  initialSection?: 'nav' | 'watchlist';
  activeTab: WorkspaceTab;
  marketsView: MarketsSubView;
  mode: 'beginner' | 'pro';
  watchlistItems: WatchlistRecord[];
  quotes: Record<string, MarketQuote>;
  user: User | null;
  onClose: () => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  onSetMode: (mode: 'beginner' | 'pro') => void;
  onOpenLearnGuide: (chapter: LearnChapterId) => void;
  onOpenCommandPalette: () => void;
  onInspectChart: (symbol: string, targetPrice?: number) => void;
  onAddWatchlistStock: (input: {
    symbol: string;
    companyName: string;
    exchange: Exchange;
    sector: string;
  }) => Promise<void>;
  onRemoveWatchlistStock: (symbol: string) => Promise<void>;
  onMoveWatchlistItem: (symbol: string, direction: 'up' | 'down') => Promise<void>;
  onReorderWatchlist: (orderedSymbols: string[]) => Promise<void>;
  onSetWatchlistAlert: (
    symbol: string,
    targetAlertPrice: number,
    alertDirection: WatchlistAlertDirection,
    meta?: { companyName?: string; exchange?: Exchange; sector?: string }
  ) => Promise<void>;
  onAuthAction: () => void;
}

export function AppMobileDrawer({
  open,
  initialSection = 'nav',
  activeTab,
  marketsView,
  mode,
  watchlistItems,
  quotes,
  user,
  onClose,
  onSelectTab,
  onSetMode,
  onOpenLearnGuide,
  onOpenCommandPalette,
  onInspectChart,
  onAddWatchlistStock,
  onRemoveWatchlistStock,
  onMoveWatchlistItem,
  onReorderWatchlist,
  onSetWatchlistAlert,
  onAuthAction,
}: AppMobileDrawerProps) {
  const [section, setSection] = useState<'nav' | 'watchlist'>(initialSection);

  useEffect(() => {
    if (open) {
      setSection(initialSection);
    }
  }, [open, initialSection]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 lg:hidden flex">
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
          <span className="font-display text-base font-bold text-slate-900">Stoxify</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCommandPalette();
              }}
              className="p-2 text-slate-600 hover:text-slate-900 rounded-lg bg-slate-100"
              aria-label="Global stock search"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900"
              aria-label="Close menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Drawer Tab Switcher */}
        <div className="px-3 pt-3">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSection('nav')}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                section === 'nav'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600'
              }`}
            >
              Workspaces
            </button>
            <button
              type="button"
              onClick={() => setSection('watchlist')}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                section === 'watchlist'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600'
              }`}
            >
              Watchlist ({watchlistItems.length})
            </button>
          </div>
        </div>

        {section === 'nav' ? (
          <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
            {PRIMARY_WORKSPACES.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.key);
                    onClose();
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left rounded-lg min-h-[44px] ${
                    active ? 'bg-blue-50 text-blue-800 font-semibold' : 'text-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{item.label}</div>
                    <div className="text-[11px] text-slate-400 font-normal truncate">
                      {item.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>
        ) : (
          <div className="p-3 flex-1 min-h-0 flex flex-col">
            <SidebarWatchlistPanel
              items={watchlistItems}
              quotes={quotes}
              onInspectChart={(sym, targetPrice) => {
                onClose();
                onInspectChart(sym, targetPrice);
              }}
              onAddStock={onAddWatchlistStock}
              onRemoveStock={onRemoveWatchlistStock}
              onMoveItem={onMoveWatchlistItem}
              onReorder={onReorderWatchlist}
              onSetAlert={onSetWatchlistAlert}
            />
          </div>
        )}

        <div className="p-3 border-t border-slate-100 space-y-2.5 bg-slate-50/70">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] font-medium text-slate-500">Mode</span>
            <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md">
              <button
                type="button"
                onClick={() => onSetMode('beginner')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'beginner'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600'
                }`}
              >
                Beginner
              </button>
              <button
                type="button"
                onClick={() => onSetMode('pro')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'pro'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600'
                }`}
              >
                Pro
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLearnGuide(
                activeTab === 'markets' && marketsView === 'charts'
                  ? 'chart_fundamentals'
                  : 'order_blocks'
              );
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Visual Learn Guide</span>
          </button>
          {user && (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
              <div className="text-[11px] text-slate-600 truncate">{user.email}</div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAuthAction();
                }}
                className="text-[11px] font-medium text-red-700 hover:underline whitespace-nowrap shrink-0"
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface AppTopBarProps {
  activeTab: WorkspaceTab;
  marketsView: MarketsSubView;
  workspaceLabel: string;
  subTitle?: string | null;
  niftyQuote: MarketQuote | null;
  sensexQuote: MarketQuote | null;
  isBeginner: boolean;
  autoPoll: boolean;
  loadingQuotes: boolean;
  lastUpdated: string | null;
  user: User | null;
  triggeredAlerts: PriceAlertNotification[];
  armedAlerts: PriceAlertNotification[];
  unreadAlertCount: number;
  onAcknowledgeAllAlerts: () => Promise<void>;
  onRearmAlert: (symbol: string) => Promise<void>;
  onClearAlert: (symbol: string) => Promise<void>;
  onOpenWatchlistManager: () => void;
  onOpenCommandPalette: () => void;
  onOpenMobileMenu: () => void;
  onInspectChart: (symbol: string, targetPrice?: number) => void;
  onSetMode: (mode: 'beginner' | 'pro') => void;
  onOpenLearnGuide: (chapter: LearnChapterId) => void;
  onToggleAutoPoll: () => void;
  onAuthAction: () => void;
}

export function AppTopBar({
  activeTab,
  marketsView,
  workspaceLabel,
  subTitle,
  niftyQuote,
  sensexQuote,
  isBeginner,
  autoPoll,
  loadingQuotes,
  lastUpdated,
  user,
  triggeredAlerts,
  armedAlerts,
  unreadAlertCount,
  onAcknowledgeAllAlerts,
  onRearmAlert,
  onClearAlert,
  onOpenWatchlistManager,
  onOpenCommandPalette,
  onOpenMobileMenu,
  onInspectChart,
  onSetMode,
  onOpenLearnGuide,
  onToggleAutoPoll,
  onAuthAction,
}: AppTopBarProps) {
  return (
    <header className="h-14 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200 shrink-0"
          aria-label="Open menu and watchlist"
        >
          <Menu className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 text-xs sm:text-sm truncate">
          <span className="text-slate-400 hidden sm:inline">{workspaceLabel}</span>
          {subTitle ? (
            <>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{subTitle}</h1>
            </>
          ) : (
            <h1 className="font-semibold text-slate-900 truncate sm:hidden">{workspaceLabel}</h1>
          )}
        </div>
      </div>

      {/* Live Index Bar + Controls */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <div className="hidden xl:flex items-center gap-3 text-xs font-mono-tabular">
          <button
            type="button"
            onClick={() => onInspectChart('^NSEI')}
            className="hover:bg-slate-50 px-2 py-1 rounded transition-colors whitespace-nowrap shrink-0"
          >
            <span className="text-slate-500 mr-1.5">NIFTY 50</span>
            <span className="font-semibold text-slate-900">
              {niftyQuote ? niftyQuote.price.toLocaleString('en-IN') : '—'}
            </span>
            {niftyQuote && (
              <span
                className={`ml-1.5 font-medium ${
                  niftyQuote.changePercent >= 0 ? 'text-green-700' : 'text-red-700'
                }`}
              >
                {formatPercent(niftyQuote.changePercent)}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onInspectChart('^BSESN')}
            className="hover:bg-slate-50 px-2 py-1 rounded transition-colors whitespace-nowrap shrink-0"
          >
            <span className="text-slate-500 mr-1.5">SENSEX</span>
            <span className="font-semibold text-slate-900">
              {sensexQuote ? sensexQuote.price.toLocaleString('en-IN') : '—'}
            </span>
            {sensexQuote && (
              <span
                className={`ml-1.5 font-medium ${
                  sensexQuote.changePercent >= 0 ? 'text-green-700' : 'text-red-700'
                }`}
              >
                {formatPercent(sensexQuote.changePercent)}
              </span>
            )}
          </button>
        </div>

        {/* Cmd+K Search Trigger */}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Search stocks or jump (Cmd+K)"
          className="inline-flex items-center justify-center gap-2 min-h-[36px] min-w-[36px] sm:px-2.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
        >
          <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="hidden md:inline text-[11px] text-slate-500">Search stocks...</span>
          <kbd className="hidden sm:inline-block px-1 py-0.5 text-[10px] font-mono-tabular text-slate-500 bg-white border border-slate-200 rounded">
            ⌘K
          </kbd>
        </button>

        {/* Live Price Alert Bell */}
        <TopBarAlertBell
          triggeredAlerts={triggeredAlerts}
          armedAlerts={armedAlerts}
          unreadCount={unreadAlertCount}
          onAcknowledgeAll={onAcknowledgeAllAlerts}
          onInspectChart={onInspectChart}
          onRearmAlert={onRearmAlert}
          onClearAlert={onClearAlert}
          onOpenWatchlistManager={onOpenWatchlistManager}
        />

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div
            className="hidden sm:inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
            role="group"
            aria-label="Experience mode"
          >
            <button
              type="button"
              onClick={() => onSetMode('beginner')}
              title="Plain-English labels, hover explainers, trade stories & pre-trade checklist"
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isBeginner
                  ? 'bg-white text-blue-800 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Beginner
            </button>
            <button
              type="button"
              onClick={() => onSetMode('pro')}
              title="Compact institutional terminology without learning overlays"
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                !isBeginner
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pro
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenLearnGuide(
                activeTab === 'markets' && (marketsView === 'charts' || marketsView === 'screener')
                  ? 'chart_fundamentals'
                  : activeTab === 'lab'
                    ? 'risk_reward'
                    : 'order_blocks'
              )
            }
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
            title="Open interactive visual trading guide"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Learn</span>
          </button>

          <button
            type="button"
            onClick={onToggleAutoPoll}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
            title={
              lastUpdated
                ? `${autoPoll ? 'Live sync on' : 'Sync paused'} · Updated ${new Date(lastUpdated).toLocaleTimeString('en-IN')}`
                : 'Toggle live quote refresh'
            }
          >
            <RefreshCw className={`w-3 h-3 ${loadingQuotes ? 'animate-spin text-blue-700' : ''}`} />
            <span>{autoPoll ? 'Live' : 'Paused'}</span>
          </button>

          {!user && (
            <button
              type="button"
              onClick={onAuthAction}
              className="lg:hidden inline-flex items-center gap-1 px-2.5 min-h-[36px] text-xs font-medium text-white bg-slate-900 rounded-lg whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" /> Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

interface MobileBottomNavBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  unreadAlertCount: number;
}

export function MobileBottomNavBar({
  activeTab,
  onSelectTab,
  unreadAlertCount,
}: MobileBottomNavBarProps) {
  return (
    <nav
      aria-label="Primary mobile navigation"
      className="fixed bottom-0 inset-x-0 z-40 lg:hidden h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5"
    >
      {PRIMARY_WORKSPACES.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.key;
        const showAlertCount = item.key === 'alerts' && unreadAlertCount > 0;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelectTab(item.key)}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
              active ? 'text-blue-700 font-semibold' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <span className="relative">
              <Icon className="w-4 h-4" />
              {showAlertCount && (
                <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[14px] h-[14px] rounded-sm bg-red-600 text-white font-mono-tabular text-[9px] font-bold flex items-center justify-center leading-none">
                  {unreadAlertCount}
                </span>
              )}
            </span>
            <span className="text-[10px] leading-none whitespace-nowrap">{item.mobileLabel}</span>
          </button>
        );
      })}
    </nav>
  );
}
