import type { AnalyzedMutualFund } from '../../types/market';

export const GRADE_RANK: Record<string, number> = {
  'A+': 5,
  A: 4,
  B: 3,
  C: 2,
  D: 1,
};

export const ACTION_RANK: Record<string, number> = {
  SWITCH_PEER: 3,
  SWITCH_TO_DIRECT: 2,
  HOLD: 1,
};

export function gradeColorClass(grade: string): string {
  if (grade === 'A+' || grade === 'A') return 'text-green-700';
  if (grade === 'B') return 'text-blue-700';
  if (grade === 'C') return 'text-amber-700';
  return 'text-red-700';
}

export function exportMutualFundsCsv(funds: AnalyzedMutualFund[]): void {
  if (funds.length === 0) return;
  const headers = [
    'SchemeCode',
    'SchemeName',
    'Category',
    'PlanType',
    'Units',
    'AvgNAV',
    'LiveNAV',
    'InvestedValue',
    'CurrentValue',
    'UnrealizedGain',
    'ReportGrade',
    'EstTER',
    'SwitchAction',
    'TargetScheme',
    'AnnualCommissionSaved',
    'EstimatedExitLoad',
    'EstimatedTax',
  ];
  const csvRows = [
    headers.join(','),
    ...funds.map((f) =>
      [
        f.holding.schemeCode,
        `"${f.holding.schemeName.replace(/"/g, '""')}"`,
        `"${f.holding.category}"`,
        f.holding.planType,
        f.holding.units,
        f.holding.avgNav,
        f.latestNav,
        f.investedValue.toFixed(2),
        f.currentValue.toFixed(2),
        f.unrealizedGain.toFixed(2),
        f.reportCardGrade,
        f.estExpenseRatio.toFixed(2),
        f.switchSuggestion.action,
        `"${(f.switchSuggestion.targetSchemeName || 'Hold').replace(/"/g, '""')}"`,
        f.switchSuggestion.annualCommissionSaved.toFixed(2),
        f.switchSuggestion.estimatedExitLoad.toFixed(2),
        f.switchSuggestion.estimatedTax.toFixed(2),
      ].join(',')
    ),
  ];
  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `stoxify-mutual-funds-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
