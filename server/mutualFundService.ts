import type {
  AnalyzedMutualFund,
  MutualFundAnalysisResponse,
  MutualFundHoldingRecord,
  MutualFundSummaryMetrics,
} from '../src/types/market.ts';
import { resolveSchemeCostProfile } from './schemeMetadataCatalog.ts';
import {
  fetchBenchmarkSeries,
  fetchMfSchemeSeries,
  isDebtCategory,
  normalizeCategoryLabel,
  searchMutualFunds,
  type BenchmarkSeries,
  type ParsedSchemeSeries,
} from './mutualFunds/mfDataAndBenchmarks.ts';
import {
  buildNavChartSeries,
  computeCagr,
  computeReportCardScores,
  computeRiskMetrics,
  estimatePortfolioXirr,
} from './mutualFunds/mfMetricsAndScoring.ts';
import { evaluateFundSwitchAndFifo } from './mutualFunds/mfFifoAndSwitchEngine.ts';

export {
  fetchMfSchemeSeries,
  normalizeCategoryLabel,
  searchMutualFunds,
  type ParsedSchemeSeries,
};

export async function analyzeMutualFundPortfolio(params: {
  holdings: MutualFundHoldingRecord[];
  taxSlabPct?: number;
  ltcgExemptionRemaining?: number;
}): Promise<MutualFundAnalysisResponse> {
  const { holdings, taxSlabPct = 30, ltcgExemptionRemaining = 125000 } = params;
  if (holdings.length === 0) {
    return {
      funds: [],
      summary: {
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
      },
      analyzedAt: new Date().toISOString(),
    };
  }

  // Preload scheme series in parallel
  const schemeResults = await Promise.all(
    holdings.map(async (h) => ({
      holding: h,
      series: await fetchMfSchemeSeries(h.schemeCode),
    }))
  );

  // Preload category-matched TRI benchmarks in parallel
  const uniqueCategories = Array.from(
    new Set(schemeResults.map((r) => r.series?.category || r.holding.category || 'Flexi Cap'))
  );
  const benchmarkEntries = await Promise.all(
    uniqueCategories.map(async (cat) => [cat, await fetchBenchmarkSeries(cat)] as const)
  );
  const benchmarkByCategory = new Map<string, BenchmarkSeries>(benchmarkEntries);

  // Track LTCG exemption across FIFO lots and funds deterministically
  let remainingLtcgPool = Math.max(0, ltcgExemptionRemaining);

  const analyzedFunds: AnalyzedMutualFund[] = [];

  for (const { holding, series } of schemeResults) {
    const points = series?.points ?? [];
    const latestNav = points.length > 0 ? points[points.length - 1].nav : holding.avgNav;
    const previousNav = points.length > 1 ? points[points.length - 2].nav : latestNav;
    const navDate =
      points.length > 0 ? points[points.length - 1].date : new Date().toISOString().slice(0, 10);
    const dayChangePercent =
      previousNav > 0 ? Number((((latestNav - previousNav) / previousNav) * 100).toFixed(2)) : 0;

    const category = series?.category || holding.category || 'Flexi Cap';
    const planType = series?.planType || holding.planType;
    const isDebt = isDebtCategory(category);
    const benchmark =
      benchmarkByCategory.get(category) ??
      (isDebt
        ? { symbol: 'BOND_68', name: 'CRISIL Short Term / 6.8% TRI Proxy', points: [] }
        : await fetchBenchmarkSeries('Flexi Cap'));

    const costProfile = resolveSchemeCostProfile({
      schemeCode: holding.schemeCode,
      schemeName: series?.schemeName || holding.schemeName,
      category,
      planType,
    });

    const investedValue = Number((holding.units * holding.avgNav).toFixed(2));
    const currentValue = Number((holding.units * latestNav).toFixed(2));
    const unrealizedGain = Number((currentValue - investedValue).toFixed(2));
    const unrealizedGainPercent =
      investedValue > 0 ? Number(((unrealizedGain / investedValue) * 100).toFixed(2)) : 0;

    const estExpenseRatio = costProfile.terPct;
    const annualFeeDrag = Number(((currentValue * estExpenseRatio) / 100).toFixed(2));

    const return1Y = computeCagr(points, 1);
    const return3Y = computeCagr(points, 3);
    const return5Y = computeCagr(points, 5);
    const risk = computeRiskMetrics(points, benchmark.points, isDebt);

    const score = computeReportCardScores({
      alpha3Y: risk.alpha3Y,
      sharpeRatio: risk.sharpeRatio,
      downsideCapture: risk.downsideCapture,
      rollingBeatRate: risk.rollingBeatRate,
      return1Y,
      benchmarkReturn1Y: risk.benchReturn1Y,
      planType,
      isDebt,
    });

    const switchResult = await evaluateFundSwitchAndFifo({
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
      benchReturn3Y: risk.benchReturn3Y,
      reportGrade: score.grade,
      taxSlabPct,
      remainingLtcgPool,
    });
    remainingLtcgPool = switchResult.remainingLtcgPool;

    analyzedFunds.push({
      holding: {
        ...holding,
        schemeName: series?.schemeName || holding.schemeName,
        fundHouse: series?.fundHouse || holding.fundHouse,
        category,
        planType,
      },
      latestNav,
      previousNav,
      navDate,
      hasLiveNav: points.length > 0,
      dayChangePercent,
      investedValue,
      currentValue,
      unrealizedGain,
      unrealizedGainPercent,
      estExpenseRatio,
      terSource: costProfile.terSource,
      annualFeeDrag,
      benchmarkName: benchmark.name,
      return1Y,
      return3Y,
      return5Y,
      benchmarkReturn1Y: risk.benchReturn1Y,
      benchmarkReturn3Y: risk.benchReturn3Y,
      benchmarkReturn5Y: risk.benchReturn5Y,
      alpha3Y: risk.alpha3Y,
      beta: risk.beta,
      sharpeRatio: risk.sharpeRatio,
      maxDrawdown: risk.maxDrawdown,
      downsideCapture: risk.downsideCapture,
      rollingBeatRate: risk.rollingBeatRate,
      consistencyScore: score.consistencyScore,
      downsideProtectionScore: score.downsideProtectionScore,
      reportCardGrade: score.grade,
      navHistory: buildNavChartSeries(points, benchmark.points),
      switchSuggestion: switchResult.switchSuggestion,
    });
  }

  const totalInvested = Number(
    analyzedFunds.reduce((s, f) => s + f.investedValue, 0).toFixed(2)
  );
  const totalCurrent = Number(
    analyzedFunds.reduce((s, f) => s + f.currentValue, 0).toFixed(2)
  );
  const totalGain = Number((totalCurrent - totalInvested).toFixed(2));
  const totalGainPercent =
    totalInvested > 0 ? Number(((totalGain / totalInvested) * 100).toFixed(2)) : 0;
  const totalAnnualFeeDrag = Number(
    analyzedFunds.reduce((s, f) => s + f.annualFeeDrag, 0).toFixed(2)
  );
  const regularCommissionLeak = Number(
    analyzedFunds
      .filter((f) => f.holding.planType === 'Regular')
      .reduce((s, f) => s + f.switchSuggestion.annualCommissionSaved, 0)
      .toFixed(2)
  );
  const tenYearCommissionLeak = Number(
    analyzedFunds
      .reduce((s, f) => s + f.switchSuggestion.tenYearProjectedExtraWealth, 0)
      .toFixed(0)
  );

  const summary: MutualFundSummaryMetrics = {
    totalInvested,
    totalCurrent,
    totalGain,
    totalGainPercent,
    estXirr: estimatePortfolioXirr(
      analyzedFunds.map((f) => ({
        investedValue: f.investedValue,
        currentValue: f.currentValue,
        purchaseDate: f.holding.purchaseDate,
      }))
    ),
    totalAnnualFeeDrag,
    regularCommissionLeak,
    tenYearCommissionLeak,
    switchCount: analyzedFunds.filter((f) => f.switchSuggestion.action !== 'HOLD').length,
    regularPlanCount: analyzedFunds.filter((f) => f.holding.planType === 'Regular').length,
    underperformerCount: analyzedFunds.filter(
      (f) => f.switchSuggestion.action === 'SWITCH_PEER'
    ).length,
  };

  return {
    funds: analyzedFunds,
    summary,
    analyzedAt: new Date().toISOString(),
  };
}
