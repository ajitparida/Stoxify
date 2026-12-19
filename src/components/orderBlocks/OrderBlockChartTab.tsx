import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { Bookmark, BookOpen, Bot, CandlestickChart, Eye, Loader2 } from 'lucide-react';
import type { ObChartResponse, ObScanCandidate, ObTimeframe } from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';
import {
  plainStructureLabel,
  type LearnChapterId,
  type ObTradeStory,
  type SetupValidityChecklist,
} from '../../utils/beginnerIntelligence';
import { TermExplainer } from '../TermExplainer';
import { PreTradeValidityChecklist } from '../PreTradeValidityChecklist';
import { OrderBlockChartCanvas, type SmcLayerVisibility } from '../OrderBlockChartCanvas';
import type {
  BookmarkCandidateInput,
  JournalPrefill,
  PaperAlgoSetupInput,
} from './orderBlockHelpers';

interface OrderBlockChartTabProps {
  selectedSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  allCandidates: ObScanCandidate[];
  timeframe: ObTimeframe;
  chartData: ObChartResponse | null;
  chartLoading: boolean;
  chartError: string | null;
  onRetryChart: () => void;
  visibleBars: number;
  onSetVisibleBars: (bars: number) => void;
  layers: SmcLayerVisibility;
  onSetLayers: Dispatch<SetStateAction<SmcLayerVisibility>>;
  chartSurface: 'dark' | 'light';
  isBeginner: boolean;
  openLearnGuide: (topic?: LearnChapterId) => void;
  activeTradeStory: ObTradeStory | null;
  activeChecklist: SetupValidityChecklist | null;
  busyActionKey: string | null;
  onSetBusyActionKey: (key: string | null) => void;
  onBookmarkCandidate: (item: BookmarkCandidateInput) => Promise<void>;
  onOpenJournalModal: (prefill?: JournalPrefill) => void;
  onSendToPaperAlgo: (setup: PaperAlgoSetupInput) => Promise<void>;
  onOpenLiveChart: (
    symbol: string,
    levels?: { avgBuyPrice?: number; stopLoss?: number; targetPrice?: number }
  ) => void;
  onAddToWatchlist: (symbol: string, companyName: string, sector: string, alertPrice?: number) => void;
}

