import type {
  ComputedMfSipBasket,
  MfBasketSleeveKey,
  MfMarketRegime,
  SavedSipBasketRecord,
  SavedSipBasketSleeve,
} from '../../types/market';

export interface CustomDraftRow {
  rowId: string;
  sleeveKey: MfBasketSleeveKey;
  label: string;
  assetClass: 'Equity' | 'Gold' | 'Debt';
  schemeCode: string;
  schemeName: string;
  weightPct: number;
  color: string;
}

export interface DriftAdjustment {
  schemeCode: string;
  label: string;
  schemeName: string;
  currentPct: number;
  targetPct: number;
  deltaPct: number;
  deltaRupees: number;
}

export interface BasketDriftAlert {
  basket: SavedSipBasketRecord;
  reason: string;
  maxDriftPct: number;
  targetRegime: MfMarketRegime;
  targetSleeves: SavedSipBasketSleeve[];
  adjustments: DriftAdjustment[];
}

export const QUICK_AMOUNTS = [10000, 25000, 50000, 100000];
export const CUSTOM_COLORS = [
  '#059669',
  '#0d9488',
  '#0284c7',
  '#4f46e5',
  '#d97706',
  '#64748b',
  '#7c3aed',
  '#0891b2',
];

export function regimeToneClass(regime: MfMarketRegime): string {
  if (regime === 'BULL') return 'text-green-700';
  if (regime === 'SIDEWAYS') return 'text-amber-700';
  return 'text-red-700';
}

export function regimeShortLabel(regime: MfMarketRegime): string {
  if (regime === 'BULL') return 'Bullish Uptrend';
  if (regime === 'SIDEWAYS') return 'Sideways Multi-Asset';
  return 'Defensive Downside Control';
}

export function formatChartMonth(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
) {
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

export function computeDynamicTargetForSaved(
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
