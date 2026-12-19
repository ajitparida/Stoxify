import { getRawOhlcvCandles } from './marketService.ts';
import type {
  AlgoBacktestResult,
  AlgoBacktestTrade,
  AlgoEquityCurvePoint,
  AlgoExitReason,
  AlgoStrategyDraft,
} from '../src/types/market.ts';
import {
  compileAlgoStrategyFromPrompt,
  formatIstLabel,
  formatRuleLabel,
  getIstDateString,
  normalizeStrategyDraft,
} from './algo/algoRuleCompiler.ts';
import {
  buildIndicatorSeries,
  evaluateConditionGroup,
  getWarmupParams,
  type IndicatorSeries,
} from './algo/algoIndicatorEvaluator.ts';
import { evaluateLivePaperStrategies } from './algo/algoPaperEvaluator.ts';

export { compileAlgoStrategyFromPrompt, evaluateLivePaperStrategies, formatRuleLabel };

export async function runHistoricalBacktest(
  rawStrategy: AlgoStrategyDraft
): Promise<AlgoBacktestResult> {
  const symbols = Array.from(
    new Set(
      (rawStrategy.symbols || [])
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length > 0)
    )
  ).slice(0, 10);

  if (symbols.length === 0) {
    throw new Error('Select at least one valid NSE/BSE symbol to run a historical backtest.');
  }

  const strategy = normalizeStrategyDraft(rawStrategy, rawStrategy.prompt || rawStrategy.name, symbols);
  const { fetchRange, fetchInterval, windowSeconds } = getWarmupParams(strategy.timeframe);

  // Fetch target symbols + Nifty 50 benchmark in parallel
  const allFetchTargets = Array.from(new Set([...symbols, '^NSEI']));
  const rawSeriesEntries = await Promise.all(
    allFetchTargets.map(async (sym) => {
      const bars = await getRawOhlcvCandles(sym, fetchRange, fetchInterval);
      return { sym, bars };
    })
  );

  const seriesMap = new Map<string, IndicatorSeries>();
  const timestampIndexMap = new Map<string, Map<number, number>>();

  for (const entry of rawSeriesEntries) {
    if (entry.bars.length < 15) continue;
    const indSeries = buildIndicatorSeries(entry.bars);
    seriesMap.set(entry.sym, indSeries);
    const tsMap = new Map<number, number>();
    entry.bars.forEach((b, idx) => tsMap.set(b.timestamp, idx));
    timestampIndexMap.set(entry.sym, tsMap);
  }

  const validSymbols = symbols.filter((s) => seriesMap.has(s));
  if (validSymbols.length === 0) {
    throw new Error(
      `Unable to load historical OHLCV bars for ${symbols.join(', ')}. Verify valid NSE (.NS) or BSE (.BO) tickers.`
    );
  }

  // Build sorted timeline of simulation timestamps within the requested lookback window
  const allTimestampsSet = new Set<number>();
  let maxTs = 0;
  for (const sym of validSymbols) {
    const bars = seriesMap.get(sym)!.bars;
    for (const b of bars) {
      allTimestampsSet.add(b.timestamp);
      if (b.timestamp > maxTs) maxTs = b.timestamp;
    }
  }

  const windowStartTs = maxTs - windowSeconds;
  let timeline = Array.from(allTimestampsSet)
    .filter((ts) => ts >= windowStartTs)
    .sort((a, b) => a - b);

  // For intraday 1d, ensure at least last trading session bars (~50-75)
  if (strategy.timeframe === '1d' && timeline.length < 20) {
    const sortedAll = Array.from(allTimestampsSet).sort((a, b) => a - b);
    timeline = sortedAll.slice(-75);
  }

  if (timeline.length < 5) {
    throw new Error('Insufficient OHLCV bars in the requested timeframe to execute simulation.');
  }

  const niftySeries = seriesMap.get('^NSEI') ?? null;
  const niftyTsMap = timestampIndexMap.get('^NSEI') ?? null;
  let niftyFirstClose: number | null = null;
  let lastNiftyClose: number | null = null;

  let cash = strategy.virtualCapital;
  const slippageFrac = strategy.slippageBps / 10_000;
  const lastPriceBySymbol = new Map<string, number>();

  interface OpenPos {
    symbol: string;
    quantity: number;
    entryPrice: number;
    entryDate: string;
    entryTimelineIdx: number;
    highestPrice: number;
    stopLossPrice: number;
    targetPrice: number;
  }

  const openPositions = new Map<string, OpenPos>();
  const trades: AlgoBacktestTrade[] = [];
  const equityCurve: AlgoEquityCurvePoint[] = [];
  const guardrailEvents: Array<{ dateLabel: string; message: string }> = [];

  let currentDay = '';
  let dayStartEquity = strategy.virtualCapital;
  let haltedForDay = false;
  let guardrailHaltsTriggered = 0;
  let peakEquity = strategy.virtualCapital;
  let maxDrawdownPct = 0;

  const computeTotalEquity = () => {
    let holdingsVal = 0;
    for (const pos of openPositions.values()) {
      const p = lastPriceBySymbol.get(pos.symbol) ?? pos.entryPrice;
      holdingsVal += pos.quantity * p;
    }
    return cash + holdingsVal;
  };

  const closePosition = (
    pos: OpenPos,
    rawExitPrice: number,
    exitDate: string,
    exitBarIdx: number,
    exitReason: AlgoExitReason
  ) => {
    const execExitPrice = Number((rawExitPrice * (1 - slippageFrac)).toFixed(2));
    const exitProceeds = pos.quantity * execExitPrice;
    const entryCost = pos.quantity * pos.entryPrice;
    const netPnl = Number((exitProceeds - entryCost).toFixed(2));
    const grossPnl = Number(((rawExitPrice - pos.entryPrice) * pos.quantity).toFixed(2));
    const pnlPct = entryCost > 0 ? Number(((netPnl / entryCost) * 100).toFixed(2)) : 0;

    cash += exitProceeds;
    openPositions.delete(pos.symbol);

    trades.push({
      id: `bt_${trades.length + 1}_${pos.symbol}`,
      symbol: pos.symbol,
      ticker: pos.symbol.replace(/\.(NS|BO)$/, ''),
      entryDate: pos.entryDate,
      exitDate,
      barsHeld: Math.max(1, exitBarIdx - pos.entryTimelineIdx),
      quantity: pos.quantity,
      entryPrice: pos.entryPrice,
      exitPrice: execExitPrice,
      grossPnl,
      netPnl,
      pnlPct,
      exitReason,
    });
  };

  for (let tIdx = 0; tIdx < timeline.length; tIdx++) {
    const ts = timeline[tIdx];
    const barDateIst = getIstDateString(ts * 1000);
    const dateLabel = formatIstLabel(ts, strategy.timeframe);

    // Update latest prices across symbols present at timestamp ts
    for (const sym of validSymbols) {
      const sIdx = timestampIndexMap.get(sym)?.get(ts);
      if (sIdx !== undefined) {
        const bar = seriesMap.get(sym)!.bars[sIdx];
        lastPriceBySymbol.set(sym, bar.close);
      }
    }

    // Track daily start equity & reset daily circuit-breaker at new IST trading day
    if (barDateIst !== currentDay) {
      currentDay = barDateIst;
      dayStartEquity = computeTotalEquity();
      haltedForDay = false;
    }

    // 1. Evaluate exits on open positions (Stop-Loss, Trailing Stop, Take-Profit, Exit Signal)
    for (const pos of Array.from(openPositions.values())) {
      const sIdx = timestampIndexMap.get(pos.symbol)?.get(ts);
      if (sIdx === undefined) continue;
      const series = seriesMap.get(pos.symbol)!;
      const bar = series.bars[sIdx];

      const trailingStop =
        strategy.trailingStopPct > 0
          ? pos.highestPrice * (1 - strategy.trailingStopPct / 100)
          : 0;
      const effectiveStop = Math.max(pos.stopLossPrice, trailingStop);

      if (bar.low <= effectiveStop) {
        const fillPrice = Math.min(bar.open, effectiveStop);
        const reason: AlgoExitReason =
          trailingStop > pos.stopLossPrice ? 'TRAILING_STOP' : 'STOP_LOSS';
        closePosition(pos, fillPrice, dateLabel, tIdx, reason);
        continue;
      }

      if (bar.high >= pos.targetPrice) {
        const fillPrice = Math.max(bar.open, pos.targetPrice);
        closePosition(pos, fillPrice, dateLabel, tIdx, 'TARGET');
        continue;
      }

      if (bar.high > pos.highestPrice) {
        pos.highestPrice = bar.high;
      }

      if (evaluateConditionGroup(series, sIdx, strategy.exitConditions, 'OR')) {
        closePosition(pos, bar.close, dateLabel, tIdx, 'EXIT_SIGNAL');
      }
    }

    // 2. Check Daily Loss Cap Circuit-Breaker
    const midEquity = computeTotalEquity();
    const dayLossPct =
      dayStartEquity > 0 ? ((dayStartEquity - midEquity) / dayStartEquity) * 100 : 0;

    if (!haltedForDay && dayLossPct >= strategy.dailyLossCapPct) {
      haltedForDay = true;
      guardrailHaltsTriggered += 1;
      guardrailEvents.push({
        dateLabel,
        message: `Daily loss cap (-${strategy.dailyLossCapPct}%) triggered at -${dayLossPct.toFixed(
          2
        )}%; blocked new entries and flattened open risk.`,
      });

      // Flatten losing positions on circuit-breaker
      for (const pos of Array.from(openPositions.values())) {
        const p = lastPriceBySymbol.get(pos.symbol) ?? pos.entryPrice;
        closePosition(pos, p, dateLabel, tIdx, 'DAILY_LOSS_CAP');
      }
    }

    // 3. Evaluate entries if not halted and position slots remain
    if (!haltedForDay && openPositions.size < strategy.maxOpenPositions) {
      for (const sym of validSymbols) {
        if (openPositions.size >= strategy.maxOpenPositions) break;
        if (openPositions.has(sym)) continue;

        const sIdx = timestampIndexMap.get(sym)?.get(ts);
        if (sIdx === undefined) continue;
        const series = seriesMap.get(sym)!;
        const bar = series.bars[sIdx];

        const shouldEnter = evaluateConditionGroup(
          series,
          sIdx,
          strategy.entryConditions,
          strategy.logicOperator
        );
        if (!shouldEnter) continue;

        const currentEquity = computeTotalEquity();
        const targetBudget = Math.min(cash, (currentEquity * strategy.allocationPercent) / 100);
        const execEntryPrice = Number((bar.close * (1 + slippageFrac)).toFixed(2));
        const qty = Math.floor(targetBudget / execEntryPrice);

        if (qty >= 1 && qty * execEntryPrice <= cash) {
          cash -= qty * execEntryPrice;
          openPositions.set(sym, {
            symbol: sym,
            quantity: qty,
            entryPrice: execEntryPrice,
            entryDate: dateLabel,
            entryTimelineIdx: tIdx,
            highestPrice: bar.close,
            stopLossPrice: Number((execEntryPrice * (1 - strategy.stopLossPct / 100)).toFixed(2)),
            targetPrice: Number((execEntryPrice * (1 + strategy.takeProfitPct / 100)).toFixed(2)),
          });
        }
      }
    }

    // 4. Record Equity Curve & Nifty Benchmark point
    const endBarEquity = computeTotalEquity();
    if (endBarEquity > peakEquity) peakEquity = endBarEquity;
    const ddPct = peakEquity > 0 ? -((peakEquity - endBarEquity) / peakEquity) * 100 : 0;
    if (Math.abs(ddPct) > maxDrawdownPct) maxDrawdownPct = Math.abs(ddPct);

    if (niftySeries && niftyTsMap) {
      const nIdx = niftyTsMap.get(ts);
      if (nIdx !== undefined) {
        const nc = niftySeries.bars[nIdx].close;
        if (niftyFirstClose === null) niftyFirstClose = nc;
        lastNiftyClose = nc;
      }
    }

    const benchEquity =
      niftyFirstClose && lastNiftyClose
        ? strategy.virtualCapital * (lastNiftyClose / niftyFirstClose)
        : strategy.virtualCapital;

    equityCurve.push({
      dateLabel,
      equity: Number(endBarEquity.toFixed(0)),
      benchmarkEquity: Number(benchEquity.toFixed(0)),
      equityIndexed: Number(((endBarEquity / strategy.virtualCapital) * 100).toFixed(2)),
      niftyIndexed: Number(((benchEquity / strategy.virtualCapital) * 100).toFixed(2)),
      drawdownPct: Number(ddPct.toFixed(2)),
    });
  }

  // Close remaining open positions cleanly on final bar so trade ledger balances final equity
  const lastTs = timeline[timeline.length - 1];
  const lastDateLabel = formatIstLabel(lastTs, strategy.timeframe);
  for (const pos of Array.from(openPositions.values())) {
    const lastP = lastPriceBySymbol.get(pos.symbol) ?? pos.entryPrice;
    closePosition(pos, lastP, lastDateLabel, timeline.length - 1, 'END_OF_WINDOW');
  }

  const finalEquity = Number(cash.toFixed(2));
  const netPnl = Number((finalEquity - strategy.virtualCapital).toFixed(2));
  const totalReturnPct = Number(((netPnl / strategy.virtualCapital) * 100).toFixed(2));

  const lastPoint = equityCurve[equityCurve.length - 1];
  if (lastPoint) {
    lastPoint.equity = Number(finalEquity.toFixed(0));
    lastPoint.equityIndexed = Number(((finalEquity / strategy.virtualCapital) * 100).toFixed(2));
  }

  const niftyReturnPct =
    niftyFirstClose && lastNiftyClose
      ? Number((((lastNiftyClose - niftyFirstClose) / niftyFirstClose) * 100).toFixed(2))
      : 0;
  const alphaPct = Number((totalReturnPct - niftyReturnPct).toFixed(2));

  // Annualize CAGR & Sharpe based on elapsed years
  const elapsedDays = Math.max(1, (timeline[timeline.length - 1] - timeline[0]) / 86400);
  const years = Math.max(elapsedDays / 365.25, 1 / 252);
  const cagrPct =
    years >= 0.08 && finalEquity > 0
      ? Number(((Math.pow(finalEquity / strategy.virtualCapital, 1 / years) - 1) * 100).toFixed(2))
      : totalReturnPct;

  const barReturns: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const prevEq = equityCurve[i - 1].equity;
    if (prevEq > 0) {
      barReturns.push((equityCurve[i].equity - prevEq) / prevEq);
    }
  }
  const barsPerYear =
    strategy.timeframe === '1d' ? 252 * 75 : strategy.timeframe === '5d' ? 252 * 25 : 252;
  let sharpeRatio = 0;
  if (barReturns.length > 2) {
    const mean = barReturns.reduce((a, b) => a + b, 0) / barReturns.length;
    const variance =
      barReturns.reduce((acc, r) => acc + Math.pow(r - mean, 2), 0) / (barReturns.length - 1);
    const std = Math.sqrt(variance);
    if (std > 0) {
      sharpeRatio = Number((((mean - 0.065 / barsPerYear) / std) * Math.sqrt(barsPerYear)).toFixed(2));
    }
  }

  const winningTrades = trades.filter((t) => t.netPnl > 0).length;
  const losingTrades = trades.filter((t) => t.netPnl <= 0).length;
  const totalTrades = trades.length;
  const winRatePct =
    totalTrades > 0 ? Number(((winningTrades / totalTrades) * 100).toFixed(1)) : 0;

  const grossWins = trades.filter((t) => t.netPnl > 0).reduce((s, t) => s + t.netPnl, 0);
  const grossLossesAbs = Math.abs(
    trades.filter((t) => t.netPnl < 0).reduce((s, t) => s + t.netPnl, 0)
  );
  const profitFactor =
    grossLossesAbs > 0
      ? Number((grossWins / grossLossesAbs).toFixed(2))
      : grossWins > 0
        ? 9.99
        : 0;

  const avgHoldingBars =
    totalTrades > 0
      ? Number((trades.reduce((s, t) => s + t.barsHeld, 0) / totalTrades).toFixed(1))
      : 0;

  return {
    strategyName: strategy.name,
    timeframe: strategy.timeframe,
    symbolsTested: validSymbols,
    barCount: timeline.length,
    summary: {
      initialCapital: strategy.virtualCapital,
      finalEquity: Math.round(finalEquity),
      netPnl: Math.round(netPnl),
      totalReturnPct,
      niftyReturnPct,
      alphaPct,
      cagrPct,
      sharpeRatio,
      maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
      winRatePct,
      profitFactor,
      totalTrades,
      winningTrades,
      losingTrades,
      guardrailHaltsTriggered,
      avgHoldingBars,
    },
    equityCurve,
    trades: trades.slice().reverse(),
    guardrailEvents,
    ranAt: new Date().toISOString(),
  };
}
