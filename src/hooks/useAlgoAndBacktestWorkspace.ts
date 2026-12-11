import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  batchCreateAlgoOrders,
  batchDeleteAlgoOrders,
  createAlgoStrategy,
  deleteAlgoStrategy,
  deleteBacktestRun,
  saveBacktestRun,
  subscribeAlgoOrders,
  subscribeAlgoStrategies,
  subscribeBacktestRuns,
  updateAlgoStrategy,
  updateAlgoStrategyStatus,
} from '../firebase';
import type {
  AlgoOrderDraft,
  AlgoOrderRecord,
  AlgoPaperEvaluateResponse,
  AlgoStrategyDraft,
  AlgoStrategyRecord,
  AlgoStrategyStatus,
  AlgoTimeframe,
  BacktestRunFirestoreRecord,
  BacktestRunResult,
  MarketQuote,
  ObTimeframe,
  PaperPositionSnapshot,
} from '../types/market';
import { formatINR } from '../utils/portfolioAnalytics';

type ShowToastFn = (message: string, type?: 'success' | 'error') => void;

export function buildObHandoffStrategyDraft(setup: {
  symbol: string;
  ticker: string;
  companyName: string;
  timeframe: ObTimeframe;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  stopLoss: number;
  targetPrice: number;
  setupLabel: string;
}): AlgoStrategyDraft {
  const slPct = Math.max(
    1,
    Math.min(
      15,
      Number(
        (
          (Math.abs(setup.entryPrice - setup.stopLoss) / Math.max(1, setup.entryPrice)) *
          100
        ).toFixed(1)
      )
    )
  );
  const tpPct = Math.max(
    2,
    Math.min(
      35,
      Number(
        (
          (Math.abs(setup.targetPrice - setup.entryPrice) / Math.max(1, setup.entryPrice)) *
          100
        ).toFixed(1)
      )
    )
  );
  const algoTf: AlgoTimeframe =
    setup.timeframe === '1d' ? '1y' : setup.timeframe === '1h' ? '6mo' : '1mo';

  return {
    name: `${setup.ticker} SMC ${setup.direction === 'LONG' ? 'Bull OB' : 'Bear OB'} (${setup.timeframe})`,
    prompt: `Order Block Terminal handoff for ${setup.ticker} (${setup.setupLabel}). Entry near ₹${setup.entryPrice.toFixed(2)}, Stop-Loss ₹${setup.stopLoss.toFixed(2)} (${slPct}%), Target ₹${setup.targetPrice.toFixed(2)} (${tpPct}%).`,
    summary: `SMC Order Block retest strategy on ${setup.ticker} (${setup.timeframe}) with ${slPct}% stop-loss and ${tpPct}% take-profit.`,
    symbols: [setup.symbol],
    timeframe: algoTf,
    logicOperator: 'AND',
    entryConditions:
      setup.direction === 'LONG'
        ? [
            {
              id: 'ob_cond_1',
              indicator: 'RSI_14',
              comparator: 'LTE',
              threshold: 52,
              label: 'RSI(14) <= 52 pullback into Bullish OB',
            },
            {
              id: 'ob_cond_2',
              indicator: 'VOLUME_RATIO',
              comparator: 'GTE',
              threshold: 1.15,
              label: 'Volume >= 1.15x institutional activity',
            },
          ]
        : [
            {
              id: 'ob_cond_1',
              indicator: 'RSI_14',
              comparator: 'GTE',
              threshold: 55,
              label: 'RSI(14) >= 55 retest into Bearish OB',
            },
            {
              id: 'ob_cond_2',
              indicator: 'VOLUME_RATIO',
              comparator: 'GTE',
              threshold: 1.15,
              label: 'Volume >= 1.15x institutional supply',
            },
          ],
    exitConditions: [
      {
        id: 'ob_exit_1',
        indicator: 'RSI_14',
        comparator: setup.direction === 'LONG' ? 'GTE' : 'LTE',
        threshold: setup.direction === 'LONG' ? 74 : 28,
        label:
          setup.direction === 'LONG'
            ? 'RSI(14) >= 74 liquidity distribution exit'
            : 'RSI(14) <= 28 liquidity exhaustion cover',
      },
    ],
    virtualCapital: 250000,
    allocationPercent: 25,
    stopLossPct: slPct,
    takeProfitPct: tpPct,
    trailingStopPct: Math.max(1, Number((slPct * 0.8).toFixed(1))),
    maxOpenPositions: 1,
    dailyLossCapPct: 3,
    slippageBps: 10,
  };
}

