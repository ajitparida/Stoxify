import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import type {
  AnalyzedMutualFund,
  ComputedMfSipBasket,
  MfBasketRebalanceMode,
  MfBasketSimulateSleeveInput,
  MfBasketSleeveConfig,
  MfBasketTemplateId,
  MfMarketRegime,
  MfSearchResult,
  MfSipBasketsResponse,
  SavedSipBasketRecord,
  SavedSipBasketSleeve,
} from '../types/market';
import { apiFetch, readApiError } from '../utils/apiClient';
import {
  computeDynamicTargetForSaved,
  CUSTOM_COLORS,
  downloadCsvFile,
  regimeShortLabel,
  type BasketDriftAlert,
  type CustomDraftRow,
  type DriftAdjustment,
} from './sipBaskets/sipBasketHelpers';
import { SipDriftAlertsPanel } from './sipBaskets/SipDriftAlertsPanel';
import { SipCustomBuilderPanel } from './sipBaskets/SipCustomBuilderPanel';
import { SipBasketPerformancePanel } from './sipBaskets/SipBasketPerformancePanel';
import { SipSavedBasketsTable } from './sipBaskets/SipSavedBasketsTable';
import { SipHorizonCardsGrid } from './sipBaskets/SipHorizonCardsGrid';
import {
  SipBasketConfiguratorPanel,
  type SipRupeeSplitRow,
} from './sipBaskets/SipBasketConfiguratorPanel';

interface MfSipBasketsViewProps {
  savedBaskets: SavedSipBasketRecord[];
  analyzedFunds: AnalyzedMutualFund[];
  isGuestMode: boolean;
  onSaveBasket: (input: {
    id?: string;
    name: string;
    templateId: MfBasketTemplateId;
    investmentMode: 'SIP' | 'LUMPSUM';
    monthlyAmount: number;
    sipDay: number;
    rebalanceMode: MfBasketRebalanceMode;
    status?: 'ACTIVE' | 'PAUSED';
    sleeves: SavedSipBasketSleeve[];
    lastRebalancedRegime: MfMarketRegime;
    lastRebalancedDate: string;
  }) => Promise<void>;
  onUpdateBasket: (
    basketId: string,
    patch: {
      status?: 'ACTIVE' | 'PAUSED';
      sleeves?: SavedSipBasketSleeve[];
      lastRebalancedRegime?: MfMarketRegime;
      lastRebalancedDate?: string;
      monthlyAmount?: number;
      sipDay?: number;
    }
  ) => Promise<void>;
  onDeleteBasket: (basketId: string) => Promise<void>;
  onAddBasketToMutualFunds: (
    items: Array<{
      schemeCode: string;
      schemeName: string;
      fundHouse: string;
      category: string;
      units: number;
      avgNav: number;
      purchaseDate: string;
      isSip: boolean;
      monthlySipAmount: number;
    }>
  ) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function MfSipBasketsView({
  savedBaskets,
  analyzedFunds,
  isGuestMode,
  onSaveBasket,
  onUpdateBasket,
  onDeleteBasket,
  onAddBasketToMutualFunds,
  onNotify,
}: MfSipBasketsViewProps) {
  const [basketsData, setBasketsData] = useState<MfSipBasketsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedTemplateId, setSelectedTemplateId] = useState<MfBasketTemplateId>('long_term');
  const [customOverridesByTemplate, setCustomOverridesByTemplate] = useState<
    Record<string, ComputedMfSipBasket>
  >({});
  const [perfMode, setPerfMode] = useState<'SIP' | 'LUMPSUM'>('SIP');

  // Configure & Start SIP state
  const [investmentMode, setInvestmentMode] = useState<'SIP' | 'LUMPSUM'>('SIP');
  const [monthlyAmount, setMonthlyAmount] = useState<number>(25000);
  const [sipDay, setSipDay] = useState<number>(5);
  const [planNameInput, setPlanNameInput] = useState<string>('');
  const [editingSavedId, setEditingSavedId] = useState<string | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [addingToMf, setAddingToMf] = useState(false);
  const [copiedSplit, setCopiedSplit] = useState(false);
  const [simulatingSwap, setSimulatingSwap] = useState(false);

