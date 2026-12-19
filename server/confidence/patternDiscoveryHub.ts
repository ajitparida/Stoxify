import { INDIAN_STOCK_UNIVERSE } from '../indianMarketCatalog.ts';
import { runWithConcurrency } from '../lib/concurrency.ts';
import {
  getLiveResearchSignals,
  getQuote,
  getRawOhlcvCandles,
  getScreenerUniverse,
} from '../marketService.ts';
import {
  getLiveFundamentalsBatch,
  mergeQuoteWithFundamentals,
} from '../fundamentalsService.ts';
import type {
  LiveFundamentalsSnapshot,
  LiveResearchSignal,
  MarketQuote,
  MonthlyCohortEntry,
  MonthlyCohortGroup,
  PatternDiscoveryItem,
  PatternDiscoveryResponse,
  PatternId,
  WalkForwardStats,
} from '../../src/types/market.ts';
import {
  computeConfidenceBreakdown,
  PATTERN_METADATA,
  PATTERN_ORDER,
  round1,
  round2,
} from './confidencePillarsAndPatterns.ts';

// Technical indicator helpers on raw historical close slices (point-in-time, no lookahead)
function smaAt(closes: number[], endIdx: number, period: number): number | null {
  if (endIdx + 1 < period) return null;
  let sum = 0;
  for (let i = endIdx - period + 1; i <= endIdx; i++) {
    sum += closes[i];
  }
  return sum / period;
}

function rsiAt(closes: number[], endIdx: number): number | null {
  const period = 14;
  if (endIdx < period + 2) return null;
  const start = Math.max(1, endIdx - 60);
  let gains = 0;
  let losses = 0;
  for (let i = start; i < start + period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = start + period; i <= endIdx; i++) {
    const diff = closes[i] - closes[i - 1];
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(1));
}

function retAt(closes: number[], endIdx: number, lookback: number): number | null {
  if (endIdx < lookback) return null;
  const prev = closes[endIdx - lookback];
  if (!prev || prev <= 0) return null;
  return Number((((closes[endIdx] - prev) / prev) * 100).toFixed(2));
}

function formatMonthLabel(tsSec: number): { monthKey: string; monthLabel: string } {
  const d = new Date(tsSec * 1000);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  return { monthKey, monthLabel: `${monthNames[month]} ${year}` };
}

const PATTERN_HUB_TTL_MS = 6 * 60 * 60 * 1000;
let patternHubCache: { data: PatternDiscoveryResponse; expiresAt: number } | null = null;
let patternHubInFlight: Promise<PatternDiscoveryResponse> | null = null;

export async function getEnrichedScreenerUniverse(): Promise<MarketQuote[]> {
  const [rawStocks, niftyQuote] = await Promise.all([
    getScreenerUniverse(),
    getQuote('^NSEI'),
  ]);

  const fundamentalsMap = await getLiveFundamentalsBatch(
    rawStocks.map((s) => s.symbol),
    8
  );

  return rawStocks.map((stock) => {
    const fund = fundamentalsMap[stock.symbol.toUpperCase()] ?? null;
    const merged = mergeQuoteWithFundamentals(stock, fund);
    const confidence = computeConfidenceBreakdown({
      price: merged.price,
      sma50: merged.sma50,
      sma200: merged.sma200,
      fiftyTwoWeekHigh: merged.fiftyTwoWeekHigh,
      fiftyTwoWeekLow: merged.fiftyTwoWeekLow,
      rsi14: merged.rsi14,
      volumeRatio: merged.volumeRatio,
      dayChangePercent: merged.changePercent,
      return1M: merged.return1M,
      return3M: merged.return3M ?? null,
      return6M: merged.return6M,
      niftyReturn1M: niftyQuote?.return1M ?? null,
      niftyReturn3M: niftyQuote?.return3M ?? null,
      niftyReturn6M: niftyQuote?.return6M ?? null,
      sector: merged.sector,
      applyRiskDeductions: true,
      nextEarningsDate: merged.nextEarningsDate ?? null,
      daysToEarnings: merged.daysToEarnings ?? null,
      earningsRiskFlag: merged.earningsRiskFlag ?? false,
      fundamentalsSource: merged.fundamentalsSource ?? fund?.source ?? null,
      fundamentalDataDate:
        fund?.source === 'live_yahoo' && fund.fetchedAt ? fund.fetchedAt.slice(0, 10) : null,
      fundamentals: {
        trailingPE: merged.peRatio,
        forwardPE: merged.forwardPE,
        roePct: merged.roePct,
        roceProxyPct: merged.roce,
        revenueGrowthPct: merged.revenueGrowthPct,
        earningsGrowthPct: merged.earningsGrowthPct,
        operatingMarginPct: merged.operatingMarginPct,
        fcfMarginPct: fund?.fcfMarginPct ?? null,
        debtToEquity: merged.debtToEquity,
      },
    });

    return {
      ...merged,
      confidence,
    };
  });
}

