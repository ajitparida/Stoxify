import type {
  MfFifoBreakdown,
  MfPlanType,
  MfReportGrade,
  MfSwitchAction,
  MfSwitchSuggestion,
  MfTimingVerdict,
  MutualFundHoldingRecord,
} from '../../src/types/market.ts';
import {
  evaluateTieredExitLoadPct,
  resolveSchemeCostProfile,
  type SchemeCostProfile,
} from '../schemeMetadataCatalog.ts';
import {
  CATEGORY_PEERS,
  fetchMfSchemeSeries,
  findDirectTwinScheme,
  type BenchmarkSeries,
  type ParsedSchemeSeries,
} from './mfDataAndBenchmarks.ts';
import { computeCagr, findPointAtOrBefore } from './mfMetricsAndScoring.ts';

interface FifoLot {
  date: string;
  units: number;
  costBasis: number;
  currentVal: number;
  holdingDays: number;
}

function formatSimpleInr(val: number): string {
  return `₹${Math.round(val).toLocaleString('en-IN')}`;
}

export function buildFifoLots(
  holding: MutualFundHoldingRecord,
  schemePoints: Array<{ date: string; timestamp: number; nav: number }>,
  latestNav: number
): { lots: FifoLot[]; isSipReconstructed: boolean } {
  const nowMs = Date.now();
  const parsedStart = Date.parse(holding.purchaseDate || '');
  const fallbackStart = new Date(nowMs - 400 * 86400000);
  const startDate = Number.isFinite(parsedStart) ? new Date(parsedStart) : fallbackStart;

  const isSipActive = Boolean(holding.isSip && (holding.monthlySipAmount ?? 0) > 0);
  const totalCost = holding.units * holding.avgNav;

  if (!isSipActive) {
    const holdingDays = Math.max(1, Math.floor((nowMs - startDate.getTime()) / 86400000));
    const dateStr = startDate.toISOString().slice(0, 10);
    return {
      isSipReconstructed: false,
      lots: [
        {
          date: dateStr,
          units: holding.units,
          costBasis: totalCost,
          currentVal: holding.units * latestNav,
          holdingDays,
        },
      ],
    };
  }

  // Reconstruct monthly SIP installments in FIFO order from purchaseDate up to today (capped at 120 months)
  const monthlyDates: Date[] = [];
  const cursor = new Date(
    Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate())
  );
  const todayCutoff = new Date(nowMs);
  while (cursor <= todayCutoff && monthlyDates.length < 120) {
    monthlyDates.push(new Date(cursor.getTime()));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  if (monthlyDates.length <= 1) {
    const holdingDays = Math.max(1, Math.floor((nowMs - startDate.getTime()) / 86400000));
    return {
      isSipReconstructed: false,
      lots: [
        {
          date: startDate.toISOString().slice(0, 10),
          units: holding.units,
          costBasis: totalCost,
          currentVal: holding.units * latestNav,
          holdingDays,
        },
      ],
    };
  }

  const sipAmt = Number(holding.monthlySipAmount) || 5000;
  const rawLots = monthlyDates.map((d) => {
    const ts = d.getTime();
    const navAtLot = findPointAtOrBefore(schemePoints, ts) || holding.avgNav || latestNav;
    const rawUnits = navAtLot > 0 ? sipAmt / navAtLot : 0;
    return {
      date: d.toISOString().slice(0, 10),
      holdingDays: Math.max(1, Math.floor((nowMs - ts) / 86400000)),
      rawUnits,
    };
  });

  const sumRawUnits = rawLots.reduce((s, l) => s + l.rawUnits, 0);
  const scaleFactor = sumRawUnits > 0 ? holding.units / sumRawUnits : 1;

  const lots: FifoLot[] = rawLots.map((l) => {
    const scaledUnits = Number((l.rawUnits * scaleFactor).toFixed(4));
    const unitShare = holding.units > 0 ? scaledUnits / holding.units : 1 / rawLots.length;
    return {
      date: l.date,
      units: scaledUnits,
      costBasis: totalCost * unitShare,
      currentVal: scaledUnits * latestNav,
      holdingDays: l.holdingDays,
    };
  });

  return { lots, isSipReconstructed: true };
}

