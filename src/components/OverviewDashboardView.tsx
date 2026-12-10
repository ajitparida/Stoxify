import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Briefcase,
  Check,
  Crosshair,
  Database,
  Layers,
  Plus,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Upload,
} from 'lucide-react';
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
  formatPercent,
  type PortfolioDiagnosticsSummary,
} from '../utils/portfolioAnalytics';
import { BuySellSetupCard } from './BuySellSetupCard';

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

type DailyStepId = 'pulse' | 'portfolio' | 'setups' | 'verify';

interface DailyActionItem {
  id: string;
  tone: 'danger' | 'amber' | 'bull' | 'bear' | 'info';
  title: string;
  detail: string;
  metric?: string;
  ctaLabel: string;
  onAction: () => void;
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
  const combinedGainPos = combinedGain >= 0;

  const equitySharePct = combinedCurrent > 0 ? (diagnostics.totalCurrent / combinedCurrent) * 100 : 0;
  const mfSharePct = combinedCurrent > 0 ? (mfSummary.totalCurrent / combinedCurrent) * 100 : 0;

  const savedSymbolSet = useMemo(
    () => new Set(savedObSetups.map((s) => s.symbol.toUpperCase())),
    [savedObSetups]
  );

  // Top 3 live Buy/Sell Setup Cards surfaced on Home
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

  // Prioritized Clean Daily Action Feed (100% live data, zero fake alerts)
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

    // Live Smart Money setups sitting inside or very close to their zone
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

