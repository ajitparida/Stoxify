import type {
  AiRatingVerdict,
  BacktestHorizonDays,
  BacktestOutcomeStatus,
  BacktestSamplingFrequency,
  BacktestSignalOutcome,
} from '../../src/types/market.ts';
import {
  clamp,
  lookupNearestPriorValue,
  round2,
  stdDev,
  type HistoricalDailyBar,
  type PointInTimeSignalEvaluation,
  type PrecomputedSeriesIndicators,
} from './backtestTypesAndMath.ts';

// Precompute strictly point-in-time rolling indicators (zero look-ahead)
export function precomputePointInTimeIndicators(
  bars: HistoricalDailyBar[]
): PrecomputedSeriesIndicators {
  const n = bars.length;
  const closes = bars.map((b) => b.close);

  const sma = (period: number): Array<number | null> => {
    const out: Array<number | null> = new Array(n).fill(null);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += closes[i];
      if (i >= period) sum -= closes[i - period];
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  };

  const ema20: Array<number | null> = new Array(n).fill(null);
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

  const rsi14: Array<number | null> = new Array(n).fill(null);
  if (n > 14) {
    let gainSum = 0;
    let lossSum = 0;
    for (let i = 1; i <= 14; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) gainSum += diff;
      else lossSum -= diff;
    }
    let avgGain = gainSum / 14;
    let avgLoss = lossSum / 14;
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

  const dailyRets: number[] = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    dailyRets[i] = closes[i - 1] > 0 ? (closes[i] - closes[i - 1]) / closes[i - 1] : 0;
  }

  const vol30Ann: Array<number | null> = new Array(n).fill(null);
  for (let i = 30; i < n; i++) {
    const window = dailyRets.slice(i - 29, i + 1);
    vol30Ann[i] = stdDev(window) * Math.sqrt(252) * 100;
  }

  const pctRet = (lookback: number): Array<number | null> => {
    const out: Array<number | null> = new Array(n).fill(null);
    for (let i = lookback; i < n; i++) {
      const base = closes[i - lookback];
      if (base > 0) out[i] = ((closes[i] - base) / base) * 100;
    }
    return out;
  };

  const high252: Array<number | null> = new Array(n).fill(null);
  const low252: Array<number | null> = new Array(n).fill(null);
  for (let i = 200; i < n; i++) {
    const start = Math.max(0, i - 251);
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = start; j <= i; j++) {
      if (bars[j].high > hi) hi = bars[j].high;
      if (bars[j].low < lo) lo = bars[j].low;
    }
    high252[i] = hi;
    low252[i] = lo;
  }

  return {
    sma20: sma(20),
    sma50: sma(50),
    sma200: sma(200),
    ema20,
    rsi14,
    vol30Ann,
    ret21: pctRet(21),
    ret63: pctRet(63),
    ret126: pctRet(126),
    high252,
    low252,
  };
}

/**
 * Zero-look-ahead technical signal reconstruction (TECH_RECONSTRUCTED_V1).
 * Uses ONLY price/volume/Nifty information available on or before signalIdx.
 */
