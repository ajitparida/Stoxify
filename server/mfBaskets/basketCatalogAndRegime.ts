import { YAHOO_HEADERS, YAHOO_HOSTS } from '../lib/yahoo.ts';
import type {
  MfBasketSleeveKey,
  MfBasketTemplateId,
  MfMarketRegime,
  MfMarketRegimeSnapshot,
} from '../../src/types/market.ts';
import { fetchMfSchemeSeries } from '../mutualFundService.ts';

export interface SleeveSeed {
  sleeveKey: MfBasketSleeveKey;
  label: string;
  assetClass: 'Equity' | 'Gold' | 'Debt';
  schemeCode: string;
  fallbackName: string;
  fallbackHouse: string;
  fallbackCategory: string;
  color: string;
}

export const DEFAULT_MF_BASKET_SLEEVES: SleeveSeed[] = [
  {
    sleeveKey: 'nifty50',
    label: 'Nifty 50',
    assetClass: 'Equity',
    schemeCode: '120716',
    fallbackName: 'UTI Nifty 50 Index Fund - Direct Plan - Growth',
    fallbackHouse: 'UTI Mutual Fund',
    fallbackCategory: 'Index / ETF',
    color: '#059669',
  },
  {
    sleeveKey: 'niftyNext50',
    label: 'Nifty Next 50',
    assetClass: 'Equity',
    schemeCode: '143341',
    fallbackName: 'UTI - Nifty Next 50 Index Fund - Direct Plan - Growth',
    fallbackHouse: 'UTI Mutual Fund',
    fallbackCategory: 'Index / ETF',
    color: '#0d9488',
  },
  {
    sleeveKey: 'midcap150',
    label: 'Nifty Midcap 150',
    assetClass: 'Equity',
    schemeCode: '147622',
    fallbackName: 'Motilal Oswal Nifty Midcap 150 Index Fund - Direct Plan - Growth',
    fallbackHouse: 'Motilal Oswal Mutual Fund',
    fallbackCategory: 'Mid Cap',
    color: '#0284c7',
  },
  {
    sleeveKey: 'smallcap250',
    label: 'Nifty Smallcap 250',
    assetClass: 'Equity',
    schemeCode: '147623',
    fallbackName: 'Motilal Oswal Nifty Smallcap 250 Index Fund - Direct Plan - Growth',
    fallbackHouse: 'Motilal Oswal Mutual Fund',
    fallbackCategory: 'Small Cap',
    color: '#4f46e5',
  },
  {
    sleeveKey: 'gold',
    label: 'Gold',
    assetClass: 'Gold',
    schemeCode: '119132',
    fallbackName: 'HDFC Gold ETF Fund of Fund - Direct Plan - Growth Option',
    fallbackHouse: 'HDFC Mutual Fund',
    fallbackCategory: 'Gold',
    color: '#d97706',
  },
  {
    sleeveKey: 'debt',
    label: 'Debt',
    assetClass: 'Debt',
    schemeCode: '118987',
    fallbackName: 'HDFC Corporate Bond Fund - Direct Plan - Growth Option',
    fallbackHouse: 'HDFC Mutual Fund',
    fallbackCategory: 'Debt / Corporate Bond',
    color: '#64748b',
  },
];

export interface DailyPoint {
  date: string;
  timestamp: number;
  close: number;
}

export interface RegimeWeightsMap {
  BULL: Record<string, number>;
  SIDEWAYS: Record<string, number>;
  DEFENSIVE: Record<string, number>;
}

export interface BasketTemplateDef {
  id: string;
  templateId: Exclude<MfBasketTemplateId, 'custom'>;
  name: string;
  horizonLabel: string;
  tagline: string;
  benchmarkLabel: string;
  benchmarkType: 'nifty500' | 'hybrid65_35' | 'debt';
  highlights: string[];
  weightsByRegime: RegimeWeightsMap;
}

