import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { EnrichedHolding } from '../../types/market';
import {
  formatINR,
  formatPercent,
  type PortfolioDiagnosticsSummary,
} from '../../utils/portfolioAnalytics';

interface PortfolioKpiHeaderProps {
  holdings: EnrichedHolding[];
  diagnostics: PortfolioDiagnosticsSummary;
  loadingQuotes: boolean;
  isGuestMode: boolean;
  subTab: 'holdings' | 'dividends';
  onChangeSubTab: (tab: 'holdings' | 'dividends') => void;
  onUploadScreenshot: () => void;
  onOpenDiagnostics: () => void;
  onRefreshQuotes?: () => void;
}

export function PortfolioKpiHeader({
  holdings,
  diagnostics,
  loadingQuotes,
  isGuestMode,
  subTab,
  onChangeSubTab,
  onUploadScreenshot,
  onOpenDiagnostics,
  onRefreshQuotes,
}: PortfolioKpiHeaderProps) {
  const totalPnlPositive = diagnostics.totalPnl >= 0;
  const dayPositive = diagnostics.dayGain >= 0;

  return (
    <>
      {/* Guest Mode Notice (only when holdings exist) */}
      {isGuestMode && holdings.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-5 py-3.5">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">Guest Session Active</span>
            <span className="mx-2 text-slate-300">·</span>
            P&amp;L and health diagnostics update against live NSE/BSE quotes. Sign in with Google to save permanently across sessions.
          </div>
          <button
            type="button"
            onClick={onUploadScreenshot}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" /> Import CSV / Screenshot
          </button>
        </div>
      )}

      {/* Live Quote Coverage Alert when any holding falls back to imported Avg Cost */}
      {!loadingQuotes && diagnostics.missingQuoteSymbols.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-xl px-5 py-3 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">
                {diagnostics.missingQuoteSymbols.length}{' '}
                {diagnostics.missingQuoteSymbols.length === 1 ? 'holding is' : 'holdings are'} using
                imported Avg Cost (live NSE/BSE quote unavailable):{' '}
              </span>
              <span className="font-mono-tabular text-amber-900">
                {diagnostics.missingQuoteSymbols.slice(0, 6).join(', ')}
                {diagnostics.missingQuoteSymbols.length > 6
                  ? ` +${diagnostics.missingQuoteSymbols.length - 6} more`
                  : ''}
              </span>
              . Click Refresh Live Prices or edit the symbol suffix (.NS / .BO) to sync live value.
            </div>
          </div>
          {onRefreshQuotes && (
            <button
              type="button"
              onClick={onRefreshQuotes}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-950 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh Live Prices
            </button>
          )}
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-medium text-slate-500">Current Portfolio Value</div>
            {onRefreshQuotes && holdings.length > 0 && (
              <button
                type="button"
                onClick={onRefreshQuotes}
                disabled={loadingQuotes}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
                title="Fetch latest live NSE/BSE prices"
              >
                <RefreshCw className={`w-3 h-3 ${loadingQuotes ? 'animate-spin' : ''}`} />
                Live Sync
              </button>
            )}
          </div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
            {formatINR(diagnostics.totalCurrent)}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
            {diagnostics.liveQuotedCount}/{holdings.length} live quoted · Beta{' '}
            {diagnostics.weightedBeta.toFixed(2)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Invested Capital</div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
            {formatINR(diagnostics.totalInvested)}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
            Est. XIRR:{' '}
            <span
              className={`font-semibold ${
                (diagnostics.xirr ?? 0) >= 0 ? 'text-green-700' : 'text-red-700'
              }`}
            >
              {diagnostics.xirr !== null ? formatPercent(diagnostics.xirr) : '—'}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Net Unrealized P&amp;L</div>
          <div
            className={`text-2xl font-bold font-mono-tabular mt-1.5 ${
              totalPnlPositive ? 'text-green-700' : 'text-red-700'
            }`}
          >
            {totalPnlPositive ? '+' : ''}
            {formatINR(diagnostics.totalPnl)}
          </div>
          <div
            className={`inline-flex items-center gap-1 text-xs font-semibold font-mono-tabular mt-1 ${
              totalPnlPositive ? 'text-green-700' : 'text-red-700'
            }`}
          >
            {totalPnlPositive ? (
              <ArrowUpRight className="w-3.5 h-3.5" />
            ) : (
              <ArrowDownRight className="w-3.5 h-3.5" />
            )}
            {formatPercent(diagnostics.totalPnlPercent)} overall return
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Day&apos;s Gain / Health Flags</div>
          <div
            className={`text-2xl font-bold font-mono-tabular mt-1.5 ${
              dayPositive ? 'text-green-700' : 'text-red-700'
            }`}
          >
            {dayPositive ? '+' : ''}
            {formatINR(diagnostics.dayGain)}
          </div>
          <div className="flex items-center justify-between gap-2 mt-1 text-xs">
            <span
              className={`font-semibold font-mono-tabular ${
                dayPositive ? 'text-green-700' : 'text-red-700'
              }`}
            >
              {formatPercent(diagnostics.dayGainPercent)} today
            </span>
            {diagnostics.deadStocks.length > 0 && (
              <button
                type="button"
                onClick={onOpenDiagnostics}
                className="text-red-700 font-medium hover:underline"
              >
                {diagnostics.deadStocks.length} dead-stock alert
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Focused Sub-Tab Navigation (Holdings | Dividends) */}
      {holdings.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-5 py-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => onChangeSubTab('holdings')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'holdings'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Holdings ({holdings.length})
            </button>
            <button
              type="button"
              onClick={() => onChangeSubTab('dividends')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'dividends'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dividends ({formatINR(diagnostics.totalExpectedAnnualDividends, true)}/yr)
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenDiagnostics}
            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 text-left sm:text-right"
          >
            Sector Allocation &amp; AI Audit →
          </button>
        </div>
      )}
    </>
  );
}
