import type {
  BacktestCalibrationBucket,
  BacktestCalibrationReport,
  BacktestEquityPoint,
  BacktestHorizonDays,
  BacktestHorizonSummary,
  BacktestPortfolioMetrics,
  BacktestSignalRecord,
  SignalValidationTier,
  StockEdgeTier,
} from '../../src/types/market.ts';
import {
  clamp,
  computeProfitFactor,
  daysBetweenIso,
  mean,
  median,
  MIN_EVIDENCE_OOS_SAMPLES,
  round2,
  round3,
  stdDev,
  TRAIN_CUTOFF_DATE,
  wilsonIntervalPct,
  type HistoricalDailyBar,
  type LoadedHistoricalSeries,
} from './backtestTypesAndMath.ts';

// Pool-Adjacent-Violators Algorithm (isotonic non-decreasing calibration on buckets)
function fitIsotonicBuckets(
  buckets: Array<{ wins: number; count: number; fallbackProb: number }>
): number[] {
  interface Block {
    start: number;
    end: number;
    weight: number;
    sum: number;
  }

  // Smooth sparse buckets lightly with prior weight = 3 toward fallbackProb
  const priorWeight = 3;
  const blocks: Block[] = buckets.map((b, idx) => ({
    start: idx,
    end: idx,
    weight: b.count + priorWeight,
    sum: b.wins + b.fallbackProb * priorWeight,
  }));

  let i = 0;
  while (i < blocks.length - 1) {
    const avgCur = blocks[i].sum / blocks[i].weight;
    const avgNext = blocks[i + 1].sum / blocks[i + 1].weight;
    if (avgCur > avgNext) {
      blocks[i] = {
        start: blocks[i].start,
        end: blocks[i + 1].end,
        weight: blocks[i].weight + blocks[i + 1].weight,
        sum: blocks[i].sum + blocks[i + 1].sum,
      };
      blocks.splice(i + 1, 1);
      if (i > 0) i--;
    } else {
      i++;
    }
  }

  const result = new Array<number>(buckets.length).fill(0.5);
  for (const blk of blocks) {
    const val = clamp(blk.sum / blk.weight, 0.05, 0.95);
    for (let k = blk.start; k <= blk.end; k++) {
      result[k] = val;
    }
  }
  return result;
}

export const CALIBRATION_BUCKET_DEFS = [
  { label: '< 45', min: 0, max: 45 },
  { label: '45–55', min: 45, max: 55 },
  { label: '55–65', min: 55, max: 65 },
  { label: '65–75', min: 65, max: 75 },
  { label: '75–85', min: 75, max: 85 },
  { label: '85+', min: 85, max: 101 },
];

export function findConfidenceBucketIndex(score: number): number {
  for (let i = 0; i < CALIBRATION_BUCKET_DEFS.length; i++) {
    const b = CALIBRATION_BUCKET_DEFS[i];
    if (score >= b.min && score < b.max) return i;
  }
  return CALIBRATION_BUCKET_DEFS.length - 1;
}