export const BASKET_TEMPLATES: BasketTemplateDef[] = [
  {
    id: 'stoxify_long_term_sip',
    templateId: 'long_term',
    name: 'Long Term SIP',
    horizonLabel: 'Suitable for 6+ years',
    tagline: 'For high returns with controlled downside',
    benchmarkLabel: 'NIFTY 500',
    benchmarkType: 'nifty500',
    highlights: [
      'Diversified Equity across Large, Mid & Small Caps',
      'Switches to multi-asset allocation in sideways markets',
      'Tactical entry into Gold & Debt to control downside',
    ],
    weightsByRegime: {
      BULL: {
        nifty50: 28,
        niftyNext50: 17,
        midcap150: 25,
        smallcap250: 15,
        gold: 5,
        debt: 10,
      },
      SIDEWAYS: {
        nifty50: 25,
        niftyNext50: 10,
        midcap150: 18,
        smallcap250: 12,
        gold: 15,
        debt: 20,
      },
      DEFENSIVE: {
        nifty50: 30,
        niftyNext50: 5,
        midcap150: 10,
        smallcap250: 5,
        gold: 20,
        debt: 30,
      },
    },
  },
  {
    id: 'stoxify_mid_term_sip',
    templateId: 'mid_term',
    name: 'Mid Term SIP',
    horizonLabel: 'Suitable for 3–6 years',
    tagline: 'For consistent growth without Equity-like bumps',
    benchmarkLabel: '65/35 Hybrid Benchmark',
    benchmarkType: 'hybrid65_35',
    highlights: [
      'Caps Equity exposure at 75%, with max 25%/20% in Mid & Small Caps',
      'Maintains minimum 25% Debt for continuous stability',
      'Dynamically balances all assets for growth with controlled downside',
    ],
    weightsByRegime: {
      BULL: {
        nifty50: 30,
        niftyNext50: 10,
        midcap150: 20,
        smallcap250: 15,
        gold: 0,
        debt: 25,
      },
      SIDEWAYS: {
        nifty50: 24,
        niftyNext50: 8,
        midcap150: 14,
        smallcap250: 9,
        gold: 15,
        debt: 30,
      },
      DEFENSIVE: {
        nifty50: 25,
        niftyNext50: 5,
        midcap150: 8,
        smallcap250: 2,
        gold: 15,
        debt: 45,
      },
    },
  },
  {
    id: 'stoxify_short_term_sip',
    templateId: 'short_term',
    name: 'Short Term SIP',
    horizonLabel: 'Suitable for 1–3 years',
    tagline: 'For steady growth with very low risk',
    benchmarkLabel: 'Debt Benchmark',
    benchmarkType: 'debt',
    highlights: [
      'Maintains 70%+ High-Grade Corporate Debt for capital stability',
      '10–15% tactical Gold hedge against inflation & rate shocks',
      'Capped 0–20% Large-Cap Nifty 50 kicker only in calm uptrends',
    ],
    weightsByRegime: {
      BULL: {
        nifty50: 20,
        niftyNext50: 0,
        midcap150: 0,
        smallcap250: 0,
        gold: 10,
        debt: 70,
      },
      SIDEWAYS: {
        nifty50: 10,
        niftyNext50: 0,
        midcap150: 0,
        smallcap250: 0,
        gold: 15,
        debt: 75,
      },
      DEFENSIVE: {
        nifty50: 0,
        niftyNext50: 0,
        midcap150: 0,
        smallcap250: 0,
        gold: 15,
        debt: 85,
      },
    },
  },
];

let benchmarkDailyCache: {
  expiresAt: number;
  symbol: string;
  name: string;
  points: DailyPoint[];
} | null = null;

export async function fetchNifty500DailyHistory(forceRefresh = false): Promise<{
  symbol: string;
  name: string;
  points: DailyPoint[];
}> {
  if (!forceRefresh && benchmarkDailyCache && benchmarkDailyCache.expiresAt > Date.now()) {
    return {
      symbol: benchmarkDailyCache.symbol,
      name: benchmarkDailyCache.name,
      points: benchmarkDailyCache.points,
    };
  }

  const candidates: Array<{ symbol: string; name: string }> = [
    { symbol: '^CRSLDX', name: 'NIFTY 500' },
    { symbol: '^NSEI', name: 'NIFTY 50' },
  ];

  for (const cand of candidates) {
    for (const host of YAHOO_HOSTS) {
      try {
        const url = `${host}/v8/finance/chart/${encodeURIComponent(cand.symbol)}?range=10y&interval=1d&includePrePost=false`;
        const res = await fetch(url, {
          headers: YAHOO_HEADERS,
          signal: AbortSignal.timeout(9000),
        });
        if (!res.ok) continue;
        const json = (await res.json()) as {
          chart?: {
            result?: Array<{
              timestamp?: number[];
              indicators?: { quote?: Array<{ close?: Array<number | null> }> };
            }>;
          };
        };
        const result = json.chart?.result?.[0];
        const tsArr = result?.timestamp ?? [];
        const closeArr = result?.indicators?.quote?.[0]?.close ?? [];
        const points: DailyPoint[] = [];
        for (let i = 0; i < tsArr.length; i++) {
          const c = closeArr[i];
          if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
            const ms = tsArr[i] * 1000;
            points.push({
              date: new Date(ms).toISOString().slice(0, 10),
              timestamp: ms,
              close: Number(c.toFixed(2)),
            });
          }
        }
        if (points.length >= 250) {
          benchmarkDailyCache = {
            expiresAt: Date.now() + 30 * 60 * 1000,
            symbol: cand.symbol,
            name: cand.name,
            points,
          };
          return { symbol: cand.symbol, name: cand.name, points };
        }
      } catch {
        // Try alternate Yahoo host / fallback benchmark
      }
    }
  }

  // Fallback synthetic proxy from UTI Nifty 50 AMFI NAV if Yahoo unreachable
  const niftyFund = await fetchMfSchemeSeries('120716');
  const fallbackPts: DailyPoint[] = (niftyFund?.points ?? []).map((p) => ({
    date: p.date,
    timestamp: p.timestamp,
    close: p.nav,
  }));
  return {
    symbol: '^CRSLDX',
    name: 'NIFTY 500 (Proxy)',
    points: fallbackPts,
  };
}