export function reconstructPointInTimeSignal(params: {
  price: number;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  ema20: number | null;
  rsi14: number | null;
  vol30Ann: number | null;
  ret21: number | null;
  ret63: number | null;
  ret126: number | null;
  high252: number | null;
  low252: number | null;
  niftyRet21: number | null;
  niftyRet63: number | null;
  niftyRet126: number | null;
  betaEst: number;
}): PointInTimeSignalEvaluation {
  const {
    price,
    sma50,
    sma200,
    ema20,
    rsi14,
    vol30Ann,
    ret21,
    ret63,
    ret126,
    high252,
    low252,
    niftyRet21,
    niftyRet63,
    niftyRet126,
  } = params;
  const beta = clamp(params.betaEst || 1.0, 0.65, 1.7);

  // Pillar 1: Trend Structure (0..100, 40% weight)
  let trendScore = 50;
  if (sma200 && sma200 > 0) {
    const dist200 = ((price - sma200) / sma200) * 100;
    trendScore += dist200 >= 0 ? clamp(8 + dist200 * 0.7, 8, 22) : clamp(dist200 * 1.1, -24, -6);
  }
  if (sma50 && sma50 > 0) {
    const dist50 = ((price - sma50) / sma50) * 100;
    trendScore += dist50 >= 0 ? clamp(6 + dist50 * 0.6, 6, 14) : clamp(dist50 * 0.9, -14, -4);
  }
  if (ema20 && sma50 && sma50 > 0) {
    trendScore += ema20 >= sma50 ? 6 : -6;
  }
  if (sma50 && sma200 && sma200 > 0) {
    trendScore += sma50 >= sma200 ? 6 : -6;
  }
  if (high252 && low252 && high252 > low252) {
    const pos = (price - low252) / (high252 - low252);
    trendScore += (pos - 0.5) * 14;
  }
  trendScore = clamp(trendScore, 5, 98);

  // Pillar 2: Relative Strength vs Nifty 50 (0..100, 33% weight)
  const ex1m = ret21 !== null && niftyRet21 !== null ? ret21 - niftyRet21 : (ret21 ?? 0);
  const ex3m = ret63 !== null && niftyRet63 !== null ? ret63 - niftyRet63 : (ret63 ?? 0);
  const ex6m = ret126 !== null && niftyRet126 !== null ? ret126 - niftyRet126 : (ret126 ?? 0);
  const blendedExcess = ex1m * 0.25 + ex3m * 0.35 + ex6m * 0.4;
  const rsScore = clamp(52 + blendedExcess * 1.65, 5, 98);

  // Pillar 3: Momentum & Volatility Quality (0..100, 27% weight)
  let momScore = 52;
  if (rsi14 !== null) {
    if (rsi14 >= 50 && rsi14 <= 68) momScore += 18;
    else if (rsi14 >= 42 && rsi14 < 50) momScore += 8;
    else if (rsi14 > 68 && rsi14 <= 76) momScore += 6;
    else if (rsi14 > 76) momScore -= 10; // stretched overbought penalty
    else if (rsi14 >= 32 && rsi14 < 42) momScore -= 6;
    else momScore -= 16; // capitulation downtrend
  }
  if (ret63 !== null) {
    momScore += clamp(ret63 * 0.45, -14, 16);
  }
  if (vol30Ann !== null) {
    if (vol30Ann <= 24) momScore += 8;
    else if (vol30Ann <= 36) momScore += 2;
    else if (vol30Ann >= 52) momScore -= 12;
  }
  momScore = clamp(momScore, 5, 98);

  const rawConfidence = round2(
    clamp(trendScore * 0.4 + rsScore * 0.33 + momScore * 0.27, 15, 95)
  );

  const above200 = sma200 !== null ? price >= sma200 : true;
  const above50 = sma50 !== null ? price >= sma50 : true;
  const rsiOverbought = rsi14 !== null && rsi14 >= 78;

  let verdict: AiRatingVerdict = 'HOLD';
  if (rawConfidence >= 60 && above200 && !rsiOverbought) {
    verdict = 'BUY';
  } else if (rawConfidence >= 68 && above50 && !rsiOverbought) {
    verdict = 'BUY';
  } else if (rawConfidence < 44 || (!above200 && rawConfidence < 50 && ex6m < -6)) {
    verdict = 'EXIT';
  }

  const conviction: 'High' | 'Medium' | 'Low' =
    (verdict === 'BUY' && rawConfidence >= 72) || (verdict === 'EXIT' && rawConfidence <= 35)
      ? 'High'
      : rawConfidence >= 52 || verdict === 'EXIT'
        ? 'Medium'
        : 'Low';

  // Beta-calibrated Target & Stop-Loss anchored strictly to Day T signal close
  const targetUpsidePct =
    verdict === 'BUY'
      ? clamp(12 + 5.5 * beta + (rawConfidence - 60) * 0.16, 11, 26)
      : verdict === 'HOLD'
        ? clamp(9 + 4 * beta, 8, 18)
        : clamp(6 + 2 * beta, 5, 11);

  const stopDownsidePct =
    verdict === 'BUY' ? clamp(6.5 + 3.5 * beta, 6.5, 14) : clamp(6 + 3.2 * beta, 6, 13.5);

  return {
    verdict,
    conviction,
    rawConfidence,
    targetPrice: round2(price * (1 + targetUpsidePct / 100)),
    stopLossPrice: round2(price * (1 - stopDownsidePct / 100)),
    betaEst: round2(beta),
  };
}

