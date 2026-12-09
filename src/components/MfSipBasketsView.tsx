import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileSpreadsheet,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AnalyzedMutualFund,
  ComputedMfSipBasket,
  MfBasketRebalanceMode,
  MfBasketSimulateSleeveInput,
  MfBasketSleeveConfig,
  MfBasketSleeveKey,
  MfBasketTemplateId,
  MfMarketRegime,
  MfSearchResult,
  MfSipBasketsResponse,
  SavedSipBasketRecord,
  SavedSipBasketSleeve,
} from '../types/market';
import { formatINR, formatPercent } from '../utils/portfolioAnalytics';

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

interface CustomDraftRow {
  rowId: string;
  sleeveKey: MfBasketSleeveKey;
  label: string;
  assetClass: 'Equity' | 'Gold' | 'Debt';
  schemeCode: string;
  schemeName: string;
  weightPct: number;
  color: string;
}

interface DriftAdjustment {
  schemeCode: string;
  label: string;
  schemeName: string;
  currentPct: number;
  targetPct: number;
  deltaPct: number;
  deltaRupees: number;
}

interface BasketDriftAlert {
  basket: SavedSipBasketRecord;
  reason: string;
  maxDriftPct: number;
  targetRegime: MfMarketRegime;
  targetSleeves: SavedSipBasketSleeve[];
  adjustments: DriftAdjustment[];
}

const QUICK_AMOUNTS = [10000, 25000, 50000, 100000];
const CUSTOM_COLORS = ['#059669', '#0d9488', '#0284c7', '#4f46e5', '#d97706', '#64748b', '#7c3aed', '#0891b2'];

function regimeToneClass(regime: MfMarketRegime): string {
  if (regime === 'BULL') return 'text-green-700';
  if (regime === 'SIDEWAYS') return 'text-amber-700';
  return 'text-red-700';
}

function regimeShortLabel(regime: MfMarketRegime): string {
  if (regime === 'BULL') return 'Bullish Uptrend';
  if (regime === 'SIDEWAYS') return 'Sideways Multi-Asset';
  return 'Defensive Downside Control';
}