export function computeCalibrationReport(
  signals: BacktestSignalRecord[],
  horizonDays: BacktestHorizonDays,
  horizonLabel: '1M' | '3M' | '6M' | '1Y' | '5Y' | '10Y'
): BacktestCalibrationReport {
  const key = String(horizonDays);

  // Only resolved BUY/HOLD signals participate in win-probability calibration
  const resolvedLongs = signals.filter((s) => {
    const out = s.outcomes[key];
    return (
      s.verdict !== 'EXIT' &&
      out &&
      out.won !== null &&
      out.status !== 'PENDING' &&
      out.status !== 'DATA_UNAVAILABLE'
    );
  });

  const trainLongs = resolvedLongs.filter((s) => s.split === 'TRAIN');
  const oosLongs = resolvedLongs.filter((s) => s.split === 'OOS');

  const trainBaseRate =
    trainLongs.length > 0
      ? trainLongs.filter((s) => s.outcomes[key]?.won === true).length / trainLongs.length
      : 0.55;

  const trainPerBucket = CALIBRATION_BUCKET_DEFS.map((b) => {
    const items = trainLongs.filter((s) => s.rawConfidence >= b.min && s.rawConfidence < b.max);
    const wins = items.filter((s) => s.outcomes[key]?.won === true).length;
    return { items, wins, count: items.length };
  });

  const isotonicProbs = fitIsotonicBuckets(
    trainPerBucket.map((b) => ({
      wins: b.wins,
      count: b.count,
      fallbackProb: trainBaseRate,
    }))
  );

  // Compute OOS calibration metrics (Brier, Log Loss, ECE)
  let rawBrierSum = 0;
  let calBrierSum = 0;
  let rawLogLossSum = 0;
  let calLogLossSum = 0;
  let rawEceNum = 0;
  let calEceNum = 0;

  const buckets: BacktestCalibrationBucket[] = CALIBRATION_BUCKET_DEFS.map((def, idx) => {
    const tr = trainPerBucket[idx];
    const oosItems = oosLongs.filter((s) => s.rawConfidence >= def.min && s.rawConfidence < def.max);
    const oosWins = oosItems.filter((s) => s.outcomes[key]?.won === true).length;
    const oosCalProb = isotonicProbs[idx];

    for (const s of oosItems) {
      const y = s.outcomes[key]?.won ? 1 : 0;
      const pRaw = clamp(s.rawConfidence / 100, 0.01, 0.99);
      const pCal = clamp(oosCalProb, 0.01, 0.99);
      rawBrierSum += (pRaw - y) ** 2;
      calBrierSum += (pCal - y) ** 2;
      rawLogLossSum += -(y * Math.log(pRaw) + (1 - y) * Math.log(1 - pRaw));
      calLogLossSum += -(y * Math.log(pCal) + (1 - y) * Math.log(1 - pCal));
    }

    const oosPredAvg =
      oosItems.length > 0
        ? oosItems.reduce((sum, s) => sum + s.rawConfidence, 0) / oosItems.length
        : null;
    const oosActualPct = oosItems.length > 0 ? (oosWins / oosItems.length) * 100 : null;
    if (oosItems.length > 0 && oosPredAvg !== null && oosActualPct !== null) {
      rawEceNum += oosItems.length * Math.abs(oosPredAvg - oosActualPct);
      calEceNum += oosItems.length * Math.abs(oosCalProb * 100 - oosActualPct);
    }

    const ci = wilsonIntervalPct(oosWins, oosItems.length);
    // Compute bucket excess return strictly on OOS observations (fallback to train only when OOS bucket is empty)
    const excessSource = oosItems.length > 0 ? oosItems : tr.items;
    const oosBucketExcess = excessSource
      .map((s) => s.outcomes[key]?.excessReturnPct)
      .filter((v): v is number => typeof v === 'number');

    return {
      bucketLabel: def.label,
      minScore: def.min,
      maxScore: def.max,
      trainCount: tr.count,
      trainPredictedAvgPct:
        tr.count > 0
          ? round2(tr.items.reduce((sum, s) => sum + s.rawConfidence, 0) / tr.count)
          : null,
      trainActualWinRatePct: tr.count > 0 ? round2((tr.wins / tr.count) * 100) : null,
      oosCount: oosItems.length,
      oosPredictedAvgPct: oosPredAvg !== null ? round2(oosPredAvg) : null,
      oosActualWinRatePct: oosActualPct !== null ? round2(oosActualPct) : null,
      oosCalibratedProbPct: round2(oosCalProb * 100),
      oosCiLowPct: ci.low,
      oosCiHighPct: ci.high,
      avgExcessReturnPct: mean(oosBucketExcess) !== null ? round2(mean(oosBucketExcess)!) : null,
    };
  });

  // EXIT accuracy on OOS
  const resolvedOosExits = signals.filter((s) => {
    const out = s.outcomes[key];
    return (
      s.verdict === 'EXIT' &&
      s.split === 'OOS' &&
      out &&
      out.netTotalReturnPct !== null &&
      out.status !== 'PENDING' &&
      out.status !== 'DATA_UNAVAILABLE'
    );
  });

  const exitAvoidedNeg = resolvedOosExits.filter(
    (s) => (s.outcomes[key]?.netTotalReturnPct ?? 0) < 0
  ).length;
  const exitUnderperfNifty = resolvedOosExits.filter(
    (s) => (s.outcomes[key]?.excessReturnPct ?? 0) < 0
  ).length;

  const oosN = oosLongs.length;

  return {
    horizonDays,
    horizonLabel,
    trainCutoffDate: TRAIN_CUTOFF_DATE,
    trainSampleCount: trainLongs.length,
    oosSampleCount: oosN,
    rawBrierScoreOos: oosN > 0 ? round3(rawBrierSum / oosN) : null,
    calibratedBrierScoreOos: oosN > 0 ? round3(calBrierSum / oosN) : null,
    rawLogLossOos: oosN > 0 ? round3(rawLogLossSum / oosN) : null,
    calibratedLogLossOos: oosN > 0 ? round3(calLogLossSum / oosN) : null,
    rawEceOosPct: oosN > 0 ? round2(rawEceNum / oosN) : null,
    calibratedEceOosPct: oosN > 0 ? round2(calEceNum / oosN) : null,
    exitSignalCountOos: resolvedOosExits.length,
    exitAvoidedNegativeRateOosPct:
      resolvedOosExits.length > 0 ? round2((exitAvoidedNeg / resolvedOosExits.length) * 100) : null,
    exitUnderperformedNiftyRateOosPct:
      resolvedOosExits.length > 0
        ? round2((exitUnderperfNifty / resolvedOosExits.length) * 100)
        : null,
    buckets,
  };
}

