import type {
  AiRatingVerdict,
  BacktestDataQualityItem,
  BacktestHorizonDays,
} from '../../src/types/market.ts';

export const BACKTEST_ALGORITHM_VERSION = 'TECH_RECONSTRUCTED_V1';

export const SURVIVORSHIP_DISCLOSURE =
  'Active NSE universe only (Flagship 17 large-caps + user holdings from Yahoo Finance); delisted, suspended, and renamed historical equities are excluded, which can introduce survivorship bias in 10Y aggregate returns.';

export const FLAGSHIP_17_NSE_SYMBOLS: string[] = [
  'RELIANCE.NS',
  'TCS.NS',
  'HDFCBANK.NS',
  'ICICIBANK.NS',
  'INFY.NS',
  'BAJFINANCE.NS',
  'SBIN.NS',
  'BHARTIARTL.NS',
  'LT.NS',
  'ITC.NS',
  'KOTAKBANK.NS',
  'SUNPHARMA.NS',
  'M&M.NS',
  'AXISBANK.NS',
  'HCLTECH.NS',
  'TITAN.NS',
  'NTPC.NS',
];

export const BACKTEST_HORIZONS: Array<{
  days: BacktestHorizonDays;
  label: '1M' | '3M' | '6M' | '1Y' | '5Y' | '10Y';
}> = [
  { days: 21, label: '1M' },
  { days: 63, label: '3M' },
  { days: 126, label: '6M' },
  { days: 252, label: '1Y' },
  { days: 1260, label: '5Y' },
  { days: 2520, label: '10Y' },
];

export const TRAIN_CUTOFF_DATE = '2023-12-31';
export const MIN_EVIDENCE_OOS_SAMPLES = 30;

export interface HistoricalDailyBar {
  date: string; // YYYY-MM-DD
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  adjClose: number;
  volume: number;
}

export interface LoadedHistoricalSeries {
  symbol: string;
  ticker: string;
  companyName: string;
  sector: string;
  bars: HistoricalDailyBar[];
  dividendEvents: number;
  splitEvents: number;
  missingGapWarnings: number;
  quality: BacktestDataQualityItem;
}

export interface PrecomputedSeriesIndicators {
  sma20: Array<number | null>;
  sma50: Array<number | null>;
  sma200: Array<number | null>;
  ema20: Array<number | null>;
  rsi14: Array<number | null>;
  vol30Ann: Array<number | null>;
  ret21: Array<number | null>;
  ret63: Array<number | null>;
  ret126: Array<number | null>;
  high252: Array<number | null>;
  low252: Array<number | null>;
}

export interface PointInTimeSignalEvaluation {
  verdict: AiRatingVerdict;
  conviction: 'High' | 'Medium' | 'Low';
  rawConfidence: number;
  targetPrice: number;
  stopLossPrice: number;
  betaEst: number;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function round2(v: number): number {
  return Number(v.toFixed(2));
}

export function round3(v: number): number {
  return Number(v.toFixed(3));
}

export function mean(arr: number[]): number | null {
  if (arr.length === 0) return null;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

export function median(arr: number[]): number | null {
  if (arr.length === 0) return null;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = arr.reduce((sum, x) => sum + (x - avg) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(Math.max(0, variance));
}

export function toIsoDateFromEpochSec(tsSec: number): string {
  // Shift by +5.5h (IST) so NSE daily bars align cleanly to Indian trading dates
  const istMs = tsSec * 1000 + 5.5 * 3600 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export function daysBetweenIso(d1: string, d2: string): number {
  const t1 = Date.parse(`${d1}T00:00:00Z`);
  const t2 = Date.parse(`${d2}T00:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 0;
  return Math.round((t2 - t1) / (24 * 3600 * 1000));
}

export function lookupNearestPriorValue(map: Map<string, number>, isoDate: string): number | null {
  const exact = map.get(isoDate);
  if (exact !== undefined) return exact;
  // Walk back up to 7 calendar days for exchange holiday alignment
  const baseMs = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return null;
  for (let d = 1; d <= 7; d++) {
    const prevIso = new Date(baseMs - d * 24 * 3600 * 1000).toISOString().slice(0, 10);
    const val = map.get(prevIso);
    if (val !== undefined) return val;
  }
  return null;
}

export function computeProfitFactor(returns: number[]): number | null {
  let grossProfit = 0;
  let grossLoss = 0;
  for (const r of returns) {
    if (r > 0) grossProfit += r;
    else if (r < 0) grossLoss += Math.abs(r);
  }
  if (grossLoss <= 0.0001) return grossProfit > 0 ? 9.99 : null;
  return round2(Math.min(9.99, grossProfit / grossLoss));
}

// Wilson 95% binomial confidence interval (%)
export function wilsonIntervalPct(
  wins: number,
  n: number
): { low: number | null; high: number | null } {
  if (n <= 0) return { low: null, high: null };
  const z = 1.96;
  const p = wins / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return {
    low: round2(clamp((center - margin) * 100, 0, 100)),
    high: round2(clamp((center + margin) * 100, 0, 100)),
  };
}
