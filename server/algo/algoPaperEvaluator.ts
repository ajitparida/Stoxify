import { getQuotes, getRawOhlcvCandles } from '../marketService.ts';
import type {
  AlgoOrderDraft,
  AlgoOrderRecord,
  AlgoPaperEvaluateResponse,
  AlgoPaperStrategyTelemetry,
  AlgoStrategyRecord,
  AlgoStrategyStatus,
  PaperPositionSnapshot,
} from '../../src/types/market.ts';
import { getIstDateString } from './algoRuleCompiler.ts';
import {
  buildIndicatorSeries,
  evaluateConditionGroup,
  type IndicatorSeries,
} from './algoIndicatorEvaluator.ts';

interface ReconstructedPos {
  symbol: string;
  quantity: number;
  avgEntryPrice: number;
  enteredAtIso: string;
}

function reconstructStrategyBook(
  strategy: AlgoStrategyRecord,
  orders: AlgoOrderRecord[],
  todayDateIst: string
) {
  const stratOrders = orders
    .filter((o) => o.strategyId === strategy.id && o.status === 'FILLED')
    .sort((a, b) => (a.executedAtIso || '').localeCompare(b.executedAtIso || ''));

  let cash = strategy.virtualCapital;
  let realizedPnlTotal = 0;
  let todayRealizedPnl = 0;
  const positions = new Map<string, ReconstructedPos>();

  for (const ord of stratOrders) {
    const sym = ord.symbol.toUpperCase();
    if (ord.side === 'BUY') {
      cash -= ord.notionalValue;
      const prev = positions.get(sym);
      if (!prev) {
        positions.set(sym, {
          symbol: sym,
          quantity: ord.quantity,
          avgEntryPrice: ord.price,
          enteredAtIso: ord.executedAtIso,
        });
      } else {
        const newQty = prev.quantity + ord.quantity;
        const totalCost = prev.quantity * prev.avgEntryPrice + ord.notionalValue;
        positions.set(sym, {
          symbol: sym,
          quantity: newQty,
          avgEntryPrice: newQty > 0 ? Number((totalCost / newQty).toFixed(2)) : ord.price,
          enteredAtIso: prev.enteredAtIso,
        });
      }
    } else if (ord.side === 'SELL') {
      cash += ord.notionalValue;
      realizedPnlTotal += ord.realizedPnl;
      if (ord.tradingDate === todayDateIst) {
        todayRealizedPnl += ord.realizedPnl;
      }
      const prev = positions.get(sym);
      if (prev) {
        const rem = prev.quantity - ord.quantity;
        if (rem <= 0) positions.delete(sym);
        else positions.set(sym, { ...prev, quantity: rem });
      }
    }
  }

  return {
    cash: Number(cash.toFixed(2)),
    realizedPnlTotal: Number(realizedPnlTotal.toFixed(2)),
    todayRealizedPnl: Number(todayRealizedPnl.toFixed(2)),
    positions,
  };
}

