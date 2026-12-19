import type { Dispatch, SetStateAction } from 'react';
import { Plus, RefreshCw, Save, Search, ShieldAlert, Sparkles, X } from 'lucide-react';
import type {
  AlgoComparator,
  AlgoIndicator,
  AlgoLogicOperator,
  AlgoRuleCondition,
  AlgoStrategyDraft,
  AlgoTimeframe,
  SearchResultItem,
} from '../../types/market';
import {
  COMPARATOR_OPTIONS,
  INDICATOR_OPTIONS,
  QUICK_PROMPTS,
  TIMEFRAME_OPTIONS,
} from './algoConstants';

interface AlgoRuleStudioPanelProps {
  draft: AlgoStrategyDraft;
  setDraft: Dispatch<SetStateAction<AlgoStrategyDraft>>;
  editingStrategyId: string | null;
  compiling: boolean;
  compileNotice: string | null;
  compileError: string | null;
  savingBot: boolean;
  symbolQuery: string;
  setSymbolQuery: (q: string) => void;
  symbolResults: SearchResultItem[];
  searchingSymbols: boolean;
  onSelectQuickPrompt: (prompt: string) => void;
  onRunCompile: () => void;
  onSaveDraft: () => void;
  onAddSymbol: (sym: string) => void;
  onRemoveSymbol: (sym: string) => void;
  onUpdateCondition: (
    group: 'entryConditions' | 'exitConditions',
    idx: number,
    patch: Partial<AlgoRuleCondition>
  ) => void;
  onAddCondition: (group: 'entryConditions' | 'exitConditions') => void;
  onRemoveCondition: (group: 'entryConditions' | 'exitConditions', idx: number) => void;
}

