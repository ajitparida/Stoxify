import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  CandlestickChart,
  Compass,
  Crosshair,
  Filter,
  FlaskConical,
  Layers,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import { OverviewDashboardView } from './components/OverviewDashboardView';
import { WorkspaceSubNav, type WorkspaceSubNavItem } from './components/WorkspaceSubNav';
import type { DiagnosticsSubTab } from './components/HealthDiagnosticsView';
import type { ChartOverlayLevels } from './components/MarketChartTerminal';
import { useExperienceMode } from './contexts/ExperienceModeContext';
import {
  buildObHandoffStrategyDraft,
  useAlgoAndBacktestWorkspace,
} from './hooks/useAlgoAndBacktestWorkspace';
import { useCorporateAlertsWorkspace } from './hooks/useCorporateAlertsWorkspace';
import { useEquityPortfolioWorkspace } from './hooks/useEquityPortfolioWorkspace';
import { useEquityQuotes } from './hooks/useEquityQuotes';
import { useMutualFundsWorkspace } from './hooks/useMutualFundsWorkspace';
import { useOrderBlocksWorkspace } from './hooks/useOrderBlocksWorkspace';
import { usePortfolioAiAudit } from './hooks/usePortfolioAiAudit';
import {
  useWorkspaceRoute,
  type LabSubView,
  type MarketsSubView,
  type WealthSubView,
  type WorkspaceTab,
} from './hooks/useWorkspaceRoute';
import type { LearnChapterId } from './utils/beginnerIntelligence';
import type {
  Exchange,
  HoldingRecord,
  HoldingSource,
  MutualFundHoldingRecord,
  ObTimeframe,
  RotationReplacementPick,
} from './types/market';
import {
  computePortfolioDiagnostics,
  enrichHoldings,
  formatINR,
  formatPercent,
} from './utils/portfolioAnalytics';

const AddHoldingModal = lazy(() =>
  import('./components/AddHoldingModal').then((m) => ({ default: m.AddHoldingModal }))
);
const AddMutualFundModal = lazy(() =>
  import('./components/AddMutualFundModal').then((m) => ({ default: m.AddMutualFundModal }))
);
const AiStrategiesView = lazy(() =>
  import('./components/AiStrategiesView').then((m) => ({ default: m.AiStrategiesView }))
);
const AlgoTradingView = lazy(() =>
  import('./components/AlgoTradingView').then((m) => ({ default: m.AlgoTradingView }))
);
const BacktestingCalibrationView = lazy(() =>
  import('./components/BacktestingCalibrationView').then((m) => ({
    default: m.BacktestingCalibrationView,
  }))
);
const CorporateAlertsView = lazy(() =>
  import('./components/CorporateAlertsView').then((m) => ({ default: m.CorporateAlertsView }))
);
const HealthDiagnosticsView = lazy(() =>
  import('./components/HealthDiagnosticsView').then((m) => ({ default: m.HealthDiagnosticsView }))
);
const MarketChartTerminal = lazy(() =>
  import('./components/MarketChartTerminal').then((m) => ({ default: m.MarketChartTerminal }))
);
const MfImportModal = lazy(() =>
  import('./components/MfImportModal').then((m) => ({ default: m.MfImportModal }))
);
const MutualFundsView = lazy(() =>
  import('./components/MutualFundsView').then((m) => ({ default: m.MutualFundsView }))
);
const OrderBlockTerminalView = lazy(() =>
  import('./components/OrderBlockTerminalView').then((m) => ({
    default: m.OrderBlockTerminalView,
  }))
);
const PortfolioView = lazy(() =>
  import('./components/PortfolioView').then((m) => ({ default: m.PortfolioView }))
);
const ProScreenerView = lazy(() =>
  import('./components/ProScreenerView').then((m) => ({ default: m.ProScreenerView }))
);
const ResearchSignalsView = lazy(() =>
  import('./components/ResearchSignalsView').then((m) => ({ default: m.ResearchSignalsView }))
);
const ScreenshotImportModal = lazy(() =>
  import('./components/ScreenshotImportModal').then((m) => ({ default: m.ScreenshotImportModal }))
);
const VisualLearnGuideDrawer = lazy(() =>
  import('./components/VisualLearnGuideDrawer').then((m) => ({
    default: m.VisualLearnGuideDrawer,
  }))
);

function WorkspaceTabFallback() {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-8 flex items-center justify-center gap-3 text-slate-500 text-xs font-medium min-h-[280px]">
      <RefreshCw className="w-4 h-4 animate-spin text-blue-700" />
      <span>Loading workspace...</span>
    </div>
  );
}

const PRIMARY_WORKSPACES: Array<{
  key: WorkspaceTab;
  label: string;
  subtitle: string;
  icon: typeof Briefcase;
}> = [
  { key: 'overview', label: 'Home', subtitle: 'Daily workflow & net worth', icon: LayoutDashboard },
  {
    key: 'wealth',
    label: 'My Portfolio',
    subtitle: 'Stocks, mutual funds & AI audit',
    icon: Briefcase,
  },
  {
    key: 'alerts',
    label: 'Corporate Alerts',
    subtitle: 'Earnings, dividends & WhatsApp',
    icon: Bell,
  },
  {
    key: 'markets',
    label: 'Markets & Setups',
    subtitle: 'Zones, charts, screener & signals',
    icon: Compass,
  },
  {
    key: 'lab',
    label: 'Quant Lab',
    subtitle: '10Y backtesting & algo paper bots',
    icon: FlaskConical,
  },
];

