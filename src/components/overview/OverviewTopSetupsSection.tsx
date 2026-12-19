import { ArrowRight, RefreshCw } from 'lucide-react';
import type { ObScanCandidate } from '../../types/market';
import { BuySellSetupCard } from '../BuySellSetupCard';

interface OverviewTopSetupsSectionProps {
  isBeginner: boolean;
  loadingObScan: boolean;
  topHomeSetups: ObScanCandidate[];
  savedSymbolSet: Set<string>;
  onViewAllSetups: () => void;
  onInspectSetup: (candidate: ObScanCandidate) => void;
  onBookmarkCandidate: (candidate: ObScanCandidate) => void;
  onRefreshObScan: () => void;
}

export function OverviewTopSetupsSection({
  isBeginner,
  loadingObScan,
  topHomeSetups,
  savedSymbolSet,
  onViewAllSetups,
  onInspectSetup,
  onBookmarkCandidate,
  onRefreshObScan,
}: OverviewTopSetupsSectionProps) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            {isBeginner ? "Today's Top Buy & Sell Setups" : 'Top Live Buy / Sell Setup Cards'}
          </h3>
          <p className="text-xs text-slate-500">
            {isBeginner
              ? 'Clear stocks near big buyer or seller zones with pre-calculated entry, safety stop, and profit goal.'
              : 'Highest-clarity NSE F&O order block setups on 15m — click any card for full chart & checklist.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onViewAllSetups}
          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
        >
          View All Setups <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {loadingObScan && topHomeSetups.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="bg-white border border-slate-200 rounded-xl p-4 h-52 animate-pulse space-y-3"
            >
              <div className="flex justify-between">
                <div className="h-4 w-28 bg-slate-100 rounded" />
                <div className="h-4 w-16 bg-slate-100 rounded" />
              </div>
              <div className="h-1.5 bg-slate-100 rounded-full" />
              <div className="h-8 bg-slate-100 rounded" />
              <div className="grid grid-cols-3 gap-2 pt-2">
                <div className="h-8 bg-slate-100 rounded" />
                <div className="h-8 bg-slate-100 rounded" />
                <div className="h-8 bg-slate-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : topHomeSetups.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {topHomeSetups.map((candidate) => (
            <BuySellSetupCard
              key={candidate.symbol}
              candidate={candidate}
              isBeginner={isBeginner}
              isBookmarked={savedSymbolSet.has(candidate.symbol.toUpperCase())}
              onInspect={onInspectSetup}
              onBookmark={onBookmarkCandidate}
            />
          ))}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-8 text-center space-y-2">
          <div className="text-xs font-medium text-slate-700">
            Live NSE setup scan is not loaded yet.
          </div>
          <button
            type="button"
            onClick={onRefreshObScan}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Scan Live Setups
          </button>
        </div>
      )}
    </section>
  );
}
