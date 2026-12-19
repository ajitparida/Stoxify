import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { AnalyzedMutualFund, MfAiSwitchAdviceResponse } from '../../types/market';
import { formatINR } from '../../utils/portfolioAnalytics';
import { gradeColorClass } from './mfHelpers';

type SwitchSortKey =
  | 'annualCommissionSaved'
  | 'tenYearProjectedExtraWealth'
  | 'currentValue'
  | 'estimatedExitLoad';

interface MfSwitchesTabProps {
  actionableSwitches: AnalyzedMutualFund[];
  taxSlabPct: number;
  ltcgExemptionRemaining: number;
  onChangeTaxProfile: (taxSlabPct: number, ltcgExemptionRemaining: number) => void;
  aiAdvice: MfAiSwitchAdviceResponse | null;
  aiAdviceLoading: boolean;
  aiAdviceError: string | null;
}

export function MfSwitchesTab({
  actionableSwitches,
  taxSlabPct,
  ltcgExemptionRemaining,
  onChangeTaxProfile,
  aiAdvice,
  aiAdviceLoading,
  aiAdviceError,
}: MfSwitchesTabProps) {
  const [switchFilter, setSwitchFilter] = useState<
    'all' | 'immediate' | 'regular_to_direct' | 'peer_lag'
  >('all');
  const [switchSort, setSwitchSort] = useState<SwitchSortKey>('annualCommissionSaved');

  const visibleSwitches = useMemo(() => {
    const matched = actionableSwitches.filter((f) => {
      if (switchFilter === 'immediate' && f.switchSuggestion.timingVerdict !== 'SWITCH_NOW') {
        return false;
      }
      if (
        switchFilter === 'regular_to_direct' &&
        f.switchSuggestion.action !== 'SWITCH_TO_DIRECT'
      ) {
        return false;
      }
      if (switchFilter === 'peer_lag' && f.switchSuggestion.action !== 'SWITCH_PEER') {
        return false;
      }
      return true;
    });

    return [...matched].sort((a, b) => {
      switch (switchSort) {
        case 'tenYearProjectedExtraWealth':
          return (
            b.switchSuggestion.tenYearProjectedExtraWealth -
            a.switchSuggestion.tenYearProjectedExtraWealth
          );
        case 'currentValue':
          return b.currentValue - a.currentValue;
        case 'estimatedExitLoad':
          return a.switchSuggestion.estimatedExitLoad - b.switchSuggestion.estimatedExitLoad;
        default:
          return b.switchSuggestion.annualCommissionSaved - a.switchSuggestion.annualCommissionSaved;
      }
    });
  }, [actionableSwitches, switchFilter, switchSort]);

  return (
    <div className="space-y-5">
      {/* Interactive Tax Profile Controls */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-slate-900">
            Tax &amp; Exit-Load Switch Parameters
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Adjust your remaining annual ₹1.25L Equity LTCG exemption and marginal slab rate to
            recalculate switch friction live
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2">
            <span className="text-slate-600">LTCG Exempt Left</span>
            <select
              value={ltcgExemptionRemaining}
              onChange={(e) => onChangeTaxProfile(taxSlabPct, Number(e.target.value))}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono-tabular text-xs"
            >
              <option value={125000}>₹1,25,000 (Full)</option>
              <option value={62500}>₹62,500 (Half Used)</option>
              <option value={0}>₹0 (Exhausted)</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-slate-600">Debt Income Slab</span>
            <select
              value={taxSlabPct}
              onChange={(e) => onChangeTaxProfile(Number(e.target.value), ltcgExemptionRemaining)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono-tabular text-xs"
            >
              <option value={0}>0% Slab</option>
              <option value={20}>20% Slab</option>
              <option value={30}>30% Slab</option>
            </select>
          </label>
        </div>
      </div>

      {/* AI Portfolio Switch Strategy Box */}
      {(aiAdvice || aiAdviceLoading || aiAdviceError) && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-700" />
              AI Portfolio Switch &amp; Tax Execution Plan
            </h3>
            {aiAdvice && (
              <span className="text-[11px] text-slate-500 font-mono-tabular">
                Generated {new Date(aiAdvice.generatedAt).toLocaleTimeString('en-IN')}
              </span>
            )}
          </div>
          {aiAdviceLoading ? (
            <div className="py-6 flex items-center gap-2 text-xs text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              Synthesizing Regular-to-Direct savings, exit-load windows, and LTCG harvesting...
            </div>
          ) : aiAdviceError ? (
            <div className="text-xs text-red-700">{aiAdviceError}</div>
          ) : (
            aiAdvice && (
              <div className="space-y-3 text-xs">
                {aiAdvice.quotaNotice && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 flex items-start gap-2 text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">Quantitative Switch Engine Active: </span>
                      {aiAdvice.quotaNotice}
                    </div>
                  </div>
                )}
                <p className="text-slate-800 leading-relaxed">{aiAdvice.portfolioVerdict}</p>
                {aiAdvice.portfolioProjection && (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        Mutual Fund Corpus Projection (6M · 1Y · 5Y · 10Y)
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Current Path vs. Post-Switch Optimized Corpus
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {(
                        [
                          {
                            label: 'Next 6 Months',
                            val: aiAdvice.portfolioProjection.value6M,
                            opt: aiAdvice.portfolioProjection.optimizedValue6M,
                            pct: aiAdvice.portfolioProjection.return6MPercent,
                            suffix: 'est.',
                          },
                          {
                            label: 'Next 1 Year',
                            val: aiAdvice.portfolioProjection.value1Y,
                            opt: aiAdvice.portfolioProjection.optimizedValue1Y,
                            pct: aiAdvice.portfolioProjection.return1YPercent,
                            suffix: 'est.',
                          },
                          {
                            label: '5-Year Outlook',
                            val: aiAdvice.portfolioProjection.value5Y,
                            opt: aiAdvice.portfolioProjection.optimizedValue5Y,
                            pct: aiAdvice.portfolioProjection.cagr5YPercent,
                            suffix: 'CAGR',
                          },
                          {
                            label: '10-Year Outlook',
                            val: aiAdvice.portfolioProjection.value10Y,
                            opt: aiAdvice.portfolioProjection.optimizedValue10Y,
                            pct: aiAdvice.portfolioProjection.cagr10YPercent,
                            suffix: 'CAGR',
                          },
                        ] as const
                      ).map((h) => {
                        const diff = h.opt !== undefined ? Math.round(h.opt - h.val) : 0;
                        return (
                          <div
                            key={h.label}
                            className="p-2.5 bg-white border border-slate-200 rounded-lg"
                          >
                            <div className="text-[11px] text-slate-500">{h.label}</div>
                            <div className="text-sm font-bold font-mono-tabular text-slate-900 mt-0.5">
                              {formatINR(h.val, true)}
                            </div>
                            <div
                              className={`text-[11px] font-mono-tabular font-semibold ${
                                h.pct >= 0 ? 'text-green-700' : 'text-red-700'
                              }`}
                            >
                              {h.pct >= 0 ? '+' : ''}
                              {h.pct.toFixed(1)}% {h.suffix}
                            </div>
                            {diff > 0 && (
                              <div className="text-[10px] font-mono-tabular text-blue-700 font-semibold mt-1">
                                With Switch: {formatINR(h.opt!, true)} (+
                                {formatINR(diff, true)})
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="font-semibold text-slate-900 mb-1">Priority Move</div>
                    <p className="text-slate-600">{aiAdvice.priorityMove}</p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="font-semibold text-slate-900 mb-1">
                      Tax &amp; Exit-Load Note
                    </div>
                    <p className="text-slate-600">{aiAdvice.taxOptimizationNote}</p>
                  </div>
                </div>
                {aiAdvice.guardrailWarnings && aiAdvice.guardrailWarnings.length > 0 && (
                  <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 space-y-1">
                    {aiAdvice.guardrailWarnings.map((gw, idx) => (
                      <div key={idx} className="flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                        <span>{gw}</span>
                      </div>
                    ))}
                  </div>
                )}
                {aiAdvice.recommendations.length > 0 && (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {aiAdvice.recommendations.map((rec, i) => (
                      <div key={i} className="p-3 space-y-2">
                        <div>
                          <span className="font-mono-tabular font-semibold text-slate-900 mr-2">
                            #{rec.schemeCode}
                          </span>
                          <span className="font-medium text-slate-800">{rec.actionSummary}</span>
                          <div className="text-slate-500 mt-0.5">{rec.executionSteps}</div>
                        </div>
                        {rec.projection && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                            {(
                              [
                                {
                                  horizon: '6M',
                                  val: rec.projection.value6M,
                                  pct: rec.projection.return6MPercent,
                                  isCagr: false,
                                },
                                {
                                  horizon: '1Y',
                                  val: rec.projection.value1Y,
                                  pct: rec.projection.return1YPercent,
                                  isCagr: false,
                                },
                                {
                                  horizon: '5Y',
                                  val: rec.projection.value5Y,
                                  pct: rec.projection.cagr5YPercent,
                                  isCagr: true,
                                },
                                {
                                  horizon: '10Y',
                                  val: rec.projection.value10Y,
                                  pct: rec.projection.cagr10YPercent,
                                  isCagr: true,
                                  opt: rec.projection.optimizedValue10Y,
                                },
                              ] as Array<{
                                horizon: string;
                                val: number;
                                pct: number;
                                isCagr: boolean;
                                opt?: number;
                              }>
                            ).map((cell) => (
                              <div
                                key={cell.horizon}
                                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded"
                              >
                                <span className="text-slate-500">
                                  {cell.horizon} {cell.isCagr ? 'CAGR' : 'Est.'}:{' '}
                                </span>
                                <span className="font-mono-tabular font-semibold text-slate-900">
                                  {formatINR(cell.val, true)}
                                </span>{' '}
                                <span
                                  className={`font-mono-tabular font-semibold ${
                                    cell.pct >= 0 ? 'text-green-700' : 'text-red-700'
                                  }`}
                                >
                                  ({cell.pct >= 0 ? '+' : ''}
                                  {cell.pct.toFixed(1)}%)
                                </span>
                                {cell.opt !== undefined && cell.opt > cell.val + 1000 && (
                                  <div className="text-[10px] font-mono-tabular text-blue-700 font-medium">
                                    Opt: {formatINR(cell.opt, true)}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          )}
        </div>
      )}

      {/* Switch Cards */}
      {actionableSwitches.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <CheckCircle2 className="w-7 h-7 text-green-700 mx-auto" />
          <h3 className="text-sm font-semibold text-slate-900">
            All Mutual Funds are Optimal Direct Performers
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            No Regular plan commission leaks or lagging schemes detected in your current mutual
            fund basket.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-5 py-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              {(
                [
                  { key: 'all', label: `All (${actionableSwitches.length})` },
                  { key: 'immediate', label: '0% Exit Load Ready' },
                  { key: 'regular_to_direct', label: 'Regular → Direct' },
                  { key: 'peer_lag', label: 'Lagging Peer' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSwitchFilter(opt.key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    switchFilter === opt.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">Sort by</span>
              <select
                value={switchSort}
                onChange={(e) => setSwitchSort(e.target.value as SwitchSortKey)}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800"
              >
                <option value="annualCommissionSaved">Highest Annual Fee Saved</option>
                <option value="tenYearProjectedExtraWealth">Highest 10Y Wealth Gain</option>
                <option value="currentValue">Highest Position Value</option>
                <option value="estimatedExitLoad">Lowest Exit Load Friction</option>
              </select>
            </div>
          </div>

          {visibleSwitches.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <div className="text-xs font-medium text-slate-700">
                No switch candidates match the selected filter.
              </div>
              <button
                type="button"
                onClick={() => setSwitchFilter('all')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
              >
                <RotateCcw className="w-3 h-3" /> Show All Switch Candidates
              </button>
            </div>
          ) : (
            visibleSwitches.map((f) => {
              const sw = f.switchSuggestion;
              const isImmediate = sw.timingVerdict === 'SWITCH_NOW';
              return (
                <div
                  key={f.holding.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        {sw.action === 'SWITCH_TO_DIRECT'
                          ? 'Direct Plan Upgrade (Commission Leak Detected)'
                          : 'Underperforming Scheme — Peer Reallocation'}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
                        Held {sw.holdingDays} days · Value {formatINR(f.currentValue)} · Gain{' '}
                        {formatINR(f.unrealizedGain)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isImmediate ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700">
                          <CheckCircle2 className="w-4 h-4" /> Switch Immediately (0% Exit Load)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                          <Clock className="w-4 h-4" />{' '}
                          {sw.timingVerdict === 'WAIT_EXIT_LOAD'
                            ? `Wait ${sw.daysUntilExitLoadFree}d for 0% Exit Load`
                            : 'Stagger Switch for LTCG Threshold'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Side-by-side Current vs Recommended */}
                  <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-center">
                    <div className="lg:col-span-5 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                      <div className="text-[11px] font-medium text-red-700">
                        Current Holding ({f.holding.planType})
                      </div>
                      <div className="text-xs font-semibold text-slate-900">
                        {f.holding.schemeName}
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 text-[11px] font-mono-tabular">
                        <div>
                          <div className="text-slate-500">Est. TER</div>
                          <div className="font-semibold text-red-700">
                            {f.estExpenseRatio.toFixed(2)}%
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">3Y CAGR</div>
                          <div className="font-semibold text-slate-900">
                            {f.return3Y !== null ? `${f.return3Y}%` : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Grade</div>
                          <div className={`font-bold ${gradeColorClass(f.reportCardGrade)}`}>
                            {f.reportCardGrade}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-1 flex justify-center">
                      <ArrowRight className="w-5 h-5 text-slate-400 rotate-90 lg:rotate-0" />
                    </div>

                    <div className="lg:col-span-5 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                      <div className="text-[11px] font-medium text-green-700">
                        Recommended Target (Direct Growth)
                      </div>
                      <div className="text-xs font-semibold text-slate-900">
                        {sw.targetSchemeName || 'Direct Growth Counterpart'}
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 text-[11px] font-mono-tabular">
                        <div>
                          <div className="text-slate-500">Est. TER</div>
                          <div className="font-semibold text-green-700">
                            {sw.targetExpenseRatio !== null
                              ? `${sw.targetExpenseRatio.toFixed(2)}%`
                              : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">3Y CAGR</div>
                          <div className="font-semibold text-slate-900">
                            {sw.targetReturn3Y !== null ? `${sw.targetReturn3Y}%` : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Target Grade</div>
                          <div className="font-bold text-green-700">{sw.targetGrade || 'A+'}</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Cost vs Benefit Breakdown */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500">Annual Fee Saved</div>
                      <div className="font-mono-tabular font-bold text-green-700 mt-0.5">
                        {formatINR(sw.annualCommissionSaved)}/yr
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">10Y Extra Wealth</div>
                      <div className="font-mono-tabular font-bold text-green-700 mt-0.5">
                        +{formatINR(sw.tenYearProjectedExtraWealth)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">
                        Exit Load ({sw.exitLoadRatePct}%)
                      </div>
                      <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                        {formatINR(sw.estimatedExitLoad)}
                      </div>
                      {sw.exitLoadRuleLabel && (
                        <div className="text-[10px] text-slate-500 truncate">
                          {sw.exitLoadRuleLabel}
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Est. Tax ({sw.taxType})</div>
                      <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                        {formatINR(sw.estimatedTax)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Friction Break-Even</div>
                      <div className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                        {sw.breakEvenMonths !== null
                          ? `${sw.breakEvenMonths} ${
                              sw.breakEvenMonths === 1 ? 'month' : 'months'
                            }`
                          : '—'}
                      </div>
                    </div>
                  </div>

                  {sw.fifoBreakdown && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono-tabular">
                      <div>
                        <span className="text-slate-500 block font-sans">FIFO Schedule</span>
                        <span className="font-semibold text-slate-900">
                          {sw.fifoBreakdown.lotCount}{' '}
                          {sw.fifoBreakdown.lotCount === 1 ? 'lot' : 'monthly SIP lots'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block font-sans">0% Exit-Load Eligible</span>
                        <span className="font-semibold text-green-700">
                          {formatINR(sw.fifoBreakdown.exitLoadFreeValue)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block font-sans">LTCG (&gt;1Y) Split</span>
                        <span className="font-semibold text-slate-900">
                          {formatINR(sw.fifoBreakdown.ltcgEligibleValue)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block font-sans">STCG / Locked Split</span>
                        <span className="font-semibold text-amber-700">
                          {formatINR(sw.fifoBreakdown.stcgValue)}
                        </span>
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-slate-600 leading-relaxed">{sw.rationale}</p>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
