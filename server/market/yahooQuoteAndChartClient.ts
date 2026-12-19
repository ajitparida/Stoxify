import {
  computeEMA as computeEMASeries,
  computeRSI14,
  computeSMA as computeSMASeries,
  computeSMALatest as computeSMA,
} from '../lib/indicators.ts';
import { runWithConcurrency } from '../lib/concurrency.ts';
import { YAHOO_HEADERS, YAHOO_HOSTS } from '../lib/yahoo.ts';
import {
  findCatalogEntry,
  pctReturn,
  resolveActiveMarketSymbol,
} from './symbolCatalogAndRemap.ts';
import { searchIndianStocks } from './marketSearch.ts';
import type {
  CandlePoint,
  ChartRange,
  ChartResponse,
  Exchange,
  MarketQuote,
} from '../../src/types/market.ts';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const QUOTE_TTL_MS = 25_000;
const CHART_TTL_MS = 180_000;

const quoteCache = new Map<string, CacheEntry<MarketQuote>>();
const chartCache = new Map<string, CacheEntry<ChartResponse>>();

export interface RawOhlcvBar {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const rawOhlcvCache = new Map<string, CacheEntry<RawOhlcvBar[]>>();

interface YahooChartPayload {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        shortName?: string;
        longName?: string;
        exchangeName?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        fiftyTwoWeekHigh?: number;
        fiftyTwoWeekLow?: number;
        regularMarketVolume?: number;
        marketState?: string;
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
      events?: {
        dividends?: Record<
          string,
          {
            amount?: number;
            date?: number;
          }
        >;
      };
    }>;
  };
}

