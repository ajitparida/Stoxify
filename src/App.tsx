import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  AppMobileDrawer,
  AppSidebar,
  AppTopBar,
  MobileBottomNavBar,
  PRIMARY_WORKSPACES,
} from './components/layout/AppShellNavigation';
import { CommandPaletteModal } from './components/layout/CommandPaletteModal';
import { AppModalsShell, type HoldingPrefill } from './components/layout/AppModalsShell';
import {
  AppWorkspaceViewport,
  buildWorkspaceSubNavs,
  type ObPaperAlgoHandoffSetup,
} from './components/layout/AppWorkspaceViewport';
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
import { usePriceAlertMonitor } from './hooks/usePriceAlertMonitor';
import { useWorkspaceRoute } from './hooks/useWorkspaceRoute';
import type { LearnChapterId } from './utils/beginnerIntelligence';
import type { HoldingRecord, MutualFundHoldingRecord } from './types/market';
import { computePortfolioDiagnostics, enrichHoldings } from './utils/portfolioAnalytics';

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
  const [mobileDrawerSection, setMobileDrawerSection] = useState<'nav' | 'watchlist'>('nav');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [chartOverlays, setChartOverlays] = useState<ChartOverlayLevels | null>(null);

  // Auth State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Modals & Notifications
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingHolding, setEditingHolding] = useState<HoldingRecord | null>(null);
  const [prefillHolding, setPrefillHolding] = useState<HoldingPrefill | null>(null);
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

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        setCommandPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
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

  const priceAlerts = usePriceAlertMonitor({
    watchlistItems: equity.activeWatchlistItems,
    obSetups: orderBlocks.activeObSetups,
    quotes,
    showToast,
    onMarkWatchlistTriggered: equity.handleMarkWatchlistAlertTriggered,
    onAcknowledgeWatchlist: equity.handleAcknowledgeWatchlistAlerts,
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

  const handleOpenAddHolding = useCallback(
    (prefill: HoldingPrefill | null = null, editing: HoldingRecord | null = null) => {
      setEditingHolding(editing);
      setPrefillHolding(prefill);
      setAddModalOpen(true);
    },
    []
  );

  const handleOpenAddMfModal = useCallback((editing: MutualFundHoldingRecord | null = null) => {
    setEditingMfHolding(editing);
    setAddMfModalOpen(true);
  }, []);

  const handleSendObSetupToPaperAlgo = async (setup: ObPaperAlgoHandoffSetup) => {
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

  const { wealthNavItems, marketsNavItems, labNavItems } = useMemo(
    () =>
      buildWorkspaceSubNavs({
        equities: equity.activeHoldings.length,
        mutualFunds: mutualFunds.activeMutualFunds.length,
        deadStocks: diagnostics.deadStocks.length,
        obSetups: orderBlocks.activeObSetups.length,
        algoStrategies: algo.activeAlgoStrategies.length,
      }),
    [
      equity.activeHoldings.length,
      mutualFunds.activeMutualFunds.length,
      diagnostics.deadStocks.length,
      orderBlocks.activeObSetups.length,
      algo.activeAlgoStrategies.length,
    ]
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
      <AppSidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        deadStocksCount={diagnostics.deadStocks.length}
        totalWealthCount={totalWealthCount}
        savedAlertsCount={alerts.activeSavedAlerts.length}
        savedObSetupsCount={orderBlocks.activeObSetups.length}
        algoStrategiesCount={algo.activeAlgoStrategies.length}
        watchlistItems={equity.activeWatchlistItems}
        quotes={quotes}
        user={user}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenImportModal={() => setScreenshotModalOpen(true)}
        onInspectChart={(sym, targetPrice) =>
          openChartForSymbol(sym, targetPrice ? { targetPrice } : null)
        }
        onAddWatchlistStock={equity.handleAddWatchlistStock}
        onRemoveWatchlistStock={equity.handleRemoveWatchlistStock}
        onMoveWatchlistItem={equity.handleMoveWatchlistItem}
        onReorderWatchlist={equity.handleReorderWatchlist}
        onSetWatchlistAlert={equity.handleSetWatchlistAlert}
        onAuthAction={() => void handleAuthAction()}
      />

      <AppMobileDrawer
        open={mobileMenuOpen}
        initialSection={mobileDrawerSection}
        activeTab={activeTab}
        marketsView={marketsView}
        mode={mode}
        watchlistItems={equity.activeWatchlistItems}
        quotes={quotes}
        user={user}
        onClose={() => setMobileMenuOpen(false)}
        onSelectTab={setActiveTab}
        onSetMode={setMode}
        onOpenLearnGuide={openLearnGuide}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onInspectChart={(sym, targetPrice) =>
          openChartForSymbol(sym, targetPrice ? { targetPrice } : null)
        }
        onAddWatchlistStock={equity.handleAddWatchlistStock}
        onRemoveWatchlistStock={equity.handleRemoveWatchlistStock}
        onMoveWatchlistItem={equity.handleMoveWatchlistItem}
        onReorderWatchlist={equity.handleReorderWatchlist}
        onSetWatchlistAlert={equity.handleSetWatchlistAlert}
        onAuthAction={() => void handleAuthAction()}
      />

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <AppTopBar
          activeTab={activeTab}
          marketsView={marketsView}
          workspaceLabel={activeWorkspaceMeta.label}
          subTitle={activeSubTitle}
          niftyQuote={niftyQuote}
          sensexQuote={sensexQuote}
          isBeginner={isBeginner}
          autoPoll={autoPoll}
          loadingQuotes={loadingQuotes}
          lastUpdated={lastUpdated}
          user={user}
          triggeredAlerts={priceAlerts.triggeredAlerts}
          armedAlerts={priceAlerts.armedAlerts}
          unreadAlertCount={priceAlerts.unreadCount}
          onAcknowledgeAllAlerts={priceAlerts.acknowledgeAll}
          onRearmAlert={equity.handleRearmWatchlistAlert}
          onClearAlert={(sym) => equity.handleSetWatchlistAlert(sym, 0, 'ABOVE')}
          onOpenWatchlistManager={() => {
            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
              setMobileDrawerSection('watchlist');
              setMobileMenuOpen(true);
            } else {
              showToast('Use the Bell icon on any Watchlist item in the left sidebar to set price targets.');
            }
          }}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenMobileMenu={() => {
            setMobileDrawerSection('nav');
            setMobileMenuOpen(true);
          }}
          onInspectChart={(sym, targetPrice) =>
            openChartForSymbol(sym, targetPrice ? { targetPrice } : null)
          }
          onSetMode={setMode}
          onOpenLearnGuide={openLearnGuide}
          onToggleAutoPoll={() => setAutoPoll((p) => !p)}
          onAuthAction={() => void handleAuthAction()}
        />

        <AppWorkspaceViewport
          activeTab={activeTab}
          wealthView={wealthView}
          setWealthView={setWealthView}
          marketsView={marketsView}
          setMarketsView={setMarketsView}
          labView={labView}
          setLabView={setLabView}
          navigate={navigate}
          wealthNavItems={wealthNavItems}
          marketsNavItems={marketsNavItems}
          labNavItems={labNavItems}
          diagnosticsSubTab={diagnosticsSubTab}
          setDiagnosticsSubTab={setDiagnosticsSubTab}
          selectedChartSymbol={selectedChartSymbol}
          setSelectedChartSymbol={setSelectedChartSymbol}
          chartOverlays={chartOverlays}
          setChartOverlays={setChartOverlays}
          isGuestMode={!user}
          portfolioActionBusy={portfolioActionBusy}
          holdingSymbols={holdingSymbols}
          enrichedHoldings={enrichedHoldings}
          diagnostics={diagnostics}
          quotes={quotes}
          loadingQuotes={loadingQuotes}
          niftyQuote={niftyQuote}
          sensexQuote={sensexQuote}
          fetchQuotes={fetchQuotes}
          equity={equity}
          mutualFunds={mutualFunds}
          algo={algo}
          alerts={alerts}
          orderBlocks={orderBlocks}
          aiAudit={aiAudit}
          openChartForSymbol={openChartForSymbol}
          openBacktestingForSymbol={openBacktestingForSymbol}
          onSendObSetupToPaperAlgo={handleSendObSetupToPaperAlgo}
          onOpenAddHolding={handleOpenAddHolding}
          onOpenScreenshotModal={() => setScreenshotModalOpen(true)}
          onOpenAddMfModal={handleOpenAddMfModal}
          onOpenMfImportModal={() => setMfImportModalOpen(true)}
          onPreloadDemoEquities={() => void handlePreloadDemoEquities()}
          onPreloadDemoMutualFunds={() => void handlePreloadDemoMutualFunds()}
          onPreloadAllDemo={() => void handlePreloadAllDemo()}
          onRequestClearAll={(target) => setClearConfirmTarget(target)}
          showToast={showToast}
        />
      </div>

      <AppModalsShell
        isSignedIn={Boolean(user)}
        holdingsCount={equity.activeHoldings.length}
        mutualFundsCount={mutualFunds.activeMutualFunds.length}
        portfolioActionBusy={portfolioActionBusy}
        addModalOpen={addModalOpen}
        editingHolding={editingHolding}
        prefillHolding={prefillHolding}
        onCloseAddHolding={() => {
          setAddModalOpen(false);
          setEditingHolding(null);
          setPrefillHolding(null);
        }}
        onSaveHolding={equity.handleSaveHolding}
        screenshotModalOpen={screenshotModalOpen}
        onCloseScreenshotModal={() => setScreenshotModalOpen(false)}
        onImportScreenshotHoldings={equity.handleImportScreenshotHoldings}
        addMfModalOpen={addMfModalOpen}
        editingMfHolding={editingMfHolding}
        onCloseAddMfModal={() => {
          setAddMfModalOpen(false);
          setEditingMfHolding(null);
        }}
        onSaveMutualFund={mutualFunds.handleSaveMutualFund}
        mfImportModalOpen={mfImportModalOpen}
        onCloseMfImportModal={() => setMfImportModalOpen(false)}
        onImportMutualFunds={mutualFunds.handleImportMutualFunds}
        clearConfirmTarget={clearConfirmTarget}
        onCancelClear={() => setClearConfirmTarget(null)}
        onConfirmClear={() => void handleExecuteClearAll()}
        onLearnGuideLiveExample={handleLearnGuideLiveExample}
        toast={toast}
      />

      <CommandPaletteModal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        quotes={quotes}
        holdings={equity.activeHoldings}
        watchlistItems={equity.activeWatchlistItems}
        mode={mode}
        onNavigate={(tab, view, symbol) => navigate(tab, view, symbol)}
        onInspectChart={(sym) => openChartForSymbol(sym)}
        onToggleWatchlist={equity.handleToggleWatchlist}
        onAddHoldingPrefill={(prefill) => handleOpenAddHolding(prefill)}
        onOpenScreenshotImport={() => setScreenshotModalOpen(true)}
        onOpenAddMf={() => handleOpenAddMfModal()}
        onOpenMfImport={() => setMfImportModalOpen(true)}
        onToggleMode={() => setMode(mode === 'beginner' ? 'pro' : 'beginner')}
        onOpenLearnGuide={openLearnGuide}
      />

      <MobileBottomNavBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        unreadAlertCount={priceAlerts.unreadCount}
      />
    </div>
  );
}