interface UseAlgoAndBacktestWorkspaceParams {
  user: User | null;
  authReady: boolean;
  isAlgoActive: boolean;
  showToast: ShowToastFn;
}

export function useAlgoAndBacktestWorkspace({
  user,
  authReady,
  isAlgoActive,
  showToast,
}: UseAlgoAndBacktestWorkspaceParams) {
  const [cloudAlgoStrategies, setCloudAlgoStrategies] = useState<AlgoStrategyRecord[]>([]);
  const [cloudAlgoOrders, setCloudAlgoOrders] = useState<AlgoOrderRecord[]>([]);
  const [cloudBacktestRuns, setCloudBacktestRuns] = useState<BacktestRunFirestoreRecord[]>([]);

  const [guestAlgoStrategies, setGuestAlgoStrategies] = useState<AlgoStrategyRecord[]>([]);
  const [guestAlgoOrders, setGuestAlgoOrders] = useState<AlgoOrderRecord[]>([]);
  const [guestBacktestRuns, setGuestBacktestRuns] = useState<BacktestRunFirestoreRecord[]>([]);

  const [backtestSymbolFilter, setBacktestSymbolFilter] = useState<string | null>(null);
  const [paperEvalResult, setPaperEvalResult] = useState<AlgoPaperEvaluateResponse | null>(null);
  const [paperEvalLoading, setPaperEvalLoading] = useState(false);
  const [autoTickAlgo, setAutoTickAlgo] = useState(true);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudAlgoStrategies([]);
      setCloudAlgoOrders([]);
      setCloudBacktestRuns([]);
      return;
    }

    const unsubAlgoStrategies = subscribeAlgoStrategies(
      user.uid,
      (items) => setCloudAlgoStrategies(items),
      (err) => {
        console.error(err);
        showToast('Unable to sync cloud algo strategies.', 'error');
      }
    );

    const unsubAlgoOrders = subscribeAlgoOrders(
      user.uid,
      (items) => setCloudAlgoOrders(items),
      (err) => {
        console.error(err);
        showToast('Unable to sync cloud paper order book.', 'error');
      }
    );

    const unsubBacktestRuns = subscribeBacktestRuns(
      user.uid,
      (items) => setCloudBacktestRuns(items),
      (err) => {
        console.error(err);
        showToast('Unable to sync saved backtest runs.', 'error');
      }
    );

    return () => {
      unsubAlgoStrategies();
      unsubAlgoOrders();
      unsubBacktestRuns();
    };
  }, [authReady, user, showToast]);

  const activeAlgoStrategies = user ? cloudAlgoStrategies : guestAlgoStrategies;
  const activeAlgoOrders = user ? cloudAlgoOrders : guestAlgoOrders;
  const activeBacktestRuns = user ? cloudBacktestRuns : guestBacktestRuns;

  const evaluatePaperEngine = useCallback(
    async (
      strategiesOverride?: AlgoStrategyRecord[],
      ordersOverride?: AlgoOrderRecord[]
    ) => {
      const targetStrategies = strategiesOverride ?? activeAlgoStrategies;
      const targetOrders = ordersOverride ?? activeAlgoOrders;

      if (targetStrategies.length === 0) {
        setPaperEvalResult({
          newOrders: [],
          strategyStatusUpdates: [],
          openPositions: [],
          strategyTelemetry: [],
          evaluatedAt: new Date().toISOString(),
        });
        return;
      }

      setPaperEvalLoading(true);
      try {
        const res = await fetch('/api/algo/paper-evaluate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            strategies: targetStrategies,
            orders: targetOrders,
          }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || 'Paper engine scan failed.');
        }
        const evalData = (await res.json()) as AlgoPaperEvaluateResponse;
        setPaperEvalResult(evalData);

        if (evalData.newOrders.length > 0) {
          if (user) {
            await batchCreateAlgoOrders(user.uid, evalData.newOrders);
          } else {
            const stamped: AlgoOrderRecord[] = evalData.newOrders.map((o, idx) => ({
              ...o,
              id: `g_ord_${Date.now()}_${idx}`,
              userId: 'guest',
            }));
            setGuestAlgoOrders((prev) => [...stamped, ...prev]);
          }
        }

        if (evalData.strategyStatusUpdates.length > 0) {
          for (const upd of evalData.strategyStatusUpdates) {
            if (user) {
              await updateAlgoStrategyStatus(user.uid, upd.strategyId, upd.status);
            } else {
              setGuestAlgoStrategies((prev) =>
                prev.map((s) => (s.id === upd.strategyId ? { ...s, status: upd.status } : s))
              );
            }
          }
          showToast(evalData.strategyStatusUpdates[0].reason, 'error');
        } else if (evalData.newOrders.length > 0) {
          showToast(
            `Paper bot executed ${evalData.newOrders.length} simulated ${
              evalData.newOrders.length === 1 ? 'order' : 'orders'
            }.`
          );
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Unable to evaluate live paper bots.',
          'error'
        );
      } finally {
        setPaperEvalLoading(false);
      }
    },
    [activeAlgoStrategies, activeAlgoOrders, user, showToast]
  );

  // Periodically evaluate active paper bots every 30s when Auto-Scan is active and tab is visible
  useEffect(() => {
    const hasActiveBot = activeAlgoStrategies.some((s) => s.status === 'ACTIVE');
    if (!autoTickAlgo || !hasActiveBot) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void evaluatePaperEngine();
    }, 30_000);
    return () => clearInterval(timer);
  }, [autoTickAlgo, activeAlgoStrategies, evaluatePaperEngine]);

  // Refresh open positions view on entering Algo Lab if strategies already exist
  useEffect(() => {
    if (isAlgoActive && activeAlgoStrategies.length > 0 && !paperEvalResult) {
      void evaluatePaperEngine();
    }
  }, [isAlgoActive, activeAlgoStrategies.length, paperEvalResult, evaluatePaperEngine]);

  const handleSaveAlgoStrategy = async (
    draft: AlgoStrategyDraft,
    options?: {
      existingId?: string;
      status?: AlgoStrategyStatus;
      backtestSummary?: {
        totalReturnPct: number;
        sharpeRatio: number;
        maxDrawdownPct: number;
        winRatePct: number;
      };
    }
  ): Promise<string | void> => {
    const targetStatus: AlgoStrategyStatus = options?.status ?? 'DRAFT';
    const btPatch = options?.backtestSummary
      ? {
          lastBacktestReturnPct: options.backtestSummary.totalReturnPct,
          lastBacktestSharpe: options.backtestSummary.sharpeRatio,
          lastBacktestMaxDrawdownPct: options.backtestSummary.maxDrawdownPct,
          lastBacktestWinRatePct: options.backtestSummary.winRatePct,
        }
      : {};

    try {
      let savedId = options?.existingId;
      let nextStrategiesList = activeAlgoStrategies;

      if (user) {
        if (savedId) {
          await updateAlgoStrategy(user.uid, savedId, {
            ...draft,
            status: targetStatus,
            ...btPatch,
          });
        } else {
          savedId = await createAlgoStrategy(user.uid, {
            ...draft,
            status: targetStatus,
            ...btPatch,
          });
        }
        const newRec: AlgoStrategyRecord = {
          ...draft,
          ...btPatch,
          id: savedId,
          userId: user.uid,
          status: targetStatus,
        };
        nextStrategiesList = activeAlgoStrategies.some((s) => s.id === savedId)
          ? activeAlgoStrategies.map((s) => (s.id === savedId ? newRec : s))
          : [newRec, ...activeAlgoStrategies];
      } else {
        savedId = savedId || `guest_algo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const newRec: AlgoStrategyRecord = {
          ...draft,
          ...btPatch,
          id: savedId,
          userId: 'guest',
          status: targetStatus,
        };
        nextStrategiesList = activeAlgoStrategies.some((s) => s.id === savedId)
          ? activeAlgoStrategies.map((s) => (s.id === savedId ? newRec : s))
          : [newRec, ...activeAlgoStrategies];
        setGuestAlgoStrategies(nextStrategiesList);
      }

      showToast(
        targetStatus === 'ACTIVE'
          ? `Strategy "${draft.name}" saved and activated for paper trading.`
          : `Strategy "${draft.name}" saved as draft.`
      );

      if (targetStatus === 'ACTIVE') {
        await evaluatePaperEngine(nextStrategiesList, activeAlgoOrders);
      }
      return savedId;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save algo strategy.', 'error');
    }
  };

  const handleToggleAlgoStatus = async (
    strategy: AlgoStrategyRecord,
    nextStatus: AlgoStrategyStatus
  ) => {
    try {
      const nextList = activeAlgoStrategies.map((s) =>
        s.id === strategy.id ? { ...s, status: nextStatus } : s
      );
      if (user) {
        await updateAlgoStrategyStatus(user.uid, strategy.id, nextStatus);
      } else {
        setGuestAlgoStrategies(nextList);
      }
      showToast(`"${strategy.name}" status set to ${nextStatus}.`);
      if (nextStatus === 'ACTIVE') {
        await evaluatePaperEngine(nextList, activeAlgoOrders);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update bot status.', 'error');
    }
  };

  const handleDeleteAlgoStrategy = async (strategyId: string) => {
    try {
      if (user) {
        await deleteAlgoStrategy(user.uid, strategyId);
      } else {
        setGuestAlgoStrategies((prev) => prev.filter((s) => s.id !== strategyId));
      }
      showToast('Algo strategy deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete strategy.', 'error');
    }
  };

  const handleHaltAllBots = async () => {
    const activeOnes = activeAlgoStrategies.filter((s) => s.status === 'ACTIVE');
    if (activeOnes.length === 0) return;
    try {
      setAutoTickAlgo(false);
      const nextList = activeAlgoStrategies.map((s) =>
        s.status === 'ACTIVE' ? { ...s, status: 'PAUSED' as AlgoStrategyStatus } : s
      );
      if (user) {
        await Promise.all(
          activeOnes.map((s) => updateAlgoStrategyStatus(user.uid, s.id, 'PAUSED'))
        );
      } else {
        setGuestAlgoStrategies(nextList);
      }
      setPaperEvalResult((prev) =>
        prev
          ? {
              ...prev,
              strategyTelemetry: prev.strategyTelemetry.map((t) =>
                t.status === 'ACTIVE' ? { ...t, status: 'PAUSED' } : t
              ),
              evaluatedAt: new Date().toISOString(),
            }
          : prev
      );
      showToast(`Emergency halt executed: paused ${activeOnes.length} active paper trading bots.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to halt active bots.', 'error');
    }
  };

  const handleSquareOffPaperPosition = async (
    pos: PaperPositionSnapshot,
    quotes: Record<string, MarketQuote>
  ) => {
    const livePrice = quotes[pos.symbol]?.price ?? pos.livePrice;
    const proceeds = Number((pos.quantity * livePrice).toFixed(2));
    const realizedPnl = Number((proceeds - pos.investedValue).toFixed(2));
    const nowIso = new Date().toISOString();
    const todayIst = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const draftOrder: AlgoOrderDraft = {
      strategyId: pos.strategyId,
      strategyName: pos.strategyName,
      symbol: pos.symbol,
      side: 'SELL',
      status: 'FILLED',
      quantity: pos.quantity,
      price: livePrice,
      notionalValue: proceeds,
      realizedPnl,
      triggerReason: `Manual square-off at ₹${livePrice}`,
      executedAtIso: nowIso,
      tradingDate: todayIst,
    };

    try {
      let nextOrders = activeAlgoOrders;
      if (user) {
        await batchCreateAlgoOrders(user.uid, [draftOrder]);
        nextOrders = [
          { ...draftOrder, id: `tmp_${Date.now()}`, userId: user.uid },
          ...activeAlgoOrders,
        ];
      } else {
        const rec: AlgoOrderRecord = {
          ...draftOrder,
          id: `g_sq_${Date.now()}`,
          userId: 'guest',
        };
        nextOrders = [rec, ...activeAlgoOrders];
        setGuestAlgoOrders(nextOrders);
      }
      showToast(`Squared off ${pos.quantity} ${pos.ticker} at ${formatINR(livePrice)}.`);
      await evaluatePaperEngine(activeAlgoStrategies, nextOrders);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to square off paper position.', 'error');
    }
  };

  const handleClearAlgoOrders = async () => {
    if (activeAlgoOrders.length === 0) return;
    try {
      if (user) {
        await batchDeleteAlgoOrders(
          user.uid,
          cloudAlgoOrders.map((o) => o.id)
        );
      } else {
        setGuestAlgoOrders([]);
      }
      await evaluatePaperEngine(activeAlgoStrategies, []);
      showToast('Paper order book cleared.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to clear order book.', 'error');
    }
  };

  const handleSaveBacktestRun = async (run: BacktestRunResult) => {
    if (user) {
      try {
        await saveBacktestRun(user.uid, run);
        showToast(`Saved "${run.label}" to your cloud workspace.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to save backtest run.', 'error');
      }
    } else {
      const fallbackCal =
        run.calibrationByHorizon['63'] ?? Object.values(run.calibrationByHorizon)[0];
      const cal1Y = run.calibrationByHorizon['252'] ?? fallbackCal;
      const guestRec: BacktestRunFirestoreRecord = {
        id: run.runId,
        userId: 'guest',
        label: run.label,
        methodology: run.methodology,
        universeMode: run.universeMode,
        samplingFrequency: run.samplingFrequency,
        costBps: run.costBps,
        trainCutoffDate: run.trainCutoffDate,
        symbols: run.symbolsEvaluated,
        portfolioMetrics: run.portfolioMetrics,
        horizonSummaries: run.horizonSummaries,
        calibration3M: fallbackCal,
        calibration1Y: cal1Y,
        stockScorecards: run.stockScorecards,
        equityCurve: run.equityCurve,
        recentSignals: run.signals.slice(0, 120),
        totalSignalsGenerated: run.totalSignalsGenerated,
        dataQuality: run.dataQuality,
        computedAt: run.computedAt,
      };
      setGuestBacktestRuns((prev) => [guestRec, ...prev.filter((r) => r.id !== guestRec.id)]);
      showToast(`Saved "${run.label}" to session history (sign in to sync to cloud).`);
    }
  };

  const handleDeleteBacktestRun = async (runId: string) => {
    if (user) {
      try {
        await deleteBacktestRun(user.uid, runId);
        showToast('Saved backtest run deleted.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to delete backtest run.', 'error');
      }
    } else {
      setGuestBacktestRuns((prev) => prev.filter((r) => r.id !== runId));
      showToast('Removed backtest run from session.');
    }
  };

  return {
    activeAlgoStrategies,
    activeAlgoOrders,
    activeBacktestRuns,
    backtestSymbolFilter,
    setBacktestSymbolFilter,
    paperEvalResult,
    paperEvalLoading,
    autoTickAlgo,
    setAutoTickAlgo,
    evaluatePaperEngine,
    handleSaveAlgoStrategy,
    handleToggleAlgoStatus,
    handleDeleteAlgoStrategy,
    handleHaltAllBots,
    handleSquareOffPaperPosition,
    handleClearAlgoOrders,
    handleSaveBacktestRun,
    handleDeleteBacktestRun,
  };
}
