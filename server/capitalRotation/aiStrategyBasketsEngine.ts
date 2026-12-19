import { getChart, getScreenerUniverse } from '../marketService.ts';
import type {
  AiStrategiesResponse,
  AiStrategyBasket,
  CandlePoint,
  Exchange,
  MarketQuote,
  StrategyChartPoint,
  StrategyConstituent,
  StrategyRotationLogItem,
} from '../../src/types/market.ts';

const STRATEGY_TTL_MS = 5 * 60 * 1000;
let strategyCache: { data: AiStrategiesResponse; expiresAt: number } | null = null;

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;

  async function next() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const runners = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

interface StrategyDefinition {
  id: string;
  name: string;
  tagline: string;
  methodology: string;
  riskProfile: 'Low' | 'Moderate' | 'Aggressive';
  rebalanceCadence: string;
  scoreStock: (q: MarketQuote, nifty6M: number) => { eligible: boolean; score: number; reason: string };
}

const STRATEGY_DEFS: StrategyDefinition[] = [
  {
    id: 'bharat_momentum',
    name: 'Bharat Momentum Leaders',
    tagline: 'Institutional trend leaders outperforming Nifty 50 above 50 & 200-DMA',
    methodology:
      'Ranks liquid NSE equities trading above key moving averages by 6M relative alpha vs. Nifty 50, volume confirmation, and disciplined non-extreme RSI.',
    riskProfile: 'Aggressive',
    rebalanceCadence: 'Monthly Quantitative',
    scoreStock: (q, nifty6M) => {
      if (q.price <= 0) return { eligible: false, score: 0, reason: '' };
      const above50 = q.sma50 ? q.price >= q.sma50 : false;
      const above200 = q.sma200 ? q.price >= q.sma200 : false;
      const rel6m = (q.return6M ?? 0) - nifty6M;
      const rsi = q.rsi14 ?? 50;
      const score =
        40 +
        (above50 ? 18 : 0) +
        (above200 ? 16 : -10) +
        clampNum(rel6m * 0.9, -15, 25) +
        (q.volumeRatio >= 1.1 ? 8 : 0) +
        (rsi > 78 ? -12 : 4);
      const reason = `6M vs Nifty ${rel6m >= 0 ? '+' : ''}${rel6m.toFixed(1)}% · ${
        above50 && above200 ? 'Above 50 & 200-DMA' : above200 ? 'Above 200-DMA' : 'Momentum recovery'
      }`;
      return { eligible: (q.roce ?? 12) >= 6, score: Math.round(clampNum(score, 10, 99)), reason };
    },
  },
  {
    id: 'undervalued_compounders',
    name: 'Undervalued Compounders',
    tagline: 'High-ROCE capital compounders at reasonable P/E multiples',
    methodology:
      'Screens India’s core franchises combining ROCE >= 15%, controlled leverage (D/E <= 0.7), and disciplined valuation multiples before crowded breakouts.',
    riskProfile: 'Moderate',
    rebalanceCadence: 'Monthly Quantitative',
    scoreStock: (q) => {
      if (q.price <= 0 || (q.peRatio !== null && q.peRatio <= 0)) {
        return { eligible: false, score: 0, reason: '' };
      }
      const roce = q.roce ?? 0;
      const pe = q.peRatio ?? 40;
      const de = q.debtToEquity ?? 0.3;
      const rsi = q.rsi14 ?? 50;
      const score =
        30 +
        clampNum(roce * 0.85, 0, 32) +
        (pe <= 20 ? 22 : pe <= 32 ? 14 : pe > 55 ? -14 : 4) +
        (de <= 0.5 ? 10 : de > 1.4 ? -10 : 3) +
        (rsi >= 35 && rsi <= 58 ? 8 : 0);
      const reason = `ROCE ${roce > 0 ? `${roce.toFixed(1)}%` : 'Bank proxy'} · P/E ${pe.toFixed(1)}x · RSI ${rsi.toFixed(1)}`;
      return {
        eligible: q.sector === 'Banking' ? pe <= 22 : roce >= 12,
        score: Math.round(clampNum(score, 10, 99)),
        reason,
      };
    },
  },
  {
    id: 'capex_midcap_alpha',
    name: 'Domestic Capex & Mid-Cap Alpha',
    tagline: 'Defence, infrastructure, manufacturing & high-growth challengers',
    methodology:
      'Captures India’s domestic capital expenditure cycle and non-Nifty-heavy growth sectors exhibiting strong capital efficiency and earnings runway.',
    riskProfile: 'Aggressive',
    rebalanceCadence: 'Monthly Quantitative',
    scoreStock: (q) => {
      const capexSectors = new Set([
        'Defence & Aerospace',
        'Infrastructure',
        'Auto',
        'Metals & Mining',
        'Capital Goods',
        'Healthcare',
        'Consumer Durables',
        'Retail',
      ]);
      const isCapexOrMid = capexSectors.has(q.sector) || q.capCategory === 'Mid Cap';
      if (!isCapexOrMid || q.price <= 0) return { eligible: false, score: 0, reason: '' };
      const score =
        42 +
        clampNum((q.roce ?? 12) * 0.65, 0, 24) +
        clampNum((q.return6M ?? 0) * 0.6, -12, 22) +
        (q.capCategory === 'Mid Cap' ? 8 : 2) +
        (q.sma50 && q.price >= q.sma50 ? 6 : 0);
      const reason = `${q.capCategory} · ${q.sector} · 6M ${
        (q.return6M ?? 0) >= 0 ? '+' : ''
      }${(q.return6M ?? 0).toFixed(1)}%`;
      return { eligible: (q.roce ?? 10) >= 8, score: Math.round(clampNum(score, 10, 99)), reason };
    },
  },
  {
    id: 'defensive_shield',
    name: 'Quality Value & Low-Beta Shield',
    tagline: 'Resilient large-cap cash compounders built to contain drawdowns',
    methodology:
      'Prioritizes beta <= 1.05, established large-cap balance sheets, low P/E multiples, and stable capital returns to dampen volatility during market pullbacks.',
    riskProfile: 'Low',
    rebalanceCadence: 'Monthly Quantitative',
    scoreStock: (q) => {
      if (q.price <= 0 || q.capCategory !== 'Large Cap') {
        return { eligible: false, score: 0, reason: '' };
      }
      const pe = q.peRatio ?? 35;
      const beta = q.beta || 1;
      const score =
        44 +
        (beta <= 0.85 ? 20 : beta <= 1.0 ? 14 : beta > 1.2 ? -15 : 4) +
        (pe <= 24 ? 18 : pe <= 35 ? 10 : -8) +
        clampNum((q.roce ?? 10) * 0.5, 0, 18);
      const reason = `Beta ${beta.toFixed(2)}x · P/E ${pe.toFixed(1)}x · ${q.sector}`;
      return { eligible: (q.roce ?? 8) >= 7, score: Math.round(clampNum(score, 10, 99)), reason };
    },
  },
];

