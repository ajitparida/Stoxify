import type { Dispatch, SetStateAction } from 'react';
import {
  Bookmark,
  Bot,
  CandlestickChart,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Maximize2,
  X,
} from 'lucide-react';
import type { ObChartResponse, ObTimeframe } from '../../types/market';
import { formatPercent } from '../../utils/portfolioAnalytics';
import {
  plainStructureLabel,
  type LearnChapterId,
  type ObTradeStory,
  type SetupValidityChecklist,
} from '../../utils/beginnerIntelligence';
import { PreTradeValidityChecklist } from '../PreTradeValidityChecklist';
import { OrderBlockChartCanvas, type SmcLayerVisibility } from '../OrderBlockChartCanvas';
import type { BookmarkCandidateInput, PaperAlgoSetupInput } from './orderBlockHelpers';

interface OrderBlockQuickPopupModalProps {
  popupSymbol: string;
  timeframe: ObTimeframe;
  chartData: ObChartResponse | null;
  chartLoading: boolean;
  visibleBars: number;
  layers: SmcLayerVisibility;
  onSetLayers: Dispatch<SetStateAction<SmcLayerVisibility>>;
  chartSurface: 'dark' | 'light';
  isBeginner: boolean;
  openLearnGuide: (topic?: LearnChapterId) => void;
  activeTradeStory: ObTradeStory | null;
  activeChecklist: SetupValidityChecklist | null;
  busyActionKey: string | null;
  onSetBusyActionKey: (key: string | null) => void;
  onStepSymbol: (delta: number) => void;
  onOpenFullChart: (symbol: string) => void;
  onClose: () => void;
  onBookmarkCandidate: (item: BookmarkCandidateInput) => Promise<void>;
  onSendToPaperAlgo: (setup: PaperAlgoSetupInput) => Promise<void>;
  onOpenLiveChart: (
    symbol: string,
    levels?: { avgBuyPrice?: number; stopLoss?: number; targetPrice?: number }
  ) => void;
  onAddToWatchlist: (symbol: string, companyName: string, sector: string, alertPrice?: number) => void;
}

export function OrderBlockQuickPopupModal({
  popupSymbol,
  timeframe,
  chartData,
  chartLoading,
  visibleBars,
  layers,
  onSetLayers,
  chartSurface,
  isBeginner,
  openLearnGuide,
  activeTradeStory,
  activeChecklist,
  busyActionKey,
  onSetBusyActionKey,
  onStepSymbol,
  onOpenFullChart,
  onClose,
  onBookmarkCandidate,
  onSendToPaperAlgo,
  onOpenLiveChart,
  onAddToWatchlist,
}: OrderBlockQuickPopupModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[92vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Popup Top Bar */}
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => onStepSymbol(-1)}
                title="Previous setup (Left Arrow)"
                className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onStepSymbol(1)}
                title="Next setup (Right Arrow)"
                className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">
                  {popupSymbol.replace(/\.(NS|BO)$/, '')}
                </span>
                <span className="text-xs text-slate-500">
                  {chartData?.companyName || ''} · {timeframe}
                </span>
              </div>
              {chartData && (
                <div className="flex items-center gap-2 text-xs font-mono-tabular">
                  <span className="font-semibold text-slate-900">₹{chartData.ltp.toFixed(2)}</span>
                  <span
                    className={
                      chartData.dayChangePct >= 0
                        ? 'text-emerald-700 font-semibold'
                        : 'text-rose-700 font-semibold'
                    }
                  >
                    {formatPercent(chartData.dayChangePct)}
                  </span>
                  <span className="text-slate-500 font-sans">
                    · {isBeginner ? 'Clarity' : 'Quality'} {chartData.institutionalScore} ·{' '}
                    {plainStructureLabel(chartData.lastStructureBreak, isBeginner)}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'orderBlocks', label: isBeginner ? 'Zones' : 'OB' },
                { key: 'liquidityTraps', label: isBeginner ? 'Traps' : 'Traps' },
                { key: 'fvg', label: isBeginner ? 'Gaps' : 'FVG' },
                { key: 'structureBreaks', label: isBeginner ? 'Trend' : 'BOS' },
                { key: 'tradePlan', label: isBeginner ? 'Plan' : 'R:R' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onSetLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  layers[item.key]
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => onOpenFullChart(popupSymbol)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" /> Full Blueprint
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chart popup"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Popup Body */}
        <div className="p-4 space-y-4">
          {chartLoading && (!chartData || chartData.symbol !== popupSymbol) ? (
            <div className="h-[340px] flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-slate-900" />
              <span>Loading Order Block chart for {popupSymbol}...</span>
            </div>
          ) : chartData ? (
            <>
              <OrderBlockChartCanvas
                chart={chartData}
                visibleBars={visibleBars}
                layers={layers}
                theme={chartSurface}
                compact
                isBeginner={isBeginner}
              />

              {/* Beginner Mode: Plain-English Trade Story & 5-Point Pre-Trade Checklist inside Quick Popup */}
              {isBeginner && activeTradeStory && activeChecklist && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-7 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {activeTradeStory.headline}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          openLearnGuide('order_blocks');
                        }}
                        className="text-[11px] font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
                      >
                        Learn why →
                      </button>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {activeTradeStory.whatHappened} {activeTradeStory.whereOrdersSit}
                    </p>
                    <p className="text-xs text-slate-800 leading-relaxed">
                      <strong>Plan:</strong> {activeTradeStory.actionPlan}
                    </p>
                  </div>

                  <PreTradeValidityChecklist
                    checklist={activeChecklist}
                    contextKey={`${chartData.symbol}:${chartData.timeframe}`}
                    compact
                    className="lg:col-span-5 lg:border-l lg:border-slate-200 lg:pl-4"
                  />
                </div>
              )}

              {/* Compact Trade Plan + 1-Click Workspace Actions */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
                {chartData.tradePlan ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono-tabular">
                    <span
                      className={`font-bold ${
                        chartData.tradePlan.direction === 'LONG'
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {chartData.tradePlan.direction}
                    </span>
                    <span className="text-slate-700">
                      Entry{' '}
                      <strong className="text-slate-900">
                        ₹{chartData.tradePlan.entryLow.toFixed(1)}–
                        {chartData.tradePlan.entryHigh.toFixed(1)}
                      </strong>
                    </span>
                    <span className="text-rose-700">
                      SL <strong>₹{chartData.tradePlan.stopLoss.toFixed(1)}</strong>
                    </span>
                    <span className="text-emerald-700">
                      T1 <strong>₹{chartData.tradePlan.target1.toFixed(1)}</strong> (
                      {chartData.tradePlan.riskReward1}R)
                    </span>
                    <span className="text-slate-500 font-sans">
                      · {chartData.liquidityTrapLabel}
                    </span>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">
                    No active unmitigated Order Block zone on {timeframe}.
                  </span>
                )}

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {chartData.tradePlan && (
                    <>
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <Bookmark className="w-3.5 h-3.5" /> Bookmark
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
                            onClose();
                          } finally {
                            onSetBusyActionKey(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
                      >
                        <Bot className="w-3.5 h-3.5" /> Paper Algo
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const tp = chartData.tradePlan!;
                          onClose();
                          onOpenLiveChart(chartData.symbol, {
                            avgBuyPrice: tp.entryMid,
                            stopLoss: tp.stopLoss,
                            targetPrice: tp.target1,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <CandlestickChart className="w-3.5 h-3.5" /> Live Charts
                      </button>
                    </>
                  )}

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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" /> Watchlist
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
