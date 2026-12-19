import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bot, Play, RefreshCw } from 'lucide-react';
import { apiFetch, readApiError } from '../utils/apiClient';
import type {
  AlgoBacktestResult,
  AlgoComparator,
  AlgoCompileResponse,
  AlgoIndicator,
  AlgoOrderRecord,
  AlgoPaperEvaluateResponse,
  AlgoRuleCondition,
  AlgoStrategyDraft,
  AlgoStrategyRecord,
  AlgoStrategyStatus,
  MarketQuote,
  PaperPositionSnapshot,
  SearchResultItem,
} from '../types/market';
import { AlgoRiskOverview } from './AlgoRiskOverview';
import { buildConditionLabel, createDefaultDraft } from './algo/algoConstants';
import { AlgoRuleStudioPanel } from './algo/AlgoRuleStudioPanel';
import { AlgoBacktestChartPanel } from './algo/AlgoBacktestChartPanel';
import { AlgoExecutionLedgerPanel } from './algo/AlgoExecutionLedgerPanel';

interface AlgoTradingViewProps {
  strategies: AlgoStrategyRecord[];
  orders: AlgoOrderRecord[];
  quotes: Record<string, MarketQuote>;
  isGuestMode: boolean;
  paperEvalResult: AlgoPaperEvaluateResponse | null;
  paperEvalLoading: boolean;
  autoTickEnabled: boolean;
  onToggleAutoTick: () => void;
  onEvaluatePaperNow: () => void;
  onSaveStrategy: (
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
  ) => Promise<string | void>;
  onToggleStrategyStatus: (strategy: AlgoStrategyRecord, nextStatus: AlgoStrategyStatus) => Promise<void>;
  onDeleteStrategy: (strategyId: string) => Promise<void>;
  onHaltAllBots: () => Promise<void>;
  onSquareOffPosition: (pos: PaperPositionSnapshot) => Promise<void>;
  onClearOrders: () => Promise<void>;
  onInspectChart: (symbol: string, levels?: { stopLoss?: number; targetPrice?: number; avgBuyPrice?: number }) => void;
}