async function buildPatternDiscoveryHub(): Promise<PatternDiscoveryResponse> {
  const enrichedStocks = await getEnrichedScreenerUniverse();
  const stockBySymbol = new Map(enrichedStocks.map((s) => [s.symbol.toUpperCase(), s]));

  // Fetch 3-year daily OHLCV for ^NSEI and the tracked NSE universe for walk-forward 1M & 3M validation
  const [niftyBars, universeSeries] = await Promise.all([
    getRawOhlcvCandles('^NSEI', '3y', '1d'),
    runWithConcurrency(INDIAN_STOCK_UNIVERSE, 8, async (item) => ({
      symbol: item.symbol.toUpperCase(),
      bars: await getRawOhlcvCandles(item.symbol, '3y', '1d'),
    })),
  ]);

  const niftyCloses = niftyBars.map((b) => b.close);
  const niftyDateToIdx = new Map<string, number>();
  niftyBars.forEach((b, idx) => {
    niftyDateToIdx.set(new Date(b.timestamp * 1000).toISOString().slice(0, 10), idx);
  });

  // Track walk-forward observations per pattern
  const wfBuckets: Record<PatternId, Array<{ fwd1M: number; fwd3M: number | null }>> = {
    high_confidence: [],
    fresh_upward_move: [],
    steady_upward_trend: [],
    strong_on_dip: [],
    momentum_reset: [],
    higher_fundamental: [],
  };

  // Track historical monthly cohorts (monthKey -> patternId -> entries)
  const historicalCohorts = new Map<
    string,
    { monthLabel: string; byPattern: Record<PatternId, MonthlyCohortEntry[]> }
  >();

  for (const { symbol, bars } of universeSeries) {
    if (bars.length < 235) continue;
    const stockMeta = stockBySymbol.get(symbol);
    if (!stockMeta) continue;

    const closes = bars.map((b) => b.close);
    const volumes = bars.map((b) => b.volume);

    // Find monthly checkpoint indices (first trading day of each calendar month where >=200 bars precede and >=21 bars follow)
    const checkpointIndices: Array<{ idx: number; monthKey: string; monthLabel: string }> = [];
    let lastMonthKey = '';
    for (let i = 205; i < bars.length - 21; i++) {
      const { monthKey, monthLabel } = formatMonthLabel(bars[i].timestamp);
      if (monthKey !== lastMonthKey) {
        lastMonthKey = monthKey;
        checkpointIndices.push({ idx: i, monthKey, monthLabel });
      }
    }

    // Keep the most recent 24 monthly checkpoints
    const recentCheckpoints = checkpointIndices.slice(-24);

    for (const cp of recentCheckpoints) {
      const i = cp.idx;
      const price = closes[i];
      const sma50 = smaAt(closes, i, 50);
      const sma200 = smaAt(closes, i, 200);
      const rsi14 = rsiAt(closes, i);
      const r1m = retAt(closes, i, 21);
      const r3m = retAt(closes, i, 63);
      const r6m = retAt(closes, i, 126);

      // 20-day average volume ratio strictly <= i
      let volSum = 0;
      const volStart = Math.max(0, i - 20);
      for (let v = volStart; v < i; v++) volSum += volumes[v];
      const avgVol = i > volStart ? volSum / (i - volStart) : 0;
      const volRatio = avgVol > 0 ? volumes[i] / avgVol : 1;

      const dateStr = new Date(bars[i].timestamp * 1000).toISOString().slice(0, 10);
      const niftyIdx = niftyDateToIdx.get(dateStr) ?? -1;
      const n1m = niftyIdx >= 21 ? retAt(niftyCloses, niftyIdx, 21) : null;
      const n3m = niftyIdx >= 63 ? retAt(niftyCloses, niftyIdx, 63) : null;
      const n6m = niftyIdx >= 126 ? retAt(niftyCloses, niftyIdx, 126) : null;

      // 52W high/low strictly <= i
      const lookStart = Math.max(0, i - 250);
      let hi52 = price;
      let lo52 = price;
      for (let k = lookStart; k <= i; k++) {
        if (closes[k] > hi52) hi52 = closes[k];
        if (closes[k] < lo52) lo52 = closes[k];
      }

      const dayChg =
        i > 0 && closes[i - 1] > 0 ? ((price - closes[i - 1]) / closes[i - 1]) * 100 : 0;

      const breakdown = computeConfidenceBreakdown({
        price,
        sma50,
        sma200,
        fiftyTwoWeekHigh: hi52,
        fiftyTwoWeekLow: lo52,
        rsi14,
        volumeRatio: volRatio,
        dayChangePercent: dayChg,
        return1M: r1m,
        return3M: r3m,
        return6M: r6m,
        niftyReturn1M: n1m,
        niftyReturn3M: n3m,
        niftyReturn6M: n6m,
        sector: stockMeta.sector,
        applyRiskDeductions: false,
        // Strictly omit live Yahoo fundamentals on historical dates to eliminate look-ahead bias
        fundamentals: null,
      });

      const fwd1M =
        i + 21 < closes.length && price > 0
          ? Number((((closes[i + 21] - price) / price) * 100).toFixed(2))
          : null;
      const fwd3M =
        i + 63 < closes.length && price > 0
          ? Number((((closes[i + 63] - price) / price) * 100).toFixed(2))
          : null;

      if (fwd1M === null) continue;

      for (const pat of breakdown.matchedPatterns) {
        wfBuckets[pat].push({ fwd1M, fwd3M });

        if (!historicalCohorts.has(cp.monthKey)) {
          historicalCohorts.set(cp.monthKey, {
            monthLabel: cp.monthLabel,
            byPattern: {
              high_confidence: [],
              fresh_upward_move: [],
              steady_upward_trend: [],
              strong_on_dip: [],
              momentum_reset: [],
              higher_fundamental: [],
            },
          });
        }
        historicalCohorts.get(cp.monthKey)!.byPattern[pat].push({
          symbol: stockMeta.symbol,
          ticker: stockMeta.ticker,
          companyName: stockMeta.shortName,
          exchange: stockMeta.exchange === 'BSE' ? 'BSE' : 'NSE',
          sector: stockMeta.sector,
          confidenceScore: breakdown.overallScore,
          return1M: fwd1M,
          return3M: fwd3M,
          ltp: stockMeta.price,
          nextEarningsDate: stockMeta.nextEarningsDate ?? null,
          daysToEarnings: stockMeta.daysToEarnings ?? null,
          earningsRiskFlag: Boolean(stockMeta.earningsRiskFlag),
          breakdown,
        });
      }
    }
  }

  const nowEpochSec = Math.floor(Date.now() / 1000);
  const currentMonth = formatMonthLabel(nowEpochSec);

  const sortedHistoricalKeys = Array.from(historicalCohorts.keys())
    .filter((k) => k < currentMonth.monthKey)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 3);

  const patterns: PatternDiscoveryItem[] = PATTERN_ORDER.map((patId) => {
    const meta = PATTERN_METADATA[patId];
    const obs = wfBuckets[patId];
    const obs3M = obs.filter((o): o is { fwd1M: number; fwd3M: number } => o.fwd3M !== null);

    const winRate1M =
      obs.length > 0 ? round1((obs.filter((o) => o.fwd1M > 0).length / obs.length) * 100) : null;
    const avgReturn1M =
      obs.length > 0 ? round2(obs.reduce((sum, o) => sum + o.fwd1M, 0) / obs.length) : null;
    const winRate3M =
      obs3M.length > 0
        ? round1((obs3M.filter((o) => o.fwd3M > 0).length / obs3M.length) * 100)
        : null;
    const avgReturn3M =
      obs3M.length > 0
        ? round2(obs3M.reduce((sum, o) => sum + o.fwd3M, 0) / obs3M.length)
        : null;

    const liveMatches = enrichedStocks
      .filter((s) => s.confidence?.matchedPatterns.includes(patId))
      .sort((a, b) => (b.confidence?.overallScore ?? 0) - (a.confidence?.overallScore ?? 0));

    const latestEntries: MonthlyCohortEntry[] = liveMatches.map((s) => ({
      symbol: s.symbol,
      ticker: s.ticker,
      companyName: s.shortName,
      exchange: s.exchange === 'BSE' ? 'BSE' : 'NSE',
      sector: s.sector,
      confidenceScore: s.confidence?.overallScore ?? 50,
      return1M: s.return1M,
      return3M: s.return3M ?? null,
      ltp: s.price,
      nextEarningsDate: s.nextEarningsDate ?? null,
      daysToEarnings: s.daysToEarnings ?? null,
      earningsRiskFlag: Boolean(s.earningsRiskFlag),
      breakdown: s.confidence,
    }));

    const cohorts: MonthlyCohortGroup[] = [];
    if (latestEntries.length > 0) {
      cohorts.push({
        monthKey: currentMonth.monthKey,
        monthLabel: currentMonth.monthLabel,
        isLatest: true,
        entries: latestEntries,
      });
    }

    for (const mKey of sortedHistoricalKeys) {
      const bucket = historicalCohorts.get(mKey);
      if (!bucket) continue;
      const list = bucket.byPattern[patId]
        .slice()
        .sort((a, b) => b.confidenceScore - a.confidenceScore)
        .slice(0, 8);
      if (list.length > 0) {
        cohorts.push({
          monthKey: mKey,
          monthLabel: bucket.monthLabel,
          isLatest: false,
          entries: list,
        });
      }
    }

    const upcomingEarningsCount = liveMatches.filter((s) => s.earningsRiskFlag).length;

    return {
      id: patId,
      title: meta.title,
      subtitle: meta.subtitle,
      ruleSummary: meta.ruleSummary,
      liveCount: liveMatches.length,
      liveSymbols: liveMatches.map((s) => s.symbol),
      hasUpcomingEarningsAlert: upcomingEarningsCount > 0,
      upcomingEarningsCount,
      walkForward: {
        sampleCount: obs.length,
        winRate1M,
        avgReturn1M,
        winRate3M,
        avgReturn3M,
        lookbackMonths: 24,
        basisNote:
          patId === 'higher_fundamental'
            ? 'Live-only fundamental screen: historical point-in-time financial statements are excluded to prevent look-ahead bias.'
            : 'Walk-forward monthly NSE OHLCV simulation (point-in-time technical & Nifty 50 relative strength rules, live fundamentals excluded to prevent look-ahead bias).',
      },
      monthlyCohorts: cohorts,
    };
  });

  return {
    patterns,
    benchmarkSymbol: '^NSEI',
    universeCount: enrichedStocks.length,
    computedAt: new Date().toISOString(),
  };
}

