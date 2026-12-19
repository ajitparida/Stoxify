import type {
  AnalyzedMutualFund,
  HorizonProjection,
  MfAiSwitchAdviceResponse,
  MutualFundSummaryMetrics,
} from '../../src/types/market.ts';

const formatRupees = (v: number): string => `₹${Math.round(v).toLocaleString('en-IN')}`;

function clampMfNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getCategoryLongTermBaseCagr(category: string): {
  baseCagr: number;
  min1Y: number;
  max1Y: number;
  minLong: number;
  maxLong: number;
} {
  const lower = (category || '').toLowerCase();
  if (/liquid|overnight|money market/i.test(lower)) {
    return { baseCagr: 6.5, min1Y: 4.5, max1Y: 8.5, minLong: 5.5, maxLong: 7.5 };
  }
  if (/debt|gilt|bond|corporate|banking & psu|short duration|dynamic bond/i.test(lower)) {
    return { baseCagr: 7.4, min1Y: 3.5, max1Y: 11.5, minLong: 6.0, maxLong: 9.0 };
  }
  if (/hybrid|balanced|equity savings|multi asset|arbitrage/i.test(lower)) {
    return { baseCagr: 10.5, min1Y: -4, max1Y: 18, minLong: 8.0, maxLong: 13.5 };
  }
  if (/small\s*cap/i.test(lower)) {
    return { baseCagr: 14.8, min1Y: -15, max1Y: 32, minLong: 9.5, maxLong: 18.5 };
  }
  if (/mid\s*cap/i.test(lower)) {
    return { baseCagr: 13.8, min1Y: -12, max1Y: 28, minLong: 9.0, maxLong: 17.5 };
  }
  if (/flexi|multi\s*cap|large\s*&|elss|focused/i.test(lower)) {
    return { baseCagr: 12.6, min1Y: -10, max1Y: 25, minLong: 8.5, maxLong: 16.5 };
  }
  return { baseCagr: 11.8, min1Y: -10, max1Y: 24, minLong: 8.0, maxLong: 15.5 };
}