export function classifyStockEdgeTier(
  winRate3M: number | null,
  avgExcess3M: number | null,
  profitFactor3M: number | null
): StockEdgeTier {
  if (winRate3M === null) return 'Neutral';
  const pf = profitFactor3M ?? 1;
  const ex = avgExcess3M ?? 0;
  if (winRate3M >= 60 && ex >= 1.2 && pf >= 1.5) return 'Strong';
  if (winRate3M >= 52 && ex >= -0.5 && pf >= 1.15) return 'Moderate';
  if (winRate3M < 44 || (ex < -3.0 && pf < 0.9)) return 'Weak';
  return 'Neutral';
}

export function buildHorizonSummary(
  signals: BacktestSignalRecord[],
  horizonDays: BacktestHorizonDays,
  horizonLabel: '1M' | '3M' | '6M' | '1Y' | '5Y' | '10Y'
): BacktestHorizonSummary {
  const key = String(horizonDays);
  const buySignals = signals.filter((s) => s.verdict === 'BUY');
  const resolvedBuys = buySignals.filter((s) => {
    const o = s.outcomes[key];
    return o && o.status !== 'PENDING' && o.status !== 'DATA_UNAVAILABLE' && o.netTotalReturnPct !== null;
  });
  const pendingBuys = buySignals.filter((s) => s.outcomes[key]?.status === 'PENDING');

  const resolvedExits = signals.filter((s) => {
    const o = s.outcomes[key];
    return (
      s.verdict === 'EXIT' &&
      o &&
      o.status !== 'PENDING' &&
      o.status !== 'DATA_UNAVAILABLE' &&
      o.netTotalReturnPct !== null
    );
  });

  const netPriceRets = resolvedBuys.map((s) => s.outcomes[key].netPriceReturnPct!);
  const netTotalRets = resolvedBuys.map((s) => s.outcomes[key].netTotalReturnPct!);
  const niftyRets = resolvedBuys
    .map((s) => s.outcomes[key].niftyReturnPct)
    .filter((v): v is number => v !== null);
  const excessRets = resolvedBuys
    .map((s) => s.outcomes[key].excessReturnPct)
    .filter((v): v is number => v !== null);
  const dds = resolvedBuys
    .map((s) => s.outcomes[key].maxDrawdownPct)
    .filter((v): v is number => v !== null);

  const wins = resolvedBuys.filter((s) => (s.outcomes[key].netTotalReturnPct ?? 0) > 0).length;
  const beatsNifty = resolvedBuys.filter((s) => (s.outcomes[key].excessReturnPct ?? -1) > 0).length;
  const targetHits = resolvedBuys.filter((s) => s.outcomes[key].status === 'TARGET_HIT').length;
  const stopHits = resolvedBuys.filter(
    (s) => s.outcomes[key].status === 'STOP_HIT' || s.outcomes[key].status === 'BOTH_SAME_BAR'
  ).length;
  const sameBarCount = resolvedBuys.filter(
    (s) => s.outcomes[key].status === 'BOTH_SAME_BAR'
  ).length;

  const exitAvoided = resolvedExits.filter((s) => (s.outcomes[key].netTotalReturnPct ?? 0) < 0).length;
  const n = resolvedBuys.length;

  return {
    horizonDays,
    horizonLabel,
    resolvedBuyCount: n,
    pendingBuyCount: pendingBuys.length,
    resolvedExitCount: resolvedExits.length,
    buyWinRatePct: n > 0 ? round2((wins / n) * 100) : null,
    buyBeatNiftyRatePct:
      excessRets.length > 0 ? round2((beatsNifty / excessRets.length) * 100) : null,
    avgNetPriceReturnPct: mean(netPriceRets) !== null ? round2(mean(netPriceRets)!) : null,
    avgNetTotalReturnPct: mean(netTotalRets) !== null ? round2(mean(netTotalRets)!) : null,
    medianNetReturnPct: median(netTotalRets) !== null ? round2(median(netTotalRets)!) : null,
    avgNiftyReturnPct: mean(niftyRets) !== null ? round2(mean(niftyRets)!) : null,
    avgExcessReturnPct: mean(excessRets) !== null ? round2(mean(excessRets)!) : null,
    targetHitRatePct: n > 0 ? round2((targetHits / n) * 100) : null,
    stopHitRatePct: n > 0 ? round2((stopHits / n) * 100) : null,
    sameBarStopFirstCount: sameBarCount,
    avgMaxDrawdownPct: mean(dds) !== null ? round2(mean(dds)!) : null,
    profitFactor: computeProfitFactor(netTotalRets),
    exitAvoidanceRatePct:
      resolvedExits.length > 0 ? round2((exitAvoided / resolvedExits.length) * 100) : null,
  };
}

