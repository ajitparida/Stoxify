import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  Database,
  Layers,
  Plus,
  Upload,
} from 'lucide-react';
import {
  formatINR,
  formatPercent,
  type PortfolioDiagnosticsSummary,
} from '../../utils/portfolioAnalytics';

interface OverviewNetWorthBannerProps {
  hasAnyPortfolio: boolean;
  isGuestMode: boolean;
  busyDemo: boolean;
  holdingsCount: number;
  mfHoldingsCount: number;
  loadingMfAnalysis: boolean;
  diagnostics: PortfolioDiagnosticsSummary;
  mfSummary: {
    totalCurrent: number;
    totalGain: number;
    totalGainPercent: number;
  };
  combinedCurrent: number;
  combinedInvested: number;
  combinedGain: number;
  combinedGainPct: number;
  equitySharePct: number;
  mfSharePct: number;
  onNavigate: (tab: 'portfolio' | 'mutualFunds') => void;
  onAddStock: () => void;
  onUploadStockScreenshot: () => void;
  onImportMutualFunds: () => void;
  onPreloadAllDemo: () => void;
}

export function OverviewNetWorthBanner({
  hasAnyPortfolio,
  isGuestMode,
  busyDemo,
  holdingsCount,
  mfHoldingsCount,
  loadingMfAnalysis,
  diagnostics,
  mfSummary,
  combinedCurrent,
  combinedInvested,
  combinedGain,
  combinedGainPct,
  equitySharePct,
  mfSharePct,
  onNavigate,
  onAddStock,
  onUploadStockScreenshot,
  onImportMutualFunds,
  onPreloadAllDemo,
}: OverviewNetWorthBannerProps) {
  const combinedGainPos = combinedGain >= 0;

  if (!hasAnyPortfolio) {
    return (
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
    );
  }

  return (
    <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="text-xs font-medium text-slate-500">Combined Net Worth</div>
        <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">
          {formatINR(combinedCurrent)}
        </div>
        <div className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
          Invested {formatINR(combinedInvested)} · {holdingsCount + mfHoldingsCount} positions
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
          {holdingsCount} stocks ·{' '}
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
          {mfHoldingsCount} schemes ·{' '}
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
  );
}
