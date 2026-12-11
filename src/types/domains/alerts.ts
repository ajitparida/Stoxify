export type CorporateAlertCategory =
  | 'EARNINGS'
  | 'DIVIDEND'
  | 'SPLIT'
  | 'BONUS'
  | 'BUYBACK';

export type CorporateAlertImpact = 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';

export type CorporateAlertSource = 'BSE_FILING' | 'EXCHANGE_DATA' | 'UPLOADED_PDF';

export interface CorporateEarningsMetrics {
  periodLabel: string;
  revenueCr: number | null;
  revenueYoYPct: number | null;
  ebitdaCr: number | null;
  ebitdaMarginPct: number | null;
  patCr: number | null;
  patYoYPct: number | null;
  eps: number | null;
}

export interface CorporateActionMetrics {
  actionLabel: string;
  amountOrRatio: string;
  yieldPct: number | null;
  exDate: string | null;
  recordDate: string | null;
  daysUntilExDate: number | null;
}

export interface CorporateAlertItem {
  id: string;
  symbol: string;
  ticker: string;
  companyName: string;
  sector: string;
  category: CorporateAlertCategory;
  source: CorporateAlertSource;
  impact: CorporateAlertImpact;
  publishedAt: string;
  headline: string;
  beginnerSummary: string;
  proSummary: string;
  highlights: string[];
  earningsMetrics: CorporateEarningsMetrics | null;
  actionMetrics: CorporateActionMetrics | null;
  filingUrl: string | null;
  aiSummarized: boolean;
  trackedReason: 'HOLDING' | 'WATCHLIST' | 'CUSTOM' | 'MARKET';
}

export interface CorporateAlertsFeedResponse {
  alerts: CorporateAlertItem[];
  trackedSymbols: string[];
  counts: {
    total: number;
    earnings: number;
    actions: number;
    trackedMatches: number;
  };
  sourcesUsed: string[];
  fetchedAt: string;
}

export interface WhatsAppWebhookEventLog {
  id: string;
  type: 'STATUS' | 'INBOUND_MESSAGE' | 'OUTBOUND_DISPATCH';
  recipientOrSender: string;
  status: string;
  messageId: string | null;
  summary: string;
  timestamp: string;
}

export interface WhatsAppConfigStatusResponse {
  configured: boolean;
  webhookVerifyConfigured: boolean;
  signatureVerificationEnabled: boolean;
  missingEnvVars: string[];
  webhookUrl: string;
  graphApiVersion: string;
  recentEvents: WhatsAppWebhookEventLog[];
}

export interface WhatsAppDispatchResult {
  ok: boolean;
  messageId: string | null;
  status: 'SENT' | 'DRY_RUN_PREVIEW' | 'FAILED';
  formattedPreview: string;
  error?: string;
}

export interface CorporateAlertPrefsRecord {
  id: string;
  userId: string;
  autoSyncPortfolio: boolean;
  autoSyncWatchlist: boolean;
  customSymbols: string[];
  mutedSymbols: string[];
  enabledCategories: CorporateAlertCategory[];
  whatsappPhone: string;
  whatsappDeliveryMode: 'text' | 'template';
  whatsappTemplateName: string;
  autoDispatchWhatsApp: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedCorporateAlertRecord {
  id: string;
  userId: string;
  symbol: string;
  ticker: string;
  companyName: string;
  category: CorporateAlertCategory;
  impact: CorporateAlertImpact;
  headline: string;
  summary: string;
  keyMetricText: string;
  publishedAt: string;
  filingUrl: string;
  whatsappStatus: 'NONE' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  whatsappMessageId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
