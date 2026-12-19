import type {
  ComputedMfSipBasket,
  MfBasketRebalanceMode,
  MfBasketSimulateRequest,
  MfBasketSleeveConfig,
  MfMarketRegime,
  MfMarketRegimeSnapshot,
  MfSipBasketsResponse,
} from '../src/types/market.ts';
import { fetchMfSchemeSeries, type ParsedSchemeSeries } from './mutualFundService.ts';
import {
  BASKET_TEMPLATES,
  DEFAULT_MF_BASKET_SLEEVES,
  classifyRegimeAtIndex,
  fetchNifty500DailyHistory,
  inferAssetClass,
  type DailyPoint,
} from './mfBaskets/basketCatalogAndRegime.ts';
import {
  buildSleeveConfig,
  computeBasketSnapshot,
  resolveDynamicCustomWeights,
  type SimSleeveInput,
} from './mfBaskets/basketSimulationEngine.ts';

export { DEFAULT_MF_BASKET_SLEEVES };

let defaultBasketsCache: {
  expiresAt: number;
  data: MfSipBasketsResponse;
} | null = null;

export async function getDynamicMfSipBaskets(forceRefresh = false): Promise<MfSipBasketsResponse> {
  if (!forceRefresh && defaultBasketsCache && defaultBasketsCache.expiresAt > Date.now()) {
    return defaultBasketsCache.data;
  }

  const [benchmark, ...seriesList] = await Promise.all([
    fetchNifty500DailyHistory(forceRefresh),
    ...DEFAULT_MF_BASKET_SLEEVES.map((s) => fetchMfSchemeSeries(s.schemeCode)),
  ]);

  if (benchmark.points.length < 60) {
    throw new Error('Unable to load Nifty 500 historical data for regime calculation.');
  }

  const seriesByKey = new Map<string, ParsedSchemeSeries>();
  DEFAULT_MF_BASKET_SLEEVES.forEach((seed, idx) => {
    const s = seriesList[idx];
    if (s && s.points.length >= 30) {
      seriesByKey.set(seed.sleeveKey, s);
    }
  });

  const debtSeries = seriesByKey.get('debt');
  if (!debtSeries || seriesByKey.size < 4) {
    throw new Error('Live AMFI scheme histories are temporarily unavailable. Please retry shortly.');
  }

  const debtPoints: DailyPoint[] = debtSeries.points.map((p) => ({
    date: p.date,
    timestamp: p.timestamp,
    close: p.nav,
  }));

  const currentRegime = classifyRegimeAtIndex(
    benchmark.points,
    benchmark.points.length - 1,
    benchmark.symbol,
    benchmark.name
  );

  const defaultSleeves: MfBasketSleeveConfig[] = DEFAULT_MF_BASKET_SLEEVES.map((seed) =>
    buildSleeveConfig(seed, seriesByKey.get(seed.sleeveKey) ?? null, 0)
  );

  const validMeta = DEFAULT_MF_BASKET_SLEEVES.filter((seed) => seriesByKey.has(seed.sleeveKey)).map(
    (seed) => ({
      idKey: seed.sleeveKey,
      ...seed,
      series: seriesByKey.get(seed.sleeveKey)!,
    })
  );

  const baskets: ComputedMfSipBasket[] = BASKET_TEMPLATES.map((tpl) => {
    const simSleeves: SimSleeveInput[] = validMeta.map((m) => ({
      idKey: m.idKey,
      assetClass: m.assetClass,
      baseWeightPct: tpl.weightsByRegime.BULL[m.idKey] ?? 0,
      series: m.series,
    }));

    return computeBasketSnapshot({
      id: tpl.id,
      templateId: tpl.templateId,
      name: tpl.name,
      horizonLabel: tpl.horizonLabel,
      tagline: tpl.tagline,
      benchmarkLabel: tpl.benchmarkLabel,
      benchmarkType: tpl.benchmarkType,
      highlights: tpl.highlights,
      rebalanceMode: 'DYNAMIC_MONTHLY',
      simSleeves,
      sleeveMeta: validMeta,
      weightResolver: (regime) => tpl.weightsByRegime[regime],
      currentRegime,
      benchmarkPoints: benchmark.points,
      debtPoints,
    });
  });

  const response: MfSipBasketsResponse = {
    marketRegime: currentRegime,
    defaultSleeves,
    baskets,
    computedAt: new Date().toISOString(),
  };

  defaultBasketsCache = {
    expiresAt: Date.now() + 15 * 60 * 1000,
    data: response,
  };

  return response;
}

