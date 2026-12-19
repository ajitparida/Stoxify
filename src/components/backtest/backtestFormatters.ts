import type {
  BacktestHorizonDays,
  BacktestOutcomeStatus,
  BacktestRunFirestoreRecord,
  BacktestRunResult,
  StockEdgeTier,
} from '../../types/market';

export const HORIZON_OPTIONS: Array<{
  days: BacktestHorizonDays;
  label: '1M' | '3M' | '6M' | '1Y' | '5Y' | '10Y';
}> = [
  { days: 21, label: '1M' },
  { days: 63, label: '3M' },
  { days: 126, label: '6M' },
  { days: 252, label: '1Y' },
  { days: 1260, label: '5Y' },
  { days: 2520, label: '10Y' },
];

export type ScorecardSortKey =
  | 'ticker'
  | 'winRate3M'
  | 'avgTotalReturn3M'
  | 'avgExcessReturn3M'
  | 'avgTotalReturn1Y'
  | 'profitFactor3M'
  | 'targetHitRate3M'
  | 'exitAvoidanceRate3M';

export function formatNum(val: number | null | undefined, suffix = '%', decimals = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 && suffix === '%' ? '+' : '';
  return `${sign}${val.toFixed(decimals)}${suffix}`;
}

export function formatPlainPct(val: number | null | undefined, decimals = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val.toFixed(decimals)}%`;
}

export function getEdgeTone(tier: StockEdgeTier): string {
  switch (tier) {
    case 'Strong':
      return 'bg-green-50 text-green-800 border-green-200';
    case 'Moderate':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'Weak':
      return 'bg-red-50 text-red-800 border-red-200';
    default:
      return 'bg-slate-50 text-slate-700 border-slate-200';
  }
}

export function getStatusTone(status: BacktestOutcomeStatus): string {
  switch (status) {
    case 'TARGET_HIT':
      return 'bg-green-50 text-green-800 border-green-200';
    case 'STOP_HIT':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'BOTH_SAME_BAR':
      return 'bg-amber-50 text-amber-900 border-amber-200';
    case 'PENDING':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    default:
      return 'bg-slate-50 text-slate-700 border-slate-200';
  }
}

export function getStatusLabel(status: BacktestOutcomeStatus): string {
  switch (status) {
    case 'TARGET_HIT':
      return 'Target Hit';
    case 'STOP_HIT':
      return 'Stop Hit';
    case 'BOTH_SAME_BAR':
      return 'Same-Bar (Stop)';
    case 'HORIZON_EXPIRED':
      return 'Horizon Exit';
    case 'PENDING':
      return 'Pending';
    default:
      return 'Unavailable';
  }
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null>>
) {
  const escapeCell = (cell: string | number | null | undefined): string => {
    if (cell === null || cell === undefined) return '';
    const str = String(cell);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function convertSavedRecordToRunResult(
  rec: BacktestRunFirestoreRecord
): BacktestRunResult {
  return {
    runId: rec.id,
    label: rec.label,
    methodology: rec.methodology,
    methodologyNote:
      'Saved 10-year zero-look-ahead technical reconstruction snapshot (T+1 open entry, STOP_FIRST same-bar rule, NSE cost drag, dividend-adjusted Total Return).',
    universeMode: rec.universeMode,
    samplingFrequency: rec.samplingFrequency,
    costBps: rec.costBps,
    trainCutoffDate: rec.trainCutoffDate,
    symbolsRequested: rec.symbols,
    symbolsEvaluated: rec.symbols,
    portfolioMetrics: rec.portfolioMetrics,
    horizonSummaries: rec.horizonSummaries,
    calibrationByHorizon: {
      '63': rec.calibration3M,
      '252': rec.calibration1Y,
    },
    stockScorecards: rec.stockScorecards,
    equityCurve: rec.equityCurve,
    signals: rec.recentSignals,
    totalSignalsGenerated: rec.totalSignalsGenerated,
    dataQuality: rec.dataQuality,
    computedAt: rec.computedAt,
  };
}