/**
 * Pure execution simulator for a single signal & horizon.
 * Enforces:
 * - Next-day (T+1) open entry
 * - Gap-open fills if market opens beyond stop or target
 * - Conservative STOP_FIRST convention when both barriers trigger on the same candle
 * - Pending detection when forward horizon extends beyond available bars
 * - Separate Price Return vs Dividend+Split-Adjusted Total Return + NSE round-trip transaction costs
 */
export function simulateSignalExecution(params: {
  bars: HistoricalDailyBar[];
  signalIdx: number;
  verdict: AiRatingVerdict;
  targetPrice: number;
  stopLossPrice: number;
  horizonDays: BacktestHorizonDays;
  horizonLabel: '1M' | '3M' | '6M' | '1Y' | '5Y' | '10Y';
  costBps: number;
  niftyByDate: Map<string, number>;
  niftyDatesSorted?: string[];
}): BacktestSignalOutcome {
  const {
    bars,
    signalIdx,
    verdict,
    targetPrice,
    stopLossPrice,
    horizonDays,
    horizonLabel,
    costBps,
    niftyByDate,
  } = params;

  const entryIdx = signalIdx + 1;
  if (entryIdx >= bars.length || entryIdx < 0) {
    return {
      horizonDays,
      horizonLabel,
      status: 'DATA_UNAVAILABLE',
      firstHit: 'PENDING',
      exitDate: null,
      exitPrice: null,
      daysHeld: null,
      grossPriceReturnPct: null,
      netPriceReturnPct: null,
      grossTotalReturnPct: null,
      netTotalReturnPct: null,
      niftyReturnPct: null,
      excessReturnPct: null,
      maxDrawdownPct: null,
      maxFavorableExcursionPct: null,
      won: null,
      exitAvoidedLoss: null,
    };
  }

  const entryBar = bars[entryIdx];
  const entryPrice = entryBar.open;
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
    return {
      horizonDays,
      horizonLabel,
      status: 'DATA_UNAVAILABLE',
      firstHit: 'PENDING',
      exitDate: null,
      exitPrice: null,
      daysHeld: null,
      grossPriceReturnPct: null,
      netPriceReturnPct: null,
      grossTotalReturnPct: null,
      netTotalReturnPct: null,
      niftyReturnPct: null,
      excessReturnPct: null,
      maxDrawdownPct: null,
      maxFavorableExcursionPct: null,
      won: null,
      exitAvoidedLoss: null,
    };
  }

  const horizonEndIdx = entryIdx + horizonDays;
  const maxScanIdx = Math.min(horizonEndIdx, bars.length - 1);

  let status: BacktestOutcomeStatus | null = null;
  let firstHit: 'TARGET' | 'STOP' | 'NONE' | 'PENDING' = 'NONE';
  let exitIdx = maxScanIdx;
  let exitPrice = bars[maxScanIdx].close;

  let runningPeak = entryPrice;
  let maxDd = 0;
  let maxMfe = 0;

  // For EXIT verdicts we measure pure buy-and-hold forward path over the horizon (to test if exiting avoided losses)
  // For BUY / HOLD verdicts we actively monitor Target & Stop-Loss barriers daily
  const monitorBarriers = verdict !== 'EXIT';

  for (let j = entryIdx; j <= maxScanIdx; j++) {
    const bar = bars[j];
    const barHigh = Math.max(bar.high, bar.open, bar.close);
    const barLow = Math.min(bar.low, bar.open, bar.close);

    if (barHigh > runningPeak) runningPeak = barHigh;
    const ddHere = runningPeak > 0 ? ((barLow - runningPeak) / runningPeak) * 100 : 0;
    if (ddHere < maxDd) maxDd = ddHere;
    const mfeHere = ((barHigh - entryPrice) / entryPrice) * 100;
    if (mfeHere > maxMfe) maxMfe = mfeHere;

    if (!monitorBarriers) continue;

    // 1. Check overnight gap beyond barrier on open (j > entryIdx; on entryIdx open IS our entry fill)
    if (j > entryIdx) {
      if (bar.open <= stopLossPrice) {
        status = 'STOP_HIT';
        firstHit = 'STOP';
        exitIdx = j;
        exitPrice = bar.open;
        break;
      }
      if (bar.open >= targetPrice) {
        status = 'TARGET_HIT';
        firstHit = 'TARGET';
        exitIdx = j;
        exitPrice = bar.open;
        break;
      }
    }

    // 2. Check intraday high/low against barriers with conservative STOP_FIRST rule on same-bar dual hit
    const hitStop = barLow <= stopLossPrice;
    const hitTarget = barHigh >= targetPrice;

    if (hitStop && hitTarget) {
      status = 'BOTH_SAME_BAR';
      firstHit = 'STOP';
      exitIdx = j;
      exitPrice = stopLossPrice;
      break;
    }
    if (hitStop) {
      status = 'STOP_HIT';
      firstHit = 'STOP';
      exitIdx = j;
      exitPrice = stopLossPrice;
      break;
    }
    if (hitTarget) {
      status = 'TARGET_HIT';
      firstHit = 'TARGET';
      exitIdx = j;
      exitPrice = targetPrice;
      break;
    }
  }

  // If no barrier triggered and forward horizon hasn't completed yet -> PENDING
  if (status === null) {
    if (horizonEndIdx >= bars.length) {
      return {
        horizonDays,
        horizonLabel,
        status: 'PENDING',
        firstHit: 'PENDING',
        exitDate: null,
        exitPrice: null,
        daysHeld: bars.length - 1 - entryIdx,
        grossPriceReturnPct: null,
        netPriceReturnPct: null,
        grossTotalReturnPct: null,
        netTotalReturnPct: null,
        niftyReturnPct: null,
        excessReturnPct: null,
        maxDrawdownPct: round2(Math.abs(maxDd)),
        maxFavorableExcursionPct: round2(maxMfe),
        won: null,
        exitAvoidedLoss: null,
      };
    }
    status = 'HORIZON_EXPIRED';
    firstHit = 'NONE';
    exitIdx = horizonEndIdx;
    exitPrice = bars[horizonEndIdx].close;
  }

  const exitBar = bars[exitIdx];
  const costRate = clamp(costBps, 0, 200) / 10_000;

  // Gross & Net Price Return
  const grossPriceFactor = exitPrice / entryPrice;
  const grossPriceReturnPct = (grossPriceFactor - 1) * 100;
  const netPriceFactor = (exitPrice * (1 - costRate)) / (entryPrice * (1 + costRate));
  const netPriceReturnPct = (netPriceFactor - 1) * 100;

  // Total Return (Dividend + Split Adjusted via Yahoo adjClose ratio drift)
  const entryAdjRatio = entryBar.close > 0 ? entryBar.adjClose / entryBar.close : 1;
  const exitAdjRatio = exitBar.close > 0 ? exitBar.adjClose / exitBar.close : 1;
  const dividendCompoundingFactor =
    entryAdjRatio > 0 && exitAdjRatio > 0 ? clamp(exitAdjRatio / entryAdjRatio, 0.85, 3.0) : 1;

  const grossTotalFactor = grossPriceFactor * dividendCompoundingFactor;
  const grossTotalReturnPct = (grossTotalFactor - 1) * 100;
  const netTotalFactor = netPriceFactor * dividendCompoundingFactor;
  const netTotalReturnPct = (netTotalFactor - 1) * 100;

  // Benchmark Nifty 50 return over exact same dates
  const niftyEntry = lookupNearestPriorValue(niftyByDate, entryBar.date);
  const niftyExit = lookupNearestPriorValue(niftyByDate, exitBar.date);
  const niftyReturnPct =
    niftyEntry !== null && niftyExit !== null && niftyEntry > 0
      ? ((niftyExit - niftyEntry) / niftyEntry) * 100
      : null;

  const excessReturnPct = niftyReturnPct !== null ? netTotalReturnPct - niftyReturnPct : null;

  const won = verdict === 'EXIT' ? null : netTotalReturnPct > 0;
  const exitAvoidedLoss = verdict === 'EXIT' ? netTotalReturnPct < 0 : null;

  return {
    horizonDays,
    horizonLabel,
    status,
    firstHit,
    exitDate: exitBar.date,
    exitPrice: round2(exitPrice),
    daysHeld: Math.max(1, exitIdx - entryIdx + 1),
    grossPriceReturnPct: round2(grossPriceReturnPct),
    netPriceReturnPct: round2(netPriceReturnPct),
    grossTotalReturnPct: round2(grossTotalReturnPct),
    netTotalReturnPct: round2(netTotalReturnPct),
    niftyReturnPct: niftyReturnPct !== null ? round2(niftyReturnPct) : null,
    excessReturnPct: excessReturnPct !== null ? round2(excessReturnPct) : null,
    maxDrawdownPct: round2(Math.abs(maxDd)),
    maxFavorableExcursionPct: round2(maxMfe),
    won,
    exitAvoidedLoss,
  };
}

