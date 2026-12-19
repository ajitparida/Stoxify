import type { CorporateAlertCategory, CorporateAlertItem } from '../../types/market';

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

export const CATEGORY_META: Record<
  CorporateAlertCategory,
  { label: string; shortLabel: string; beginnerLabel: string }
> = {
  EARNINGS: {
    label: 'Earnings Results',
    shortLabel: 'Earnings',
    beginnerLabel: 'Quarterly Results',
  },
  DIVIDEND: {
    label: 'Dividends',
    shortLabel: 'Dividend',
    beginnerLabel: 'Cash Dividend',
  },
  SPLIT: {
    label: 'Stock Splits',
    shortLabel: 'Split',
    beginnerLabel: 'Stock Split',
  },
  BONUS: {
    label: 'Bonus Issues',
    shortLabel: 'Bonus',
    beginnerLabel: 'Free Bonus Shares',
  },
  BUYBACK: {
    label: 'Buybacks',
    shortLabel: 'Buyback',
    beginnerLabel: 'Share Buyback',
  },
};

export function formatCroreValue(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr`;
}

export function formatSignedDelta(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '';
  return `${val >= 0 ? '+' : ''}${val.toFixed(1)}% YoY`;
}

export function formatRelativeDate(iso: string): string {
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return 'Recent';
  const diffMs = Date.now() - dt.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins >= 0 && mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs >= 0 && hrs < 24) return `${hrs}h ago`;
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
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
