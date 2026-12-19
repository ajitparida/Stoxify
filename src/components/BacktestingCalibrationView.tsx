import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  FlaskConical,
  History,
  LineChart as LineChartIcon,
  Play,
  RefreshCw,
  ShieldCheck,
  Target,
  Trash2,
} from 'lucide-react';
import type {
  BacktestHorizonDays,
  BacktestRunFirestoreRecord,
  BacktestRunResult,
  BacktestSamplingFrequency,
  BacktestUniverseMode,
  EnrichedHolding,
} from '../types/market';
import type { ChartOverlayLevels } from './MarketChartTerminal';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import { TermExplainer } from './TermExplainer';
import { apiFetch, readApiError } from '../utils/apiClient';
import {
  convertSavedRecordToRunResult,
  HORIZON_OPTIONS,
} from './backtest/backtestFormatters';
import { BacktestOverviewTab } from './backtest/BacktestOverviewTab';
import { BacktestScorecardTab } from './backtest/BacktestScorecardTab';
import { BacktestCalibrationTab } from './backtest/BacktestCalibrationTab';
import { BacktestSignalsTab } from './backtest/BacktestSignalsTab';

export type BacktestSubTab = 'overview' | 'scorecard' | 'calibration' | 'signals';

interface BacktestingCalibrationViewProps {
  holdings: EnrichedHolding[];
  isGuestMode: boolean;
  savedRuns: BacktestRunFirestoreRecord[];
  initialSymbolFilter?: string | null;
  onClearInitialSymbolFilter?: () => void;
  onSaveRun: (run: BacktestRunResult) => Promise<void>;
  onDeleteRun: (runId: string) => Promise<void>;
  onInspectChart: (symbol: string, levels?: ChartOverlayLevels) => void;
}