/**
 * Capital-constrained equal-weight portfolio simulation vs Nifty 50.
 * Opens BUY positions at T+1 open up to maxConcurrentPositions, closes on target/stop/EXIT/1Y expiry,
 * applies NSE transaction costs on both legs, and samples monthly equity curve points.
 */
export function simulatePortfolioEquityCurve(params: {
  seriesList: LoadedHistoricalSeries[];
  signals: BacktestSignalRecord[];
  niftyBars: HistoricalDailyBar[];
  costBps: number;
  maxConcurrentPositions: number;
}): { equityCurve: BacktestEquityPoint[]; metrics: BacktestPortfolioMetrics } {
  const { seriesList, signals, niftyBars, costBps, maxConcurrentPositions } = params;

  const emptyMetrics: BacktestPortfolioMetrics = {
    startDate: '',
    endDate: '',
    yearsSimulated: 0,
    portfolioCagrPct: 0,
    niftyCagrPct: 0,
    excessCagrPct: 0,
    portfolioTotalReturnPct: 0,
    niftyTotalReturnPct: 0,
    maxDrawdownPct: 0,
    niftyMaxDrawdownPct: 0,
    annualizedVolatilityPct: 0,
    sharpeRatio: null,
    sortinoRatio: null,
    profitFactor: null,
    avgWinPct: null,
    avgLossPct: null,
    totalClosedTrades: 0,
    annualTurnoverPct: 0,
  };

  if (niftyBars.length < 220 || signals.length === 0) {
    return { equityCurve: [], metrics: emptyMetrics };
  }

  // Build quick lookup: symbol -> Map<date, HistoricalDailyBar>
  const barBySymDate = new Map<string, Map<string, HistoricalDailyBar>>();
  for (const s of seriesList) {
    const m = new Map<string, HistoricalDailyBar>();
    for (const b of s.bars) m.set(b.date, b);
    barBySymDate.set(s.symbol, m);
  }

  // Group signals by entryDate (T+1 execution date)
  const buysByEntryDate = new Map<string, BacktestSignalRecord[]>();
  const exitsByEntryDate = new Map<string, Set<string>>();
  let earliestEntryDate = '9999-12-31';

  for (const sig of signals) {
    if (sig.entryDate < earliestEntryDate) earliestEntryDate = sig.entryDate;
    if (sig.verdict === 'BUY') {
      const list = buysByEntryDate.get(sig.entryDate) ?? [];
      list.push(sig);
      buysByEntryDate.set(sig.entryDate, list);
    } else if (sig.verdict === 'EXIT') {
      const set = exitsByEntryDate.get(sig.entryDate) ?? new Set<string>();
      set.add(sig.symbol);
      exitsByEntryDate.set(sig.entryDate, set);
    }
  }

  const timeline = niftyBars.filter((b) => b.date >= earliestEntryDate);
  if (timeline.length < 20) {
    return { equityCurve: [], metrics: emptyMetrics };
  }

  const initialCapital = 1_000_000;
  let cash = initialCapital;
  const costRate = clamp(costBps, 0, 200) / 10_000;
  const maxPos = clamp(Math.round(maxConcurrentPositions), 3, 25);

  interface OpenPos {
    symbol: string;
    shares: number;
    entryPrice: number;
    entryDate: string;
    targetPrice: number;
    stopLossPrice: number;
    lastPrice: number;
    daysHeld: number;
  }

  const openPositions = new Map<string, OpenPos>();
  const closedReturns: number[] = [];
  let totalTradedNotional = 0;

  const baseNifty = timeline[0].close;
  let peakEquity = initialCapital;
  let peakNifty = baseNifty;
  let maxPortDd = 0;
  let maxNiftyDd = 0;

  const monthlyCurve: BacktestEquityPoint[] = [];
  const monthlyReturns: number[] = [];
  let lastMonthKey = '';
  let lastMonthEquity = initialCapital;

  for (let i = 0; i < timeline.length; i++) {
    const date = timeline[i].date;
    const niftyClose = timeline[i].close;

    // 1. Check exits on existing positions (EXIT signal at open, gap/intraday stop/target, or 252-day expiry)
    const exitSymsToday = exitsByEntryDate.get(date);
    for (const [sym, pos] of Array.from(openPositions.entries())) {
      const bar = barBySymDate.get(sym)?.get(date);
      if (!bar) {
        pos.daysHeld++;
        continue;
      }
      pos.daysHeld++;

      let exitPx: number | null = null;
      if (exitSymsToday?.has(sym)) {
        exitPx = bar.open;
      } else if (bar.open <= pos.stopLossPrice) {
        exitPx = bar.open;
      } else if (bar.open >= pos.targetPrice) {
        exitPx = bar.open;
      } else {
        const hitStop = bar.low <= pos.stopLossPrice;
        const hitTarget = bar.high >= pos.targetPrice;
        if (hitStop && hitTarget) {
          exitPx = pos.stopLossPrice; // STOP_FIRST
        } else if (hitStop) {
          exitPx = pos.stopLossPrice;
        } else if (hitTarget) {
          exitPx = pos.targetPrice;
        } else if (pos.daysHeld >= 252) {
          exitPx = bar.close;
        }
      }

      if (exitPx !== null) {
        const grossProceeds = pos.shares * exitPx;
        const netProceeds = grossProceeds * (1 - costRate);
        cash += netProceeds;
        totalTradedNotional += grossProceeds;
        const tradeRetPct =
          ((exitPx * (1 - costRate)) / (pos.entryPrice * (1 + costRate)) - 1) * 100;
        closedReturns.push(tradeRetPct);
        openPositions.delete(sym);
      } else {
        pos.lastPrice = bar.close;
      }
    }

    // 2. Open new BUY positions scheduled for today's T+1 open (ranked by highest rawConfidence)
    const buyCandidates = buysByEntryDate.get(date);
    if (buyCandidates && buyCandidates.length > 0 && openPositions.size < maxPos) {
      const ranked = [...buyCandidates].sort((a, b) => b.rawConfidence - a.rawConfidence);
      for (const sig of ranked) {
        if (openPositions.size >= maxPos) break;
        if (openPositions.has(sig.symbol)) continue;
        const bar = barBySymDate.get(sig.symbol)?.get(date);
        if (!bar || bar.open <= 0) continue;

        const currentEquity =
          cash +
          Array.from(openPositions.values()).reduce((s, p) => s + p.shares * p.lastPrice, 0);
        const slotBudget = Math.min(cash * 0.99, currentEquity / maxPos);
        if (slotBudget < currentEquity * 0.03) continue;

        const effectiveEntry = bar.open * (1 + costRate);
        const shares = slotBudget / effectiveEntry;
        cash -= slotBudget;
        totalTradedNotional += slotBudget;
        openPositions.set(sig.symbol, {
          symbol: sig.symbol,
          shares,
          entryPrice: bar.open,
          entryDate: date,
          targetPrice: sig.targetPrice,
          stopLossPrice: sig.stopLossPrice,
          lastPrice: bar.close,
          daysHeld: 1,
        });
      }
    }

    // 3. Mark-to-market daily equity & drawdown
    let investedVal = 0;
    for (const pos of openPositions.values()) {
      investedVal += pos.shares * pos.lastPrice;
    }
    const equity = cash + investedVal;
    if (equity > peakEquity) peakEquity = equity;
    if (niftyClose > peakNifty) peakNifty = niftyClose;

    const portDd = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    const niftyDd = peakNifty > 0 ? ((peakNifty - niftyClose) / peakNifty) * 100 : 0;
    if (portDd > maxPortDd) maxPortDd = portDd;
    if (niftyDd > maxNiftyDd) maxNiftyDd = niftyDd;

    const monthKey = date.slice(0, 7);
    const isLastBar = i === timeline.length - 1;
    if (monthKey !== lastMonthKey || isLastBar) {
      if (lastMonthKey !== '' && lastMonthEquity > 0) {
        monthlyReturns.push((equity - lastMonthEquity) / lastMonthEquity);
      }
      lastMonthKey = monthKey;
      lastMonthEquity = equity;

      const point: BacktestEquityPoint = {
        date,
        portfolioIndexed: round2((equity / initialCapital) * 100),
        niftyIndexed: round2((niftyClose / baseNifty) * 100),
        drawdownPct: round2(-portDd),
        niftyDrawdownPct: round2(-niftyDd),
        activePositions: openPositions.size,
      };
      if (
        monthlyCurve.length > 0 &&
        monthlyCurve[monthlyCurve.length - 1].date.slice(0, 7) === monthKey
      ) {
        monthlyCurve[monthlyCurve.length - 1] = point;
      } else {
        monthlyCurve.push(point);
      }
    }
  }

  const startDate = timeline[0].date;
  const endDate = timeline[timeline.length - 1].date;
  const years = Math.max(0.25, daysBetweenIso(startDate, endDate) / 365.25);

  const finalEquity =
    cash + Array.from(openPositions.values()).reduce((s, p) => s + p.shares * p.lastPrice, 0);
  const finalNifty = timeline[timeline.length - 1].close;

  const portTotalRet = ((finalEquity - initialCapital) / initialCapital) * 100;
  const niftyTotalRet = ((finalNifty - baseNifty) / baseNifty) * 100;
  const portCagr = (Math.pow(Math.max(0.01, finalEquity / initialCapital), 1 / years) - 1) * 100;
  const niftyCagr = (Math.pow(Math.max(0.01, finalNifty / baseNifty), 1 / years) - 1) * 100;

  const annVol = stdDev(monthlyReturns) * Math.sqrt(12) * 100;
  const rfPct = 6.5; // India 91-day T-bill risk-free benchmark
  const sharpe = annVol > 0.5 ? round2((portCagr - rfPct) / annVol) : null;

  const downsideMonthly = monthlyReturns.filter((r) => r < 0);
  const downsideDev =
    downsideMonthly.length > 1
      ? Math.sqrt(
          downsideMonthly.reduce((sum, r) => sum + r * r, 0) / downsideMonthly.length
        ) *
        Math.sqrt(12) *
        100
      : 0;
  const sortino = downsideDev > 0.5 ? round2((portCagr - rfPct) / downsideDev) : null;

  const winRets = closedReturns.filter((r) => r > 0);
  const lossRets = closedReturns.filter((r) => r < 0);
  const avgEquity = (initialCapital + finalEquity) / 2;
  const annualTurnover = avgEquity > 0 ? (totalTradedNotional / 2 / avgEquity / years) * 100 : 0;

  return {
    equityCurve: monthlyCurve.slice(-140),
    metrics: {
      startDate,
      endDate,
      yearsSimulated: round2(years),
      portfolioCagrPct: round2(portCagr),
      niftyCagrPct: round2(niftyCagr),
      excessCagrPct: round2(portCagr - niftyCagr),
      portfolioTotalReturnPct: round2(portTotalRet),
      niftyTotalReturnPct: round2(niftyTotalRet),
      maxDrawdownPct: round2(maxPortDd),
      niftyMaxDrawdownPct: round2(maxNiftyDd),
      annualizedVolatilityPct: round2(annVol),
      sharpeRatio: sharpe,
      sortinoRatio: sortino,
      profitFactor: computeProfitFactor(closedReturns),
      avgWinPct: mean(winRets) !== null ? round2(mean(winRets)!) : null,
      avgLossPct: mean(lossRets) !== null ? round2(mean(lossRets)!) : null,
      totalClosedTrades: closedReturns.length,
      annualTurnoverPct: round2(annualTurnover),
    },
  };
}

