import { useEffect, useState } from 'react';
import {
  BookmarkCheck,
  Calendar,
  Check,
  ClipboardCopy,
  FileSpreadsheet,
  Loader2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type {
  ComputedMfSipBasket,
  MfBasketSleeveConfig,
  MfSearchResult,
} from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';
import { apiFetch } from '../../utils/apiClient';
import { QUICK_AMOUNTS } from './sipBasketHelpers';

export interface SipRupeeSplitRow extends MfBasketSleeveConfig {
  rupeeAmount: number;
  estUnits: number;
}

interface SipBasketConfiguratorPanelProps {
  activeBasket: ComputedMfSipBasket;
  rupeeSplits: SipRupeeSplitRow[];
  investmentMode: 'SIP' | 'LUMPSUM';
  onChangeInvestmentMode: (mode: 'SIP' | 'LUMPSUM') => void;
  monthlyAmount: number;
  onChangeMonthlyAmount: (amount: number) => void;
  sipDay: number;
  onChangeSipDay: (day: number) => void;
  planNameInput: string;
  onChangePlanNameInput: (name: string) => void;
  editingSavedId: string | null;
  isGuestMode: boolean;
  savingPlan: boolean;
  addingToMf: boolean;
  copiedSplit: boolean;
  simulatingSwap: boolean;
  onSwapSleeveFund: (sleeve: MfBasketSleeveConfig, replacement: MfSearchResult) => Promise<void>;
  onSaveActivePlan: () => Promise<void>;
  onAddToMutualFundsPro: () => Promise<void>;
  onDownloadBrokerCsv: () => void;
  onCopySplitChecklist: () => Promise<void>;
}

export function SipBasketConfiguratorPanel({
  activeBasket,
  rupeeSplits,
  investmentMode,
  onChangeInvestmentMode,
  monthlyAmount,
  onChangeMonthlyAmount,
  sipDay,
  onChangeSipDay,
  planNameInput,
  onChangePlanNameInput,
  editingSavedId,
  isGuestMode,
  savingPlan,
  addingToMf,
  copiedSplit,
  simulatingSwap,
  onSwapSleeveFund,
  onSaveActivePlan,
  onAddToMutualFundsPro,
  onDownloadBrokerCsv,
  onCopySplitChecklist,
}: SipBasketConfiguratorPanelProps) {
  const [swappingSleeveKey, setSwappingSleeveKey] = useState<string | null>(null);
  const [swapQuery, setSwapQuery] = useState('');
  const [swapResults, setSwapResults] = useState<MfSearchResult[]>([]);
  const [swapSearching, setSwapSearching] = useState(false);

  // Close swapper if user switches basket template
  useEffect(() => {
    setSwappingSleeveKey(null);
    setSwapQuery('');
    setSwapResults([]);
  }, [activeBasket.id]);

  // Debounced live AMFI search for sleeve fund swapper
  useEffect(() => {
    if (!swappingSleeveKey) return;
    const q = swapQuery.trim();
    if (q.length < 2) {
      setSwapResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSwapSearching(true);
      try {
        const res = await apiFetch(`/api/mf/search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = (await res.json()) as { results?: MfSearchResult[] };
          const list = (data.results ?? []).filter((r) => r.optionType === 'Growth');
          setSwapResults(list.slice(0, 10));
        }
      } catch {
        setSwapResults([]);
      } finally {
        setSwapSearching(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [swapQuery, swappingSleeveKey]);

  const handleSelectReplacement = async (
    sleeve: MfBasketSleeveConfig,
    replacement: MfSearchResult
  ) => {
    setSwappingSleeveKey(null);
    setSwapQuery('');
    setSwapResults([]);
    await onSwapSleeveFund(sleeve, replacement);
  };

  return (
    <div className="xl:col-span-5 space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">How Your Money Will Be Invested</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeBasket.rebalanceMode === 'DYNAMIC_MONTHLY'
                ? 'Asset allocation rebalanced monthly based on live Nifty 500 market regime'
                : 'Fixed custom percentages rebalanced monthly back to target'}
            </p>
          </div>
          {simulatingSwap && (
            <span className="inline-flex items-center gap-1 text-xs text-blue-700 whitespace-nowrap">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Updating...
            </span>
          )}
        </div>

        {/* Stacked Horizontal Allocation Bar */}
        <div className="space-y-2.5">
          <div className="flex h-4 w-full overflow-hidden rounded-lg bg-slate-100">
            {activeBasket.sleeves
              .filter((s) => s.weightPct > 0)
              .map((s) => (
                <div
                  key={`${s.sleeveKey}_${s.schemeCode}`}
                  style={{ width: `${s.weightPct}%`, backgroundColor: s.color }}
                  title={`${s.label}: ${s.weightPct}%`}
                />
              ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-700">
            {activeBasket.sleeves
              .filter((s) => s.weightPct > 0)
              .map((s) => (
                <span
                  key={`${s.sleeveKey}_${s.schemeCode}`}
                  className="inline-flex items-center gap-1.5"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  <span>{s.label}</span>
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {s.weightPct}%
                  </span>
                </span>
              ))}
          </div>
        </div>

        {/* Configure SIP Amount / Mode / SIP Day */}
        <div className="space-y-3 pt-4 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">
              Configure &amp; Start Investment
            </span>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => onChangeInvestmentMode('SIP')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                  investmentMode === 'SIP'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600'
                }`}
              >
                Monthly SIP
              </button>
              <button
                type="button"
                onClick={() => onChangeInvestmentMode('LUMPSUM')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                  investmentMode === 'LUMPSUM'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600'
                }`}
              >
                Lumpsum
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                {investmentMode === 'SIP' ? 'Monthly SIP Amount (₹)' : 'Lumpsum Amount (₹)'}
              </label>
              <input
                type="number"
                min={500}
                step={500}
                value={monthlyAmount}
                onChange={(e) => onChangeMonthlyAmount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm font-mono-tabular font-semibold border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            {investmentMode === 'SIP' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">SIP Day</label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <select
                    value={sipDay}
                    onChange={(e) => onChangeSipDay(Number(e.target.value))}
                    className="w-full pl-8 pr-2 py-2 text-sm font-mono-tabular border border-slate-200 rounded-lg bg-white"
                  >
                    {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
                      <option key={day} value={day}>
                        {day}th
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_AMOUNTS.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => onChangeMonthlyAmount(amt)}
                className={`px-2.5 py-1 text-xs font-mono-tabular rounded-md border transition-colors ${
                  monthlyAmount === amt
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                ₹{(amt / 1000).toFixed(0)}K
              </button>
            ))}
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Plan Label (optional)
            </label>
            <input
              type="text"
              value={planNameInput}
              onChange={(e) => onChangePlanNameInput(e.target.value)}
              placeholder={activeBasket.name}
              maxLength={100}
              className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>
        </div>

        {/* Sleeve-by-Sleeve Rupee Split + Inline AMFI Fund Swapper */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Direct AMFI Fund Split</span>
            <span>
              {investmentMode === 'SIP' ? 'Monthly Order' : 'Lumpsum Order'} · Live NAV
            </span>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {rupeeSplits.map((row) => {
              const isSwapping = swappingSleeveKey === `${row.sleeveKey}_${row.schemeCode}`;
              return (
                <div key={`${row.sleeveKey}_${row.schemeCode}`} className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        <span className="font-semibold text-slate-900">{row.label}</span>
                        <span className="font-mono-tabular text-slate-500">· {row.weightPct}%</span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                        {row.schemeName}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono-tabular mt-1">
                        <span>NAV ₹{row.latestNav.toFixed(2)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Est. {row.estUnits.toFixed(2)} units</span>
                        {row.return3Y !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>3Y {formatPercent(row.return3Y)}</span>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (isSwapping) {
                              setSwappingSleeveKey(null);
                            } else {
                              setSwappingSleeveKey(`${row.sleeveKey}_${row.schemeCode}`);
                              setSwapQuery('');
                              setSwapResults([]);
                            }
                          }}
                          className="text-blue-700 font-sans font-medium hover:underline ml-1"
                        >
                          {isSwapping ? 'Close' : 'Swap Fund'}
                        </button>
                      </div>
                    </div>

                    <div className="text-right font-mono-tabular shrink-0">
                      <div className="text-sm font-bold text-slate-900">
                        {formatINR(row.rupeeAmount)}
                      </div>
                      <div className="text-[11px] text-slate-500">TER {row.estTer.toFixed(2)}%</div>
                    </div>
                  </div>

                  {isSwapping && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={swapQuery}
                          onChange={(e) => setSwapQuery(e.target.value)}
                          placeholder={`Search Direct replacement for ${row.label}...`}
                          autoFocus
                          className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => setSwappingSleeveKey(null)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                          aria-label="Close swap search"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {swapSearching && (
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <Loader2 className="w-3 h-3 animate-spin" /> Searching AMFI...
                        </div>
                      )}
                      {swapResults.length > 0 && (
                        <div className="divide-y divide-slate-200/70 max-h-40 overflow-y-auto bg-white border border-slate-200 rounded">
                          {swapResults.map((cand) => (
                            <button
                              key={cand.schemeCode}
                              type="button"
                              onClick={() => void handleSelectReplacement(row, cand)}
                              className="w-full text-left px-2.5 py-1.5 text-[11px] hover:bg-blue-50 flex items-center justify-between gap-2"
                            >
                              <span className="text-slate-900 truncate">{cand.schemeName}</span>
                              <span className="font-mono-tabular text-slate-500 shrink-0">
                                {cand.planType}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Action Buttons (All 4 Confirmed Start-SIP Actions) */}
        <div className="space-y-2.5 pt-2">
          <button
            type="button"
            onClick={() => void onSaveActivePlan()}
            disabled={savingPlan || rupeeSplits.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
          >
            {savingPlan ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <BookmarkCheck className="w-4 h-4" />
            )}
            {editingSavedId
              ? 'Update Saved SIP Plan'
              : isGuestMode
                ? 'Save SIP Plan to Session'
                : 'Save Active SIP Plan to Cloud'}
          </button>

          <button
            type="button"
            onClick={() => void onAddToMutualFundsPro()}
            disabled={addingToMf || rupeeSplits.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 disabled:opacity-50 whitespace-nowrap"
          >
            {addingToMf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            Add {rupeeSplits.length} Basket Funds to Mutual Funds Pro
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onDownloadBrokerCsv}
              disabled={rupeeSplits.length === 0}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Broker CSV
            </button>
            <button
              type="button"
              onClick={() => void onCopySplitChecklist()}
              disabled={rupeeSplits.length === 0}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              {copiedSplit ? (
                <Check className="w-3.5 h-3.5 text-green-700" />
              ) : (
                <ClipboardCopy className="w-3.5 h-3.5" />
              )}
              {copiedSplit ? 'Copied Split' : 'Copy Split'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
