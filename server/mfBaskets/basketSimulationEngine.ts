import type {
  ComputedMfSipBasket,
  MfBasketGrowthPoint,
  MfBasketHorizonMetric,
  MfBasketRebalanceMode,
  MfBasketSleeveConfig,
  MfBasketSleeveKey,
  MfBasketTemplateId,
  MfMarketRegime,
  MfMarketRegimeSnapshot,
} from '../../src/types/market.ts';
import type { ParsedSchemeSeries } from '../mutualFundService.ts';
import { resolveSchemeCostProfile } from '../schemeMetadataCatalog.ts';
import {
  classifyRegimeAtIndex,
  findPointAtOrBefore,
  type DailyPoint,
} from './basketCatalogAndRegime.ts';

export interface SimSleeveInput {
  idKey: string;
  assetClass: 'Equity' | 'Gold' | 'Debt';
  baseWeightPct: number;
  series: ParsedSchemeSeries;
}

export interface BasketSleeveMeta {
  idKey: string;
  sleeveKey: MfBasketSleeveKey;
  label: string;
  assetClass: 'Equity' | 'Gold' | 'Debt';
  schemeCode: string;
  fallbackName: string;
  fallbackHouse: string;
  fallbackCategory: string;
  color: string;
  series: ParsedSchemeSeries;
}