export function evaluateSignalValidationTier(params: {
  calibratedWinProb3M: number | null;
  bucketOosCount: number;
  stockEdgeTier: StockEdgeTier | null;
  dataCompletenessPct?: number;
}): { validationTier: SignalValidationTier; validationReason: string } {
  const { calibratedWinProb3M, bucketOosCount, stockEdgeTier, dataCompletenessPct } = params;
  const reasons: string[] = [];

  if (calibratedWinProb3M === null) {
    reasons.push('No calibrated 3M bucket odds');
  } else if (calibratedWinProb3M < 55) {
    reasons.push(`Modest calibrated 3M odds (${calibratedWinProb3M.toFixed(0)}% < 55%)`);
  }

  if (bucketOosCount < MIN_EVIDENCE_OOS_SAMPLES) {
    reasons.push(`Small OOS bucket sample (n=${bucketOosCount} < ${MIN_EVIDENCE_OOS_SAMPLES})`);
  }

  if (stockEdgeTier === 'Weak') {
    reasons.push('Weak 10Y stock-level edge');
  }

  if (typeof dataCompletenessPct === 'number' && dataCompletenessPct < 75) {
    reasons.push(`Incomplete live inputs (${dataCompletenessPct}% < 75%)`);
  }

  if (reasons.length > 0) {
    return {
      validationTier: 'LOW_VALIDATION',
      validationReason: reasons.join(' · '),
    };
  }

  return {
    validationTier: 'EVIDENCE_BACKED',
    validationReason: `OOS bucket n=${bucketOosCount} · ${calibratedWinProb3M?.toFixed(0)}% calibrated 3M odds${
      stockEdgeTier ? ` · ${stockEdgeTier} 10Y edge` : ''
    }`,
  };
}