export function findPointAtOrBefore<T extends { timestamp: number }>(
  points: T[],
  targetTs: number
): { point: T; idx: number } | null {
  if (points.length === 0) return null;
  if (targetTs < points[0].timestamp) return null;
  let lo = 0;
  let hi = points.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].timestamp <= targetTs) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return { point: points[best], idx: best };
}

function computeSmaAt(points: DailyPoint[], endIdx: number, period: number): number {
  const start = Math.max(0, endIdx - period + 1);
  let sum = 0;
  for (let i = start; i <= endIdx; i++) sum += points[i].close;
  return sum / Math.max(1, endIdx - start + 1);
}

function computeRsi14At(points: DailyPoint[], endIdx: number): number {
  const period = 14;
  if (endIdx < period) return 50;
  const start = Math.max(1, endIdx - 60);
  let avgGain = 0;
  let avgLoss = 0;
  const initEnd = Math.min(endIdx, start + period - 1);
  for (let i = start; i <= initEnd; i++) {
    const diff = points[i].close - points[i - 1].close;
    if (diff >= 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  for (let i = initEnd + 1; i <= endIdx; i++) {
    const diff = points[i].close - points[i - 1].close;
    avgGain = (avgGain * (period - 1) + (diff > 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(1));
}

export function classifyRegimeAtIndex(
  points: DailyPoint[],
  idx: number,
  benchmarkSymbol: string,
  benchmarkName: string
): MfMarketRegimeSnapshot {
  const safeIdx = Math.max(0, Math.min(points.length - 1, idx));
  const cur = points[safeIdx];
  const dma50 = computeSmaAt(points, safeIdx, 50);
  const dma200 = computeSmaAt(points, safeIdx, 200);
  const rsi14 = computeRsi14At(points, safeIdx);
  const distFrom200DmaPct = dma200 > 0 ? ((cur.close - dma200) / dma200) * 100 : 0;

  let peak6m = cur.close;
  const lookbackStart = Math.max(0, safeIdx - 126);
  for (let i = lookbackStart; i <= safeIdx; i++) {
    if (points[i].close > peak6m) peak6m = points[i].close;
  }
  const drawdown6mPct = peak6m > 0 ? ((cur.close - peak6m) / peak6m) * 100 : 0;

  let regime: MfMarketRegime = 'BULL';
  let label = 'Bullish Uptrend';
  let description =
    'Nifty 500 trades above its 200-DMA with constructive momentum — equity sleeves operate at target growth weights.';

  if (cur.close < dma200 || drawdown6mPct <= -10) {
    regime = 'DEFENSIVE';
    label = 'Defensive / Drawdown Control';
    description =
      'Nifty 500 slipped below 200-DMA or entered a >10% pullback — tactical allocation tilts into Gold & Debt to cap downside.';
  } else if (rsi14 >= 68 || distFrom200DmaPct >= 14 || dma50 < dma200) {
    regime = 'SIDEWAYS';
    label = 'Sideways / Multi-Asset Rotation';
    description =
      'Trend momentum is stretched or consolidating near moving averages — allocation shifts toward balanced multi-asset Gold & Debt weights.';
  }

  return {
    regime,
    label,
    description,
    benchmarkSymbol,
    benchmarkName,
    benchmarkPrice: Number(cur.close.toFixed(2)),
    dma50: Number(dma50.toFixed(2)),
    dma200: Number(dma200.toFixed(2)),
    distFrom200DmaPct: Number(distFrom200DmaPct.toFixed(2)),
    rsi14,
    drawdown6mPct: Number(drawdown6mPct.toFixed(2)),
    asOfDate: cur.date,
  };
}

export function inferAssetClass(
  sleeveKey: MfBasketSleeveKey,
  category: string,
  schemeName: string
): 'Equity' | 'Gold' | 'Debt' {
  if (sleeveKey === 'gold') return 'Gold';
  if (sleeveKey === 'debt') return 'Debt';
  if (
    sleeveKey === 'nifty50' ||
    sleeveKey === 'niftyNext50' ||
    sleeveKey === 'midcap150' ||
    sleeveKey === 'smallcap250'
  ) {
    return 'Equity';
  }
  const text = `${category} ${schemeName}`.toLowerCase();
  if (text.includes('gold') || text.includes('silver') || text.includes('commodity')) return 'Gold';
  if (
    text.includes('debt') ||
    text.includes('bond') ||
    text.includes('liquid') ||
    text.includes('gilt') ||
    text.includes('money market') ||
    text.includes('arbitrage') ||
    text.includes('overnight')
  ) {
    return 'Debt';
  }
  return 'Equity';
}