function solveXirr(cashflows: Array<{ timestamp: number; amount: number }>): number | null {
  if (cashflows.length < 2) return null;
  const t0 = cashflows[0].timestamp;
  const years = cashflows.map((c) => (c.timestamp - t0) / (365.25 * 86400000));
  if (years[years.length - 1] < 0.2) return null;

  const npv = (rate: number) => {
    let sum = 0;
    for (let i = 0; i < cashflows.length; i++) {
      const denom = Math.pow(1 + rate, years[i]);
      if (!Number.isFinite(denom) || denom <= 0) return Number.NaN;
      sum += cashflows[i].amount / denom;
    }
    return sum;
  };

  const dNpv = (rate: number) => {
    let sum = 0;
    for (let i = 0; i < cashflows.length; i++) {
      if (years[i] === 0) continue;
      const denom = Math.pow(1 + rate, years[i] + 1);
      if (!Number.isFinite(denom) || denom <= 0) return Number.NaN;
      sum -= (years[i] * cashflows[i].amount) / denom;
    }
    return sum;
  };

  let guess = 0.12;
  for (let iter = 0; iter < 60; iter++) {
    const f = npv(guess);
    const df = dNpv(guess);
    if (!Number.isFinite(f) || !Number.isFinite(df) || Math.abs(df) < 1e-10) break;
    const next = guess - f / df;
    if (!Number.isFinite(next) || next <= -0.95 || next > 5) break;
    if (Math.abs(next - guess) < 1e-6) {
      return Number((next * 100).toFixed(2));
    }
    guess = next;
  }

  // Fallback bisection bracket [-0.8, 2.5]
  let lo = -0.8;
  let hi = 2.5;
  let fLo = npv(lo);
  let fHi = npv(hi);
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0) return null;
  for (let iter = 0; iter < 60; iter++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (!Number.isFinite(fMid)) return null;
    if (Math.abs(fMid) < 1e-4) return Number((mid * 100).toFixed(2));
    if (fLo * fMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return Number((((lo + hi) / 2) * 100).toFixed(2));
}

function trailingNavCagr(series: ParsedSchemeSeries | null, yearsBack: number): number | null {
  if (!series || series.points.length < 30) return null;
  const latest = series.points[series.points.length - 1];
  const targetTs = latest.timestamp - yearsBack * 365.25 * 86400000;
  const earlier = findPointAtOrBefore(series.points, targetTs);
  if (!earlier || earlier.point.nav <= 0) return null;
  const actualYears = (latest.timestamp - earlier.point.timestamp) / (365.25 * 86400000);
  if (actualYears < yearsBack * 0.85) return null;
  const ratio = latest.nav / earlier.point.nav;
  if (ratio <= 0) return null;
  return Number(((Math.pow(ratio, 1 / actualYears) - 1) * 100).toFixed(2));
}

function buildMonthlyDates(startTs: number, endTs: number): number[] {
  const dates: number[] = [];
  const startD = new Date(startTs);
  let y = startD.getUTCFullYear();
  let m = startD.getUTCMonth();
  let cur = Date.UTC(y, m, startD.getUTCDate());
  while (cur < endTs - 10 * 86400000) {
    dates.push(cur);
    m += 1;
    if (m >= 12) {
      m = 0;
      y += 1;
    }
    cur = Date.UTC(y, m, Math.min(startD.getUTCDate(), 28));
  }
  dates.push(endTs);
  return dates;
}

export function resolveDynamicCustomWeights(
  sleeves: SimSleeveInput[],
  regime: MfMarketRegime,
  rebalanceMode: MfBasketRebalanceMode
): Record<string, number> {
  const baseMap: Record<string, number> = {};
  const totalBase = sleeves.reduce((s, x) => s + Math.max(0, x.baseWeightPct), 0) || 100;
  for (const s of sleeves) {
    baseMap[s.idKey] = (Math.max(0, s.baseWeightPct) / totalBase) * 100;
  }
  if (rebalanceMode === 'STATIC' || regime === 'BULL') {
    return baseMap;
  }

  const eqKeys = sleeves.filter((s) => s.assetClass === 'Equity').map((s) => s.idKey);
  const defKeys = sleeves.filter((s) => s.assetClass !== 'Equity').map((s) => s.idKey);
  if (eqKeys.length === 0 || defKeys.length === 0) {
    return baseMap;
  }

  const eqTotal = eqKeys.reduce((sum, k) => sum + baseMap[k], 0);
  const defTotal = defKeys.reduce((sum, k) => sum + baseMap[k], 0);
  const trimFraction = regime === 'DEFENSIVE' ? 0.3 : 0.15;
  const shiftedAmount = eqTotal * trimFraction;

  const adjusted: Record<string, number> = { ...baseMap };
  for (const k of eqKeys) {
    adjusted[k] = Number((baseMap[k] * (1 - trimFraction)).toFixed(2));
  }
  for (const k of defKeys) {
    const share = defTotal > 0 ? baseMap[k] / defTotal : 1 / defKeys.length;
    adjusted[k] = Number((baseMap[k] + shiftedAmount * share).toFixed(2));
  }
  return adjusted;
}

function summarizeRegimeMatrix(
  sleeves: SimSleeveInput[],
  weightResolver: (regime: MfMarketRegime) => Record<string, number>
): Record<MfMarketRegime, { equityPct: number; goldPct: number; debtPct: number }> {
  const regimes: MfMarketRegime[] = ['BULL', 'SIDEWAYS', 'DEFENSIVE'];
  const out = {} as Record<MfMarketRegime, { equityPct: number; goldPct: number; debtPct: number }>;
  for (const r of regimes) {
    const w = weightResolver(r);
    let eq = 0;
    let gold = 0;
    let debt = 0;
    for (const s of sleeves) {
      const pct = w[s.idKey] ?? 0;
      if (s.assetClass === 'Equity') eq += pct;
      else if (s.assetClass === 'Gold') gold += pct;
      else debt += pct;
    }
    out[r] = {
      equityPct: Math.round(eq),
      goldPct: Math.round(gold),
      debtPct: Math.round(debt),
    };
  }
  return out;
}

function simulateWindow(params: {
  startTs: number;
  endTs: number;
  sleeves: SimSleeveInput[];
  weightResolver: (regime: MfMarketRegime) => Record<string, number>;
  benchmarkPoints: DailyPoint[];
  debtPoints: DailyPoint[];
  benchmarkType: 'nifty500' | 'hybrid65_35' | 'debt';
  benchmarkSymbol: string;
  benchmarkName: string;
  collectCurve?: boolean;
}): {
  sipReturnPct: number | null;
  sipBenchmarkPct: number | null;
  sipAlphaPct: number | null;
  lumpsumReturnPct: number | null;
  lumpsumBenchmarkPct: number | null;
  lumpsumAlphaPct: number | null;
  maxDrawdownPct: number | null;
  benchmarkMaxDrawdownPct: number | null;
  growthSeries: MfBasketGrowthPoint[];
} {
  const {
    startTs,
    endTs,
    sleeves,
    weightResolver,
    benchmarkPoints,
    debtPoints,
    benchmarkType,
    benchmarkSymbol,
    benchmarkName,
    collectCurve = false,
  } = params;

  const monthlyDates = buildMonthlyDates(startTs, endTs);
  if (monthlyDates.length < 3) {
    return {
      sipReturnPct: null,
      sipBenchmarkPct: null,
      sipAlphaPct: null,
      lumpsumReturnPct: null,
      lumpsumBenchmarkPct: null,
      lumpsumAlphaPct: null,
      maxDrawdownPct: null,
      benchmarkMaxDrawdownPct: null,
      growthSeries: [],
    };
  }

  const SIP_INSTALLMENT = 10000;
  const LUMPSUM_START = 100000;

  let sipUnits: Record<string, number> = {};
  let lumpUnits: Record<string, number> = {};
  const sipCashflows: Array<{ timestamp: number; amount: number }> = [];

  // Benchmark portfolios (SIP & Lumpsum)
  let benchSipEqUnits = 0;
  let benchSipDebtUnits = 0;
  let benchLumpEqUnits = 0;
  let benchLumpDebtUnits = 0;
  const benchSipCashflows: Array<{ timestamp: number; amount: number }> = [];

  const benchEqWeight = benchmarkType === 'nifty500' ? 1 : benchmarkType === 'hybrid65_35' ? 0.65 : 0;
  const benchDebtWeight = 1 - benchEqWeight;

  const growthSeries: MfBasketGrowthPoint[] = [];
  let basketPeak = 100;
  let basketMaxDd = 0;
  let benchPeak = 100;
  let benchMaxDd = 0;

  let initialized = false;
  let firstValidTs = monthlyDates[0];
  let lastValidTs = monthlyDates[monthlyDates.length - 1];

  for (let step = 0; step < monthlyDates.length; step++) {
    const dt = monthlyDates[step];
    const isFinal = step === monthlyDates.length - 1;

    // Look up point-in-time NAVs for each sleeve
    const navs: Record<string, number> = {};
    let allNavsValid = true;
    for (const s of sleeves) {
      const hit = findPointAtOrBefore(s.series.points, dt);
      if (!hit || hit.point.nav <= 0) {
        allNavsValid = false;
        break;
      }
      navs[s.idKey] = hit.point.nav;
    }

    const eqHit = findPointAtOrBefore(benchmarkPoints, dt);
    const debtHit = findPointAtOrBefore(debtPoints, dt);
    if (!allNavsValid || !eqHit || !debtHit) {
      continue;
    }

    // Point-in-time regime classification using strictly data <= dt
    const regimeSnap = classifyRegimeAtIndex(
      benchmarkPoints,
      eqHit.idx,
      benchmarkSymbol,
      benchmarkName
    );
    const targetWeights = weightResolver(regimeSnap.regime);

    // Value existing holdings at dt
    let sipVal = 0;
    let lumpVal = 0;
    for (const s of sleeves) {
      sipVal += (sipUnits[s.idKey] ?? 0) * navs[s.idKey];
      lumpVal += (lumpUnits[s.idKey] ?? 0) * navs[s.idKey];
    }

    let benchSipVal = benchSipEqUnits * eqHit.point.close + benchSipDebtUnits * debtHit.point.close;
    let benchLumpVal =
      benchLumpEqUnits * eqHit.point.close + benchLumpDebtUnits * debtHit.point.close;

    if (!initialized) {
      initialized = true;
      firstValidTs = dt;
      lumpVal = LUMPSUM_START;
      benchLumpVal = LUMPSUM_START;
    }

    lastValidTs = dt;

    if (collectCurve) {
      const basketIdx = Number(((lumpVal / LUMPSUM_START) * 100).toFixed(2));
      const benchIdx = Number(((benchLumpVal / LUMPSUM_START) * 100).toFixed(2));
      if (basketIdx > basketPeak) basketPeak = basketIdx;
      const bDd = ((basketIdx - basketPeak) / basketPeak) * 100;
      if (bDd < basketMaxDd) basketMaxDd = bDd;

      if (benchIdx > benchPeak) benchPeak = benchIdx;
      const bmDd = ((benchIdx - benchPeak) / benchPeak) * 100;
      if (bmDd < benchMaxDd) benchMaxDd = bmDd;

      let eqPct = 0;
      let goldPct = 0;
      let debtPct = 0;
      for (const s of sleeves) {
        const w = targetWeights[s.idKey] ?? 0;
        if (s.assetClass === 'Equity') eqPct += w;
        else if (s.assetClass === 'Gold') goldPct += w;
        else debtPct += w;
      }

      growthSeries.push({
        date: new Date(dt).toISOString().slice(0, 10),
        basketIndex: basketIdx,
        benchmarkIndex: benchIdx,
        regime: regimeSnap.regime,
        equityPct: Math.round(eqPct),
        goldPct: Math.round(goldPct),
        debtPct: Math.round(debtPct),
      });
    }

    if (isFinal) {
      if (sipCashflows.length > 0) {
        sipCashflows.push({ timestamp: dt, amount: sipVal });
        benchSipCashflows.push({ timestamp: dt, amount: benchSipVal });
      }
      break;
    }

    // Add monthly SIP contribution and rebalance both SIP and Lumpsum portfolios to current regime weights
    sipVal += SIP_INSTALLMENT;
    sipCashflows.push({ timestamp: dt, amount: -SIP_INSTALLMENT });

    benchSipVal += SIP_INSTALLMENT;
    benchSipCashflows.push({ timestamp: dt, amount: -SIP_INSTALLMENT });

    const weightSum = sleeves.reduce((sum, s) => sum + Math.max(0, targetWeights[s.idKey] ?? 0), 0);
    const normDivisor = weightSum > 0 ? weightSum : 100;

    const nextSipUnits: Record<string, number> = {};
    const nextLumpUnits: Record<string, number> = {};
    for (const s of sleeves) {
      const frac = Math.max(0, targetWeights[s.idKey] ?? 0) / normDivisor;
      nextSipUnits[s.idKey] = (sipVal * frac) / navs[s.idKey];
      nextLumpUnits[s.idKey] = (lumpVal * frac) / navs[s.idKey];
    }
    sipUnits = nextSipUnits;
    lumpUnits = nextLumpUnits;

    benchSipEqUnits = (benchSipVal * benchEqWeight) / eqHit.point.close;
    benchSipDebtUnits = (benchSipVal * benchDebtWeight) / debtHit.point.close;
    benchLumpEqUnits = (benchLumpVal * benchEqWeight) / eqHit.point.close;
    benchLumpDebtUnits = (benchLumpVal * benchDebtWeight) / debtHit.point.close;
  }

  if (!initialized || sipCashflows.length < 3) {
    return {
      sipReturnPct: null,
      sipBenchmarkPct: null,
      sipAlphaPct: null,
      lumpsumReturnPct: null,
      lumpsumBenchmarkPct: null,
      lumpsumAlphaPct: null,
      maxDrawdownPct: null,
      benchmarkMaxDrawdownPct: null,
      growthSeries,
    };
  }

  const finalLumpVal = sleeves.reduce((sum, s) => {
    const hit = findPointAtOrBefore(s.series.points, lastValidTs);
    return sum + (lumpUnits[s.idKey] ?? 0) * (hit?.point.nav ?? 0);
  }, 0);
  const finalEqHit = findPointAtOrBefore(benchmarkPoints, lastValidTs);
  const finalDebtHit = findPointAtOrBefore(debtPoints, lastValidTs);
  const finalBenchLumpVal =
    benchLumpEqUnits * (finalEqHit?.point.close ?? 0) +
    benchLumpDebtUnits * (finalDebtHit?.point.close ?? 0);

  const elapsedYears = (lastValidTs - firstValidTs) / (365.25 * 86400000);
  const calcCagr = (endVal: number): number | null => {
    if (endVal <= 0 || elapsedYears < 0.25) return null;
    const ratio = endVal / LUMPSUM_START;
    const rate = elapsedYears >= 1 ? Math.pow(ratio, 1 / elapsedYears) - 1 : ratio - 1;
    return Number((rate * 100).toFixed(2));
  };

  const sipReturnPct = solveXirr(sipCashflows);
  const sipBenchmarkPct = solveXirr(benchSipCashflows);
  const sipAlphaPct =
    sipReturnPct !== null && sipBenchmarkPct !== null
      ? Number((sipReturnPct - sipBenchmarkPct).toFixed(2))
      : null;

  const lumpsumReturnPct = calcCagr(finalLumpVal);
  const lumpsumBenchmarkPct = calcCagr(finalBenchLumpVal);
  const lumpsumAlphaPct =
    lumpsumReturnPct !== null && lumpsumBenchmarkPct !== null
      ? Number((lumpsumReturnPct - lumpsumBenchmarkPct).toFixed(2))
      : null;

  return {
    sipReturnPct,
    sipBenchmarkPct,
    sipAlphaPct,
    lumpsumReturnPct,
    lumpsumBenchmarkPct,
    lumpsumAlphaPct,
    maxDrawdownPct: collectCurve ? Number(basketMaxDd.toFixed(2)) : null,
    benchmarkMaxDrawdownPct: collectCurve ? Number(benchMaxDd.toFixed(2)) : null,
    growthSeries,
  };
}

export function buildSleeveConfig(
  seed: {
    sleeveKey: MfBasketSleeveKey;
    label: string;
    assetClass: 'Equity' | 'Gold' | 'Debt';
    schemeCode: string;
    fallbackName: string;
    fallbackHouse: string;
    fallbackCategory: string;
    color: string;
  },
  series: ParsedSchemeSeries | null,
  weightPct: number
): MfBasketSleeveConfig {
  const latestPt = series && series.points.length > 0 ? series.points[series.points.length - 1] : null;
  const schemeName = series?.schemeName || seed.fallbackName;
  const category = series?.category || seed.fallbackCategory;
  const costProfile = resolveSchemeCostProfile({
    schemeCode: seed.schemeCode,
    schemeName,
    category,
    planType: 'Direct',
  });

  return {
    sleeveKey: seed.sleeveKey,
    label: seed.label,
    assetClass: seed.assetClass,
    schemeCode: seed.schemeCode,
    schemeName,
    fundHouse: series?.fundHouse || seed.fallbackHouse,
    category,
    weightPct: Number(weightPct.toFixed(2)),
    color: seed.color,
    latestNav: latestPt ? Number(latestPt.nav.toFixed(4)) : 0,
    latestNavDate: latestPt?.date ?? null,
    return1Y: trailingNavCagr(series, 1),
    return3Y: trailingNavCagr(series, 3),
    estTer: costProfile.terPct,
  };
}

function formatSinceLiveDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function computeBasketSnapshot(params: {
  id: string;
  templateId: MfBasketTemplateId;
  name: string;
  horizonLabel: string;
  tagline: string;
  benchmarkLabel: string;
  benchmarkType: 'nifty500' | 'hybrid65_35' | 'debt';
  highlights: string[];
  rebalanceMode: MfBasketRebalanceMode;
  simSleeves: SimSleeveInput[];
  sleeveMeta: BasketSleeveMeta[];
  weightResolver: (regime: MfMarketRegime) => Record<string, number>;
  currentRegime: MfMarketRegimeSnapshot;
  benchmarkPoints: DailyPoint[];
  debtPoints: DailyPoint[];
}): ComputedMfSipBasket {
  const {
    id,
    templateId,
    name,
    horizonLabel,
    tagline,
    benchmarkLabel,
    benchmarkType,
    highlights,
    rebalanceMode,
    simSleeves,
    sleeveMeta,
    weightResolver,
    currentRegime,
    benchmarkPoints,
    debtPoints,
  } = params;

  const endTs = Math.min(
    benchmarkPoints[benchmarkPoints.length - 1].timestamp,
    ...simSleeves.map((s) => s.series.points[s.series.points.length - 1].timestamp)
  );
  const earliestCommonTs = Math.max(
    benchmarkPoints[0].timestamp,
    debtPoints[0].timestamp,
    ...simSleeves.map((s) => s.series.points[0].timestamp)
  );

  // Anchor "Since Live" to trailing 5 years (or earliest common AMFI history if a swapped fund is newer)
  const fiveYearsAgoTs = endTs - 5 * 365.25 * 86400000;
  const sinceLiveStartTs = Math.max(fiveYearsAgoTs, earliestCommonTs);
  const sinceLiveIso = new Date(sinceLiveStartTs).toISOString().slice(0, 10);

  const horizonDefs: Array<{
    horizonKey: MfBasketHorizonMetric['horizonKey'];
    label: string;
    subLabel?: string;
    startTs: number;
    collectCurve?: boolean;
  }> = [
    { horizonKey: '1Y', label: '1 yr', startTs: endTs - 1 * 365.25 * 86400000 },
    { horizonKey: '2Y', label: '2 yrs', startTs: endTs - 2 * 365.25 * 86400000 },
    { horizonKey: '3Y', label: '3 yrs', startTs: endTs - 3 * 365.25 * 86400000 },
    { horizonKey: '4Y', label: '4 yrs', startTs: endTs - 4 * 365.25 * 86400000 },
    {
      horizonKey: 'SINCE_LIVE',
      label: 'Since Live',
      subLabel: formatSinceLiveDate(sinceLiveIso),
      startTs: sinceLiveStartTs,
      collectCurve: true,
    },
  ];

  const performance: MfBasketHorizonMetric[] = [];
  let sinceLiveResult: ReturnType<typeof simulateWindow> | null = null;

  for (const h of horizonDefs) {
    if (h.horizonKey !== 'SINCE_LIVE' && h.startTs < earliestCommonTs - 15 * 86400000) {
      performance.push({
        horizonKey: h.horizonKey,
        label: h.label,
        subLabel: h.subLabel,
        sipReturnPct: null,
        sipBenchmarkPct: null,
        sipAlphaPct: null,
        lumpsumReturnPct: null,
        lumpsumBenchmarkPct: null,
        lumpsumAlphaPct: null,
      });
      continue;
    }

    const res = simulateWindow({
      startTs: Math.max(h.startTs, earliestCommonTs),
      endTs,
      sleeves: simSleeves,
      weightResolver,
      benchmarkPoints,
      debtPoints,
      benchmarkType,
      benchmarkSymbol: currentRegime.benchmarkSymbol,
      benchmarkName: currentRegime.benchmarkName,
      collectCurve: Boolean(h.collectCurve),
    });

    if (h.horizonKey === 'SINCE_LIVE') {
      sinceLiveResult = res;
    }

    performance.push({
      horizonKey: h.horizonKey,
      label: h.label,
      subLabel: h.subLabel,
      sipReturnPct: res.sipReturnPct,
      sipBenchmarkPct: res.sipBenchmarkPct,
      sipAlphaPct: res.sipAlphaPct,
      lumpsumReturnPct: res.lumpsumReturnPct,
      lumpsumBenchmarkPct: res.lumpsumBenchmarkPct,
      lumpsumAlphaPct: res.lumpsumAlphaPct,
    });
  }

  const currentWeights = weightResolver(currentRegime.regime);
  const sleeves: MfBasketSleeveConfig[] = sleeveMeta.map((m) =>
    buildSleeveConfig(m, m.series, currentWeights[m.idKey] ?? 0)
  );

  const weightedTerPct = Number(
    sleeves.reduce((sum, s) => sum + (s.weightPct / 100) * s.estTer, 0).toFixed(2)
  );

  return {
    id,
    templateId,
    name,
    horizonLabel,
    tagline,
    benchmarkLabel,
    highlights,
    rebalanceMode,
    sinceLiveDate: sinceLiveIso,
    sinceLiveSipXirr: sinceLiveResult?.sipReturnPct ?? null,
    sinceLiveBenchmarkSipXirr: sinceLiveResult?.sipBenchmarkPct ?? null,
    sinceLiveSipAlpha: sinceLiveResult?.sipAlphaPct ?? null,
    sinceLiveLumpsumCagr: sinceLiveResult?.lumpsumReturnPct ?? null,
    sinceLiveBenchmarkLumpsumCagr: sinceLiveResult?.lumpsumBenchmarkPct ?? null,
    sinceLiveLumpsumAlpha: sinceLiveResult?.lumpsumAlphaPct ?? null,
    maxDrawdownPct: sinceLiveResult?.maxDrawdownPct ?? null,
    benchmarkMaxDrawdownPct: sinceLiveResult?.benchmarkMaxDrawdownPct ?? null,
    weightedTerPct,
    sleeves,
    regimeMatrix: summarizeRegimeMatrix(simSleeves, weightResolver),
    performance,
    growthSeries: sinceLiveResult?.growthSeries ?? [],
  };
}
