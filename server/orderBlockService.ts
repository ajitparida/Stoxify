import { runWithConcurrency } from './lib/concurrency.ts';
import { YAHOO_HEADERS, YAHOO_HOSTS } from './lib/yahoo.ts';
import { findCatalogEntry, resolveActiveMarketSymbol } from './marketService.ts';
import type {
  CandlePoint,
  ObBias,
  ObChartResponse,
  ObScanCandidate,
  ObScanResponse,
  ObSectorBreadth,
  ObTimeframe,
} from '../src/types/market.ts';
import {
  EXPANDED_FNO_UNIVERSE,
  formatIstLabel,
  getIstDateKey,
  normalizeSectorName,
  round2,
  TIMEFRAME_SPECS,
  type FnoStockMeta,
  type RawSeriesResult,
} from './orderBlocks/fnoUniverse.ts';
import { analyzeSmcPriceAction } from './orderBlocks/smcPriceActionEngine.ts';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const barSeriesCache = new Map<string, CacheEntry<RawSeriesResult>>();
const chartResponseCache = new Map<string, CacheEntry<ObChartResponse>>();
const scanCache = new Map<string, CacheEntry<ObScanResponse>>();
const inFlightOhlcv = new Map<string, Promise<RawSeriesResult | null>>();
const inFlightScan = new Map<string, Promise<ObScanResponse>>();

interface YahooChartPayload {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        shortName?: string;
        longName?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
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
      };
    }>;
  };
}

async function fetchSymbolOhlcv(
  rawSymbol: string,
  timeframe: ObTimeframe,
  forceRefresh = false
): Promise<RawSeriesResult | null> {
  const symbol = resolveActiveMarketSymbol(rawSymbol);
  const spec = TIMEFRAME_SPECS[timeframe];
  const cacheKey = `${symbol}:${timeframe}`;
  const now = Date.now();
  const cached = barSeriesCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.data;
  }

  // Coalesce concurrent upstream requests for the same symbol+timeframe
  const existingInFlight = inFlightOhlcv.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const fetchPromise = (async (): Promise<RawSeriesResult | null> => {
    const pathAndQuery = `/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?range=${encodeURIComponent(spec.yahooRange)}&interval=${encodeURIComponent(
      spec.yahooInterval
    )}&includePrePost=false`;

    for (let attempt = 0; attempt < YAHOO_HOSTS.length; attempt++) {
      try {
        const res = await fetch(`${YAHOO_HOSTS[attempt]}${pathAndQuery}`, {
          headers: YAHOO_HEADERS,
          signal: AbortSignal.timeout(4800),
        });
        if (!res.ok) continue;
        const payload = (await res.json()) as YahooChartPayload;
        const result = payload.chart?.result?.[0];
        if (!result) continue;

        const tsArr = result.timestamp ?? [];
        const q = result.indicators?.quote?.[0];
        const opens = q?.open ?? [];
        const highs = q?.high ?? [];
        const lows = q?.low ?? [];
        const closes = q?.close ?? [];
        const volumes = q?.volume ?? [];

        const candles: CandlePoint[] = [];
        for (let i = 0; i < tsArr.length; i++) {
          const o = opens[i];
          const h = highs[i];
          const l = lows[i];
          const c = closes[i];
          if (
            typeof o === 'number' &&
            typeof h === 'number' &&
            typeof l === 'number' &&
            typeof c === 'number' &&
            Number.isFinite(o) &&
            Number.isFinite(h) &&
            Number.isFinite(l) &&
            Number.isFinite(c) &&
            o > 0 &&
            h > 0 &&
            l > 0 &&
            c > 0
          ) {
            const ts = tsArr[i];
            const v = volumes[i];
            candles.push({
              timestamp: ts,
              dateLabel: formatIstLabel(ts, timeframe),
              open: Number(o.toFixed(2)),
              high: Number(h.toFixed(2)),
              low: Number(l.toFixed(2)),
              close: Number(c.toFixed(2)),
              volume: typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0,
              ema20: null,
              sma50: null,
            });
          }
        }

        if (candles.length < 18) return null;
        const trimmed = candles.slice(-spec.maxBars);
        const lastBar = trimmed[trimmed.length - 1];
        const meta = result.meta;
        const ltp =
          typeof meta?.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
            ? Number(meta.regularMarketPrice.toFixed(2))
            : lastBar.close;

        // Determine previous trading day close accurately from bars
        const lastDateKey = getIstDateKey(lastBar.timestamp);
        let prevClose =
          typeof meta?.previousClose === 'number' && meta.previousClose > 0
            ? meta.previousClose
            : typeof meta?.chartPreviousClose === 'number' && meta.chartPreviousClose > 0
              ? meta.chartPreviousClose
              : trimmed[0].close;

        if (timeframe === '1d' && trimmed.length >= 2) {
          prevClose = trimmed[trimmed.length - 2].close;
        } else {
          for (let i = trimmed.length - 2; i >= 0; i--) {
            if (getIstDateKey(trimmed[i].timestamp) !== lastDateKey) {
              prevClose = trimmed[i].close;
              break;
            }
          }
        }

        const catalog = findCatalogEntry(symbol);
        const companyName =
          catalog?.name || meta?.longName || meta?.shortName || symbol.replace(/\.(NS|BO)$/, '');

        const out: RawSeriesResult = {
          symbol,
          companyName,
          ltp,
          prevClose: Number(prevClose.toFixed(2)),
          candles: trimmed,
        };
        barSeriesCache.set(cacheKey, { data: out, expiresAt: Date.now() + spec.ttlMs });
        return out;
      } catch {
        // try secondary Yahoo host
      }
    }
    return cached?.data ?? null;
  })();

  inFlightOhlcv.set(cacheKey, fetchPromise);
  try {
    return await fetchPromise;
  } finally {
    if (inFlightOhlcv.get(cacheKey) === fetchPromise) {
      inFlightOhlcv.delete(cacheKey);
    }
  }
}

