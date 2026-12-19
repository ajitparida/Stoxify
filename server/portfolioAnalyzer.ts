import { createGeminiClient } from './lib/gemini.ts';
import { runWithConcurrency } from './lib/concurrency.ts';
import { getChart, getQuotes, resolveActiveMarketSymbol } from './marketService.ts';
import {
  getLiveFundamentals,
  getLiveFundamentalsBatch,
  mergeQuoteWithFundamentals,
} from './fundamentalsService.ts';
import { computeConfidenceBreakdown } from './confidenceEngineService.ts';
import {
  computeIntrinsicFairValue,
  computeTechnicalSummaryFromCandles,
} from './valuationAndTechnicals.ts';
import { getLiveCalibrationForSymbol } from './historicalBacktestService.ts';
import type {
  HoldingAiRating,
  HorizonProjection,
  PortfolioAnalysisResponse,
  SymbolAiOutlook,
} from '../src/types/market.ts';
import {
  applyGuardrails,
  buildStockProjection,
  evaluateBatchQuantFallback,
  QUOTA_EXHAUSTED_NOTICE,
  TRANSIENT_FALLBACK_NOTICE,
  type AnalyzePortfolioOptions,
  type EnrichedTelemetryItem,
  type HoldingAnalysisInput,
} from './portfolio/portfolioGuardrailsAndProjections.ts';
import {
  evaluateSingleSymbolWithGemini,
  evaluateTelemetryBatch,
} from './portfolio/portfolioGeminiEvaluator.ts';

export type { AnalyzePortfolioOptions, HoldingAnalysisInput };

const STOCK_AI_BATCH_SIZE = 15;
const AI_BATCH_CONCURRENCY = 2;