export function buildMfHorizonProjection(
  f: AnalyzedMutualFund,
  aiHint?: { p6m?: number; p1y?: number; cagr5y?: number; cagr10y?: number }
): HorizonProjection {
  const val = Math.max(1, f.currentValue);
  const bounds = getCategoryLongTermBaseCagr(f.holding.category);

  const histAnchor =
    f.return5Y !== null && f.return3Y !== null
      ? f.return5Y * 0.5 + f.return3Y * 0.5
      : f.return3Y !== null
      ? f.return3Y
      : f.return1Y !== null
      ? f.return1Y * 0.6 + bounds.baseCagr * 0.4
      : bounds.baseCagr;

  const alphaEdge = f.alpha3Y !== null ? clampMfNum(f.alpha3Y * 0.25, -2.5, 2.5) : 0;
  const terDrag = clampMfNum(f.estExpenseRatio - 0.65, 0, 1.5);

  const base1Y = clampMfNum(
    bounds.baseCagr * 0.6 + (f.return1Y ?? bounds.baseCagr) * 0.4 + alphaEdge - terDrag,
    bounds.min1Y,
    bounds.max1Y
  );
  const base6M = clampMfNum(base1Y * 0.48, bounds.min1Y * 0.55, bounds.max1Y * 0.55);
  const base5Y = clampMfNum(
    bounds.baseCagr * 0.65 + histAnchor * 0.35 + alphaEdge * 0.6 - terDrag,
    bounds.minLong,
    bounds.maxLong
  );
  const base10Y = clampMfNum(
    bounds.baseCagr * 0.78 + base5Y * 0.22 - terDrag * 0.85,
    bounds.minLong,
    bounds.maxLong - 0.5
  );

  const r6m =
    typeof aiHint?.p6m === 'number' && Number.isFinite(aiHint.p6m)
      ? clampMfNum(aiHint.p6m * 0.5 + base6M * 0.5, bounds.min1Y * 0.6, bounds.max1Y * 0.6)
      : base6M;
  const r1y =
    typeof aiHint?.p1y === 'number' && Number.isFinite(aiHint.p1y)
      ? clampMfNum(aiHint.p1y * 0.5 + base1Y * 0.5, bounds.min1Y, bounds.max1Y)
      : base1Y;
  const c5y =
    typeof aiHint?.cagr5y === 'number' && Number.isFinite(aiHint.cagr5y)
      ? clampMfNum(aiHint.cagr5y * 0.5 + base5Y * 0.5, bounds.minLong, bounds.maxLong)
      : base5Y;
  const c10y =
    typeof aiHint?.cagr10y === 'number' && Number.isFinite(aiHint.cagr10y)
      ? clampMfNum(aiHint.cagr10y * 0.5 + base10Y * 0.5, bounds.minLong, bounds.maxLong - 0.5)
      : base10Y;

  const hasSwitchGain = f.switchSuggestion.action !== 'HOLD';
  const extraAnnualPct = hasSwitchGain
    ? clampMfNum(
        (f.switchSuggestion.annualCommissionSaved / val) * 100 +
          (f.switchSuggestion.action === 'SWITCH_PEER' ? 1.1 : 0.15),
        0.3,
        2.5
      )
    : 0;
  const immediateFriction = hasSwitchGain
    ? (f.switchSuggestion.estimatedExitLoad || 0) + (f.switchSuggestion.estimatedTax || 0)
    : 0;

  const optNetBase = Math.max(0, val - immediateFriction);
  const opt6m = hasSwitchGain
    ? optNetBase * (1 + (r6m + extraAnnualPct * 0.5) / 100)
    : val * (1 + r6m / 100);
  const opt1y = hasSwitchGain
    ? optNetBase * (1 + (r1y + extraAnnualPct) / 100)
    : val * (1 + r1y / 100);
  const opt5y = hasSwitchGain
    ? optNetBase * Math.pow(1 + (c5y + extraAnnualPct) / 100, 5)
    : val * Math.pow(1 + c5y / 100, 5);
  const opt10y = hasSwitchGain
    ? optNetBase * Math.pow(1 + (c10y + extraAnnualPct) / 100, 10)
    : val * Math.pow(1 + c10y / 100, 10);

  return {
    return6MPercent: Number(r6m.toFixed(1)),
    value6M: Math.round(val * (1 + r6m / 100)),
    return1YPercent: Number(r1y.toFixed(1)),
    value1Y: Math.round(val * (1 + r1y / 100)),
    cagr5YPercent: Number(c5y.toFixed(1)),
    value5Y: Math.round(val * Math.pow(1 + c5y / 100, 5)),
    cagr10YPercent: Number(c10y.toFixed(1)),
    value10Y: Math.round(val * Math.pow(1 + c10y / 100, 10)),
    optimizedValue6M: Math.round(opt6m),
    optimizedValue1Y: Math.round(opt1y),
    optimizedValue5Y: Math.round(opt5y),
    optimizedValue10Y: Math.round(opt10y),
    basisNote: `Mean-reverted ${f.holding.category} trajectory net of ${f.estExpenseRatio.toFixed(2)}% TER.`,
  };
}

