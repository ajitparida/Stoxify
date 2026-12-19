import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { ObScanResponse, ObTimeframe } from '../../types/market';
import { TermExplainer } from '../TermExplainer';
import { TIMEFRAMES, type TerminalSubTab } from './orderBlockHelpers';

export interface BreadthSplit {
  advPct: number;
  flatPct: number;
  decPct: number;
}

interface OrderBlockHeaderAndBreadthProps {
  subTab: TerminalSubTab;
  onSetSubTab: (tab: TerminalSubTab) => void;
  selectedSymbol: string;
  savedSetupsCount: number;
  journalEntriesCount: number;
  timeframe: ObTimeframe;
  onSetTimeframe: (tf: ObTimeframe) => void;
  universeScope: 'all' | 'portfolio';
  onSetUniverseScope: (scope: 'all' | 'portfolio') => void;
  autoRefresh: boolean;
  onToggleAutoRefresh: () => void;
  scanLoading: boolean;
  onManualScan: () => void;
  scanData: ObScanResponse | null;
  scanError: string | null;
  onRetryScan: () => void;
  breadthSplit: BreadthSplit;
  showBreadthDetails: boolean;
  onToggleBreadthDetails: () => void;
  isBeginner: boolean;
  isGuestMode: boolean;
}

export function OrderBlockHeaderAndBreadth({
  subTab,
  onSetSubTab,
  selectedSymbol,
  savedSetupsCount,
  journalEntriesCount,
  timeframe,
  onSetTimeframe,
  universeScope,
  onSetUniverseScope,
  autoRefresh,
  onToggleAutoRefresh,
  scanLoading,
  onManualScan,
  scanData,
  scanError,
  onRetryScan,
  breadthSplit,
  showBreadthDetails,
  onToggleBreadthDetails,
  isBeginner,
  isGuestMode,
}: OrderBlockHeaderAndBreadthProps) {
  return (
    <>
      {/* Streamlined Command Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Left: Workspace Sub-Navigation */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => onSetSubTab('scanner')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'scanner'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Setups
          </button>
          <button
            type="button"
            onClick={() => onSetSubTab('chart')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'chart'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Chart ({selectedSymbol.replace(/\.(NS|BO)$/, '')})
          </button>
          <button
            type="button"
            onClick={() => onSetSubTab('setups')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'setups'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Watchbook ({savedSetupsCount})
          </button>
          <button
            type="button"
            onClick={() => onSetSubTab('journal')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'journal'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Journal ({journalEntriesCount})
          </button>
        </div>

        {/* Right: Focused Timeframe, Scope & Scan Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.key}
                type="button"
                onClick={() => onSetTimeframe(tf.key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  timeframe === tf.key
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => onSetUniverseScope('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                universeScope === 'all'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All F&amp;O
            </button>
            <button
              type="button"
              onClick={() => onSetUniverseScope('portfolio')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                universeScope === 'portfolio'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Stocks
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleAutoRefresh}
            title="Auto-refresh every 60 seconds"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              autoRefresh
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${autoRefresh ? 'animate-spin' : ''}`} />
            {autoRefresh ? 'Auto On' : 'Auto'}
          </button>

          <button
            type="button"
            disabled={scanLoading}
            onClick={onManualScan}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {scanLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Scan
          </button>
        </div>
      </div>

      {/* Compact 1-Row Market Breadth Summary Bar — Expands Full Institutional Breakdown on Click */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
            <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">
              {scanData
                ? scanData.marketBias === 'BULLISH'
                  ? isBeginner
                    ? 'Buyers in Control'
                    : 'Bullish Breadth'
                  : scanData.marketBias === 'BEARISH'
                    ? isBeginner
                      ? 'Sellers in Control'
                      : 'Bearish Breadth'
                    : 'Balanced Tape'
                : 'Scanning NSE F&O...'}
            </span>
            <div className="hidden sm:flex items-center gap-2">
              <div className="w-20 h-1.5 bg-slate-100 rounded-sm overflow-hidden flex">
                <div
                  className="bg-emerald-500 transition-all duration-300"
                  style={{ width: `${breadthSplit.advPct}%` }}
                />
                <div
                  className="bg-slate-300 transition-all duration-300"
                  style={{ width: `${breadthSplit.flatPct}%` }}
                />
                <div
                  className="bg-rose-500 transition-all duration-300"
                  style={{ width: `${breadthSplit.decPct}%` }}
                />
              </div>
              <span className="text-[11px] font-mono-tabular text-slate-500 whitespace-nowrap">
                <span className="text-emerald-700 font-medium">
                  {scanData?.advancingCount ?? 0}↑
                </span>{' '}
                /{' '}
                <span className="text-rose-700 font-medium">
                  {scanData?.decliningCount ?? 0}↓
                </span>
              </span>
            </div>
            <span className="text-slate-200 hidden sm:inline">|</span>
            <div className="flex items-center gap-3 text-[11px] font-mono-tabular text-slate-600">
              <span>
                Buy Zones:{' '}
                <strong className="text-emerald-700">
                  {scanData?.activeBullishObCount ?? '—'}
                </strong>
              </span>
              <span>
                Sell Zones:{' '}
                <strong className="text-rose-700">
                  {scanData?.activeBearishObCount ?? '—'}
                </strong>
              </span>
              <span className="hidden md:inline">
                Traps:{' '}
                <strong className="text-amber-700">
                  {scanData?.liquidityTrapsCount ?? '—'}
                </strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleBreadthDetails}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            {showBreadthDetails ? 'Hide Details' : 'Market Breadth'}
            {showBreadthDetails ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {showBreadthDetails && (
          <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-2 lg:grid-cols-5 gap-4 items-center divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
            <div className="col-span-2 lg:col-span-2 pr-0 lg:pr-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">
                  {scanData
                    ? scanData.marketBias === 'BULLISH'
                      ? 'Bullish Institutional Breadth'
                      : scanData.marketBias === 'BEARISH'
                        ? 'Bearish Institutional Breadth'
                        : 'Balanced Market Tape'
                    : 'Scanning NSE F&O Tape...'}
                </span>
                <span className="font-mono-tabular text-[11px] text-slate-500">
                  {scanData ? `${scanData.scannedCount} stocks · ${timeframe}` : '—'}
                </span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-sm overflow-hidden flex">
                <div
                  className="bg-emerald-500 transition-all duration-300"
                  style={{ width: `${breadthSplit.advPct}%` }}
                />
                <div
                  className="bg-slate-300 transition-all duration-300"
                  style={{ width: `${breadthSplit.flatPct}%` }}
                />
                <div
                  className="bg-rose-500 transition-all duration-300"
                  style={{ width: `${breadthSplit.decPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-500">
                <span className="text-emerald-700 font-medium">
                  {scanData?.advancingCount ?? 0} Advancing
                </span>
                <span>{scanData?.neutralCount ?? 0} Flat</span>
                <span className="text-rose-700 font-medium">
                  {scanData?.decliningCount ?? 0} Declining
                </span>
              </div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-[11px] text-slate-500">
                <TermExplainer
                  term="bull_ob"
                  customBeginnerLabel="Big Buyer Zones"
                  customProLabel="Bullish Order Blocks"
                />
              </div>
              <div className="text-lg font-bold font-mono-tabular text-emerald-700 mt-0.5">
                {scanData?.activeBullishObCount ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                {isBeginner ? 'Where big buyers stepped in' : 'Fresh & tested demand'}
              </div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-[11px] text-slate-500">
                <TermExplainer
                  term="bear_ob"
                  customBeginnerLabel="Big Seller Zones"
                  customProLabel="Bearish Order Blocks"
                />
              </div>
              <div className="text-lg font-bold font-mono-tabular text-rose-700 mt-0.5">
                {scanData?.activeBearishObCount ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                {isBeginner ? 'Where big sellers stepped in' : 'Fresh & tested supply'}
              </div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-[11px] text-slate-500">
                <TermExplainer
                  term="liquidity_trap"
                  customBeginnerLabel="Fake Breakout Traps"
                  customProLabel="Liquidity Traps"
                  align="right"
                />
              </div>
              <div className="text-lg font-bold font-mono-tabular text-amber-700 mt-0.5">
                {scanData?.liquidityTrapsCount ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                {isGuestMode ? 'Guest mode · Local session' : 'Cloud synced'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Scan Error Banner */}
      {scanError && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{scanError}</span>
          </div>
          <button
            type="button"
            onClick={onRetryScan}
            className="px-3 py-1 bg-white border border-red-200 rounded-md font-medium hover:bg-red-100 whitespace-nowrap shrink-0"
          >
            Retry Scan
          </button>
        </div>
      )}
    </>
  );
}