export async function getPatternDiscoveryHub(
  forceRefresh = false
): Promise<PatternDiscoveryResponse> {
  if (!forceRefresh && patternHubCache && patternHubCache.expiresAt > Date.now()) {
    return patternHubCache.data;
  }

  if (!patternHubInFlight) {
    patternHubInFlight = buildPatternDiscoveryHub()
      .then((data) => {
        patternHubCache = {
          data,
          expiresAt: Date.now() + PATTERN_HUB_TTL_MS,
        };
        return data;
      })
      .finally(() => {
        patternHubInFlight = null;
      });
  }

  return patternHubInFlight;
}

export async function getEnrichedResearchSignals(): Promise<LiveResearchSignal[]> {
  const [baseSignals, niftyQuote, patternHub] = await Promise.all([
    getLiveResearchSignals(),
    getQuote('^NSEI'),
    getPatternDiscoveryHub().catch(() => null),
  ]);

  const fundamentalsMap = await getLiveFundamentalsBatch(
    baseSignals.map((s) => s.symbol),
    6
  );

  const walkForwardByPattern = new Map<PatternId, WalkForwardStats>();
  for (const pat of patternHub?.patterns ?? []) {
    walkForwardByPattern.set(pat.id, pat.walkForward);
  }

  return baseSignals.map((sig) => {
    const fund: LiveFundamentalsSnapshot | null =
      fundamentalsMap[sig.symbol.toUpperCase()] ?? null;
    const mergedQuote = sig.liveQuote ? mergeQuoteWithFundamentals(sig.liveQuote, fund) : null;

    if (!mergedQuote) {
      return {
        ...sig,
        liveQuote: null,
        fundamentals: fund,
      };
    }

    const confidence = computeConfidenceBreakdown({
      price: mergedQuote.price,
      sma50: mergedQuote.sma50,
      sma200: mergedQuote.sma200,
      fiftyTwoWeekHigh: mergedQuote.fiftyTwoWeekHigh,
      fiftyTwoWeekLow: mergedQuote.fiftyTwoWeekLow,
      rsi14: mergedQuote.rsi14,
      volumeRatio: mergedQuote.volumeRatio,
      dayChangePercent: mergedQuote.changePercent,
      return1M: mergedQuote.return1M,
      return3M: mergedQuote.return3M ?? null,
      return6M: mergedQuote.return6M,
      niftyReturn1M: niftyQuote?.return1M ?? null,
      niftyReturn3M: niftyQuote?.return3M ?? null,
      niftyReturn6M: niftyQuote?.return6M ?? null,
      sector: mergedQuote.sector,
      applyRiskDeductions: true,
      nextEarningsDate: mergedQuote.nextEarningsDate ?? null,
      daysToEarnings: mergedQuote.daysToEarnings ?? null,
      earningsRiskFlag: mergedQuote.earningsRiskFlag ?? false,
      fundamentalsSource: mergedQuote.fundamentalsSource ?? fund?.source ?? null,
      fundamentalDataDate:
        fund?.source === 'live_yahoo' && fund.fetchedAt ? fund.fetchedAt.slice(0, 10) : null,
      fundamentals: {
        trailingPE: mergedQuote.peRatio,
        forwardPE: mergedQuote.forwardPE,
        roePct: mergedQuote.roePct,
        roceProxyPct: mergedQuote.roce,
        revenueGrowthPct: mergedQuote.revenueGrowthPct,
        earningsGrowthPct: mergedQuote.earningsGrowthPct,
        operatingMarginPct: mergedQuote.operatingMarginPct,
        fcfMarginPct: fund?.fcfMarginPct ?? null,
        debtToEquity: mergedQuote.debtToEquity,
      },
    });

    const primaryPattern: PatternId = confidence.primaryPattern ?? 'high_confidence';
    const walkForward =
      walkForwardByPattern.get(primaryPattern) ??
      walkForwardByPattern.get('high_confidence') ??
      null;

    // Unify signal action with calibrated net Confidence Score & imminent earnings protection
    const dte = mergedQuote.daysToEarnings;
    const isImminentEarningsLowConf =
      typeof dte === 'number' && dte >= 0 && dte <= 5 && confidence.overallScore < 65;
    const unifiedAction: 'BUY' | 'HOLD' =
      sig.action === 'BUY' && (confidence.overallScore < 52 || isImminentEarningsLowConf)
        ? 'HOLD'
        : sig.action;

    return {
      ...sig,
      action: unifiedAction,
      liveQuote: { ...mergedQuote, confidence },
      confidence,
      primaryPattern,
      walkForward,
      fundamentals: fund,
    };
  });
}