export async function evaluateLivePaperStrategies(
  strategies: AlgoStrategyRecord[],
  existingOrders: AlgoOrderRecord[]
): Promise<AlgoPaperEvaluateResponse> {
  const todayIst = getIstDateString();
  const nowIso = new Date().toISOString();

  // Gather all symbols across strategies + existing open positions
  const allSymbolsSet = new Set<string>();
  for (const st of strategies) {
    for (const s of st.symbols) allSymbolsSet.add(s.toUpperCase());
  }
  for (const o of existingOrders) {
    if (o.symbol) allSymbolsSet.add(o.symbol.toUpperCase());
  }

  const allSymbols = Array.from(allSymbolsSet);
  const quotes = allSymbols.length > 0 ? await getQuotes(allSymbols) : {};

  // Load 1y daily bars (for SMA50/SMA200/EMA20/RSI14) only for symbols in ACTIVE strategies
  const activeSymbols = Array.from(
    new Set(
      strategies
        .filter((s) => s.status === 'ACTIVE')
        .flatMap((s) => s.symbols.map((sym) => sym.toUpperCase()))
    )
  );

  const indicatorBySymbol = new Map<string, IndicatorSeries>();
  await Promise.all(
    activeSymbols.map(async (sym) => {
      const bars = await getRawOhlcvCandles(sym, '1y', '1d');
      if (bars.length >= 20) {
        indicatorBySymbol.set(sym, buildIndicatorSeries(bars));
      }
    })
  );

  const newOrders: AlgoOrderDraft[] = [];
  const strategyStatusUpdates: Array<{
    strategyId: string;
    status: AlgoStrategyStatus;
    reason: string;
  }> = [];
  const openPositions: PaperPositionSnapshot[] = [];
  const strategyTelemetry: AlgoPaperStrategyTelemetry[] = [];

  for (const strategy of strategies) {
    const book = reconstructStrategyBook(strategy, existingOrders, todayIst);
    let investedCapital = 0;
    let todayUnrealizedPnl = 0;

    // 1. Evaluate open positions for mark-to-market & exit triggers
    const openPosList = Array.from(book.positions.values());
    for (const pos of openPosList) {
      const liveQuote = quotes[pos.symbol];
      const livePrice = liveQuote?.price ?? pos.avgEntryPrice;
      const investedValue = pos.quantity * pos.avgEntryPrice;
      const marketValue = pos.quantity * livePrice;
      const unrealizedPnl = Number((marketValue - investedValue).toFixed(2));
      const unrealizedPnlPct =
        investedValue > 0 ? Number(((unrealizedPnl / investedValue) * 100).toFixed(2)) : 0;

      const stopLossPrice = Number((pos.avgEntryPrice * (1 - strategy.stopLossPct / 100)).toFixed(2));
      const targetPrice = Number((pos.avgEntryPrice * (1 + strategy.takeProfitPct / 100)).toFixed(2));

      let closedThisTick = false;
      if (strategy.status === 'ACTIVE') {
        const indSeries = indicatorBySymbol.get(pos.symbol);
        const exitSignalHit =
          indSeries &&
          evaluateConditionGroup(
            indSeries,
            indSeries.bars.length - 1,
            strategy.exitConditions,
            'OR'
          );

        let sellReason: string | null = null;
        if (livePrice <= stopLossPrice) {
          sellReason = `Stop-loss hit at ₹${livePrice} (SL ₹${stopLossPrice})`;
        } else if (livePrice >= targetPrice) {
          sellReason = `Target profit reached at ₹${livePrice} (Target ₹${targetPrice})`;
        } else if (exitSignalHit) {
          sellReason = `Exit technical condition matched at ₹${livePrice}`;
        }

        if (sellReason) {
          closedThisTick = true;
          const execSellPrice = Number(
            (livePrice * (1 - strategy.slippageBps / 10_000)).toFixed(2)
          );
          const proceeds = Number((pos.quantity * execSellPrice).toFixed(2));
          const realized = Number((proceeds - pos.quantity * pos.avgEntryPrice).toFixed(2));

          book.cash += proceeds;
          book.realizedPnlTotal += realized;
          book.todayRealizedPnl += realized;

          newOrders.push({
            strategyId: strategy.id,
            strategyName: strategy.name,
            symbol: pos.symbol,
            side: 'SELL',
            status: 'FILLED',
            quantity: pos.quantity,
            price: execSellPrice,
            notionalValue: proceeds,
            realizedPnl: realized,
            triggerReason: sellReason,
            executedAtIso: nowIso,
            tradingDate: todayIst,
          });
        }
      }

      if (!closedThisTick) {
        investedCapital += investedValue;
        todayUnrealizedPnl += unrealizedPnl;
        openPositions.push({
          strategyId: strategy.id,
          strategyName: strategy.name,
          symbol: pos.symbol,
          ticker: pos.symbol.replace(/\.(NS|BO)$/, ''),
          quantity: pos.quantity,
          avgEntryPrice: pos.avgEntryPrice,
          livePrice,
          investedValue: Number(investedValue.toFixed(2)),
          marketValue: Number(marketValue.toFixed(2)),
          unrealizedPnl,
          unrealizedPnlPct,
          stopLossPrice,
          targetPrice,
          enteredAtIso: pos.enteredAtIso,
        });
      }
    }

    // 2. Enforce Daily Loss Cap Circuit-Breaker before evaluating new entries
    const todayTotalPnl = Number((book.todayRealizedPnl + todayUnrealizedPnl).toFixed(2));
    const todayLossPct =
      todayTotalPnl < 0 && strategy.virtualCapital > 0
        ? Number(((Math.abs(todayTotalPnl) / strategy.virtualCapital) * 100).toFixed(2))
        : 0;
    const dailyCapBreached = todayLossPct >= strategy.dailyLossCapPct;

    let currentOpenCount = openPositions.filter((p) => p.strategyId === strategy.id).length;

    if (strategy.status === 'ACTIVE' && dailyCapBreached) {
      strategyStatusUpdates.push({
        strategyId: strategy.id,
        status: 'PAUSED_RISK_CAP',
        reason: `Daily loss -${todayLossPct.toFixed(2)}% reached circuit-breaker cap (-${strategy.dailyLossCapPct}%).`,
      });
      const fallbackSym = strategy.symbols[0] || 'RELIANCE.NS';
      const fallbackPrice = quotes[fallbackSym]?.price ?? 1000;
      newOrders.push({
        strategyId: strategy.id,
        strategyName: strategy.name,
        symbol: fallbackSym,
        side: 'BUY',
        status: 'BLOCKED_RISK_CAP',
        quantity: 0,
        price: fallbackPrice,
        notionalValue: 0,
        realizedPnl: 0,
        triggerReason: `Daily loss cap (-${strategy.dailyLossCapPct}%) breached; bot auto-paused.`,
        executedAtIso: nowIso,
        tradingDate: todayIst,
      });
    } else if (strategy.status === 'ACTIVE') {
      // 3. Evaluate Entry Signals across target symbols
      for (const rawSym of strategy.symbols) {
        if (currentOpenCount >= strategy.maxOpenPositions) break;
        const sym = rawSym.toUpperCase();
        const alreadyOpen = openPositions.some(
          (p) => p.strategyId === strategy.id && p.symbol === sym
        );
        if (alreadyOpen) continue;

        const indSeries = indicatorBySymbol.get(sym);
        const liveQuote = quotes[sym];
        if (!indSeries || !liveQuote || liveQuote.price <= 0) continue;

        const shouldEnter = evaluateConditionGroup(
          indSeries,
          indSeries.bars.length - 1,
          strategy.entryConditions,
          strategy.logicOperator
        );
        if (!shouldEnter) continue;

        const totalEquity = book.cash + investedCapital + todayUnrealizedPnl;
        const budget = Math.min(book.cash, (totalEquity * strategy.allocationPercent) / 100);
        const execBuyPrice = Number(
          (liveQuote.price * (1 + strategy.slippageBps / 10_000)).toFixed(2)
        );
        const qty = Math.floor(budget / execBuyPrice);

        if (qty < 1) {
          newOrders.push({
            strategyId: strategy.id,
            strategyName: strategy.name,
            symbol: sym,
            side: 'BUY',
            status: 'BLOCKED_FUNDS',
            quantity: 0,
            price: execBuyPrice,
            notionalValue: 0,
            realizedPnl: 0,
            triggerReason: `Entry signal triggered at ₹${execBuyPrice}, insufficient virtual cash (₹${Math.round(book.cash)}).`,
            executedAtIso: nowIso,
            tradingDate: todayIst,
          });
          continue;
        }

        const notional = Number((qty * execBuyPrice).toFixed(2));
        book.cash -= notional;
        investedCapital += notional;
        currentOpenCount += 1;

        newOrders.push({
          strategyId: strategy.id,
          strategyName: strategy.name,
          symbol: sym,
          side: 'BUY',
          status: 'FILLED',
          quantity: qty,
          price: execBuyPrice,
          notionalValue: notional,
          realizedPnl: 0,
          triggerReason: `Entry rule matched: ${strategy.entryConditions.map((c) => c.label).join(` ${strategy.logicOperator} `)}`,
          executedAtIso: nowIso,
          tradingDate: todayIst,
        });

        openPositions.push({
          strategyId: strategy.id,
          strategyName: strategy.name,
          symbol: sym,
          ticker: sym.replace(/\.(NS|BO)$/, ''),
          quantity: qty,
          avgEntryPrice: execBuyPrice,
          livePrice: liveQuote.price,
          investedValue: notional,
          marketValue: Number((qty * liveQuote.price).toFixed(2)),
          unrealizedPnl: Number(((liveQuote.price - execBuyPrice) * qty).toFixed(2)),
          unrealizedPnlPct: Number(
            (((liveQuote.price - execBuyPrice) / execBuyPrice) * 100).toFixed(2)
          ),
          stopLossPrice: Number((execBuyPrice * (1 - strategy.stopLossPct / 100)).toFixed(2)),
          targetPrice: Number((execBuyPrice * (1 + strategy.takeProfitPct / 100)).toFixed(2)),
          enteredAtIso: nowIso,
        });
      }
    }

    strategyTelemetry.push({
      strategyId: strategy.id,
      strategyName: strategy.name,
      status: dailyCapBreached && strategy.status === 'ACTIVE' ? 'PAUSED_RISK_CAP' : strategy.status,
      virtualCapital: strategy.virtualCapital,
      availableCash: Number(book.cash.toFixed(2)),
      investedCapital: Number(investedCapital.toFixed(2)),
      realizedPnlTotal: Number(book.realizedPnlTotal.toFixed(2)),
      todayRealizedPnl: Number(book.todayRealizedPnl.toFixed(2)),
      todayUnrealizedPnl: Number(todayUnrealizedPnl.toFixed(2)),
      todayTotalPnl,
      todayLossPct,
      dailyLossCapPct: strategy.dailyLossCapPct,
      dailyCapBreached,
      openPositionsCount: currentOpenCount,
      maxOpenPositions: strategy.maxOpenPositions,
    });
  }

  return {
    newOrders,
    strategyStatusUpdates,
    openPositions,
    strategyTelemetry,
    evaluatedAt: nowIso,
  };
}