export default function App() {
  const { mode, isBeginner, setMode, openLearnGuide } = useExperienceMode();
  const {
    activeTab,
    setActiveTab,
    wealthView,
    setWealthView,
    marketsView,
    setMarketsView,
    labView,
    setLabView,
    navigate,
    selectedChartSymbol,
    setSelectedChartSymbol,
    navigateToChart,
  } = useWorkspaceRoute();

  const [diagnosticsSubTab, setDiagnosticsSubTab] = useState<DiagnosticsSubTab>('audit');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [chartOverlays, setChartOverlays] = useState<ChartOverlayLevels | null>(null);

  // Auth State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Modals & Notifications
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingHolding, setEditingHolding] = useState<HoldingRecord | null>(null);
  const [prefillHolding, setPrefillHolding] = useState<{
    symbol?: string;
    companyName?: string;
    exchange?: Exchange;
    sector?: string;
    avgBuyPrice?: number;
    quantity?: number;
    notes?: string;
    source?: HoldingSource;
  } | null>(null);
  const [screenshotModalOpen, setScreenshotModalOpen] = useState(false);
  const [addMfModalOpen, setAddMfModalOpen] = useState(false);
  const [editingMfHolding, setEditingMfHolding] = useState<MutualFundHoldingRecord | null>(null);
  const [mfImportModalOpen, setMfImportModalOpen] = useState(false);
  const [portfolioActionBusy, setPortfolioActionBusy] = useState(false);
  const [clearConfirmTarget, setClearConfirmTarget] = useState<'equities' | 'mutualFunds' | null>(
    null
  );
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Per-feature Workspace Hooks
  const equity = useEquityPortfolioWorkspace(user, authReady, showToast);
  const mutualFunds = useMutualFundsWorkspace(user, authReady, showToast);
  const algo = useAlgoAndBacktestWorkspace({
    user,
    authReady,
    isAlgoActive: activeTab === 'lab' && labView === 'algo',
    showToast,
  });
  const alerts = useCorporateAlertsWorkspace(user, authReady, showToast);

  const holdingSymbols = useMemo(
    () => equity.activeHoldings.map((h) => h.symbol),
    [equity.activeHoldings]
  );
  const algoSymbols = useMemo(
    () => algo.activeAlgoStrategies.flatMap((s) => s.symbols),
    [algo.activeAlgoStrategies]
  );

  const orderBlocks = useOrderBlocksWorkspace({
    user,
    authReady,
    activeTab,
    portfolioSymbols: holdingSymbols,
    watchlistSymbols: equity.activeWatchlistSymbols,
    showToast,
  });

  const {
    quotes,
    loadingQuotes,
    lastUpdated,
    autoPoll,
    setAutoPoll,
    fetchQuotes,
    niftyQuote,
    sensexQuote,
  } = useEquityQuotes({
    holdingSymbols,
    watchlistSymbols: equity.activeWatchlistSymbols,
    algoSymbols,
  });

  const enrichedHoldings = useMemo(
    () => enrichHoldings(equity.activeHoldings, quotes, niftyQuote),
    [equity.activeHoldings, quotes, niftyQuote]
  );

  const diagnostics = useMemo(
    () => computePortfolioDiagnostics(enrichedHoldings),
    [enrichedHoldings]
  );

  const aiAudit = usePortfolioAiAudit({
    activeHoldings: equity.activeHoldings,
    enrichedHoldings,
    totalPortfolioValue: diagnostics.totalCurrent,
    showToast,
  });

  const handleAuthAction = async () => {
    try {
      if (user) {
        await signOutUser();
        showToast('Signed out of cloud portfolio.');
      } else {
        await signInWithGoogle();
        showToast('Signed in — cloud portfolio sync active.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Authentication failed.', 'error');
    }
  };

  const openChartForSymbol = useCallback(
    (symbol: string, overlays: ChartOverlayLevels | null = null) => {
      setChartOverlays(overlays);
      navigateToChart(symbol);
      setMobileMenuOpen(false);
    },
    [navigateToChart]
  );

  const openBacktestingForSymbol = useCallback(
    (symbol: string) => {
      algo.setBacktestSymbolFilter(symbol);
      navigate('lab', 'backtesting');
    },
    [algo, navigate]
  );

  const handleSendObSetupToPaperAlgo = async (setup: {
    symbol: string;
    ticker: string;
    companyName: string;
    timeframe: ObTimeframe;
    direction: 'LONG' | 'SHORT';
    entryPrice: number;
    stopLoss: number;
    targetPrice: number;
    setupLabel: string;
  }) => {
    const draft = buildObHandoffStrategyDraft(setup);
    await algo.handleSaveAlgoStrategy(draft, { status: 'DRAFT' });
    navigate('lab', 'algo');
  };

  const handlePreloadDemoEquities = async () => {
    setPortfolioActionBusy(true);
    try {
      await equity.seedDemoEquities();
      showToast('Pre-loaded 6 sample NSE holdings.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to pre-load sample stocks.', 'error');
    } finally {
      setPortfolioActionBusy(false);
    }
  };

  const handlePreloadDemoMutualFunds = async () => {
    setPortfolioActionBusy(true);
    try {
      await mutualFunds.seedDemoMutualFunds();
      showToast('Pre-loaded 5 sample AMFI mutual funds.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to pre-load sample mutual funds.',
        'error'
      );
    } finally {
      setPortfolioActionBusy(false);
    }
  };

  const handlePreloadAllDemo = async () => {
    setPortfolioActionBusy(true);
    try {
      let seededEquities = false;
      let seededMfs = false;
      if (equity.activeHoldings.length === 0) {
        await equity.seedDemoEquities();
        seededEquities = true;
      }
      if (mutualFunds.activeMutualFunds.length === 0) {
        await mutualFunds.seedDemoMutualFunds();
        seededMfs = true;
      }
      if (seededEquities || seededMfs) {
        showToast('Sample portfolio pre-loaded into your workspace.');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to pre-load sample portfolio.',
        'error'
      );
    } finally {
      setPortfolioActionBusy(false);
    }
  };

  const handleExecuteClearAll = async () => {
    if (!clearConfirmTarget) return;
    setPortfolioActionBusy(true);
    try {
      if (clearConfirmTarget === 'equities') {
        await equity.clearAllEquities();
        aiAudit.resetAiResults();
        showToast('All equity holdings cleared.');
      } else {
        await mutualFunds.clearAllMutualFunds();
        showToast('All mutual fund holdings cleared.');
      }
      setClearConfirmTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to clear portfolio.', 'error');
    } finally {
      setPortfolioActionBusy(false);
    }
  };

  const handleLearnGuideLiveExample = (chapter: LearnChapterId) => {
    if (chapter === 'chart_fundamentals') {
      const sampleSym = equity.activeHoldings[0]?.symbol || 'RELIANCE.NS';
      openChartForSymbol(sampleSym);
      return;
    }
    navigate('markets', 'zones');
    const filter =
      chapter === 'liquidity_traps'
        ? 'trap'
        : chapter === 'trend_structure'
          ? 'bos'
          : 'all';
    orderBlocks.setObLearnFilterPreset({ filter, nonce: Date.now() });
  };

  // Sub-navigation configs for the 3 multi-view hubs
  const wealthNavItems = useMemo<Array<WorkspaceSubNavItem<WealthSubView>>>(
    () => [
      {
        key: 'equities',
        label: 'Equity Holdings',
        description: 'Live NSE/BSE portfolio P&L, health classification, and CSV/screenshot import',
        icon: Briefcase,
        count: equity.activeHoldings.length,
      },
      {
        key: 'mutualFunds',
        label: 'Mutual Funds',
        description: 'AMFI NAV tracking, Direct vs Regular fee audit, FIFO tax & dynamic SIP baskets',
        icon: Layers,
        count: mutualFunds.activeMutualFunds.length,
      },
      {
        key: 'diagnostics',
        label: 'Health & AI Audit',
        description: 'Batched AI ratings, Smart Capital Rotation, allocation balance & Nifty hedge',
        icon: Activity,
        alertCount: diagnostics.deadStocks.length,
      },
    ],
    [equity.activeHoldings.length, mutualFunds.activeMutualFunds.length, diagnostics.deadStocks.length]
  );

  const marketsNavItems = useMemo<Array<WorkspaceSubNavItem<MarketsSubView>>>(
    () => [
      {
        key: 'zones',
        label: 'Smart Money Zones',
        description: 'Order-block scanner, liquidity sweeps, buy/sell plans & SMC trade journal',
        icon: Crosshair,
        count: orderBlocks.activeObSetups.length,
      },
      {
        key: 'charts',
        label: 'Live Charts',
        description: 'Interactive OHLCV terminal, EMA 20 / SMA 50, fundamentals & AI outlook',
        icon: CandlestickChart,
      },
      {
        key: 'screener',
        label: 'Screener & Patterns',
        description: 'Live NSE/BSE universe, 4-pillar confidence & 24M walk-forward patterns',
        icon: Filter,
      },
      {
        key: 'signals',
        label: 'Research Signals',
        description: 'Swing & positional setups with entry bands, targets and stop-loss levels',
        icon: Sparkles,
      },
      {
        key: 'strategies',
        label: 'AI Baskets',
        description: '4 Nifty-benchmarked NSE factor baskets with monthly rotation ledgers',
        icon: TrendingUp,
      },
    ],
    [orderBlocks.activeObSetups.length]
  );

  const labNavItems = useMemo<Array<WorkspaceSubNavItem<LabSubView>>>(
    () => [
      {
        key: 'backtesting',
        label: 'Backtesting & Calibration',
        description: '10-year walk-forward confidence validation, out-of-sample Brier & stock edge',
        icon: FlaskConical,
      },
      {
        key: 'algo',
        label: 'Algo Paper Lab',
        description: 'Natural-language rule compiler, historical simulator & guarded paper bots',
        icon: Bot,
        count: algo.activeAlgoStrategies.length,
      },
    ],
    [algo.activeAlgoStrategies.length]
  );

  const activeWorkspaceMeta =
    PRIMARY_WORKSPACES.find((w) => w.key === activeTab) ?? PRIMARY_WORKSPACES[0];

  const activeSubTitle =
    activeTab === 'wealth'
      ? wealthNavItems.find((i) => i.key === wealthView)?.label
      : activeTab === 'markets'
        ? marketsNavItems.find((i) => i.key === marketsView)?.label
        : activeTab === 'lab'
          ? labNavItems.find((i) => i.key === labView)?.label
          : null;

  const totalWealthCount = equity.activeHoldings.length + mutualFunds.activeMutualFunds.length;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Left Sidebar Navigation (Desktop) — Streamlined 5 Workspaces */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-14 px-5 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Stoxify
          </span>
        </div>

        <nav className="p-3 space-y-1">
          {PRIMARY_WORKSPACES.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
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
                    {diagnostics.deadStocks.length > 0 && (
                      <span className="font-bold text-red-700" title="Dead stocks flagged">
                        {diagnostics.deadStocks.length}
                      </span>
                    )}
                    {totalWealthCount > 0 && (
                      <span className="text-slate-400">{totalWealthCount}</span>
                    )}
                  </span>
                )}
                {item.key === 'alerts' && alerts.activeSavedAlerts.length > 0 && (
                  <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                    {alerts.activeSavedAlerts.length}
                  </span>
                )}
                {item.key === 'markets' && orderBlocks.activeObSetups.length > 0 && (
                  <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                    {orderBlocks.activeObSetups.length}
                  </span>
                )}
                {item.key === 'lab' && algo.activeAlgoStrategies.length > 0 && (
                  <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                    {algo.activeAlgoStrategies.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Live Watchlist Panel */}
        <div className="mt-2 px-4 pt-4 border-t border-slate-100 flex-1 overflow-y-auto">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-semibold text-slate-500">Live Watchlist</span>
            <button
              type="button"
              onClick={() => setScreenshotModalOpen(true)}
              className="text-[11px] font-medium text-blue-700 hover:underline inline-flex items-center gap-1"
            >
              <Upload className="w-3 h-3" /> Import
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {equity.activeWatchlistSymbols.map((sym) => {
              const q = quotes[sym];
              const pos = (q?.changePercent ?? 0) >= 0;
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => openChartForSymbol(sym)}
                  className="w-full py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50 rounded px-1.5 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {sym.replace(/\.(NS|BO)$/, '')}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {q?.exchange ?? 'NSE'}
                    </div>
                  </div>
                  <div className="text-right font-mono-tabular shrink-0">
                    <div className="text-xs font-semibold text-slate-900">
                      {q ? formatINR(q.price) : '—'}
                    </div>
                    <div
                      className={`text-[11px] font-medium ${
                        pos ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      {q ? formatPercent(q.changePercent) : '—'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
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
                onClick={() => void handleAuthAction()}
                className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-white shrink-0"
                title="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleAuthAction()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" /> Sign In with Google
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-base font-bold text-slate-900">
                Stoxify
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
              {PRIMARY_WORKSPACES.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left rounded-lg ${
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
            <div className="p-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-medium text-slate-500">Mode</span>
                <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setMode('beginner')}
                    className={`px-2 py-1 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 ${
                      mode === 'beginner'
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600'
                    }`}
                  >
                    Beginner
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('pro')}
                    className={`px-2 py-1 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 ${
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
                  setMobileMenuOpen(false);
                  openLearnGuide(
                    activeTab === 'markets' && marketsView === 'charts'
                      ? 'chart_fundamentals'
                      : 'order_blocks'
                  );
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Visual Learn Guide</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">{activeWorkspaceMeta.label}</span>
              {activeSubTitle ? (
                <>
                  <span className="text-slate-300 hidden sm:inline">/</span>
                  <h1 className="font-semibold text-slate-900 truncate">{activeSubTitle}</h1>
                </>
              ) : (
                <h1 className="font-semibold text-slate-900 truncate sm:hidden">
                  {activeWorkspaceMeta.label}
                </h1>
              )}
            </div>
          </div>

          {/* Live Index Bar + Controls */}
          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden md:flex items-center gap-4 text-xs font-mono-tabular">
              <button
                type="button"
                onClick={() => openChartForSymbol('^NSEI')}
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
                onClick={() => openChartForSymbol('^BSESN')}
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

            <div className="flex items-center gap-2 shrink-0">
              <div
                className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
                role="group"
                aria-label="Experience mode"
              >
                <button
                  type="button"
                  onClick={() => setMode('beginner')}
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
                  onClick={() => setMode('pro')}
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
                  openLearnGuide(
                    activeTab === 'markets' && (marketsView === 'charts' || marketsView === 'screener')
                      ? 'chart_fundamentals'
                      : activeTab === 'lab'
                        ? 'risk_reward'
                        : 'order_blocks'
                  )
                }
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
                title="Open interactive visual trading guide"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Learn</span>
              </button>

              <button
                type="button"
                onClick={() => setAutoPoll((p) => !p)}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
                title={
                  lastUpdated
                    ? `${autoPoll ? 'Live sync on' : 'Sync paused'} · Updated ${new Date(lastUpdated).toLocaleTimeString('en-IN')}`
                    : 'Toggle live quote refresh'
                }
              >
                <RefreshCw
                  className={`w-3 h-3 ${loadingQuotes ? 'animate-spin text-blue-700' : ''}`}
                />
                <span>{autoPoll ? 'Live' : 'Paused'}</span>
              </button>

              {!user && (
                <button
                  type="button"
                  onClick={() => void handleAuthAction()}
                  className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" /> Sign In
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1360px] w-full mx-auto">
          {/* 1. HOME */}
          {activeTab === 'overview' && (
            <OverviewDashboardView
              holdings={enrichedHoldings}
              diagnostics={diagnostics}
              mfHoldings={mutualFunds.activeMutualFunds}
              mfAnalysis={mutualFunds.mfAnalysis}
              loadingMfAnalysis={mutualFunds.loadingMfAnalysis}
              niftyQuote={niftyQuote}
              sensexQuote={sensexQuote}
              obScan={orderBlocks.sharedObScan}
              loadingObScan={orderBlocks.loadingSharedObScan}
              savedObSetups={orderBlocks.activeObSetups}
              journalCount={orderBlocks.activeObJournal.length}
              isGuestMode={!user}
              busyDemo={portfolioActionBusy}
              onRefreshObScan={() => void orderBlocks.fetchSharedObScan(true)}
              onNavigate={(tab, subTab) => {
                if (tab === 'portfolio') {
                  navigate('wealth', 'equities');
                  return;
                }
                if (tab === 'mutualFunds') {
                  navigate('wealth', 'mutualFunds');
                  return;
                }
                if (tab === 'diagnostics') {
                  if (subTab === 'audit' || subTab === 'rotation' || subTab === 'allocation') {
                    setDiagnosticsSubTab(subTab);
                  }
                  navigate('wealth', 'diagnostics');
                  return;
                }
                if (tab === 'discovery') {
                  const targetView: MarketsSubView =
                    subTab === 'signals' || subTab === 'strategies' ? subTab : 'screener';
                  navigate('markets', targetView);
                  return;
                }
                if (tab === 'orderBlocks') {
                  if (subTab === 'setups' || subTab === 'journal') {
                    orderBlocks.setObFocusRequest({ symbol: '', subTab, nonce: Date.now() });
                  }
                  navigate('markets', 'zones');
                  return;
                }
                if (tab === 'charts') {
                  navigate('markets', 'charts');
                }
              }}
              onInspectObSetup={(symbol, side) => {
                orderBlocks.setObFocusRequest({ symbol, side, nonce: Date.now() });
                navigate('markets', 'zones');
              }}
              onBookmarkObCandidate={(candidate) => {
                const ob = candidate.activeOrderBlock;
                const tp = candidate.tradePlan;
                if (!ob || !tp) return;
                void orderBlocks.handleSaveObSetup({
                  symbol: candidate.symbol,
                  ticker: candidate.ticker,
                  companyName: candidate.companyName,
                  sector: candidate.sector,
                  timeframe: '15m',
                  bias: candidate.bias === 'BEARISH' ? 'BEARISH' : 'BULLISH',
                  zoneLow: ob.low,
                  zoneHigh: ob.high,
                  entryPrice: tp.entryMid,
                  stopLoss: tp.stopLoss,
                  targetPrice: tp.target1,
                  riskReward: tp.riskReward1,
                  setupTag: candidate.lastStructureBreak || 'OB_SETUP',
                });
              }}
              onAddStock={() => {
                setEditingHolding(null);
                setPrefillHolding(null);
                setAddModalOpen(true);
              }}
              onUploadStockScreenshot={() => setScreenshotModalOpen(true)}
              onAddMutualFund={() => {
                setEditingMfHolding(null);
                setAddMfModalOpen(true);
              }}
              onImportMutualFunds={() => setMfImportModalOpen(true)}
              onPreloadAllDemo={() => void handlePreloadAllDemo()}
              onInspectChart={(sym, avgBuy) =>
                openChartForSymbol(sym, avgBuy ? { avgBuyPrice: avgBuy } : null)
              }
            />
          )}

          {/* 2. MY PORTFOLIO (Equities · Mutual Funds · Health & AI Audit) */}
          {activeTab === 'wealth' && (
            <>
              <WorkspaceSubNav
                items={wealthNavItems}
                activeKey={wealthView}
                onChange={setWealthView}
              />
              <Suspense fallback={<WorkspaceTabFallback />}>
                {wealthView === 'equities' && (
                  <PortfolioView
                    holdings={enrichedHoldings}
                    diagnostics={diagnostics}
                    loadingQuotes={loadingQuotes}
                    isGuestMode={!user}
                    aiRatings={aiAudit.aiAnalysis?.ratings}
                    busyAction={portfolioActionBusy}
                    onAddHolding={() => {
                      setEditingHolding(null);
                      setPrefillHolding(null);
                      setAddModalOpen(true);
                    }}
                    onUploadScreenshot={() => setScreenshotModalOpen(true)}
                    onEditHolding={(holding) => {
                      setEditingHolding(holding);
                      setPrefillHolding(null);
                      setAddModalOpen(true);
                    }}
                    onDeleteHolding={(id) => void equity.handleDeleteHolding(id)}
                    onInspectChart={(sym, avgBuy) =>
                      openChartForSymbol(sym, avgBuy ? { avgBuyPrice: avgBuy } : null)
                    }
                    onOpenDiagnostics={() => {
                      setDiagnosticsSubTab('allocation');
                      setWealthView('diagnostics');
                    }}
                    onRunAiAudit={() => {
                      setDiagnosticsSubTab('audit');
                      setWealthView('diagnostics');
                      void aiAudit.handleRunAiAnalysis();
                    }}
                    onPreloadDemo={() => void handlePreloadDemoEquities()}
                    onClearAll={() => setClearConfirmTarget('equities')}
                    onRefreshQuotes={() => void fetchQuotes(true)}
                  />
                )}

                {wealthView === 'mutualFunds' && (
                  <MutualFundsView
                    holdings={mutualFunds.activeMutualFunds}
                    analysis={mutualFunds.mfAnalysis}
                    loadingAnalysis={mutualFunds.loadingMfAnalysis}
                    analysisError={mutualFunds.mfAnalysisError}
                    isGuestMode={!user}
                    taxSlabPct={mutualFunds.mfTaxSlabPct}
                    ltcgExemptionRemaining={mutualFunds.mfLtcgExemption}
                    busyAction={portfolioActionBusy}
                    onChangeTaxProfile={(slab, ltcg) => {
                      mutualFunds.setMfTaxSlabPct(slab);
                      mutualFunds.setMfLtcgExemption(ltcg);
                    }}
                    onAddFund={() => {
                      setEditingMfHolding(null);
                      setAddMfModalOpen(true);
                    }}
                    onImportCasOrScreenshot={() => setMfImportModalOpen(true)}
                    onEditFund={(holding) => {
                      setEditingMfHolding(holding);
                      setAddMfModalOpen(true);
                    }}
                    onDeleteFund={(id) => void mutualFunds.handleDeleteMutualFund(id)}
                    onPreloadDemo={() => void handlePreloadDemoMutualFunds()}
                    onClearAll={() => setClearConfirmTarget('mutualFunds')}
                    aiAdvice={mutualFunds.mfAiAdvice}
                    aiAdviceLoading={mutualFunds.mfAiLoading}
                    aiAdviceError={mutualFunds.mfAiError}
                    onGenerateAiAdvice={() => void mutualFunds.handleGenerateMfAiAdvice()}
                    onRefreshAnalysis={() => void mutualFunds.fetchMutualFundAnalysis()}
                    savedSipBaskets={mutualFunds.activeSipBaskets}
                    onSaveSipBasket={mutualFunds.handleSaveSipBasket}
                    onUpdateSipBasket={mutualFunds.handleUpdateSipBasket}
                    onDeleteSipBasket={mutualFunds.handleDeleteSipBasket}
                    onAddBasketToMutualFunds={mutualFunds.handleAddBasketToMutualFunds}
                    onNotify={(msg, tone) => showToast(msg, tone)}
                  />
                )}

                {wealthView === 'diagnostics' && (
                  <HealthDiagnosticsView
                    holdings={enrichedHoldings}
                    diagnostics={diagnostics}
                    niftyQuote={niftyQuote}
                    aiAnalysis={aiAudit.aiAnalysis}
                    aiLoading={aiAudit.aiLoading}
                    aiProgress={aiAudit.aiBatchProgress}
                    aiError={aiAudit.aiError}
                    activeSubTab={diagnosticsSubTab}
                    onChangeSubTab={setDiagnosticsSubTab}
                    onRunAiAnalysis={() => void aiAudit.handleRunAiAnalysis()}
                    rotationData={aiAudit.rotationData}
                    rotationLoading={aiAudit.rotationLoading}
                    rotationError={aiAudit.rotationError}
                    onRunCapitalRotation={() => void aiAudit.handleRunCapitalRotation()}
                    onToggleWatchlist={(sym, name, exch, sec) =>
                      void equity.handleToggleWatchlist(sym, name, exch, sec)
                    }
                    isInWatchlist={equity.isInWatchlist}
                    onStageRotationBuy={(
                      pick: RotationReplacementPick,
                      freedCapitalInr?: number,
                      sourceTicker?: string
                    ) => {
                      const estQty =
                        freedCapitalInr && pick.livePrice > 0
                          ? Math.max(1, Math.floor(freedCapitalInr / pick.livePrice))
                          : 10;
                      setEditingHolding(null);
                      setPrefillHolding({
                        symbol: pick.symbol,
                        companyName: pick.companyName,
                        exchange: pick.exchange,
                        sector: pick.sector,
                        avgBuyPrice: pick.livePrice,
                        quantity: estQty,
                        notes: sourceTicker
                          ? `Rotated from ${sourceTicker} (Target ${formatINR(pick.suggestedTarget)} / SL ${formatINR(pick.suggestedStopLoss)})`
                          : `Rotation Setup (Score ${pick.undervaluedScore})`,
                        source: 'signal',
                      });
                      setAddModalOpen(true);
                    }}
                    onInspectChart={(sym, levels) => openChartForSymbol(sym, levels ?? null)}
                    onInspectBacktest={openBacktestingForSymbol}
                  />
                )}
              </Suspense>
            </>
          )}

          {/* 3. CORPORATE ALERTS */}
          {activeTab === 'alerts' && (
            <Suspense fallback={<WorkspaceTabFallback />}>
              <CorporateAlertsView
                portfolioSymbols={holdingSymbols}
                watchlistSymbols={equity.activeWatchlistSymbols}
                isGuestMode={!user}
                prefs={alerts.activeAlertPrefs}
                savedAlerts={alerts.activeSavedAlerts}
                onSavePrefs={alerts.handleSaveAlertPrefs}
                onSaveAlert={alerts.handleSaveCorporateAlert}
                onDeleteSavedAlert={alerts.handleDeleteSavedCorporateAlert}
                onOpenChart={(sym) => openChartForSymbol(sym, null)}
              />
            </Suspense>
          )}

          {/* 4. MARKETS & SETUPS (Zones · Charts · Screener · Signals · AI Baskets) */}
          {activeTab === 'markets' && (
            <>
              <WorkspaceSubNav
                items={marketsNavItems}
                activeKey={marketsView}
                onChange={setMarketsView}
              />
              <Suspense fallback={<WorkspaceTabFallback />}>
                {marketsView === 'zones' && (
                  <OrderBlockTerminalView
                    portfolioSymbols={holdingSymbols}
                    watchlistSymbols={equity.activeWatchlistSymbols}
                    quotes={quotes}
                    savedSetups={orderBlocks.activeObSetups}
                    journalEntries={orderBlocks.activeObJournal}
                    isGuestMode={!user}
                    onSaveSetup={orderBlocks.handleSaveObSetup}
                    onUpdateSetup={orderBlocks.handleUpdateObSetup}
                    onDeleteSetup={orderBlocks.handleDeleteObSetup}
                    onSaveJournalEntry={orderBlocks.handleSaveObJournalEntry}
                    onDeleteJournalEntry={orderBlocks.handleDeleteObJournalEntry}
                    onOpenLiveChart={(sym, levels) => openChartForSymbol(sym, levels ?? null)}
                    onAddToWatchlist={(sym, name, sector, alertPrice) =>
                      void equity.handleAddObSymbolToWatchlist(sym, name, sector, alertPrice)
                    }
                    onSendToPaperAlgo={handleSendObSetupToPaperAlgo}
                    onNotify={(msg, tone) => showToast(msg, tone)}
                    learnFilterPreset={orderBlocks.obLearnFilterPreset}
                    initialScanData={orderBlocks.sharedObScan}
                    onScanDataUpdated={orderBlocks.setSharedObScan}
                    focusRequest={orderBlocks.obFocusRequest}
                  />
                )}

                {marketsView === 'charts' && (
                  <MarketChartTerminal
                    symbol={selectedChartSymbol}
                    onSelectSymbol={(sym) => setSelectedChartSymbol(sym)}
                    overlayLevels={chartOverlays}
                    onClearOverlay={() => setChartOverlays(null)}
                    portfolioRating={
                      aiAudit.aiAnalysis?.ratings.find(
                        (r) => r.symbol.toUpperCase() === selectedChartSymbol.toUpperCase()
                      ) ?? null
                    }
                    portfolioAnalysisMeta={
                      aiAudit.aiAnalysis
                        ? {
                            analyzedAt: aiAudit.aiAnalysis.analyzedAt,
                            analysisSource: aiAudit.aiAnalysis.analysisSource ?? 'gemini',
                            quotaNotice: aiAudit.aiAnalysis.quotaNotice,
                            benchmarkNifty6M: aiAudit.aiAnalysis.benchmarkNifty6M,
                            livePrice: quotes[selectedChartSymbol]?.price,
                            companyName: quotes[selectedChartSymbol]?.shortName,
                            exchange: quotes[selectedChartSymbol]?.exchange,
                            sector: quotes[selectedChartSymbol]?.sector,
                          }
                        : null
                    }
                    onOutlookUpdated={(updated) => {
                      aiAudit.setAiAnalysis((prev) => {
                        if (!prev) return prev;
                        const targetSym = updated.symbol.toUpperCase();
                        if (!prev.ratings.some((r) => r.symbol.toUpperCase() === targetSym)) {
                          return prev;
                        }
                        return {
                          ...prev,
                          ratings: prev.ratings.map((r) =>
                            r.symbol.toUpperCase() === targetSym
                              ? {
                                  ...r,
                                  rating: updated.rating,
                                  conviction: updated.conviction,
                                  headline: updated.headline,
                                  rationale: updated.rationale,
                                  keyRisk: updated.keyRisk,
                                  suggestedTarget: updated.suggestedTarget,
                                  suggestedStopLoss: updated.suggestedStopLoss,
                                  projection: updated.projection,
                                  guardrailStatus: updated.guardrailStatus,
                                  guardrailNote: updated.guardrailNote,
                                  confidence: updated.confidence ?? r.confidence,
                                  fundamentals: updated.fundamentals ?? r.fundamentals,
                                  calibration: updated.calibration ?? r.calibration,
                                }
                              : r
                          ),
                          analyzedAt: updated.analyzedAt,
                        };
                      });
                    }}
                    onInspectBacktest={openBacktestingForSymbol}
                    onAddHoldingClick={(sym) => {
                      setEditingHolding(null);
                      setPrefillHolding(
                        sym
                          ? {
                              symbol: sym,
                              companyName: quotes[sym]?.shortName,
                              exchange: quotes[sym]?.exchange === 'BSE' ? 'BSE' : 'NSE',
                              sector: quotes[sym]?.sector,
                              avgBuyPrice: quotes[sym]?.price,
                              source: 'manual',
                            }
                          : null
                      );
                      setAddModalOpen(true);
                    }}
                    onToggleWatchlist={(sym, name, exch, sec) =>
                      void equity.handleToggleWatchlist(sym, name, exch, sec)
                    }
                    isInWatchlist={equity.isInWatchlist}
                  />
                )}

                {marketsView === 'screener' && (
                  <ProScreenerView
                    onInspectChart={(sym) => openChartForSymbol(sym, null)}
                    onToggleWatchlist={(sym, name, exch, sec) =>
                      void equity.handleToggleWatchlist(sym, name, exch, sec)
                    }
                    isInWatchlist={equity.isInWatchlist}
                  />
                )}

                {marketsView === 'signals' && (
                  <ResearchSignalsView
                    onInspectSignalChart={(sym, levels) => openChartForSymbol(sym, levels)}
                    onLogSignalPosition={(prefill) => {
                      setEditingHolding(null);
                      setPrefillHolding(prefill);
                      setAddModalOpen(true);
                    }}
                  />
                )}

                {marketsView === 'strategies' && (
                  <AiStrategiesView
                    onInspectChart={(sym) => openChartForSymbol(sym, null)}
                    onToggleWatchlist={(sym, name, exch, sec) =>
                      void equity.handleToggleWatchlist(sym, name, exch, sec)
                    }
                    isInWatchlist={equity.isInWatchlist}
                    onStageBuy={(constituent, strategyName) => {
                      const defaultQty =
                        constituent.price > 0
                          ? Math.max(1, Math.round(25000 / constituent.price))
                          : 10;
                      setEditingHolding(null);
                      setPrefillHolding({
                        symbol: constituent.symbol,
                        companyName: constituent.name,
                        exchange: constituent.exchange,
                        sector: constituent.sector,
                        avgBuyPrice: constituent.price,
                        quantity: defaultQty,
                        notes: `${strategyName} constituent (${constituent.weightPercent}% basket weight)`,
                        source: 'signal',
                      });
                      setAddModalOpen(true);
                    }}
                  />
                )}
              </Suspense>
            </>
          )}

          {/* 5. QUANT LAB (Backtesting & Calibration · Algo Paper Lab) */}
          {activeTab === 'lab' && (
            <>
              <WorkspaceSubNav
                items={labNavItems}
                activeKey={labView}
                onChange={setLabView}
              />
              <Suspense fallback={<WorkspaceTabFallback />}>
                {labView === 'backtesting' && (
                  <BacktestingCalibrationView
                    holdings={enrichedHoldings}
                    isGuestMode={!user}
                    savedRuns={algo.activeBacktestRuns}
                    initialSymbolFilter={algo.backtestSymbolFilter}
                    onClearInitialSymbolFilter={() => algo.setBacktestSymbolFilter(null)}
                    onSaveRun={algo.handleSaveBacktestRun}
                    onDeleteRun={algo.handleDeleteBacktestRun}
                    onInspectChart={(sym, levels) => openChartForSymbol(sym, levels ?? null)}
                  />
                )}

                {labView === 'algo' && (
                  <AlgoTradingView
                    strategies={algo.activeAlgoStrategies}
                    orders={algo.activeAlgoOrders}
                    quotes={quotes}
                    isGuestMode={!user}
                    paperEvalResult={algo.paperEvalResult}
                    paperEvalLoading={algo.paperEvalLoading}
                    autoTickEnabled={algo.autoTickAlgo}
                    onToggleAutoTick={() => algo.setAutoTickAlgo((prev) => !prev)}
                    onEvaluatePaperNow={() => void algo.evaluatePaperEngine()}
                    onSaveStrategy={algo.handleSaveAlgoStrategy}
                    onToggleStrategyStatus={algo.handleToggleAlgoStatus}
                    onDeleteStrategy={algo.handleDeleteAlgoStrategy}
                    onHaltAllBots={algo.handleHaltAllBots}
                    onSquareOffPosition={(pos) => algo.handleSquareOffPaperPosition(pos, quotes)}
                    onClearOrders={algo.handleClearAlgoOrders}
                    onInspectChart={(sym, levels) => openChartForSymbol(sym, levels ?? null)}
                  />
                )}
              </Suspense>
            </>
          )}
        </main>
      </div>

      {/* Modals (lazy-loaded on demand) */}
      {addModalOpen && (
        <Suspense fallback={null}>
          <AddHoldingModal
            open={addModalOpen}
            onClose={() => {
              setAddModalOpen(false);
              setEditingHolding(null);
              setPrefillHolding(null);
            }}
            editingHolding={editingHolding}
            prefill={prefillHolding}
            onSave={equity.handleSaveHolding}
          />
        </Suspense>
      )}

      {screenshotModalOpen && (
        <Suspense fallback={null}>
          <ScreenshotImportModal
            open={screenshotModalOpen}
            existingCount={equity.activeHoldings.length}
            onClose={() => setScreenshotModalOpen(false)}
            onImportConfirmed={equity.handleImportScreenshotHoldings}
          />
        </Suspense>
      )}

      {addMfModalOpen && (
        <Suspense fallback={null}>
          <AddMutualFundModal
            open={addMfModalOpen}
            onClose={() => {
              setAddMfModalOpen(false);
              setEditingMfHolding(null);
            }}
            editingHolding={editingMfHolding}
            onSave={mutualFunds.handleSaveMutualFund}
          />
        </Suspense>
      )}

      {mfImportModalOpen && (
        <Suspense fallback={null}>
          <MfImportModal
            open={mfImportModalOpen}
            onClose={() => setMfImportModalOpen(false)}
            onImportConfirmed={mutualFunds.handleImportMutualFunds}
          />
        </Suspense>
      )}

      <ConfirmActionModal
        open={clearConfirmTarget !== null}
        title={
          clearConfirmTarget === 'equities'
            ? 'Clear All Equity Holdings?'
            : 'Clear All Mutual Fund Holdings?'
        }
        description={
          clearConfirmTarget === 'equities'
            ? `This will permanently delete all ${equity.activeHoldings.length} stock ${
                equity.activeHoldings.length === 1 ? 'position' : 'positions'
              } from your ${user ? 'cloud portfolio' : 'current session'}. You can re-import screenshots or pre-load demo stocks anytime.`
            : `This will permanently delete all ${mutualFunds.activeMutualFunds.length} mutual fund ${
                mutualFunds.activeMutualFunds.length === 1 ? 'scheme' : 'schemes'
              } from your ${user ? 'cloud portfolio' : 'current session'}. You can re-import a CAS PDF / screenshot or pre-load demo funds anytime.`
        }
        confirmLabel={
          clearConfirmTarget === 'equities' ? 'Delete All Stocks' : 'Delete All Mutual Funds'
        }
        busy={portfolioActionBusy}
        onCancel={() => setClearConfirmTarget(null)}
        onConfirm={() => void handleExecuteClearAll()}
      />

      {/* Interactive Visual Learn Guide Drawer */}
      <Suspense fallback={null}>
        <VisualLearnGuideDrawer onShowLiveExample={handleLearnGuideLiveExample} />
      </Suspense>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border shadow-lg text-xs font-medium flex items-center gap-2 ${
            toast.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          {toast.type === 'error' && <ShieldAlert className="w-4 h-4 text-red-700 shrink-0" />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