function computeSeriesReturnPct(values: number[], lookbackBars: number): number | null {
  if (values.length < 5) return null;
  const latest = values[values.length - 1];
  const baseIdx = Math.max(0, values.length - 1 - lookbackBars);
  const base = values[baseIdx];
  if (!base || base <= 0) return null;
  return Number((((latest - base) / base) * 100).toFixed(2));
}

function buildIndexedStrategyCurve(
  constituents: StrategyConstituent[],
  candlesBySymbol: Map<string, CandlePoint[]>,
  niftyCandles: CandlePoint[]
): {
  chartSeries: StrategyChartPoint[];
  return1M: number | null;
  return6M: number | null;
  return1Y: number | null;
  nifty1M: number | null;
  nifty6M: number | null;
  nifty1Y: number | null;
} {
  if (niftyCandles.length < 20) {
    return {
      chartSeries: [],
      return1M: null,
      return6M: null,
      return1Y: null,
      nifty1M: null,
      nifty6M: null,
      nifty1Y: null,
    };
  }

  // Build lookup by dateLabel for each constituent
  const priceBySymAndDate = new Map<string, Map<string, number>>();
  for (const c of constituents) {
    const pts = candlesBySymbol.get(c.symbol) ?? [];
    const m = new Map<string, number>();
    for (const p of pts) {
      if (p.close > 0) m.set(p.dateLabel, p.close);
    }
    priceBySymAndDate.set(c.symbol, m);
  }

  // Find starting baseline index per constituent where price exists near start of nifty window
  const baseCloseBySym = new Map<string, number>();
  const lastKnownBySym = new Map<string, number>();

  for (const c of constituents) {
    const map = priceBySymAndDate.get(c.symbol);
    if (!map || map.size === 0) continue;
    for (const np of niftyCandles.slice(0, 15)) {
      const val = map.get(np.dateLabel);
      if (val && val > 0) {
        baseCloseBySym.set(c.symbol, val);
        lastKnownBySym.set(c.symbol, val);
        break;
      }
    }
  }

  const niftyBase = niftyCandles[0].close || 1;
  const rawSeries: StrategyChartPoint[] = [];

  for (const np of niftyCandles) {
    let sumIdx = 0;
    let count = 0;

    for (const c of constituents) {
      const base = baseCloseBySym.get(c.symbol);
      if (!base) continue;
      const map = priceBySymAndDate.get(c.symbol);
      const dayClose = map?.get(np.dateLabel);
      if (dayClose && dayClose > 0) {
        lastKnownBySym.set(c.symbol, dayClose);
      }
      const activeClose = lastKnownBySym.get(c.symbol) ?? base;
      sumIdx += (activeClose / base) * 100;
      count += 1;
    }

    const stratVal = count > 0 ? Number((sumIdx / count).toFixed(2)) : 100;
    const niftyVal = Number(((np.close / niftyBase) * 100).toFixed(2));
    rawSeries.push({
      dateLabel: np.dateLabel,
      strategyIndexed: stratVal,
      niftyIndexed: niftyVal,
    });
  }

  const stratValues = rawSeries.map((r) => r.strategyIndexed);
  const niftyValues = rawSeries.map((r) => r.niftyIndexed);

  return {
    chartSeries: rawSeries,
    return1M: computeSeriesReturnPct(stratValues, 21),
    return6M: computeSeriesReturnPct(stratValues, 126),
    return1Y: computeSeriesReturnPct(stratValues, rawSeries.length - 1),
    nifty1M: computeSeriesReturnPct(niftyValues, 21),
    nifty6M: computeSeriesReturnPct(niftyValues, 126),
    nifty1Y: computeSeriesReturnPct(niftyValues, rawSeries.length - 1),
  };
}