export function estimatePointInTimeBeta(
  stockBars: HistoricalDailyBar[],
  idx: number,
  niftyRetByDate: Map<string, number>
): number {
  const lookback = Math.min(126, idx);
  if (lookback < 40) return 1.0;

  const sRets: number[] = [];
  const nRets: number[] = [];
  for (let i = idx - lookback + 1; i <= idx; i++) {
    const prev = stockBars[i - 1].close;
    const curr = stockBars[i].close;
    const nr = niftyRetByDate.get(stockBars[i].date);
    if (prev > 0 && curr > 0 && nr !== undefined) {
      sRets.push((curr - prev) / prev);
      nRets.push(nr);
    }
  }
  if (sRets.length < 30) return 1.0;

  const meanS = sRets.reduce((a, b) => a + b, 0) / sRets.length;
  const meanN = nRets.reduce((a, b) => a + b, 0) / nRets.length;
  let cov = 0;
  let varN = 0;
  for (let i = 0; i < sRets.length; i++) {
    cov += (sRets[i] - meanS) * (nRets[i] - meanN);
    varN += (nRets[i] - meanN) ** 2;
  }
  if (varN <= 1e-10) return 1.0;
  return clamp(cov / varN, 0.65, 1.7);
}

export function selectEvaluationIndices(
  bars: HistoricalDailyBar[],
  frequency: BacktestSamplingFrequency
): number[] {
  const indices: number[] = [];
  if (bars.length <= 202) return indices;

  if (frequency === 'monthly') {
    let lastMonth = '';
    for (let i = 200; i < bars.length - 1; i++) {
      const m = bars[i].date.slice(0, 7);
      if (m !== lastMonth) {
        indices.push(i);
        lastMonth = m;
      }
    }
  } else {
    const step = frequency === 'weekly' ? 5 : 10;
    for (let i = 200; i < bars.length - 1; i += step) {
      indices.push(i);
    }
  }
  return indices;
}