export function aggregateMfPortfolioProjection(
  funds: AnalyzedMutualFund[],
  recProjectionsByCode: Map<string, HorizonProjection>
): HorizonProjection | undefined {
  let baseVal = 0;
  let v6m = 0;
  let v1y = 0;
  let v5y = 0;
  let v10y = 0;
  let o6m = 0;
  let o1y = 0;
  let o5y = 0;
  let o10y = 0;

  for (const f of funds) {
    const p = recProjectionsByCode.get(f.holding.schemeCode) || buildMfHorizonProjection(f);
    baseVal += Math.max(0, f.currentValue);
    v6m += p.value6M;
    v1y += p.value1Y;
    v5y += p.value5Y;
    v10y += p.value10Y;
    o6m += p.optimizedValue6M ?? p.value6M;
    o1y += p.optimizedValue1Y ?? p.value1Y;
    o5y += p.optimizedValue5Y ?? p.value5Y;
    o10y += p.optimizedValue10Y ?? p.value10Y;
  }

  if (baseVal <= 0) return undefined;

  return {
    return6MPercent: Number((((v6m - baseVal) / baseVal) * 100).toFixed(1)),
    value6M: Math.round(v6m),
    return1YPercent: Number((((v1y - baseVal) / baseVal) * 100).toFixed(1)),
    value1Y: Math.round(v1y),
    cagr5YPercent: Number(((Math.pow(v5y / baseVal, 1 / 5) - 1) * 100).toFixed(1)),
    value5Y: Math.round(v5y),
    cagr10YPercent: Number(((Math.pow(v10y / baseVal, 1 / 10) - 1) * 100).toFixed(1)),
    value10Y: Math.round(v10y),
    optimizedValue6M: Math.round(o6m),
    optimizedValue1Y: Math.round(o1y),
    optimizedValue5Y: Math.round(o5y),
    optimizedValue10Y: Math.round(o10y),
    basisNote:
      'Compounded portfolio projection comparing current path vs. post-switch Direct/Peer optimization (net of TER & Year-1 switch tax/exit load).',
  };
}

export function buildDeterministicMfRecommendation(f: AnalyzedMutualFund) {
  const sw = f.switchSuggestion;
  const shortName = f.holding.schemeName.split(' - ')[0];
  const targetShort = (sw.targetSchemeName || 'Direct Growth peer').split(' - ')[0];
  const commissionSaved = Math.round(sw.annualCommissionSaved || 0);
  const exitFriction = Math.round((sw.estimatedExitLoad || 0) + (sw.estimatedTax || 0));
  const projection = buildMfHorizonProjection(f);
  const exitLoadDateLabel =
    sw.daysUntilExitLoadFree > 0
      ? new Date(Date.now() + sw.daysUntilExitLoadFree * 86400000).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : 'now';

  if (sw.action === 'SWITCH_TO_DIRECT') {
    const timingClause =
      sw.timingVerdict === 'WAIT_EXIT_LOAD' && sw.daysUntilExitLoadFree > 0
        ? `Wait ${sw.daysUntilExitLoadFree} days until the ${sw.exitLoadRuleLabel || '1Y exit-load'} window clears (${exitLoadDateLabel}), then switch full exit-load-free units to Direct Growth.`
        : `Switch immediately to ${targetShort} (Direct Growth)${
            exitFriction > 0
              ? `; estimated tax + exit friction ~${formatRupees(exitFriction)} pays back via fee savings.`
              : ' with zero exit load.'
          }`;
    return {
      schemeCode: f.holding.schemeCode,
      actionSummary: `Switch ${shortName} from Regular to Direct to save ~${formatRupees(commissionSaved)}/yr`,
      executionSteps: `${timingClause} Stop any active Regular SIPs immediately and restart them in Direct mode.`,
      projection,
    };
  }

  if (sw.action === 'SWITCH_PEER') {
    const alphaStr =
      f.alpha3Y !== null
        ? `${f.alpha3Y >= 0 ? '+' : ''}${f.alpha3Y.toFixed(1)}% 3Y alpha`
        : `Grade ${f.reportCardGrade}`;
    const timingClause =
      sw.timingVerdict === 'WAIT_EXIT_LOAD' && sw.daysUntilExitLoadFree > 0
        ? `Stagger switch after ${sw.daysUntilExitLoadFree} days (${exitLoadDateLabel}) once exit load reaches zero.`
        : `Reallocate within your ₹1.25L annual Equity LTCG exemption toward ${targetShort}.`;
    return {
      schemeCode: f.holding.schemeCode,
      actionSummary: `Upgrade lagging ${shortName} (${alphaStr}) → ${targetShort}`,
      executionSteps: timingClause,
      projection,
    };
  }

  return {
    schemeCode: f.holding.schemeCode,
    actionSummary: `Hold ${shortName} (Grade ${f.reportCardGrade}, ${f.holding.planType} plan)`,
    executionSteps:
      sw.rationale ||
      'Continue existing SIP / allocation; expense ratio and benchmark-adjusted performance remain healthy.',
    projection,
  };
}

