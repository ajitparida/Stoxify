import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  LineChart as LineChartIcon,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { SymbolAiOutlook } from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';
import {
  ConfidenceBreakdownBar,
  EarningsRiskTag,
  getConfidenceScoreTone,
} from '../ConfidenceBreakdownBar';
import { TermExplainer } from '../TermExplainer';
import { ChartDeepAnalysisSection } from './ChartDeepAnalysisSection';

interface ChartAiOutlookPanelProps {
  symbol: string;
  quoteShortName?: string;
  outlook: SymbolAiOutlook | null;
  outlookLoading: boolean;
  outlookError: string | null;
  syncedPortfolioKey: string | null;
  hasExternalTargetOverlay: boolean;
  showAiLevels: boolean;
  onToggleAiLevels: () => void;
  onRefreshOutlook: () => void;
  isBeginner: boolean;
  onInspectBacktest?: (symbol: string) => void;
}

export function ChartAiOutlookPanel({
  symbol,
  quoteShortName,
  outlook,
  outlookLoading,
  outlookError,
  syncedPortfolioKey,
  hasExternalTargetOverlay,
  showAiLevels,
  onToggleAiLevels,
  onRefreshOutlook,
  isBeginner,
  onInspectBacktest,
}: ChartAiOutlookPanelProps) {
  const [showDeepAnalysis, setShowDeepAnalysis] = useState(false);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-700 shrink-0" />
            <h3 className="text-base font-bold text-slate-900 tracking-tight">
              AI Outlook — {outlook?.companyName ?? quoteShortName ?? symbol}
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            1M, 3M, 6M, 1Y, 5Y, and 10Y stock price forecast unified with Net Confidence &amp;
            Nifty 50 relative strength
            {syncedPortfolioKey ? ' · Synced with Portfolio Audit' : ''}
            {outlook?.analysisSource === 'fallback_engine' ? ' · Quantitative Engine' : ''}
            {outlook?.analyzedAt && (
              <>
                {' · '}
                <span className="font-mono-tabular">
                  Updated{' '}
                  {new Date(outlook.analyzedAt).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {outlook && !hasExternalTargetOverlay && (
            <button
              type="button"
              onClick={onToggleAiLevels}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                showAiLevels
                  ? 'bg-blue-50 text-blue-800 border-blue-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <LineChartIcon className="w-3.5 h-3.5" />
              {showAiLevels ? 'Hide Target / SL' : 'Plot Target / SL'}
            </button>
          )}
          <button
            type="button"
            disabled={outlookLoading}
            onClick={onRefreshOutlook}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${outlookLoading ? 'animate-spin' : ''}`} />
            {outlookLoading ? 'Forecasting...' : 'Refresh Outlook'}
          </button>
        </div>
      </div>

      {outlookError && !outlookLoading && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800">
          <span className="font-medium">{outlookError}</span>
          <button
            type="button"
            onClick={onRefreshOutlook}
            className="px-3 py-1.5 bg-red-700 text-white font-medium rounded-md hover:bg-red-800 whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {outlookLoading && !outlook && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 h-28 bg-slate-50 border border-slate-100 rounded-lg animate-pulse" />
            <div className="h-28 bg-slate-50 border border-slate-100 rounded-lg animate-pulse" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-24 bg-slate-50 border border-slate-100 rounded-lg animate-pulse"
              />
            ))}
          </div>
        </div>
      )}

      {outlook && (
        <div className={`space-y-5 ${outlookLoading ? 'opacity-60 transition-opacity' : ''}`}>
          {outlook.quotaNotice && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Quantitative Fallback Engine Active: </span>
                {outlook.quotaNotice}
              </div>
            </div>
          )}

          {/* Calibrated 4-Pillar Confidence Breakdown */}
          {outlook.confidence && (
            <div className="pb-4 border-b border-slate-100">
              <ConfidenceBreakdownBar
                confidence={outlook.confidence}
                variant="expanded"
                showDisclaimer
              />
            </div>
          )}

          {/* Live Fundamentals & Earnings Calendar Strip */}
          {outlook.fundamentals && outlook.exchange !== 'INDEX' && (
            <div className="pb-4 border-b border-slate-100 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    Live Fundamentals &amp; Earnings Calendar
                  </span>
                  <span className="text-[10px] font-medium text-slate-500 font-mono-tabular">
                    (
                    {outlook.fundamentals.source === 'live_yahoo'
                      ? `Live Yahoo · ${outlook.fundamentals.fetchedAt.slice(0, 10)}`
                      : 'Catalog Baseline'}
                    )
                  </span>
                </div>
                <EarningsRiskTag
                  nextEarningsDate={outlook.fundamentals.nextEarningsDate}
                  daysToEarnings={outlook.fundamentals.daysToEarnings}
                  earningsRiskFlag={outlook.fundamentals.earningsRiskFlag}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
                <div>
                  <div className="text-[11px] text-slate-500">
                    <TermExplainer
                      term="pe_ratio"
                      customBeginnerLabel="Price / Profit"
                      customProLabel="Trailing P/E"
                    />
                  </div>
                  <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                    {outlook.fundamentals.trailingPE !== null
                      ? `${outlook.fundamentals.trailingPE.toFixed(1)}x`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Forward P/E</div>
                  <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                    {outlook.fundamentals.forwardPE !== null
                      ? `${outlook.fundamentals.forwardPE.toFixed(1)}x`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">
                    <TermExplainer
                      term="roce"
                      customBeginnerLabel="Business Eff."
                      customProLabel={outlook.fundamentals.roePct !== null ? 'ROE' : 'ROCE Proxy'}
                    />
                  </div>
                  <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                    {(outlook.fundamentals.roePct ?? outlook.fundamentals.roceProxyPct) !== null
                      ? `${(
                          outlook.fundamentals.roePct ??
                          outlook.fundamentals.roceProxyPct ??
                          0
                        ).toFixed(1)}%`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Revenue Growth</div>
                  <div
                    className={`font-mono-tabular font-semibold mt-0.5 ${
                      (outlook.fundamentals.revenueGrowthPct ?? 0) >= 0
                        ? 'text-green-700'
                        : 'text-red-700'
                    }`}
                  >
                    {outlook.fundamentals.revenueGrowthPct !== null
                      ? formatPercent(outlook.fundamentals.revenueGrowthPct)
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Earnings Growth</div>
                  <div
                    className={`font-mono-tabular font-semibold mt-0.5 ${
                      (outlook.fundamentals.earningsGrowthPct ?? 0) >= 0
                        ? 'text-green-700'
                        : 'text-red-700'
                    }`}
                  >
                    {outlook.fundamentals.earningsGrowthPct !== null
                      ? formatPercent(outlook.fundamentals.earningsGrowthPct)
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Op. Margin</div>
                  <div
                    className={`font-mono-tabular font-semibold mt-0.5 ${
                      outlook.fundamentals.operatingMarginPct !== null
                        ? outlook.fundamentals.operatingMarginPct >= 15
                          ? 'text-green-700'
                          : outlook.fundamentals.operatingMarginPct < 5
                            ? 'text-red-700'
                            : 'text-slate-900'
                        : 'text-slate-400'
                    }`}
                  >
                    {outlook.fundamentals.operatingMarginPct !== null
                      ? `${outlook.fundamentals.operatingMarginPct.toFixed(1)}%`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">FCF Margin</div>
                  <div
                    className={`font-mono-tabular font-semibold mt-0.5 ${
                      outlook.fundamentals.fcfMarginPct !== null &&
                      outlook.fundamentals.fcfMarginPct !== undefined
                        ? outlook.fundamentals.fcfMarginPct >= 8
                          ? 'text-green-700'
                          : outlook.fundamentals.fcfMarginPct < 0
                            ? 'text-red-700'
                            : 'text-slate-900'
                        : 'text-slate-400'
                    }`}
                  >
                    {outlook.fundamentals.fcfMarginPct !== null &&
                    outlook.fundamentals.fcfMarginPct !== undefined
                      ? `${outlook.fundamentals.fcfMarginPct.toFixed(1)}%`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">
                    <TermExplainer
                      term="debt_equity"
                      customBeginnerLabel="Debt Load"
                      customProLabel="Debt / Equity"
                      align="right"
                    />
                  </div>
                  <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                    {outlook.fundamentals.debtToEquity !== null
                      ? `${outlook.fundamentals.debtToEquity.toFixed(2)}x`
                      : '—'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Thesis + Target & Stop-Loss Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-wrap">
                  {(() => {
                    const isEvidenceBuy =
                      outlook.rating === 'BUY' &&
                      outlook.calibration?.validationTier === 'EVIDENCE_BACKED';
                    const isLowValBuy = outlook.rating === 'BUY' && !isEvidenceBuy;
                    return (
                      <span
                        title={outlook.calibration?.validationReason}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold border rounded-md whitespace-nowrap ${
                          isEvidenceBuy
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : isLowValBuy
                              ? 'bg-amber-50 text-amber-900 border-amber-300'
                              : outlook.rating === 'EXIT'
                                ? 'bg-red-50 text-red-800 border-red-200'
                                : 'bg-slate-100 text-slate-800 border-slate-200'
                        }`}
                      >
                        {isEvidenceBuy && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        )}
                        {isLowValBuy && <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />}
                        <span>
                          {isEvidenceBuy
                            ? 'BUY · Evidence-Backed'
                            : isLowValBuy
                              ? 'BUY · Low Validation'
                              : outlook.rating}
                        </span>
                      </span>
                    );
                  })()}
                  {outlook.confidence ? (
                    <span className="text-xs font-mono-tabular text-slate-600">
                      <span
                        className={`font-bold ${getConfidenceScoreTone(
                          outlook.confidence.overallScore
                        )}`}
                      >
                        {outlook.confidence.overallScore.toFixed(1)}% Net Confidence
                      </span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="font-medium text-slate-700 font-sans">
                        {outlook.conviction} Conviction
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-slate-600">
                      {outlook.conviction} Conviction
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-500">
                  {outlook.symbol.replace(/\.(NS|BO)$/, '')} · Live {formatINR(outlook.livePrice)}
                  {outlook.benchmarkNifty6M !== null && (
                    <> · Nifty 6M {formatPercent(outlook.benchmarkNifty6M)}</>
                  )}
                </div>
              </div>

              <div className="text-sm font-semibold text-slate-900">{outlook.headline}</div>
              <p className="text-xs text-slate-600 leading-relaxed">{outlook.rationale}</p>
              <div className="text-xs text-slate-500 pt-0.5">
                <span className="font-semibold text-slate-700">Key Risk: </span>
                {outlook.keyRisk}
              </div>
              {outlook.calibration &&
                (() => {
                  const cal = outlook.calibration;
                  const bucketN = cal.bucketOosCount ?? cal.oosSampleCount;
                  const hasCi =
                    cal.calibratedCiLow3M !== null &&
                    cal.calibratedCiLow3M !== undefined &&
                    cal.calibratedCiHigh3M !== null &&
                    cal.calibratedCiHigh3M !== undefined;
                  return (
                    <div className="pt-2.5 mt-1 border-t border-slate-200/80 space-y-1 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-600">
                          <span className="font-semibold text-slate-800">
                            10Y Empirical Calibration:
                          </span>
                          {cal.calibratedWinProb3M !== null && (
                            <span className="font-mono-tabular">
                              3M Cal. Odds{' '}
                              <span className="font-bold text-blue-700">
                                {cal.calibratedWinProb3M.toFixed(0)}%
                              </span>
                              <span className="text-slate-500">
                                {' '}
                                (
                                {hasCi
                                  ? `95% CI ${cal.calibratedCiLow3M!.toFixed(0)}–${cal.calibratedCiHigh3M!.toFixed(0)}%, `
                                  : ''}
                                bucket {cal.rawConfidenceBucket}, n={bucketN} OOS)
                              </span>
                            </span>
                          )}
                          {cal.stockEdgeTier && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span>
                                Stock Edge{' '}
                                <span
                                  className={`font-semibold ${
                                    cal.stockEdgeTier === 'Strong'
                                      ? 'text-green-700'
                                      : cal.stockEdgeTier === 'Moderate'
                                        ? 'text-blue-700'
                                        : cal.stockEdgeTier === 'Weak'
                                          ? 'text-red-700'
                                          : 'text-slate-700'
                                  }`}
                                >
                                  {cal.stockEdgeTier}
                                </span>
                                {cal.stockExcessReturn3M !== null && (
                                  <span className="font-mono-tabular text-slate-500">
                                    {' '}
                                    ({formatPercent(cal.stockExcessReturn3M)} vs Nifty
                                    {cal.stockProfitFactor !== null
                                      ? `, PF ${cal.stockProfitFactor.toFixed(2)}x`
                                      : ''}
                                    )
                                  </span>
                                )}
                              </span>
                            </>
                          )}
                        </div>
                        {onInspectBacktest && (
                          <button
                            type="button"
                            onClick={() => onInspectBacktest(outlook.symbol)}
                            className="font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                          >
                            10Y Signal Audit →
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] text-slate-500 font-mono-tabular">
                        <span>
                          Backtest {cal.backtestPeriodLabel ?? cal.sampleHorizonLabel} · Train ≤
                          {cal.trainCutoffDate ?? '2023-12-31'} · {cal.methodologyTag}
                        </span>
                        {outlook.rating === 'BUY' &&
                          cal.validationTier === 'LOW_VALIDATION' &&
                          cal.validationReason && (
                            <span className="font-sans text-amber-800 font-medium">
                              Low validation: {cal.validationReason}
                            </span>
                          )}
                      </div>
                    </div>
                  );
                })()}
            </div>

            <div className="p-4 bg-white border border-slate-200 rounded-lg flex flex-col justify-between gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[11px] text-slate-500">1Y AI Target</div>
                  <div className="text-base font-bold font-mono-tabular text-green-700 mt-0.5">
                    {formatINR(outlook.suggestedTarget)}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-green-700">
                    {formatPercent(
                      ((outlook.suggestedTarget - outlook.livePrice) /
                        Math.max(0.01, outlook.livePrice)) *
                        100
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Stop-Loss Support</div>
                  <div className="text-base font-bold font-mono-tabular text-red-700 mt-0.5">
                    {formatINR(outlook.suggestedStopLoss)}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-red-700">
                    {formatPercent(
                      ((outlook.suggestedStopLoss - outlook.livePrice) /
                        Math.max(0.01, outlook.livePrice)) *
                        100
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex items-start gap-2 text-[11px] text-slate-600">
                {outlook.guardrailStatus === 'FLAGGED' ? (
                  <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-green-700 shrink-0 mt-0.5" />
                )}
                <span>{outlook.guardrailNote}</span>
              </div>
            </div>
          </div>

          {/* Progressive Disclosure Toggle for Deep Valuation, Technicals & 10Y Forecast */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 min-w-0">
              <span className="font-semibold text-slate-900">
                {isBeginner
                  ? 'More Details: Fair Value, Signals & Long-Term Forecast'
                  : 'Deep Analysis: Fair Value, Technicals & 10Y Forecast'}
              </span>
              {!showDeepAnalysis && (
                <span className="text-[11px] font-mono-tabular text-slate-500">
                  {[
                    outlook.fairValue?.fairValue
                      ? `Fair Value ${formatINR(outlook.fairValue.fairValue)}`
                      : null,
                    outlook.technicalSummary?.rating
                      ? `Tech: ${outlook.technicalSummary.rating}`
                      : null,
                    `1Y Est. ${formatPercent(outlook.projection.return1YPercent)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowDeepAnalysis((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              {showDeepAnalysis ? 'Hide Deep Analysis' : 'Expand Deep Analysis'}
              {showDeepAnalysis ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {showDeepAnalysis && <ChartDeepAnalysisSection symbol={symbol} outlook={outlook} />}
        </div>
      )}
    </div>
  );
}
