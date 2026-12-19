import { lazy, Suspense, type Dispatch, type SetStateAction } from 'react';
import {
  Activity,
  Bot,
  Briefcase,
  CandlestickChart,
  Crosshair,
  Filter,
  FlaskConical,
  Layers,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { OverviewDashboardView } from '../OverviewDashboardView';
import { WorkspaceSubNav, type WorkspaceSubNavItem } from '../WorkspaceSubNav';
import type { DiagnosticsSubTab } from '../HealthDiagnosticsView';
import type { ChartOverlayLevels } from '../MarketChartTerminal';
import type { HoldingPrefill } from './AppModalsShell';
import type { useAlgoAndBacktestWorkspace } from '../../hooks/useAlgoAndBacktestWorkspace';
import type { useCorporateAlertsWorkspace } from '../../hooks/useCorporateAlertsWorkspace';
import type { useEquityPortfolioWorkspace } from '../../hooks/useEquityPortfolioWorkspace';
import type { useMutualFundsWorkspace } from '../../hooks/useMutualFundsWorkspace';
import type { useOrderBlocksWorkspace } from '../../hooks/useOrderBlocksWorkspace';
import type { usePortfolioAiAudit } from '../../hooks/usePortfolioAiAudit';
import type {
  LabSubView,
  MarketsSubView,
  WealthSubView,
  WorkspaceTab,
} from '../../hooks/useWorkspaceRoute';
import type {
  EnrichedHolding,
  HoldingRecord,
  MarketQuote,
  MutualFundHoldingRecord,
  ObTimeframe,
  RotationReplacementPick,
} from '../../types/market';
import { formatINR, type PortfolioDiagnosticsSummary } from '../../utils/portfolioAnalytics';

const AiStrategiesView = lazy(() =>
  import('../AiStrategiesView').then((m) => ({ default: m.AiStrategiesView }))
);
const AlgoTradingView = lazy(() =>
  import('../AlgoTradingView').then((m) => ({ default: m.AlgoTradingView }))
);
const BacktestingCalibrationView = lazy(() =>
  import('../BacktestingCalibrationView').then((m) => ({
    default: m.BacktestingCalibrationView,
  }))
);
const CorporateAlertsView = lazy(() =>
  import('../CorporateAlertsView').then((m) => ({ default: m.CorporateAlertsView }))
);
const HealthDiagnosticsView = lazy(() =>
  import('../HealthDiagnosticsView').then((m) => ({ default: m.HealthDiagnosticsView }))
);
const MarketChartTerminal = lazy(() =>
  import('../MarketChartTerminal').then((m) => ({ default: m.MarketChartTerminal }))
);
const MutualFundsView = lazy(() =>
  import('../MutualFundsView').then((m) => ({ default: m.MutualFundsView }))
);
const OrderBlockTerminalView = lazy(() =>
  import('../OrderBlockTerminalView').then((m) => ({
    default: m.OrderBlockTerminalView,
  }))
);
const PortfolioView = lazy(() =>
  import('../PortfolioView').then((m) => ({ default: m.PortfolioView }))
);
const ProScreenerView = lazy(() =>
  import('../ProScreenerView').then((m) => ({ default: m.ProScreenerView }))
);
const ResearchSignalsView = lazy(() =>
  import('../ResearchSignalsView').then((m) => ({ default: m.ResearchSignalsView }))
);

function WorkspaceTabFallback() {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-8 flex items-center justify-center gap-3 text-slate-500 text-xs font-medium min-h-[280px]">
      <RefreshCw className="w-4 h-4 animate-spin text-blue-700" />
      <span>Loading workspace...</span>
    </div>
  );
}

