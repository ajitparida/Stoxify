import { findCatalogEntry, resolveActiveMarketSymbol } from './marketService.ts';
import { runWithConcurrency } from './lib/concurrency.ts';
import { YAHOO_HEADERS, YAHOO_HOSTS } from './lib/yahoo.ts';
import type {
  BacktestCalibrationReport,
  BacktestDataQualityItem,
  BacktestHorizonDays,
  BacktestRunRequest,
  BacktestRunResult,
  BacktestSamplingFrequency,
  BacktestSignalOutcome,
  BacktestSignalRecord,
  BacktestStockScorecard,
  BacktestUniverseMode,
  LiveCalibrationContext,
} from '../src/types/market.ts';
import {
  BACKTEST_ALGORITHM_VERSION,
  BACKTEST_HORIZONS,
  clamp,
  computeProfitFactor,
  daysBetweenIso,
  FLAGSHIP_17_NSE_SYMBOLS,
  lookupNearestPriorValue,
  mean,
  MIN_EVIDENCE_OOS_SAMPLES,
  round2,
  round3,
  SURVIVORSHIP_DISCLOSURE,
  toIsoDateFromEpochSec,
  TRAIN_CUTOFF_DATE,
  type HistoricalDailyBar,
  type LoadedHistoricalSeries,
  type PointInTimeSignalEvaluation,
  type PrecomputedSeriesIndicators,
} from './backtest/backtestTypesAndMath.ts';
import {
  estimatePointInTimeBeta,
  precomputePointInTimeIndicators,
  reconstructPointInTimeSignal,
  selectEvaluationIndices,
  simulateSignalExecution,
} from './backtest/backtestSignalEngine.ts';
import {
  buildHorizonSummary,
  classifyStockEdgeTier,
  computeCalibrationReport,
  evaluateSignalValidationTier,
  findConfidenceBucketIndex,
  simulatePortfolioEquityCurve,
} from './backtest/backtestCalibrationAndPortfolio.ts';
import { runDeterministicValidationSuite } from './backtest/backtestValidationSuite.ts';

export {
  BACKTEST_ALGORITHM_VERSION,
  BACKTEST_HORIZONS,
  computeCalibrationReport,
  evaluateSignalValidationTier,
  findConfidenceBucketIndex,
  FLAGSHIP_17_NSE_SYMBOLS,
  MIN_EVIDENCE_OOS_SAMPLES,
  precomputePointInTimeIndicators,
  reconstructPointInTimeSignal,
  runDeterministicValidationSuite,
  simulateSignalExecution,
  SURVIVORSHIP_DISCLOSURE,
  TRAIN_CUTOFF_DATE,
  type HistoricalDailyBar,
  type LoadedHistoricalSeries,
  type PointInTimeSignalEvaluation,
  type PrecomputedSeriesIndicators,
};

const HISTORY_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const RUN_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

interface YahooChart10YResponse {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        shortName?: string;
        longName?: string;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
        adjclose?: Array<{
          adjclose?: Array<number | null>;
        }>;
      };
      events?: {
        dividends?: Record<string, { amount?: number; date?: number }>;
        splits?: Record<string, { numerator?: number; denominator?: number; date?: number }>;
      };
    }>;
  };
}

const historyCache = new Map<string, { data: LoadedHistoricalSeries; expiresAt: number }>();
const runCache = new Map<string, { data: BacktestRunResult; expiresAt: number }>();

let latestCalibrationRun: BacktestRunResult | null = null;
let baselineWarmPromise: Promise<BacktestRunResult | null> | null = null;