export function OrderBlockChartTab({
  selectedSymbol,
  onSelectSymbol,
  allCandidates,
  timeframe,
  chartData,
  chartLoading,
  chartError,
  onRetryChart,
  visibleBars,
  onSetVisibleBars,
  layers,
  onSetLayers,
  chartSurface,
  isBeginner,
  openLearnGuide,
  activeTradeStory,
  activeChecklist,
  busyActionKey,
  onSetBusyActionKey,
  onBookmarkCandidate,
  onOpenJournalModal,
  onSendToPaperAlgo,
  onOpenLiveChart,
  onAddToWatchlist,
}: OrderBlockChartTabProps) {
  const [capitalInput, setCapitalInput] = useState('100000');
  const [riskPctInput, setRiskPctInput] = useState('1.0');

  const positionSizing = useMemo(() => {
    const tp = chartData?.tradePlan;
    const cap = Math.max(1000, Number(capitalInput) || 100000);
    const rPct = Math.max(0.1, Math.min(10, Number(riskPctInput) || 1));
    if (!tp) return null;
    const riskRupees = (cap * rPct) / 100;
    const riskPerShare = Math.max(0.05, Math.abs(tp.entryMid - tp.stopLoss));
    const maxQtyByRisk = Math.floor(riskRupees / riskPerShare);
    const maxQtyByCap = Math.floor(cap / Math.max(1, tp.entryMid));
    const qty = Math.max(1, Math.min(maxQtyByRisk, maxQtyByCap));
    const capitalUsed = qty * tp.entryMid;
    const actualRisk = qty * riskPerShare;
    const profitT1 = qty * Math.abs(tp.target1 - tp.entryMid);
    const profitT2 = qty * Math.abs(tp.target2 - tp.entryMid);
    return { qty, capitalUsed, actualRisk, profitT1, profitT2 };
  }, [chartData, capitalInput, riskPctInput]);

  return (
    <div className="space-y-4">
      {/* Symbol Selector & Layer Controls */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedSymbol}
            onChange={(e) => onSelectSymbol(e.target.value)}
            aria-label="Select stock for SMC chart"
            className="px-3 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
          >
            {allCandidates
              .slice()
              .sort((a, b) => a.ticker.localeCompare(b.ticker))
              .map((c) => (
                <option key={c.symbol} value={c.symbol}>
                  {c.ticker} — {c.companyName} ({formatPercent(c.dayChangePct)})
                </option>
              ))}
            {!allCandidates.some((c) => c.symbol === selectedSymbol) && (
              <option value={selectedSymbol}>{selectedSymbol}</option>
            )}
          </select>

          {chartData && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular">
              <span className="font-bold text-slate-900">₹{chartData.ltp.toFixed(2)}</span>
              <span
                className={`font-semibold ${
                  chartData.dayChangePct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatPercent(chartData.dayChangePct)}
              </span>
              <span className="text-slate-500 font-sans">
                · Quality {chartData.institutionalScore} · ATR ₹{chartData.atr14.toFixed(1)}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
            {[50, 90, 140].map((bars) => (
              <button
                key={bars}
                type="button"
                onClick={() => onSetVisibleBars(bars)}
                className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  visibleBars === bars
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {bars}b
              </button>
            ))}
          </div>

          {(
            [
              { key: 'orderBlocks', label: isBeginner ? 'Buyer/Seller Zones' : 'OB Zones' },
              { key: 'liquidityTraps', label: isBeginner ? 'Fakeout Traps' : 'Traps' },
              { key: 'fvg', label: isBeginner ? 'Price Gaps' : 'FVG' },
              { key: 'structureBreaks', label: isBeginner ? 'Trend Breaks' : 'BOS/CHoCH' },
              { key: 'tradePlan', label: isBeginner ? 'Safety & Goal Box' : 'R:R Box' },
            ] as const
          ).map((item) => {
            const active = layers[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSetLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {chartError && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between">
          <span>{chartError}</span>
          <button
            type="button"
            onClick={onRetryChart}
            className="px-3 py-1 bg-white border border-red-200 rounded-md font-medium hover:bg-red-100 whitespace-nowrap shrink-0"
          >
            Retry Chart
          </button>
        </div>
      )}

      {chartLoading && !chartData ? (
        <div className="bg-white border border-slate-200 rounded-xl h-[460px] flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-slate-900" />
          <span>Loading Order Blocks &amp; Liquidity structure for {selectedSymbol}...</span>
        </div>
      ) : chartData ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: Full Interactive 60fps SMC Candlestick Canvas */}
          <div className="xl:col-span-8 space-y-4">
            <OrderBlockChartCanvas
              chart={chartData}
              visibleBars={visibleBars}
              layers={layers}
              theme={chartSurface}
              isBeginner={isBeginner}
            />

            {/* Beginner Mode: Plain-English Trade Story + Live 5-Point Pre-Trade Checklist */}
            {isBeginner && activeTradeStory && activeChecklist && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      Plain-English Trade Story
                    </span>
                    <button
                      type="button"
                      onClick={() => openLearnGuide('order_blocks')}
                      className="text-[11px] font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
                    >
                      Visual Guide →
                    </button>
                  </div>
                  <p className="text-xs font-semibold text-slate-900 leading-snug">
                    {activeTradeStory.headline}
                  </p>
                  <div className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
                    <p>
                      <strong className="text-slate-800">What happened:</strong>{' '}
                      {activeTradeStory.whatHappened}
                    </p>
                    <p>
                      <strong className="text-slate-800">Where big orders sit:</strong>{' '}
                      {activeTradeStory.whereOrdersSit}
                    </p>
                    <p>
                      <strong className="text-slate-800">Beginner plan:</strong>{' '}
                      {activeTradeStory.actionPlan}
                    </p>
                  </div>
                </div>

                <PreTradeValidityChecklist
                  checklist={activeChecklist}
                  contextKey={`${chartData.symbol}:${chartData.timeframe}`}
                  className="lg:border-l lg:border-slate-100 lg:pl-5"
                />
              </div>
            )}

            {/* Detected Order Blocks & Liquidity Levels */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <h4 className="text-xs font-semibold text-slate-900 mb-2">
                  <TermExplainer
                    term="ob_zone"
                    customBeginnerLabel={`Buyer & Seller Zones (${chartData.orderBlocks.length})`}
                    customProLabel={`Order Block Zones (${chartData.orderBlocks.length})`}
                  />
                </h4>
                {chartData.orderBlocks.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No strong institutional Order Blocks detected in this window.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {chartData.orderBlocks
                      .slice()
                      .reverse()
                      .slice(0, 5)
                      .map((ob) => (
                        <div key={ob.id} className="flex items-center justify-between text-xs py-2">
                          <div>
                            <span
                              className={`font-semibold ${
                                ob.type === 'BULLISH' ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {ob.type === 'BULLISH' ? 'Bullish OB' : 'Bearish OB'}
                            </span>
                            <span className="text-slate-500">
                              {' '}
                              ·{' '}
                              {ob.status === 'UNMITIGATED'
                                ? 'Fresh'
                                : ob.status === 'TESTED'
                                  ? 'Tested'
                                  : 'Mitigated'}{' '}
                              · {ob.startLabel}
                            </span>
                          </div>
                          <div className="font-mono-tabular font-medium text-slate-900">
                            ₹{ob.low.toFixed(1)}–₹{ob.high.toFixed(1)}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-900 mb-2">
                  Liquidity Pools &amp; Traps ({chartData.liquidityLevels.length})
                </h4>
                {chartData.liquidityLevels.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No equal highs/lows or session liquidity sweeps detected.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {chartData.liquidityLevels.map((liq) => (
                      <div key={liq.id} className="flex items-center justify-between text-xs py-2">
                        <div>
                          <span
                            className={`font-semibold ${
                              liq.isTrap ? 'text-amber-700' : 'text-sky-700'
                            }`}
                          >
                            {liq.label}
                          </span>
                          <span className="text-slate-500">
                            {' '}
                            ·{' '}
                            {liq.isTrap
                              ? 'Stop-Hunt Trap'
                              : liq.swept
                                ? 'Swept'
                                : 'Resting Pool'}
                          </span>
                        </div>
                        <span className="font-mono-tabular font-medium text-slate-900">
                          ₹{liq.price.toFixed(1)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Institutional Trade Plan, Position Sizer & 5 Workspace Handoffs */}
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Trade Blueprint</h3>
                <div className="text-xs text-slate-500 mt-0.5">
                  {chartData.tradePlan?.basisLabel || 'Awaiting fresh Order Block'}
                </div>
              </div>
              {chartData.tradePlan && (
                <span
                  className={`text-xs font-bold font-mono-tabular ${
                    chartData.tradePlan.direction === 'LONG' ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {chartData.tradePlan.direction}
                </span>
              )}
            </div>

            {chartData.tradePlan ? (
              <>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                    <div className="text-slate-500">
                      <TermExplainer
                        term="ob_zone"
                        customBeginnerLabel="Wait Near Zone"
                        customProLabel="OB Entry Zone"
                      />
                    </div>
                    <div className="font-mono-tabular font-bold text-slate-900 mt-1">
                      ₹{chartData.tradePlan.entryLow.toFixed(1)} – ₹
                      {chartData.tradePlan.entryHigh.toFixed(1)}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-blue-700 mt-0.5">
                      Mid ₹{chartData.tradePlan.entryMid.toFixed(2)}
                    </div>
                  </div>

                  <div className="p-3 bg-rose-50/50 rounded-lg border border-rose-100">
                    <div className="text-rose-700">
                      {isBeginner ? 'Safety Stop' : 'Invalidation SL'}
                    </div>
                    <div className="font-mono-tabular font-bold text-rose-700 mt-1">
                      ₹{chartData.tradePlan.stopLoss.toFixed(2)}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-rose-600 mt-0.5">
                      Risk {chartData.tradePlan.riskPct.toFixed(2)}%
                    </div>
                  </div>

                  <div className="p-3 bg-emerald-50/50 rounded-lg border border-emerald-100">
                    <div className="text-emerald-800">
                      <TermExplainer
                        term="rr_ratio"
                        customBeginnerLabel={`Profit Goal 1 (${chartData.tradePlan.riskReward1}×)`}
                        customProLabel={`Target 1 (${chartData.tradePlan.riskReward1}R)`}
                      />
                    </div>
                    <div className="font-mono-tabular font-bold text-emerald-700 mt-1">
                      ₹{chartData.tradePlan.target1.toFixed(2)}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-emerald-700 mt-0.5">
                      +{chartData.tradePlan.reward1Pct.toFixed(2)}%
                    </div>
                  </div>

                  <div className="p-3 bg-emerald-50/50 rounded-lg border border-emerald-100">
                    <div className="text-emerald-800">
                      {isBeginner
                        ? `Profit Goal 2 (${chartData.tradePlan.riskReward2}×)`
                        : `Target 2 (${chartData.tradePlan.riskReward2}R)`}
                    </div>
                    <div className="font-mono-tabular font-bold text-emerald-700 mt-1">
                      ₹{chartData.tradePlan.target2.toFixed(2)}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-emerald-700 mt-0.5">
                      {isBeginner ? 'Next Major Level' : 'Opposing Liquidity'}
                    </div>
                  </div>
                </div>

                <div className="text-xs space-y-1.5 py-2.5 border-y border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      <TermExplainer
                        term="bos"
                        customBeginnerLabel="Trend Direction"
                        customProLabel="Market Structure"
                      />
                    </span>
                    <span className="font-medium text-slate-900">
                      {plainStructureLabel(chartData.lastStructureBreak, isBeginner)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      <TermExplainer
                        term="liquidity_trap"
                        customBeginnerLabel="Fake Breakout Trap"
                        customProLabel="Liquidity Trap"
                      />
                    </span>
                    <span className="font-medium text-amber-800 text-right">
                      {chartData.liquidityTrapLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      <TermExplainer
                        term="clean_move"
                        customBeginnerLabel="Move Smoothness"
                        customProLabel="Clean Move Efficiency"
                      />
                    </span>
                    <span className="font-mono-tabular font-medium text-slate-900">
                      {Math.round(chartData.cleanMoveRatio * 100)}%
                    </span>
                  </div>
                </div>

                {/* Position Size Calculator */}
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-900">Position Sizing</div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="text-[11px] text-slate-600 space-y-1">
                      <span>Capital (₹)</span>
                      <input
                        type="number"
                        min={1000}
                        step={5000}
                        value={capitalInput}
                        onChange={(e) => setCapitalInput(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    </label>
                    <label className="text-[11px] text-slate-600 space-y-1">
                      <span>Risk (%)</span>
                      <input
                        type="number"
                        min={0.1}
                        max={10}
                        step={0.25}
                        value={riskPctInput}
                        onChange={(e) => setRiskPctInput(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    </label>
                  </div>
                  {positionSizing && (
                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono-tabular bg-slate-50 border border-slate-100 rounded-lg p-2.5">
                      <div>
                        <div className="text-slate-500 font-sans">Qty</div>
                        <div className="font-bold text-slate-900">{positionSizing.qty} sh</div>
                      </div>
                      <div>
                        <div className="text-slate-500 font-sans">Max Risk</div>
                        <div className="font-bold text-rose-700">
                          {formatINR(positionSizing.actualRisk)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 font-sans">T1 Reward</div>
                        <div className="font-bold text-emerald-700">
                          +{formatINR(positionSizing.profitT1)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* 5 Direct Workspace Handoffs */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={busyActionKey === `bm_${chartData.symbol}`}
                    onClick={() =>
                      void onBookmarkCandidate({
                        symbol: chartData.symbol,
                        ticker: chartData.ticker,
                        companyName: chartData.companyName,
                        sector: chartData.sector,
                        bias: chartData.bias,
                        activeOrderBlock:
                          chartData.orderBlocks.find((o) => o.status !== 'MITIGATED') ?? null,
                        tradePlan: chartData.tradePlan,
                        liquidityTrapLabel: chartData.liquidityTrapLabel,
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    Bookmark Setup to Watchbook
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const tp = chartData.tradePlan!;
                        onOpenJournalModal({
                          symbol: chartData.symbol,
                          ticker: chartData.ticker,
                          companyName: chartData.companyName,
                          direction: tp.direction,
                          timeframe: chartData.timeframe,
                          setupType:
                            chartData.liquidityTrap === 'BULL_TRAP_SWEEP' ||
                            chartData.liquidityTrap === 'BEAR_TRAP_SWEEP'
                              ? 'LIQUIDITY_SWEEP'
                              : tp.direction === 'LONG'
                                ? 'BULLISH_OB'
                                : 'BEARISH_OB',
                          entryPrice: tp.entryMid,
                          stopLoss: tp.stopLoss,
                          targetPrice: tp.target1,
                          quantity: positionSizing?.qty ?? 10,
                          thesis: `${tp.basisLabel} · ${chartData.liquidityTrapLabel}`,
                        });
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 whitespace-nowrap shrink-0"
                    >
                      <BookOpen className="w-3.5 h-3.5" /> Log Journal
                    </button>

                    <button
                      type="button"
                      disabled={busyActionKey === `algo_${chartData.symbol}`}
                      onClick={async () => {
                        const tp = chartData.tradePlan!;
                        onSetBusyActionKey(`algo_${chartData.symbol}`);
                        try {
                          await onSendToPaperAlgo({
                            symbol: chartData.symbol,
                            ticker: chartData.ticker,
                            companyName: chartData.companyName,
                            timeframe: chartData.timeframe,
                            direction: tp.direction,
                            entryPrice: tp.entryMid,
                            stopLoss: tp.stopLoss,
                            targetPrice: tp.target1,
                            setupLabel: tp.basisLabel,
                          });
                        } finally {
                          onSetBusyActionKey(null);
                        }
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Bot className="w-3.5 h-3.5" /> Paper Algo
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const tp = chartData.tradePlan!;
                        onOpenLiveChart(chartData.symbol, {
                          avgBuyPrice: tp.entryMid,
                          stopLoss: tp.stopLoss,
                          targetPrice: tp.target1,
                        });
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <CandlestickChart className="w-3.5 h-3.5" /> Live Charts
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onAddToWatchlist(
                          chartData.symbol,
                          chartData.companyName,
                          chartData.sector,
                          chartData.tradePlan?.entryMid
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" /> Watchlist
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500 space-y-2">
                <p>
                  No unmitigated Order Block zone is currently active on the {timeframe} chart for{' '}
                  {chartData.ticker}.
                </p>
                <p>Switch timeframes (5m / 15m / 1H / Daily) to inspect other zones.</p>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
