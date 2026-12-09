import type {
  ComputedMfSipBasket,
  MfBasketGrowthPoint,
  MfBasketHorizonMetric,
  MfBasketRebalanceMode,
  MfBasketSimulateRequest,
  MfBasketSleeveConfig,
  MfBasketSleeveKey,
  MfBasketTemplateId,
  MfMarketRegime,
  MfMarketRegimeSnapshot,
  MfSipBasketsResponse,
} from '../src/types/market.ts';
import { fetchMfSchemeSeries, type ParsedSchemeSeries } from './mutualFundService.ts';
import { resolveSchemeCostProfile } from './schemeMetadataCatalog.ts';

interface SleeveSeed {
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

interface DailyPoint {
  date: string;
  timestamp: number;
  close: number;
}

interface RegimeWeightsMap {
  BULL: Record<string, number>;
  SIDEWAYS: Record<string, number>;
  DEFENSIVE: Record<string, number>;
}

interface BasketTemplateDef {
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

const BASKET_TEMPLATES: BasketTemplateDef[] = [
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

const YAHOO_HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
const YAHOO_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

let benchmarkDailyCache: {
  expiresAt: number;
  symbol: string;
  name: string;
  points: DailyPoint[];
} | null = null;

let defaultBasketsCache: {
  expiresAt: number;
  data: MfSipBasketsResponse;
} | null = null;

async function fetchNifty500DailyHistory(forceRefresh = false): Promise<{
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

function findPointAtOrBefore<T extends { timestamp: number }>(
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

function classifyRegimeAtIndex(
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

function inferAssetClass(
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

interface SimSleeveInput {
  idKey: string;
  assetClass: 'Equity' | 'Gold' | 'Debt';
  baseWeightPct: number;
  series: ParsedSchemeSeries;
}

function resolveDynamicCustomWeights(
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

function buildSleeveConfig(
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

function computeBasketSnapshot(params: {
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
  sleeveMeta: Array<{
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
  }>;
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
