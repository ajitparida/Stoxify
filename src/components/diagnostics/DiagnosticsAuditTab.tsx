import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  LineChart,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import type { EnrichedHolding, PortfolioAnalysisResponse } from '../../types/market';
import type { ChartOverlayLevels } from '../MarketChartTerminal';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';
import {
  ConfidenceBreakdownBar,
  EarningsRiskTag,
  getConfidenceScoreTone,
} from '../ConfidenceBreakdownBar';

export interface AiBatchProgress {
  currentBatch: number;
  totalBatches: number;
  evaluatedCount: number;
  totalCount: number;
}

interface DiagnosticsAuditTabProps {
  holdings: EnrichedHolding[];
  aiAnalysis: PortfolioAnalysisResponse | null;
  aiLoading: boolean;
  aiProgress: AiBatchProgress | null;
  aiError: string | null;
  onRunAiAnalysis: () => void;
  onInspectChart: (symbol: string, levels?: ChartOverlayLevels) => void;
  onInspectBacktest?: (symbol: string) => void;
}

export function DiagnosticsAuditTab({
  holdings,
  aiAnalysis,
  aiLoading,
  aiProgress,
  aiError,
  onRunAiAnalysis,
  onInspectChart,
  onInspectBacktest,
}: DiagnosticsAuditTabProps) {
  const [verdictFilter, setVerdictFilter] = useState<'ALL' | 'BUY' | 'HOLD' | 'EXIT'>('ALL');
  const [auditSearch, setAuditSearch] = useState('');
  const [convictionFilter, setConvictionFilter] = useState<'ALL' | 'High' | 'Medium' | 'Low'>('ALL');
  const [auditEdgeFilter, setAuditEdgeFilter] = useState<
    'ALL' | 'evidence_buy' | 'low_validation_buy' | 'strong_edge' | 'flagged'
  >('ALL');

  const visibleRatings = (aiAnalysis?.ratings ?? []).filter((r) => {
    if (verdictFilter !== 'ALL' && r.rating !== verdictFilter) return false;
    if (convictionFilter !== 'ALL' && r.conviction !== convictionFilter) return false;
    if (
      auditEdgeFilter === 'evidence_buy' &&
      !(r.rating === 'BUY' && r.calibration?.validationTier === 'EVIDENCE_BACKED')
    ) {
      return false;
    }
    if (
      auditEdgeFilter === 'low_validation_buy' &&
      !(r.rating === 'BUY' && r.calibration?.validationTier !== 'EVIDENCE_BACKED')
    ) {
      return false;
    }
    if (auditEdgeFilter === 'strong_edge' && r.calibration?.stockEdgeTier !== 'Strong') return false;
    if (auditEdgeFilter === 'flagged' && r.guardrailStatus !== 'FLAGGED') return false;
    const q = auditSearch.trim().toLowerCase();
    if (q) {
      const h = holdings.find((item) => item.symbol.toUpperCase() === r.symbol.toUpperCase());
      const matches =
        r.symbol.toLowerCase().includes(q) ||
        (h?.companyName || '').toLowerCase().includes(q) ||
        (h?.sector || '').toLowerCase().includes(q);
      if (!matches) return false;
    }
    return true;
  });

  const hasAuditFilters =
    verdictFilter !== 'ALL' ||
    auditSearch.trim() !== '' ||
    convictionFilter !== 'ALL' ||
    auditEdgeFilter !== 'ALL';

  const buyCount = (aiAnalysis?.ratings ?? []).filter((r) => r.rating === 'BUY').length;
  const holdCount = (aiAnalysis?.ratings ?? []).filter((r) => r.rating === 'HOLD').length;
  const exitCount = (aiAnalysis?.ratings ?? []).filter((r) => r.rating === 'EXIT').length;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            AI Portfolio Analyst — Buy, Hold &amp; Exit Ratings
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Evaluates every holding against live NSE/BSE prices, RSI-14, 50/200-DMA, P&amp;L, and Nifty 50 relative strength.
          </p>
        </div>
        <button
          type="button"
          disabled={aiLoading || holdings.length === 0}
          onClick={onRunAiAnalysis}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {aiLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          {aiLoading
            ? aiProgress && aiProgress.totalBatches > 1
              ? `Evaluating Batch ${aiProgress.currentBatch}/${aiProgress.totalBatches}...`
              : 'Evaluating Live Telemetry...'
            : aiAnalysis
            ? 'Refresh AI Ratings'
            : 'Run AI Portfolio Audit'}
        </button>
      </div>

      {aiLoading && aiProgress && aiProgress.totalBatches > 1 && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-4 py-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-blue-950">
              Running Multi-Batch Evaluation (Batch {aiProgress.currentBatch} of{' '}
              {aiProgress.totalBatches})
            </span>
            <span className="font-mono-tabular text-blue-800 font-medium">
              {aiProgress.evaluatedCount} / {aiProgress.totalCount} holdings rated
            </span>
          </div>
          <div className="h-1.5 w-full bg-blue-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-700 transition-all duration-300"
              style={{
                width: `${Math.max(
                  8,
                  Math.min(100, (aiProgress.evaluatedCount / Math.max(1, aiProgress.totalCount)) * 100)
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {aiError && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-xs text-red-800 font-medium">
          {aiError}
        </div>
      )}

      {aiLoading && !aiAnalysis && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-36 bg-slate-50 border border-slate-200 rounded-lg animate-pulse"
            />
          ))}
        </div>
      )}

      {!aiLoading && !aiAnalysis && !aiError && (
        <div className="border border-slate-200 bg-slate-50/60 rounded-lg p-6 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">
            Ready to audit {holdings.length} active{' '}
            {holdings.length === 1 ? 'position' : 'positions'}
          </p>
          <p className="text-xs text-slate-500 max-w-xl mx-auto">
            Click &ldquo;Run AI Portfolio Audit&rdquo; to generate per-stock BUY, HOLD, or EXIT verdicts with suggested target and stop-loss levels based on real-time exchange data.
          </p>
        </div>
      )}

      {aiAnalysis && (
        <div className="space-y-5">
          {aiAnalysis.quotaNotice && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Quantitative Fallback Engine Active: </span>
                {aiAnalysis.quotaNotice}
              </div>
            </div>
          )}

          {/* Portfolio-Wide Executive Brief */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 font-mono-tabular">
              <span>
                Evaluated {aiAnalysis.ratings.length} unique{' '}
                {aiAnalysis.ratings.length === 1 ? 'holding' : 'holdings'}
                {aiAnalysis.analysisSource === 'fallback_engine'
                  ? ' · Quantitative Engine'
                  : ''}
              </span>
              <span>
                Updated {new Date(aiAnalysis.analyzedAt).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                })}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs">
              <div>
                <div className="font-semibold text-slate-900 mb-1">Portfolio Assessment</div>
                <p className="text-slate-600 leading-relaxed">{aiAnalysis.overallSummary}</p>
              </div>
              <div>
                <div className="font-semibold text-slate-900 mb-1">Diversification &amp; Risk</div>
                <p className="text-slate-600 leading-relaxed">
                  {aiAnalysis.diversificationNote}
                </p>
              </div>
              <div>
                <div className="font-semibold text-slate-900 mb-1">Top Action Priority</div>
                <p className="text-slate-600 leading-relaxed">{aiAnalysis.actionPriority}</p>
              </div>
            </div>

            {aiAnalysis.portfolioProjection && (
              <div className="p-4 border border-slate-200 rounded-lg bg-white space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900">
                    Equity Portfolio Horizon Forecast (1M · 3M · 6M · 1Y · 5Y · 10Y)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {aiAnalysis.portfolioProjection.basisNote ||
                      'Capital-weighted model forecast (not guaranteed returns)'}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {[
                    ...(typeof aiAnalysis.portfolioProjection.value1M === 'number' &&
                    typeof aiAnalysis.portfolioProjection.return1MPercent === 'number'
                      ? [
                          {
                            label: 'Next 1 Month',
                            val: aiAnalysis.portfolioProjection.value1M,
                            pct: aiAnalysis.portfolioProjection.return1MPercent,
                            suffix: 'est. return',
                          },
                        ]
                      : []),
                    ...(typeof aiAnalysis.portfolioProjection.value3M === 'number' &&
                    typeof aiAnalysis.portfolioProjection.return3MPercent === 'number'
                      ? [
                          {
                            label: 'Next 3 Months',
                            val: aiAnalysis.portfolioProjection.value3M,
                            pct: aiAnalysis.portfolioProjection.return3MPercent,
                            suffix: 'est. return',
                          },
                        ]
                      : []),
                    {
                      label: 'Next 6 Months',
                      val: aiAnalysis.portfolioProjection.value6M,
                      pct: aiAnalysis.portfolioProjection.return6MPercent,
                      suffix: 'est. return',
                    },
                    {
                      label: 'Next 1 Year',
                      val: aiAnalysis.portfolioProjection.value1Y,
                      pct: aiAnalysis.portfolioProjection.return1YPercent,
                      suffix: 'est. return',
                    },
                    {
                      label: '5-Year Outlook',
                      val: aiAnalysis.portfolioProjection.value5Y,
                      pct: aiAnalysis.portfolioProjection.cagr5YPercent,
                      suffix: 'CAGR',
                    },
                    {
                      label: '10-Year Outlook',
                      val: aiAnalysis.portfolioProjection.value10Y,
                      pct: aiAnalysis.portfolioProjection.cagr10YPercent,
                      suffix: 'CAGR',
                    },
                  ].map((h) => (
                    <div
                      key={h.label}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <div className="text-[11px] text-slate-500">{h.label}</div>
                      <div className="text-sm font-bold font-mono-tabular text-slate-900 mt-0.5">
                        {formatINR(h.val, true)}
                      </div>
                      <div
                        className={`text-[11px] font-mono-tabular font-semibold mt-0.5 ${
                          h.pct >= 0 ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        {formatPercent(h.pct)} {h.suffix}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Verdict & Attribute Filter Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                {(
                  [
                    { key: 'ALL', label: `All (${aiAnalysis.ratings.length})` },
                    { key: 'BUY', label: `BUY (${buyCount})` },
                    { key: 'HOLD', label: `HOLD (${holdCount})` },
                    { key: 'EXIT', label: `EXIT (${exitCount})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setVerdictFilter(opt.key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      verdictFilter === opt.key
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="relative w-44">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter stock or sector..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <select
                value={convictionFilter}
                onChange={(e) =>
                  setConvictionFilter(e.target.value as 'ALL' | 'High' | 'Medium' | 'Low')
                }
                aria-label="Filter by conviction level"
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">Conviction: All</option>
                <option value="High">High Conviction</option>
                <option value="Medium">Medium Conviction</option>
                <option value="Low">Low Conviction</option>
              </select>

              <select
                value={auditEdgeFilter}
                onChange={(e) =>
                  setAuditEdgeFilter(
                    e.target.value as
                      | 'ALL'
                      | 'evidence_buy'
                      | 'low_validation_buy'
                      | 'strong_edge'
                      | 'flagged'
                  )
                }
                aria-label="Filter by validation evidence, edge, or guardrail"
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">Signal Filter: All</option>
                <option value="evidence_buy">Evidence-Backed BUY</option>
                <option value="low_validation_buy">Low-Validation BUY</option>
                <option value="strong_edge">Strong 10Y Edge</option>
                <option value="flagged">Guardrail Flagged</option>
              </select>

              {hasAuditFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setVerdictFilter('ALL');
                    setAuditSearch('');
                    setConvictionFilter('ALL');
                    setAuditEdgeFilter('ALL');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              )}
            </div>

            <div className="text-[11px] font-mono-tabular text-slate-500">
              Showing {visibleRatings.length} of {aiAnalysis.ratings.length}
            </div>
          </div>

          {/* Per-Stock Rating Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleRatings.map((item, idx) => {
              const holding = holdings.find(
                (h) => h.symbol.toUpperCase() === item.symbol.toUpperCase()
              );
              const isEvidenceBackedBuy =
                item.rating === 'BUY' && item.calibration?.validationTier === 'EVIDENCE_BACKED';
              const isLowValidationBuy =
                item.rating === 'BUY' && !isEvidenceBackedBuy;
              const verdictClasses = isEvidenceBackedBuy
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : isLowValidationBuy
                ? 'bg-amber-50 text-amber-900 border-amber-300'
                : item.rating === 'EXIT'
                ? 'bg-red-50 text-red-800 border-red-200'
                : 'bg-slate-50 text-slate-700 border-slate-200';
              const bucketN =
                item.calibration?.bucketOosCount ?? item.calibration?.oosSampleCount ?? 0;
              const hasCi =
                item.calibration?.calibratedCiLow3M !== null &&
                item.calibration?.calibratedCiLow3M !== undefined &&
                item.calibration?.calibratedCiHigh3M !== null &&
                item.calibration?.calibratedCiHigh3M !== undefined;

              return (
                <div
                  key={`${item.symbol}_${idx}`}
                  className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3 bg-white"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-500">
                          {item.confidence ? (
                            <>
                              <span
                                className={`font-mono-tabular font-bold ${getConfidenceScoreTone(
                                  item.confidence.overallScore
                                )}`}
                              >
                                {item.confidence.overallScore.toFixed(1)}% Net
                              </span>
                              <span>·</span>
                              <span>{item.conviction} Conviction</span>
                            </>
                          ) : (
                            <span>{item.conviction} Conviction</span>
                          )}
                          {holding && (
                            <>
                              <span>·</span>
                              <span className="font-mono-tabular">
                                P&amp;L {formatPercent(holding.totalPnlPercent)}
                              </span>
                            </>
                          )}
                          {item.fundamentals?.source === 'live_yahoo' && (
                            <>
                              <span>·</span>
                              <span className="text-[10px] font-semibold text-emerald-700">
                                Live Yahoo
                              </span>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap mt-0.5">
                          <h4 className="text-sm font-bold text-slate-900">
                            {item.symbol.replace(/\.(NS|BO)$/, '')}{' '}
                            <span className="font-normal text-slate-500 text-xs">
                              {holding?.companyName}
                            </span>
                          </h4>
                          <EarningsRiskTag
                            nextEarningsDate={item.fundamentals?.nextEarningsDate}
                            daysToEarnings={item.fundamentals?.daysToEarnings}
                            earningsRiskFlag={item.fundamentals?.earningsRiskFlag}
                            compact
                          />
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0">
                        <span
                          title={
                            isLowValidationBuy
                              ? item.calibration?.validationReason ??
                                'Insufficient historical OOS calibration evidence'
                              : item.calibration?.validationReason
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold border rounded-md whitespace-nowrap ${verdictClasses}`}
                        >
                          {isEvidenceBackedBuy && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          )}
                          {isLowValidationBuy && (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          )}
                          <span>
                            {isEvidenceBackedBuy
                              ? 'BUY · Evidence-Backed'
                              : isLowValidationBuy
                              ? 'BUY · Low Validation'
                              : item.rating}
                          </span>
                        </span>
                      </div>
                    </div>

                    {item.confidence && (
                      <div className="pt-1.5 border-t border-slate-100">
                        <ConfidenceBreakdownBar confidence={item.confidence} variant="compact" />
                      </div>
                    )}

                    {item.calibration ? (
                      <div className="px-2.5 py-2 bg-slate-50 border border-slate-200/80 rounded text-[11px] space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-600">
                            {item.calibration.calibratedWinProb3M !== null && (
                              <span
                                className="font-mono-tabular"
                                title={`Isotonic calibrated 3M win odds for confidence bucket ${item.calibration.rawConfidenceBucket} (Train n=${item.calibration.bucketTrainCount ?? '—'}, OOS n=${bucketN}, Total OOS n=${item.calibration.oosSampleCount})`}
                              >
                                3M Cal. Odds{' '}
                                <span className="font-bold text-blue-700">
                                  {item.calibration.calibratedWinProb3M.toFixed(0)}%
                                </span>
                                {hasCi && (
                                  <span className="text-slate-500">
                                    {' '}
                                    (95% CI {item.calibration.calibratedCiLow3M!.toFixed(0)}–
                                    {item.calibration.calibratedCiHigh3M!.toFixed(0)}%, n={bucketN})
                                  </span>
                                )}
                                {!hasCi && (
                                  <span className="text-slate-500"> (n={bucketN} OOS)</span>
                                )}
                              </span>
                            )}
                            {item.calibration.stockEdgeTier && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span>
                                  10Y Edge{' '}
                                  <span
                                    className={`font-semibold ${
                                      item.calibration.stockEdgeTier === 'Strong'
                                        ? 'text-green-700'
                                        : item.calibration.stockEdgeTier === 'Moderate'
                                        ? 'text-blue-700'
                                        : item.calibration.stockEdgeTier === 'Weak'
                                        ? 'text-red-700'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    {item.calibration.stockEdgeTier}
                                  </span>
                                  {item.calibration.stockExcessReturn3M !== null && (
                                    <span className="font-mono-tabular text-slate-500">
                                      {' '}
                                      ({formatPercent(item.calibration.stockExcessReturn3M)} vs Nifty)
                                    </span>
                                  )}
                                </span>
                              </>
                            )}
                          </div>
                          {onInspectBacktest && (
                            <button
                              type="button"
                              onClick={() => onInspectBacktest(item.symbol)}
                              className="font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                            >
                              10Y Audit →
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
                          <span className="font-mono-tabular">
                            Backtest {item.calibration.backtestPeriodLabel ?? item.calibration.sampleHorizonLabel} · Bucket {item.calibration.rawConfidenceBucket} · {item.calibration.methodologyTag}
                          </span>
                          {isLowValidationBuy && item.calibration.validationReason && (
                            <span className="text-amber-800 font-medium">
                              Low validation: {item.calibration.validationReason}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      isLowValidationBuy && (
                        <div className="px-2.5 py-1.5 bg-amber-50/60 border border-amber-200/80 rounded text-[11px] text-amber-900">
                          Low historical validation: 10Y OOS calibration baseline unavailable for this symbol.
                        </div>
                      )
                    )}

                    <div className="text-xs font-semibold text-slate-800">{item.headline}</div>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.rationale}</p>
                    <div className="text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700">Key Risk:</span>{' '}
                      {item.keyRisk}
                    </div>
                    {item.guardrailNote && (
                      <div
                        className={`text-[11px] px-2.5 py-1.5 rounded border ${
                          item.guardrailStatus === 'FLAGGED'
                            ? 'bg-red-50 border-red-200 text-red-800'
                            : item.guardrailStatus === 'ADJUSTED'
                            ? 'bg-amber-50 border-amber-200 text-amber-900'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <span className="font-semibold">
                          Guardrail {item.guardrailStatus || 'PASSED'}:
                        </span>{' '}
                        {item.guardrailNote}
                      </div>
                    )}
                    {item.projection && (
                      <div className="pt-1.5">
                        <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
                          Price &amp; Return Outlook (1M · 3M · 6M · 1Y · 5Y · 10Y)
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px]">
                          {[
                            ...(typeof item.projection.value1M === 'number' &&
                            typeof item.projection.return1MPercent === 'number'
                              ? [
                                  {
                                    horizon: '1M',
                                    price: item.projection.value1M,
                                    pct: item.projection.return1MPercent,
                                    isCagr: false,
                                  },
                                ]
                              : []),
                            ...(typeof item.projection.value3M === 'number' &&
                            typeof item.projection.return3MPercent === 'number'
                              ? [
                                  {
                                    horizon: '3M',
                                    price: item.projection.value3M,
                                    pct: item.projection.return3MPercent,
                                    isCagr: false,
                                  },
                                ]
                              : []),
                            {
                              horizon: '6M',
                              price: item.projection.value6M,
                              pct: item.projection.return6MPercent,
                              isCagr: false,
                            },
                            {
                              horizon: '1Y',
                              price: item.projection.value1Y,
                              pct: item.projection.return1YPercent,
                              isCagr: false,
                            },
                            {
                              horizon: '5Y',
                              price: item.projection.value5Y,
                              pct: item.projection.cagr5YPercent,
                              isCagr: true,
                            },
                            {
                              horizon: '10Y',
                              price: item.projection.value10Y,
                              pct: item.projection.cagr10YPercent,
                              isCagr: true,
                            },
                          ].map((cell) => (
                            <div
                              key={cell.horizon}
                              className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded"
                            >
                              <div className="text-[10px] font-medium text-slate-500">
                                {cell.horizon} {cell.isCagr ? 'CAGR' : 'Est.'}
                              </div>
                              <div className="font-mono-tabular font-semibold text-slate-900 truncate">
                                {formatINR(cell.price)}
                              </div>
                              <div
                                className={`font-mono-tabular font-semibold ${
                                  cell.pct >= 0 ? 'text-green-700' : 'text-red-700'
                                }`}
                              >
                                {formatPercent(cell.pct)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
                    <div className="flex items-center gap-4 font-mono-tabular">
                      <span>
                        <span className="text-slate-500">Target: </span>
                        <span className="font-semibold text-green-700">
                          {formatINR(item.suggestedTarget)}
                        </span>
                      </span>
                      <span>
                        <span className="text-slate-500">SL: </span>
                        <span className="font-semibold text-red-700">
                          {formatINR(item.suggestedStopLoss)}
                        </span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onInspectChart(item.symbol, {
                          avgBuyPrice: holding?.avgBuyPrice,
                          targetPrice: item.suggestedTarget,
                          stopLoss: item.suggestedStopLoss,
                        })
                      }
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium shrink-0"
                    >
                      <LineChart className="w-3.5 h-3.5" /> Chart Levels
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