export async function scanOrderBlocks(params: {
  timeframe: ObTimeframe;
  portfolioSymbols?: string[];
  watchlistSymbols?: string[];
  forceRefresh?: boolean;
}): Promise<ObScanResponse> {
  const { timeframe, portfolioSymbols = [], watchlistSymbols = [], forceRefresh = false } = params;

  const portfolioSet = new Set(
    portfolioSymbols.map((s) => resolveActiveMarketSymbol(s)).filter(Boolean)
  );
  const watchlistSet = new Set(
    watchlistSymbols.map((s) => resolveActiveMarketSymbol(s)).filter(Boolean)
  );

  // Build scan list: expanded F&O leaders + any extra user portfolio/watchlist symbols
  const metaMap = new Map<string, FnoStockMeta>();
  for (const item of EXPANDED_FNO_UNIVERSE) {
    metaMap.set(item.symbol, item);
  }
  for (const sym of [...portfolioSet, ...watchlistSet]) {
    if (sym.startsWith('^')) continue;
    if (!metaMap.has(sym)) {
      const cat = findCatalogEntry(sym);
      metaMap.set(sym, {
        symbol: sym,
        ticker: sym.replace(/\.(NS|BO)$/, ''),
        companyName: cat?.name || sym.replace(/\.(NS|BO)$/, ''),
        sector: normalizeSectorName(cat?.sector || 'Portfolio'),
      });
    }
  }

  const scanList = Array.from(metaMap.values());
  const cacheKey = `${timeframe}:${Array.from(portfolioSet).sort().join(',')}:${Array.from(watchlistSet).sort().join(',')}`;
  const now = Date.now();
  const cached = scanCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.data;
  }

  // Stale-While-Revalidate: return recently expired cache (< 3m stale) immediately and refresh in background
  const runFreshScan = async (): Promise<ObScanResponse> => {
    const existing = inFlightScan.get(cacheKey);
    if (existing) return existing;

    const job = (async (): Promise<ObScanResponse> => {
      const ttlMs = TIMEFRAME_SPECS[timeframe].ttlMs;
      const computedIso = new Date().toISOString();

      const analyzed = await runWithConcurrency(scanList, 18, async (meta) => {
        const series = await fetchSymbolOhlcv(meta.symbol, timeframe, forceRefresh);
        if (!series) return null;
        const smc = analyzeSmcPriceAction(series, timeframe);
        const lastBar = series.candles[series.candles.length - 1];
        const activeObs = smc.orderBlocks.filter((o) => o.status !== 'MITIGATED');

        // Pre-populate chartResponseCache so opening/hovering any stock's chart is <5ms
        const chartPayload: ObChartResponse = {
          symbol: meta.symbol,
          ticker: meta.ticker,
          companyName: series.companyName || meta.companyName,
          sector: meta.sector,
          timeframe,
          ltp: smc.ltp,
          dayChangePct: smc.dayChangePct,
          moveFromOpenPct: smc.moveFromOpenPct,
          bias: smc.bias,
          institutionalScore: smc.institutionalScore,
          cleanMoveRatio: smc.cleanMoveRatio,
          atr14: smc.atr14,
          candles: series.candles,
          orderBlocks: smc.orderBlocks,
          fairValueGaps: smc.fairValueGaps,
          liquidityLevels: smc.liquidityLevels,
          structureBreaks: smc.structureBreaks,
          tradePlan: smc.tradePlan,
          liquidityTrap: smc.liquidityTrap,
          liquidityTrapLabel: smc.liquidityTrapLabel,
          lastStructureBreak: smc.lastStructureBreak,
          computedAt: computedIso,
        };
        chartResponseCache.set(`${meta.symbol}:${timeframe}`, {
          data: chartPayload,
          expiresAt: Date.now() + ttlMs,
        });

        const candidate: ObScanCandidate = {
          symbol: meta.symbol,
          ticker: meta.ticker,
          companyName: series.companyName || meta.companyName,
          sector: meta.sector,
          isPortfolioHolding: portfolioSet.has(meta.symbol),
          isWatchlist: watchlistSet.has(meta.symbol),
          ltp: smc.ltp,
          openPrice: smc.openPrice,
          prevClose: smc.prevClose,
          dayChangePct: smc.dayChangePct,
          moveFromOpenPct: smc.moveFromOpenPct,
          volumeRatio: smc.volumeRatio,
          bias: smc.bias,
          institutionalScore: smc.institutionalScore,
          cleanMoveRatio: smc.cleanMoveRatio,
          activeOrderBlock: smc.activeOrderBlock,
          activeObCount: activeObs.length,
          distanceToZonePct: smc.distanceToZonePct,
          inZoneNow: smc.inZoneNow,
          liquidityTrap: smc.liquidityTrap,
          liquidityTrapLabel: smc.liquidityTrapLabel,
          lastStructureBreak: smc.lastStructureBreak,
          activeFvgCount: smc.fairValueGaps.filter((f) => !f.filled).length,
          tradePlan: smc.tradePlan,
          lastBarLabel: lastBar.dateLabel,
        };
        return candidate;
      });

      const allCandidates = analyzed.filter((x): x is ObScanCandidate => x !== null);

      let advancingCount = 0;
      let decliningCount = 0;
      let neutralCount = 0;
      let activeBullishObCount = 0;
      let activeBearishObCount = 0;
      let liquidityTrapsCount = 0;

      const sectorGroups = new Map<string, ObScanCandidate[]>();

      for (const c of allCandidates) {
        if (c.dayChangePct > 0.15) advancingCount++;
        else if (c.dayChangePct < -0.15) decliningCount++;
        else neutralCount++;

        if (c.activeOrderBlock && c.activeOrderBlock.status !== 'MITIGATED') {
          if (c.activeOrderBlock.type === 'BULLISH') activeBullishObCount++;
          else activeBearishObCount++;
        }
        if (c.liquidityTrap === 'BULL_TRAP_SWEEP' || c.liquidityTrap === 'BEAR_TRAP_SWEEP') {
          liquidityTrapsCount++;
        }

        const bucket = sectorGroups.get(c.sector) ?? [];
        bucket.push(c);
        sectorGroups.set(c.sector, bucket);
      }

      const sectorBreadth: ObSectorBreadth[] = Array.from(sectorGroups.entries())
        .map(([sector, list]) => {
          const bull = list.filter((c) => c.dayChangePct > 0.15);
          const bear = list.filter((c) => c.dayChangePct < -0.15);
          const avgMovePct = round2(
            list.reduce((sum, c) => sum + c.dayChangePct, 0) / Math.max(1, list.length)
          );
          const topBull = [...list].sort((a, b) => b.dayChangePct - a.dayChangePct)[0];
          const topBear = [...list].sort((a, b) => a.dayChangePct - b.dayChangePct)[0];
          return {
            sector,
            totalCount: list.length,
            bullishCount: bull.length,
            bearishCount: bear.length,
            neutralCount: list.length - bull.length - bear.length,
            avgMovePct,
            topBullTicker: topBull && topBull.dayChangePct > 0 ? topBull.ticker : null,
            topBearTicker: topBear && topBear.dayChangePct < 0 ? topBear.ticker : null,
          };
        })
        .sort((a, b) => b.avgMovePct - a.avgMovePct);

      const marketBias: ObBias =
        advancingCount >= decliningCount * 1.15
          ? 'BULLISH'
          : decliningCount >= advancingCount * 1.15
            ? 'BEARISH'
            : 'NEUTRAL';

      const bullishBoard = allCandidates
        .filter((c) => c.bias === 'BULLISH' || (c.bias === 'NEUTRAL' && c.dayChangePct >= 0))
        .sort((a, b) => {
          if (b.institutionalScore !== a.institutionalScore) {
            return b.institutionalScore - a.institutionalScore;
          }
          return b.dayChangePct - a.dayChangePct;
        });

      const bearishBoard = allCandidates
        .filter((c) => c.bias === 'BEARISH' || (c.bias === 'NEUTRAL' && c.dayChangePct < 0))
        .sort((a, b) => {
          if (b.institutionalScore !== a.institutionalScore) {
            return b.institutionalScore - a.institutionalScore;
          }
          return a.dayChangePct - b.dayChangePct;
        });

      const response: ObScanResponse = {
        timeframe,
        scannedCount: allCandidates.length,
        advancingCount,
        decliningCount,
        neutralCount,
        marketBias,
        activeBullishObCount,
        activeBearishObCount,
        liquidityTrapsCount,
        sectorBreadth,
        bullishBoard,
        bearishBoard,
        allCandidates,
        computedAt: computedIso,
      };

      scanCache.set(cacheKey, {
        data: response,
        expiresAt: Date.now() + ttlMs,
      });
      return response;
    })();

    inFlightScan.set(cacheKey, job);
    try {
      return await job;
    } finally {
      if (inFlightScan.get(cacheKey) === job) {
        inFlightScan.delete(cacheKey);
      }
    }
  };

  if (!forceRefresh && cached && now - cached.expiresAt < 180_000) {
    void runFreshScan().catch(() => {});
    return cached.data;
  }

  return runFreshScan();
}