export function AlgoTradingView({
  strategies,
  orders,
  quotes,
  isGuestMode,
  paperEvalResult,
  paperEvalLoading,
  autoTickEnabled,
  onToggleAutoTick,
  onEvaluatePaperNow,
  onSaveStrategy,
  onToggleStrategyStatus,
  onDeleteStrategy,
  onHaltAllBots,
  onSquareOffPosition,
  onClearOrders,
  onInspectChart,
}: AlgoTradingViewProps) {
  const [draft, setDraft] = useState<AlgoStrategyDraft>(() => createDefaultDraft());
  const [editingStrategyId, setEditingStrategyId] = useState<string | null>(null);

  const [compiling, setCompiling] = useState(false);
  const [compileNotice, setCompileNotice] = useState<string | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);

  const [symbolQuery, setSymbolQuery] = useState('');
  const [symbolResults, setSymbolResults] = useState<SearchResultItem[]>([]);
  const [searchingSymbols, setSearchingSymbols] = useState(false);

  const [backtesting, setBacktesting] = useState(false);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [backtestResult, setBacktestResult] = useState<AlgoBacktestResult | null>(null);
  const [chartMode, setChartMode] = useState<'equity' | 'drawdown'>('equity');

  const [savingBot, setSavingBot] = useState(false);
  const [ledgerTab, setLedgerTab] = useState<'backtest' | 'positions' | 'orders'>('backtest');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'ALL' | 'FILLED' | 'BLOCKED_RISK_CAP'>(
    'ALL'
  );

  useEffect(() => {
    const q = symbolQuery.trim();
    if (q.length < 2) {
      setSymbolResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingSymbols(true);
      try {
        const res = await apiFetch(`/api/market/search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const json = (await res.json()) as { results?: SearchResultItem[] };
          setSymbolResults(json.results || []);
        }
      } catch {
        setSymbolResults([]);
      } finally {
        setSearchingSymbols(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [symbolQuery]);

  const handleRunCompile = async () => {
    if (draft.prompt.trim().length < 6) {
      setCompileError('Enter a trading rule description in plain English first.');
      return;
    }
    setCompiling(true);
    setCompileError(null);
    setCompileNotice(null);
    try {
      const res = await apiFetch('/api/algo/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: draft.prompt }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Failed to compile strategy rules.'));
      }
      const json = (await res.json()) as AlgoCompileResponse;
      setDraft(json.strategy);
      setEditingStrategyId(null);
      if (json.quotaNotice) {
        setCompileNotice(json.quotaNotice);
      } else {
        setCompileNotice('AI compiled structured entry/exit conditions and risk guardrails.');
      }
    } catch (err) {
      setCompileError(err instanceof Error ? err.message : 'Unable to compile strategy prompt.');
    } finally {
      setCompiling(false);
    }
  };

  const handleRunBacktest = useCallback(
    async (strategyToRun: AlgoStrategyDraft = draft) => {
      setBacktesting(true);
      setBacktestError(null);
      try {
        const res = await apiFetch('/api/algo/backtest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ strategy: strategyToRun }),
        });
        if (!res.ok) {
          throw new Error(await readApiError(res, 'Historical backtest failed.'));
        }
        const json = (await res.json()) as AlgoBacktestResult;
        setBacktestResult(json);
        setLedgerTab('backtest');
      } catch (err) {
        setBacktestError(err instanceof Error ? err.message : 'Unable to execute backtest.');
      } finally {
        setBacktesting(false);
      }
    },
    [draft]
  );

  useEffect(() => {
    void handleRunBacktest(createDefaultDraft());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveAndOptionallyActivate = async (activate: boolean) => {
    setSavingBot(true);
    try {
      const backtestSummary = backtestResult
        ? {
            totalReturnPct: backtestResult.summary.totalReturnPct,
            sharpeRatio: backtestResult.summary.sharpeRatio,
            maxDrawdownPct: backtestResult.summary.maxDrawdownPct,
            winRatePct: backtestResult.summary.winRatePct,
          }
        : undefined;

      const savedId = await onSaveStrategy(draft, {
        existingId: editingStrategyId ?? undefined,
        status: activate ? 'ACTIVE' : 'DRAFT',
        backtestSummary,
      });
      if (savedId) setEditingStrategyId(savedId);
      if (activate) {
        setLedgerTab('positions');
      }
    } finally {
      setSavingBot(false);
    }
  };

  const handleLoadStrategyIntoStudio = (strat: AlgoStrategyRecord) => {
    setDraft({
      name: strat.name,
      prompt: strat.prompt,
      summary: strat.summary,
      symbols: strat.symbols,
      timeframe: strat.timeframe,
      logicOperator: strat.logicOperator,
      entryConditions: strat.entryConditions,
      exitConditions: strat.exitConditions,
      virtualCapital: strat.virtualCapital,
      allocationPercent: strat.allocationPercent,
      stopLossPct: strat.stopLossPct,
      takeProfitPct: strat.takeProfitPct,
      trailingStopPct: strat.trailingStopPct,
      maxOpenPositions: strat.maxOpenPositions,
      dailyLossCapPct: strat.dailyLossCapPct,
      slippageBps: strat.slippageBps,
    });
    setEditingStrategyId(strat.id);
    setCompileNotice(`Loaded "${strat.name}" into Rule Studio.`);
  };

  const addSymbolToDraft = (sym: string) => {
    const normalized = sym.trim().toUpperCase();
    if (!normalized) return;
    setDraft((prev) => {
      if (prev.symbols.includes(normalized) || prev.symbols.length >= 10) return prev;
      return { ...prev, symbols: [...prev.symbols, normalized] };
    });
    setSymbolQuery('');
    setSymbolResults([]);
  };

  const removeSymbolFromDraft = (sym: string) => {
    setDraft((prev) => {
      if (prev.symbols.length <= 1) return prev;
      return { ...prev, symbols: prev.symbols.filter((s) => s !== sym) };
    });
  };

  const updateCondition = (
    group: 'entryConditions' | 'exitConditions',
    idx: number,
    patch: Partial<AlgoRuleCondition>
  ) => {
    setDraft((prev) => {
      const updated = prev[group].map((cond, cIdx) => {
        if (cIdx !== idx) return cond;
        const nextInd = patch.indicator ?? cond.indicator;
        const nextComp = patch.comparator ?? cond.comparator;
        const nextThresh =
          patch.threshold !== undefined ? patch.threshold : cond.threshold;
        return {
          ...cond,
          indicator: nextInd,
          comparator: nextComp,
          threshold: nextThresh,
          label: buildConditionLabel(nextInd, nextComp, nextThresh),
        };
      });
      return { ...prev, [group]: updated };
    });
  };

  const addCondition = (group: 'entryConditions' | 'exitConditions') => {
    setDraft((prev) => {
      if (prev[group].length >= 6) return prev;
      const defaultInd: AlgoIndicator = 'RSI_14';
      const defaultComp: AlgoComparator = group === 'entryConditions' ? 'LT' : 'GT';
      const defaultThresh = group === 'entryConditions' ? 40 : 72;
      return {
        ...prev,
        [group]: [
          ...prev[group],
          {
            id: `${group === 'entryConditions' ? 'entry' : 'exit'}_${Date.now()}`,
            indicator: defaultInd,
            comparator: defaultComp,
            threshold: defaultThresh,
            label: buildConditionLabel(defaultInd, defaultComp, defaultThresh),
          },
        ],
      };
    });
  };

  const removeCondition = (group: 'entryConditions' | 'exitConditions', idx: number) => {
    setDraft((prev) => {
      if (group === 'entryConditions' && prev.entryConditions.length <= 1) return prev;
      return {
        ...prev,
        [group]: prev[group].filter((_, i) => i !== idx),
      };
    });
  };

  const openPositions = paperEvalResult?.openPositions ?? [];

  const filteredOrders = useMemo(() => {
    if (orderStatusFilter === 'ALL') return orders;
    return orders.filter((o) => o.status === orderStatusFilter);
  }, [orders, orderStatusFilter]);

  return (
    <div className="space-y-6">
      {/* Header & Workspace Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">Paper Simulation & Backtest Lab</span>
            <span aria-hidden="true">·</span>
            <span>Live NSE OHLCV Data</span>
            <span aria-hidden="true">·</span>
            <span>{isGuestMode ? 'Guest Sandbox (Sign in to sync)' : 'Cloud Firestore Synced'}</span>
          </div>
          <h2 className="font-display text-xl font-bold tracking-tight text-slate-900">
            Algo Trading & Historical Backtesting Lab
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
            Compile plain-English trading rules with AI, backtest against historical NSE OHLCV bars vs Nifty 50, and automate live paper execution protected by hard stop-loss and daily loss circuit-breakers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleRunBacktest(draft)}
            disabled={backtesting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {backtesting ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>{backtesting ? 'Simulating Bars...' : 'Run Historical Backtest'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveAndOptionallyActivate(true)}
            disabled={savingBot}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>{editingStrategyId ? 'Update & Activate Bot' : 'Save & Activate Paper Bot'}</span>
          </button>
        </div>
      </div>

      {/* Section 1: Live Session Risk Overview */}
      <AlgoRiskOverview
        strategies={strategies}
        telemetry={paperEvalResult?.strategyTelemetry ?? []}
        draftCapital={draft.virtualCapital}
        draftDailyLossCapPct={draft.dailyLossCapPct}
        evaluatedAt={paperEvalResult?.evaluatedAt ?? null}
        paperEvalLoading={paperEvalLoading}
        autoTickEnabled={autoTickEnabled}
        onToggleAutoTick={onToggleAutoTick}
        onEvaluatePaperNow={onEvaluatePaperNow}
        onHaltAllBots={onHaltAllBots}
        onToggleStrategyStatus={onToggleStrategyStatus}
      />

      {/* Section 2: AI Natural-Language Strategy Composer & Structured Guardrails */}
      <AlgoRuleStudioPanel
        draft={draft}
        setDraft={setDraft}
        editingStrategyId={editingStrategyId}
        compiling={compiling}
        compileNotice={compileNotice}
        compileError={compileError}
        savingBot={savingBot}
        symbolQuery={symbolQuery}
        setSymbolQuery={setSymbolQuery}
        symbolResults={symbolResults}
        searchingSymbols={searchingSymbols}
        onSelectQuickPrompt={(prompt) => {
          setDraft((prev) => ({ ...prev, prompt }));
          setCompileError(null);
          setCompileNotice(null);
        }}
        onRunCompile={() => void handleRunCompile()}
        onSaveDraft={() => void handleSaveAndOptionallyActivate(false)}
        onAddSymbol={addSymbolToDraft}
        onRemoveSymbol={removeSymbolFromDraft}
        onUpdateCondition={updateCondition}
        onAddCondition={addCondition}
        onRemoveCondition={removeCondition}
      />

      {/* Section 3: Backtest Equity Curve + Saved Paper Strategies */}
      <AlgoBacktestChartPanel
        backtesting={backtesting}
        backtestError={backtestError}
        backtestResult={backtestResult}
        chartMode={chartMode}
        setChartMode={setChartMode}
        strategies={strategies}
        onLoadStrategyIntoStudio={handleLoadStrategyIntoStudio}
        onToggleStrategyStatus={onToggleStrategyStatus}
        onDeleteStrategy={onDeleteStrategy}
      />

      {/* Section 4: Tabbed Execution Ledgers */}
      <AlgoExecutionLedgerPanel
        ledgerTab={ledgerTab}
        setLedgerTab={setLedgerTab}
        orderStatusFilter={orderStatusFilter}
        setOrderStatusFilter={setOrderStatusFilter}
        backtestResult={backtestResult}
        openPositions={openPositions}
        orders={orders}
        filteredOrders={filteredOrders}
        quotes={quotes}
        onClearOrders={onClearOrders}
        onSquareOffPosition={onSquareOffPosition}
        onInspectChart={onInspectChart}
      />
    </div>
  );
}