export async function analyzePortfolioHoldings(
  holdings: HoldingAnalysisInput[],
  options?: AnalyzePortfolioOptions
): Promise<PortfolioAnalysisResponse> {
  if (holdings.length === 0) {
    throw new Error('Add at least one holding before running AI portfolio analysis.');
  }

  const consolidatedMap = new Map<string, HoldingAnalysisInput>();
  for (const h of holdings) {
    const sym = h.symbol.toUpperCase();
    const existing = consolidatedMap.get(sym);
    if (!existing) {
      consolidatedMap.set(sym, { ...h, symbol: sym });
    } else {
      const totalQty = existing.quantity + h.quantity;
      const totalCost = existing.quantity * existing.avgBuyPrice + h.quantity * h.avgBuyPrice;
      consolidatedMap.set(sym, {
        ...existing,
        quantity: Number(totalQty.toFixed(4)),
        avgBuyPrice: totalQty > 0 ? Number((totalCost / totalQty).toFixed(2)) : existing.avgBuyPrice,
        buyDate: existing.buyDate <= h.buyDate ? existing.buyDate : h.buyDate,
      });
    }
  }
  const uniqueHoldings = Array.from(consolidatedMap.values());

  const symbols = Array.from(new Set(['^NSEI', ...uniqueHoldings.map((h) => h.symbol)]));
  const [quotes, fundamentalsMap] = await Promise.all([
    getQuotes(symbols),
    getLiveFundamentalsBatch(uniqueHoldings.map((h) => h.symbol), 6),
  ]);
  const nifty = quotes['^NSEI'] ?? null;

  const enrichedPayload = uniqueHoldings.map((h) => {
    const sym = h.symbol.toUpperCase();
    const fund = fundamentalsMap[sym] ?? null;
    const rawQ = quotes[sym];
    const q = rawQ ? mergeQuoteWithFundamentals(rawQ, fund) : undefined;
    const livePrice = q?.price ?? h.avgBuyPrice;
    const invested = h.quantity * h.avgBuyPrice;
    const currentValue = h.quantity * livePrice;
    const pnlPct = invested > 0 ? ((currentValue - invested) / invested) * 100 : 0;

    const confidence = computeConfidenceBreakdown({
      price: livePrice,
      sma50: q?.sma50 ?? null,
      sma200: q?.sma200 ?? null,
      fiftyTwoWeekHigh: q?.fiftyTwoWeekHigh ?? null,
      fiftyTwoWeekLow: q?.fiftyTwoWeekLow ?? null,
      rsi14: q?.rsi14 ?? null,
      volumeRatio: q?.volumeRatio ?? 1.0,
      dayChangePercent: q?.changePercent ?? 0,
      return1M: q?.return1M ?? null,
      return3M: q?.return3M ?? null,
      return6M: q?.return6M ?? null,
      niftyReturn1M: nifty?.return1M ?? null,
      niftyReturn3M: nifty?.return3M ?? null,
      niftyReturn6M: nifty?.return6M ?? null,
      sector: q?.sector || h.sector,
      applyRiskDeductions: true,
      nextEarningsDate: fund?.nextEarningsDate ?? q?.nextEarningsDate ?? null,
      daysToEarnings: fund?.daysToEarnings ?? q?.daysToEarnings ?? null,
      earningsRiskFlag: fund?.earningsRiskFlag ?? q?.earningsRiskFlag ?? false,
      fundamentalsSource: sym.startsWith('^')
        ? null
        : fund?.source ?? q?.fundamentalsSource ?? 'catalog_fallback',
      fundamentalDataDate:
        fund?.source === 'live_yahoo' && fund.fetchedAt ? fund.fetchedAt.slice(0, 10) : null,
      fundamentals: {
        trailingPE: fund?.trailingPE ?? q?.peRatio ?? null,
        forwardPE: fund?.forwardPE ?? null,
        roePct: fund?.roePct ?? null,
        roceProxyPct: fund?.roceProxyPct ?? q?.roce ?? null,
        revenueGrowthPct: fund?.revenueGrowthPct ?? null,
        earningsGrowthPct: fund?.earningsGrowthPct ?? null,
        operatingMarginPct: fund?.operatingMarginPct ?? null,
        fcfMarginPct: fund?.fcfMarginPct ?? null,
        debtToEquity: fund?.debtToEquity ?? q?.debtToEquity ?? null,
      },
    });

    return {
      symbol: sym,
      companyName: h.companyName,
      sector: q?.sector || h.sector,
      capCategory: q?.capCategory || 'Mid Cap',
      quantity: h.quantity,
      avgBuyPrice: h.avgBuyPrice,
      buyDate: h.buyDate,
      livePrice,
      currentValue: Number(currentValue.toFixed(2)),
      unrealizedPnlPercent: Number(pnlPct.toFixed(2)),
      dayChangePercent: q?.changePercent ?? 0,
      rsi14: q?.rsi14 ?? null,
      sma50: q?.sma50 ?? null,
      sma200: q?.sma200 ?? null,
      return1M: q?.return1M ?? null,
      return3M: q?.return3M ?? null,
      return6M: q?.return6M ?? null,
      return1Y: q?.return1Y ?? null,
      peRatio: fund?.trailingPE ?? q?.peRatio ?? null,
      roce: fund?.roceProxyPct ?? q?.roce ?? null,
      debtToEquity: fund?.debtToEquity ?? q?.debtToEquity ?? null,
      beta: q?.beta ?? 1.0,
      volumeRatio: q?.volumeRatio ?? 1.0,
      confidence,
      fundamentals: fund,
    };
  });

  const localTotalCurrent = enrichedPayload.reduce((s, r) => s + r.currentValue, 0);
  const totalCurrent =
    options?.totalPortfolioValue && options.totalPortfolioValue > 0
      ? options.totalPortfolioValue
      : localTotalCurrent;

  const portfolioWithWeights: EnrichedTelemetryItem[] = enrichedPayload.map((r) => ({
    ...r,
    portfolioWeightPercent:
      totalCurrent > 0 ? Number(((r.currentValue / totalCurrent) * 100).toFixed(2)) : 0,
  }));

  const sectorTotals = new Map<string, number>();
  for (const item of portfolioWithWeights) {
    sectorTotals.set(
      item.sector,
      (sectorTotals.get(item.sector) ?? 0) + item.portfolioWeightPercent
    );
  }
  const sectorBreakdownText = Array.from(sectorTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([sec, wt]) => `${sec}: ${wt.toFixed(1)}%`)
    .join(', ');

  const batches: EnrichedTelemetryItem[][] = [];
  for (let i = 0; i < portfolioWithWeights.length; i += STOCK_AI_BATCH_SIZE) {
    batches.push(portfolioWithWeights.slice(i, i + STOCK_AI_BATCH_SIZE));
  }

  let batchResults: Array<{
    overallSummary?: string;
    diversificationNote?: string;
    actionPriority?: string;
    ratings: HoldingAiRating[];
    usedFallbackEngine: boolean;
    quotaExhausted?: boolean;
  }>;

  if (!process.env.GEMINI_API_KEY) {
    batchResults = batches.map((batch, idx) => ({
      ...evaluateBatchQuantFallback({
        batch,
        nifty,
        sectorBreakdownText,
        includeExecutiveSummary: idx === 0 && !options?.skipPortfolioSummary,
      }),
      quotaExhausted: false,
    }));
  } else {
    const ai = createGeminiClient();

    batchResults = await runWithConcurrency(batches, AI_BATCH_CONCURRENCY, (batch, idx) =>
      evaluateTelemetryBatch({
        ai,
        batch,
        nifty,
        includeExecutiveSummary: idx === 0 && !options?.skipPortfolioSummary,
        sectorBreakdownText,
      })
    );
  }

  const usedFallback = batchResults.some((r) => r.usedFallbackEngine);
  const hadQuotaError = batchResults.some((r) => r.quotaExhausted);
  const combinedRawRatings = batchResults.flatMap((r) => r.ratings);
  const telemetryBySymbol = new Map(portfolioWithWeights.map((item) => [item.symbol, item]));
  const guardedRatings = applyGuardrails(combinedRawRatings, telemetryBySymbol);

  let baseValue = 0;
  let sum1m = 0;
  let sum3m = 0;
  let sum6m = 0;
  let sum1y = 0;
  let sum5y = 0;
  let sum10y = 0;
  for (const r of guardedRatings) {
    const t = telemetryBySymbol.get(r.symbol.toUpperCase());
    if (!t || !r.projection || t.livePrice <= 0) continue;
    const posVal = t.quantity * t.livePrice;
    baseValue += posVal;
    sum1m += t.quantity * (r.projection.value1M ?? t.livePrice);
    sum3m += t.quantity * (r.projection.value3M ?? t.livePrice);
    sum6m += t.quantity * r.projection.value6M;
    sum1y += t.quantity * r.projection.value1Y;
    sum5y += t.quantity * r.projection.value5Y;
    sum10y += t.quantity * r.projection.value10Y;
  }

  const portfolioProjection: HorizonProjection | undefined =
    baseValue > 0
      ? {
          return1MPercent: Number((((sum1m - baseValue) / baseValue) * 100).toFixed(1)),
          value1M: Math.round(sum1m),
          return3MPercent: Number((((sum3m - baseValue) / baseValue) * 100).toFixed(1)),
          value3M: Math.round(sum3m),
          return6MPercent: Number((((sum6m - baseValue) / baseValue) * 100).toFixed(1)),
          value6M: Math.round(sum6m),
          return1YPercent: Number((((sum1y - baseValue) / baseValue) * 100).toFixed(1)),
          value1Y: Math.round(sum1y),
          cagr5YPercent: Number(((Math.pow(sum5y / baseValue, 1 / 5) - 1) * 100).toFixed(1)),
          value5Y: Math.round(sum5y),
          cagr10YPercent: Number(((Math.pow(sum10y / baseValue, 1 / 10) - 1) * 100).toFixed(1)),
          value10Y: Math.round(sum10y),
          basisNote: 'Capital-weighted forecast aggregated across every rated NSE/BSE holding.',
        }
      : undefined;

  const first = batchResults[0];

  const ratingsWithCalibration = await Promise.all(
    guardedRatings.map(async (r, idx) => {
      const calibration = await getLiveCalibrationForSymbol({
        symbol: r.symbol,
        rawConfidence: r.confidence?.overallScore ?? 60,
        dataCompletenessPct: r.confidence?.dataCompletenessPct,
        waitMs: idx === 0 ? 1200 : 0,
      }).catch(() => null);
      return {
        ...r,
        calibration,
      };
    })
  );

  return {
    overallSummary: first?.overallSummary || 'Portfolio evaluation complete.',
    diversificationNote: first?.diversificationNote || '',
    actionPriority: first?.actionPriority || '',
    ratings: ratingsWithCalibration,
    portfolioProjection,
    benchmarkNifty6M: nifty?.return6M ?? null,
    analysisSource: usedFallback ? 'fallback_engine' : 'gemini',
    quotaNotice: usedFallback
      ? hadQuotaError || !process.env.GEMINI_API_KEY
        ? QUOTA_EXHAUSTED_NOTICE
        : TRANSIENT_FALLBACK_NOTICE
      : undefined,
    analyzedAt: new Date().toISOString(),
  };
}