function formatChartMonth(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (val: string | number) => {
    const s = String(val);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function computeDynamicTargetForSaved(
  saved: SavedSipBasketRecord,
  liveBaskets: ComputedMfSipBasket[],
  currentRegime: MfMarketRegime
): SavedSipBasketSleeve[] {
  if (saved.rebalanceMode === 'STATIC') {
    return saved.sleeves;
  }

  // If saved basket matches one of the 3 horizon templates, apply that template's live regime weights while preserving any swapped funds!
  const matchedLive = liveBaskets.find((b) => b.templateId === saved.templateId);
  if (matchedLive && saved.templateId !== 'custom') {
    const savedByKey = new Map(saved.sleeves.map((s) => [s.sleeveKey, s]));
    return matchedLive.sleeves
      .filter((s) => s.weightPct > 0)
      .map((liveSleeve) => {
        const prev = savedByKey.get(liveSleeve.sleeveKey);
        return {
          sleeveKey: liveSleeve.sleeveKey,
          label: liveSleeve.label,
          assetClass: liveSleeve.assetClass,
          schemeCode: prev?.schemeCode || liveSleeve.schemeCode,
          schemeName: prev?.schemeName || liveSleeve.schemeName,
          targetWeightPct: liveSleeve.weightPct,
          color: liveSleeve.color,
        };
      });
  }

  // Custom basket with DYNAMIC_MONTHLY: shift equity modestly into Gold/Debt if regime changed from lastRebalancedRegime
  if (saved.lastRebalancedRegime === currentRegime) {
    return saved.sleeves;
  }
  const eqSleeves = saved.sleeves.filter((s) => s.assetClass === 'Equity');
  const defSleeves = saved.sleeves.filter((s) => s.assetClass !== 'Equity');
  if (eqSleeves.length === 0 || defSleeves.length === 0) return saved.sleeves;

  const trimMap: Record<MfMarketRegime, number> = { BULL: 0, SIDEWAYS: 0.15, DEFENSIVE: 0.3 };
  const prevTrim = trimMap[saved.lastRebalancedRegime] ?? 0;
  const nextTrim = trimMap[currentRegime] ?? 0;
  const eqSum = eqSleeves.reduce((s, x) => s + x.targetWeightPct, 0);
  const defSum = defSleeves.reduce((s, x) => s + x.targetWeightPct, 0);
  if (eqSum <= 0) return saved.sleeves;

  const baseEqTotal = eqSum / Math.max(0.4, 1 - prevTrim);
  const targetEqTotal = Math.min(95, Math.max(20, baseEqTotal * (1 - nextTrim)));
  const targetDefTotal = Math.max(5, 100 - targetEqTotal);

  return saved.sleeves.map((s) => {
    if (s.assetClass === 'Equity') {
      return {
        ...s,
        targetWeightPct: Number(((s.targetWeightPct / eqSum) * targetEqTotal).toFixed(1)),
      };
    }
    const share = defSum > 0 ? s.targetWeightPct / defSum : 1 / defSleeves.length;
    return {
      ...s,
      targetWeightPct: Number((share * targetDefTotal).toFixed(1)),
    };
  });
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

  // Inline AMFI fund swapper state
  const [swappingSleeveKey, setSwappingSleeveKey] = useState<string | null>(null);
  const [swapQuery, setSwapQuery] = useState('');
  const [swapResults, setSwapResults] = useState<MfSearchResult[]>([]);
  const [swapSearching, setSwapSearching] = useState(false);
  const [simulatingSwap, setSimulatingSwap] = useState(false);

  // Custom Basket Builder state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [customName, setCustomName] = useState('My Custom Multi-Asset SIP');
  const [customRebalanceMode, setCustomRebalanceMode] =
    useState<MfBasketRebalanceMode>('DYNAMIC_MONTHLY');
  const [customRows, setCustomRows] = useState<CustomDraftRow[]>([]);
  const [customAddQuery, setCustomAddQuery] = useState('');
  const [customAddResults, setCustomAddResults] = useState<MfSearchResult[]>([]);
  const [customAddSearching, setCustomAddSearching] = useState(false);
  const [customSimulated, setCustomSimulated] = useState<ComputedMfSipBasket | null>(null);
  const [simulatingCustom, setSimulatingCustom] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  const loadBaskets = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/mf/baskets${forceRefresh ? '?refresh=1' : ''}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Failed to load dynamic mutual fund SIP baskets.');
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
        const res = await fetch(`/api/mf/search?q=${encodeURIComponent(q)}`);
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

  // Debounced live AMFI search for adding custom funds in Custom Builder
  useEffect(() => {
    if (!builderOpen) return;
    const q = customAddQuery.trim();
    if (q.length < 2) {
      setCustomAddResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setCustomAddSearching(true);
      try {
        const res = await fetch(`/api/mf/search?q=${encodeURIComponent(q)}`);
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
  }, [customAddQuery, builderOpen]);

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

    // Build actual Mutual Funds Pro weight map by schemeCode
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

      const targetSleeves = computeDynamicTargetForSaved(
        saved,
        basketsData.baskets,
        currentRegime
      );

      // Check regime shift / target weight drift vs saved snapshot
      const savedByCode = new Map(saved.sleeves.map((s) => [s.schemeCode, s]));
      const targetByCode = new Map(targetSleeves.map((s) => [s.schemeCode, s]));
      const allCodes = Array.from(new Set([...savedByCode.keys(), ...targetByCode.keys()]));

      // Also check actual Mutual Funds Pro holdings drift if user holds >= 2 of the basket's funds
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
    setSwappingSleeveKey(null);
  };

  const handleSwapSleeveFund = async (sleeve: MfBasketSleeveConfig, replacement: MfSearchResult) => {
    if (!activeBasket) return;
    setSimulatingSwap(true);
    setSwappingSleeveKey(null);
    setSwapQuery('');
    setSwapResults([]);

    try {
      const nextSleeves: MfBasketSimulateSleeveInput[] = activeBasket.sleeves.map((s) => ({
        sleeveKey: s.sleeveKey,
        label: s.label,
        assetClass: s.assetClass,
        schemeCode: s.sleeveKey === sleeve.sleeveKey && s.schemeCode === sleeve.schemeCode
          ? replacement.schemeCode
          : s.schemeCode,
        schemeName: s.sleeveKey === sleeve.sleeveKey && s.schemeCode === sleeve.schemeCode
          ? replacement.schemeName
          : s.schemeName,
        weightPct: s.weightPct,
        color: s.color,
      }));

      const res = await fetch('/api/mf/baskets/simulate', {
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
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not simulate swapped mutual fund.');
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
    setCustomRows((prev) =>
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
    setCustomRows((prev) => [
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
      setCustomError(`Weights currently total ${customTotalWeight}%. Click "Auto-Balance to 100%" first.`);
      return;
    }

    setSimulatingCustom(true);
    setCustomError(null);
    try {
      const res = await fetch('/api/mf/baskets/simulate', {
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
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Custom basket simulation failed.');
      }
      const data = (await res.json()) as { basket: ComputedMfSipBasket };
      setCustomSimulated(data.basket);
      setSelectedTemplateId('custom');
      setPlanNameInput(data.basket.name);
      setBuilderOpen(false);
      onNotify(`Backtested "${data.basket.name}" against live AMFI NAV histories.`);
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : 'Unable to simulate custom basket.');
    } finally {
      setSimulatingCustom(false);
    }
  };

  // Rupee split rows for the currently active basket
  const rupeeSplits = useMemo(() => {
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

  const handleLoadSavedBasketIntoEditor = async (saved: SavedSipBasketRecord) => {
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
    onNotify(`Synced "${alert.basket.name}" to current ${regimeShortLabel(alert.targetRegime)} weights.`);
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
            <div key={k} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 animate-pulse">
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
            <h3 className="text-sm font-semibold text-slate-900">Unable to load Dynamic SIP Baskets</h3>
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
      {/* Live Market Regime Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-900">Monthly Regime Engine</span>
            <span aria-hidden="true">·</span>
            <span className={`font-semibold ${regimeToneClass(marketRegime.regime)}`}>
              {marketRegime.label}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {marketRegime.benchmarkName} {marketRegime.benchmarkPrice.toLocaleString('en-IN')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              200-DMA {marketRegime.distFrom200DmaPct >= 0 ? '+' : ''}
              {marketRegime.distFrom200DmaPct.toFixed(1)}%
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">RSI {marketRegime.rsi14}</span>
          </div>
          <p className="text-xs text-slate-600">{marketRegime.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadBaskets(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Live NAVs
          </button>
          <button
            type="button"
            onClick={() => setBuilderOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              builderOpen
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'bg-blue-700 text-white hover:bg-blue-800'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            {builderOpen ? 'Close Custom Builder' : 'Build Custom Basket'}
          </button>
        </div>
      </div>

      {/* Monthly Rebalance Drift Alerts */}
      {driftAlerts.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Monthly Rebalance Alert · {driftAlerts.length}{' '}
                  {driftAlerts.length === 1 ? 'Saved Basket Needs Attention' : 'Saved Baskets Need Attention'}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Target weights shifted due to the active market regime or actual portfolio drift. Update your next monthly SIP orders below.
                </p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-amber-200/80 border-t border-amber-200/80">
            {driftAlerts.map((alert) => (
              <div key={alert.basket.id} className="pt-4 first:pt-3 pb-1 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      {alert.basket.name}{' '}
                      <span className="font-normal text-slate-500">
                        · {formatINR(alert.basket.monthlyAmount)}/mo · Max drift {alert.maxDriftPct}%
                      </span>
                    </div>
                    <div className="text-xs text-amber-900 mt-0.5">{alert.reason}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleExportAlertCsv(alert)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" /> Export Shift CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleMarkAlertRebalanced(alert)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Apply New Target Weights
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {alert.adjustments.slice(0, 6).map((adj) => {
                    const isIncrease = adj.deltaPct > 0;
                    return (
                      <div
                        key={adj.schemeCode}
                        className="bg-white border border-amber-200/80 rounded-lg px-3 py-2 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">{adj.label}</div>
                          <div className="text-[11px] text-slate-500 font-mono-tabular">
                            {adj.currentPct}% → {adj.targetPct}%
                          </div>
                        </div>
                        <div
                          className={`text-right font-mono-tabular font-semibold shrink-0 ${
                            isIncrease ? 'text-green-700' : 'text-red-700'
                          }`}
                        >
                          <div>
                            {isIncrease ? '+' : ''}
                            {adj.deltaPct}%
                          </div>
                          <div className="text-[11px] font-normal">
                            {isIncrease ? '+' : '-'}
                            {formatINR(Math.abs(adj.deltaRupees))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Horizon Basket Cards (Long Term / Mid Term / Short Term) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {baskets.map((basket) => {
          const isSelected = !builderOpen && activeBasket?.templateId === basket.templateId;
          const headlineReturn =
            perfMode === 'SIP' ? basket.sinceLiveSipXirr : basket.sinceLiveLumpsumCagr;
          const headlineBench =
            perfMode === 'SIP'
              ? basket.sinceLiveBenchmarkSipXirr
              : basket.sinceLiveBenchmarkLumpsumCagr;
          const headlineAlpha =
            perfMode === 'SIP' ? basket.sinceLiveSipAlpha : basket.sinceLiveLumpsumAlpha;
          const positiveAlpha = (headlineAlpha ?? 0) >= 0;
          const activeSleeves = basket.sleeves.filter((s) => s.weightPct > 0);

          return (
            <button
              key={basket.id}
              type="button"
              onClick={() => handleSelectHorizonBasket(basket.templateId)}
              className={`text-left bg-white rounded-xl p-5 transition-colors flex flex-col justify-between gap-4 border ${
                isSelected
                  ? 'border-blue-700 ring-1 ring-blue-700'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-medium text-slate-500">{basket.tagline}</div>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <h3 className="text-base font-bold text-slate-900">{basket.name}</h3>
                    <span className="text-xs text-slate-500 whitespace-nowrap">
                      {basket.horizonLabel}
                    </span>
                  </div>
                </div>

                {/* XIRR vs Benchmark */}
                <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-100">
                  <div>
                    <div className="text-[11px] text-slate-500">
                      Since Live {perfMode === 'SIP' ? 'XIRR' : 'CAGR'}
                    </div>
                    <div className="text-xl font-bold font-mono-tabular text-green-700 mt-0.5">
                      {headlineReturn !== null ? `${headlineReturn.toFixed(2)}%` : '—'}
                    </div>
                    {headlineAlpha !== null && (
                      <div
                        className={`text-[11px] font-mono-tabular font-semibold mt-0.5 ${
                          positiveAlpha ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        {positiveAlpha ? '+' : ''}
                        {headlineAlpha.toFixed(2)}% Alpha
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500">{basket.benchmarkLabel}</div>
                    <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-0.5">
                      {headlineBench !== null ? `${headlineBench.toFixed(2)}%` : '—'}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                      Est. TER {basket.weightedTerPct.toFixed(2)}%
                    </div>
                  </div>
                </div>

                {/* Guardrail Highlights */}
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {basket.highlights.map((pt, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-green-700 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Current Month Stacked Allocation Preview */}
              <div className="space-y-2 pt-2">
                <div className="flex h-2.5 w-full overflow-hidden rounded-md bg-slate-100">
                  {activeSleeves.map((s) => (
                    <div
                      key={s.sleeveKey}
                      style={{ width: `${s.weightPct}%`, backgroundColor: s.color }}
                      title={`${s.label}: ${s.weightPct}%`}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-mono-tabular">
                    {activeSleeves.length} Direct AMFI funds · Monthly rebalance
                  </span>
                  <span className="font-semibold text-blue-700 inline-flex items-center gap-1 whitespace-nowrap">
                    {isSelected ? 'Selected' : 'Inspect'} <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom Basket Builder Panel */}
      {builderOpen && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">Custom Mutual Fund Basket Builder</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Assign exact allocation percentages across Indian Direct index, gold, debt, or any AMFI fund and backtest 5-year SIP XIRR &amp; Lumpsum returns.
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
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Basket Name
              </label>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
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
                  onClick={() => setCustomRebalanceMode('DYNAMIC_MONTHLY')}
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
                  onClick={() => setCustomRebalanceMode('STATIC')}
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
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {row.assetClass}
                    </td>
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
                            setCustomRows((prev) =>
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
                            setCustomRows((prev) =>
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
                          setCustomRows((prev) =>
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
              onClick={() => setBuilderOpen(false)}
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
      )}

      {/* Selected Basket Detail Workspace */}
      {activeBasket && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 7 Columns: Past Performance (SIP | Lumpsum) + Growth Chart + Regime Matrix */}
          <div className="xl:col-span-7 space-y-6">
            {/* Past Performance Comparison Table */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Past Performance · {activeBasket.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Real monthly-rebalanced Direct AMFI NAV simulation vs {activeBasket.benchmarkLabel}
                  </p>
                </div>

                {/* SIP | Lumpsum Toggle */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPerfMode('SIP')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      perfMode === 'SIP'
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    SIP
                  </button>
                  <button
                    type="button"
                    onClick={() => setPerfMode('LUMPSUM')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      perfMode === 'LUMPSUM'
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Lumpsum
                  </button>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Horizon</th>
                      <th className="py-3 px-4 text-right">
                        This {perfMode === 'SIP' ? 'SIP' : 'Basket'} ({perfMode === 'SIP' ? 'XIRR' : 'CAGR'})
                      </th>
                      <th className="py-3 px-4 text-right">Alpha vs Benchmark</th>
                      <th className="py-3 px-4 text-right">{activeBasket.benchmarkLabel}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {activeBasket.performance.map((row) => {
                      const basketVal =
                        perfMode === 'SIP' ? row.sipReturnPct : row.lumpsumReturnPct;
                      const benchVal =
                        perfMode === 'SIP' ? row.sipBenchmarkPct : row.lumpsumBenchmarkPct;
                      const alphaVal =
                        perfMode === 'SIP' ? row.sipAlphaPct : row.lumpsumAlphaPct;
                      const posAlpha = (alphaVal ?? 0) >= 0;

                      return (
                        <tr
                          key={row.horizonKey}
                          className={`hover:bg-slate-50/70 ${
                            row.horizonKey === 'SINCE_LIVE' ? 'bg-slate-50/60 font-medium' : ''
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="text-slate-900 font-medium">{row.label}</div>
                            {row.subLabel && (
                              <div className="text-[11px] text-slate-500 font-mono-tabular">
                                {row.subLabel}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                            {basketVal !== null ? `${basketVal.toFixed(2)}%` : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular">
                            {alphaVal !== null ? (
                              <span
                                className={`font-semibold ${
                                  posAlpha ? 'text-green-700' : 'text-red-700'
                                }`}
                              >
                                {posAlpha ? '+' : ''}
                                {alphaVal.toFixed(2)}% Alpha
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                            {benchVal !== null ? `${benchVal.toFixed(2)}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Risk / Downside Control Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                  <div className="text-slate-500">Basket Max Drawdown</div>
                  <div className="font-mono-tabular font-bold text-slate-900 text-sm mt-0.5">
                    {activeBasket.maxDrawdownPct !== null
                      ? `${activeBasket.maxDrawdownPct.toFixed(2)}%`
                      : '—'}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                  <div className="text-slate-500">{activeBasket.benchmarkLabel} Max Drawdown</div>
                  <div className="font-mono-tabular font-bold text-slate-900 text-sm mt-0.5">
                    {activeBasket.benchmarkMaxDrawdownPct !== null
                      ? `${activeBasket.benchmarkMaxDrawdownPct.toFixed(2)}%`
                      : '—'}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                  <div className="text-slate-500">Weighted Direct TER</div>
                  <div className="font-mono-tabular font-bold text-green-700 text-sm mt-0.5">
                    {activeBasket.weightedTerPct.toFixed(2)}% p.a.
                  </div>
                </div>
              </div>
            </div>

            {/* 100-Indexed Growth Curve + Regime Matrix */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Growth of ₹100 (Monthly Rebalanced) vs {activeBasket.benchmarkLabel}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Hover any month to inspect the active market regime and Equity / Gold / Debt mix
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-blue-700 inline-block" />
                    {activeBasket.name}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-slate-400 inline-block" />
                    {activeBasket.benchmarkLabel}
                  </span>
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={activeBasket.growthSeries}
                    margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={formatChartMonth}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickLine={false}
                      axisLine={{ stroke: '#e2e8f0' }}
                      minTickGap={36}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickLine={false}
                      axisLine={false}
                      width={44}
                      domain={['auto', 'auto']}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const pt = payload[0].payload as ComputedMfSipBasket['growthSeries'][0];
                        return (
                          <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-sm text-xs space-y-1">
                            <div className="font-semibold text-slate-900 font-mono-tabular">
                              {pt.date} · {regimeShortLabel(pt.regime)}
                            </div>
                            <div className="flex justify-between gap-4 font-mono-tabular">
                              <span className="text-blue-700 font-medium">{activeBasket.name}:</span>
                              <span className="font-semibold text-slate-900">
                                ₹{pt.basketIndex.toFixed(1)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-4 font-mono-tabular">
                              <span className="text-slate-500">{activeBasket.benchmarkLabel}:</span>
                              <span className="text-slate-700">₹{pt.benchmarkIndex.toFixed(1)}</span>
                            </div>
                            <div className="pt-1 border-t border-slate-100 text-[11px] text-slate-500 font-mono-tabular">
                              Mix: Equity {pt.equityPct}% · Gold {pt.goldPct}% · Debt {pt.debtPct}%
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="basketIndex"
                      stroke="#1d4ed8"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="benchmarkIndex"
                      stroke="#94a3b8"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* 3-Regime Tactical Allocation Matrix */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                {(['BULL', 'SIDEWAYS', 'DEFENSIVE'] as const).map((rKey) => {
                  const m = activeBasket.regimeMatrix[rKey];
                  const isCurrent = marketRegime.regime === rKey;
                  return (
                    <div
                      key={rKey}
                      className={`rounded-lg px-3.5 py-2.5 border text-xs ${
                        isCurrent
                          ? 'bg-blue-50/50 border-blue-300'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={`font-semibold ${regimeToneClass(rKey)}`}>
                          {regimeShortLabel(rKey)}
                        </span>
                        {isCurrent && (
                          <span className="text-[11px] font-semibold text-blue-700">Active</span>
                        )}
                      </div>
                      <div className="font-mono-tabular text-slate-700 mt-1">
                        Eq {m.equityPct}% · Gold {m.goldPct}% · Debt {m.debtPct}%
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right 5 Columns: How Your Money Will Be Invested + Configure & Start SIP */}
          <div className="xl:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    How Your Money Will Be Invested
                  </h3>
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
                      onClick={() => setInvestmentMode('SIP')}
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
                      onClick={() => setInvestmentMode('LUMPSUM')}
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
                      onChange={(e) => setMonthlyAmount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 text-sm font-mono-tabular font-semibold border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  {investmentMode === 'SIP' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        SIP Day
                      </label>
                      <div className="relative">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <select
                          value={sipDay}
                          onChange={(e) => setSipDay(Number(e.target.value))}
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
                      onClick={() => setMonthlyAmount(amt)}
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
                    onChange={(e) => setPlanNameInput(e.target.value)}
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
                              <span className="font-mono-tabular text-slate-500">
                                · {row.weightPct}%
                              </span>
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
                            <div className="text-[11px] text-slate-500">
                              TER {row.estTer.toFixed(2)}%
                            </div>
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
                                    onClick={() => void handleSwapSleeveFund(row, cand)}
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
                  onClick={() => void handleSaveActivePlan()}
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
                  onClick={() => void handleAddToMutualFundsPro()}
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
                    onClick={handleDownloadBrokerCsv}
                    disabled={rupeeSplits.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> Broker CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopySplitChecklist()}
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
        </div>
      )}

      {/* Saved SIP Basket Plans Section */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Your Saved SIP Basket Plans ({savedBaskets.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {totalActiveMonthlySip > 0
                ? `Active monthly commitment: ${formatINR(totalActiveMonthlySip)}/mo · Checked automatically for monthly regime drift`
                : 'Save any horizon or custom basket above to track monthly splits and receive rebalance drift alerts'}
            </p>
          </div>
        </div>

        {savedBaskets.length === 0 ? (
          <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
            No saved SIP basket plans yet. Choose a horizon basket or build a custom percentage basket above and click{' '}
            <span className="font-semibold text-slate-700">Save Active SIP Plan</span>.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-3">Basket Plan</th>
                  <th className="py-2.5 px-3">Mode &amp; Schedule</th>
                  <th className="py-2.5 px-3 text-right">Commitment</th>
                  <th className="py-2.5 px-3">Allocation Mix</th>
                  <th className="py-2.5 px-3">Drift Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {savedBaskets.map((saved) => {
                  const matchingAlert = driftAlerts.find((a) => a.basket.id === saved.id);
                  return (
                    <tr key={saved.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">{saved.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {saved.rebalanceMode === 'DYNAMIC_MONTHLY'
                            ? 'Dynamic Monthly'
                            : 'Static Fixed'}{' '}
                          · Last synced {saved.lastRebalancedDate}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                        {saved.investmentMode === 'SIP'
                          ? `Monthly SIP · ${saved.sipDay}th`
                          : 'Lumpsum'}
                        <div className="text-[11px] text-slate-500">
                          {saved.status === 'ACTIVE' ? 'Active' : 'Paused'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                        {formatINR(saved.monthlyAmount)}
                        {saved.investmentMode === 'SIP' ? '/mo' : ''}
                      </td>
                      <td className="py-3 px-3 min-w-[200px]">
                        <div className="flex h-2 w-44 overflow-hidden rounded bg-slate-100 mb-1">
                          {saved.sleeves.map((s) => (
                            <div
                              key={s.schemeCode}
                              style={{ width: `${s.targetWeightPct}%`, backgroundColor: s.color }}
                              title={`${s.label}: ${s.targetWeightPct}%`}
                            />
                          ))}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          {saved.sleeves.length} Direct funds · {regimeShortLabel(saved.lastRebalancedRegime)}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {saved.status === 'PAUSED' ? (
                          <span className="text-slate-500">Paused</span>
                        ) : matchingAlert ? (
                          <span className="font-semibold text-amber-700">
                            Rebalance Due ({matchingAlert.maxDriftPct}% drift)
                          </span>
                        ) : (
                          <span className="font-medium text-green-700">Aligned</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleLoadSavedBasketIntoEditor(saved)}
                            className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void onUpdateBasket(saved.id, {
                                status: saved.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE',
                              })
                            }
                            className="p-1 text-slate-500 hover:text-slate-900"
                            title={saved.status === 'ACTIVE' ? 'Pause SIP plan' : 'Resume SIP plan'}
                          >
                            {saved.status === 'ACTIVE' ? (
                              <Pause className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteBasket(saved.id)}
                            className="p-1 text-slate-400 hover:text-red-600"
                            title="Delete saved basket"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