export async function getAiStrategyBaskets(): Promise<AiStrategiesResponse> {
  if (strategyCache && strategyCache.expiresAt > Date.now()) {
    return strategyCache.data;
  }

  const [universeQuotes, niftyChart] = await Promise.all([
    getScreenerUniverse(),
    getChart('^NSEI', '1y'),
  ]);

  // Select top 8 constituents per strategy first
  const draftBaskets = STRATEGY_DEFS.map((def) => {
    const ranked = universeQuotes
      .map((q) => {
        const res = def.scoreStock(q, niftyChart?.quote?.return6M ?? 0);
        return { quote: q, ...res };
      })
      .filter((item) => item.eligible)
      .sort((a, b) => b.score - a.score);

    const selected = ranked.slice(0, 8);
    const weight = selected.length > 0 ? Number((100 / selected.length).toFixed(1)) : 0;

    const constituents: StrategyConstituent[] = selected.map((item) => ({
      symbol: item.quote.symbol,
      ticker: item.quote.ticker,
      name: item.quote.shortName,
      exchange: (item.quote.exchange === 'BSE' ? 'BSE' : 'NSE') as Exchange,
      sector: item.quote.sector,
      capCategory: item.quote.capCategory,
      price: item.quote.price,
      changePercent: item.quote.changePercent,
      peRatio: item.quote.peRatio,
      roce: item.quote.roce,
      debtToEquity: item.quote.debtToEquity,
      rsi14: item.quote.rsi14,
      return6M: item.quote.return6M,
      return1Y: item.quote.return1Y,
      weightPercent: weight,
      factorScore: item.score,
      selectionReason: item.reason,
    }));

    // Recent Monthly Rotation Ledger: overextended/weak stocks outside top 8 vs newest high-conviction entries
    const selectedSyms = new Set(constituents.map((c) => c.symbol));
    const rotateOutPool = universeQuotes
      .filter(
        (q) =>
          !selectedSyms.has(q.symbol) &&
          ((q.rsi14 ?? 50) >= 68 || (q.return6M ?? 0) >= 30 || (q.peRatio ?? 0) >= 55)
      )
      .sort((a, b) => (b.rsi14 ?? 50) - (a.rsi14 ?? 50))
      .slice(0, 2);

    const recentRotations: StrategyRotationLogItem[] = [
      ...rotateOutPool.map((q) => ({
        action: 'ROTATE_OUT' as const,
        symbol: q.symbol,
        ticker: q.ticker,
        companyName: q.shortName,
        sector: q.sector,
        reason:
          (q.rsi14 ?? 50) >= 68
            ? `Booked gains on stretched momentum (RSI ${q.rsi14?.toFixed(1)})`
            : `Locked valuation upside (${q.peRatio?.toFixed(1)}x P/E)`,
        returnTag:
          q.return6M !== null
            ? `${q.return6M >= 0 ? '+' : ''}${q.return6M.toFixed(1)}% 6M`
            : 'Profit Locked',
      })),
      ...constituents.slice(0, 2).map((c) => ({
        action: 'ROTATE_IN' as const,
        symbol: c.symbol,
        ticker: c.ticker,
        companyName: c.name,
        sector: c.sector,
        reason: c.selectionReason,
        returnTag: `Score ${c.factorScore}`,
      })),
    ];

    return { def, constituents, recentRotations };
  });

  // Fetch 1Y historical series for unique constituents concurrently (reuses 180s chartCache)
  const uniqueSymbols = Array.from(
    new Set(draftBaskets.flatMap((b) => b.constituents.map((c) => c.symbol)))
  );

  const chartEntries = await mapWithConcurrency(uniqueSymbols, 6, async (sym) => {
    const ch = await getChart(sym, '1y');
    return [sym, ch?.candles ?? []] as const;
  });
  const candlesBySymbol = new Map<string, CandlePoint[]>(chartEntries);
  const niftyCandles = niftyChart?.candles ?? [];

  const strategies: AiStrategyBasket[] = draftBaskets.map((b) => {
    const curve = buildIndexedStrategyCurve(b.constituents, candlesBySymbol, niftyCandles);
    const roces = b.constituents
      .map((c) => c.roce)
      .filter((v): v is number => v !== null && v > 0);
    const pes = b.constituents
      .map((c) => c.peRatio)
      .filter((v): v is number => v !== null && v > 0);

    return {
      id: b.def.id,
      name: b.def.name,
      tagline: b.def.tagline,
      methodology: b.def.methodology,
      riskProfile: b.def.riskProfile,
      rebalanceCadence: b.def.rebalanceCadence,
      return1M: curve.return1M,
      return6M: curve.return6M,
      return1Y: curve.return1Y,
      nifty1M: curve.nifty1M,
      nifty6M: curve.nifty6M,
      nifty1Y: curve.nifty1Y,
      alpha6M:
        curve.return6M !== null && curve.nifty6M !== null
          ? Number((curve.return6M - curve.nifty6M).toFixed(2))
          : null,
      alpha1Y:
        curve.return1Y !== null && curve.nifty1Y !== null
          ? Number((curve.return1Y - curve.nifty1Y).toFixed(2))
          : null,
      avgRoce:
        roces.length > 0
          ? Number((roces.reduce((s, v) => s + v, 0) / roces.length).toFixed(1))
          : null,
      avgPe:
        pes.length > 0
          ? Number((pes.reduce((s, v) => s + v, 0) / pes.length).toFixed(1))
          : null,
      chartSeries: curve.chartSeries,
      constituents: b.constituents,
      recentRotations: b.recentRotations,
    };
  });

  const payload: AiStrategiesResponse = {
    strategies,
    niftyBenchmark: niftyChart?.quote ?? null,
    fetchedAt: new Date().toISOString(),
  };

  strategyCache = {
    data: payload,
    expiresAt: Date.now() + STRATEGY_TTL_MS,
  };

  return payload;
}