async function fetchYahoo10YSeries(symbolInput: string): Promise<LoadedHistoricalSeries> {
  const symbol = resolveActiveMarketSymbol(symbolInput);
  const cached = historyCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const catalog = findCatalogEntry(symbol);
  const ticker = catalog?.ticker || symbol.replace(/\.(NS|BO)$/, '');
  const companyName = catalog?.name || ticker;
  const sector = catalog?.sector || (symbol.startsWith('^') ? 'Index' : 'Equities');

  const url = `${YAHOO_HOSTS[0]}/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?range=10y&interval=1d&includePrePost=false&events=div,split`;

  let payload: YahooChart10YResponse | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: YAHOO_HEADERS,
        signal: AbortSignal.timeout(12_000),
      });
      if (res.ok) {
        payload = (await res.json()) as YahooChart10YResponse;
        break;
      }
      if (res.status === 404) break;
    } catch {
      // retry with backoff
    }
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }

  const result = payload?.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];
  const adjCloses = result?.indicators?.adjclose?.[0]?.adjclose ?? [];
  const dividendEvents = Object.keys(result?.events?.dividends ?? {}).length;
  const splitEvents = Object.keys(result?.events?.splits ?? {}).length;

  const dedupedByDate = new Map<string, HistoricalDailyBar>();
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const close = quote?.close?.[i];
    if (
      typeof ts !== 'number' ||
      typeof close !== 'number' ||
      !Number.isFinite(close) ||
      close <= 0
    ) {
      continue;
    }
    const rawOpen = quote?.open?.[i];
    const rawHigh = quote?.high?.[i];
    const rawLow = quote?.low?.[i];
    const rawVol = quote?.volume?.[i];
    const rawAdj = adjCloses[i];

    const open =
      typeof rawOpen === 'number' && Number.isFinite(rawOpen) && rawOpen > 0 ? rawOpen : close;
    const highCandidate =
      typeof rawHigh === 'number' && Number.isFinite(rawHigh) && rawHigh > 0
        ? rawHigh
        : Math.max(open, close);
    const lowCandidate =
      typeof rawLow === 'number' && Number.isFinite(rawLow) && rawLow > 0
        ? rawLow
        : Math.min(open, close);
    const high = Math.max(highCandidate, open, close);
    const low = Math.min(lowCandidate, open, close);
    const adjClose =
      typeof rawAdj === 'number' && Number.isFinite(rawAdj) && rawAdj > 0 ? rawAdj : close;
    const volume =
      typeof rawVol === 'number' && Number.isFinite(rawVol) && rawVol >= 0 ? rawVol : 0;

    const date = toIsoDateFromEpochSec(ts);
    dedupedByDate.set(date, {
      date,
      timestamp: ts,
      open: round2(open),
      high: round2(high),
      low: round2(low),
      close: round2(close),
      adjClose: round3(adjClose),
      volume,
    });
  }

  const bars = Array.from(dedupedByDate.values()).sort((a, b) => a.date.localeCompare(b.date));

  let missingGapWarnings = 0;
  for (let i = 1; i < bars.length; i++) {
    if (daysBetweenIso(bars[i - 1].date, bars[i].date) > 12) {
      missingGapWarnings++;
    }
  }

  const startDate = bars.length > 0 ? bars[0].date : null;
  const endDate = bars.length > 0 ? bars[bars.length - 1].date : null;
  const historyYears =
    startDate && endDate ? round2(Math.max(0, daysBetweenIso(startDate, endDate) / 365.25)) : 0;

  let status: BacktestDataQualityItem['status'] = 'OK';
  let note = `${bars.length} daily bars · ${dividendEvents} dividends · ${splitEvents} splits`;
  if (bars.length < 240) {
    status = 'UNAVAILABLE';
    note =
      bars.length === 0
        ? 'No 10Y Yahoo Finance OHLCV history available for this symbol.'
        : `Insufficient history (${bars.length} sessions; minimum 240 required after 200-DMA warm-up).`;
  } else if (historyYears < 7.5) {
    status = 'PARTIAL_HISTORY';
    note = `Recent listing or partial Yahoo history (${historyYears.toFixed(1)} yrs, ${bars.length} bars).`;
  }

  const loaded: LoadedHistoricalSeries = {
    symbol,
    ticker,
    companyName: result?.meta?.shortName || companyName,
    sector,
    bars,
    dividendEvents,
    splitEvents,
    missingGapWarnings,
    quality: {
      symbol,
      ticker,
      status,
      barsCount: bars.length,
      startDate,
      endDate,
      historyYears,
      dividendEvents,
      splitEvents,
      missingGapWarnings,
      note,
    },
  };

  historyCache.set(symbol, { data: loaded, expiresAt: Date.now() + HISTORY_CACHE_TTL_MS });
  return loaded;
}

