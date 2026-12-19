import { useState } from 'react';
import { ArrowRightLeft, PieChart as PieChartIcon, Sparkles } from 'lucide-react';
import type {
  CapitalRotationResponse,
  EnrichedHolding,
  Exchange,
  MarketQuote,
  PortfolioAnalysisResponse,
  RotationReplacementPick,
} from '../types/market';
import type { ChartOverlayLevels } from './MarketChartTerminal';
import {
  formatPercent,
  type PortfolioDiagnosticsSummary,
} from '../utils/portfolioAnalytics';
import {
  DiagnosticsAuditTab,
  type AiBatchProgress,
} from './diagnostics/DiagnosticsAuditTab';
import { DiagnosticsRotationTab } from './diagnostics/DiagnosticsRotationTab';
import { DiagnosticsAllocationTab } from './diagnostics/DiagnosticsAllocationTab';

export type DiagnosticsSubTab = 'audit' | 'rotation' | 'allocation';

interface HealthDiagnosticsViewProps {
  holdings: EnrichedHolding[];
  diagnostics: PortfolioDiagnosticsSummary;
  niftyQuote: MarketQuote | null;
  activeSubTab?: DiagnosticsSubTab;
  onChangeSubTab?: (tab: DiagnosticsSubTab) => void;
  aiAnalysis: PortfolioAnalysisResponse | null;
  aiLoading: boolean;
  aiProgress?: AiBatchProgress | null;
  aiError: string | null;
  onRunAiAnalysis: () => void;
  rotationData: CapitalRotationResponse | null;
  rotationLoading: boolean;
  rotationError: string | null;
  onRunCapitalRotation: () => void;
  onToggleWatchlist: (
    symbol: string,
    companyName: string,
    exchange: Exchange,
    sector: string
  ) => void;
  isInWatchlist: (symbol: string) => boolean;
  onStageRotationBuy: (
    pick: RotationReplacementPick,
    freedCapitalInr?: number,
    sourceTicker?: string
  ) => void;
  onInspectChart: (symbol: string, levels?: ChartOverlayLevels) => void;
  onInspectBacktest?: (symbol: string) => void;
}

export function HealthDiagnosticsView({
  holdings,
  diagnostics,
  niftyQuote,
  activeSubTab,
  onChangeSubTab,
  aiAnalysis,
  aiLoading,
  aiProgress = null,
  aiError,
  onRunAiAnalysis,
  rotationData,
  rotationLoading,
  rotationError,
  onRunCapitalRotation,
  onToggleWatchlist,
  isInWatchlist,
  onStageRotationBuy,
  onInspectChart,
  onInspectBacktest,
}: HealthDiagnosticsViewProps) {
  const [internalTab, setInternalTab] = useState<DiagnosticsSubTab>('audit');
  const currentTab = activeSubTab ?? internalTab;
  const setTab = (next: DiagnosticsSubTab) => {
    setInternalTab(next);
    onChangeSubTab?.(next);
  };

  const nifty6M = niftyQuote?.return6M ?? null;
  const totalEquityValue = holdings.reduce((sum, h) => sum + h.currentValue, 0);

  return (
    <div className="space-y-5">
      {/* Top Diagnostic Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Dead-Stock Laggards</div>
          <div
            className={`text-2xl font-bold font-mono-tabular mt-1.5 ${
              diagnostics.deadStocks.length > 0 ? 'text-red-700' : 'text-green-700'
            }`}
          >
            {diagnostics.deadStocks.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Positions trailing Nifty 50 (&gt;10% lag) below 200-DMA
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Portfolio Weighted Beta</div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
            {diagnostics.weightedBeta.toFixed(2)}x
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {diagnostics.weightedBeta > 1.15
              ? 'Aggressive volatility relative to Nifty 50'
              : diagnostics.weightedBeta < 0.85
              ? 'Defensive tilt relative to Nifty 50'
              : 'Balanced market sensitivity'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Nifty 50 Benchmark (6M)</div>
          <div
            className={`text-2xl font-bold font-mono-tabular mt-1.5 ${
              (nifty6M ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
            }`}
          >
            {formatPercent(nifty6M)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Live benchmark reference for relative stock health
          </div>
        </div>
      </div>

      {/* Focused Sub-Tab Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              currentTab === 'audit'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>AI Portfolio Audit</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('rotation')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              currentTab === 'rotation'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
            <span>
              Capital Rotation
              {rotationData && rotationData.pairs.length > 0
                ? ` (${rotationData.pairs.length})`
                : ''}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('allocation')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              currentTab === 'allocation'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PieChartIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Allocation &amp; Hedge</span>
          </button>
        </div>

        <div className="text-xs text-slate-500 font-mono-tabular">
          {holdings.length} {holdings.length === 1 ? 'position' : 'positions'} · Beta{' '}
          {diagnostics.weightedBeta.toFixed(2)}x
        </div>
      </div>

      {/* TAB 1: AI-Powered Buy / Hold / Exit Portfolio Audit */}
      {currentTab === 'audit' && (
        <DiagnosticsAuditTab
          holdings={holdings}
          aiAnalysis={aiAnalysis}
          aiLoading={aiLoading}
          aiProgress={aiProgress}
          aiError={aiError}
          onRunAiAnalysis={onRunAiAnalysis}
          onInspectChart={onInspectChart}
          onInspectBacktest={onInspectBacktest}
        />
      )}

      {/* TAB 2: Smart Capital Rotation — Lock Gains & Redeploy */}
      {currentTab === 'rotation' && (
        <DiagnosticsRotationTab
          holdings={holdings}
          rotationData={rotationData}
          rotationLoading={rotationLoading}
          rotationError={rotationError}
          onRunCapitalRotation={onRunCapitalRotation}
          onToggleWatchlist={onToggleWatchlist}
          isInWatchlist={isInWatchlist}
          onStageRotationBuy={onStageRotationBuy}
          onInspectChart={onInspectChart}
        />
      )}

      {/* TAB 3: Allocation, Risk Alerts & 80/20 Hedge Calculator */}
      {currentTab === 'allocation' && (
        <DiagnosticsAllocationTab
          diagnostics={diagnostics}
          totalEquityValue={totalEquityValue}
          niftyQuote={niftyQuote}
          onInspectChart={onInspectChart}
        />
      )}
    </div>
  );
}