const SYMBOL_OUTLOOK_TTL_MS = 10 * 60 * 1000;
const symbolOutlookCache = new Map<string, { data: SymbolAiOutlook; expiresAt: number }>();

export async function analyzeSingleSymbolOutlook(
  symbolInput: string,
  options?: { forceRefresh?: boolean; skipAi?: boolean }
): Promise<SymbolAiOutlook> {
  const symbol = resolveActiveMarketSymbol(symbolInput);
  if (!symbol) {
    throw new Error('A valid stock or index symbol is required.');
  }

  const cacheKey = options?.skipAi ? `${symbol}:quant` : `${symbol}:ai`;
  if (!options?.forceRefresh) {
    const cached =
      symbolOutlookCache.get(cacheKey) ??
      (options?.skipAi ? symbolOutlookCache.get(`${symbol}:ai`) : undefined);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const fetchList = Array.from(new Set(['^NSEI', symbol]));
  const [quotes, liveFundamentals, chart1Y] = await Promise.all([
    getQuotes(fetchList),
    symbol.startsWith('^') ? Promise.resolve(null) : getLiveFundamentals(symbol),
    getChart(symbol, '1y').catch(() => null),
  ]);
  const rawQuote = quotes[symbol];
  const quote = rawQuote ? mergeQuoteWithFundamentals(rawQuote, liveFundamentals) : undefined;
  const nifty = quotes['^NSEI'] ?? null;

  if (!quote || quote.price <= 0) {
    throw new Error(`No live market quote available for ${symbol}.`);
  }

  const technicalSummary = computeTechnicalSummaryFromCandles(
    chart1Y?.candles ?? [],
    quote.price
  );
  const fairValue = computeIntrinsicFairValue({
    symbol,
    sector: quote.sector || 'Equities',
    livePrice: quote.price,
    peRatio: quote.peRatio ?? null,
    roce: quote.roce ?? null,
    fundamentals: liveFundamentals,
  });

  const confidence = computeConfidenceBreakdown({
    price: quote.price,
    sma50: quote.sma50 ?? null,
    sma200: quote.sma200 ?? null,
    fiftyTwoWeekHigh: quote.fiftyTwoWeekHigh ?? null,
    fiftyTwoWeekLow: quote.fiftyTwoWeekLow ?? null,
    rsi14: quote.rsi14 ?? null,
    volumeRatio: quote.volumeRatio ?? 1.0,
    dayChangePercent: quote.changePercent ?? 0,
    return1M: quote.return1M ?? null,
    return3M: quote.return3M ?? null,
    return6M: quote.return6M ?? null,
    niftyReturn1M: nifty?.return1M ?? null,
    niftyReturn3M: nifty?.return3M ?? null,
    niftyReturn6M: nifty?.return6M ?? null,
    sector: quote.sector || 'Equities',
    applyRiskDeductions: true,
    nextEarningsDate: liveFundamentals?.nextEarningsDate ?? quote.nextEarningsDate ?? null,
    daysToEarnings: liveFundamentals?.daysToEarnings ?? quote.daysToEarnings ?? null,
    earningsRiskFlag: liveFundamentals?.earningsRiskFlag ?? quote.earningsRiskFlag ?? false,
    fundamentalsSource: symbol.startsWith('^')
      ? null
      : liveFundamentals?.source ?? quote.fundamentalsSource ?? 'catalog_fallback',
    fundamentalDataDate:
      liveFundamentals?.source === 'live_yahoo' && liveFundamentals.fetchedAt
        ? liveFundamentals.fetchedAt.slice(0, 10)
        : null,
    fundamentals: liveFundamentals
      ? {
          trailingPE: liveFundamentals.trailingPE,
          forwardPE: liveFundamentals.forwardPE,
          roePct: liveFundamentals.roePct,
          roceProxyPct: liveFundamentals.roceProxyPct,
          revenueGrowthPct: liveFundamentals.revenueGrowthPct,
          earningsGrowthPct: liveFundamentals.earningsGrowthPct,
          operatingMarginPct: liveFundamentals.operatingMarginPct,
          fcfMarginPct: liveFundamentals.fcfMarginPct ?? null,
          debtToEquity: liveFundamentals.debtToEquity,
        }
      : {
          trailingPE: quote.peRatio,
          roceProxyPct: quote.roce,
          debtToEquity: quote.debtToEquity,
        },
  });

  const telemetryItem: EnrichedTelemetryItem = {
    symbol,
    companyName: quote.shortName || symbol,
    sector: quote.sector || 'Equities',
    capCategory: quote.capCategory || 'Large Cap',
    quantity: 1,
    avgBuyPrice: quote.price,
    buyDate: new Date().toISOString().slice(0, 10),
    livePrice: quote.price,
    currentValue: quote.price,
    unrealizedPnlPercent: 0,
    dayChangePercent: quote.changePercent ?? 0,
    rsi14: quote.rsi14 ?? null,
    sma50: quote.sma50 ?? null,
    sma200: quote.sma200 ?? null,
    return1M: quote.return1M ?? null,
    return3M: quote.return3M ?? null,
    return6M: quote.return6M ?? null,
    return1Y: quote.return1Y ?? null,
    peRatio: quote.peRatio ?? null,
    roce: quote.roce ?? null,
    debtToEquity: quote.debtToEquity ?? null,
    beta: quote.beta ?? 1.0,
    volumeRatio: quote.volumeRatio ?? 1.0,
    portfolioWeightPercent: 0,
    confidence,
    fundamentals: liveFundamentals,
  };

  const { rawRatings, usedFallback } = await evaluateSingleSymbolWithGemini({
    symbol,
    exchange: quote.exchange,
    telemetryItem,
    liveFundamentals,
    confidence,
    nifty,
    skipAi: options?.skipAi,
  });

  const telemetryMap = new Map([[symbol, telemetryItem]]);
  const [guarded] = applyGuardrails(rawRatings, telemetryMap);
  const projection =
    guarded.projection ??
    buildStockProjection(telemetryItem, guarded.rating, guarded.suggestedTarget);

  const calibration = await getLiveCalibrationForSymbol({
    symbol,
    rawConfidence: confidence.overallScore,
    dataCompletenessPct: confidence.dataCompletenessPct,
    waitMs: 1800,
  }).catch(() => null);

  const result: SymbolAiOutlook = {
    symbol,
    companyName: quote.shortName || symbol,
    exchange: quote.exchange || 'NSE',
    sector: quote.sector || 'Equities',
    livePrice: Number(quote.price.toFixed(2)),
    rating: guarded.rating,
    conviction: guarded.conviction,
    headline: guarded.headline,
    rationale: guarded.rationale,
    keyRisk: guarded.keyRisk,
    suggestedTarget: guarded.suggestedTarget,
    suggestedStopLoss: guarded.suggestedStopLoss,
    projection,
    guardrailStatus: guarded.guardrailStatus ?? 'PASSED',
    guardrailNote: guarded.guardrailNote ?? 'Verified against live quote telemetry.',
    confidence,
    fundamentals: liveFundamentals,
    technicalSummary,
    fairValue,
    calibration,
    benchmarkNifty6M: nifty?.return6M ?? null,
    analysisSource: usedFallback ? 'fallback_engine' : 'gemini',
    quotaNotice: options?.skipAi
      ? 'Showing instant quantitative outlook. Sign in with Google for live Gemini AI commentary.'
      : usedFallback
      ? QUOTA_EXHAUSTED_NOTICE
      : undefined,
    analyzedAt: new Date().toISOString(),
  };

  symbolOutlookCache.set(cacheKey, {
    data: result,
    expiresAt: Date.now() + SYMBOL_OUTLOOK_TTL_MS,
  });

  return result;
}