async function fetchYahooChartRaw(
  symbol: string,
  range: string,
  interval: string,
  includeDividends = false
): Promise<NonNullable<NonNullable<YahooChartPayload['chart']>['result']>[0] | null> {
  const eventsParam = includeDividends ? '&events=div' : '';
  const pathAndQuery = `/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}&includePrePost=false${eventsParam}`;

  for (let attempt = 0; attempt < YAHOO_HOSTS.length; attempt++) {
    const url = `${YAHOO_HOSTS[attempt]}${pathAndQuery}`;
    try {
      const res = await fetch(url, {
        headers: YAHOO_HEADERS,
        signal: AbortSignal.timeout(7500),
      });
      if (res.ok) {
        const json = (await res.json()) as YahooChartPayload;
        const result = json.chart?.result?.[0] ?? null;
        if (result) return result;
      }
      // Don't retry definitive 404 symbol-not-found on the second host if Yahoo returned structured 404
      if (res.status === 404) return null;
    } catch {
      // Retry on alternate Yahoo host after brief backoff
    }
    if (attempt < YAHOO_HOSTS.length - 1) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  return null;
}

function buildQuoteFromDailyResult(
  symbol: string,
  result: NonNullable<NonNullable<YahooChartPayload['chart']>['result']>[0]
): MarketQuote | null {
  const meta = result.meta;
  if (!meta) return null;

  const quoteObj = result.indicators?.quote?.[0];
  const rawCloses = quoteObj?.close ?? [];
  const rawVolumes = quoteObj?.volume ?? [];

  const validCloses: number[] = [];
  const validVolumes: number[] = [];

  for (let i = 0; i < rawCloses.length; i++) {
    const c = rawCloses[i];
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
      validCloses.push(c);
      const v = rawVolumes[i];
      validVolumes.push(typeof v === 'number' && Number.isFinite(v) ? v : 0);
    }
  }

  const price =
    typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
      ? meta.regularMarketPrice
      : validCloses[validCloses.length - 1] ?? 0;

  if (price <= 0) return null;

  const prevClose =
    typeof meta.chartPreviousClose === 'number' && meta.chartPreviousClose > 0
      ? meta.chartPreviousClose
      : validCloses.length >= 2
      ? validCloses[validCloses.length - 2]
      : price;

  // For range=1y, meta.chartPreviousClose is 1 year ago; previous trading day close is validCloses[length-2]
  const dayPrevClose =
    validCloses.length >= 2
      ? validCloses[validCloses.length - 2]
      : prevClose;

  const effectivePrev =
    typeof meta.previousClose === 'number' && meta.previousClose > 0
      ? meta.previousClose
      : dayPrevClose;

  const change = Number((price - effectivePrev).toFixed(2));
  const changePercent =
    effectivePrev > 0 ? Number(((change / effectivePrev) * 100).toFixed(2)) : 0;

  const recent20Vols = validVolumes.slice(-21, -1);
  const avgVol20d =
    recent20Vols.length > 0
      ? Math.round(recent20Vols.reduce((a, b) => a + b, 0) / recent20Vols.length)
      : 0;

  const latestVol =
    typeof meta.regularMarketVolume === 'number' && meta.regularMarketVolume > 0
      ? meta.regularMarketVolume
      : validVolumes[validVolumes.length - 1] ?? 0;

  const volumeRatio =
    avgVol20d > 0 ? Number((latestVol / avgVol20d).toFixed(2)) : 1;

  const catalog = findCatalogEntry(symbol);
  const upperSymbol = (meta.symbol || symbol).toUpperCase();
  const exchange: Exchange | 'INDEX' = upperSymbol.startsWith('^')
    ? 'INDEX'
    : upperSymbol.endsWith('.BO')
    ? 'BSE'
    : 'NSE';

  const ticker =
    catalog?.ticker ?? upperSymbol.replace(/\.(NS|BO)$/, '').replace(/^\^/, '');

  const minClose = validCloses.length > 0 ? Math.min(...validCloses) : price;
  const maxClose = validCloses.length > 0 ? Math.max(...validCloses) : price;

  // Compute trailing 12-month cash dividends from Yahoo Finance events.dividends
  const divEntries = Object.values(result.events?.dividends ?? {})
    .filter((d) => typeof d.amount === 'number' && Number.isFinite(d.amount) && d.amount > 0)
    .sort((a, b) => (a.date ?? 0) - (b.date ?? 0));

  const annualDividendPerShare = Number(
    divEntries.reduce((sum, d) => sum + (d.amount ?? 0), 0).toFixed(2)
  );
  const dividendYield =
    price > 0 && annualDividendPerShare > 0
      ? Number(((annualDividendPerShare / price) * 100).toFixed(2))
      : 0;
  const latestDiv = divEntries.length > 0 ? divEntries[divEntries.length - 1] : null;
  const lastDividendDate =
    latestDiv?.date && Number.isFinite(latestDiv.date)
      ? new Date(latestDiv.date * 1000).toISOString().slice(0, 10)
      : null;
  const lastDividendAmount =
    latestDiv?.amount !== undefined ? Number(latestDiv.amount.toFixed(2)) : null;

  return {
    symbol: upperSymbol,
    ticker,
    shortName: catalog?.name || meta.shortName || meta.longName || ticker,
    exchange,
    sector: catalog?.sector || 'Equities',
    capCategory: catalog?.capCategory || 'Mid Cap',
    price: Number(price.toFixed(2)),
    previousClose: Number(effectivePrev.toFixed(2)),
    change,
    changePercent,
    dayHigh: Number((meta.regularMarketDayHigh ?? price).toFixed(2)),
    dayLow: Number((meta.regularMarketDayLow ?? price).toFixed(2)),
    fiftyTwoWeekHigh: Number((meta.fiftyTwoWeekHigh ?? maxClose).toFixed(2)),
    fiftyTwoWeekLow: Number((meta.fiftyTwoWeekLow ?? minClose).toFixed(2)),
    volume: latestVol,
    avgVolume20d: avgVol20d,
    volumeRatio,
    sma50: computeSMA(validCloses, 50),
    sma200: computeSMA(validCloses, 200),
    rsi14: computeRSI14(validCloses),
    return1M: pctReturn(validCloses, 21),
    return3M: pctReturn(validCloses, 63),
    return6M: pctReturn(validCloses, 126),
    return1Y: pctReturn(validCloses, Math.min(250, validCloses.length - 1)),
    peRatio: catalog?.peRatio ?? null,
    roce: catalog?.roce ?? null,
    debtToEquity: catalog?.debtToEquity ?? null,
    beta: catalog?.beta ?? 1.0,
    annualDividendPerShare,
    dividendYield,
    lastDividendDate,
    lastDividendAmount,
    dividendPayoutCount1Y: divEntries.length,
    marketState: meta.marketState || 'CLOSED',
    updatedAt: new Date().toISOString(),
  };
}