export async function simulateCustomMfSipBasket(
  req: MfBasketSimulateRequest
): Promise<{ marketRegime: MfMarketRegimeSnapshot; basket: ComputedMfSipBasket }> {
  const rawSleeves = Array.isArray(req.sleeves) ? req.sleeves.slice(0, 8) : [];
  if (rawSleeves.length === 0) {
    throw new Error('At least one mutual fund sleeve is required to simulate a basket.');
  }

  const totalWeight = rawSleeves.reduce((sum, s) => sum + Math.max(0, Number(s.weightPct) || 0), 0);
  if (totalWeight <= 0) {
    throw new Error('Total sleeve allocation percentage must be greater than 0%.');
  }

  const uniqueCodes = Array.from(
    new Set(['118987', ...rawSleeves.map((s) => String(s.schemeCode).replace(/[^0-9]/g, '')).filter(Boolean)])
  );

  const [benchmark, ...fetchedSeries] = await Promise.all([
    fetchNifty500DailyHistory(false),
    ...uniqueCodes.map((code) => fetchMfSchemeSeries(code)),
  ]);

  const seriesByCode = new Map<string, ParsedSchemeSeries>();
  uniqueCodes.forEach((code, idx) => {
    const s = fetchedSeries[idx];
    if (s && s.points.length >= 20) seriesByCode.set(code, s);
  });

  const debtSeries = seriesByCode.get('118987');
  if (!debtSeries || benchmark.points.length < 60) {
    throw new Error('Unable to fetch AMFI NAV or Nifty 500 benchmark history for simulation.');
  }

  const debtPoints: DailyPoint[] = debtSeries.points.map((p) => ({
    date: p.date,
    timestamp: p.timestamp,
    close: p.nav,
  }));

  const currentRegime = classifyRegimeAtIndex(
    benchmark.points,
    benchmark.points.length - 1,
    benchmark.symbol,
    benchmark.name
  );

  const palette = ['#059669', '#0d9488', '#0284c7', '#4f46e5', '#d97706', '#64748b', '#7c3aed', '#0891b2'];

  const resolvedMeta = rawSleeves
    .map((input, idx) => {
      const code = String(input.schemeCode).replace(/[^0-9]/g, '');
      const series = seriesByCode.get(code);
      if (!series) return null;
      const defaultSeed = DEFAULT_MF_BASKET_SLEEVES.find((d) => d.sleeveKey === input.sleeveKey);
      const assetClass =
        input.assetClass ||
        defaultSeed?.assetClass ||
        inferAssetClass(input.sleeveKey, series.category, series.schemeName);
      const idKey = `${input.sleeveKey}_${idx}`;
      return {
        idKey,
        sleeveKey: input.sleeveKey,
        label: input.label.trim() || defaultSeed?.label || series.category || 'Custom Fund',
        assetClass,
        schemeCode: code,
        fallbackName: input.schemeName || series.schemeName,
        fallbackHouse: series.fundHouse,
        fallbackCategory: series.category,
        color: input.color || defaultSeed?.color || palette[idx % palette.length],
        weightPct: (Math.max(0, Number(input.weightPct) || 0) / totalWeight) * 100,
        series,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (resolvedMeta.length === 0) {
    throw new Error('None of the selected AMFI scheme codes returned valid NAV history.');
  }

  const simSleeves: SimSleeveInput[] = resolvedMeta.map((m) => ({
    idKey: m.idKey,
    assetClass: m.assetClass,
    baseWeightPct: m.weightPct,
    series: m.series,
  }));

  const matchedTpl = BASKET_TEMPLATES.find((t) => t.templateId === req.templateId);
  const rebalanceMode: MfBasketRebalanceMode =
    req.rebalanceMode === 'STATIC' ? 'STATIC' : 'DYNAMIC_MONTHLY';

  // If simulating a preset template with swapped funds and DYNAMIC_MONTHLY, preserve its exact regime matrix
  const usePresetRegimeMatrix =
    Boolean(matchedTpl) &&
    rebalanceMode === 'DYNAMIC_MONTHLY' &&
    resolvedMeta.every((m) => m.sleeveKey !== 'custom');

  const weightResolver = (regime: MfMarketRegime): Record<string, number> => {
    if (usePresetRegimeMatrix && matchedTpl) {
      const out: Record<string, number> = {};
      for (const m of resolvedMeta) {
        out[m.idKey] = matchedTpl.weightsByRegime[regime][m.sleeveKey] ?? 0;
      }
      return out;
    }
    return resolveDynamicCustomWeights(simSleeves, regime, rebalanceMode);
  };

  const basket = computeBasketSnapshot({
    id: matchedTpl ? matchedTpl.id : `custom_sim_${Date.now()}`,
    templateId: matchedTpl ? matchedTpl.templateId : 'custom',
    name: req.name?.trim() || matchedTpl?.name || 'Custom Mutual Fund Basket',
    horizonLabel: matchedTpl?.horizonLabel || 'Custom Allocation',
    tagline:
      matchedTpl?.tagline ||
      (rebalanceMode === 'DYNAMIC_MONTHLY'
        ? 'Custom weights with dynamic monthly regime downside protection'
        : 'Fixed custom percentages rebalanced monthly back to target'),
    benchmarkLabel: matchedTpl?.benchmarkLabel || 'NIFTY 500',
    benchmarkType: matchedTpl?.benchmarkType || 'nifty500',
    highlights: matchedTpl?.highlights || [
      `${resolvedMeta.length} Direct-Plan AMFI funds with live NAV backtesting`,
      rebalanceMode === 'DYNAMIC_MONTHLY'
        ? 'Monthly regime shifts dynamically trim equity into Gold & Debt during drawdowns'
        : 'Monthly rebalancing restores exact user-defined percentages',
      'Zero commission drag — swappable with any AMFI Direct scheme',
    ],
    rebalanceMode,
    simSleeves,
    sleeveMeta: resolvedMeta,
    weightResolver,
    currentRegime,
    benchmarkPoints: benchmark.points,
    debtPoints,
  });

  return { marketRegime: currentRegime, basket };
}
