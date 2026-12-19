import { useEffect, useMemo, useState } from 'react';
import type {
  EnrichedHolding,
  MarketQuote,
  MutualFundAnalysisResponse,
  MutualFundHoldingRecord,
  ObScanCandidate,
  ObScanResponse,
  SavedObSetupRecord,
} from '../types/market';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import { pickTopBeginnerSetups } from '../utils/beginnerIntelligence';
import {
  formatINR,
  type PortfolioDiagnosticsSummary,
} from '../utils/portfolioAnalytics';
import { OverviewNetWorthBanner } from './overview/OverviewNetWorthBanner';
import {
  OverviewDailyChecklistBar,
  type DailyStepId,
} from './overview/OverviewDailyChecklistBar';
import {
  OverviewActionFeedSection,
  type DailyActionItem,
  type TopMoverItem,
} from './overview/OverviewActionFeedSection';
import { OverviewTopSetupsSection } from './overview/OverviewTopSetupsSection';

interface OverviewDashboardViewProps {
  holdings: EnrichedHolding[];
  diagnostics: PortfolioDiagnosticsSummary;
  mfHoldings: MutualFundHoldingRecord[];
  mfAnalysis: MutualFundAnalysisResponse | null;
  loadingMfAnalysis: boolean;
  niftyQuote: MarketQuote | null;
  sensexQuote: MarketQuote | null;
  obScan: ObScanResponse | null;
  loadingObScan: boolean;
  savedObSetups: SavedObSetupRecord[];
  journalCount: number;
  isGuestMode: boolean;
  busyDemo?: boolean;
  onRefreshObScan: () => void;
  onNavigate: (
    tab:
      | 'portfolio'
      | 'mutualFunds'
      | 'diagnostics'
      | 'discovery'
      | 'orderBlocks'
      | 'charts',
    subTab?: string
  ) => void;
  onInspectObSetup: (symbol: string, side?: 'BULLISH' | 'BEARISH' | 'ALL') => void;
  onBookmarkObCandidate: (candidate: ObScanCandidate) => void;
  onAddStock: () => void;
  onUploadStockScreenshot: () => void;
  onAddMutualFund: () => void;
  onImportMutualFunds: () => void;
  onPreloadAllDemo: () => void;
  onInspectChart: (symbol: string, avgBuyPrice?: number) => void;
}

function getTodayStorageKey(): string {
  return `stoxify_daily_steps_${new Date().toISOString().slice(0, 10)}`;
}