export async function evaluateFundSwitchAndFifo(params: {
  holding: MutualFundHoldingRecord;
  series: ParsedSchemeSeries | null;
  points: Array<{ date: string; timestamp: number; nav: number }>;
  latestNav: number;
  category: string;
  planType: MfPlanType;
  isDebt: boolean;
  benchmark: BenchmarkSeries;
  costProfile: SchemeCostProfile;
  currentValue: number;
  unrealizedGain: number;
  estExpenseRatio: number;
  return1Y: number | null;
  return3Y: number | null;
  benchReturn3Y: number | null;
  reportGrade: MfReportGrade;
  taxSlabPct: number;
  remainingLtcgPool: number;
}): Promise<{
  switchSuggestion: MfSwitchSuggestion;
  remainingLtcgPool: number;
}> {
  const {
    holding,
    series,
    points,
    latestNav,
    category,
    planType,
    isDebt,
    benchmark,
    costProfile,
    currentValue,
    unrealizedGain,
    estExpenseRatio,
    return1Y,
    return3Y,
    benchReturn3Y,
    reportGrade,
    taxSlabPct,
  } = params;
  let remainingLtcgPool = params.remainingLtcgPool;

  // Determine Switch Suggestion (Direct Twin vs Category Peer vs Hold)
  let action: MfSwitchAction = 'HOLD';
  let targetSeries: ParsedSchemeSeries | null = null;
  let targetReturn1Y: number | null = null;
  let targetReturn3Y: number | null = null;
  let targetExpenseRatio: number | null = null;
  let targetGrade: MfReportGrade | null = null;

  const directTwin = planType === 'Regular' && series ? await findDirectTwinScheme(series) : null;

  const peerList = CATEGORY_PEERS[category] || CATEGORY_PEERS['Flexi Cap'];
  const bestPeerCandidate = peerList.find((p) => p.schemeCode !== holding.schemeCode);
  const peerSeries = bestPeerCandidate
    ? await fetchMfSchemeSeries(bestPeerCandidate.schemeCode)
    : null;

  const peer3Y = peerSeries ? computeCagr(peerSeries.points, 3) : null;
  const peer1Y = peerSeries ? computeCagr(peerSeries.points, 1) : null;

  const isLagging =
    (return3Y !== null && benchReturn3Y !== null && !isDebt && return3Y < benchReturn3Y - 1.75) ||
    (return3Y !== null && peer3Y !== null && peer3Y - return3Y >= 2.2) ||
    reportGrade === 'C' ||
    reportGrade === 'D';

  if (isLagging && peerSeries) {
    action = 'SWITCH_PEER';
    targetSeries = peerSeries;
    targetReturn1Y = peer1Y;
    targetReturn3Y = peer3Y;
    targetExpenseRatio = resolveSchemeCostProfile({
      schemeCode: peerSeries.schemeCode,
      schemeName: peerSeries.schemeName,
      category: peerSeries.category,
      planType: 'Direct',
    }).terPct;
    targetGrade = 'A+';
  } else if (planType === 'Regular') {
    action = 'SWITCH_TO_DIRECT';
    if (directTwin) {
      targetSeries = directTwin;
      targetReturn1Y = computeCagr(directTwin.points, 1);
      targetReturn3Y = computeCagr(directTwin.points, 3);
      targetExpenseRatio = resolveSchemeCostProfile({
        schemeCode: directTwin.schemeCode,
        schemeName: directTwin.schemeName,
        category: directTwin.category,
        planType: 'Direct',
      }).terPct;
      targetGrade = reportGrade === 'B' ? 'A' : 'A+';
    } else {
      targetExpenseRatio = resolveSchemeCostProfile({
        schemeCode: holding.schemeCode,
        schemeName: series?.schemeName || holding.schemeName,
        category,
        planType: 'Direct',
      }).terPct;
      targetReturn1Y =
        return1Y !== null
          ? Number((return1Y + (estExpenseRatio - targetExpenseRatio)).toFixed(2))
          : null;
      targetReturn3Y =
        return3Y !== null
          ? Number((return3Y + (estExpenseRatio - targetExpenseRatio)).toFixed(2))
          : null;
      targetGrade = reportGrade === 'B' ? 'A' : 'A+';
    }
  }

  // Multi-lot SIP FIFO Exit Load & Capital Gains Tax evaluation
  const { lots, isSipReconstructed } = buildFifoLots(holding, points, latestNav);
  const oldestHoldingDays = lots[0]?.holdingDays ?? 400;
  const newestHoldingDays = lots[lots.length - 1]?.holdingDays ?? oldestHoldingDays;

  let totalExitLoad = 0;
  let totalTax = 0;
  let exitLoadFreeUnits = 0;
  let exitLoadFreeValue = 0;
  let ltcgEligibleUnits = 0;
  let ltcgEligibleValue = 0;
  let stcgUnits = 0;
  let stcgValue = 0;
  let exitLoadTaxedUnits = 0;
  let exitLoadTaxedValue = 0;

  for (const lot of lots) {
    const lotExitLoadPct = evaluateTieredExitLoadPct(costProfile.exitLoadTiers, lot.holdingDays);
    const isElssLocked = costProfile.isElssLockIn && lot.holdingDays < 1095;
    const lotHasExitRestriction = lotExitLoadPct > 0 || isElssLocked;

    if (lotHasExitRestriction) {
      exitLoadTaxedUnits += lot.units;
      exitLoadTaxedValue += lot.currentVal;
    } else {
      exitLoadFreeUnits += lot.units;
      exitLoadFreeValue += lot.currentVal;
    }

    if (action !== 'HOLD') {
      totalExitLoad += (lot.currentVal * lotExitLoadPct) / 100;
    }

    const lotGain = lot.currentVal - lot.costBasis;
    if (isDebt) {
      if (lotGain > 0 && action !== 'HOLD') {
        totalTax += (lotGain * taxSlabPct) / 100;
      }
      stcgUnits += lot.units;
      stcgValue += lot.currentVal;
    } else if (lot.holdingDays > 365) {
      ltcgEligibleUnits += lot.units;
      ltcgEligibleValue += lot.currentVal;
      if (lotGain > 0 && action !== 'HOLD') {
        const taxableGain = Math.max(0, lotGain - remainingLtcgPool);
        remainingLtcgPool = Math.max(0, remainingLtcgPool - lotGain);
        totalTax += taxableGain * 0.125;
      }
    } else {
      stcgUnits += lot.units;
      stcgValue += lot.currentVal;
      if (lotGain > 0 && action !== 'HOLD') {
        totalTax += lotGain * 0.2;
      }
    }
  }

  const estimatedExitLoad = Number(totalExitLoad.toFixed(2));
  const estimatedTax = Number(totalTax.toFixed(2));
  const effectiveExitLoadPct =
    currentValue > 0 && estimatedExitLoad > 0
      ? Number(((estimatedExitLoad / currentValue) * 100).toFixed(2))
      : 0;

  const exitLoadWindowDays = costProfile.exitLoadWindowDays;
  const daysUntilExitLoadFree =
    exitLoadWindowDays > 0 ? Math.max(0, exitLoadWindowDays - newestHoldingDays) : 0;

  let taxType: 'STCG' | 'LTCG' | 'SLAB' | 'NO_GAIN' = 'NO_GAIN';
  if (action !== 'HOLD' && unrealizedGain > 0) {
    if (isDebt) taxType = 'SLAB';
    else if (ltcgEligibleUnits > 0 && stcgUnits > 0) taxType = 'STCG';
    else if (ltcgEligibleUnits > 0) taxType = 'LTCG';
    else taxType = 'STCG';
  }

  const fifoBreakdown: MfFifoBreakdown = {
    lotCount: lots.length,
    isSipReconstructed,
    exitLoadFreeUnits: Number(exitLoadFreeUnits.toFixed(2)),
    exitLoadFreeValue: Number(exitLoadFreeValue.toFixed(0)),
    ltcgEligibleUnits: Number(ltcgEligibleUnits.toFixed(2)),
    ltcgEligibleValue: Number(ltcgEligibleValue.toFixed(0)),
    stcgUnits: Number(stcgUnits.toFixed(2)),
    stcgValue: Number(stcgValue.toFixed(0)),
    exitLoadTaxedUnits: Number(exitLoadTaxedUnits.toFixed(2)),
    exitLoadTaxedValue: Number(exitLoadTaxedValue.toFixed(0)),
    oldestLotDate: lots[0]?.date || holding.purchaseDate,
    newestLotDate: lots[lots.length - 1]?.date || holding.purchaseDate,
  };

  const effectiveTargetTer = targetExpenseRatio ?? estExpenseRatio;
  const terSavedPct = Math.max(0, estExpenseRatio - effectiveTargetTer);
  const annualCommissionSaved =
    action === 'HOLD' ? 0 : Number(((currentValue * terSavedPct) / 100).toFixed(2));

  const rawPerformanceGap =
    action === 'SWITCH_PEER' && targetReturn3Y !== null && return3Y !== null
      ? Math.max(0, Math.min(4.0, (targetReturn3Y - return3Y) * 0.6))
      : 0;
  const totalAnnualBenefitPct = terSavedPct + rawPerformanceGap;
  const annualBenefitRupees = (currentValue * totalAnnualBenefitPct) / 100;

  const baseCompounded = currentValue * Math.pow(1.12, 10);
  const targetCompounded = currentValue * Math.pow(1.12 + totalAnnualBenefitPct / 100, 10);
  const tenYearProjectedExtraWealth =
    action === 'HOLD' ? 0 : Number(Math.max(0, targetCompounded - baseCompounded).toFixed(0));

  const totalFriction = estimatedExitLoad + estimatedTax;
  const netFirstYearBenefit = Number((annualBenefitRupees - totalFriction).toFixed(2));
  const breakEvenMonths =
    annualBenefitRupees > 0 && totalFriction > 0
      ? Math.min(120, Math.ceil((totalFriction / annualBenefitRupees) * 12))
      : totalFriction === 0 && action !== 'HOLD'
      ? 1
      : null;

  let timingVerdict: MfTimingVerdict = 'HOLD_STEADY';
  if (action !== 'HOLD') {
    if (costProfile.isElssLockIn && exitLoadFreeValue < currentValue * 0.1) {
      timingVerdict = 'WAIT_EXIT_LOAD';
    } else if (
      exitLoadTaxedValue > currentValue * 0.65 &&
      daysUntilExitLoadFree > 0 &&
      daysUntilExitLoadFree <= 180
    ) {
      timingVerdict = 'WAIT_EXIT_LOAD';
    } else if (stcgValue > ltcgEligibleValue && !isDebt && action === 'SWITCH_TO_DIRECT') {
      timingVerdict = 'STAGGER_FOR_LTCG';
    } else {
      timingVerdict = 'SWITCH_NOW';
    }
  }

  const fifoLotNote =
    isSipReconstructed && lots.length > 1
      ? ` FIFO (${lots.length} monthly SIP lots): ${formatSimpleInr(exitLoadFreeValue)} is 0% exit-load eligible now${
          exitLoadTaxedValue > 0
            ? ` and ${formatSimpleInr(exitLoadTaxedValue)} remains within exit-load/lock-in window`
            : ''
        }.`
      : '';

  let rationale = `Outperforming ${benchmark.name} with strong risk-adjusted consistency.`;
  if (action === 'SWITCH_TO_DIRECT') {
    rationale = `Regular plan TER (${estExpenseRatio.toFixed(2)}%, ${costProfile.terSource}) vs Direct Growth (${effectiveTargetTer.toFixed(2)}%) drains ${formatSimpleInr(annualCommissionSaved)}/yr.${fifoLotNote}${
      timingVerdict === 'WAIT_EXIT_LOAD'
        ? ` Wait for ${costProfile.exitLoadRuleLabel} expiry (pause Regular SIP now and start Direct SIP immediately).`
        : timingVerdict === 'STAGGER_FOR_LTCG'
        ? ` Switch the LTCG-eligible portion now and stagger remaining STCG lots as they cross 365 days.`
        : ' Execute Direct switch now to stop ongoing distributor commission drag.'
    }`;
  } else if (action === 'SWITCH_PEER') {
    const peerName = targetSeries?.schemeName || bestPeerCandidate?.label || 'category leader';
    rationale = `Trailing ${benchmark.name} / peer (${return3Y !== null ? `${return3Y}%` : 'N/A'} 3Y CAGR vs ${targetReturn3Y !== null ? `${targetReturn3Y}%` : 'peer'} in ${peerName}).${
      planType === 'Regular' ? ' Also incurs Regular plan distributor fees.' : ''
    }${fifoLotNote}${
      costProfile.isElssLockIn && exitLoadFreeValue < currentValue
        ? ` Switch only unlocked ELSS units (>3Y) first; stop fresh ELSS SIPs into this scheme.`
        : ''
    }`;
  }

  const targetName =
    action === 'SWITCH_TO_DIRECT'
      ? targetSeries?.schemeName || holding.schemeName.replace(/Regular/gi, 'Direct')
      : action === 'SWITCH_PEER'
      ? targetSeries?.schemeName || bestPeerCandidate?.label || null
      : null;

  const switchSuggestion: MfSwitchSuggestion = {
    action,
    timingVerdict,
    targetSchemeCode:
      action === 'HOLD'
        ? null
        : targetSeries?.schemeCode ||
          (action === 'SWITCH_PEER' ? bestPeerCandidate?.schemeCode || null : null),
    targetSchemeName: targetName,
    targetCategory: action === 'HOLD' ? null : targetSeries?.category || category,
    targetExpenseRatio: action === 'HOLD' ? null : targetExpenseRatio,
    targetReturn1Y,
    targetReturn3Y,
    targetGrade,
    annualCommissionSaved,
    tenYearProjectedExtraWealth,
    holdingDays: oldestHoldingDays,
    exitLoadWindowDays,
    exitLoadRatePct: effectiveExitLoadPct,
    exitLoadRuleLabel: costProfile.exitLoadRuleLabel,
    daysUntilExitLoadFree,
    estimatedExitLoad,
    taxCategory: isDebt ? 'DEBT' : 'EQUITY',
    taxType,
    estimatedTax,
    netFirstYearBenefit,
    breakEvenMonths,
    fifoBreakdown,
    rationale,
  };

  return { switchSuggestion, remainingLtcgPool };
}
