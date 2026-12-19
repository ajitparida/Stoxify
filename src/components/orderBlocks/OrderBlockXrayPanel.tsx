import { Loader2, Moon, Sun } from 'lucide-react';
import type { ObScanCandidate } from '../../types/market';
import { formatPercent } from '../../utils/portfolioAnalytics';

export interface XraySectorColumn {
  sector: string;
  items: ObScanCandidate[];
  avgMove: number;
  bullCount: number;
  bearCount: number;
}

interface OrderBlockXrayPanelProps {
  xrayColumns: XraySectorColumn[];
  xrayMaxAbsMove: number;
  hoveredDot: ObScanCandidate | null;
  onSetHoveredDot: (candidate: ObScanCandidate | null) => void;
  isDarkSurface: boolean;
  onToggleSurface: () => void;
  isBeginner: boolean;
  sectorFilter: string;
  onSetSectorFilter: (updater: string | ((prev: string) => string)) => void;
  availableSectors: string[];
  scanLoading: boolean;
  hasScanData: boolean;
  onResetScopeAndSector: () => void;
  onSchedulePrefetch: (symbol: string) => void;
  onOpenQuickChartPopup: (symbol: string, side: 'BULLISH' | 'BEARISH' | 'ALL') => void;
}

export function OrderBlockXrayPanel({
  xrayColumns,
  xrayMaxAbsMove,
  hoveredDot,
  onSetHoveredDot,
  isDarkSurface,
  onToggleSurface,
  isBeginner,
  sectorFilter,
  onSetSectorFilter,
  availableSectors,
  scanLoading,
  hasScanData,
  onResetScopeAndSector,
  onSchedulePrefetch,
  onOpenQuickChartPopup,
}: OrderBlockXrayPanelProps) {
  return (
    <div
      className={`rounded-xl border overflow-hidden ${
        isDarkSurface
          ? 'bg-[#0b1220] border-slate-800 text-slate-100'
          : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Header + Hover Live Readout */}
      <div
        className={`px-5 py-3 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-2 ${
          isDarkSurface ? 'border-slate-800 bg-[#0e172a]' : 'border-slate-100 bg-slate-50/70'
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs min-h-[22px]">
          <span className="font-semibold">Market X-Ray</span>
          <span className={isDarkSurface ? 'text-slate-600' : 'text-slate-300'}>·</span>
          {hoveredDot ? (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono-tabular">
              <span className="font-sans font-bold">{hoveredDot.ticker}</span>
              <span className={isDarkSurface ? 'text-slate-400' : 'text-slate-500'}>
                {hoveredDot.sector}
              </span>
              <span className="font-semibold">₹{hoveredDot.ltp.toFixed(2)}</span>
              <span
                className={`font-semibold ${
                  hoveredDot.dayChangePct >= 0
                    ? isDarkSurface
                      ? 'text-emerald-400'
                      : 'text-emerald-700'
                    : isDarkSurface
                      ? 'text-rose-400'
                      : 'text-rose-700'
                }`}
              >
                {formatPercent(hoveredDot.dayChangePct)}
              </span>
              <span className={isDarkSurface ? 'text-slate-400' : 'text-slate-600'}>
                {isBeginner ? 'Clarity' : 'Score'} {hoveredDot.institutionalScore}
              </span>
              {hoveredDot.activeOrderBlock && (
                <span className={isDarkSurface ? 'text-slate-400' : 'text-slate-600'}>
                  · {isBeginner ? 'Zone' : 'OB'} ₹{hoveredDot.activeOrderBlock.low.toFixed(1)}–
                  {hoveredDot.activeOrderBlock.high.toFixed(1)}
                </span>
              )}
              <span
                className={`font-sans text-[11px] font-medium ${
                  isDarkSurface ? 'text-sky-400' : 'text-blue-700'
                }`}
              >
                {isBeginner ? 'Click dot for plain-English plan' : 'Click for instant SMC chart'}
              </span>
            </div>
          ) : (
            <span className={isDarkSurface ? 'text-slate-400' : 'text-slate-500'}>
              {isBeginner
                ? 'Green dots above the middle line are rising today; red dots below are falling · Bigger dots have clearer setups · Click any dot'
                : 'Every F&O stock mapped above (bullish) or below (bearish) 0% baseline · Click any dot for instant chart'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] shrink-0">
          <select
            value={sectorFilter}
            onChange={(e) => onSetSectorFilter(e.target.value)}
            aria-label="Filter sector"
            className={`px-2.5 py-1 text-xs rounded-md border focus:outline-none ${
              isDarkSurface
                ? 'bg-[#0b1220] border-slate-700 text-slate-200'
                : 'bg-white border-slate-200 text-slate-700'
            }`}
          >
            {availableSectors.map((sec) => (
              <option key={sec} value={sec}>
                {sec === 'All' ? 'All Sectors' : sec}
              </option>
            ))}
          </select>
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Bull
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> Bear
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <span className="w-2 h-2 rounded-full border-2 border-amber-400 inline-block" />{' '}
            Trap
          </span>
          <button
            type="button"
            onClick={onToggleSurface}
            title="Switch X-Ray surface theme"
            className={`p-1 rounded border transition-colors ${
              isDarkSurface
                ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                : 'border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            {isDarkSurface ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {scanLoading && !hasScanData ? (
        <div className="h-[270px] flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-500" />
          <span>Mapping NSE F&amp;O order blocks and sector flow...</span>
        </div>
      ) : xrayColumns.length === 0 ? (
        <div className="h-44 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
          <span>No stocks found in the selected scope.</span>
          <button
            type="button"
            onClick={onResetScopeAndSector}
            className="px-3 py-1.5 text-xs font-medium text-slate-900 bg-white rounded-md hover:bg-slate-100"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto px-4 pt-4 pb-3">
          <div className="min-w-[780px] relative">
            {/* Vertical Dot Field */}
            <div className="relative h-[220px]">
              {/* Center 0.0% Equilibrium Baseline */}
              <div
                className={`absolute left-14 right-0 border-t border-dashed z-0 ${
                  isDarkSurface ? 'border-slate-600' : 'border-slate-400'
                }`}
                style={{ top: '50%' }}
              />
              {/* +Half and -Half Guide Lines */}
              <div
                className={`absolute left-14 right-0 border-t z-0 ${
                  isDarkSurface ? 'border-slate-800/80' : 'border-slate-100'
                }`}
                style={{ top: '25%' }}
              />
              <div
                className={`absolute left-14 right-0 border-t z-0 ${
                  isDarkSurface ? 'border-slate-800/80' : 'border-slate-100'
                }`}
                style={{ top: '75%' }}
              />

              {/* Y-Axis Scale Labels */}
              <span
                className={`absolute left-0 top-0 text-[10px] font-mono-tabular font-medium ${
                  isDarkSurface ? 'text-emerald-400' : 'text-emerald-700'
                }`}
              >
                +{xrayMaxAbsMove.toFixed(1)}%
              </span>
              <span
                className={`absolute left-0 -translate-y-1/2 text-[10px] font-mono-tabular ${
                  isDarkSurface ? 'text-slate-400' : 'text-slate-500'
                }`}
                style={{ top: '50%' }}
              >
                0.0%
              </span>
              <span
                className={`absolute left-0 bottom-0 text-[10px] font-mono-tabular font-medium ${
                  isDarkSurface ? 'text-rose-400' : 'text-rose-700'
                }`}
              >
                -{xrayMaxAbsMove.toFixed(1)}%
              </span>

              <div
                className="grid h-full pl-14 gap-1.5"
                style={{
                  gridTemplateColumns: `repeat(${xrayColumns.length}, minmax(68px, 1fr))`,
                }}
              >
                {xrayColumns.map((col) => (
                  <div
                    key={col.sector}
                    className={`relative h-full border-l first:border-l-0 ${
                      isDarkSurface ? 'border-slate-800/70' : 'border-slate-200/70'
                    }`}
                  >
                    {col.items.map((item, idx) => {
                      const clamped = Math.max(
                        -xrayMaxAbsMove,
                        Math.min(xrayMaxAbsMove, item.dayChangePct)
                      );
                      const topPct = 50 - (clamped / xrayMaxAbsMove) * 44;
                      const spreadOffsets = [50, 32, 68, 22, 78, 41, 59, 28, 72];
                      const leftPct = spreadOffsets[idx % spreadOffsets.length];
                      const isBull = item.dayChangePct >= 0;
                      const isStrong = item.institutionalScore >= 72;
                      const hasTrap =
                        item.liquidityTrap === 'BULL_TRAP_SWEEP' ||
                        item.liquidityTrap === 'BEAR_TRAP_SWEEP';

                      return (
                        <button
                          key={item.symbol}
                          type="button"
                          onMouseEnter={() => {
                            onSetHoveredDot(item);
                            onSchedulePrefetch(item.symbol);
                          }}
                          onFocus={() => onSetHoveredDot(item)}
                          onClick={() =>
                            onOpenQuickChartPopup(item.symbol, isBull ? 'BULLISH' : 'BEARISH')
                          }
                          title={`${item.ticker}: ${formatPercent(item.dayChangePct)} (Score ${item.institutionalScore})`}
                          style={{ top: `${topPct}%`, left: `${leftPct}%` }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-150 hover:scale-150 focus:scale-150 focus:outline-none z-10 ${
                            isStrong ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'
                          } ${
                            isBull
                              ? isDarkSurface
                                ? 'bg-emerald-400 hover:bg-emerald-300'
                                : 'bg-emerald-600 hover:bg-emerald-700'
                              : isDarkSurface
                                ? 'bg-rose-400 hover:bg-rose-300'
                                : 'bg-rose-600 hover:bg-rose-700'
                          } ${
                            item.isPortfolioHolding
                              ? 'ring-2 ring-sky-400 ring-offset-1 ring-offset-transparent'
                              : hasTrap
                                ? 'ring-2 ring-amber-400 ring-offset-1 ring-offset-transparent'
                                : ''
                          }`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Sector Footers with Directional Flow Ratio Bars */}
            <div
              className={`grid pl-14 gap-1.5 mt-3 pt-2.5 border-t ${
                isDarkSurface ? 'border-slate-800' : 'border-slate-200'
              }`}
              style={{
                gridTemplateColumns: `repeat(${xrayColumns.length}, minmax(68px, 1fr))`,
              }}
            >
              {xrayColumns.map((col) => {
                const total = Math.max(1, col.items.length);
                const bullRatio = (col.bullCount / total) * 100;
                const bearRatio = (col.bearCount / total) * 100;
                const isSelected = sectorFilter === col.sector;
                return (
                  <button
                    key={`foot_${col.sector}`}
                    type="button"
                    onClick={() =>
                      onSetSectorFilter((prev) => (prev === col.sector ? 'All' : col.sector))
                    }
                    className={`text-left px-1.5 py-1.5 rounded-md transition-colors ${
                      isSelected
                        ? isDarkSurface
                          ? 'bg-slate-800'
                          : 'bg-blue-50'
                        : isDarkSurface
                          ? 'hover:bg-slate-800/60'
                          : 'hover:bg-slate-100'
                    }`}
                  >
                    <div
                      className={`text-[11px] font-semibold truncate ${
                        isDarkSurface ? 'text-slate-100' : 'text-slate-900'
                      }`}
                    >
                      {col.sector}
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono-tabular mt-0.5">
                      <span
                        className={`font-semibold ${
                          col.avgMove >= 0
                            ? isDarkSurface
                              ? 'text-emerald-400'
                              : 'text-emerald-700'
                            : isDarkSurface
                              ? 'text-rose-400'
                              : 'text-rose-700'
                        }`}
                      >
                        {formatPercent(col.avgMove)}
                      </span>
                      <span className={isDarkSurface ? 'text-slate-400' : 'text-slate-500'}>
                        {col.bullCount}/{col.bearCount}
                      </span>
                    </div>
                    <div
                      className={`w-full h-1 rounded-full overflow-hidden flex mt-1 ${
                        isDarkSurface ? 'bg-slate-800' : 'bg-slate-200'
                      }`}
                    >
                      <div className="bg-emerald-500" style={{ width: `${bullRatio}%` }} />
                      <div className="bg-rose-500 ml-auto" style={{ width: `${bearRatio}%` }} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
