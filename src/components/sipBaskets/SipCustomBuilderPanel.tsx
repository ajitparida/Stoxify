import { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Search, Trash2 } from 'lucide-react';
import type {
  ComputedMfSipBasket,
  MfBasketRebalanceMode,
  MfSearchResult,
} from '../../types/market';
import { apiFetch, readApiError } from '../../utils/apiClient';
import { CUSTOM_COLORS, type CustomDraftRow } from './sipBasketHelpers';

interface SipCustomBuilderPanelProps {
  customName: string;
  onChangeCustomName: (name: string) => void;
  customRebalanceMode: MfBasketRebalanceMode;
  onChangeCustomRebalanceMode: (mode: MfBasketRebalanceMode) => void;
  customRows: CustomDraftRow[];
  onChangeCustomRows: (updater: (prev: CustomDraftRow[]) => CustomDraftRow[]) => void;
  onSimulated: (basket: ComputedMfSipBasket) => void;
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function SipCustomBuilderPanel({
  customName,
  onChangeCustomName,
  customRebalanceMode,
  onChangeCustomRebalanceMode,
  customRows,
  onChangeCustomRows,
  onSimulated,
  onClose,
  onNotify,
}: SipCustomBuilderPanelProps) {
  const [customAddQuery, setCustomAddQuery] = useState('');
  const [customAddResults, setCustomAddResults] = useState<MfSearchResult[]>([]);
  const [customAddSearching, setCustomAddSearching] = useState(false);
  const [simulatingCustom, setSimulatingCustom] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  useEffect(() => {
    const q = customAddQuery.trim();
    if (q.length < 2) {
      setCustomAddResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setCustomAddSearching(true);
      try {
        const res = await apiFetch(`/api/mf/search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = (await res.json()) as { results?: MfSearchResult[] };
          const list = (data.results ?? []).filter((r) => r.optionType === 'Growth');
          setCustomAddResults(list.slice(0, 8));
        }
      } catch {
        setCustomAddResults([]);
      } finally {
        setCustomAddSearching(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [customAddQuery]);

  const customTotalWeight = useMemo(
    () => Number(customRows.reduce((sum, r) => sum + (Number(r.weightPct) || 0), 0).toFixed(1)),
    [customRows]
  );

  const handleAutoNormalizeCustom = () => {
    const positive = customRows.filter((r) => r.weightPct > 0);
    if (positive.length === 0) return;
    const sum = positive.reduce((s, r) => s + r.weightPct, 0);
    let running = 0;
    const lastPositiveId = positive[positive.length - 1].rowId;
    onChangeCustomRows((prev) =>
      prev.map((r) => {
        if (r.weightPct <= 0) return { ...r, weightPct: 0 };
        if (r.rowId === lastPositiveId) {
          return { ...r, weightPct: Number(Math.max(0, 100 - running).toFixed(1)) };
        }
        const scaled = Math.round((r.weightPct / sum) * 1000) / 10;
        running += scaled;
        return { ...r, weightPct: scaled };
      })
    );
  };

  const handleAddCustomFundRow = (result: MfSearchResult) => {
    if (customRows.length >= 8) {
      onNotify('Maximum 8 funds allowed per custom basket.', 'error');
      return;
    }
    if (customRows.some((r) => r.schemeCode === result.schemeCode)) {
      onNotify('That AMFI scheme is already in your custom basket.', 'error');
      return;
    }
    const lower = result.schemeName.toLowerCase();
    const assetClass: 'Equity' | 'Gold' | 'Debt' =
      lower.includes('gold') || lower.includes('silver')
        ? 'Gold'
        : lower.includes('debt') ||
            lower.includes('bond') ||
            lower.includes('liquid') ||
            lower.includes('gilt') ||
            lower.includes('short')
          ? 'Debt'
          : 'Equity';
    onChangeCustomRows((prev) => [
      ...prev,
      {
        rowId: `custom_${result.schemeCode}_${Date.now()}`,
        sleeveKey: 'custom',
        label: result.schemeName.split('-')[0].trim().slice(0, 28) || 'Custom Fund',
        assetClass,
        schemeCode: result.schemeCode,
        schemeName: result.schemeName,
        weightPct: 10,
        color: CUSTOM_COLORS[prev.length % CUSTOM_COLORS.length],
      },
    ]);
    setCustomAddQuery('');
    setCustomAddResults([]);
  };

  const handleSimulateCustomBasket = async () => {
    const activeRows = customRows.filter((r) => r.weightPct > 0);
    if (activeRows.length === 0) {
      setCustomError('Assign a positive weight to at least one mutual fund sleeve.');
      return;
    }
    if (Math.abs(customTotalWeight - 100) > 0.5) {
      setCustomError(
        `Weights currently total ${customTotalWeight}%. Click "Auto-Balance to 100%" first.`
      );
      return;
    }

    setSimulatingCustom(true);
    setCustomError(null);
    try {
      const res = await apiFetch('/api/mf/baskets/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: customName.trim() || 'Custom Multi-Asset SIP',
          templateId: 'custom',
          rebalanceMode: customRebalanceMode,
          sleeves: activeRows.map((r) => ({
            sleeveKey: r.sleeveKey,
            label: r.label,
            assetClass: r.assetClass,
            schemeCode: r.schemeCode,
            schemeName: r.schemeName,
            weightPct: r.weightPct,
            color: r.color,
          })),
        }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Custom basket simulation failed.'));
      }
      const data = (await res.json()) as { basket: ComputedMfSipBasket };
      onSimulated(data.basket);
      onNotify(`Backtested "${data.basket.name}" against live AMFI NAV histories.`);
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : 'Unable to simulate custom basket.');
    } finally {
      setSimulatingCustom(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h3 className="text-base font-bold text-slate-900">Custom Mutual Fund Basket Builder</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Assign exact allocation percentages across Indian Direct index, gold, debt, or any AMFI
            fund and backtest 5-year SIP XIRR &amp; Lumpsum returns.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-xs font-mono-tabular font-semibold ${
              Math.abs(customTotalWeight - 100) <= 0.5 ? 'text-green-700' : 'text-amber-700'
            }`}
          >
            Total: {customTotalWeight}%
          </span>
          <button
            type="button"
            onClick={handleAutoNormalizeCustom}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
          >
            Auto-Balance to 100%
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">Basket Name</label>
          <input
            type="text"
            value={customName}
            onChange={(e) => onChangeCustomName(e.target.value)}
            maxLength={100}
            placeholder="e.g., Aggressive Core-Satellite SIP"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Rebalancing Mode
          </label>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => onChangeCustomRebalanceMode('DYNAMIC_MONTHLY')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                customRebalanceMode === 'DYNAMIC_MONTHLY'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dynamic Monthly Regime
            </button>
            <button
              type="button"
              onClick={() => onChangeCustomRebalanceMode('STATIC')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                customRebalanceMode === 'STATIC'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Static Fixed Weights
            </button>
          </div>
        </div>
      </div>

      {/* Custom Allocation Rows */}
      <div className="border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <th className="py-2.5 px-3">Sleeve &amp; Direct AMFI Fund</th>
              <th className="py-2.5 px-3">Asset Class</th>
              <th className="py-2.5 px-3 w-56">Target Weight (%)</th>
              <th className="py-2.5 px-3 text-right">Remove</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {customRows.map((row) => (
              <tr key={row.rowId} className="hover:bg-slate-50/70">
                <td className="py-2.5 px-3">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: row.color }}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{row.label}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-md">
                        {row.schemeName} · AMFI {row.schemeCode}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{row.assetClass}</td>
                <td className="py-2.5 px-3">
                  <div className="flex items-center gap-2.5">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={row.weightPct}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onChangeCustomRows((prev) =>
                          prev.map((r) => (r.rowId === row.rowId ? { ...r, weightPct: val } : r))
                        );
                      }}
                      className="w-28 accent-blue-700"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={row.weightPct}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                        onChangeCustomRows((prev) =>
                          prev.map((r) => (r.rowId === row.rowId ? { ...r, weightPct: val } : r))
                        );
                      }}
                      className="w-16 px-2 py-1 text-right font-mono-tabular border border-slate-200 rounded bg-white"
                    />
                    <span className="text-slate-400 font-mono-tabular">%</span>
                  </div>
                </td>
                <td className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeCustomRows((prev) =>
                        prev.length > 1 ? prev.filter((r) => r.rowId !== row.rowId) : prev
                      )
                    }
                    disabled={customRows.length <= 1}
                    className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                    aria-label="Remove sleeve"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Search & Add Additional AMFI Direct Fund */}
      <div className="space-y-2">
        <label className="block text-xs font-medium text-slate-700">
          Add Any AMFI Direct Mutual Fund (up to 8 funds)
        </label>
        <div className="relative max-w-xl">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={customAddQuery}
            onChange={(e) => setCustomAddQuery(e.target.value)}
            placeholder="Search AMFI funds (e.g., Parag Parikh Flexi Cap, Nippon Small Cap, HDFC Gold)..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          {customAddSearching && (
            <Loader2 className="w-3.5 h-3.5 text-blue-700 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
          )}
        </div>
        {customAddResults.length > 0 && (
          <div className="max-w-xl border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white max-h-48 overflow-y-auto">
            {customAddResults.map((res) => (
              <button
                key={res.schemeCode}
                type="button"
                onClick={() => handleAddCustomFundRow(res)}
                className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 truncate">{res.schemeName}</div>
                  <div className="text-[11px] text-slate-500 font-mono-tabular">
                    AMFI {res.schemeCode} · {res.planType} · {res.optionType}
                  </div>
                </div>
                <Plus className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>

      {customError && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-800">
          {customError}
        </div>
      )}

      <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void handleSimulateCustomBasket()}
          disabled={simulatingCustom}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {simulatingCustom && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {simulatingCustom ? 'Backtesting AMFI NAVs...' : 'Simulate Historical XIRR & Preview'}
        </button>
      </div>
    </div>
  );
}
