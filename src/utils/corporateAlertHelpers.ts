import type { CorporateAlertCategory, CorporateAlertItem } from '../types/market';

export interface CorporateAlertPrefsDraft {
  autoSyncPortfolio: boolean;
  autoSyncWatchlist: boolean;
  customSymbols: string[];
  mutedSymbols: string[];
  enabledCategories: CorporateAlertCategory[];
  whatsappPhone: string;
  whatsappDeliveryMode: 'text' | 'template';
  whatsappTemplateName: string;
  autoDispatchWhatsApp: boolean;
}

export const DEFAULT_CORPORATE_ALERT_PREFS: CorporateAlertPrefsDraft = {
  autoSyncPortfolio: true,
  autoSyncWatchlist: true,
  customSymbols: [],
  mutedSymbols: [],
  enabledCategories: ['EARNINGS', 'DIVIDEND', 'SPLIT', 'BONUS', 'BUYBACK'],
  whatsappPhone: '',
  whatsappDeliveryMode: 'text',
  whatsappTemplateName: 'hello_world',
  autoDispatchWhatsApp: false,
};

function formatCroreValue(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return `₹${val.toLocaleString('en-IN', {
    maximumFractionDigits: Math.abs(val) >= 1000 ? 0 : 1,
  })} Cr`;
}

export function buildKeyMetricSummary(alert: CorporateAlertItem): string {
  if (alert.earningsMetrics) {
    const parts: string[] = [];
    if (alert.earningsMetrics.revenueCr !== null) {
      parts.push(`Rev ${formatCroreValue(alert.earningsMetrics.revenueCr)}`);
    }
    if (alert.earningsMetrics.ebitdaMarginPct !== null) {
      parts.push(`EBITDA ${alert.earningsMetrics.ebitdaMarginPct.toFixed(1)}%`);
    }
    if (alert.earningsMetrics.patCr !== null) {
      parts.push(`PAT ${formatCroreValue(alert.earningsMetrics.patCr)}`);
    }
    if (parts.length > 0) return parts.join(' · ');
  }
  if (alert.actionMetrics) {
    const parts = [alert.actionMetrics.amountOrRatio];
    if (alert.actionMetrics.exDate) parts.push(`Ex ${alert.actionMetrics.exDate}`);
    return parts.join(' · ');
  }
  return alert.category;
}