  const topMovers = useMemo(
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

  const [showDailyChecklist, setShowDailyChecklist] = useState(false);

  return (
    <div className="space-y-6">
      {/* 1. COMPACT PORTFOLIO SUMMARY OR CALM QUICK-START BAR */}
      {hasAnyPortfolio ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Combined Net Worth</div>
            <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">
              {formatINR(combinedCurrent)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
              Invested {formatINR(combinedInvested)} · {holdings.length + mfHoldings.length} positions
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Total Unrealized P&amp;L</div>
            <div
              className={`text-xl font-bold font-mono-tabular mt-1 ${
                combinedGainPos ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {combinedGainPos ? '+' : ''}
              {formatINR(combinedGain)}
            </div>
            <div
              className={`inline-flex items-center gap-1 text-xs font-semibold font-mono-tabular mt-0.5 ${
                combinedGainPos ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {combinedGainPos ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5" />
              )}
              {formatPercent(combinedGainPct)} overall
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('portfolio')}
            className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-blue-300 transition-colors"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-blue-700" />
                Equities ({equitySharePct.toFixed(0)}%)
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">
              {formatINR(diagnostics.totalCurrent)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
              {holdings.length} stocks ·{' '}
              <span
                className={
                  diagnostics.totalPnl >= 0
                    ? 'text-emerald-700 font-semibold'
                    : 'text-rose-700 font-semibold'
                }
              >
                {formatPercent(diagnostics.totalPnlPercent)}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('mutualFunds')}
            className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-blue-300 transition-colors"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-teal-700" />
                Mutual Funds ({mfSharePct.toFixed(0)}%)
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">
              {loadingMfAnalysis && mfSummary.totalCurrent === 0
                ? 'Loading...'
                : formatINR(mfSummary.totalCurrent)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
              {mfHoldings.length} schemes ·{' '}
              <span
                className={
                  mfSummary.totalGain >= 0
                    ? 'text-emerald-700 font-semibold'
                    : 'text-rose-700 font-semibold'
                }
              >
                {formatPercent(mfSummary.totalGainPercent)}
              </span>
            </div>
          </button>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-slate-900">
              {isGuestMode ? 'Start tracking your portfolio in seconds' : 'Your cloud portfolio is ready'}
            </div>
            <p className="text-xs text-slate-500">
              Import Zerodha Kite/Coin CSVs or broker screenshots, add a position manually, or explore with realistic sample data.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onUploadStockScreenshot}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" /> Import Stocks
            </button>
            <button
              type="button"
              onClick={onImportMutualFunds}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" /> Import Funds
            </button>
            <button
              type="button"
              onClick={onAddStock}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Add Position
            </button>
            <button
              type="button"
              onClick={onPreloadAllDemo}
              disabled={busyDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5" />
              {busyDemo ? 'Loading...' : 'Try Demo'}
            </button>
          </div>
        </section>
      )}

      {/* 2. EXPANDABLE DAILY CHECKLIST & MARKET PULSE STRIP (COLLAPSED BY DEFAULT FOR CLEAN ESSENTIALS) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-semibold text-slate-900">{marketMoodLabel}</span>
            <span className="text-slate-300">·</span>
            <span className="font-mono-tabular text-slate-600">
              {niftyQuote ? (
                <>
                  NIFTY{' '}
                  <span
                    className={
                      niftyQuote.changePercent >= 0
                        ? 'text-emerald-700 font-semibold'
                        : 'text-rose-700 font-semibold'
                    }
                  >
                    {formatPercent(niftyQuote.changePercent)}
                  </span>
                </>
              ) : (
                'NIFTY syncing'
              )}
              {obScan ? ` · ${obScan.advancingCount}↑ / ${obScan.decliningCount}↓` : ''}
            </span>
            <span className="text-slate-300 hidden sm:inline">·</span>
            <span className="font-mono-tabular text-slate-500 hidden sm:inline">
              Daily routine {completedCount}/4
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isBeginner && (
              <button
                type="button"
                onClick={() => openLearnGuide('order_blocks')}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5" /> Guide
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDailyChecklist((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <span>{showDailyChecklist ? 'Hide Checklist' : 'Daily Checklist'}</span>
              <ArrowRight
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  showDailyChecklist ? 'rotate-90' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {showDailyChecklist && (
          <div className="border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-100">
            {/* Step 1: Market Pulse */}
            <div className="p-4 flex flex-col justify-between gap-3 hover:bg-slate-50/70 transition-colors">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-blue-700">Step 1 · Market Pulse</span>
                  <button
                    type="button"
                    onClick={() => toggleStepDone('pulse')}
                    aria-label="Mark Step 1 done"
                    className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                      completedSteps.pulse
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-300 text-transparent hover:border-slate-400'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                  </button>
                </div>
                <div className="text-sm font-bold text-slate-900">{marketMoodLabel}</div>
                <div className="text-xs text-slate-600 font-mono-tabular">
                  {obScan
                    ? `${obScan.advancingCount} advancing vs ${obScan.decliningCount} declining`
                    : 'Live NIFTY 50 & SENSEX pulse'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  markStepDone('pulse');
                  onInspectChart('^NSEI');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 w-fit"
              >
                Open NIFTY Chart <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Step 2: Check Your Portfolio */}
            <div className="p-4 flex flex-col justify-between gap-3 hover:bg-slate-50/70 transition-colors">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-blue-700">
                    Step 2 · Portfolio Check
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleStepDone('portfolio')}
                    aria-label="Mark Step 2 done"
                    className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                      completedSteps.portfolio
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-300 text-transparent hover:border-slate-400'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                  </button>
                </div>
                <div className="text-sm font-bold text-slate-900 font-mono-tabular">
                  {hasAnyPortfolio ? formatINR(combinedCurrent) : 'No Holdings Yet'}
                </div>
                <div className="text-xs text-slate-600">
                  {hasAnyPortfolio
                    ? diagnostics.deadStocks.length > 0 || mfSummary.regularCommissionLeak > 0
                      ? 'Review flagged alerts in Action Feed'
                      : 'All holdings look healthy'
                    : 'Import CSV, add a stock, or load demo'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  markStepDone('portfolio');
                  if (hasAnyPortfolio) {
                    onNavigate(
                      diagnostics.deadStocks.length > 0
                        ? 'diagnostics'
                        : hasEquities
                          ? 'portfolio'
                          : 'mutualFunds'
                    );
                  } else {
                    onUploadStockScreenshot();
                  }
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 w-fit"
              >
                {hasAnyPortfolio ? 'Review Portfolio' : 'Import CSV / Shot'}{' '}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Step 3: Today's Setups */}
            <div className="p-4 flex flex-col justify-between gap-3 hover:bg-slate-50/70 transition-colors">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-blue-700">
                    Step 3 · Today&apos;s Setups
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleStepDone('setups')}
                    aria-label="Mark Step 3 done"
                    className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                      completedSteps.setups
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-300 text-transparent hover:border-slate-400'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                  </button>
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {obScan
                    ? `${obScan.activeBullishObCount} Buy · ${obScan.activeBearishObCount} Sell Zones`
                    : loadingObScan
                      ? 'Scanning NSE Leaders...'
                      : 'Ready to Scan'}
                </div>
                <div className="text-xs text-slate-600">
                  Review clean Buy/Sell setup cards below
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  markStepDone('setups');
                  onNavigate('orderBlocks');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 w-fit"
              >
                Open Smart Money Zones <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Step 4: Verify & Track */}
            <div className="p-4 flex flex-col justify-between gap-3 hover:bg-slate-50/70 transition-colors">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-blue-700">
                    Step 4 · Verify &amp; Track
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleStepDone('verify')}
                    aria-label="Mark Step 4 done"
                    className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                      completedSteps.verify
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-300 text-transparent hover:border-slate-400'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                  </button>
                </div>
                <div className="text-sm font-bold text-slate-900 font-mono-tabular">
                  {savedObSetups.length} Saved · {journalCount} Logged
                </div>
                <div className="text-xs text-slate-600">
                  {completedCount > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setCompletedSteps({
                          pulse: false,
                          portfolio: false,
                          setups: false,
                          verify: false,
                        })
                      }
                      className="text-slate-500 hover:text-slate-800 underline"
                    >
                      Reset today&apos;s checklist
                    </button>
                  ) : (
                    'Check watchbook levels & log trades'
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  markStepDone('verify');
                  onNavigate('orderBlocks', savedObSetups.length > 0 ? 'setups' : 'journal');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 w-fit"
              >
                Open Watchbook &amp; Journal <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. CLEAN DAILY ACTION FEED + LIVE MARKET SNAPSHOT */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Daily Action Feed</h3>
              <p className="text-xs text-slate-500">
                Prioritized portfolio alerts and live setups that need your attention now
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshObScan}
              disabled={loadingObScan}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3 h-3 ${loadingObScan ? 'animate-spin text-blue-700' : ''}`} />
              Refresh
            </button>
          </div>

          {loadingObScan && dailyActionFeed.length === 0 ? (
            <div className="divide-y divide-slate-100">
              {[0, 1, 2].map((i) => (
                <div key={i} className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse">
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 bg-slate-100 rounded w-56" />
                    <div className="h-3 bg-slate-100 rounded w-80 max-w-full" />
                  </div>
                  <div className="h-7 w-24 bg-slate-100 rounded-lg shrink-0" />
                </div>
              ))}
            </div>
          ) : dailyActionFeed.length === 0 ? (
            <div className="px-5 py-10 text-center space-y-2">
              <div className="text-sm font-semibold text-slate-900">All clear for right now</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                No urgent portfolio issues or active zone triggers right now. Browse Market Discovery or Smart Money Zones to scout new opportunities.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dailyActionFeed.map((item) => {
                const Icon =
                  item.tone === 'danger'
                    ? AlertTriangle
                    : item.tone === 'amber'
                      ? Sparkles
                      : item.tone === 'bull'
                        ? ArrowUpRight
                        : item.tone === 'bear'
                          ? ArrowDownRight
                          : Bookmark;
                const iconClass =
                  item.tone === 'danger'
                    ? 'text-rose-700 bg-rose-50 border-rose-200'
                    : item.tone === 'amber'
                      ? 'text-amber-700 bg-amber-50 border-amber-200'
                      : item.tone === 'bull'
                        ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                        : item.tone === 'bear'
                          ? 'text-rose-700 bg-rose-50 border-rose-200'
                          : 'text-blue-700 bg-blue-50 border-blue-200';

                return (
                  <div
                    key={item.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${iconClass}`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
                          {item.detail}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                      {item.metric && (
                        <span className="text-xs font-mono-tabular font-semibold text-slate-700 hidden md:inline">
                          {item.metric}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={item.onAction}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {item.ctaLabel} <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Side: Quick Shortcuts or Top Movers */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          {hasAnyPortfolio && topMovers.length > 0 ? (
            <>
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Top Portfolio Movers</h3>
                  <p className="text-xs text-slate-500">Largest impact across your holdings</p>
                </div>
              </div>
              <div className="divide-y divide-slate-100 flex-1">
                {topMovers.map((item) => {
                  const pos = item.gain >= 0;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={item.onClick}
                      className="w-full px-5 py-3 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {item.kind} · {item.subtitle}
                        </div>
                      </div>
                      <div className="text-right font-mono-tabular shrink-0">
                        <div className="text-xs font-semibold text-slate-900">
                          {formatINR(item.value)}
                        </div>
                        <div
                          className={`text-[11px] font-medium ${
                            pos ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatPercent(item.gainPct)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">Quick Market Shortcuts</h3>
                <p className="text-xs text-slate-500">Jump right into live Indian market tools</p>
              </div>
              <div className="divide-y divide-slate-100 flex-1">
                <button
                  type="button"
                  onClick={() => onNavigate('orderBlocks')}
                  className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Crosshair className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">Smart Money Zones</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Simple Buy/Sell setup cards with entry, stop &amp; goal
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('discovery', 'signals')}
                  className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <TrendingUp className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">
                        Research Signals &amp; Screener
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Swing setups, 4-pillar confidence scores &amp; AI baskets
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => onInspectChart('^NSEI')}
                  className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Sparkles className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">
                        Live Charts + AI Outlook
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {sensexQuote
                          ? `SENSEX ${sensexQuote.price.toLocaleString('en-IN')} (${formatPercent(sensexQuote.changePercent)})`
                          : 'Inspect any NSE/BSE stock with AI target & stop'}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={onAddMutualFund}
                  className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Layers className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">
                        Mutual Fund Direct-Switch Audit
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Spot Regular commission leaks and compare Direct peers
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* 4. TODAY'S TOP BUY / SELL SETUP CARDS (DIRECTLY ON HOME) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {isBeginner ? "Today's Top Buy & Sell Setups" : 'Top Live Buy / Sell Setup Cards'}
            </h3>
            <p className="text-xs text-slate-500">
              {isBeginner
                ? 'Clear stocks near big buyer or seller zones with pre-calculated entry, safety stop, and profit goal.'
                : 'Highest-clarity NSE F&O order block setups on 15m — click any card for full chart & checklist.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              markStepDone('setups');
              onNavigate('orderBlocks');
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            View All Setups <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loadingObScan && topHomeSetups.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="bg-white border border-slate-200 rounded-xl p-4 h-52 animate-pulse space-y-3"
              >
                <div className="flex justify-between">
                  <div className="h-4 w-28 bg-slate-100 rounded" />
                  <div className="h-4 w-16 bg-slate-100 rounded" />
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full" />
                <div className="h-8 bg-slate-100 rounded" />
                <div className="grid grid-cols-3 gap-2 pt-2">
                  <div className="h-8 bg-slate-100 rounded" />
                  <div className="h-8 bg-slate-100 rounded" />
                  <div className="h-8 bg-slate-100 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : topHomeSetups.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {topHomeSetups.map((candidate) => (
              <BuySellSetupCard
                key={candidate.symbol}
                candidate={candidate}
                isBeginner={isBeginner}
                isBookmarked={savedSymbolSet.has(candidate.symbol.toUpperCase())}
                onInspect={(c) => {
                  markStepDone('setups');
                  onInspectObSetup(c.symbol, c.bias === 'BEARISH' ? 'BEARISH' : 'BULLISH');
                }}
                onBookmark={(c) => onBookmarkObCandidate(c)}
              />
            ))}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-8 text-center space-y-2">
            <div className="text-xs font-medium text-slate-700">
              Live NSE setup scan is not loaded yet.
            </div>
            <button
              type="button"
              onClick={onRefreshObScan}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Scan Live Setups
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