async function fetchSingleCandidateQuote(candidate: string): Promise<MarketQuote | null> {
  const raw1y = await fetchYahooChartRaw(candidate, '1y', '1d', true);
  if (raw1y) {
    const parsed = buildQuoteFromDailyResult(candidate, raw1y);
    if (parsed) return parsed;
  }
  // Lightweight 5d fallback handles newly listed stocks or transient 1y payload failures
  const raw5d = await fetchYahooChartRaw(candidate, '5d', '1d', false);
  if (raw5d) {
    const parsed = buildQuoteFromDailyResult(candidate, raw5d);
    if (parsed) return parsed;
  }
  return null;
}

export async function getQuote(
  symbol: string,
  forceRefresh = false
): Promise<MarketQuote | null> {
  const normalized = resolveActiveMarketSymbol(symbol);
  if (!normalized) return null;

  const cached = quoteCache.get(normalized);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Build candidate symbol list with automatic Indian exchange fallback (.NS <-> .BO)
  const candidates: string[] = [];
  if (normalized.startsWith('^')) {
    candidates.push(normalized);
  } else if (normalized.endsWith('.NS')) {
    candidates.push(normalized, `${normalized.slice(0, -3)}.BO`);
  } else if (normalized.endsWith('.BO')) {
    candidates.push(normalized, `${normalized.slice(0, -3)}.NS`);
  } else if (normalized.includes('.')) {
    candidates.push(normalized);
  } else {
    // Bare ticker without suffix (e.g. RELIANCE, HDFCBANK): prefer NSE then BSE
    candidates.push(`${normalized}.NS`, `${normalized}.BO`, normalized);
  }

  for (const cand of candidates) {
    const parsed = await fetchSingleCandidateQuote(cand);
    if (parsed) {
      const entry = { data: parsed, expiresAt: Date.now() + QUOTE_TTL_MS };
      quoteCache.set(normalized, entry);
      quoteCache.set(parsed.symbol.toUpperCase(), entry);
      return parsed;
    }
  }

  // Last-resort lookup via Yahoo Finance Indian search if ticker was renamed or abbreviated
  if (!normalized.startsWith('^')) {
    const bare = normalized.replace(/\.(NS|BO)$/, '');
    if (bare.length >= 2) {
      try {
        const matches = await searchIndianStocks(bare);
        for (const m of matches.slice(0, 2)) {
          if (candidates.includes(m.symbol)) continue;
          const parsed = await fetchSingleCandidateQuote(m.symbol);
          if (parsed) {
            const entry = { data: parsed, expiresAt: Date.now() + QUOTE_TTL_MS };
            quoteCache.set(normalized, entry);
            quoteCache.set(parsed.symbol.toUpperCase(), entry);
            return parsed;
          }
        }
      } catch {
        // Ignore search fallback errors
      }
    }
  }

  // Fallback to stale cache if upstream temporarily throttles
  if (cached) {
    return { ...cached.data, isCachedFallback: true };
  }

  return null;
}

export async function getQuotes(
  symbols: string[],
  forceRefresh = false
): Promise<Record<string, MarketQuote>> {
  const unique = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
  );
  const fetched = await runWithConcurrency(unique, 6, async (sym) => ({
    sym,
    quote: await getQuote(sym, forceRefresh),
  }));

  const map: Record<string, MarketQuote> = {};
  for (const entry of fetched) {
    if (entry.quote) {
      map[entry.sym] = entry.quote;
      const resolvedKey = entry.quote.symbol.toUpperCase();
      if (!map[resolvedKey]) {
        map[resolvedKey] = entry.quote;
      }
    }
  }
  return map;
}

function formatDateLabel(tsSec: number, range: ChartRange): string {
  const d = new Date(tsSec * 1000);
  if (range === '1d' || range === '5d') {
    return d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  if (range === 'max') {
    return d.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      year: 'numeric',
    });
  }
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: range === '1y' || range === '3y' || range === '5y' ? '2-digit' : undefined,
  });
}