export function AlgoRuleStudioPanel({
  draft,
  setDraft,
  editingStrategyId,
  compiling,
  compileNotice,
  compileError,
  savingBot,
  symbolQuery,
  setSymbolQuery,
  symbolResults,
  searchingSymbols,
  onSelectQuickPrompt,
  onRunCompile,
  onSaveDraft,
  onAddSymbol,
  onRemoveSymbol,
  onUpdateCondition,
  onAddCondition,
  onRemoveCondition,
}: AlgoRuleStudioPanelProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-700" />
            <span>AI Natural-Language Rule Compiler</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Describe entry triggers, target NSE stocks, stop-loss, profit targets, and daily loss limits in plain English.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp.title}
              type="button"
              onClick={() => onSelectQuickPrompt(qp.prompt)}
              className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              {qp.title}
            </button>
          ))}
        </div>
      </div>

      {/* Prompt Input Row */}
      <div className="flex flex-col md:flex-row gap-3">
        <textarea
          value={draft.prompt}
          onChange={(e) => setDraft((prev) => ({ ...prev, prompt: e.target.value.slice(0, 500) }))}
          rows={2}
          placeholder="e.g. Buy RELIANCE and TCS when RSI(14) drops below 35 above the 200-DMA, sell on RSI > 70, 4% stop-loss, 10% target, 2.5% daily loss cap"
          className="flex-1 px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white resize-none"
        />
        <div className="flex md:flex-col gap-2 shrink-0">
          <button
            type="button"
            onClick={onRunCompile}
            disabled={compiling}
            className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {compiling ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{compiling ? 'Compiling...' : 'Generate Rules with AI'}</span>
          </button>
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={savingBot}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{editingStrategyId ? 'Save Changes' : 'Save Draft'}</span>
          </button>
        </div>
      </div>

      {compileNotice && (
        <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2">
          {compileNotice}
        </div>
      )}
      {compileError && (
        <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{compileError}</span>
        </div>
      )}

      {/* Structured Rule Inspector & Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
        {/* Strategy Metadata & Target Universe */}
        <div className="lg:col-span-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Strategy Name
              </label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value.slice(0, 100) }))}
                className="w-full px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Timeframe
                </label>
                <select
                  value={draft.timeframe}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, timeframe: e.target.value as AlgoTimeframe }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {TIMEFRAME_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Entry Logic
                </label>
                <select
                  value={draft.logicOperator}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      logicOperator: e.target.value as AlgoLogicOperator,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="AND">ALL (AND)</option>
                  <option value="OR">ANY (OR)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Target NSE/BSE Symbols Picker */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-semibold text-slate-500">
                Target NSE/BSE Symbols ({draft.symbols.length}/10)
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {draft.symbols.map((sym) => (
                <span
                  key={sym}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono-tabular font-semibold bg-slate-100 text-slate-800 border border-slate-200 rounded-md"
                >
                  <span>{sym.replace(/\.(NS|BO)$/, '')}</span>
                  {draft.symbols.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveSymbol(sym)}
                      className="text-slate-400 hover:text-red-700"
                      aria-label={`Remove ${sym}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={symbolQuery}
                onChange={(e) => setSymbolQuery(e.target.value)}
                placeholder="Add NSE stock (e.g. SBIN, TITAN, HAL)..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
              {(symbolResults.length > 0 || searchingSymbols) && (
                <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {searchingSymbols && (
                    <div className="px-3 py-2 text-xs text-slate-500">Searching NSE/BSE...</div>
                  )}
                  {symbolResults.map((item) => (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => onAddSymbol(item.symbol)}
                      className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50 text-xs"
                    >
                      <span className="font-semibold text-slate-900">{item.ticker}</span>
                      <span className="text-slate-500 truncate flex-1">{item.name}</span>
                      <span className="text-[11px] font-mono-tabular text-blue-700">Add</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Compiled Entry & Exit Predicates */}
        <div className="lg:col-span-7 space-y-4">
          {/* Entry Conditions */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold text-slate-500">
                Entry Conditions ({draft.logicOperator})
              </span>
              {draft.entryConditions.length < 6 && (
                <button
                  type="button"
                  onClick={() => onAddCondition('entryConditions')}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3" /> Add Entry Rule
                </button>
              )}
            </div>
            <div className="space-y-2">
              {draft.entryConditions.map((cond, idx) => (
                <div
                  key={cond.id}
                  className="grid grid-cols-12 gap-2 items-center bg-slate-50 border border-slate-200 rounded-lg p-2"
                >
                  <select
                    value={cond.indicator}
                    onChange={(e) => {
                      const nextInd = e.target.value as AlgoIndicator;
                      const def = INDICATOR_OPTIONS.find((o) => o.value === nextInd);
                      onUpdateCondition('entryConditions', idx, {
                        indicator: nextInd,
                        threshold: def?.defaultThreshold ?? cond.threshold,
                      });
                    }}
                    className="col-span-5 px-2 py-1 text-xs bg-white border border-slate-200 rounded text-slate-900"
                  >
                    {INDICATOR_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={cond.comparator}
                    onChange={(e) =>
                      onUpdateCondition('entryConditions', idx, {
                        comparator: e.target.value as AlgoComparator,
                      })
                    }
                    className="col-span-4 px-2 py-1 text-xs bg-white border border-slate-200 rounded text-slate-900"
                  >
                    {COMPARATOR_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.1"
                    value={cond.threshold}
                    onChange={(e) =>
                      onUpdateCondition('entryConditions', idx, {
                        threshold: Number(e.target.value),
                      })
                    }
                    className="col-span-2 px-2 py-1 text-xs font-mono-tabular bg-white border border-slate-200 rounded text-slate-900"
                  />
                  <button
                    type="button"
                    disabled={draft.entryConditions.length <= 1}
                    onClick={() => onRemoveCondition('entryConditions', idx)}
                    className="col-span-1 flex items-center justify-center p-1 text-slate-400 hover:text-red-700 disabled:opacity-30"
                    aria-label="Remove entry condition"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Exit Conditions */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold text-slate-500">
                Technical Exit Triggers (Optional alongside SL/Target)
              </span>
              {draft.exitConditions.length < 6 && (
                <button
                  type="button"
                  onClick={() => onAddCondition('exitConditions')}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3" /> Add Exit Rule
                </button>
              )}
            </div>
            {draft.exitConditions.length === 0 ? (
              <div className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg px-3 py-2">
                Exits managed purely via Stop-Loss, Trailing Stop, and Take-Profit Target.
              </div>
            ) : (
              <div className="space-y-2">
                {draft.exitConditions.map((cond, idx) => (
                  <div
                    key={cond.id}
                    className="grid grid-cols-12 gap-2 items-center bg-slate-50 border border-slate-200 rounded-lg p-2"
                  >
                    <select
                      value={cond.indicator}
                      onChange={(e) => {
                        const nextInd = e.target.value as AlgoIndicator;
                        const def = INDICATOR_OPTIONS.find((o) => o.value === nextInd);
                        onUpdateCondition('exitConditions', idx, {
                          indicator: nextInd,
                          threshold: def?.defaultThreshold ?? cond.threshold,
                        });
                      }}
                      className="col-span-5 px-2 py-1 text-xs bg-white border border-slate-200 rounded text-slate-900"
                    >
                      {INDICATOR_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={cond.comparator}
                      onChange={(e) =>
                        onUpdateCondition('exitConditions', idx, {
                          comparator: e.target.value as AlgoComparator,
                        })
                      }
                      className="col-span-4 px-2 py-1 text-xs bg-white border border-slate-200 rounded text-slate-900"
                    >
                      {COMPARATOR_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.1"
                      value={cond.threshold}
                      onChange={(e) =>
                        onUpdateCondition('exitConditions', idx, {
                          threshold: Number(e.target.value),
                        })
                      }
                      className="col-span-2 px-2 py-1 text-xs font-mono-tabular bg-white border border-slate-200 rounded text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => onRemoveCondition('exitConditions', idx)}
                      className="col-span-1 flex items-center justify-center p-1 text-slate-400 hover:text-red-700"
                      aria-label="Remove exit condition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Risk Guardrails & Position Sizing Strip */}
      <div className="pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Virtual Capital (₹)
          </label>
          <input
            type="number"
            min={10000}
            max={100000000}
            step={50000}
            value={draft.virtualCapital}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                virtualCapital: Math.max(10000, Number(e.target.value) || 100000),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Size / Trade (%)
          </label>
          <input
            type="number"
            min={5}
            max={100}
            step={5}
            value={draft.allocationPercent}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                allocationPercent: Math.min(100, Math.max(5, Number(e.target.value) || 25)),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Stop-Loss (%)
          </label>
          <input
            type="number"
            min={0.5}
            max={50}
            step={0.5}
            value={draft.stopLossPct}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                stopLossPct: Math.min(50, Math.max(0.5, Number(e.target.value) || 4)),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono-tabular text-red-700 font-semibold bg-red-50/40 border border-red-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Take-Profit (%)
          </label>
          <input
            type="number"
            min={0.5}
            max={200}
            step={0.5}
            value={draft.takeProfitPct}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                takeProfitPct: Math.min(200, Math.max(0.5, Number(e.target.value) || 10)),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono-tabular text-green-700 font-semibold bg-green-50/40 border border-green-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Trailing SL (%)
          </label>
          <input
            type="number"
            min={0}
            max={50}
            step={0.5}
            value={draft.trailingStopPct}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                trailingStopPct: Math.min(50, Math.max(0, Number(e.target.value) || 0)),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Max Positions
          </label>
          <input
            type="number"
            min={1}
            max={20}
            step={1}
            value={draft.maxOpenPositions}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                maxOpenPositions: Math.min(20, Math.max(1, Math.round(Number(e.target.value) || 4))),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Daily Loss Cap (%)
          </label>
          <input
            type="number"
            min={0.5}
            max={25}
            step={0.5}
            value={draft.dailyLossCapPct}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                dailyLossCapPct: Math.min(25, Math.max(0.5, Number(e.target.value) || 2.5)),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono-tabular text-amber-800 font-semibold bg-amber-50/50 border border-amber-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Slippage (bps)
          </label>
          <input
            type="number"
            min={0}
            max={100}
            step={5}
            value={draft.slippageBps}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                slippageBps: Math.min(100, Math.max(0, Number(e.target.value) || 10)),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
      </div>
    </div>
  );
}