export function BacktestingCalibrationView({
  holdings,
  isGuestMode,
  savedRuns,
  initialSymbolFilter = null,
  onClearInitialSymbolFilter,
  onSaveRun,
  onDeleteRun,
  onInspectChart,
}: BacktestingCalibrationViewProps) {
  const { isBeginner, openLearnGuide } = useExperienceMode();
  const [subTab, setSubTab] = useState<BacktestSubTab>('overview');
  const [universeMode, setUniverseMode] = useState<BacktestUniverseMode>('portfolio_plus_flagship');
  const [costBps, setCostBps] = useState<number>(15);
  const [samplingFrequency, setSamplingFrequency] = useState<BacktestSamplingFrequency>('monthly');
  const [selectedHorizon, setSelectedHorizon] = useState<BacktestHorizonDays>(63);

  const [runResult, setRunResult] = useState<BacktestRunResult | null>(null);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cross-tab navigation filters
  const [scorecardExternalSearch, setScorecardExternalSearch] = useState<string>('');
  const [signalSymbolFilter, setSignalSymbolFilter] = useState<string>('ALL');

  const portfolioSymbols = useMemo(
    () => Array.from(new Set(holdings.map((h) => h.symbol.toUpperCase()).filter(Boolean))),
    [holdings]
  );

  // If navigated here from Live Charts or Health Diagnostics for a specific symbol
  useEffect(() => {
    if (initialSymbolFilter) {
      setSignalSymbolFilter(initialSymbolFilter.toUpperCase());
      setScorecardExternalSearch(initialSymbolFilter.replace(/\.(NS|BO)$/i, ''));
      setSubTab('signals');
      onClearInitialSymbolFilter?.();
    }
  }, [initialSymbolFilter, onClearInitialSymbolFilter]);

  const executeBacktest = async (opts?: {
    mode?: BacktestUniverseMode;
    bps?: number;
    freq?: BacktestSamplingFrequency;
  }) => {
    setLoading(true);
    setError(null);
    setActiveSavedId(null);
    try {
      const res = await apiFetch('/api/backtest/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          universeMode: opts?.mode ?? universeMode,
          portfolioSymbols,
          costBps: opts?.bps ?? costBps,
          samplingFrequency: opts?.freq ?? samplingFrequency,
          maxConcurrentPositions: 10,
        }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Unable to run 10-year historical backtest.'));
      }
      const data = (await res.json()) as BacktestRunResult;
      setRunResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest execution failed.');
    } finally {
      setLoading(false);
    }
  };

  // Auto-run baseline on first mount so user sees live 10Y data immediately
  useEffect(() => {
    if (!runResult && !loading) {
      void executeBacktest();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveCurrentRun = async () => {
    if (!runResult) return;
    setSaving(true);
    try {
      await onSaveRun(runResult);
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSavedRun = (rec: BacktestRunFirestoreRecord) => {
    setRunResult(convertSavedRecordToRunResult(rec));
    setActiveSavedId(rec.id);
    setUniverseMode(rec.universeMode);
    setCostBps(rec.costBps);
    setSamplingFrequency(rec.samplingFrequency);
  };

  const selectedHorizonSummary = useMemo(() => {
    if (!runResult) return null;
    return (
      runResult.horizonSummaries.find((h) => h.horizonDays === selectedHorizon) ??
      runResult.horizonSummaries[1] ??
      runResult.horizonSummaries[0] ??
      null
    );
  }, [runResult, selectedHorizon]);

  const activeCalibration = useMemo(() => {
    if (!runResult) return null;
    return (
      runResult.calibrationByHorizon[String(selectedHorizon)] ??
      runResult.calibrationByHorizon['63'] ??
      Object.values(runResult.calibrationByHorizon)[0] ??
      null
    );
  }, [runResult, selectedHorizon]);

  const isSavedSnapshot = activeSavedId !== null;
  const alreadySavedCurrent =
    runResult !== null && savedRuns.some((r) => r.id === runResult.runId);

  return (
    <div className="space-y-6">
      {/* Header & Execution Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-blue-700 shrink-0" />
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                {isBeginner
                  ? '10-Year Real-World Past Test & Score Check'
                  : '10-Year Historical Backtesting & Confidence Calibration'}
              </h2>
            </div>
            {isBeginner ? (
              <p className="text-xs text-slate-600 max-w-3xl leading-relaxed">
                This runs a{' '}
                <TermExplainer
                  term="walk_forward"
                  customBeginnerLabel="Real-World Past Test"
                  customProLabel="Walk-Forward Backtest"
                />{' '}
                across 10 years of NSE prices (including brokerage &amp; dividends) so you can
                verify how often Stoxify signals actually worked before trusting them.{' '}
                <button
                  type="button"
                  onClick={() => openLearnGuide('risk_reward')}
                  className="text-blue-700 hover:underline font-medium"
                >
                  Open Risk &amp; Stats Guide →
                </button>
              </p>
            ) : (
              <p className="text-xs text-slate-500 max-w-3xl leading-relaxed">
                Point-in-time NSE walk-forward evaluation (
                <span className="font-mono-tabular font-medium text-slate-700">
                  TECH_RECONSTRUCTED_V1
                </span>
                ): 200-DMA warm-up, <span className="font-mono-tabular">T+1</span> open fills,
                conservative <span className="font-mono-tabular">STOP_FIRST</span> same-bar
                tie-breaking, dividend-adjusted Total Return, and out-of-sample isotonic
                calibration (<span className="font-mono-tabular">2024–2026</span>).
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={() => void executeBacktest()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {loading ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              {loading ? 'Running 10Y Audit...' : 'Run 10Y Backtest'}
            </button>

            {runResult && !isSavedSnapshot && (
              <button
                type="button"
                disabled={saving || alreadySavedCurrent}
                onClick={() => void handleSaveCurrentRun()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <BookmarkCheck className="w-3.5 h-3.5 text-blue-700" />
                {alreadySavedCurrent
                  ? 'Saved'
                  : saving
                    ? 'Saving...'
                    : isGuestMode
                      ? 'Save to Session'
                      : 'Save to Cloud'}
              </button>
            )}
          </div>
        </div>

        {/* Parameter Bar */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Stock Universe
            </label>
            <select
              value={universeMode}
              onChange={(e) => setUniverseMode(e.target.value as BacktestUniverseMode)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-600"
            >
              <option value="portfolio_plus_flagship">
                My Portfolio ({portfolioSymbols.length}) + Flagship 17 NSE
              </option>
              <option value="flagship">Flagship 17 NSE Bellwethers</option>
              <option value="portfolio_only" disabled={portfolioSymbols.length === 0}>
                My Portfolio Only ({portfolioSymbols.length} stocks)
              </option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              NSE Cost + Slippage (per leg)
            </label>
            <select
              value={costBps}
              onChange={(e) => setCostBps(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 font-mono-tabular focus:outline-none focus:border-blue-600"
            >
              <option value={0}>0 bps (Gross / No Friction)</option>
              <option value={15}>15 bps (Realistic NSE STT + Slippage)</option>
              <option value={30}>30 bps (Conservative Mid-Cap Slippage)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Signal Evaluation Cadence
            </label>
            <select
              value={samplingFrequency}
              onChange={(e) => setSamplingFrequency(e.target.value as BacktestSamplingFrequency)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-600"
            >
              <option value="monthly">Monthly (1st Trading Session)</option>
              <option value="biweekly">Bi-Weekly (Every 10 Sessions)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Saved Runs ({savedRuns.length})
            </label>
            <div className="flex items-center gap-1.5">
              <select
                value={activeSavedId ?? ''}
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id) {
                    setActiveSavedId(null);
                    return;
                  }
                  const found = savedRuns.find((r) => r.id === id);
                  if (found) handleLoadSavedRun(found);
                }}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-600"
              >
                <option value="">
                  {savedRuns.length === 0 ? 'No saved runs yet' : 'Live Active Run'}
                </option>
                {savedRuns.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} ({r.computedAt.slice(0, 10)})
                  </option>
                ))}
              </select>
              {activeSavedId && (
                <button
                  type="button"
                  title="Delete saved run"
                  onClick={async () => {
                    const idToDelete = activeSavedId;
                    setActiveSavedId(null);
                    await onDeleteRun(idToDelete);
                  }}
                  className="p-1.5 text-slate-400 hover:text-red-700 border border-slate-200 rounded-lg hover:bg-red-50 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3.5 flex items-center justify-between gap-3 text-xs text-red-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void executeBacktest()}
            className="px-3 py-1.5 bg-red-700 text-white font-medium rounded-lg hover:bg-red-800 whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {loading && !runResult && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-3">
            <RefreshCw className="w-4 h-4 text-blue-700 animate-spin" />
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Fetching 10 years of NSE OHLCV, dividends, splits &amp; Nifty 50 history...
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Reconstructing point-in-time signals, running target/stop barrier execution, and
                fitting out-of-sample isotonic calibration.
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-24 bg-slate-50 border border-slate-100 rounded-lg animate-pulse"
              />
            ))}
          </div>
          <div className="h-64 bg-slate-50 border border-slate-100 rounded-lg animate-pulse" />
        </div>
      )}

      {/* Main Content */}
      {runResult && (
        <div className={`space-y-6 ${loading ? 'opacity-65 transition-opacity' : ''}`}>
          {/* Sub-Navigation + Active Horizon Switcher */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              {(
                [
                  { key: 'overview', label: 'Overview & Equity Curve', icon: LineChartIcon },
                  {
                    key: 'scorecard',
                    label: `Stock Scorecard (${runResult.stockScorecards.length})`,
                    icon: Target,
                  },
                  { key: 'calibration', label: 'Confidence Calibration', icon: ShieldCheck },
                  {
                    key: 'signals',
                    label: `Signals Audit (${runResult.signals.length})`,
                    icon: History,
                  },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = subTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setSubTab(tab.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                Eval Horizon:
              </span>
              <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden bg-white">
                {HORIZON_OPTIONS.map((h) => (
                  <button
                    key={h.days}
                    type="button"
                    onClick={() => setSelectedHorizon(h.days)}
                    className={`px-2.5 py-1 text-xs font-mono-tabular font-medium transition-colors whitespace-nowrap shrink-0 ${
                      selectedHorizon === h.days
                        ? 'bg-slate-900 text-white font-semibold'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {subTab === 'overview' && (
            <BacktestOverviewTab
              runResult={runResult}
              selectedHorizon={selectedHorizon}
              selectedHorizonSummary={selectedHorizonSummary}
              onSelectHorizon={setSelectedHorizon}
            />
          )}

          {subTab === 'scorecard' && (
            <BacktestScorecardTab
              scorecards={runResult.stockScorecards}
              portfolioSymbolCount={portfolioSymbols.length}
              externalSearch={scorecardExternalSearch}
              onInspectSignals={(sym) => {
                setSignalSymbolFilter(sym);
                setSubTab('signals');
              }}
              onInspectChart={onInspectChart}
            />
          )}

          {subTab === 'calibration' && activeCalibration && (
            <BacktestCalibrationTab runResult={runResult} activeCalibration={activeCalibration} />
          )}

          {subTab === 'signals' && (
            <BacktestSignalsTab
              runResult={runResult}
              selectedHorizon={selectedHorizon}
              symbolFilter={signalSymbolFilter}
              onSymbolFilterChange={setSignalSymbolFilter}
              onInspectChart={onInspectChart}
            />
          )}
        </div>
      )}
    </div>
  );
}