  // Custom Basket Builder shared state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [customName, setCustomName] = useState('My Custom Multi-Asset SIP');
  const [customRebalanceMode, setCustomRebalanceMode] =
    useState<MfBasketRebalanceMode>('DYNAMIC_MONTHLY');
  const [customRows, setCustomRows] = useState<CustomDraftRow[]>([]);
  const [customSimulated, setCustomSimulated] = useState<ComputedMfSipBasket | null>(null);

  const loadBaskets = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/mf/baskets${forceRefresh ? '?refresh=1' : ''}`);
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Failed to load dynamic mutual fund SIP baskets.'));
      }
      const json = (await res.json()) as MfSipBasketsResponse;
      setBasketsData(json);

      // Initialize Custom Builder draft from default sleeves on first load
      setCustomRows((prev) => {
        if (prev.length > 0) return prev;
        const starterWeights: Record<string, number> = {
          nifty50: 30,
          niftyNext50: 15,
          midcap150: 20,
          smallcap250: 15,
          gold: 10,
          debt: 10,
        };
        return json.defaultSleeves.map((s, idx) => ({
          rowId: `draft_${s.sleeveKey}_${idx}`,
          sleeveKey: s.sleeveKey,
          label: s.label,
          assetClass: s.assetClass,
          schemeCode: s.schemeCode,
          schemeName: s.schemeName,
          weightPct: starterWeights[s.sleeveKey] ?? 0,
          color: s.color,
        }));
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to compute dynamic mutual fund SIP baskets.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadBaskets(false);
  }, [loadBaskets]);

  const activeBasket: ComputedMfSipBasket | null = useMemo(() => {
    if (!basketsData) return null;
    if (selectedTemplateId === 'custom' && customSimulated) {
      return customSimulated;
    }
    if (customOverridesByTemplate[selectedTemplateId]) {
      return customOverridesByTemplate[selectedTemplateId];
    }
    return (
      basketsData.baskets.find((b) => b.templateId === selectedTemplateId) ??
      basketsData.baskets[0] ??
      null
    );
  }, [basketsData, selectedTemplateId, customOverridesByTemplate, customSimulated]);

  // Compute Monthly Rebalance Drift Alerts across all ACTIVE saved baskets
  const driftAlerts: BasketDriftAlert[] = useMemo(() => {
    if (!basketsData || savedBaskets.length === 0) return [];
    const currentRegime = basketsData.marketRegime.regime;

    const mfValueByCode = new Map<string, number>();
    for (const f of analyzedFunds) {
      mfValueByCode.set(
        f.holding.schemeCode,
        (mfValueByCode.get(f.holding.schemeCode) ?? 0) + f.currentValue
      );
    }

    const alerts: BasketDriftAlert[] = [];

    for (const saved of savedBaskets) {
      if (saved.status !== 'ACTIVE') continue;

      const targetSleeves = computeDynamicTargetForSaved(saved, basketsData.baskets, currentRegime);
      const savedByCode = new Map(saved.sleeves.map((s) => [s.schemeCode, s]));
      const targetByCode = new Map(targetSleeves.map((s) => [s.schemeCode, s]));
      const allCodes = Array.from(new Set([...savedByCode.keys(), ...targetByCode.keys()]));

      const matchedMfTotal = allCodes.reduce((sum, code) => sum + (mfValueByCode.get(code) ?? 0), 0);
      const matchedMfCount = allCodes.filter((code) => (mfValueByCode.get(code) ?? 0) > 0).length;
      const compareAgainstPortfolio = matchedMfCount >= 2 && matchedMfTotal > 0;

      const adjustments: DriftAdjustment[] = [];
      let maxDriftPct = 0;

      for (const code of allCodes) {
        const sRow = savedByCode.get(code);
        const tRow = targetByCode.get(code);
        const targetPct = tRow?.targetWeightPct ?? 0;
        const currentPct = compareAgainstPortfolio
          ? Number((((mfValueByCode.get(code) ?? 0) / matchedMfTotal) * 100).toFixed(1))
          : sRow?.targetWeightPct ?? 0;
        const deltaPct = Number((targetPct - currentPct).toFixed(1));
        if (Math.abs(deltaPct) > maxDriftPct) maxDriftPct = Math.abs(deltaPct);
        if (Math.abs(deltaPct) >= 1) {
          adjustments.push({
            schemeCode: code,
            label: tRow?.label || sRow?.label || 'Fund',
            schemeName: tRow?.schemeName || sRow?.schemeName || code,
            currentPct,
            targetPct,
            deltaPct,
            deltaRupees: Math.round((deltaPct / 100) * saved.monthlyAmount),
          });
        }
      }

      const regimeChanged =
        saved.rebalanceMode === 'DYNAMIC_MONTHLY' && saved.lastRebalancedRegime !== currentRegime;

      if (regimeChanged || maxDriftPct >= 3) {
        const reason = regimeChanged
          ? `Market regime shifted from ${regimeShortLabel(saved.lastRebalancedRegime)} to ${regimeShortLabel(currentRegime)}`
          : compareAgainstPortfolio
            ? `Actual Mutual Funds Pro holdings drifted by ${maxDriftPct.toFixed(1)}% from basket target`
            : `Target sleeve allocation shifted by ${maxDriftPct.toFixed(1)}%`;

        alerts.push({
          basket: saved,
          reason,
          maxDriftPct: Number(maxDriftPct.toFixed(1)),
          targetRegime: currentRegime,
          targetSleeves,
          adjustments: adjustments.sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct)),
        });
      }
    }

    return alerts;
  }, [basketsData, savedBaskets, analyzedFunds]);

  const handleSelectHorizonBasket = (tplId: MfBasketTemplateId) => {
    setSelectedTemplateId(tplId);
    setBuilderOpen(false);
    setEditingSavedId(null);
    setPlanNameInput('');
  };

  const handleSwapSleeveFund = async (sleeve: MfBasketSleeveConfig, replacement: MfSearchResult) => {
    if (!activeBasket) return;
    setSimulatingSwap(true);

    try {
      const nextSleeves: MfBasketSimulateSleeveInput[] = activeBasket.sleeves.map((s) => ({
        sleeveKey: s.sleeveKey,
        label: s.label,
        assetClass: s.assetClass,
        schemeCode:
          s.sleeveKey === sleeve.sleeveKey && s.schemeCode === sleeve.schemeCode
            ? replacement.schemeCode
            : s.schemeCode,
        schemeName:
          s.sleeveKey === sleeve.sleeveKey && s.schemeCode === sleeve.schemeCode
            ? replacement.schemeName
            : s.schemeName,
        weightPct: s.weightPct,
        color: s.color,
      }));

      const res = await apiFetch('/api/mf/baskets/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: activeBasket.name,
          templateId: activeBasket.templateId,
          rebalanceMode: activeBasket.rebalanceMode,
          sleeves: nextSleeves,
        }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Could not simulate swapped mutual fund.'));
      }
      const data = (await res.json()) as { basket: ComputedMfSipBasket };
      if (activeBasket.templateId === 'custom') {
        setCustomSimulated(data.basket);
      } else {
        setCustomOverridesByTemplate((prev) => ({
          ...prev,
          [activeBasket.templateId]: data.basket,
        }));
      }
      onNotify(`Swapped ${sleeve.label} to ${replacement.schemeName} and recalculated XIRR.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Fund swap simulation failed.', 'error');
    } finally {
      setSimulatingSwap(false);
    }
  };

  const rupeeSplits: SipRupeeSplitRow[] = useMemo(() => {
    if (!activeBasket) return [];
    const activeSleeves = activeBasket.sleeves.filter((s) => s.weightPct > 0);
    const totalPct = activeSleeves.reduce((sum, s) => sum + s.weightPct, 0) || 100;
    const amt = Math.max(500, Number(monthlyAmount) || 0);
    return activeSleeves.map((s) => {
      const rupeeAmount = Math.round((s.weightPct / totalPct) * amt);
      const estUnits = s.latestNav > 0 ? Number((rupeeAmount / s.latestNav).toFixed(4)) : 0;
      return {
        ...s,
        rupeeAmount,
        estUnits,
      };
    });
  }, [activeBasket, monthlyAmount]);

  const handleSaveActivePlan = async () => {
    if (!activeBasket || !basketsData) return;
    if (monthlyAmount < 500) {
      onNotify('Minimum SIP / Lumpsum amount is ₹500.', 'error');
      return;
    }
    setSavingPlan(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const savedSleeves: SavedSipBasketSleeve[] = activeBasket.sleeves
        .filter((s) => s.weightPct > 0)
        .map((s) => ({
          sleeveKey: s.sleeveKey,
          label: s.label,
          assetClass: s.assetClass,
          schemeCode: s.schemeCode,
          schemeName: s.schemeName,
          targetWeightPct: s.weightPct,
          color: s.color,
        }));

      await onSaveBasket({
        id: editingSavedId ?? undefined,
        name: planNameInput.trim() || activeBasket.name,
        templateId: activeBasket.templateId,
        investmentMode,
        monthlyAmount: Math.round(monthlyAmount),
        sipDay,
        rebalanceMode: activeBasket.rebalanceMode,
        status: 'ACTIVE',
        sleeves: savedSleeves,
        lastRebalancedRegime: basketsData.marketRegime.regime,
        lastRebalancedDate: today,
      });
      setEditingSavedId(null);
    } finally {
      setSavingPlan(false);
    }
  };

  const handleAddToMutualFundsPro = async () => {
    if (rupeeSplits.length === 0) return;
    const validRows = rupeeSplits.filter((r) => r.latestNav > 0 && r.estUnits > 0);
    if (validRows.length === 0) {
      onNotify('Live AMFI NAVs are still loading for these schemes.', 'error');
      return;
    }
    setAddingToMf(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await onAddBasketToMutualFunds(
        validRows.map((r) => ({
          schemeCode: r.schemeCode,
          schemeName: r.schemeName,
          fundHouse: r.fundHouse,
          category: r.category,
          units: r.estUnits,
          avgNav: r.latestNav,
          purchaseDate: today,
          isSip: investmentMode === 'SIP',
          monthlySipAmount: investmentMode === 'SIP' ? r.rupeeAmount : 0,
        }))
      );
    } finally {
      setAddingToMf(false);
    }
  };

  const handleDownloadBrokerCsv = () => {
    if (!activeBasket || rupeeSplits.length === 0) return;
    downloadCsvFile(
      `stoxify-${activeBasket.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-sip-split.csv`,
      [
        'Asset Sleeve',
        'Asset Class',
        'AMFI Scheme Code',
        'Direct Plan Scheme Name',
        'Target Weight (%)',
        investmentMode === 'SIP' ? 'Monthly SIP (INR)' : 'Lumpsum Order (INR)',
        'Live AMFI NAV (INR)',
        'Est. Units',
        'SIP Day',
      ],
      rupeeSplits.map((r) => [
        r.label,
        r.assetClass,
        r.schemeCode,
        r.schemeName,
        r.weightPct,
        r.rupeeAmount,
        r.latestNav,
        r.estUnits,
        investmentMode === 'SIP' ? sipDay : 'One-Time',
      ])
    );
    onNotify('Downloaded Zerodha Coin / broker execution CSV checklist.');
  };

  const handleCopySplitChecklist = async () => {
    if (!activeBasket || rupeeSplits.length === 0) return;
    const header = `${activeBasket.name} (${investmentMode === 'SIP' ? `Monthly SIP ₹${monthlyAmount.toLocaleString('en-IN')} · Day ${sipDay}` : `Lumpsum ₹${monthlyAmount.toLocaleString('en-IN')}`})`;
    const lines = rupeeSplits.map(
      (r) =>
        `• ${r.label} (${r.weightPct}%): ₹${r.rupeeAmount.toLocaleString('en-IN')} → ${r.schemeName} [AMFI ${r.schemeCode}]`
    );
    try {
      await navigator.clipboard.writeText([header, ...lines].join('\n'));
      setCopiedSplit(true);
      setTimeout(() => setCopiedSplit(false), 2000);
      onNotify('Copied SIP execution checklist to clipboard.');
    } catch {
      onNotify('Unable to copy to clipboard in this browser.', 'error');
    }
  };

  const handleLoadSavedBasketIntoEditor = (saved: SavedSipBasketRecord) => {
    setEditingSavedId(saved.id);
    setPlanNameInput(saved.name);
    setInvestmentMode(saved.investmentMode);
    setMonthlyAmount(saved.monthlyAmount);
    setSipDay(saved.sipDay);

    if (saved.templateId !== 'custom') {
      setSelectedTemplateId(saved.templateId);
      setBuilderOpen(false);
    } else {
      setCustomName(saved.name);
      setCustomRebalanceMode(saved.rebalanceMode);
      setCustomRows(
        saved.sleeves.map((s, idx) => ({
          rowId: `saved_${s.schemeCode}_${idx}`,
          sleeveKey: s.sleeveKey,
          label: s.label,
          assetClass: s.assetClass,
          schemeCode: s.schemeCode,
          schemeName: s.schemeName,
          weightPct: s.targetWeightPct,
          color: s.color || CUSTOM_COLORS[idx % CUSTOM_COLORS.length],
        }))
      );
      setSelectedTemplateId('custom');
      setBuilderOpen(true);
    }
    onNotify(`Loaded "${saved.name}" into configurator.`);
  };

  const handleMarkAlertRebalanced = async (alert: BasketDriftAlert) => {
    const today = new Date().toISOString().slice(0, 10);
    await onUpdateBasket(alert.basket.id, {
      sleeves: alert.targetSleeves,
      lastRebalancedRegime: alert.targetRegime,
      lastRebalancedDate: today,
    });
    onNotify(
      `Synced "${alert.basket.name}" to current ${regimeShortLabel(alert.targetRegime)} weights.`
    );
  };

  const handleExportAlertCsv = (alert: BasketDriftAlert) => {
    downloadCsvFile(
      `stoxify-rebalance-${alert.basket.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`,
      [
        'Asset Sleeve',
        'AMFI Scheme Code',
        'Scheme Name',
        'Current Weight (%)',
        'Target Weight (%)',
        'Shift (%)',
        'Monthly SIP Adjustment (INR)',
      ],
      alert.adjustments.map((a) => [
        a.label,
        a.schemeCode,
        a.schemeName,
        a.currentPct,
        a.targetPct,
        a.deltaPct,
        a.deltaRupees,
      ])
    );
    onNotify('Downloaded monthly rebalance checklist CSV.');
  };

  const totalActiveMonthlySip = useMemo(
    () =>
      savedBaskets
        .filter((b) => b.status === 'ACTIVE' && b.investmentMode === 'SIP')
        .reduce((sum, b) => sum + b.monthlyAmount, 0),
    [savedBaskets]
  );

  if (loading && !basketsData) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center justify-center gap-3 text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
          <div className="text-sm font-medium text-slate-900">
            Computing 5-year live AMFI NAV SIP XIRR &amp; monthly regime allocations...
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((k) => (
            <div
              key={k}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 animate-pulse"
            >
              <div className="h-4 w-32 bg-slate-200 rounded" />
              <div className="h-7 w-40 bg-slate-200 rounded" />
              <div className="h-3 w-full bg-slate-100 rounded" />
              <div className="h-3 w-5/6 bg-slate-100 rounded" />
              <div className="h-3 w-full bg-slate-200 rounded mt-4" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error && !basketsData) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Unable to load Dynamic SIP Baskets
            </h3>
            <p className="text-xs text-slate-600 mt-1">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadBaskets(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Retry Live Fetch
        </button>
      </div>
    );
  }

  if (!basketsData) return null;

  const { marketRegime, baskets } = basketsData;

  return (
    <div className="space-y-6">
      <SipHorizonCardsGrid
        marketRegime={marketRegime}
        baskets={baskets}
        activeTemplateId={activeBasket?.templateId ?? null}
        perfMode={perfMode}
        builderOpen={builderOpen}
        refreshing={refreshing}
        onRefresh={() => void loadBaskets(true)}
        onToggleBuilder={() => setBuilderOpen((prev) => !prev)}
        onSelectHorizonBasket={handleSelectHorizonBasket}
      >
        {/* Monthly Rebalance Drift Alerts */}
        <SipDriftAlertsPanel
          driftAlerts={driftAlerts}
          onExportAlertCsv={handleExportAlertCsv}
          onMarkAlertRebalanced={handleMarkAlertRebalanced}
        />
      </SipHorizonCardsGrid>

      {/* Custom Basket Builder Panel */}
      {builderOpen && (
        <SipCustomBuilderPanel
          customName={customName}
          onChangeCustomName={setCustomName}
          customRebalanceMode={customRebalanceMode}
          onChangeCustomRebalanceMode={setCustomRebalanceMode}
          customRows={customRows}
          onChangeCustomRows={setCustomRows}
          onSimulated={(basket) => {
            setCustomSimulated(basket);
            setSelectedTemplateId('custom');
            setPlanNameInput(basket.name);
            setBuilderOpen(false);
          }}
          onClose={() => setBuilderOpen(false)}
          onNotify={onNotify}
        />
      )}

      {/* Selected Basket Detail Workspace */}
      {activeBasket && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 7 Columns: Past Performance (SIP | Lumpsum) + Growth Chart + Regime Matrix */}
          <SipBasketPerformancePanel
            activeBasket={activeBasket}
            currentRegime={marketRegime.regime}
            perfMode={perfMode}
            onChangePerfMode={setPerfMode}
          />

          {/* Right 5 Columns: How Your Money Will Be Invested + Configure & Start SIP */}
          <SipBasketConfiguratorPanel
            activeBasket={activeBasket}
            rupeeSplits={rupeeSplits}
            investmentMode={investmentMode}
            onChangeInvestmentMode={setInvestmentMode}
            monthlyAmount={monthlyAmount}
            onChangeMonthlyAmount={setMonthlyAmount}
            sipDay={sipDay}
            onChangeSipDay={setSipDay}
            planNameInput={planNameInput}
            onChangePlanNameInput={setPlanNameInput}
            editingSavedId={editingSavedId}
            isGuestMode={isGuestMode}
            savingPlan={savingPlan}
            addingToMf={addingToMf}
            copiedSplit={copiedSplit}
            simulatingSwap={simulatingSwap}
            onSwapSleeveFund={handleSwapSleeveFund}
            onSaveActivePlan={handleSaveActivePlan}
            onAddToMutualFundsPro={handleAddToMutualFundsPro}
            onDownloadBrokerCsv={handleDownloadBrokerCsv}
            onCopySplitChecklist={handleCopySplitChecklist}
          />
        </div>
      )}

      {/* Saved SIP Basket Plans Section */}
      <SipSavedBasketsTable
        savedBaskets={savedBaskets}
        totalActiveMonthlySip={totalActiveMonthlySip}
        driftAlerts={driftAlerts}
        onEditSavedBasket={handleLoadSavedBasketIntoEditor}
        onToggleStatus={async (basketId, nextStatus) => {
          await onUpdateBasket(basketId, { status: nextStatus });
        }}
        onDeleteBasket={onDeleteBasket}
      />
    </div>
  );
}