export async function run10YearBacktest(
  request: BacktestRunRequest = {}
): Promise<BacktestRunResult> {
  const universeMode: BacktestUniverseMode = request.universeMode || 'portfolio_plus_flagship';
  const samplingFrequency: BacktestSamplingFrequency = request.samplingFrequency || 'monthly';
  const costBps = clamp(typeof request.costBps === 'number' ? request.costBps : 15, 0, 100);
  const maxConcurrentPositions = clamp(
    typeof request.maxConcurrentPositions === 'number' ? request.maxConcurrentPositions : 10,
    3,
    20
  );

  const normalizedPortfolio = Array.from(
    new Set(
      (request.portfolioSymbols ?? [])
        .map((s) => resolveActiveMarketSymbol(String(s || '')))
        .filter((s) => s.length >= 2 && !s.startsWith('^'))
    )
  );
  const portfolioSet = new Set(normalizedPortfolio);

  const normalizedCustom = Array.from(
    new Set(
      (request.customSymbols ?? [])
        .map((s) => resolveActiveMarketSymbol(String(s || '')))
        .filter((s) => s.length >= 2 && !s.startsWith('^'))
    )
  );

  let targetSymbols: string[] = [];
  if (normalizedCustom.length > 0) {
    targetSymbols = normalizedCustom.slice(0, 30);
  } else if (universeMode === 'portfolio_only') {
    targetSymbols =
      normalizedPortfolio.length > 0
        ? normalizedPortfolio.slice(0, 30)
        : FLAGSHIP_17_NSE_SYMBOLS.slice();
  } else if (universeMode === 'flagship') {
    targetSymbols = FLAGSHIP_17_NSE_SYMBOLS.slice();
  } else {
    // portfolio_plus_flagship
    const merged = Array.from(new Set([...normalizedPortfolio, ...FLAGSHIP_17_NSE_SYMBOLS]));
    targetSymbols = merged.slice(0, 28);
  }

  const cacheKey = `${universeMode}|${samplingFrequency}|${costBps}|${maxConcurrentPositions}|${targetSymbols
    .slice()
    .sort()
    .join(',')}`;
  const cachedRun = runCache.get(cacheKey);
  if (cachedRun && cachedRun.expiresAt > Date.now()) {
    latestCalibrationRun = cachedRun.data;
    return cachedRun.data;
  }

  // Fetch Nifty 50 benchmark + all target equities with bounded concurrency
  const [niftySeries, stockSeriesList] = await Promise.all([
    fetchYahoo10YSeries('^NSEI'),
    runWithConcurrency(targetSymbols, 5, (sym) => fetchYahoo10YSeries(sym)),
  ]);

  const niftyBars = niftySeries.bars;
  const niftyByDate = new Map<string, number>();
  const niftyRetByDate = new Map<string, number>();
  const niftyInd = precomputePointInTimeIndicators(niftyBars);
  const niftyRet21ByDate = new Map<string, number>();
  const niftyRet63ByDate = new Map<string, number>();
  const niftyRet126ByDate = new Map<string, number>();

  for (let i = 0; i < niftyBars.length; i++) {
    const d = niftyBars[i].date;
    niftyByDate.set(d, niftyBars[i].close);
    if (i > 0 && niftyBars[i - 1].close > 0) {
      niftyRetByDate.set(d, (niftyBars[i].close - niftyBars[i - 1].close) / niftyBars[i - 1].close);
    }
    if (niftyInd.ret21[i] !== null) niftyRet21ByDate.set(d, niftyInd.ret21[i]!);
    if (niftyInd.ret63[i] !== null) niftyRet63ByDate.set(d, niftyInd.ret63[i]!);
    if (niftyInd.ret126[i] !== null) niftyRet126ByDate.set(d, niftyInd.ret126[i]!);
  }

  const validSeries = stockSeriesList.filter((s) => s.quality.status !== 'UNAVAILABLE');
  const allSignals: BacktestSignalRecord[] = [];
  const signalsBySymbol = new Map<string, BacktestSignalRecord[]>();

  for (const series of validSeries) {
    const ind = precomputePointInTimeIndicators(series.bars);
    const evalIndices = selectEvaluationIndices(series.bars, samplingFrequency);
    const stockSignals: BacktestSignalRecord[] = [];

    for (const idx of evalIndices) {
      const bar = series.bars[idx];
      const nextBar = series.bars[idx + 1];
      if (!bar || !nextBar || nextBar.open <= 0) continue;

      const betaEst = estimatePointInTimeBeta(series.bars, idx, niftyRetByDate);
      const evalRes = reconstructPointInTimeSignal({
        price: bar.close,
        sma20: ind.sma20[idx],
        sma50: ind.sma50[idx],
        sma200: ind.sma200[idx],
        ema20: ind.ema20[idx],
        rsi14: ind.rsi14[idx],
        vol30Ann: ind.vol30Ann[idx],
        ret21: ind.ret21[idx],
        ret63: ind.ret63[idx],
        ret126: ind.ret126[idx],
        high252: ind.high252[idx],
        low252: ind.low252[idx],
        niftyRet21: lookupNearestPriorValue(niftyRet21ByDate, bar.date),
        niftyRet63: lookupNearestPriorValue(niftyRet63ByDate, bar.date),
        niftyRet126: lookupNearestPriorValue(niftyRet126ByDate, bar.date),
        betaEst,
      });

      const outcomes: Record<string, BacktestSignalOutcome> = {};
      for (const h of BACKTEST_HORIZONS) {
        outcomes[String(h.days)] = simulateSignalExecution({
          bars: series.bars,
          signalIdx: idx,
          verdict: evalRes.verdict,
          targetPrice: evalRes.targetPrice,
          stopLossPrice: evalRes.stopLossPrice,
          horizonDays: h.days,
          horizonLabel: h.label,
          costBps,
          niftyByDate,
        });
      }

      const record: BacktestSignalRecord = {
        id: `${series.ticker}_${bar.date}`,
        symbol: series.symbol,
        ticker: series.ticker,
        companyName: series.companyName,
        sector: series.sector,
        signalDate: bar.date,
        entryDate: nextBar.date,
        entryPrice: nextBar.open,
        signalClosePrice: bar.close,
        verdict: evalRes.verdict,
        conviction: evalRes.conviction,
        rawConfidence: evalRes.rawConfidence,
        calibratedProb3M: null,
        targetPrice: evalRes.targetPrice,
        stopLossPrice: evalRes.stopLossPrice,
        rsi14: ind.rsi14[idx] !== null ? round2(ind.rsi14[idx]!) : null,
        betaEst: evalRes.betaEst,
        split: bar.date <= TRAIN_CUTOFF_DATE ? 'TRAIN' : 'OOS',
        outcomes,
      };

      stockSignals.push(record);
      allSignals.push(record);
    }

    signalsBySymbol.set(series.symbol, stockSignals);
  }

  // Calibration across all 6 horizons
  const calibrationByHorizon: Record<string, BacktestCalibrationReport> = {};
  for (const h of BACKTEST_HORIZONS) {
    calibrationByHorizon[String(h.days)] = computeCalibrationReport(allSignals, h.days, h.label);
  }

  // Stamp Train-fitted calibrated 3M win probability strictly onto OOS signals (never retroactively onto TRAIN dates)
  const cal3M = calibrationByHorizon['63'];
  if (cal3M) {
    for (const sig of allSignals) {
      if (sig.split === 'OOS') {
        const bIdx = findConfidenceBucketIndex(sig.rawConfidence);
        sig.calibratedProb3M = cal3M.buckets[bIdx]?.oosCalibratedProbPct ?? null;
      } else {
        sig.calibratedProb3M = null;
      }
    }
  }

  // Horizon summaries across all 6 horizons
  const horizonSummaries = BACKTEST_HORIZONS.map((h) =>
    buildHorizonSummary(allSignals, h.days, h.label)
  );

  // Per-stock scorecards
  const stockScorecards: BacktestStockScorecard[] = validSeries.map((series) => {
    const sList = signalsBySymbol.get(series.symbol) ?? [];
    const buys = sList.filter((s) => s.verdict === 'BUY');
    const holds = sList.filter((s) => s.verdict === 'HOLD');
    const exits = sList.filter((s) => s.verdict === 'EXIT');

    const winRateFor = (days: BacktestHorizonDays): number | null => {
      const resolved = buys.filter((s) => {
        const o = s.outcomes[String(days)];
        return (
          o &&
          o.status !== 'PENDING' &&
          o.status !== 'DATA_UNAVAILABLE' &&
          o.netTotalReturnPct !== null
        );
      });
      if (resolved.length === 0) return null;
      const wins = resolved.filter(
        (s) => (s.outcomes[String(days)].netTotalReturnPct ?? 0) > 0
      ).length;
      return round2((wins / resolved.length) * 100);
    };

    const resolved3M = buys.filter((s) => {
      const o = s.outcomes['63'];
      return (
        o &&
        o.status !== 'PENDING' &&
        o.status !== 'DATA_UNAVAILABLE' &&
        o.netTotalReturnPct !== null
      );
    });
    const resolved1Y = buys.filter((s) => {
      const o = s.outcomes['252'];
      return (
        o &&
        o.status !== 'PENDING' &&
        o.status !== 'DATA_UNAVAILABLE' &&
        o.netTotalReturnPct !== null
      );
    });
    const resolvedExits3M = exits.filter((s) => {
      const o = s.outcomes['63'];
      return (
        o &&
        o.status !== 'PENDING' &&
        o.status !== 'DATA_UNAVAILABLE' &&
        o.netTotalReturnPct !== null
      );
    });

    const netPrice3M = resolved3M.map((s) => s.outcomes['63'].netPriceReturnPct!);
    const netTotal3M = resolved3M.map((s) => s.outcomes['63'].netTotalReturnPct!);
    const excess3M = resolved3M
      .map((s) => s.outcomes['63'].excessReturnPct)
      .filter((v): v is number => v !== null);
    const dd3M = resolved3M
      .map((s) => s.outcomes['63'].maxDrawdownPct)
      .filter((v): v is number => v !== null);

    const netPrice1Y = resolved1Y.map((s) => s.outcomes['252'].netPriceReturnPct!);
    const netTotal1Y = resolved1Y.map((s) => s.outcomes['252'].netTotalReturnPct!);
    const excess1Y = resolved1Y
      .map((s) => s.outcomes['252'].excessReturnPct)
      .filter((v): v is number => v !== null);

    const winRate3M = winRateFor(63);
    const avgExcess3M = mean(excess3M) !== null ? round2(mean(excess3M)!) : null;
    const profitFactor3M = computeProfitFactor(netTotal3M);

    const targetHits3M = resolved3M.filter((s) => s.outcomes['63'].status === 'TARGET_HIT').length;
    const stopHits3M = resolved3M.filter(
      (s) => s.outcomes['63'].status === 'STOP_HIT' || s.outcomes['63'].status === 'BOTH_SAME_BAR'
    ).length;
    const exitAvoided3M = resolvedExits3M.filter(
      (s) => (s.outcomes['63'].netTotalReturnPct ?? 0) < 0
    ).length;

    return {
      symbol: series.symbol,
      ticker: series.ticker,
      companyName: series.companyName,
      sector: series.sector,
      historyYears: series.quality.historyYears,
      totalSignals: sList.length,
      buySignals: buys.length,
      holdSignals: holds.length,
      exitSignals: exits.length,
      winRate1M: winRateFor(21),
      winRate3M,
      winRate6M: winRateFor(126),
      winRate1Y: winRateFor(252),
      avgNetReturn3M: mean(netPrice3M) !== null ? round2(mean(netPrice3M)!) : null,
      avgTotalReturn3M: mean(netTotal3M) !== null ? round2(mean(netTotal3M)!) : null,
      avgExcessReturn3M: avgExcess3M,
      avgNetReturn1Y: mean(netPrice1Y) !== null ? round2(mean(netPrice1Y)!) : null,
      avgTotalReturn1Y: mean(netTotal1Y) !== null ? round2(mean(netTotal1Y)!) : null,
      avgExcessReturn1Y: mean(excess1Y) !== null ? round2(mean(excess1Y)!) : null,
      targetHitRate3M:
        resolved3M.length > 0 ? round2((targetHits3M / resolved3M.length) * 100) : null,
      stopHitRate3M: resolved3M.length > 0 ? round2((stopHits3M / resolved3M.length) * 100) : null,
      exitAvoidanceRate3M:
        resolvedExits3M.length > 0 ? round2((exitAvoided3M / resolvedExits3M.length) * 100) : null,
      profitFactor3M,
      maxDrawdown3M: mean(dd3M) !== null ? round2(mean(dd3M)!) : null,
      edgeTier: classifyStockEdgeTier(winRate3M, avgExcess3M, profitFactor3M),
      inUserPortfolio: portfolioSet.has(series.symbol),
    };
  });

  stockScorecards.sort((a, b) => (b.avgExcessReturn3M ?? -999) - (a.avgExcessReturn3M ?? -999));

  // Capital-constrained portfolio simulation vs Nifty 50
  const { equityCurve, metrics: portfolioMetrics } = simulatePortfolioEquityCurve({
    seriesList: validSeries,
    signals: allSignals,
    niftyBars,
    costBps,
    maxConcurrentPositions,
  });

  // Sort signals newest first for fast inspection
  allSignals.sort(
    (a, b) => b.signalDate.localeCompare(a.signalDate) || a.symbol.localeCompare(b.symbol)
  );

  const universeLabel =
    universeMode === 'portfolio_only'
      ? `My Portfolio (${validSeries.length} NSE)`
      : universeMode === 'flagship'
        ? `Flagship ${validSeries.length} NSE`
        : normalizedPortfolio.length > 0
          ? `Portfolio + Flagships (${validSeries.length} NSE)`
          : `Flagship ${validSeries.length} NSE`;

  const runResult: BacktestRunResult = {
    runId: `bt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: `${universeLabel} · ${costBps} bps`,
    methodology: 'TECH_RECONSTRUCTED_V1',
    algorithmVersion: BACKTEST_ALGORITHM_VERSION,
    methodologyNote:
      'Zero-look-ahead technical reconstruction (200-DMA warm-up, point-in-time Nifty 50 RS, T+1 open execution, STOP_FIRST same-bar rule, NSE slippage/STT drag, dividend-adjusted Total Return). Today’s fundamentals are excluded from historical dates to prevent look-ahead leakage. Calibration is fitted strictly on TRAIN (≤2023-12-31) and evaluated out-of-sample (2024+).',
    survivorshipDisclosure: SURVIVORSHIP_DISCLOSURE,
    universeMode,
    samplingFrequency,
    costBps,
    trainCutoffDate: TRAIN_CUTOFF_DATE,
    symbolsRequested: targetSymbols,
    symbolsEvaluated: validSeries.map((s) => s.symbol),
    portfolioMetrics,
    horizonSummaries,
    calibrationByHorizon,
    stockScorecards,
    equityCurve,
    signals: allSignals,
    totalSignalsGenerated: allSignals.length,
    dataQuality: stockSeriesList.map((s) => s.quality),
    computedAt: new Date().toISOString(),
  };

  runCache.set(cacheKey, { data: runResult, expiresAt: Date.now() + RUN_CACHE_TTL_MS });
  latestCalibrationRun = runResult;
  return runResult;
}

export async function ensureBaselineBacktest(): Promise<BacktestRunResult | null> {
  if (latestCalibrationRun) return latestCalibrationRun;
  if (!baselineWarmPromise) {
    baselineWarmPromise = run10YearBacktest({
      universeMode: 'flagship',
      samplingFrequency: 'monthly',
      costBps: 15,
    })
      .catch((err) => {
        console.warn('Baseline 10Y backtest warm-up failed:', err);
        return null;
      })
      .finally(() => {
        baselineWarmPromise = null;
      });
  }
  return baselineWarmPromise;
}

export async function getLiveCalibrationForSymbol(params: {
  symbol: string;
  rawConfidence: number;
  dataCompletenessPct?: number;
  waitMs?: number;
}): Promise<LiveCalibrationContext | null> {
  const sym = resolveActiveMarketSymbol(params.symbol);
  if (!sym || sym.startsWith('^')) return null;

  let run = latestCalibrationRun;
  if (!run) {
    const waitMs = params.waitMs ?? 2500;
    const warmPromise = ensureBaselineBacktest();
    if (waitMs > 0) {
      run = await Promise.race([
        warmPromise,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), waitMs)),
      ]);
    }
  }
  if (!run) return null;

  const cal3M = run.calibrationByHorizon['63'];
  const cal1Y = run.calibrationByHorizon['252'];
  if (!cal3M) return null;

  const bucketIdx = findConfidenceBucketIndex(params.rawConfidence);
  const bucket3M = cal3M.buckets[bucketIdx];
  const bucket1Y = cal1Y?.buckets[bucketIdx];
  const scorecard = run.stockScorecards.find((s) => s.symbol === sym) ?? null;

  const bucketOosCount = bucket3M?.oosCount ?? 0;
  const calibratedWinProb3M = bucket3M?.oosCalibratedProbPct ?? null;
  const startYear = run.portfolioMetrics.startDate
    ? run.portfolioMetrics.startDate.slice(0, 4)
    : '2016';
  const endYear = run.portfolioMetrics.endDate
    ? run.portfolioMetrics.endDate.slice(0, 4)
    : new Date().getUTCFullYear().toString();
  const oosStartYear = String(Number(run.trainCutoffDate.slice(0, 4)) + 1);

  const { validationTier, validationReason } = evaluateSignalValidationTier({
    calibratedWinProb3M,
    bucketOosCount,
    stockEdgeTier: scorecard?.edgeTier ?? null,
    dataCompletenessPct: params.dataCompletenessPct,
  });

  return {
    calibratedWinProb3M,
    calibratedWinProb1Y: bucket1Y?.oosCalibratedProbPct ?? null,
    calibratedCiLow3M: bucket3M?.oosCiLowPct ?? null,
    calibratedCiHigh3M: bucket3M?.oosCiHighPct ?? null,
    rawConfidenceBucket: bucket3M?.bucketLabel ?? '55–65',
    oosSampleCount: cal3M.oosSampleCount,
    bucketOosCount,
    bucketTrainCount: bucket3M?.trainCount ?? 0,
    bucketOosWinRate3M: bucket3M?.oosActualWinRatePct ?? null,
    stockBuySignalCount: scorecard?.buySignals ?? 0,
    stockEdgeTier: scorecard?.edgeTier ?? null,
    stockWinRate3M: scorecard?.winRate3M ?? null,
    stockExcessReturn3M: scorecard?.avgExcessReturn3M ?? null,
    stockProfitFactor: scorecard?.profitFactor3M ?? null,
    exitAvoidanceRate3M: scorecard?.exitAvoidanceRate3M ?? null,
    sampleHorizonLabel: `3M OOS (${oosStartYear}–${endYear})`,
    backtestPeriodLabel: `${startYear}–${endYear} (OOS ${oosStartYear}–${endYear})`,
    trainCutoffDate: run.trainCutoffDate,
    survivorshipDisclosure: run.survivorshipDisclosure ?? SURVIVORSHIP_DISCLOSURE,
    validationTier,
    validationReason,
    methodologyTag: 'TECH_RECONSTRUCTED_V1',
    sourceRunLabel: run.label,
  };
}