export async function getOrderBlockChart(
  rawSymbol: string,
  timeframe: ObTimeframe,
  forceRefresh = false
): Promise<ObChartResponse | null> {
  const symbol = resolveActiveMarketSymbol(rawSymbol);
  const cacheKey = `${symbol}:${timeframe}`;
  const now = Date.now();
  const cachedChart = chartResponseCache.get(cacheKey);
  if (!forceRefresh && cachedChart && cachedChart.expiresAt > now) {
    return cachedChart.data;
  }

  const series = await fetchSymbolOhlcv(symbol, timeframe, forceRefresh);
  if (!series) return cachedChart?.data ?? null;

  const smc = analyzeSmcPriceAction(series, timeframe);
  const catalog = findCatalogEntry(symbol);
  const fnoEntry = EXPANDED_FNO_UNIVERSE.find((f) => f.symbol === symbol);

  const response: ObChartResponse = {
    symbol,
    ticker: symbol.replace(/\.(NS|BO)$/, ''),
    companyName: series.companyName || catalog?.name || fnoEntry?.companyName || symbol,
    sector: fnoEntry?.sector || normalizeSectorName(catalog?.sector || 'NSE F&O'),
    timeframe,
    ltp: smc.ltp,
    dayChangePct: smc.dayChangePct,
    moveFromOpenPct: smc.moveFromOpenPct,
    bias: smc.bias,
    institutionalScore: smc.institutionalScore,
    cleanMoveRatio: smc.cleanMoveRatio,
    atr14: smc.atr14,
    candles: series.candles,
    orderBlocks: smc.orderBlocks,
    fairValueGaps: smc.fairValueGaps,
    liquidityLevels: smc.liquidityLevels,
    structureBreaks: smc.structureBreaks,
    tradePlan: smc.tradePlan,
    liquidityTrap: smc.liquidityTrap,
    liquidityTrapLabel: smc.liquidityTrapLabel,
    lastStructureBreak: smc.lastStructureBreak,
    computedAt: new Date().toISOString(),
  };

  chartResponseCache.set(cacheKey, {
    data: response,
    expiresAt: Date.now() + TIMEFRAME_SPECS[timeframe].ttlMs,
  });
  return response;
}
