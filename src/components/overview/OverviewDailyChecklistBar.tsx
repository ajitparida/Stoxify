import { ArrowRight, BookOpen, Check } from 'lucide-react';
import type { MarketQuote, ObScanResponse } from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';

export type DailyStepId = 'pulse' | 'portfolio' | 'setups' | 'verify';

interface OverviewDailyChecklistBarProps {
  marketMoodLabel: string;
  niftyQuote: MarketQuote | null;
  obScan: ObScanResponse | null;
  loadingObScan: boolean;
  isBeginner: boolean;
  completedSteps: Record<DailyStepId, boolean>;
  completedCount: number;
  showDailyChecklist: boolean;
  onToggleShowChecklist: () => void;
  onToggleStepDone: (id: DailyStepId) => void;
  onMarkStepDone: (id: DailyStepId) => void;
  onResetSteps: () => void;
  onOpenLearnGuide: () => void;
  hasAnyPortfolio: boolean;
  hasEquities: boolean;
  combinedCurrent: number;
  deadStocksCount: number;
  regularCommissionLeak: number;
  savedObSetupsCount: number;
  journalCount: number;
  onInspectChart: (symbol: string) => void;
  onNavigate: (
    tab: 'portfolio' | 'mutualFunds' | 'diagnostics' | 'orderBlocks',
    subTab?: string
  ) => void;
  onUploadStockScreenshot: () => void;
}

export function OverviewDailyChecklistBar({
  marketMoodLabel,
  niftyQuote,
  obScan,
  loadingObScan,
  isBeginner,
  completedSteps,
  completedCount,
  showDailyChecklist,
  onToggleShowChecklist,
  onToggleStepDone,
  onMarkStepDone,
  onResetSteps,
  onOpenLearnGuide,
  hasAnyPortfolio,
  hasEquities,
  combinedCurrent,
  deadStocksCount,
  regularCommissionLeak,
  savedObSetupsCount,
  journalCount,
  onInspectChart,
  onNavigate,
  onUploadStockScreenshot,
}: OverviewDailyChecklistBarProps) {
  return (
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
              onClick={onOpenLearnGuide}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" /> Guide
            </button>
          )}
          <button
            type="button"
            onClick={onToggleShowChecklist}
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
                  onClick={() => onToggleStepDone('pulse')}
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
                onMarkStepDone('pulse');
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
                  onClick={() => onToggleStepDone('portfolio')}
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
                  ? deadStocksCount > 0 || regularCommissionLeak > 0
                    ? 'Review flagged alerts in Action Feed'
                    : 'All holdings look healthy'
                  : 'Import CSV, add a stock, or load demo'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onMarkStepDone('portfolio');
                if (hasAnyPortfolio) {
                  onNavigate(
                    deadStocksCount > 0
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
                  onClick={() => onToggleStepDone('setups')}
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
                onMarkStepDone('setups');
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
                  onClick={() => onToggleStepDone('verify')}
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
                {savedObSetupsCount} Saved · {journalCount} Logged
              </div>
              <div className="text-xs text-slate-600">
                {completedCount > 0 ? (
                  <button
                    type="button"
                    onClick={onResetSteps}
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
                onMarkStepDone('verify');
                onNavigate('orderBlocks', savedObSetupsCount > 0 ? 'setups' : 'journal');
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 w-fit"
            >
              Open Watchbook &amp; Journal <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
