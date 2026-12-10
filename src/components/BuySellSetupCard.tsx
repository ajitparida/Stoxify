import {
  ArrowDownRight,
  ArrowUpRight,
  Bookmark,
  CandlestickChart,
  CheckCircle2,
} from 'lucide-react';
import type { ObScanCandidate } from '../types/market';
import { formatPercent } from '../utils/portfolioAnalytics';
import { plainStructureLabel } from '../utils/beginnerIntelligence';

interface BuySellSetupCardProps {
  candidate: ObScanCandidate;
  isBeginner: boolean;
  isBookmarked?: boolean;
  bookmarkBusy?: boolean;
  compact?: boolean;
  onInspect: (candidate: ObScanCandidate) => void;
  onBookmark?: (candidate: ObScanCandidate) => void;
  onHoverPrefetch?: (symbol: string) => void;
}

export function BuySellSetupCard({
  candidate,
  isBeginner,
  isBookmarked = false,
  bookmarkBusy = false,
  compact = false,
  onInspect,
  onBookmark,
  onHoverPrefetch,
}: BuySellSetupCardProps) {
  const isBull = candidate.bias === 'BULLISH';
  const tp = candidate.tradePlan;
  const ob = candidate.activeOrderBlock;
  const hasTrap =
    candidate.liquidityTrap === 'BULL_TRAP_SWEEP' ||
    candidate.liquidityTrap === 'BEAR_TRAP_SWEEP';

  const statusText = candidate.inZoneNow
    ? isBeginner
      ? 'Ready Now · In Zone'
      : 'In OB Zone'
    : candidate.distanceToZonePct !== null && candidate.distanceToZonePct <= 1.5
      ? isBeginner
        ? `Close · ${candidate.distanceToZonePct.toFixed(1)}% away`
        : `${candidate.distanceToZonePct.toFixed(1)}% to OB`
      : candidate.distanceToZonePct !== null
        ? `${candidate.distanceToZonePct.toFixed(1)}% away`
        : ob?.status || 'Watching';

  const reasonLine = isBeginner
    ? candidate.inZoneNow
      ? isBull
        ? `Price is sitting inside a big buyer support zone (${ob ? `₹${ob.low.toFixed(0)}–₹${ob.high.toFixed(0)}` : 'active'}).`
        : `Price is sitting inside a heavy seller resistance zone (${ob ? `₹${ob.low.toFixed(0)}–₹${ob.high.toFixed(0)}` : 'active'}).`
      : isBull
        ? `Buyers led the last move (${plainStructureLabel(candidate.lastStructureBreak, true)}). Wait near entry.`
        : `Sellers led the last drop (${plainStructureLabel(candidate.lastStructureBreak, true)}). Watch resistance.`
    : `${plainStructureLabel(candidate.lastStructureBreak, false)}${ob ? ` · OB ₹${ob.low.toFixed(1)}–${ob.high.toFixed(1)}` : ''}${hasTrap ? ' · Sweep' : ''}`;

  return (
    <div
      onMouseEnter={() => onHoverPrefetch?.(candidate.symbol)}
      className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3.5 hover:border-slate-300 transition-colors"
    >
      {/* Top Row: Stock Identity + Direction + Live Price */}
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900 truncate">{candidate.ticker}</span>
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  isBull ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {isBull ? (
                  <ArrowUpRight className="w-3.5 h-3.5" />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5" />
                )}
                {isBull ? 'Buy Setup' : 'Sell Setup'}
              </span>
              {candidate.isPortfolioHolding && (
                <span className="text-[11px] font-medium text-blue-700 whitespace-nowrap shrink-0">
                  · Held
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">
              {candidate.sector} ·{' '}
              <span
                className={
                  candidate.inZoneNow
                    ? 'text-blue-700 font-semibold'
                    : candidate.distanceToZonePct !== null && candidate.distanceToZonePct <= 1.5
                      ? 'text-emerald-700 font-medium'
                      : 'text-slate-500'
                }
              >
                {statusText}
              </span>
            </div>
          </div>

          <div className="text-right font-mono-tabular shrink-0">
            <div className="text-sm font-semibold text-slate-900">₹{candidate.ltp.toFixed(1)}</div>
            <div
              className={`text-[11px] font-medium ${
                candidate.dayChangePct >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatPercent(candidate.dayChangePct)}
            </div>
          </div>
        </div>

        {/* Quality / Clarity Bar */}
        <div className="flex items-center gap-2">
          <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                isBull ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
              style={{ width: `${Math.min(100, Math.max(8, candidate.institutionalScore))}%` }}
            />
          </div>
          <span className="text-[11px] font-mono-tabular font-semibold text-slate-700 shrink-0">
            {isBeginner ? 'Clarity' : 'Score'} {candidate.institutionalScore}/100
          </span>
        </div>

        {/* 1-Line Insight */}
        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">{reasonLine}</p>
      </div>

      {/* Trade Plan Numbers + Actions */}
      <div className="space-y-3">
        {tp ? (
          <div
            className={`grid ${compact ? 'grid-cols-3' : 'grid-cols-4'} gap-2 pt-2.5 border-t border-slate-100 text-[11px] font-mono-tabular`}
          >
            <div>
              <div className="font-sans text-[10px] text-slate-500">
                {isBeginner ? 'Entry Near' : 'Entry'}
              </div>
              <div className="font-semibold text-slate-900 mt-0.5">₹{tp.entryMid.toFixed(1)}</div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-slate-500">
                {isBeginner ? 'Safety Stop' : 'Stop Loss'}
              </div>
              <div className="font-semibold text-rose-700 mt-0.5">₹{tp.stopLoss.toFixed(1)}</div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-slate-500">
                {isBeginner ? 'Goal' : 'Target 1'}
              </div>
              <div className="font-semibold text-emerald-700 mt-0.5">
                ₹{tp.target1.toFixed(1)}
              </div>
            </div>
            {!compact && (
              <div className="text-right">
                <div className="font-sans text-[10px] text-slate-500">Reward</div>
                <div className="font-semibold text-slate-900 mt-0.5">{tp.riskReward1}×</div>
              </div>
            )}
          </div>
        ) : ob ? (
          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-mono-tabular">
            <span className="font-sans text-slate-500">
              {isBeginner ? 'Action Zone' : 'Active OB'}
            </span>
            <span className="font-semibold text-slate-900">
              ₹{ob.low.toFixed(1)}–₹{ob.high.toFixed(1)}
            </span>
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onInspect(candidate)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <CandlestickChart className="w-3.5 h-3.5" />
            {isBeginner ? 'Inspect Plan & Chart' : 'Inspect Setup'}
          </button>

          {onBookmark && (
            <button
              type="button"
              disabled={bookmarkBusy}
              onClick={() => onBookmark(candidate)}
              title={isBookmarked ? 'Saved in Watchbook' : 'Save setup to Watchbook'}
              className={`inline-flex items-center justify-center p-1.5 rounded-lg border transition-colors shrink-0 disabled:opacity-40 ${
                isBookmarked
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {isBookmarked ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Bookmark className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