export async function getChart(
  symbol: string,
  range: ChartRange = '6mo'
): Promise<ChartResponse | null> {
  const normalized = resolveActiveMarketSymbol(symbol);
  const cacheKey = `${normalized}:${range}`;
  const cached = chartCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const intervalMap: Record<ChartRange, string> = {
    '1d': '5m',
    '5d': '15m',
    '1mo': '1d',
    '6mo': '1d',
    '1y': '1d',
    '3y': '1d',
    '5y': '1wk',
    max: '1mo',
  };

  const [rawRange, quote] = await Promise.all([
    fetchYahooChartRaw(normalized, range, intervalMap[range]),
    getQuote(normalized),
  ]);

  if (!rawRange || !quote) {
    return cached ? cached.data : null;
  }

  const timestamps = rawRange.timestamp ?? [];
  const q = rawRange.indicators?.quote?.[0];
  const opens = q?.open ?? [];
  const highs = q?.high ?? [];
  const lows = q?.low ?? [];
  const closes = q?.close ?? [];
  const volumes = q?.volume ?? [];

  const points: Array<{
    timestamp: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  }> = [];

  for (let i = 0; i < timestamps.length; i++) {
    const c = closes[i];
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
      points.push({
        timestamp: timestamps[i],
        open: Number(((opens[i] ?? c) as number).toFixed(2)),
        high: Number(((highs[i] ?? c) as number).toFixed(2)),
        low: Number(((lows[i] ?? c) as number).toFixed(2)),
        close: Number(c.toFixed(2)),
        volume:
          typeof volumes[i] === 'number' && Number.isFinite(volumes[i])
            ? (volumes[i] as number)
            : 0,
      });
    }
  }

  const closeArr = points.map((p) => p.close);
  const sma50Series = computeSMASeries(
    closeArr,
    Math.min(50, Math.max(10, Math.floor(closeArr.length / 3)))
  );
  const ema20Series = computeEMASeries(
    closeArr,
    Math.min(20, Math.max(5, Math.floor(closeArr.length / 6)))
  );

  const candles: CandlePoint[] = points.map((p, idx) => ({
    ...p,
    dateLabel: formatDateLabel(p.timestamp, range),
    sma50: sma50Series[idx],
    ema20: ema20Series[idx],
  }));

  const response: ChartResponse = {
    symbol: normalized,
    range,
    quote,
    candles,
  };

  chartCache.set(cacheKey, {
    data: response,
    expiresAt: Date.now() + CHART_TTL_MS,
  });

  return response;
}

export async function getRawOhlcvCandles(
  symbol: string,
  range: string,
  interval: string
): Promise<RawOhlcvBar[]> {
  const normalized = symbol.trim().toUpperCase();
  const cacheKey = `${normalized}:${range}:${interval}`;
  const cached = rawOhlcvCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const rawRange = await fetchYahooChartRaw(normalized, range, interval);
  if (!rawRange) {
    return cached ? cached.data : [];
  }

  const timestamps = rawRange.timestamp ?? [];
  const q = rawRange.indicators?.quote?.[0];
  const opens = q?.open ?? [];
  const highs = q?.high ?? [];
  const lows = q?.low ?? [];
  const closes = q?.close ?? [];
  const volumes = q?.volume ?? [];

  const bars: RawOhlcvBar[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const c = closes[i];
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
      bars.push({
        timestamp: timestamps[i],
        open: Number(((opens[i] ?? c) as number).toFixed(2)),
        high: Number(((highs[i] ?? c) as number).toFixed(2)),
        low: Number(((lows[i] ?? c) as number).toFixed(2)),
        close: Number(c.toFixed(2)),
        volume:
          typeof volumes[i] === 'number' && Number.isFinite(volumes[i])
            ? (volumes[i] as number)
            : 0,
      });
    }
  }

  rawOhlcvCache.set(cacheKey, {
    data: bars,
    expiresAt: Date.now() + CHART_TTL_MS,
  });
  return bars;
}
