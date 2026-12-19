import type { RawOhlcvBar } from '../marketService.ts';
import type {
  AlgoIndicator,
  AlgoLogicOperator,
  AlgoRuleCondition,
  AlgoTimeframe,
} from '../../src/types/market.ts';

export interface IndicatorSeries {
  bars: RawOhlcvBar[];
  sma50: (number | null)[];
  sma200: (number | null)[];
  ema20: (number | null)[];
  rsi14: (number | null)[];
  volumeRatio: (number | null)[];
  dayChangePct: (number | null)[];
  sma50SlopePct: (number | null)[];
}

export function buildIndicatorSeries(bars: RawOhlcvBar[]): IndicatorSeries {
  const n = bars.length;
  const closes = bars.map((b) => b.close);
  const volumes = bars.map((b) => b.volume);

  const sma = (period: number): (number | null)[] => {
    const out: (number | null)[] = new Array(n).fill(null);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += closes[i];
      if (i >= period) sum -= closes[i - period];
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  };

  const ema20: (number | null)[] = new Array(n).fill(null);
  const k = 2 / 21;
  let emaVal: number | null = null;
  for (let i = 0; i < n; i++) {
    if (i === 19) {
      let s = 0;
      for (let j = 0; j < 20; j++) s += closes[j];
      emaVal = s / 20;
      ema20[i] = emaVal;
    } else if (i > 19 && emaVal !== null) {
      emaVal = closes[i] * k + emaVal * (1 - k);
      ema20[i] = emaVal;
    }
  }

  const rsi14: (number | null)[] = new Array(n).fill(null);
  if (n > 14) {
    let gains = 0;
    let losses = 0;
    for (let i = 1; i <= 14; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) gains += diff;
      else losses -= diff;
    }
    let avgGain = gains / 14;
    let avgLoss = losses / 14;
    rsi14[14] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

    for (let i = 15; i < n; i++) {
      const diff = closes[i] - closes[i - 1];
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      avgGain = (avgGain * 13 + gain) / 14;
      avgLoss = (avgLoss * 13 + loss) / 14;
      rsi14[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
  }

  const sma50 = sma(50);
  const sma200 = sma(200);

  const volumeRatio: (number | null)[] = new Array(n).fill(null);
  let volSum = 0;
  for (let i = 0; i < n; i++) {
    volSum += volumes[i];
    if (i >= 20) volSum -= volumes[i - 20];
    if (i >= 20) {
      const avg20 = (volSum - volumes[i]) / 20;
      volumeRatio[i] = avg20 > 0 ? volumes[i] / avg20 : 1;
    } else {
      volumeRatio[i] = 1;
    }
  }

  const dayChangePct: (number | null)[] = new Array(n).fill(null);
  for (let i = 1; i < n; i++) {
    dayChangePct[i] =
      closes[i - 1] > 0 ? ((closes[i] - closes[i - 1]) / closes[i - 1]) * 100 : 0;
  }

  const sma50SlopePct: (number | null)[] = new Array(n).fill(null);
  for (let i = 5; i < n; i++) {
    const cur = sma50[i];
    const prev = sma50[i - 5];
    if (cur !== null && prev !== null && prev > 0) {
      sma50SlopePct[i] = ((cur - prev) / prev) * 100;
    }
  }

  return {
    bars,
    sma50,
    sma200,
    ema20,
    rsi14,
    volumeRatio,
    dayChangePct,
    sma50SlopePct,
  };
}

function getMetricAtBar(
  series: IndicatorSeries,
  idx: number,
  indicator: AlgoIndicator
): number | null {
  if (idx < 0 || idx >= series.bars.length) return null;
  const close = series.bars[idx].close;
  switch (indicator) {
    case 'RSI_14':
      return series.rsi14[idx];
    case 'PRICE_VS_SMA50': {
      const m = series.sma50[idx];
      return m && m > 0 ? ((close - m) / m) * 100 : null;
    }
    case 'PRICE_VS_SMA200': {
      const m = series.sma200[idx] ?? series.sma50[idx];
      return m && m > 0 ? ((close - m) / m) * 100 : null;
    }
    case 'EMA20_VS_SMA50': {
      const e = series.ema20[idx];
      const s = series.sma50[idx];
      return e !== null && s !== null && s > 0 ? ((e - s) / s) * 100 : null;
    }
    case 'VOLUME_RATIO':
      return series.volumeRatio[idx];
    case 'DAY_CHANGE_PCT':
      return series.dayChangePct[idx];
    case 'SMA50_SLOPE_PCT':
      return series.sma50SlopePct[idx];
    default:
      return null;
  }
}

function evaluateSingleCondition(
  series: IndicatorSeries,
  idx: number,
  cond: AlgoRuleCondition
): boolean {
  const curr = getMetricAtBar(series, idx, cond.indicator);
  if (curr === null) return false;
  const prev = idx > 0 ? getMetricAtBar(series, idx - 1, cond.indicator) : null;

  switch (cond.comparator) {
    case 'LT':
      return curr < cond.threshold;
    case 'LTE':
      return curr <= cond.threshold;
    case 'GT':
      return curr > cond.threshold;
    case 'GTE':
      return curr >= cond.threshold;
    case 'CROSS_ABOVE':
      return prev !== null && prev <= cond.threshold && curr > cond.threshold;
    case 'CROSS_BELOW':
      return prev !== null && prev >= cond.threshold && curr < cond.threshold;
    default:
      return false;
  }
}

export function evaluateConditionGroup(
  series: IndicatorSeries,
  idx: number,
  conditions: AlgoRuleCondition[],
  op: AlgoLogicOperator
): boolean {
  if (conditions.length === 0) return false;
  if (op === 'OR') {
    return conditions.some((c) => evaluateSingleCondition(series, idx, c));
  }
  return conditions.every((c) => evaluateSingleCondition(series, idx, c));
}

export function getWarmupParams(timeframe: AlgoTimeframe): {
  fetchRange: string;
  fetchInterval: string;
  windowSeconds: number;
} {
  switch (timeframe) {
    case '1d':
      return { fetchRange: '5d', fetchInterval: '5m', windowSeconds: 24 * 3600 };
    case '5d':
      return { fetchRange: '1mo', fetchInterval: '15m', windowSeconds: 5 * 24 * 3600 };
    case '1mo':
      return { fetchRange: '2y', fetchInterval: '1d', windowSeconds: 32 * 24 * 3600 };
    case '6mo':
      return { fetchRange: '2y', fetchInterval: '1d', windowSeconds: 185 * 24 * 3600 };
    case '1y':
    default:
      return { fetchRange: '2y', fetchInterval: '1d', windowSeconds: 368 * 24 * 3600 };
  }
}