export function OverviewDashboardView({
  holdings,
  diagnostics,
  mfHoldings,
  mfAnalysis,
  loadingMfAnalysis,
  niftyQuote,
  sensexQuote,
  obScan,
  loadingObScan,
  savedObSetups,
  journalCount,
  isGuestMode,
  busyDemo = false,
  onRefreshObScan,
  onNavigate,
  onInspectObSetup,
  onBookmarkObCandidate,
  onAddStock,
  onUploadStockScreenshot,
  onAddMutualFund,
  onImportMutualFunds,
  onPreloadAllDemo,
  onInspectChart,
}: OverviewDashboardViewProps) {
  const { isBeginner, openLearnGuide } = useExperienceMode();
  const [showDailyChecklist, setShowDailyChecklist] = useState(false);

  const [completedSteps, setCompletedSteps] = useState<Record<DailyStepId, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(getTodayStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<DailyStepId, boolean>>;
        return {
          pulse: Boolean(parsed.pulse),
          portfolio: Boolean(parsed.portfolio),
          setups: Boolean(parsed.setups),
          verify: Boolean(parsed.verify),
        };
      }
    } catch {
      // ignore storage errors
    }
    return { pulse: false, portfolio: false, setups: false, verify: false };
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(getTodayStorageKey(), JSON.stringify(completedSteps));
    } catch {
      // ignore storage errors
    }
  }, [completedSteps]);

  const toggleStepDone = (id: DailyStepId) => {
    setCompletedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const markStepDone = (id: DailyStepId) => {
    setCompletedSteps((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  const completedCount = Object.values(completedSteps).filter(Boolean).length;

  const mfSummary = mfAnalysis?.summary ?? {
    totalInvested: 0,
    totalCurrent: 0,
    totalGain: 0,
    totalGainPercent: 0,
    estXirr: null,
    totalAnnualFeeDrag: 0,
    regularCommissionLeak: 0,
    tenYearCommissionLeak: 0,
    switchCount: 0,
    regularPlanCount: 0,
    underperformerCount: 0,
  };

  const hasEquities = holdings.length > 0;
  const hasMf = mfHoldings.length > 0;
  const hasAnyPortfolio = hasEquities || hasMf;

  const combinedCurrent = diagnostics.totalCurrent + mfSummary.totalCurrent;
  const combinedInvested = diagnostics.totalInvested + mfSummary.totalInvested;
  const combinedGain = combinedCurrent - combinedInvested;
  const combinedGainPct = combinedInvested > 0 ? (combinedGain / combinedInvested) * 100 : 0;

  const equitySharePct = combinedCurrent > 0 ? (diagnostics.totalCurrent / combinedCurrent) * 100 : 0;
  const mfSharePct = combinedCurrent > 0 ? (mfSummary.totalCurrent / combinedCurrent) * 100 : 0;

  const savedSymbolSet = useMemo(
    () => new Set(savedObSetups.map((s) => s.symbol.toUpperCase())),
    [savedObSetups]
  );

  const topHomeSetups = useMemo<ObScanCandidate[]>(() => {
    if (!obScan) return [];
    const curated = pickTopBeginnerSetups(obScan.allCandidates).map((p) => p.candidate);
    if (curated.length >= 3) return curated;
    const seen = new Set(curated.map((c) => c.symbol));
    const extras = [...obScan.bullishBoard, ...obScan.bearishBoard]
      .filter((c) => c.tradePlan && !seen.has(c.symbol))
      .sort((a, b) => b.institutionalScore - a.institutionalScore);
    return [...curated, ...extras].slice(0, 3);
  }, [obScan]);

  const dailyActionFeed = useMemo<DailyActionItem[]>(() => {
    const items: DailyActionItem[] = [];

    if (diagnostics.deadStocks.length > 0) {
      const names = diagnostics.deadStocks
        .slice(0, 3)
        .map((d) => d.symbol.replace(/\.(NS|BO)$/, ''))
        .join(', ');
      items.push({
        id: 'dead_stocks',
        tone: 'danger',
        title: isBeginner
          ? `${diagnostics.deadStocks.length} underperforming stock${diagnostics.deadStocks.length > 1 ? 's' : ''} need review`
          : `${diagnostics.deadStocks.length} dead-stock equity flag${diagnostics.deadStocks.length > 1 ? 's' : ''}`,
        detail: `${names}${diagnostics.deadStocks.length > 3 ? ` +${diagnostics.deadStocks.length - 3} more` : ''} lagging benchmarks or below trend`,
        ctaLabel: 'Review Audit',
        onAction: () => {
          markStepDone('portfolio');
          onNavigate('diagnostics', 'audit');
        },
      });
    }

    if (mfSummary.regularCommissionLeak > 0) {
      items.push({
        id: 'mf_commission_leak',
        tone: 'amber',
        title: isBeginner
          ? `Save ${formatINR(mfSummary.regularCommissionLeak)}/yr by moving Regular funds to Direct`
          : `${mfSummary.regularPlanCount} Regular MF plan${mfSummary.regularPlanCount > 1 ? 's' : ''} leaking commissions`,
        detail: `Estimated 10-year compounding drag: ${formatINR(mfSummary.tenYearCommissionLeak)}`,
        metric: `${formatINR(mfSummary.regularCommissionLeak)}/yr`,
        ctaLabel: 'Fix Fee Leak',
        onAction: () => {
          markStepDone('portfolio');
          onNavigate('mutualFunds');
        },
      });
    } else if (mfSummary.switchCount > 0) {
      items.push({
        id: 'mf_switches',
        tone: 'amber',
        title: `${mfSummary.switchCount} mutual fund switch ${mfSummary.switchCount > 1 ? 'opportunities' : 'opportunity'} ready`,
        detail: 'Better-performing Direct peers available with tax & exit-load check',
        ctaLabel: 'Review Funds',
        onAction: () => {
          markStepDone('portfolio');
          onNavigate('mutualFunds');
        },
      });
    }

    if (obScan) {
      const readyNow = obScan.allCandidates
        .filter(
          (c) =>
            c.tradePlan &&
            (c.inZoneNow || (c.distanceToZonePct !== null && c.distanceToZonePct <= 1.2))
        )
        .sort((a, b) => b.institutionalScore - a.institutionalScore)
        .slice(0, 3);

      for (const c of readyNow) {
        const isBull = c.bias === 'BULLISH';
        const tp = c.tradePlan!;
        items.push({
          id: `ob_${c.symbol}`,
          tone: isBull ? 'bull' : 'bear',
          title: `${c.ticker} · ${isBull ? 'Buy Setup' : 'Sell Setup'} ${c.inZoneNow ? 'inside zone now' : 'approaching entry'}`,
          detail: `Entry ₹${tp.entryMid.toFixed(1)} · Stop ₹${tp.stopLoss.toFixed(1)} · Goal ₹${tp.target1.toFixed(1)} (${tp.riskReward1}×)`,
          metric: `${isBeginner ? 'Clarity' : 'Score'} ${c.institutionalScore}`,
          ctaLabel: 'Inspect Setup',
          onAction: () => {
            markStepDone('setups');
            onInspectObSetup(c.symbol, isBull ? 'BULLISH' : 'BEARISH');
          },
        });
      }
    }

    if (savedObSetups.length > 0) {
      const watching = savedObSetups.filter((s) => s.status === 'WATCHING').length;
      items.push({
        id: 'watchbook_review',
        tone: 'info',
        title: `${savedObSetups.length} saved setup${savedObSetups.length > 1 ? 's' : ''} in your Watchbook`,
        detail:
          watching > 0
            ? `${watching} actively watching for price trigger · Check levels before entering`
            : 'Review status and log completed trades to your journal',
        ctaLabel: 'Open Watchbook',
        onAction: () => {
          markStepDone('verify');
          onNavigate('orderBlocks', 'setups');
        },
      });
    }

    if (!hasAnyPortfolio) {
      items.push({
        id: 'onboarding_portfolio',
        tone: 'info',
        title: 'Connect your holdings to unlock personal portfolio alerts',
        detail: 'Upload a Zerodha Kite/Coin CSV (0 AI quota), broker screenshot, or try the sample portfolio',
        ctaLabel: 'Load Sample',
        onAction: onPreloadAllDemo,
      });
    }

    return items.slice(0, 6);
  }, [
    diagnostics.deadStocks,
    mfSummary.regularCommissionLeak,
    mfSummary.regularPlanCount,
    mfSummary.tenYearCommissionLeak,
    mfSummary.switchCount,
    obScan,
    savedObSetups,
    hasAnyPortfolio,
    isBeginner,
    onNavigate,
    onInspectObSetup,
    onPreloadAllDemo,
  ]);

  const topMovers = useMemo<TopMoverItem[]>(
    () =>
      [
        ...holdings.map((h) => ({
          key: `eq_${h.id}`,
          kind: 'Equity' as const,
          name: h.symbol.replace(/\.(NS|BO)$/, ''),
          subtitle: h.sector,
          value: h.currentValue,
          gain: h.totalPnl,
          gainPct: h.totalPnlPercent,
          onClick: () => onInspectChart(h.symbol, h.avgBuyPrice),
        })),
        ...(mfAnalysis?.funds ?? []).map((f) => ({
          key: `mf_${f.holding.id}`,
          kind: 'Mutual Fund' as const,
          name: f.holding.schemeName.split(' - ')[0],
          subtitle: `${f.holding.planType} · ${f.holding.category}`,
          value: f.currentValue,
          gain: f.unrealizedGain,
          gainPct: f.unrealizedGainPercent,
          onClick: () => onNavigate('mutualFunds'),
        })),
      ]
        .sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain))
        .slice(0, 5),
    [holdings, mfAnalysis, onInspectChart, onNavigate]
  );

  const marketMoodLabel = obScan
    ? obScan.marketBias === 'BULLISH'
      ? isBeginner
        ? 'Buyers in Control'
        : 'Bullish Breadth'
      : obScan.marketBias === 'BEARISH'
        ? isBeginner
          ? 'Sellers in Control'
          : 'Bearish Breadth'
        : 'Balanced Market'
    : niftyQuote
      ? niftyQuote.changePercent >= 0
        ? 'NIFTY Positive'
        : 'NIFTY Soft'
      : 'Syncing Market...';

  return (
    <div className="space-y-6">
      <OverviewNetWorthBanner
        hasAnyPortfolio={hasAnyPortfolio}
        isGuestMode={isGuestMode}
        busyDemo={busyDemo}
        holdingsCount={holdings.length}
        mfHoldingsCount={mfHoldings.length}
        loadingMfAnalysis={loadingMfAnalysis}
        diagnostics={diagnostics}
        mfSummary={mfSummary}
        combinedCurrent={combinedCurrent}
        combinedInvested={combinedInvested}
        combinedGain={combinedGain}
        combinedGainPct={combinedGainPct}
        equitySharePct={equitySharePct}
        mfSharePct={mfSharePct}
        onNavigate={onNavigate}
        onAddStock={onAddStock}
        onUploadStockScreenshot={onUploadStockScreenshot}
        onImportMutualFunds={onImportMutualFunds}
        onPreloadAllDemo={onPreloadAllDemo}
      />

      <OverviewDailyChecklistBar
        marketMoodLabel={marketMoodLabel}
        niftyQuote={niftyQuote}
        obScan={obScan}
        loadingObScan={loadingObScan}
        isBeginner={isBeginner}
        completedSteps={completedSteps}
        completedCount={completedCount}
        showDailyChecklist={showDailyChecklist}
        onToggleShowChecklist={() => setShowDailyChecklist((v) => !v)}
        onToggleStepDone={toggleStepDone}
        onMarkStepDone={markStepDone}
        onResetSteps={() =>
          setCompletedSteps({
            pulse: false,
            portfolio: false,
            setups: false,
            verify: false,
          })
        }
        onOpenLearnGuide={() => openLearnGuide('order_blocks')}
        hasAnyPortfolio={hasAnyPortfolio}
        hasEquities={hasEquities}
        combinedCurrent={combinedCurrent}
        deadStocksCount={diagnostics.deadStocks.length}
        regularCommissionLeak={mfSummary.regularCommissionLeak}
        savedObSetupsCount={savedObSetups.length}
        journalCount={journalCount}
        onInspectChart={(sym) => onInspectChart(sym)}
        onNavigate={onNavigate}
        onUploadStockScreenshot={onUploadStockScreenshot}
      />

      <OverviewActionFeedSection
        dailyActionFeed={dailyActionFeed}
        loadingObScan={loadingObScan}
        hasAnyPortfolio={hasAnyPortfolio}
        topMovers={topMovers}
        sensexQuote={sensexQuote}
        onRefreshObScan={onRefreshObScan}
        onNavigate={onNavigate}
        onInspectChart={(sym) => onInspectChart(sym)}
        onAddMutualFund={onAddMutualFund}
      />

      <OverviewTopSetupsSection
        isBeginner={isBeginner}
        loadingObScan={loadingObScan}
        topHomeSetups={topHomeSetups}
        savedSymbolSet={savedSymbolSet}
        onViewAllSetups={() => {
          markStepDone('setups');
          onNavigate('orderBlocks');
        }}
        onInspectSetup={(c) => {
          markStepDone('setups');
          onInspectObSetup(c.symbol, c.bias === 'BEARISH' ? 'BEARISH' : 'BULLISH');
        }}
        onBookmarkCandidate={onBookmarkObCandidate}
        onRefreshObScan={onRefreshObScan}
      />
    </div>
  );
}