export function buildWorkspaceSubNavs(counts: {
  equities: number;
  mutualFunds: number;
  deadStocks: number;
  obSetups: number;
  algoStrategies: number;
}): {
  wealthNavItems: Array<WorkspaceSubNavItem<WealthSubView>>;
  marketsNavItems: Array<WorkspaceSubNavItem<MarketsSubView>>;
  labNavItems: Array<WorkspaceSubNavItem<LabSubView>>;
} {
  return {
    wealthNavItems: [
      {
        key: 'equities',
        label: 'Equity Holdings',
        description: 'Live NSE/BSE portfolio P&L, health classification, and CSV/screenshot import',
        icon: Briefcase,
        count: counts.equities,
      },
      {
        key: 'mutualFunds',
        label: 'Mutual Funds',
        description: 'AMFI NAV tracking, Direct vs Regular fee audit, FIFO tax & dynamic SIP baskets',
        icon: Layers,
        count: counts.mutualFunds,
      },
      {
        key: 'diagnostics',
        label: 'Health & AI Audit',
        description: 'Batched AI ratings, Smart Capital Rotation, allocation balance & Nifty hedge',
        icon: Activity,
        alertCount: counts.deadStocks,
      },
    ],
    marketsNavItems: [
      {
        key: 'zones',
        label: 'Smart Money Zones',
        description: 'Order-block scanner, liquidity sweeps, buy/sell plans & SMC trade journal',
        icon: Crosshair,
        count: counts.obSetups,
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
    labNavItems: [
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
        count: counts.algoStrategies,
      },
    ],
  };
}

export interface ObPaperAlgoHandoffSetup {
  symbol: string;
  ticker: string;
  companyName: string;
  timeframe: ObTimeframe;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  stopLoss: number;
  targetPrice: number;
  setupLabel: string;
}

interface AppWorkspaceViewportProps {
  activeTab: WorkspaceTab;
  wealthView: WealthSubView;
  setWealthView: (view: WealthSubView) => void;
  marketsView: MarketsSubView;
  setMarketsView: (view: MarketsSubView) => void;
  labView: LabSubView;
  setLabView: (view: LabSubView) => void;
  navigate: (tab: WorkspaceTab, subView?: WealthSubView | MarketsSubView | LabSubView) => void;
  wealthNavItems: Array<WorkspaceSubNavItem<WealthSubView>>;
  marketsNavItems: Array<WorkspaceSubNavItem<MarketsSubView>>;
  labNavItems: Array<WorkspaceSubNavItem<LabSubView>>;
  diagnosticsSubTab: DiagnosticsSubTab;
  setDiagnosticsSubTab: Dispatch<SetStateAction<DiagnosticsSubTab>>;
  selectedChartSymbol: string;
  setSelectedChartSymbol: (symbol: string) => void;
  chartOverlays: ChartOverlayLevels | null;
  setChartOverlays: Dispatch<SetStateAction<ChartOverlayLevels | null>>;
  isGuestMode: boolean;
  portfolioActionBusy: boolean;
  holdingSymbols: string[];
  enrichedHoldings: EnrichedHolding[];
  diagnostics: PortfolioDiagnosticsSummary;
  quotes: Record<string, MarketQuote>;
  loadingQuotes: boolean;
  niftyQuote: MarketQuote | null;
  sensexQuote: MarketQuote | null;
  fetchQuotes: (force?: boolean) => Promise<void>;
  equity: ReturnType<typeof useEquityPortfolioWorkspace>;
  mutualFunds: ReturnType<typeof useMutualFundsWorkspace>;
  algo: ReturnType<typeof useAlgoAndBacktestWorkspace>;
  alerts: ReturnType<typeof useCorporateAlertsWorkspace>;
  orderBlocks: ReturnType<typeof useOrderBlocksWorkspace>;
  aiAudit: ReturnType<typeof usePortfolioAiAudit>;
  openChartForSymbol: (symbol: string, overlays?: ChartOverlayLevels | null) => void;
  openBacktestingForSymbol: (symbol: string) => void;
  onSendObSetupToPaperAlgo: (setup: ObPaperAlgoHandoffSetup) => Promise<void>;
  onOpenAddHolding: (prefill?: HoldingPrefill | null, editing?: HoldingRecord | null) => void;
  onOpenScreenshotModal: () => void;
  onOpenAddMfModal: (editing?: MutualFundHoldingRecord | null) => void;
  onOpenMfImportModal: () => void;
  onPreloadDemoEquities: () => void;
  onPreloadDemoMutualFunds: () => void;
  onPreloadAllDemo: () => void;
  onRequestClearAll: (target: 'equities' | 'mutualFunds') => void;
  showToast: (message: string, type?: 'success' | 'error') => void;
}

export function AppWorkspaceViewport({
  activeTab,
  wealthView,
  setWealthView,
  marketsView,
  setMarketsView,
  labView,
  setLabView,
  navigate,
  wealthNavItems,
  marketsNavItems,
  labNavItems,
  diagnosticsSubTab,
  setDiagnosticsSubTab,
  selectedChartSymbol,
  setSelectedChartSymbol,
  chartOverlays,
  setChartOverlays,
  isGuestMode,
  portfolioActionBusy,
  holdingSymbols,
  enrichedHoldings,
  diagnostics,
  quotes,
  loadingQuotes,
  niftyQuote,
  sensexQuote,
  fetchQuotes,
  equity,
  mutualFunds,
  algo,
  alerts,
  orderBlocks,
  aiAudit,
  openChartForSymbol,
  openBacktestingForSymbol,
  onSendObSetupToPaperAlgo,
  onOpenAddHolding,
  onOpenScreenshotModal,
  onOpenAddMfModal,
  onOpenMfImportModal,
  onPreloadDemoEquities,
  onPreloadDemoMutualFunds,
  onPreloadAllDemo,
  onRequestClearAll,
  showToast,
}: AppWorkspaceViewportProps) {
  return (
    <main className="flex-1 p-3.5 sm:p-6 pb-20 lg:pb-6 max-w-[1360px] w-full mx-auto">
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
          isGuestMode={isGuestMode}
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
          onAddStock={() => onOpenAddHolding(null, null)}
          onUploadStockScreenshot={onOpenScreenshotModal}
          onAddMutualFund={() => onOpenAddMfModal(null)}
          onImportMutualFunds={onOpenMfImportModal}
          onPreloadAllDemo={onPreloadAllDemo}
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
                isGuestMode={isGuestMode}
                aiRatings={aiAudit.aiAnalysis?.ratings}
                busyAction={portfolioActionBusy}
                onAddHolding={() => onOpenAddHolding(null, null)}
                onUploadScreenshot={onOpenScreenshotModal}
                onEditHolding={(holding) => onOpenAddHolding(null, holding)}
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
                onPreloadDemo={onPreloadDemoEquities}
                onClearAll={() => onRequestClearAll('equities')}
                onRefreshQuotes={() => void fetchQuotes(true)}
              />
            )}

            {wealthView === 'mutualFunds' && (
              <MutualFundsView
                holdings={mutualFunds.activeMutualFunds}
                analysis={mutualFunds.mfAnalysis}
                loadingAnalysis={mutualFunds.loadingMfAnalysis}
                analysisError={mutualFunds.mfAnalysisError}
                isGuestMode={isGuestMode}
                taxSlabPct={mutualFunds.mfTaxSlabPct}
                ltcgExemptionRemaining={mutualFunds.mfLtcgExemption}
                busyAction={portfolioActionBusy}
                onChangeTaxProfile={(slab, ltcg) => {
                  mutualFunds.setMfTaxSlabPct(slab);
                  mutualFunds.setMfLtcgExemption(ltcg);
                }}
                onAddFund={() => onOpenAddMfModal(null)}
                onImportCasOrScreenshot={onOpenMfImportModal}
                onEditFund={(holding) => onOpenAddMfModal(holding)}
                onDeleteFund={(id) => void mutualFunds.handleDeleteMutualFund(id)}
                onPreloadDemo={onPreloadDemoMutualFunds}
                onClearAll={() => onRequestClearAll('mutualFunds')}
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
                  onOpenAddHolding(
                    {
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
                    },
                    null
                  );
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
            isGuestMode={isGuestMode}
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
                isGuestMode={isGuestMode}
                onSaveSetup={orderBlocks.handleSaveObSetup}
                onUpdateSetup={orderBlocks.handleUpdateObSetup}
                onDeleteSetup={orderBlocks.handleDeleteObSetup}
                onSaveJournalEntry={orderBlocks.handleSaveObJournalEntry}
                onDeleteJournalEntry={orderBlocks.handleDeleteObJournalEntry}
                onOpenLiveChart={(sym, levels) => openChartForSymbol(sym, levels ?? null)}
                onAddToWatchlist={(sym, name, sector, alertPrice) =>
                  void equity.handleAddObSymbolToWatchlist(sym, name, sector, alertPrice)
                }
                onSendToPaperAlgo={onSendObSetupToPaperAlgo}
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
                  onOpenAddHolding(
                    sym
                      ? {
                          symbol: sym,
                          companyName: quotes[sym]?.shortName,
                          exchange: quotes[sym]?.exchange === 'BSE' ? 'BSE' : 'NSE',
                          sector: quotes[sym]?.sector,
                          avgBuyPrice: quotes[sym]?.price,
                          source: 'manual',
                        }
                      : null,
                    null
                  );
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
                onLogSignalPosition={(prefill) => onOpenAddHolding(prefill, null)}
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
                  onOpenAddHolding(
                    {
                      symbol: constituent.symbol,
                      companyName: constituent.name,
                      exchange: constituent.exchange,
                      sector: constituent.sector,
                      avgBuyPrice: constituent.price,
                      quantity: defaultQty,
                      notes: `${strategyName} constituent (${constituent.weightPercent}% basket weight)`,
                      source: 'signal',
                    },
                    null
                  );
                }}
              />
            )}
          </Suspense>
        </>
      )}

      {/* 5. QUANT LAB (Backtesting & Calibration · Algo Paper Lab) */}
      {activeTab === 'lab' && (
        <>
          <WorkspaceSubNav items={labNavItems} activeKey={labView} onChange={setLabView} />
          <Suspense fallback={<WorkspaceTabFallback />}>
            {labView === 'backtesting' && (
              <BacktestingCalibrationView
                holdings={enrichedHoldings}
                isGuestMode={isGuestMode}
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
                isGuestMode={isGuestMode}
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
  );
}