export function buildDeterministicMfAdvice(
  funds: AnalyzedMutualFund[],
  summary: MutualFundSummaryMetrics,
  quotaNotice?: string
): MfAiSwitchAdviceResponse {
  const regularFunds = funds.filter((f) => f.holding.planType === 'Regular');
  const sortedActionable = [...funds].sort(
    (a, b) =>
      b.switchSuggestion.annualCommissionSaved - a.switchSuggestion.annualCommissionSaved ||
      (b.switchSuggestion.action !== 'HOLD' ? 1 : 0) -
        (a.switchSuggestion.action !== 'HOLD' ? 1 : 0)
  );

  const topSwitch = sortedActionable.find((f) => f.switchSuggestion.action !== 'HOLD');
  const waitLoadCount = funds.filter(
    (f) => f.switchSuggestion.timingVerdict === 'WAIT_EXIT_LOAD'
  ).length;

  const portfolioVerdict =
    summary.regularPlanCount > 0
      ? `Across ${funds.length} schemes (${formatRupees(summary.totalCurrent)}), ${summary.regularPlanCount} Regular plan(s) leak ${formatRupees(summary.regularCommissionLeak)}/yr in distributor commissions (${formatRupees(summary.tenYearCommissionLeak)} compounded over 10 years), while ${summary.underperformerCount} fund(s) lag category peers.`
      : `Across ${funds.length} Direct-plan schemes (${formatRupees(summary.totalCurrent)}), zero distributor commission leak was detected; ${summary.underperformerCount} fund(s) warrant peer alpha review.`;

  const priorityMove = topSwitch
    ? `Prioritize ${topSwitch.holding.schemeName.split(' - ')[0]} (${
        topSwitch.switchSuggestion.action === 'SWITCH_TO_DIRECT'
          ? `saves ${formatRupees(topSwitch.switchSuggestion.annualCommissionSaved)}/yr`
          : `upgrade to ${(topSwitch.switchSuggestion.targetSchemeName || 'top peer').split(' - ')[0]}`
      }) and pause any ongoing Regular-plan SIP instalments immediately.`
    : regularFunds.length === 0
    ? 'Maintain Direct SIP discipline and rebalance annually to keep equity-debt weights on target.'
    : 'Convert Regular plans to Direct in order of highest annual commission drag.';

  const taxOptimizationNote =
    waitLoadCount > 0
      ? `${waitLoadCount} scheme(s) currently sit inside an exit-load or ELSS lock-in window — harvest your ₹1.25L annual Equity LTCG exemption only on exit-load-free lots first and stagger remaining redemptions past the 1-year date.`
      : 'Use Systematic Transfer / annual LTCG harvesting up to ₹1.25L unrealized Equity gain per financial year to migrate units tax-efficiently.';

  const recommendations = funds.map(buildDeterministicMfRecommendation);
  const projMap = new Map<string, HorizonProjection>();
  for (const rec of recommendations) {
    if (rec.projection) projMap.set(rec.schemeCode, rec.projection);
  }

  return {
    portfolioVerdict,
    priorityMove,
    taxOptimizationNote,
    portfolioProjection: aggregateMfPortfolioProjection(funds, projMap),
    recommendations,
    guardrailWarnings: [],
    generatedAt: new Date().toISOString(),
    analysisSource: 'fallback_engine',
    quotaNotice,
  };
}
